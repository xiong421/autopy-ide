/**
 * AutoPy Studio 共享状态仓库：统一协调设备选择、实时运行日志、共享截屏帧与控件树。
 */
import { create } from "zustand";
import { useProject } from "@/platform/project";
import { call, commands } from "@/platform/ipc";
import { maybeEditorService, notifications, toolWindowService } from "@/workbench/contributions";
import {
  autopyApi,
  buildAuthenticatedUrl,
  streamRunLogs,
  type AdbDevice,
  type LogLineEvent,
  type UiDumpNode,
} from "./client";

interface AutoPyStore {
  devices: AdbDevice[];
  selectedSerial: string;
  loadingDevices: boolean;
  devicesError: string | null;

  running: boolean;
  runId: string | null;
  logs: LogLineEvent[];

  capturing: boolean;
  captureError: string | null;
  frameId: string | null;
  frameWidth: number;
  frameHeight: number;
  frameUrl: string | null;

  dumpingUi: boolean;
  uiSource: string | null;
  uiNodes: UiDumpNode[];
  selectedNodeIndex: number | null;
  matchedNodeIndices: number[];

  refreshDevices: () => Promise<void>;
  setSelectedSerial: (serial: string) => void;
  connectWifi: (address: string) => Promise<void>;
  deployToDevice: () => Promise<void>;
  startRun: (entry?: string) => Promise<void>;
  stopRun: () => Promise<void>;
  clearLogs: () => void;
  captureScreen: () => Promise<void>;
  captureUiDump: () => Promise<void>;
  selectUiNode: (index: number | null) => void;
  setMatchedNodes: (indices: number[]) => void;
}

let activeLogAbort: AbortController | null = null;

function errMsg(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

export function currentProjectRoot(): string | null {
  return useProject.getState().project?.root ?? null;
}

export const useAutoPy = create<AutoPyStore>((set, get) => ({
  devices: [],
  selectedSerial: "",
  loadingDevices: false,
  devicesError: null,

  running: false,
  runId: null,
  logs: [],

  capturing: false,
  captureError: null,
  frameId: null,
  frameWidth: 0,
  frameHeight: 0,
  frameUrl: null,

  dumpingUi: false,
  uiSource: null,
  uiNodes: [],
  selectedNodeIndex: null,
  matchedNodeIndices: [],

  refreshDevices: async () => {
    set({ loadingDevices: true, devicesError: null });
    try {
      const resp = await autopyApi.devices();
      const online = resp.devices.filter((d) => d.state === "device");
      const prev = get().selectedSerial;
      const stillValid = resp.devices.some((d) => d.serial === prev);
      const nextSerial = stillValid ? prev : (online[0]?.serial ?? resp.devices[0]?.serial ?? "");
      set({
        devices: resp.devices,
        selectedSerial: nextSerial,
        loadingDevices: false,
        devicesError: null,
      });
    } catch (e) {
      set({ loadingDevices: false, devicesError: errMsg(e) });
    }
  },

  setSelectedSerial: (serial) => set({ selectedSerial: serial }),

  connectWifi: async (address) => {
    const res = await autopyApi.connectDevice(address);
    notifications().notify({
      level: "info",
      title: "AutoPy ADB 连接",
      body: res.message || `已连接 ${address}`,
      verbatim: true,
      group: "run",
    });
    await get().refreshDevices();
  },

  deployToDevice: async () => {
    const serial = get().selectedSerial;
    if (!serial) {
      notifications().notify({
        level: "warning",
        title: "请先选择 Android 设备",
        verbatim: true,
        group: "run",
      });
      return;
    }
    const root = currentProjectRoot() ?? undefined;
    const res = await autopyApi.deployRuntime(serial, root);
    notifications().notify({
      level: "info",
      title: "AutoPy 运行时已同步",
      body: `ABI=${res.abi}，同步资源 ${res.synced_resources} 个`,
      verbatim: true,
      group: "run",
    });
    await get().refreshDevices();
  },

  startRun: async (entry) => {
    const serial = get().selectedSerial;
    const root = currentProjectRoot();
    if (!serial) {
      notifications().notify({
        level: "warning",
        title: "无法运行：未选择设备",
        body: "请先连接真机或模拟器并刷新设备列表。",
        verbatim: true,
        group: "run",
      });
      return;
    }
    if (!root) {
      notifications().notify({
        level: "warning",
        title: "无法运行：未打开项目",
        body: "请先打开或新建一个 AutoPy 项目。",
        verbatim: true,
        group: "run",
      });
      return;
    }

    // 运行前先保存当前打开的脏文件
    try {
      await maybeEditorService()?.saveAll({ skipUntitled: true });
    } catch {
      // 允许继续
    }

    activeLogAbort?.abort();
    const controller = new AbortController();
    activeLogAbort = controller;

    toolWindowService().show("autopy-run", false);
    set({ running: true, logs: [] });

    try {
      const started = await autopyApi.startRun(serial, root, entry);
      set({ runId: started.run_id });
      void streamRunLogs(
        started.run_id,
        (ev) => {
          set((s) => ({
            logs: s.logs.length > 2000 ? [...s.logs.slice(-1800), ev] : [...s.logs, ev],
          }));
        },
        () => {
          set({ running: false });
        },
        controller.signal,
      ).catch((e: unknown) => {
        if (controller.signal.aborted) return;
        set((s) => ({
          running: false,
          logs: [
            ...s.logs,
            {
              run_id: started.run_id,
              serial,
              seq: s.logs.length + 1,
              ts_ms: Date.now(),
              stream: "stderr",
              line: `[AutoPy] 日志流中断: ${errMsg(e)}`,
            },
          ],
        }));
      });
    } catch (e) {
      set((s) => ({
        running: false,
        logs: [
          ...s.logs,
          {
            run_id: "err",
            serial,
            seq: 1,
            ts_ms: Date.now(),
            stream: "stderr",
            line: `[AutoPy] 启动失败: ${errMsg(e)}`,
          },
        ],
      }));
    }
  },

  stopRun: async () => {
    const serial = get().selectedSerial;
    activeLogAbort?.abort();
    activeLogAbort = null;
    if (serial) {
      try {
        await autopyApi.stopRun(serial);
      } catch {
        // 忽略设备断开时的停止错误
      }
    }
    set((s) => ({
      running: false,
      logs: [
        ...s.logs,
        {
          run_id: s.runId ?? "stop",
          serial: serial || "-",
          seq: s.logs.length + 1,
          ts_ms: Date.now(),
          stream: "system",
          line: "[AutoPy] 已发送停止信号 (SIGCONT + SIGTERM)",
        },
      ],
    }));
  },

  clearLogs: () => set({ logs: [] }),

  captureScreen: async () => {
    const serial = get().selectedSerial;
    if (!serial) {
      set({ captureError: "请先在顶部工具栏选择一台在线设备" });
      return;
    }
    set({ capturing: true, captureError: null });
    try {
      const cap = await autopyApi.captureScreen(serial);
      const url = await buildAuthenticatedUrl(cap.url);
      set({
        capturing: false,
        frameId: cap.frame_id,
        frameWidth: cap.width,
        frameHeight: cap.height,
        frameUrl: url,
      });
    } catch (e) {
      set({ capturing: false, captureError: errMsg(e) });
    }
  },

  captureUiDump: async () => {
    const serial = get().selectedSerial;
    if (!serial) {
      set({ captureError: "请先在顶部工具栏选择一台在线设备" });
      return;
    }
    set({ dumpingUi: true, captureError: null });
    try {
      const resp = await autopyApi.captureUiDump(serial);
      const url = await buildAuthenticatedUrl(resp.url);
      set({
        dumpingUi: false,
        frameId: resp.frame_id,
        frameWidth: resp.width,
        frameHeight: resp.height,
        frameUrl: url,
        uiSource: resp.source,
        uiNodes: resp.nodes,
        selectedNodeIndex: resp.nodes.length > 0 ? 0 : null,
        matchedNodeIndices: [],
      });
    } catch (e) {
      set({ dumpingUi: false, captureError: errMsg(e) });
    }
  },

  selectUiNode: (index) => set({ selectedNodeIndex: index }),
  setMatchedNodes: (indices) => set({ matchedNodeIndices: indices }),
}));

/** 复制代码到系统剪贴板并弹出轻提示。 */
export async function copySnippet(code: string, label = "代码已复制到剪贴板") {
  try {
    await navigator.clipboard.writeText(code);
    notifications().notify({
      level: "info",
      title: label,
      verbatim: true,
      silent: true,
      system: false,
    });
  } catch (e) {
    notifications().notify({
      level: "error",
      title: "复制失败",
      body: errMsg(e),
      verbatim: true,
    });
  }
}

/** 将代码片段插入当前激活的编辑器光标处（若无焦点编辑器则回退复制到剪贴板）。 */
export async function insertSnippetToEditor(code: string) {
  const editor = maybeEditorService();
  const cursor = editor?.activeCursor();
  if (!cursor) {
    await copySnippet(code, "未检测到活动编辑器，已复制到剪贴板");
    return;
  }
  try {
    const pos = { line: cursor.line, col: cursor.col };
    await call(
      commands.applyWorkspaceEdit({
        files: [
          {
            kind: "edit",
            path: cursor.path,
            edits: [{ range: { start: pos, end: pos }, new_text: code }],
          },
        ],
      }),
    );
    editor?.focus?.();
    notifications().notify({
      level: "info",
      title: "已插入到当前编辑器光标处",
      verbatim: true,
      silent: true,
      system: false,
    });
  } catch {
    await copySnippet(code, "编辑器写入受限，已改为复制到剪贴板");
  }
}

/** 点击运行日志中的 Python 报错行号跳转到项目源码对应行。 */
export async function jumpToProjectLine(file: string | null, oneBasedLine: number) {
  const editor = maybeEditorService();
  const root = currentProjectRoot();
  if (!editor || !root) return;
  const rel = file && !file.startsWith("/") && !/^[A-Za-z]:/.test(file) ? file : null;
  const target = file && (file.startsWith("/") || /^[A-Za-z]:/.test(file))
    ? file
    : `${root.replace(/[\\/]+$/, "")}/${rel ?? "main.py"}`;
  try {
    await editor.openFile(target, {
      selection: { line: Math.max(0, oneBasedLine - 1), col: 0 },
      focus: true,
    });
  } catch {
    // 忽略不存在的路径
  }
}

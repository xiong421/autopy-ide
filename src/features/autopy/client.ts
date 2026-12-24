/**
 * AutoPy Studio 本地调试服务（`autopy-dev serve`）强类型 HTTP + SSE 客户端与纯逻辑辅助函数。
 */
import { call, commands } from "@/platform/ipc";
import type { AutoPyDaemonInfo } from "@/bindings";

export interface AdbDevice {
  serial: string;
  state: string;
  model: string;
  product: string;
  abi: string;
  sdk_int: number;
  screen_width: number;
  screen_height: number;
  deployed: boolean;
}

export interface AutoPyProjectConfig {
  name: string;
  entry: string;
  resources_dir: string;
  package: string;
  app_name: string;
  version_code: number;
  version_name: string;
  icon: string;
  abis: string[];
  mode: string;
  sign_key: string;
  endpoint: string;
  server_pubkey: string;
  cloud_task: string;
  default_token: string;
}

export interface ScreenCaptureResp {
  ok: boolean;
  frame_id: string;
  width: number;
  height: number;
  url: string;
}

export interface UiDumpNode {
  index: number;
  parent_index: number;
  depth: number;
  id: string;
  text: string;
  desc: string;
  class_name: string;
  package_name: string;
  bounds: [number, number, number, number];
  clickable: boolean;
  long_clickable: boolean;
  checkable: boolean;
  checked: boolean;
  scrollable: boolean;
  editable: boolean;
  enabled: boolean;
  visible: boolean;
  selected: boolean;
}

export interface UiDumpResp extends ScreenCaptureResp {
  source: string;
  nodes: UiDumpNode[];
}

export interface SelectorGenResp {
  chain: string;
  python_code: string;
  match_count: number;
  matched_indices: number[];
}

export interface ColorPointInput {
  x: number;
  y: number;
  hex: string;
  delta: string;
}

export interface MultiColorResp {
  mode: string;
  matched: boolean;
  hits: Array<{ x: number; y: number }>;
  elapsed_ms: number;
  python_code: string;
  colors?: string;
  relative_colors?: string;
  absolute_colors?: string;
}

export interface CropResp {
  ok: boolean;
  width: number;
  height: number;
  png_base64: string;
  saved_rel_path: string | null;
}

export interface FindImageHit {
  x: number;
  y: number;
  width: number;
  height: number;
  score: number;
}

export interface FindImageResp {
  matched: boolean;
  hits: FindImageHit[];
  elapsed_ms: number;
  python_code: string;
}

export interface DotOcrExtractResp {
  dict_line: string;
  hex: string;
  label: string;
  width: number;
  height: number;
  fg_count: number;
  preview_rows: string[];
}

export interface DotOcrTestResp {
  text: string;
  matches: Array<{ text: string; x: number; y: number; width: number; height: number; score: number }>;
  elapsed_ms: number;
  python_code: string;
}

export interface PackResult {
  ok: boolean;
  format: string;
  out_path: string;
  size_bytes: number;
  package_name?: string;
  app_name?: string;
  version_name?: string;
  cert_sha256?: string;
  v2_verified?: boolean;
  apbc_sha256?: string;
  elapsed_ms: number;
}

export interface DocsIndexGroup {
  id: string;
  title: string;
  items: Array<{ file: string; title: string; keywords?: string[] }>;
}

export interface DocsIndex {
  schema_version?: number;
  version?: string;
  groups?: DocsIndexGroup[];
  docs?: Array<{ file: string; title: string }>;
}

export interface LogLineEvent {
  run_id: string;
  serial: string;
  seq: number;
  ts_ms: number;
  stream: "stdout" | "stderr" | "system";
  line: string;
}

let cachedDaemon: AutoPyDaemonInfo | null = null;
let inflightDaemon: Promise<AutoPyDaemonInfo> | null = null;

export async function getDaemonInfo(forceRefresh = false): Promise<AutoPyDaemonInfo> {
  if (!forceRefresh && cachedDaemon) return cachedDaemon;
  if (!forceRefresh && inflightDaemon) return inflightDaemon;
  inflightDaemon = call(commands.autopyDaemonInfo())
    .then((info) => {
      cachedDaemon = info;
      return info;
    })
    .finally(() => {
      inflightDaemon = null;
    });
  return inflightDaemon;
}

export function resetDaemonCache() {
  cachedDaemon = null;
}

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const send = async (info: AutoPyDaemonInfo) => {
    const res = await fetch(`${info.baseUrl}${path}`, {
      ...init,
      headers: {
        "Content-Type": "application/json",
        "X-AutoPy-Token": info.token,
        ...(init?.headers ?? {}),
      },
    });
    const text = await res.text();
    let parsed: unknown = null;
    try {
      parsed = text ? JSON.parse(text) : {};
    } catch {
      throw new Error(`服务返回非 JSON 响应 (${res.status}): ${text.slice(0, 160)}`);
    }
    if (!res.ok) {
      const msg =
        typeof parsed === "object" && parsed !== null && "error" in parsed
          ? String((parsed as { error: unknown }).error)
          : `HTTP ${res.status}`;
      throw new Error(msg);
    }
    return parsed as T;
  };

  const info = await getDaemonInfo();
  try {
    return await send(info);
  } catch (err) {
    // 守护进程意外退出时自动拉起并重试一次
    if (err instanceof TypeError) {
      const fresh = await getDaemonInfo(true);
      return await send(fresh);
    }
    throw err;
  }
}

export async function buildAuthenticatedUrl(relativeUrl: string): Promise<string> {
  const info = await getDaemonInfo();
  const sep = relativeUrl.includes("?") ? "&" : "?";
  return `${info.baseUrl}${relativeUrl}${sep}token=${encodeURIComponent(info.token)}`;
}

export const autopyApi = {
  health: () => requestJson<{ ok: boolean; toolchain: Record<string, unknown> }>("/api/health"),
  devices: () => requestJson<{ ok: boolean; devices: AdbDevice[] }>("/api/devices"),
  connectDevice: (address: string) =>
    requestJson<{ ok: boolean; message: string }>("/api/devices/connect", {
      method: "POST",
      body: JSON.stringify({ address }),
    }),
  disconnectDevice: (address?: string) =>
    requestJson<{ ok: boolean; message: string }>("/api/devices/disconnect", {
      method: "POST",
      body: JSON.stringify({ address: address ?? "" }),
    }),
  deployRuntime: (serial: string, projectDir?: string) =>
    requestJson<{ ok: boolean; abi: string; pushed_runtime: boolean; synced_resources: number }>(
      "/api/devices/deploy",
      {
        method: "POST",
        body: JSON.stringify({ serial, project_dir: projectDir ?? "" }),
      },
    ),
  initProject: (projectDir: string, name: string, pkg: string) =>
    requestJson<{ ok: boolean; project_dir: string; config: AutoPyProjectConfig; synced_stubs: number }>(
      "/api/project/init",
      {
        method: "POST",
        body: JSON.stringify({ project_dir: projectDir, name, package: pkg }),
      },
    ),
  getProjectConfig: (dir: string) =>
    requestJson<{ ok: boolean; config: AutoPyProjectConfig }>(
      `/api/project/config?dir=${encodeURIComponent(dir)}`,
    ),
  saveProjectConfig: (projectDir: string, config: AutoPyProjectConfig) =>
    requestJson<{ ok: boolean; path: string; config: AutoPyProjectConfig }>("/api/project/config", {
      method: "POST",
      body: JSON.stringify({ project_dir: projectDir, config }),
    }),
  getProjectResources: (dir: string) =>
    requestJson<{
      resources_dir: string;
      images: Array<{ name: string; rel_path: string; size_bytes: number }>;
      fonts_text: string;
      colors_text: string;
    }>(`/api/project/resources?dir=${encodeURIComponent(dir)}`),
  startRun: (serial: string, projectDir: string, entry?: string) =>
    requestJson<{ ok: boolean; run_id: string; serial: string; entry: string }>("/api/run/start", {
      method: "POST",
      body: JSON.stringify({ serial, project_dir: projectDir, entry: entry ?? "" }),
    }),
  stopRun: (serial: string) =>
    requestJson<{ ok: boolean; stopped: boolean }>("/api/run/stop", {
      method: "POST",
      body: JSON.stringify({ serial }),
    }),
  captureScreen: (serial: string) =>
    requestJson<ScreenCaptureResp>("/api/capture/screen", {
      method: "POST",
      body: JSON.stringify({ serial }),
    }),
  captureUiDump: (serial: string) =>
    requestJson<UiDumpResp>("/api/capture/uidump", {
      method: "POST",
      body: JSON.stringify({ serial }),
    }),
  generateSelector: (frameId: string, nodeIndex: number, action: string) =>
    requestJson<SelectorGenResp>("/api/inspector/selector", {
      method: "POST",
      body: JSON.stringify({ frame_id: frameId, node_index: nodeIndex, action }),
    }),
  inspectPixel: (frameId: string, x: number, y: number) =>
    requestJson<{ x: number; y: number; hex: string; r: number; g: number; b: number }>("/api/vision/pixel", {
      method: "POST",
      body: JSON.stringify({ frame_id: frameId, x, y }),
    }),
  testMultiColor: (params: {
    frame_id: string;
    points?: ColorPointInput[];
    colors?: string;
    region: { x1: number; y1: number; x2: number; y2: number };
    sim: number;
    dir: number;
    mode: "find" | "detect";
  }) =>
    requestJson<MultiColorResp>("/api/vision/multi-color", {
      method: "POST",
      body: JSON.stringify(params),
    }),
  cropTemplate: (params: {
    frame_id: string;
    region: { x1: number; y1: number; x2: number; y2: number };
    project_dir?: string;
    save_name?: string;
  }) =>
    requestJson<CropResp>("/api/vision/crop", {
      method: "POST",
      body: JSON.stringify(params),
    }),
  testFindImage: (params: {
    frame_id: string;
    template_base64?: string;
    project_dir?: string;
    template_rel_path?: string;
    region: { x1: number; y1: number; x2: number; y2: number };
    sim: number;
    is_gray: boolean;
    is_transparent: boolean;
  }) =>
    requestJson<FindImageResp>("/api/vision/find-image", {
      method: "POST",
      body: JSON.stringify(params),
    }),
  extractDotOcrGlyph: (params: {
    frame_id: string;
    region: { x1: number; y1: number; x2: number; y2: number };
    threshold: string;
    label: string;
    trim: boolean;
  }) =>
    requestJson<DotOcrExtractResp>("/api/vision/dotocr/extract", {
      method: "POST",
      body: JSON.stringify(params),
    }),
  testDotOcr: (params: {
    frame_id: string;
    region: { x1: number; y1: number; x2: number; y2: number };
    threshold: string;
    sim: number;
    dict_content: string;
  }) =>
    requestJson<DotOcrTestResp>("/api/vision/dotocr/test", {
      method: "POST",
      body: JSON.stringify(params),
    }),
  saveColorEntry: (params: {
    project_dir: string;
    name: string;
    mode: string;
    colors: string;
    region: { x1: number; y1: number; x2: number; y2: number };
    sim: number;
    dir: number;
  }) =>
    requestJson<{ ok: boolean; path: string }>("/api/vision/save-color", {
      method: "POST",
      body: JSON.stringify(params),
    }),
  saveGlyphLine: (projectDir: string, dictLine: string) =>
    requestJson<{ ok: boolean; path: string }>("/api/vision/save-glyph", {
      method: "POST",
      body: JSON.stringify({ project_dir: projectDir, dict_line: dictLine }),
    }),
  keygen: (projectDir: string) =>
    requestJson<{ ok: boolean; server_ed25519_pub: string; apk_sign_key_path: string }>("/api/pack/keygen", {
      method: "POST",
      body: JSON.stringify({ project_dir: projectDir }),
    }),
  packBuild: (projectDir: string, format: "apk" | "bin") =>
    requestJson<PackResult>("/api/pack/build", {
      method: "POST",
      body: JSON.stringify({ project_dir: projectDir, format }),
    }),
  installApk: (serial: string, apkPath: string, launchPackage?: string) =>
    requestJson<{ ok: boolean; output: string; launched: boolean }>("/api/pack/install", {
      method: "POST",
      body: JSON.stringify({ serial, apk_path: apkPath, launch_package: launchPackage ?? "" }),
    }),
  docsIndex: () => requestJson<DocsIndex>("/api/docs/index"),
  docsFile: (name: string) =>
    requestJson<{ file: string; content: string }>(`/api/docs/file?name=${encodeURIComponent(name)}`),
};

/** 消费 `GET /api/run/logs` 的 SSE 实时日志流。 */
export async function streamRunLogs(
  runId: string,
  onLog: (ev: LogLineEvent) => void,
  onDone: (exitCode: number) => void,
  signal?: AbortSignal,
): Promise<void> {
  const info = await getDaemonInfo();
  const res = await fetch(`${info.baseUrl}/api/run/logs?run_id=${encodeURIComponent(runId)}`, {
    headers: { "X-AutoPy-Token": info.token },
    signal,
  });
  if (!res.ok || !res.body) {
    throw new Error(`日志流连接失败 (HTTP ${res.status})`);
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const parsed = parseSseChunk(buffer);
    buffer = parsed.rest;
    for (const msg of parsed.events) {
      if (msg.event === "log") {
        try {
          onLog(JSON.parse(msg.data) as LogLineEvent);
        } catch {
          // 忽略单行解析异常
        }
      } else if (msg.event === "done") {
        try {
          const d = JSON.parse(msg.data) as { exit_code?: number };
          onDone(typeof d.exit_code === "number" ? d.exit_code : 0);
        } catch {
          onDone(0);
        }
        return;
      }
    }
  }
}

export interface ParsedSseEvent {
  event: string;
  data: string;
}

/** 纯函数 SSE 分帧解析器（供客户端流式读取与 Vitest 单测复用）。 */
export function parseSseChunk(buffer: string): { events: ParsedSseEvent[]; rest: string } {
  const normalized = buffer.replaceAll("\r\n", "\n");
  const blocks = normalized.split("\n\n");
  const rest = blocks.pop() ?? "";
  const events: ParsedSseEvent[] = [];
  for (const block of blocks) {
    let event = "message";
    const dataLines: string[] = [];
    for (const line of block.split("\n")) {
      if (line.startsWith(":")) continue;
      if (line.startsWith("event:")) event = line.slice(6).trim();
      else if (line.startsWith("data:")) dataLines.push(line.slice(5).trimStart());
    }
    if (dataLines.length > 0) {
      events.push({ event, data: dataLines.join("\n") });
    }
  }
  return { events, rest };
}

/** 从 Python / PocketPy 报错日志中提取文件名与 1-based 行号（供点击跳转源码）。 */
export function extractPythonErrorLine(line: string): { file: string | null; line: number } | null {
  const withFile = /File\s+["']([^"']+)["'],\s+line\s+(\d+)/i.exec(line);
  if (withFile) {
    const num = Number.parseInt(withFile[2] ?? "", 10);
    if (Number.isFinite(num) && num > 0) {
      const f = withFile[1] ?? "";
      return { file: f === "<apbc>" || f === "<string>" ? null : f, line: num };
    }
  }
  const lineOnly = /\bline\s+(\d+)\b/i.exec(line);
  if (lineOnly) {
    const num = Number.parseInt(lineOnly[1] ?? "", 10);
    if (Number.isFinite(num) && num > 0) {
      return { file: null, line: num };
    }
  }
  return null;
}

/** 在控件树中定位包含点击坐标 `(x, y)` 的最小包围节点下标（优先叶子节点）。 */
export function findSmallestNodeAtPoint(nodes: readonly UiDumpNode[], x: number, y: number): number | null {
  let bestIdx: number | null = null;
  let bestArea = Number.POSITIVE_INFINITY;
  let bestDepth = -1;
  for (const node of nodes) {
    const [l, t, r, b] = node.bounds;
    if (r <= l || b <= t) continue;
    if (x < l || x > r || y < t || y > b) continue;
    const area = (r - l) * (b - t);
    if (area < bestArea || (area === bestArea && node.depth >= bestDepth)) {
      bestArea = area;
      bestDepth = node.depth;
      bestIdx = node.index;
    }
  }
  return bestIdx;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

/**
 * AutoPy Studio 前端特性入口：
 * 注册 5 大刚需面板（运行日志、图色与字库助手、控件树检查器、可视化打包、离线中文文档）、
 * 大屏图色编辑器、顶部设备运行工具条以及「新建 AutoPy 自动化项目」向导动作。
 */
import { registerActions } from "@/platform/actions";
import { open as openDialog } from "@/platform/dialog";
import { openProject } from "@/platform/project";
import { lazyComponent } from "@/ui";
import {
  editorService,
  notifications,
  registerEditorKind,
  registerTitleItem,
  registerToolWindow,
  toolWindowService,
  type EditorInput,
} from "@/workbench/contributions";
import { autopyApi } from "./client";
import { AutoPyTitleBarWidget } from "./DeviceRunPanel";
import { useAutoPy } from "./store";

const LazyRunPanel = lazyComponent<{ id: string }>(() =>
  import("./DeviceRunPanel").then((m) => m.DeviceRunPanel),
);
const LazyVisionSide = lazyComponent<{ id: string }>(() =>
  import("./VisionLabPanel").then((m) => () => <m.VisionLabPanel inEditor={false} />),
);
const LazyVisionEditor = lazyComponent<{ input: EditorInput }>(() =>
  import("./VisionLabPanel").then((m) => () => <m.VisionLabPanel inEditor={true} />),
);
const LazyInspector = lazyComponent<{ id: string }>(() =>
  import("./UiTreeInspectorPanel").then((m) => m.UiTreeInspectorPanel),
);
const LazyPackPanel = lazyComponent<{ id: string }>(() =>
  import("./PackWizardPanel").then((m) => m.PackWizardPanel),
);
const LazyDocsPanel = lazyComponent<{ id: string }>(() =>
  import("./DocsPanel").then((m) => m.DocsPanel),
);

async function createNewAutoPyProject() {
  const chosen = await openDialog({
    directory: true,
    multiple: false,
    title: "选择新 AutoPy 自动化项目的空目录",
  });
  const dir = typeof chosen === "string" ? chosen : null;
  if (!dir) return;
  const folderName = dir.replace(/[\\/]+$/, "").split(/[\\/]/).pop() || "AutoPyBot";
  const safePkg =
    "com.autopy." +
    (folderName
      .toLowerCase()
      .replace(/[^a-z0-9]/g, "")
      .replace(/^[0-9]+/, "") || "demo");

  try {
    const res = await autopyApi.initProject(dir, folderName, safePkg);
    notifications().notify({
      level: "info",
      title: "已创建 AutoPy 项目",
      body: `${res.project_dir}（已同步 ${res.synced_stubs} 个 Python 类型桩）`,
      verbatim: true,
    });
    await openProject(dir);
  } catch (e) {
    notifications().notify({
      level: "error",
      title: "创建 AutoPy 项目失败",
      body: e instanceof Error ? e.message : String(e),
      verbatim: true,
    });
  }
}

export function activate(): () => void {
  const disposers = [
    // 顶部标题栏：设备选择器 + 运行/停止 + 快捷入口
    registerTitleItem({
      id: "autopy.toolbar",
      align: "right",
      priority: 45,
      title: "AutoPy 真机运行栏",
      icon: "project-android",
      component: AutoPyTitleBarWidget,
    }),

    // 主编辑区大屏图色与点阵字库助手 Tab
    registerEditorKind({
      kind: "autopy-vision",
      title: () => "AutoPy 图色与点阵字库助手",
      icon: () => "image",
      standalone: true,
      singleton: true,
      keepAlive: true,
      component: LazyVisionEditor,
    }),

    // 底部工具窗：设备与实时运行日志
    registerToolWindow({
      id: "autopy-run",
      title: "AutoPy 运行",
      verbatim: true,
      icon: "toolwindow-run",
      anchor: "bottom",
      stripe: "shown",
      order: 15,
      requiresProject: false,
      component: LazyRunPanel,
    }),

    // 右侧工具窗：图色与点阵字库助手
    registerToolWindow({
      id: "autopy-vision",
      title: "AutoPy 图色",
      verbatim: true,
      icon: "image",
      anchor: "right",
      stripe: "shown",
      order: 20,
      requiresProject: false,
      component: LazyVisionSide,
    }),

    // 右侧工具窗：控件树检查器
    registerToolWindow({
      id: "autopy-inspector",
      title: "AutoPy 控件树",
      verbatim: true,
      icon: "toolwindow-hierarchy",
      anchor: "right",
      stripe: "shown",
      order: 21,
      requiresProject: false,
      component: LazyInspector,
    }),

    // 右侧工具窗：商业 APK 可视化打包
    registerToolWindow({
      id: "autopy-pack",
      title: "AutoPy 打包",
      verbatim: true,
      icon: "toolwindow-python-packages",
      anchor: "right",
      stripe: "shown",
      order: 22,
      requiresProject: false,
      component: LazyPackPanel,
    }),

    // 右侧工具窗：离线中文 API 文档
    registerToolWindow({
      id: "autopy-docs",
      title: "AutoPy 文档",
      verbatim: true,
      icon: "toolwindow-documentation",
      anchor: "right",
      stripe: "shown",
      order: 23,
      requiresProject: false,
      component: LazyDocsPanel,
    }),

    // 全局可搜索动作（Search Everywhere / Welcome 页调用）
    registerActions([
      {
        id: "autopy.newProject",
        title: "新建 AutoPy 自动化项目…",
        category: "AutoPy",
        icon: "project-android",
        keywords: ["autopy", "new project", "android", "自动化", "新建项目"],
        run: () => void createNewAutoPyProject(),
      },
      {
        id: "autopy.run",
        title: "AutoPy：在真机运行当前项目",
        category: "AutoPy",
        icon: "toolwindow-run",
        keywords: ["autopy", "run", "运行", "真机"],
        run: () => void useAutoPy.getState().startRun(),
      },
      {
        id: "autopy.stop",
        title: "AutoPy：停止真机脚本",
        category: "AutoPy",
        icon: "toolwindow-run",
        keywords: ["autopy", "stop", "停止"],
        run: () => void useAutoPy.getState().stopRun(),
      },
      {
        id: "autopy.openVisionLab",
        title: "AutoPy：打开图色与点阵字库助手（大屏）",
        category: "AutoPy",
        icon: "image",
        keywords: ["autopy", "vision", "color", "ocr", "图色", "找图", "字库"],
        run: () =>
          void editorService().openInput({ kind: "autopy-vision", key: "autopy-vision" }, { focus: true }),
      },
      {
        id: "autopy.openInspector",
        title: "AutoPy：打开控件树检查器",
        category: "AutoPy",
        icon: "toolwindow-hierarchy",
        keywords: ["autopy", "uiacc", "inspector", "控件树"],
        run: () => toolWindowService().show("autopy-inspector", true),
      },
      {
        id: "autopy.openPack",
        title: "AutoPy：打包商业 APK",
        category: "AutoPy",
        icon: "toolwindow-python-packages",
        keywords: ["autopy", "pack", "apk", "打包"],
        run: () => toolWindowService().show("autopy-pack", true),
      },
      {
        id: "autopy.openDocs",
        title: "AutoPy：打开中文 API 文档",
        category: "AutoPy",
        icon: "toolwindow-documentation",
        keywords: ["autopy", "docs", "文档", "api"],
        run: () => toolWindowService().show("autopy-docs", true),
      },
    ]),
  ];

  return () => {
    disposers.reverse().forEach((d) => d());
  };
}

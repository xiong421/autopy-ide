/**
 * AutoPy 图色与点阵字库助手：
 * - 实时截屏 Canvas + 无极缩放 + 9x9 像素放大镜
 * - 多点找色 / 绝对多点比色（直连真实 autopy-vision 实测命中标注 + 代码生成 + 保存至 colors.toml）
 * - 框选裁剪模板图 + 透明图模板找图实测
 * - 框选提取点阵字模（大漠/AutoGo 5 段格式）+ 实测 dotocr 识别
 */
import { useCallback, useEffect, useRef, useState, type MouseEvent } from "react";
import { editorService, notifications } from "@/workbench/contributions";
import {
  autopyApi,
  type ColorPointInput,
  type DotOcrExtractResp,
  type DotOcrTestResp,
  type FindImageResp,
  type MultiColorResp,
} from "./client";
import { copySnippet, currentProjectRoot, insertSnippetToEditor, useAutoPy } from "./store";
import styles from "./AutoPy.module.css";

type LabMode = "color" | "image" | "dotocr";

interface RectBox {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

interface LoupeState {
  clientX: number;
  clientY: number;
  imgX: number;
  imgY: number;
  hex: string;
}

export function VisionLabPanel({ inEditor = false }: { inEditor?: boolean }) {
  const frameId = useAutoPy((s) => s.frameId);
  const frameWidth = useAutoPy((s) => s.frameWidth);
  const frameHeight = useAutoPy((s) => s.frameHeight);
  const frameUrl = useAutoPy((s) => s.frameUrl);
  const capturing = useAutoPy((s) => s.capturing);
  const captureError = useAutoPy((s) => s.captureError);
  const captureScreen = useAutoPy((s) => s.captureScreen);

  const [tab, setTab] = useState<LabMode>("color");
  const [zoom, setZoom] = useState(0.5);
  const [dragMode, setDragMode] = useState<"pick" | "rect">("pick");
  const [region, setRegion] = useState<RectBox>({ x1: 0, y1: 0, x2: 0, y2: 0 });
  const [loupe, setLoupe] = useState<LoupeState | null>(null);

  // 多点找色 / 比色状态
  const [points, setPoints] = useState<ColorPointInput[]>([]);
  const [colorMode, setColorMode] = useState<"find" | "detect">("find");
  const [sim, setSim] = useState(0.9);
  const [dir, setDir] = useState(0);
  const [colorName, setColorName] = useState("btn_target");
  const [colorResult, setColorResult] = useState<MultiColorResp | null>(null);

  // 裁图找图状态
  const [tplName, setTplName] = useState("template_btn");
  const [tplBase64, setTplBase64] = useState<string | null>(null);
  const [tplSavedPath, setTplSavedPath] = useState<string>("resources/images/template_btn.png");
  const [tplGray, setTplGray] = useState(false);
  const [tplTrans, setTplTrans] = useState(false);
  const [tplSim, setTplSim] = useState(0.85);
  const [imgResult, setImgResult] = useState<FindImageResp | null>(null);

  // 点阵字库状态
  const [ocrThreshold, setOcrThreshold] = useState("FFFFFF-151515");
  const [ocrLabel, setOcrLabel] = useState("0");
  const [ocrDict, setOcrDict] = useState("");
  const [glyphOut, setGlyphOut] = useState<DotOcrExtractResp | null>(null);
  const [ocrOut, setOcrOut] = useState<DotOcrTestResp | null>(null);

  const [busyMsg, setBusyMsg] = useState<string | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const imgRef = useRef<HTMLImageElement | null>(null);
  const offscreenRef = useRef<HTMLCanvasElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const loupeCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const draggingStartRef = useRef<{ x: number; y: number } | null>(null);

  // 加载原始图片到离屏 Canvas，便于零延迟像素吸色与放大镜绘制
  useEffect(() => {
    if (!frameUrl) return;
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      imgRef.current = img;
      const off = document.createElement("canvas");
      off.width = img.naturalWidth;
      off.height = img.naturalHeight;
      const ctx = off.getContext("2d", { willReadFrequently: true });
      ctx?.drawImage(img, 0, 0);
      offscreenRef.current = off;
      // 首次按高度自动适配一个舒适缩放比
      setZoom((prev) => (prev === 0.5 && img.naturalHeight > 1400 ? 0.35 : prev));
      redrawCanvas();
    };
    img.src = frameUrl;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [frameUrl]);

  const redrawCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    const img = imgRef.current;
    if (!canvas || !img) return;
    const w = Math.max(1, Math.round(img.naturalWidth * zoom));
    const h = Math.max(1, Math.round(img.naturalHeight * zoom));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.imageSmoothingEnabled = zoom < 1;
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);

    // 绘制框选区域
    if (region.x2 > region.x1 && region.y2 > region.y1) {
      ctx.strokeStyle = "#35a4f0";
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 3]);
      ctx.strokeRect(
        region.x1 * zoom,
        region.y1 * zoom,
        (region.x2 - region.x1) * zoom,
        (region.y2 - region.y1) * zoom,
      );
      ctx.setLineDash([]);
    }

    // 绘制已采集的多点锚点
    points.forEach((pt, idx) => {
      const px = pt.x * zoom;
      const py = pt.y * zoom;
      ctx.strokeStyle = idx === 0 ? "#ffcc00" : "#54d6ff";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(px, py, 5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = "#000000aa";
      ctx.fillRect(px + 6, py - 9, 18, 14);
      ctx.fillStyle = "#ffffff";
      ctx.font = "11px monospace";
      ctx.fillText(String(idx + 1), px + 9, py + 2);
    });

    // 绘制多点找色实测命中点
    if (colorResult?.hits?.length) {
      for (const hit of colorResult.hits) {
        const hx = hit.x * zoom;
        const hy = hit.y * zoom;
        ctx.strokeStyle = "#49d16c";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(hx - 10, hy);
        ctx.lineTo(hx + 10, hy);
        ctx.moveTo(hx, hy - 10);
        ctx.lineTo(hx, hy + 10);
        ctx.stroke();
      }
    }

    // 绘制模板找图实测命中框
    if (imgResult?.hits?.length) {
      for (const hit of imgResult.hits) {
        ctx.strokeStyle = "#49d16c";
        ctx.lineWidth = 2;
        ctx.strokeRect(hit.x * zoom, hit.y * zoom, hit.width * zoom, hit.height * zoom);
        ctx.fillStyle = "rgba(30, 140, 60, 0.88)";
        ctx.fillRect(hit.x * zoom, Math.max(0, hit.y * zoom - 16), 72, 16);
        ctx.fillStyle = "#ffffff";
        ctx.font = "11px monospace";
        ctx.fillText(`${(hit.score * 100).toFixed(1)}%`, hit.x * zoom + 4, Math.max(12, hit.y * zoom - 4));
      }
    }

    // 绘制点阵 OCR 命中框
    if (ocrOut?.matches?.length) {
      for (const m of ocrOut.matches) {
        ctx.strokeStyle = "#f5a623";
        ctx.lineWidth = 1.5;
        ctx.strokeRect(m.x * zoom, m.y * zoom, m.width * zoom, m.height * zoom);
      }
    }
  }, [zoom, region, points, colorResult, imgResult, ocrOut]);

  useEffect(() => {
    redrawCanvas();
  }, [redrawCanvas]);

  const readPixelHex = (x: number, y: number): string => {
    const off = offscreenRef.current;
    if (!off) return "000000";
    const ctx = off.getContext("2d", { willReadFrequently: true });
    if (!ctx) return "000000";
    const cx = Math.max(0, Math.min(off.width - 1, x));
    const cy = Math.max(0, Math.min(off.height - 1, y));
    const d = ctx.getImageData(cx, cy, 1, 1).data;
    const toHex = (n: number | undefined) => (n ?? 0).toString(16).padStart(2, "0").toUpperCase();
    return `${toHex(d[0])}${toHex(d[1])}${toHex(d[2])}`;
  };

  const toImgCoords = (e: MouseEvent<HTMLCanvasElement>): { x: number; y: number } => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.max(0, Math.min(frameWidth - 1, Math.floor((e.clientX - rect.left) / zoom)));
    const y = Math.max(0, Math.min(frameHeight - 1, Math.floor((e.clientY - rect.top) / zoom)));
    return { x, y };
  };

  const updateLoupe = (e: MouseEvent<HTMLCanvasElement>, imgX: number, imgY: number) => {
    const hex = readPixelHex(imgX, imgY);
    setLoupe({ clientX: e.clientX, clientY: e.clientY, imgX, imgY, hex });
    const lCanvas = loupeCanvasRef.current;
    const off = offscreenRef.current;
    if (lCanvas && off) {
      const ctx = lCanvas.getContext("2d");
      if (ctx) {
        ctx.imageSmoothingEnabled = false;
        ctx.clearRect(0, 0, lCanvas.width, lCanvas.height);
        ctx.drawImage(off, imgX - 4, imgY - 4, 9, 9, 0, 0, 90, 90);
        ctx.strokeStyle = "#ffcc00";
        ctx.lineWidth = 2;
        ctx.strokeRect(40, 40, 10, 10);
      }
    }
  };

  const handleMouseDown = (e: MouseEvent<HTMLCanvasElement>) => {
    if (!frameWidth || !frameHeight) return;
    const { x, y } = toImgCoords(e);
    if (dragMode === "rect" || tab !== "color") {
      draggingStartRef.current = { x, y };
      setRegion({ x1: x, y1: y, x2: x + 1, y2: y + 1 });
    } else {
      const hex = readPixelHex(x, y);
      setPoints((prev) => [...prev, { x, y, hex, delta: "050505" }]);
    }
  };

  const handleMouseMove = (e: MouseEvent<HTMLCanvasElement>) => {
    if (!frameWidth || !frameHeight) return;
    const { x, y } = toImgCoords(e);
    updateLoupe(e, x, y);
    const start = draggingStartRef.current;
    if (start) {
      setRegion({
        x1: Math.min(start.x, x),
        y1: Math.min(start.y, y),
        x2: Math.max(start.x, x) + 1,
        y2: Math.max(start.y, y) + 1,
      });
    }
  };

  const handleMouseUp = () => {
    draggingStartRef.current = null;
  };

  const runMultiColorTest = async () => {
    if (!frameId || points.length === 0) return;
    setBusyMsg("正在运行真实 autopy-vision 多点找色…");
    setErrMsg(null);
    try {
      const res = await autopyApi.testMultiColor({
        frame_id: frameId,
        points,
        region,
        sim,
        dir,
        mode: colorMode,
      });
      setColorResult(res);
    } catch (e) {
      setErrMsg(e instanceof Error ? e.message : String(e));
    } finally {
      setBusyMsg(null);
    }
  };

  const saveColorToProject = async () => {
    const root = currentProjectRoot();
    if (!root || !colorResult?.colors) {
      setErrMsg("请先打开项目并完成一次找色实测");
      return;
    }
    try {
      const res = await autopyApi.saveColorEntry({
        project_dir: root,
        name: colorName,
        mode: colorMode,
        colors: colorResult.colors,
        region,
        sim,
        dir,
      });
      notifications().notify({
        level: "info",
        title: "已写入项目图色表",
        body: res.path,
        verbatim: true,
      });
    } catch (e) {
      setErrMsg(e instanceof Error ? e.message : String(e));
    }
  };

  const cropAndSaveTemplate = async (saveToDisk: boolean) => {
    if (!frameId || region.x2 <= region.x1 || region.y2 <= region.y1) {
      setErrMsg("请先在左侧截图上拖拽框选目标区域");
      return;
    }
    setBusyMsg("正在裁剪模板 PNG…");
    setErrMsg(null);
    try {
      const root = currentProjectRoot() ?? undefined;
      const res = await autopyApi.cropTemplate({
        frame_id: frameId,
        region,
        project_dir: saveToDisk ? root : undefined,
        save_name: saveToDisk ? tplName : undefined,
      });
      setTplBase64(res.png_base64);
      if (res.saved_rel_path) {
        setTplSavedPath(res.saved_rel_path);
        notifications().notify({
          level: "info",
          title: "模板已保存到项目",
          body: `${res.saved_rel_path} (${res.width}×${res.height})`,
          verbatim: true,
        });
      }
    } catch (e) {
      setErrMsg(e instanceof Error ? e.message : String(e));
    } finally {
      setBusyMsg(null);
    }
  };

  const runFindImageTest = async () => {
    if (!frameId || !tplBase64) {
      setErrMsg("请先裁剪模板图");
      return;
    }
    setBusyMsg("正在运行真实 autopy-vision 模板找图…");
    setErrMsg(null);
    try {
      const res = await autopyApi.testFindImage({
        frame_id: frameId,
        template_base64: tplBase64,
        template_rel_path: tplSavedPath,
        region: { x1: 0, y1: 0, x2: 0, y2: 0 },
        sim: tplSim,
        is_gray: tplGray,
        is_transparent: tplTrans,
      });
      setImgResult(res);
    } catch (e) {
      setErrMsg(e instanceof Error ? e.message : String(e));
    } finally {
      setBusyMsg(null);
    }
  };

  const runExtractGlyph = async () => {
    if (!frameId || region.x2 <= region.x1 || region.y2 <= region.y1) {
      setErrMsg("请先框选单个文字区域");
      return;
    }
    setBusyMsg("正在提取大漠/AutoGo 点阵字模…");
    setErrMsg(null);
    try {
      const res = await autopyApi.extractDotOcrGlyph({
        frame_id: frameId,
        region,
        threshold: ocrThreshold,
        label: ocrLabel,
        trim: true,
      });
      setGlyphOut(res);
      setOcrDict((prev) => (prev.trim() ? `${prev.trim()}\n${res.dict_line}` : res.dict_line));
    } catch (e) {
      setErrMsg(e instanceof Error ? e.message : String(e));
    } finally {
      setBusyMsg(null);
    }
  };

  const saveGlyphToProject = async () => {
    const root = currentProjectRoot();
    if (!root || !glyphOut) {
      setErrMsg("请先打开项目并提取字模");
      return;
    }
    try {
      const res = await autopyApi.saveGlyphLine(root, glyphOut.dict_line);
      notifications().notify({
        level: "info",
        title: "已追加到项目点阵字库",
        body: res.path,
        verbatim: true,
      });
    } catch (e) {
      setErrMsg(e instanceof Error ? e.message : String(e));
    }
  };

  const runDotOcrTest = async () => {
    if (!frameId || !ocrDict.trim()) {
      setErrMsg("请先提取或粘贴至少一条点阵字模");
      return;
    }
    setBusyMsg("正在运行真实 autopy-vision 点阵 OCR 识别…");
    setErrMsg(null);
    try {
      const res = await autopyApi.testDotOcr({
        frame_id: frameId,
        region,
        threshold: ocrThreshold,
        sim,
        dict_content: ocrDict,
      });
      setOcrOut(res);
    } catch (e) {
      setErrMsg(e instanceof Error ? e.message : String(e));
    } finally {
      setBusyMsg(null);
    }
  };

  return (
    <div className={styles.panel}>
      <div className={styles.toolbar}>
        <button
          type="button"
          className={`${styles.btn} ${styles.btnPrimary}`}
          onClick={() => void captureScreen()}
          disabled={capturing}
        >
          {capturing ? "截屏中…" : "抓取手机屏幕"}
        </button>
        <button type="button" className={styles.btn} onClick={() => setZoom((z) => Math.max(0.15, +(z - 0.1).toFixed(2)))}>
          缩小
        </button>
        <span>{Math.round(zoom * 100)}%</span>
        <button type="button" className={styles.btn} onClick={() => setZoom((z) => Math.min(4, +(z + 0.15).toFixed(2)))}>
          放大
        </button>
        {tab === "color" && (
          <>
            <button
              type="button"
              className={`${styles.btn} ${dragMode === "pick" ? styles.btnPrimary : ""}`}
              onClick={() => setDragMode("pick")}
            >
              点选采色
            </button>
            <button
              type="button"
              className={`${styles.btn} ${dragMode === "rect" ? styles.btnPrimary : ""}`}
              onClick={() => setDragMode("rect")}
            >
              框选查找区域
            </button>
          </>
        )}
        <span style={{ color: "var(--fg-muted)" }}>
          区域: [{region.x1}, {region.y1}, {region.x2}, {region.y2}]
        </span>
        <button type="button" className={styles.btn} onClick={() => setRegion({ x1: 0, y1: 0, x2: 0, y2: 0 })}>
          全屏区域
        </button>
        {!inEditor && (
          <button
            type="button"
            className={styles.btn}
            onClick={() =>
              void editorService().openInput({ kind: "autopy-vision", key: "autopy-vision" }, { focus: true })
            }
          >
            主编辑区大屏打开
          </button>
        )}
      </div>

      {(captureError || errMsg || busyMsg) && (
        <div className={styles.toolbar} style={{ padding: "4px 8px" }}>
          {busyMsg && <span className={styles.badgeWarn}>{busyMsg}</span>}
          {(captureError || errMsg) && <span className={styles.badgeErr}>{captureError || errMsg}</span>}
        </div>
      )}

      <div className={styles.splitRow}>
        <div className={styles.canvasHost}>
          {frameUrl ? (
            <canvas
              ref={canvasRef}
              style={{ cursor: dragMode === "pick" && tab === "color" ? "crosshair" : "cell" }}
              onMouseDown={handleMouseDown}
              onMouseMove={handleMouseMove}
              onMouseUp={handleMouseUp}
              onMouseLeave={() => {
                draggingStartRef.current = null;
                setLoupe(null);
              }}
            />
          ) : (
            <div style={{ margin: "auto", color: "#9da3b0", textAlign: "center" }}>
              点击左上角「抓取手机屏幕」开始像素吸色、多点找色、透明图裁图或点阵字库提取。
            </div>
          )}
        </div>

        <div className={styles.sidePane}>
          <div className={styles.tabs} style={{ padding: 0 }}>
            <button
              type="button"
              className={`${styles.tab} ${tab === "color" ? styles.tabActive : ""}`}
              onClick={() => setTab("color")}
            >
              多点找色
            </button>
            <button
              type="button"
              className={`${styles.tab} ${tab === "image" ? styles.tabActive : ""}`}
              onClick={() => setTab("image")}
            >
              模板找图
            </button>
            <button
              type="button"
              className={`${styles.tab} ${tab === "dotocr" ? styles.tabActive : ""}`}
              onClick={() => setTab("dotocr")}
            >
              点阵字库
            </button>
          </div>

          {tab === "color" && (
            <>
              <div className={styles.card}>
                <div className={styles.fieldRow}>
                  <span className={styles.fieldLabel}>匹配模式</span>
                  <select
                    className={styles.input}
                    value={colorMode}
                    onChange={(e) => setColorMode(e.target.value === "detect" ? "detect" : "find")}
                  >
                    <option value="find">区域多点找色 (相对偏移)</option>
                    <option value="detect">固定多点比色 (绝对坐标)</option>
                  </select>
                </div>
                <div className={styles.fieldRow}>
                  <span className={styles.fieldLabel}>相似度</span>
                  <input
                    className={styles.input}
                    type="number"
                    min={0.1}
                    max={1}
                    step={0.05}
                    value={sim}
                    onChange={(e) => setSim(Number(e.target.value) || 0.9)}
                    style={{ width: 70 }}
                  />
                  <span style={{ color: "var(--fg-muted)" }}>方向</span>
                  <select className={styles.input} value={dir} onChange={(e) => setDir(Number(e.target.value))}>
                    <option value={0}>0 左上→右下</option>
                    <option value={1}>1 右上→左下</option>
                    <option value={2}>2 左下→右上</option>
                    <option value={3}>3 右下→左上</option>
                  </select>
                </div>
                <div className={styles.fieldRow}>
                  <button
                    type="button"
                    className={`${styles.btn} ${styles.btnPrimary}`}
                    onClick={() => void runMultiColorTest()}
                    disabled={!frameId || points.length === 0}
                  >
                    本机同源实测
                  </button>
                  <button
                    type="button"
                    className={styles.btn}
                    onClick={() => {
                      setPoints([]);
                      setColorResult(null);
                    }}
                  >
                    清空采点
                  </button>
                </div>
              </div>

              <div className={styles.card}>
                <div style={{ fontWeight: 600 }}>已采集点位 ({points.length})</div>
                {points.length === 0 ? (
                  <div style={{ color: "var(--fg-muted)" }}>在左侧截图上直接点击即可采集像素颜色与偏色。</div>
                ) : (
                  points.map((pt, idx) => (
                    <div key={`${pt.x}-${pt.y}-${idx}`} className={styles.fieldRow}>
                      <span className={styles.swatch} style={{ background: `#${pt.hex}` }} />
                      <span style={{ fontFamily: "var(--font-mono)", fontSize: 11 }}>
                        #{idx + 1} ({pt.x},{pt.y}) {pt.hex}
                      </span>
                      <input
                        className={styles.input}
                        style={{ width: 64, fontFamily: "var(--font-mono)" }}
                        value={pt.delta}
                        title="三通道偏色"
                        onChange={(e) =>
                          setPoints((prev) =>
                            prev.map((item, i) => (i === idx ? { ...item, delta: e.target.value } : item)),
                          )
                        }
                      />
                      <button
                        type="button"
                        className={styles.btn}
                        onClick={() => setPoints((prev) => prev.filter((_, i) => i !== idx))}
                      >
                        ×
                      </button>
                    </div>
                  ))
                )}
              </div>

              {colorResult && (
                <div className={styles.card}>
                  <div className={styles.fieldRow}>
                    <span className={colorResult.matched ? styles.badgeOk : styles.badgeErr}>
                      {colorResult.matched
                        ? `命中 (${colorResult.hits.length || 1} 处)`
                        : "未命中"}
                    </span>
                    <span style={{ color: "var(--fg-muted)" }}>耗时 {colorResult.elapsed_ms.toFixed(2)} ms</span>
                  </div>
                  <pre className={styles.codeBox}>{colorResult.python_code}</pre>
                  <div className={styles.fieldRow}>
                    <button type="button" className={styles.btn} onClick={() => void copySnippet(colorResult.python_code)}>
                      复制代码
                    </button>
                    <button
                      type="button"
                      className={`${styles.btn} ${styles.btnPrimary}`}
                      onClick={() => void insertSnippetToEditor(colorResult.python_code)}
                    >
                      插入编辑器
                    </button>
                  </div>
                  <div className={styles.fieldRow}>
                    <input
                      className={styles.input}
                      style={{ flex: 1 }}
                      value={colorName}
                      onChange={(e) => setColorName(e.target.value)}
                      placeholder="保存条目名"
                    />
                    <button type="button" className={styles.btn} onClick={() => void saveColorToProject()}>
                      存至 colors.toml
                    </button>
                  </div>
                </div>
              )}
            </>
          )}

          {tab === "image" && (
            <>
              <div className={styles.card}>
                <div style={{ color: "var(--fg-muted)" }}>在左侧截图上直接拖拽框选需要截取的小图区域。</div>
                <div className={styles.fieldRow}>
                  <span className={styles.fieldLabel}>模板文件名</span>
                  <input
                    className={styles.input}
                    style={{ flex: 1 }}
                    value={tplName}
                    onChange={(e) => setTplName(e.target.value)}
                  />
                </div>
                <div className={styles.fieldRow}>
                  <button type="button" className={styles.btn} onClick={() => void cropAndSaveTemplate(false)}>
                    预览裁剪
                  </button>
                  <button
                    type="button"
                    className={`${styles.btn} ${styles.btnPrimary}`}
                    onClick={() => void cropAndSaveTemplate(true)}
                  >
                    裁剪并存至 resources/images
                  </button>
                </div>
                {tplBase64 && (
                  <div style={{ padding: 6, background: "#111", borderRadius: 4, textAlign: "center" }}>
                    <img
                      src={`data:image/png;base64,${tplBase64}`}
                      alt="模板预览"
                      style={{ maxWidth: "100%", maxHeight: 100, imageRendering: "pixelated" }}
                    />
                  </div>
                )}
                <div className={styles.fieldRow}>
                  <label>
                    <input type="checkbox" checked={tplTrans} onChange={(e) => setTplTrans(e.target.checked)} /> 透明图
                    (左上角透明键)
                  </label>
                  <label>
                    <input type="checkbox" checked={tplGray} onChange={(e) => setTplGray(e.target.checked)} /> 灰度
                  </label>
                </div>
                <div className={styles.fieldRow}>
                  <span className={styles.fieldLabel}>相似度</span>
                  <input
                    className={styles.input}
                    type="number"
                    min={0.1}
                    max={1}
                    step={0.05}
                    value={tplSim}
                    onChange={(e) => setTplSim(Number(e.target.value) || 0.85)}
                    style={{ width: 70 }}
                  />
                  <button
                    type="button"
                    className={`${styles.btn} ${styles.btnPrimary}`}
                    onClick={() => void runFindImageTest()}
                    disabled={!tplBase64}
                  >
                    同源实测找图
                  </button>
                </div>
              </div>

              {imgResult && (
                <div className={styles.card}>
                  <div className={styles.fieldRow}>
                    <span className={imgResult.matched ? styles.badgeOk : styles.badgeErr}>
                      {imgResult.matched ? `命中 ${imgResult.hits.length} 处` : "未命中"}
                    </span>
                    <span style={{ color: "var(--fg-muted)" }}>耗时 {imgResult.elapsed_ms.toFixed(2)} ms</span>
                  </div>
                  <pre className={styles.codeBox}>{imgResult.python_code}</pre>
                  <div className={styles.fieldRow}>
                    <button type="button" className={styles.btn} onClick={() => void copySnippet(imgResult.python_code)}>
                      复制代码
                    </button>
                    <button
                      type="button"
                      className={`${styles.btn} ${styles.btnPrimary}`}
                      onClick={() => void insertSnippetToEditor(imgResult.python_code)}
                    >
                      插入编辑器
                    </button>
                  </div>
                </div>
              )}
            </>
          )}

          {tab === "dotocr" && (
            <>
              <div className={styles.card}>
                <div className={styles.fieldRow}>
                  <span className={styles.fieldLabel}>偏色/阈值</span>
                  <input
                    className={styles.input}
                    style={{ flex: 1, fontFamily: "var(--font-mono)" }}
                    value={ocrThreshold}
                    onChange={(e) => setOcrThreshold(e.target.value)}
                    placeholder="如 FFFFFF-151515 或 180 或 <80"
                  />
                </div>
                <div className={styles.fieldRow}>
                  <span className={styles.fieldLabel}>目标文字</span>
                  <input
                    className={styles.input}
                    style={{ width: 80 }}
                    value={ocrLabel}
                    onChange={(e) => setOcrLabel(e.target.value)}
                  />
                  <button type="button" className={`${styles.btn} ${styles.btnPrimary}`} onClick={() => void runExtractGlyph()}>
                    框选提取字模
                  </button>
                </div>
                {glyphOut && (
                  <>
                    <div style={{ fontSize: 11, color: "var(--fg-muted)" }}>
                      尺寸 {glyphOut.width}×{glyphOut.height}，有效点数 {glyphOut.fg_count}
                    </div>
                    <pre className={styles.dotGrid}>{glyphOut.preview_rows.join("\n")}</pre>
                    <div className={styles.fieldRow}>
                      <button type="button" className={styles.btn} onClick={() => void copySnippet(glyphOut.dict_line, "字模已复制")}>
                        复制字模串
                      </button>
                      <button type="button" className={styles.btn} onClick={() => void saveGlyphToProject()}>
                        追加至 fonts.txt
                      </button>
                    </div>
                  </>
                )}
              </div>

              <div className={styles.card}>
                <div style={{ fontWeight: 600 }}>测试字库缓冲（一行一字模）</div>
                <textarea
                  className={styles.textarea}
                  rows={4}
                  value={ocrDict}
                  onChange={(e) => setOcrDict(e.target.value)}
                  placeholder="粘贴或提取点阵字模行…"
                />
                <button type="button" className={`${styles.btn} ${styles.btnPrimary}`} onClick={() => void runDotOcrTest()}>
                  对当前框选区域实测 OCR
                </button>
                {ocrOut && (
                  <>
                    <div>
                      识别结果：<span className={styles.badgeOk}>{ocrOut.text || "(空)"}</span>{" "}
                      <span style={{ color: "var(--fg-muted)" }}>{ocrOut.elapsed_ms.toFixed(2)} ms</span>
                    </div>
                    <pre className={styles.codeBox}>{ocrOut.python_code}</pre>
                    <div className={styles.fieldRow}>
                      <button type="button" className={styles.btn} onClick={() => void copySnippet(ocrOut.python_code)}>
                        复制代码
                      </button>
                      <button
                        type="button"
                        className={`${styles.btn} ${styles.btnPrimary}`}
                        onClick={() => void insertSnippetToEditor(ocrOut.python_code)}
                      >
                        插入编辑器
                      </button>
                    </div>
                  </>
                )}
              </div>
            </>
          )}
        </div>
      </div>

      {loupe && (
        <div
          className={styles.loupe}
          style={{ left: Math.min(window.innerWidth - 140, loupe.clientX + 18), top: Math.max(8, loupe.clientY - 120) }}
        >
          <canvas ref={loupeCanvasRef} width={90} height={90} style={{ display: "block", borderRadius: 3 }} />
          <div style={{ marginTop: 4 }}>
            <span className={styles.swatch} style={{ background: `#${loupe.hex}`, marginRight: 5 }} />#{loupe.hex}
          </div>
          <div>
            ({loupe.imgX}, {loupe.imgY})
          </div>
        </div>
      )}
    </div>
  );
}

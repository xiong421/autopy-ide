/**
 * AutoPy 控件树检查器（`uiacc` Inspector）：
 * - 一键抓取原生 uiacc 控件树 + 同步截屏
 * - 点击画面任意点反选最小包围节点，点击树节点高亮边界框
 * - 智能生成唯一 `autopy.uiacc` 选择器代码并实时统计匹配数
 */
import { useEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import { autopyApi, findSmallestNodeAtPoint, type SelectorGenResp } from "./client";
import { copySnippet, insertSnippetToEditor, useAutoPy } from "./store";
import styles from "./AutoPy.module.css";

export function UiTreeInspectorPanel() {
  const frameId = useAutoPy((s) => s.frameId);
  const frameWidth = useAutoPy((s) => s.frameWidth);
  const frameHeight = useAutoPy((s) => s.frameHeight);
  const frameUrl = useAutoPy((s) => s.frameUrl);
  const dumpingUi = useAutoPy((s) => s.dumpingUi);
  const uiSource = useAutoPy((s) => s.uiSource);
  const uiNodes = useAutoPy((s) => s.uiNodes);
  const selectedNodeIndex = useAutoPy((s) => s.selectedNodeIndex);
  const matchedNodeIndices = useAutoPy((s) => s.matchedNodeIndices);
  const captureError = useAutoPy((s) => s.captureError);
  const captureUiDump = useAutoPy((s) => s.captureUiDump);
  const selectUiNode = useAutoPy((s) => s.selectUiNode);
  const setMatchedNodes = useAutoPy((s) => s.setMatchedNodes);

  const [search, setSearch] = useState("");
  const [action, setAction] = useState("click");
  const [selectorResp, setSelectorResp] = useState<SelectorGenResp | null>(null);
  const [selErr, setSelErr] = useState<string | null>(null);

  const imgRef = useRef<HTMLImageElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const selectedNode = useMemo(
    () => (selectedNodeIndex !== null ? uiNodes[selectedNodeIndex] ?? null : null),
    [uiNodes, selectedNodeIndex],
  );

  const filteredNodes = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return uiNodes;
    return uiNodes.filter(
      (n) =>
        n.text.toLowerCase().includes(q) ||
        n.id.toLowerCase().includes(q) ||
        n.desc.toLowerCase().includes(q) ||
        n.class_name.toLowerCase().includes(q),
    );
  }, [uiNodes, search]);

  // 自动生成当前选中节点的推荐选择器并校验匹配数
  useEffect(() => {
    if (!frameId || selectedNodeIndex === null) {
      setSelectorResp(null);
      return;
    }
    let cancelled = false;
    setSelErr(null);
    void autopyApi
      .generateSelector(frameId, selectedNodeIndex, action)
      .then((res) => {
        if (cancelled) return;
        setSelectorResp(res);
        setMatchedNodes(res.matched_indices);
      })
      .catch((e: unknown) => {
        if (!cancelled) setSelErr(e instanceof Error ? e.message : String(e));
      });
    return () => {
      cancelled = true;
    };
  }, [frameId, selectedNodeIndex, action, setMatchedNodes]);

  // 绘制缩略手机画面 + 选中节点红框 + 全部匹配节点绿框
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !frameUrl) return;
    const draw = (img: HTMLImageElement) => {
      const maxW = 240;
      const scale = Math.min(maxW / Math.max(1, img.naturalWidth), 420 / Math.max(1, img.naturalHeight));
      const w = Math.max(1, Math.round(img.naturalWidth * scale));
      const h = Math.max(1, Math.round(img.naturalHeight * scale));
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.drawImage(img, 0, 0, w, h);

      for (const idx of matchedNodeIndices) {
        const n = uiNodes[idx];
        if (!n) continue;
        const [l, t, r, b] = n.bounds;
        ctx.strokeStyle = "rgba(73, 209, 108, 0.85)";
        ctx.lineWidth = 1.5;
        ctx.strokeRect(l * scale, t * scale, (r - l) * scale, (b - t) * scale);
      }
      if (selectedNode) {
        const [l, t, r, b] = selectedNode.bounds;
        ctx.fillStyle = "rgba(247, 84, 100, 0.16)";
        ctx.fillRect(l * scale, t * scale, (r - l) * scale, (b - t) * scale);
        ctx.strokeStyle = "#f75464";
        ctx.lineWidth = 2;
        ctx.strokeRect(l * scale, t * scale, (r - l) * scale, (b - t) * scale);
      }
    };

    if (imgRef.current && imgRef.current.src === frameUrl && imgRef.current.complete) {
      draw(imgRef.current);
      return;
    }
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      imgRef.current = img;
      draw(img);
    };
    img.src = frameUrl;
  }, [frameUrl, selectedNode, matchedNodeIndices, uiNodes]);

  const handleCanvasClick = (e: MouseEvent<HTMLCanvasElement>) => {
    if (!frameWidth || !frameHeight) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.round(((e.clientX - rect.left) / Math.max(1, rect.width)) * frameWidth);
    const y = Math.round(((e.clientY - rect.top) / Math.max(1, rect.height)) * frameHeight);
    const hit = findSmallestNodeAtPoint(uiNodes, x, y);
    if (hit !== null) selectUiNode(hit);
  };

  return (
    <div className={styles.panel}>
      <div className={styles.toolbar}>
        <button
          type="button"
          className={`${styles.btn} ${styles.btnPrimary}`}
          onClick={() => void captureUiDump()}
          disabled={dumpingUi}
        >
          {dumpingUi ? "抓取控件树中…" : "刷新屏幕与控件树"}
        </button>
        {uiSource && (
          <span className={styles.badgeOk}>
            {uiSource === "uiacc" ? "原生 uiacc" : "uiautomator"} · {uiNodes.length} 节点
          </span>
        )}
        <input
          className={styles.input}
          style={{ flex: 1, minWidth: 100 }}
          placeholder="搜索 text / id / desc / class…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      {(captureError || selErr) && (
        <div className={styles.toolbar}>
          <span className={styles.badgeErr}>{captureError || selErr}</span>
        </div>
      )}

      <div className={styles.scrollArea} style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {frameUrl && (
          <div style={{ textAlign: "center", background: "#14161a", padding: 6, borderRadius: 6 }}>
            <canvas ref={canvasRef} style={{ cursor: "crosshair", maxWidth: "100%" }} onClick={handleCanvasClick} />
            <div style={{ fontSize: 11, color: "#9da3b0", marginTop: 4 }}>
              直接点击画面中任意按钮或文字，即可自动反选对应控件节点
            </div>
          </div>
        )}

        <div className={styles.card} style={{ maxHeight: 220, overflow: "auto" }}>
          <div style={{ fontWeight: 600 }}>控件层级 ({filteredNodes.length})</div>
          {filteredNodes.length === 0 ? (
            <div style={{ color: "var(--fg-muted)" }}>点击「刷新屏幕与控件树」获取当前手机界面节点。</div>
          ) : (
            filteredNodes.map((n) => {
              const shortClass = n.class_name.split(".").pop() || "Node";
              const isSelected = n.index === selectedNodeIndex;
              const isMatched = matchedNodeIndices.includes(n.index);
              return (
                <div
                  key={n.index}
                  className={`${styles.treeRow} ${isSelected ? styles.treeRowActive : ""} ${isMatched ? styles.treeRowMatched : ""}`}
                  style={{ paddingLeft: 6 + Math.min(n.depth, 10) * 12 }}
                  onClick={() => selectUiNode(n.index)}
                >
                  <span style={{ color: "#6897bb" }}>{shortClass}</span>
                  {n.id && <span style={{ color: "#a9b7c6" }}>#{n.id.split("/").pop()}</span>}
                  {n.text && <span style={{ color: "#6a8759" }}>"{n.text}"</span>}
                  {!n.text && n.desc && <span style={{ color: "#bbb529" }}>[{n.desc}]</span>}
                </div>
              );
            })
          )}
        </div>

        {selectedNode && (
          <div className={styles.card}>
            <div style={{ fontWeight: 600 }}>节点属性 (#{selectedNode.index})</div>
            <table className={styles.table}>
              <tbody>
                <tr>
                  <th>resource-id</th>
                  <td>{selectedNode.id || "-"}</td>
                </tr>
                <tr>
                  <th>text</th>
                  <td>{selectedNode.text || "-"}</td>
                </tr>
                <tr>
                  <th>desc</th>
                  <td>{selectedNode.desc || "-"}</td>
                </tr>
                <tr>
                  <th>class</th>
                  <td>{selectedNode.class_name || "-"}</td>
                </tr>
                <tr>
                  <th>package</th>
                  <td>{selectedNode.package_name || "-"}</td>
                </tr>
                <tr>
                  <th>bounds</th>
                  <td>
                    [{selectedNode.bounds.join(", ")}]
                  </td>
                </tr>
                <tr>
                  <th>状态标志</th>
                  <td>
                    {[
                      selectedNode.clickable && "clickable",
                      selectedNode.scrollable && "scrollable",
                      selectedNode.editable && "editable",
                      selectedNode.checked && "checked",
                      selectedNode.enabled && "enabled",
                    ]
                      .filter(Boolean)
                      .join(" / ") || "-"}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        )}

        {selectorResp && (
          <div className={styles.card}>
            <div className={styles.fieldRow}>
              <span className={selectorResp.match_count === 1 ? styles.badgeOk : styles.badgeWarn}>
                匹配节点数: {selectorResp.match_count} {selectorResp.match_count === 1 ? "(唯一)" : "(非唯一)"}
              </span>
              <select className={styles.input} value={action} onChange={(e) => setAction(e.target.value)}>
                <option value="click">动作: click()</option>
                <option value="click_center">动作: click_center()</option>
                <option value="long_click">动作: long_click()</option>
                <option value="wait_click">动作: wait_for(5000) + click()</option>
                <option value="text">动作: get_text()</option>
              </select>
            </div>
            <pre className={styles.codeBox}>{selectorResp.python_code}</pre>
            <div className={styles.fieldRow}>
              <button type="button" className={styles.btn} onClick={() => void copySnippet(selectorResp.python_code)}>
                复制代码
              </button>
              <button
                type="button"
                className={`${styles.btn} ${styles.btnPrimary}`}
                onClick={() => void insertSnippetToEditor(selectorResp.python_code)}
              >
                插入编辑器
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

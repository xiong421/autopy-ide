/**
 * AutoPy 离线中文 API 文档面板：加载安装包内置 `autopy-docs/` 14 模块文档，支持中文检索与代码块一键插入编辑器。
 */
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { autopyApi, type DocsIndex, type DocsIndexGroup } from "./client";
import { copySnippet, insertSnippetToEditor } from "./store";
import styles from "./AutoPy.module.css";

interface DocBlock {
  kind: "heading" | "code" | "table" | "paragraph";
  level?: number;
  lang?: string;
  text: string;
  rows?: string[][];
}

function parseSimpleMarkdown(md: string): DocBlock[] {
  const lines = md.replaceAll("\r\n", "\n").split("\n");
  const blocks: DocBlock[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i] ?? "";
    const trimmed = line.trim();
    if (!trimmed) {
      i += 1;
      continue;
    }

    if (trimmed.startsWith("```")) {
      const lang = trimmed.slice(3).trim();
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !(lines[i] ?? "").trim().startsWith("```")) {
        codeLines.push(lines[i] ?? "");
        i += 1;
      }
      i += 1;
      blocks.push({ kind: "code", lang, text: codeLines.join("\n") });
      continue;
    }

    const hMatch = /^(#{1,4})\s+(.+)$/.exec(trimmed);
    if (hMatch) {
      blocks.push({
        kind: "heading",
        level: hMatch[1]?.length ?? 2,
        text: hMatch[2] ?? "",
      });
      i += 1;
      continue;
    }

    if (trimmed.startsWith("|") && trimmed.endsWith("|")) {
      const rows: string[][] = [];
      while (i < lines.length) {
        const tl = (lines[i] ?? "").trim();
        if (!tl.startsWith("|")) break;
        const cells = tl
          .slice(1, tl.endsWith("|") ? -1 : undefined)
          .split("|")
          .map((c) => c.trim());
        const isSep = cells.every((c) => /^:?-{2,}:?$/.test(c));
        if (!isSep) rows.push(cells);
        i += 1;
      }
      if (rows.length > 0) blocks.push({ kind: "table", text: "", rows });
      continue;
    }

    const para: string[] = [];
    while (i < lines.length) {
      const cur = (lines[i] ?? "").trim();
      if (!cur || cur.startsWith("```") || /^#{1,4}\s+/.test(cur) || cur.startsWith("|")) break;
      para.push(cur);
      i += 1;
    }
    blocks.push({ kind: "paragraph", text: para.join("\n") });
  }
  return blocks;
}

function renderInlineCode(text: string): ReactNode {
  const parts = text.split(/(`[^`]+`)/g);
  return parts.map((p, idx) =>
    p.startsWith("`") && p.endsWith("`") ? (
      <code
        key={idx}
        style={{
          fontFamily: "var(--font-mono)",
          fontSize: "0.92em",
          padding: "1px 4px",
          borderRadius: 3,
          background: "rgba(128,128,128,0.18)",
        }}
      >
        {p.slice(1, -1)}
      </code>
    ) : (
      <span key={idx}>{p}</span>
    ),
  );
}

export function DocsPanel() {
  const [index, setIndex] = useState<DocsIndex | null>(null);
  const [activeFile, setActiveFile] = useState("README.md");
  const [content, setContent] = useState("");
  const [search, setSearch] = useState("");
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void autopyApi
      .docsIndex()
      .then((res) => {
        if (!cancelled) setIndex(res);
      })
      .catch((e: unknown) => {
        if (!cancelled) setErr(e instanceof Error ? e.message : String(e));
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    setErr(null);
    void autopyApi
      .docsFile(activeFile)
      .then((res) => {
        if (!cancelled) setContent(res.content);
      })
      .catch((e: unknown) => {
        if (!cancelled) setErr(e instanceof Error ? e.message : String(e));
      });
    return () => {
      cancelled = true;
    };
  }, [activeFile]);

  const groups = useMemo(() => {
    const q = search.trim().toLowerCase();
    const rawGroups: DocsIndexGroup[] =
      index?.groups ??
      (index?.docs ? [{ id: "all", title: "全部文档", items: index.docs }] : []);
    if (!q) return rawGroups;
    return rawGroups
      .map((g) => ({
        ...g,
        items: g.items.filter(
          (item) =>
            item.title.toLowerCase().includes(q) ||
            item.file.toLowerCase().includes(q) ||
            (item.keywords ?? []).some((k) => k.toLowerCase().includes(q)),
        ),
      }))
      .filter((g) => g.items.length > 0);
  }, [index, search]);

  const blocks = useMemo(() => parseSimpleMarkdown(content), [content]);

  return (
    <div className={styles.panel}>
      <div className={styles.toolbar}>
        <input
          className={styles.input}
          style={{ flex: 1 }}
          placeholder="搜索 14 模块中文 API（如：找色、找图、控件、字库、多开…）"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      {err && (
        <div className={styles.toolbar}>
          <span className={styles.badgeErr}>{err}</span>
        </div>
      )}

      <div className={styles.docsLayout}>
        <div className={styles.docsSidebar}>
          {groups.map((g) => (
            <div key={g.id}>
              <div className={styles.docsGroupTitle}>{g.title}</div>
              {g.items.map((item) => (
                <button
                  key={item.file}
                  type="button"
                  className={`${styles.docsNavItem} ${activeFile === item.file ? styles.docsNavActive : ""}`}
                  onClick={() => setActiveFile(item.file)}
                >
                  {item.title}
                </button>
              ))}
            </div>
          ))}
        </div>

        <div className={styles.docsBody}>
          {blocks.map((b, idx) => {
            if (b.kind === "heading") {
              const size = b.level === 1 ? 18 : b.level === 2 ? 15 : 13;
              return (
                <div key={idx} style={{ fontSize: size, fontWeight: 700, margin: "12px 0 6px" }}>
                  {renderInlineCode(b.text)}
                </div>
              );
            }
            if (b.kind === "code") {
              return (
                <div key={idx} style={{ margin: "8px 0" }}>
                  <div style={{ display: "flex", justifyContent: "flex-end", gap: 4, marginBottom: 3 }}>
                    <button type="button" className={styles.btn} onClick={() => void copySnippet(b.text)}>
                      复制
                    </button>
                    {b.lang === "python" && (
                      <button
                        type="button"
                        className={`${styles.btn} ${styles.btnPrimary}`}
                        onClick={() => void insertSnippetToEditor(b.text)}
                      >
                        插入编辑器
                      </button>
                    )}
                  </div>
                  <pre className={styles.codeBox}>{b.text}</pre>
                </div>
              );
            }
            if (b.kind === "table" && b.rows && b.rows.length > 0) {
              const [header, ...bodyRows] = b.rows;
              return (
                <table key={idx} className={styles.table} style={{ margin: "8px 0" }}>
                  <thead>
                    <tr>
                      {(header ?? []).map((cell, ci) => (
                        <th key={ci}>{renderInlineCode(cell)}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {bodyRows.map((row, ri) => (
                      <tr key={ri}>
                        {row.map((cell, ci) => (
                          <td key={ci}>{renderInlineCode(cell)}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              );
            }
            return (
              <p key={idx} style={{ margin: "6px 0", whiteSpace: "pre-wrap" }}>
                {renderInlineCode(b.text)}
              </p>
            );
          })}
        </div>
      </div>
    </div>
  );
}

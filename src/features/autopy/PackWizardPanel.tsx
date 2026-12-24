/**
 * AutoPy 可视化商业打包面板：双向绑定 `autopy.toml`，零 SDK 2 秒出纯 Rust v2 签名 APK / 单文件，并支持一键安装启动。
 */
import { useCallback, useEffect, useState } from "react";
import { useProject } from "@/platform/project";
import { notifications } from "@/workbench/contributions";
import { autopyApi, formatBytes, type AutoPyProjectConfig, type PackResult } from "./client";
import { useAutoPy } from "./store";
import styles from "./AutoPy.module.css";

const DEFAULT_CFG: AutoPyProjectConfig = {
  name: "AutoPy Demo",
  entry: "main.py",
  resources_dir: "resources",
  package: "com.autopy.demo",
  app_name: "AutoPy 助手",
  version_code: 1,
  version_name: "1.0.0",
  icon: "resources/icon.png",
  abis: ["arm64-v8a"],
  mode: "offline",
  sign_key: ".autopy/apk_sign_p256.key",
  endpoint: "",
  server_pubkey: "",
  cloud_task: "",
  default_token: "",
};

export function PackWizardPanel() {
  const project = useProject((s) => s.project);
  const selectedSerial = useAutoPy((s) => s.selectedSerial);

  const [cfg, setCfg] = useState<AutoPyProjectConfig>(DEFAULT_CFG);
  const [format, setFormat] = useState<"apk" | "bin">("apk");
  const [loading, setLoading] = useState(false);
  const [packing, setPacking] = useState(false);
  const [installing, setInstalling] = useState(false);
  const [result, setResult] = useState<PackResult | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const loadConfig = useCallback(async () => {
    const root = project?.root;
    if (!root) return;
    setLoading(true);
    setErr(null);
    try {
      const res = await autopyApi.getProjectConfig(root);
      setCfg(res.config);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, [project?.root]);

  useEffect(() => {
    void loadConfig();
  }, [loadConfig]);

  const toggleAbi = (abi: string) => {
    setCfg((prev) => {
      const has = prev.abis.includes(abi);
      const next = has ? prev.abis.filter((a) => a !== abi) : [...prev.abis, abi];
      return { ...prev, abis: next.length ? next : ["arm64-v8a"] };
    });
  };

  const handleSave = async () => {
    const root = project?.root;
    if (!root) return;
    setErr(null);
    try {
      const saved = await autopyApi.saveProjectConfig(root, cfg);
      setCfg(saved.config);
      notifications().notify({
        level: "info",
        title: "autopy.toml 已保存",
        verbatim: true,
        silent: true,
        system: false,
      });
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  };

  const handleKeygen = async () => {
    const root = project?.root;
    if (!root) return;
    setErr(null);
    try {
      const res = await autopyApi.keygen(root);
      setCfg((prev) => ({ ...prev, server_pubkey: res.server_ed25519_pub }));
      notifications().notify({
        level: "info",
        title: "已生成 Ed25519 网关公钥与 APK P-256 签名私钥",
        body: "密钥已保存在项目 .autopy/ 目录下，请妥善保管私钥。",
        verbatim: true,
      });
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  };

  const handleBuild = async () => {
    const root = project?.root;
    if (!root) {
      setErr("请先打开或新建一个 AutoPy 项目");
      return;
    }
    setPacking(true);
    setErr(null);
    try {
      await autopyApi.saveProjectConfig(root, cfg);
      const out = await autopyApi.packBuild(root, format);
      setResult(out);
      notifications().notify({
        level: "info",
        title: `打包成功 (${formatBytes(out.size_bytes)})`,
        body: `耗时 ${out.elapsed_ms} ms → ${out.out_path}`,
        verbatim: true,
        group: "run",
      });
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setPacking(false);
    }
  };

  const handleInstall = async () => {
    if (!selectedSerial || !result?.out_path) return;
    setInstalling(true);
    setErr(null);
    try {
      const res = await autopyApi.installApk(selectedSerial, result.out_path, result.package_name);
      notifications().notify({
        level: "info",
        title: "商业 APK 已安装并启动",
        body: res.output,
        verbatim: true,
      });
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setInstalling(false);
    }
  };

  return (
    <div className={styles.panel}>
      <div className={styles.toolbar}>
        <button type="button" className={styles.btn} onClick={() => void loadConfig()} disabled={loading || !project}>
          重新加载 autopy.toml
        </button>
        <button type="button" className={styles.btn} onClick={() => void handleSave()} disabled={!project}>
          保存配置
        </button>
        <button
          type="button"
          className={`${styles.btn} ${styles.btnPrimary}`}
          onClick={() => void handleBuild()}
          disabled={packing || !project}
        >
          {packing ? "打包签名中…" : "立即打包 (2 秒出包)"}
        </button>
      </div>

      {err && (
        <div className={styles.toolbar}>
          <span className={styles.badgeErr}>{err}</span>
        </div>
      )}

      <div className={styles.scrollArea} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        {!project && (
          <div className={styles.card}>请先打开或新建一个 AutoPy 项目以配置并打包商业 APK。</div>
        )}

        <div className={styles.card}>
          <div style={{ fontWeight: 600 }}>应用基础信息</div>
          <div className={styles.fieldRow}>
            <span className={styles.fieldLabel}>应用名称</span>
            <input
              className={styles.input}
              style={{ flex: 1 }}
              value={cfg.app_name}
              onChange={(e) => setCfg({ ...cfg, app_name: e.target.value })}
            />
          </div>
          <div className={styles.fieldRow}>
            <span className={styles.fieldLabel}>包名</span>
            <input
              className={styles.input}
              style={{ flex: 1, fontFamily: "var(--font-mono)" }}
              value={cfg.package}
              onChange={(e) => setCfg({ ...cfg, package: e.target.value })}
              placeholder="com.yourstudio.bot"
            />
          </div>
          <div className={styles.fieldRow}>
            <span className={styles.fieldLabel}>版本名/号</span>
            <input
              className={styles.input}
              style={{ width: 90 }}
              value={cfg.version_name}
              onChange={(e) => setCfg({ ...cfg, version_name: e.target.value })}
            />
            <input
              className={styles.input}
              style={{ width: 70 }}
              type="number"
              min={1}
              value={cfg.version_code}
              onChange={(e) => setCfg({ ...cfg, version_code: Number(e.target.value) || 1 })}
            />
          </div>
          <div className={styles.fieldRow}>
            <span className={styles.fieldLabel}>入口脚本</span>
            <input
              className={styles.input}
              style={{ flex: 1, fontFamily: "var(--font-mono)" }}
              value={cfg.entry}
              onChange={(e) => setCfg({ ...cfg, entry: e.target.value })}
            />
          </div>
          <div className={styles.fieldRow}>
            <span className={styles.fieldLabel}>PNG 图标</span>
            <input
              className={styles.input}
              style={{ flex: 1, fontFamily: "var(--font-mono)" }}
              value={cfg.icon}
              onChange={(e) => setCfg({ ...cfg, icon: e.target.value })}
            />
          </div>
        </div>

        <div className={styles.card}>
          <div style={{ fontWeight: 600 }}>输出形态与架构</div>
          <div className={styles.fieldRow}>
            <span className={styles.fieldLabel}>产物类型</span>
            <select
              className={styles.input}
              value={format}
              onChange={(e) => setFormat(e.target.value === "bin" ? "bin" : "apk")}
            >
              <option value="apk">商业签名原生 APK (~850 KB，零 .so)</option>
              <option value="bin">免安装单文件自解压二进制 (~811 KB)</option>
            </select>
          </div>
          <div className={styles.fieldRow}>
            <span className={styles.fieldLabel}>目标 ABI</span>
            <label>
              <input
                type="checkbox"
                checked={cfg.abis.includes("arm64-v8a")}
                onChange={() => toggleAbi("arm64-v8a")}
              />{" "}
              arm64-v8a (主流真机)
            </label>
            <label>
              <input
                type="checkbox"
                checked={cfg.abis.includes("x86_64")}
                onChange={() => toggleAbi("x86_64")}
              />{" "}
              x86_64 (模拟器)
            </label>
          </div>
        </div>

        <div className={styles.card}>
          <div style={{ fontWeight: 600 }}>防破解与云控保护模式</div>
          <div className={styles.fieldRow}>
            <span className={styles.fieldLabel}>保护模式</span>
            <select
              className={styles.input}
              value={cfg.mode}
              onChange={(e) => setCfg({ ...cfg, mode: e.target.value })}
            >
              <option value="offline">脱机动态 op_map 混淆保护 (无需服务器)</option>
              <option value="cloud">云端验卡零密钥 + Ed25519 防 MITM 钉扎</option>
            </select>
          </div>
          {cfg.mode === "cloud" && (
            <>
              <div className={styles.fieldRow}>
                <span className={styles.fieldLabel}>网关地址</span>
                <input
                  className={styles.input}
                  style={{ flex: 1, fontFamily: "var(--font-mono)" }}
                  value={cfg.endpoint}
                  onChange={(e) => setCfg({ ...cfg, endpoint: e.target.value })}
                  placeholder="gateway.example.com:9443"
                />
              </div>
              <div className={styles.fieldRow}>
                <span className={styles.fieldLabel}>Ed25519 公钥</span>
                <input
                  className={styles.input}
                  style={{ flex: 1, fontFamily: "var(--font-mono)" }}
                  value={cfg.server_pubkey}
                  onChange={(e) => setCfg({ ...cfg, server_pubkey: e.target.value })}
                  placeholder="64 位十六进制服务端公钥"
                />
              </div>
              <div className={styles.fieldRow}>
                <span className={styles.fieldLabel}>默认卡密</span>
                <input
                  className={styles.input}
                  style={{ flex: 1 }}
                  value={cfg.default_token}
                  onChange={(e) => setCfg({ ...cfg, default_token: e.target.value })}
                  placeholder="可选，留空由用户启动输入"
                />
              </div>
            </>
          )}
          <div className={styles.fieldRow}>
            <button type="button" className={styles.btn} onClick={() => void handleKeygen()} disabled={!project}>
              一键生成密钥对 (Ed25519 + P-256)
            </button>
          </div>
        </div>

        {result && (
          <div className={styles.card}>
            <div className={styles.fieldRow}>
              <span className={styles.badgeOk}>构建完成 · {formatBytes(result.size_bytes)}</span>
              {result.v2_verified && <span className={styles.badgeOk}>APK v2 验签通过</span>}
              <span style={{ color: "var(--fg-muted)" }}>{result.elapsed_ms} ms</span>
            </div>
            <div style={{ fontFamily: "var(--font-mono)", fontSize: 11, wordBreak: "break-all" }}>
              产物：{result.out_path}
            </div>
            {result.cert_sha256 && (
              <div style={{ fontFamily: "var(--font-mono)", fontSize: 11, color: "var(--fg-muted)" }}>
                证书指纹：{result.cert_sha256.slice(0, 24)}…
              </div>
            )}
            {result.format === "apk" && (
              <button
                type="button"
                className={`${styles.btn} ${styles.btnPrimary}`}
                onClick={() => void handleInstall()}
                disabled={installing || !selectedSerial}
              >
                {installing ? "安装中…" : "一键安装并启动到当前设备"}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

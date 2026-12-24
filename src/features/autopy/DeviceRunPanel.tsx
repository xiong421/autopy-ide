/**
 * AutoPy 顶部设备运行工具条 + 底部「AutoPy 运行日志」面板（支持报错行号点击跳转源码）。
 */
import { useEffect, useRef, useState } from "react";
import { editorService, toolWindowService } from "@/workbench/contributions";
import { extractPythonErrorLine } from "./client";
import { jumpToProjectLine, useAutoPy } from "./store";
import styles from "./AutoPy.module.css";

/** 顶部标题栏快捷控制条：选设备、一键运行/停止、快速打开图色助手与打包面板。 */
export function AutoPyTitleBarWidget() {
  const devices = useAutoPy((s) => s.devices);
  const selectedSerial = useAutoPy((s) => s.selectedSerial);
  const loadingDevices = useAutoPy((s) => s.loadingDevices);
  const running = useAutoPy((s) => s.running);
  const refreshDevices = useAutoPy((s) => s.refreshDevices);
  const setSelectedSerial = useAutoPy((s) => s.setSelectedSerial);
  const startRun = useAutoPy((s) => s.startRun);
  const stopRun = useAutoPy((s) => s.stopRun);

  useEffect(() => {
    void refreshDevices();
  }, [refreshDevices]);

  return (
    <div className={styles.titleWidget} data-testid="autopy-title-widget">
      <select
        className={styles.deviceSelect}
        value={selectedSerial}
        onChange={(e) => setSelectedSerial(e.target.value)}
        title="选择目标 Android 设备"
      >
        {devices.length === 0 ? (
          <option value="">{loadingDevices ? "扫描设备中…" : "未检测到 ADB 设备"}</option>
        ) : (
          devices.map((d) => (
            <option key={d.serial} value={d.serial}>
              {d.model || d.serial} ({d.state === "device" ? d.abi || "在线" : d.state})
            </option>
          ))
        )}
      </select>
      <button
        type="button"
        className={styles.btn}
        onClick={() => void refreshDevices()}
        disabled={loadingDevices}
        title="刷新 ADB 设备列表"
      >
        刷新
      </button>
      {running ? (
        <button type="button" className={`${styles.btn} ${styles.btnDanger}`} onClick={() => void stopRun()}>
          停止
        </button>
      ) : (
        <button
          type="button"
          className={`${styles.btn} ${styles.btnPrimary}`}
          onClick={() => void startRun()}
          disabled={!selectedSerial}
          title="编译 .apbc 并在当前选中手机运行"
        >
          运行
        </button>
      )}
      <button
        type="button"
        className={styles.btn}
        onClick={() =>
          void editorService().openInput({ kind: "autopy-vision", key: "autopy-vision" }, { focus: true })
        }
        title="打开 AutoPy 图色与点阵字库助手（大屏模式）"
      >
        图色助手
      </button>
      <button
        type="button"
        className={styles.btn}
        onClick={() => toolWindowService().show("autopy-pack", true)}
        title="打开 AutoPy 商业 APK 可视化打包面板"
      >
        打包 APK
      </button>
    </div>
  );
}

/** 底部「AutoPy 运行」工具窗：设备管理、无线连接、增量部署与实时流式运行日志。 */
export function DeviceRunPanel() {
  const devices = useAutoPy((s) => s.devices);
  const selectedSerial = useAutoPy((s) => s.selectedSerial);
  const loadingDevices = useAutoPy((s) => s.loadingDevices);
  const devicesError = useAutoPy((s) => s.devicesError);
  const running = useAutoPy((s) => s.running);
  const logs = useAutoPy((s) => s.logs);
  const refreshDevices = useAutoPy((s) => s.refreshDevices);
  const setSelectedSerial = useAutoPy((s) => s.setSelectedSerial);
  const connectWifi = useAutoPy((s) => s.connectWifi);
  const deployToDevice = useAutoPy((s) => s.deployToDevice);
  const startRun = useAutoPy((s) => s.startRun);
  const stopRun = useAutoPy((s) => s.stopRun);
  const clearLogs = useAutoPy((s) => s.clearLogs);

  const [wifiAddr, setWifiAddr] = useState("");
  const [wifiBusy, setWifiBusy] = useState(false);
  const [filter, setFilter] = useState("");
  const logRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    void refreshDevices();
  }, [refreshDevices]);

  useEffect(() => {
    const el = logRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [logs.length]);

  const activeDev = devices.find((d) => d.serial === selectedSerial);
  const filteredLogs = filter.trim()
    ? logs.filter((l) => l.line.toLowerCase().includes(filter.trim().toLowerCase()))
    : logs;

  const handleConnect = async () => {
    if (!wifiAddr.trim()) return;
    setWifiBusy(true);
    try {
      await connectWifi(wifiAddr.trim());
      setWifiAddr("");
    } catch {
      // 通知已由 store 弹出
    } finally {
      setWifiBusy(false);
    }
  };

  return (
    <div className={styles.panel}>
      <div className={styles.toolbar}>
        <select
          className={styles.deviceSelect}
          value={selectedSerial}
          onChange={(e) => setSelectedSerial(e.target.value)}
        >
          {devices.length === 0 ? (
            <option value="">{loadingDevices ? "扫描中…" : "无设备"}</option>
          ) : (
            devices.map((d) => (
              <option key={d.serial} value={d.serial}>
                {d.model || d.serial} [{d.serial}] {d.screen_width ? `${d.screen_width}x${d.screen_height}` : ""}
              </option>
            ))
          )}
        </select>
        <button type="button" className={styles.btn} onClick={() => void refreshDevices()} disabled={loadingDevices}>
          刷新设备
        </button>
        <button
          type="button"
          className={styles.btn}
          onClick={() => void deployToDevice()}
          disabled={!selectedSerial}
        >
          同步运行时与资源
        </button>
        {running ? (
          <button type="button" className={`${styles.btn} ${styles.btnDanger}`} onClick={() => void stopRun()}>
            停止运行
          </button>
        ) : (
          <button
            type="button"
            className={`${styles.btn} ${styles.btnPrimary}`}
            onClick={() => void startRun()}
            disabled={!selectedSerial}
          >
            真机运行
          </button>
        )}
        <button type="button" className={styles.btn} onClick={clearLogs}>
          清空日志
        </button>
        <input
          className={styles.input}
          style={{ width: 150 }}
          placeholder="无线 ADB IP:5555"
          value={wifiAddr}
          onChange={(e) => setWifiAddr(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") void handleConnect();
          }}
        />
        <button type="button" className={styles.btn} onClick={() => void handleConnect()} disabled={wifiBusy}>
          连接
        </button>
        <input
          className={styles.input}
          style={{ flex: 1, minWidth: 100 }}
          placeholder="过滤日志关键词…"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        />
      </div>

      {devicesError && (
        <div style={{ padding: "4px 10px" }}>
          <span className={styles.badgeErr}>ADB 服务异常：{devicesError}</span>
        </div>
      )}

      {activeDev && (
        <div className={styles.toolbar} style={{ padding: "3px 10px", fontSize: 11 }}>
          <span>序列号: {activeDev.serial}</span>
          <span>ABI: {activeDev.abi || "-"}</span>
          <span>Android API: {activeDev.sdk_int || "-"}</span>
          <span>
            分辨率: {activeDev.screen_width}×{activeDev.screen_height}
          </span>
          <span className={activeDev.deployed ? styles.badgeOk : styles.badgeWarn}>
            {activeDev.deployed ? "运行时已就绪" : "首次运行将自动部署 (~811 KB)"}
          </span>
        </div>
      )}

      <div ref={logRef} className={styles.logPane}>
        {filteredLogs.length === 0 ? (
          <div className={styles.logSys}>
            选择在线 Android 设备后点击「真机运行」，即可 2 秒热跑当前项目并在此查看实时日志与报错堆栈。
          </div>
        ) : (
          filteredLogs.map((ev) => {
            const loc = extractPythonErrorLine(ev.line);
            const cls =
              ev.stream === "stderr"
                ? `${styles.logLine} ${styles.logErr}`
                : ev.stream === "system"
                  ? `${styles.logLine} ${styles.logSys}`
                  : styles.logLine;
            return (
              <div key={`${ev.run_id}-${ev.seq}`} className={cls}>
                <span>{ev.line}</span>
                {loc && (
                  <span
                    className={styles.logLink}
                    role="button"
                    tabIndex={0}
                    onClick={() => void jumpToProjectLine(loc.file, loc.line)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") void jumpToProjectLine(loc.file, loc.line);
                    }}
                  >
                    [跳转第 {loc.line} 行]
                  </span>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}

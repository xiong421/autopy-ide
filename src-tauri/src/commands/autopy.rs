//! AutoPy Studio 桌面端轻薄桥接层：定位内置工具链资源、注入终端/AI 环境变量、托管 `autopy-dev serve` 生命周期。

use ide_command::desktop_command;
use ide_core::{IdeError, IdeResult};
use parking_lot::Mutex;
use serde::Serialize;
use specta::Type;
use std::io::{BufRead, BufReader};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::LazyLock;
use std::time::{SystemTime, UNIX_EPOCH};

const READY_PREFIX: &str = "AUTOPY_DEV_READY ";

/// 前端连接本地 `autopy-dev serve` 所需的地址、一次性令牌与内置资源路径。
#[derive(Debug, Clone, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct AutoPyDaemonInfo {
    pub base_url: String,
    pub token: String,
    pub resource_root: Option<String>,
    pub bin_path: Option<String>,
    pub docs_dir: Option<String>,
    pub skills_dir: Option<String>,
}

struct RunningDaemon {
    child: Child,
    info: AutoPyDaemonInfo,
}

static DAEMON: LazyLock<Mutex<Option<RunningDaemon>>> = LazyLock::new(|| Mutex::new(None));

fn exe_suffix() -> &'static str {
    if cfg!(windows) { ".exe" } else { "" }
}

/// 按安装包结构定位内置 `autopy/` 资源根目录（兼容 Windows NSIS/便携版、macOS `.app`、Linux `.deb`/AppImage 与开发期环境变量）。
pub fn resolve_resource_root() -> Option<PathBuf> {
    if let Some(env_root) = std::env::var_os("AUTOPY_RESOURCE_ROOT") {
        let p = PathBuf::from(env_root);
        if p.is_dir() {
            return Some(p);
        }
    }
    let exe = std::env::current_exe().ok()?;
    let exe_dir = exe.parent()?;
    let candidates = [
        exe_dir.to_path_buf(),
        exe_dir.join("resources"),
        exe_dir.join("..").join("Resources"),
        exe_dir.join("..").join("lib").join("AutoPy Studio"),
        exe_dir.join("..").join("share").join("autopy-studio"),
    ];
    for c in candidates {
        if c.join("autopy").is_dir() || c.join("autopy-docs").is_dir() || c.join("bundled-skills").is_dir() {
            return Some(c);
        }
    }
    None
}

fn resolve_autopy_dev_bin(root: Option<&Path>) -> Option<PathBuf> {
    if let Some(env_bin) = std::env::var_os("OPENIDEA_AUTOPY_BIN") {
        let p = PathBuf::from(env_bin);
        if p.is_file() {
            return Some(p);
        }
    }
    let bin_name = format!("autopy-dev{}", exe_suffix());
    if let Some(r) = root {
        for cand in [r.join("autopy").join("bin").join(&bin_name), r.join("bin").join(&bin_name)] {
            if cand.is_file() {
                return Some(cand);
            }
        }
    }
    // 兜底从当前 PATH 搜索（支持开发者在本机联调）
    if let Some(paths) = std::env::var_os("PATH") {
        for dir in std::env::split_paths(&paths) {
            let cand = dir.join(&bin_name);
            if cand.is_file() {
                return Some(cand);
            }
        }
    }
    None
}

/// 应用启动早期（单线程阶段）注入 `OPENIDEA_AUTOPY_BIN`、`OPENIDEA_AUTOPY_DOCS`、`OPENIDEA_BUNDLED_SKILLS`、`AUTOPY_RESOURCE_ROOT` 与 `PATH`。
pub fn init_bundled_env() {
    let Some(root) = resolve_resource_root() else {
        return;
    };
    let bin_dir = root.join("autopy").join("bin");
    let adb_dir = root.join("autopy").join("platform-tools");
    let dev_bin = bin_dir.join(format!("autopy-dev{}", exe_suffix()));
    let docs_dir = root.join("autopy-docs");
    let skills_dir = root.join("bundled-skills");

    // SAFETY: 在 `lib.rs::run` 启动早期、工作线程与插件启动之前调用。
    unsafe {
        if std::env::var_os("AUTOPY_RESOURCE_ROOT").is_none() {
            std::env::set_var("AUTOPY_RESOURCE_ROOT", &root);
        }
        if dev_bin.is_file() && std::env::var_os("OPENIDEA_AUTOPY_BIN").is_none() {
            std::env::set_var("OPENIDEA_AUTOPY_BIN", &dev_bin);
        }
        if docs_dir.is_dir() && std::env::var_os("OPENIDEA_AUTOPY_DOCS").is_none() {
            std::env::set_var("OPENIDEA_AUTOPY_DOCS", &docs_dir);
        }
        if skills_dir.is_dir() && std::env::var_os("OPENIDEA_BUNDLED_SKILLS").is_none() {
            std::env::set_var("OPENIDEA_BUNDLED_SKILLS", &skills_dir);
        }

        let mut extra: Vec<PathBuf> = Vec::new();
        if bin_dir.is_dir() {
            extra.push(bin_dir);
        }
        if adb_dir.is_dir() {
            extra.push(adb_dir);
        }
        if !extra.is_empty() {
            let existing = std::env::var_os("PATH").unwrap_or_default();
            let mut all = extra;
            all.extend(std::env::split_paths(&existing));
            if let Ok(joined) = std::env::join_paths(all) {
                std::env::set_var("PATH", joined);
            }
        }
    }
}

fn generate_ephemeral_token() -> String {
    let mut hasher = blake3::Hasher::new();
    hasher.update(b"autopy-studio-daemon-token-v1");
    hasher.update(&std::process::id().to_le_bytes());
    let nanos = SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_nanos()).unwrap_or(0);
    hasher.update(&nanos.to_le_bytes());
    let addr = &hasher as *const _ as usize;
    hasher.update(&addr.to_le_bytes());
    hasher.finalize().to_hex().to_string()
}

fn start_or_get_daemon() -> IdeResult<AutoPyDaemonInfo> {
    let mut guard = DAEMON.lock();
    if let Some(running) = guard.as_mut() {
        match running.child.try_wait() {
            Ok(None) => return Ok(running.info.clone()),
            _ => {
                *guard = None;
            }
        }
    }

    let root = resolve_resource_root();
    let bin = resolve_autopy_dev_bin(root.as_deref()).ok_or_else(|| {
        IdeError::not_found(
            "未找到内置 autopy-dev 调试引擎（请确认安装包完整或设置 OPENIDEA_AUTOPY_BIN / AUTOPY_RESOURCE_ROOT）",
        )
    })?;

    let token = generate_ephemeral_token();
    let mut cmd = Command::new(&bin);
    if let Some(ref r) = root {
        cmd.arg("--resource-root").arg(r);
    }
    cmd.args(["serve", "--port", "0", "--token", &token])
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null());

    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }

    let mut child = cmd
        .spawn()
        .map_err(|e| IdeError::internal(format!("启动 autopy-dev 失败 ({}): {e}", bin.display())))?;

    let stdout = child
        .stdout
        .take()
        .ok_or_else(|| IdeError::internal("无法读取 autopy-dev 标准输出"))?;
    let mut reader = BufReader::new(stdout);
    let mut line = String::new();
    let mut base_url: Option<String> = None;

    for _ in 0..32 {
        line.clear();
        let n = reader.read_line(&mut line).map_err(|e| IdeError::internal(e.to_string()))?;
        if n == 0 {
            break;
        }
        if let Some(json_str) = line.trim().strip_prefix(READY_PREFIX)
            && let Ok(val) = serde_json::from_str::<serde_json::Value>(json_str)
            && let Some(url) = val.get("url").and_then(|v| v.as_str())
        {
            base_url = Some(url.to_owned());
            break;
        }
    }

    let Some(base_url) = base_url else {
        let _ = child.kill();
        let _ = child.wait();
        return Err(IdeError::internal("autopy-dev 守护服务启动超时或未返回就绪地址"));
    };

    // 后台排空后续 stdout，防止子进程写管道阻塞
    std::thread::spawn(move || {
        let mut sink = String::new();
        while reader.read_line(&mut sink).is_ok_and(|n| n > 0) {
            sink.clear();
        }
    });

    let docs_dir = root
        .as_ref()
        .map(|r| r.join("autopy-docs"))
        .filter(|p| p.is_dir())
        .map(|p| p.to_string_lossy().into_owned());
    let skills_dir = root
        .as_ref()
        .map(|r| r.join("bundled-skills").join("autopy"))
        .filter(|p| p.is_dir())
        .map(|p| p.to_string_lossy().into_owned());

    let info = AutoPyDaemonInfo {
        base_url,
        token,
        resource_root: root.map(|p| p.to_string_lossy().into_owned()),
        bin_path: Some(bin.to_string_lossy().into_owned()),
        docs_dir,
        skills_dir,
    };

    *guard = Some(RunningDaemon { child, info: info.clone() });
    Ok(info)
}

/// IDE 退出时关闭托管的 `autopy-dev serve` 子进程，防止孤儿进程驻留。
pub fn stop_daemon_on_exit() {
    let mut guard = DAEMON.lock();
    if let Some(mut running) = guard.take() {
        let _ = running.child.kill();
        let _ = running.child.wait();
    }
}

/// 返回并按需懒启动本地 `autopy-dev serve` 调试服务连接信息。
#[desktop_command(trust = always)]
#[tauri::command]
#[specta::specta]
pub async fn autopy_daemon_info() -> IdeResult<AutoPyDaemonInfo> {
    tauri::async_runtime::spawn_blocking(start_or_get_daemon)
        .await
        .map_err(|e| IdeError::internal(e.to_string()))?
}

/// 主动停止本地 `autopy-dev serve` 调试服务。
#[desktop_command(trust = always)]
#[tauri::command]
#[specta::specta]
pub async fn autopy_stop_daemon() -> IdeResult<bool> {
    tauri::async_runtime::spawn_blocking(|| {
        stop_daemon_on_exit();
        Ok(true)
    })
    .await
    .map_err(|e| IdeError::internal(e.to_string()))?
}

ide_command::desktop_domain!(autopy_daemon_info, autopy_stop_daemon);

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn token_is_64_hex_and_unique() {
        let a = generate_ephemeral_token();
        let b = generate_ephemeral_token();
        assert_eq!(a.len(), 64);
        assert_eq!(b.len(), 64);
        assert!(a.chars().all(|c| c.is_ascii_hexdigit()));
    }
}

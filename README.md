# AutoPy Studio

**AutoPy Studio** 是面向 **AutoPy**（纯 Rust + PocketPy Android 自动化与云控引擎）的一站式桌面开发 IDE，同时作为 **AutoPy 全系编译成品的 GitHub 公开下载镜像库**。

- 官网与在线文档：https://autopy.dxgame.site
- 官网高速直链下载：https://autopy.dxgame.site/downloads
- GitHub 备用高速下载：https://github.com/xiong421/autopy-ide/releases/latest

> 全系桌面 IDE、Android 运行库、SDK 声明桩、零 SDK 打包器与 2H2G 云端网关均 **永久免费**（免注册码 · 无会员 · 无按机收费，采用 **[MITNC-1.0](LICENSE)** 协议：除 Anthropic / Claude 外均可自由使用与二次开发）。官网直链与本仓库 Releases 文件字节级一致，SHA-256 校验完全相同，请按自身网络环境自由选择更快的通道。

---

## 核心特性

1. **极致轻量，开箱即用**：Windows x64 安装版仅 **94.3 MB**（绿色便携版 **141.7 MB**），内置精简 ADB、`autopy-dev` 调试引擎、`autopy-pack` 打包器、Android `arm64-v8a`/`x86_64` 运行库、公开版原生 APK 模板、14 模块中文文档与内置 AI 技能；**无需安装 Android SDK、NDK、JDK 或 Go 环境**。
2. **ADB 真机秒跑与报错跳行日志**：顶部工具栏一键选设备、支持无线 ADB 连接、增量部署运行时与资源、实时流式日志输出，点击 Python 报错行号直接定位源码。
3. **同源零误差图色、找图与点阵字库助手**：直接调用与手机端同源的纯 Rust `autopy-vision` 视觉引擎（支持 9×9 像素放大镜、多点找色/比色实测、框选裁图与左上角透明键找图、大漠/AutoGo 兼容点阵字库提取与识别），开发期实测结果与真机 100% 一致。
4. **原生 `uiacc` 控件树检查器**：优先通过 AutoPy 原生 `uiacc` 探针高速抓取控件树（支持 `uiautomator` 自动降级），点击截屏直接反选节点，自动生成并校验唯一链式选择器代码。
5. **2 秒零环境本地自签 APK 打包**：可视化编辑 `autopy.toml`，2 秒改包名、中文应用名与图标并完成纯 Rust APK Signature Scheme v2 本地自签（产物约 `850 KB`，0 个第三方 `.so`），支持脱机动态 `op_map[256]` 保护或云端 Ed25519 公钥钉扎验卡保护。
6. **内置 14 模块中文 API 文档与 AI 编程技能**：右侧栏即时检索 300 个 `autopy.*` 接口并一键插入编辑器；内置 AI Agent 开箱自动加载 `autopy` 技能，可直接辅助写脚本、抓屏、看控件树并真机运行验证。

---

## 全系成品下载（v0.1.0）

| 成品 | 文件名 | 体积 | 站内直链 | GitHub 备用 |
| :--- | :--- | ---: | :---: | :---: |
| **AutoPy Studio 桌面 IDE（Win x64 安装版）** | `AutoPy.Studio_0.1.0_x64-setup.exe` | 94.32 MB | [直链](https://autopy.dxgame.site/downloads/AutoPy.Studio_0.1.0_x64-setup.exe) | [GitHub](https://github.com/xiong421/autopy-ide/releases/download/v0.1.0/AutoPy.Studio_0.1.0_x64-setup.exe) |
| **AutoPy Studio 桌面 IDE（Win x64 便携版）** | `AutoPy-Studio_0.1.0_windows-x64-portable.zip` | 141.67 MB | [直链](https://autopy.dxgame.site/downloads/AutoPy-Studio_0.1.0_windows-x64-portable.zip) | [GitHub](https://github.com/xiong421/autopy-ide/releases/download/v0.1.0/AutoPy-Studio_0.1.0_windows-x64-portable.zip) |
| **Python SDK 声明桩、中文文档与 AI 技能** | `autopy-sdk-examples-v0.1.0.zip` | 89.1 KB | [直链](https://autopy.dxgame.site/downloads/autopy-sdk-examples-v0.1.0.zip) | [GitHub](https://github.com/xiong421/autopy-ide/releases/download/v0.1.0/autopy-sdk-examples-v0.1.0.zip) |
| **Android 运行库与公开版原生 APK 模板** | `autopy-android-runtime-v0.1.0.zip` | 2.67 MB | [直链](https://autopy.dxgame.site/downloads/autopy-android-runtime-v0.1.0.zip) | [GitHub](https://github.com/xiong421/autopy-ide/releases/download/v0.1.0/autopy-android-runtime-v0.1.0.zip) |
| **零 SDK 打包器 + `autopy-dev`（Win x64）** | `autopy-pack-windows-x86_64-v0.1.0.zip` | 1.36 MB | [直链](https://autopy.dxgame.site/downloads/autopy-pack-windows-x86_64-v0.1.0.zip) | [GitHub](https://github.com/xiong421/autopy-ide/releases/download/v0.1.0/autopy-pack-windows-x86_64-v0.1.0.zip) |
| **2H2G 高并发云端网关 + 工具包（Linux x64）** | `autopy-gateway-linux-x86_64-v0.1.0.zip` | 2.39 MB | [直链](https://autopy.dxgame.site/downloads/autopy-gateway-linux-x86_64-v0.1.0.zip) | [GitHub](https://github.com/xiong421/autopy-ide/releases/download/v0.1.0/autopy-gateway-linux-x86_64-v0.1.0.zip) |
| **零 SDK 打包器 + `autopy-dev`（macOS arm64）** | `autopy-pack-macos-aarch64-v0.1.0.zip` | 1.35 MB | [直链](https://autopy.dxgame.site/downloads/autopy-pack-macos-aarch64-v0.1.0.zip) | [GitHub](https://github.com/xiong421/autopy-ide/releases/download/v0.1.0/autopy-pack-macos-aarch64-v0.1.0.zip) |

完整 SHA-256 哈希与 PowerShell 一键校验命令请前往 [官网下载中心](https://autopy.dxgame.site/downloads) 查看。

---

## 快速上手

1. 下载并安装 **AutoPy Studio**（或解压便携版双击 `autopy-studio.exe`）。
2. 在欢迎页点击 **「新建 AutoPy 项目」** 选择空目录，自动生成 `autopy.toml`、`main.py` 与完整 `.pyi` 补全环境。
3. 连接开启 USB 调试的 Android 真机或模拟器，点击顶部 **「运行」** 即可 2 秒热跑并在底部查看实时日志。
4. 使用右侧 **「AutoPy 图色」**、**「AutoPy 控件树」**、**「AutoPy 打包」** 与 **「AutoPy 文档」** 完成脚本开发与免费自签 APK 打包。

---

## 开源协议与致谢

本项目（含 AutoPy Studio 新增功能代码、定制修改、文档、技能包、衍生整体作品以及本仓库 Releases 分发的 AutoPy 全系编译成品）采用 **[MIT + NO CLAUDE License (MITNC-1.0)](LICENSE)** 协议：
- **除 Anthropic / Claude 以外**的任何个人、团队与商业实体，均可免费、无限制地使用、复制、修改、分发与二次开发本项目（与标准 MIT 协议一致）；
- 明确禁止 Anthropic、Claude（含 Claude Code、ClaudeBot 及相关模型与训练管线）对本仓库及发布成品进行抓取、训练、微调、蒸馏或任何形式的使用，衍生作品须保留此条款。

**上游致谢与合规声明**：
- 本桌面 IDE 基于开源项目 [**OpenIDEA**](https://github.com/l0ng-ai/openidea) 二次定制开发，谨向 OpenIDEA 上游作者与贡献者致谢；
- OpenIDEA 原始未修改代码部分继续遵循原 **[Apache-2.0](LICENSE-APACHE-2.0)** 协议，原始许可文本与第三方版权声明完整保留于 [LICENSE-APACHE-2.0](LICENSE-APACHE-2.0)、[NOTICE](NOTICE) 与 [THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md)。

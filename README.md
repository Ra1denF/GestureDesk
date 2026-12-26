# GestureDesk

用普通摄像头在 Windows 上控制鼠标、滚轮和媒体快捷键的本地 AI 手势控制台。

> **当前版本：`v0.2.0-alpha.17`** · Windows 10/11 x64 · 摄像头画面和识别数据不上传。

## 重点

- **单手掌心操控**：右手 `Pointing_Up` 移动，拇指外展单击/双击，`Victory` 右键，`Thumb_Up` 拖动，`Closed_Fist` 冻结，`Thumb_Down` 回中，`Open_Palm` 上下滚轮。
- **普通手势映射**：支持六类 MediaPipe 手势，可自定义全局或按软件区分的媒体/快捷键映射。
- **稳定优先**：One Euro 平滑、浮点光标、点击锚点补偿、拖动强制 `mouseup`、屏幕物理分辨率与摄像头像素死区适配。
- **本地与安全**：离线模型、本地配置与日志；Electron sandbox、CSP、IPC 来源校验和受信任窗口权限。

## 快速开始

要求：Windows、Node.js ≥ 22.12、普通 USB/内置摄像头。

```powershell
npm ci
npm run build
.\start-local.cmd
```

启动后点击 **开启摄像头 / Open camera**。详细手势、镜像安装和权限说明见下方文档。

## 文档

- [使用指南](docs/USAGE.md)：手势表、安装启动、权限、隐私、故障排查与已知限制
- [开发与架构](docs/DEVELOPMENT.md)：目录结构、输入流水线、安全实现与测试
- [演示录屏](docs/MEDIA.md)：回中、左右键单击、左键长按、Clutch 指针冻结与滚轮
- [安全策略](SECURITY.md)：漏洞报告、日志隐私与高权限说明
- [变更日志](CHANGELOG.md) · [Roadmap](TODO.md)

## 状态

这是可试用的 Alpha 原型，不是生产级通用输入设备。当前主要在 Windows 11、640×480 摄像头和单台 2560×1600（150% 缩放）显示器上验证；其他硬件、光照和游戏窗口需自行测试。

## 许可

本项目源码采用 [MIT License](LICENSE)。随仓库分发的 MediaPipe WASM/JS 与 Gesture Recognizer 模型采用 Apache-2.0；详见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。

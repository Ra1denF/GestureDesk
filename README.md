# GestureDesk

本地 AI 手势控制台 / Local AI gesture control desk.

GestureDesk 是一个使用普通摄像头识别手部关键点的 Windows 桌面辅助输入工具。它在本地运行 MediaPipe Gesture Recognizer，将稳定手势映射为媒体/快捷键动作，并提供一套独立的鼠标控制模式。识别、配置和日志均留在本机。

> 状态：`v0.2.0-alpha.17`。这是可试用的 Alpha 原型，不是生产级通用输入设备。当前主要在 Windows 11、单个 640×480 摄像头和一台 2560×1600（150% 缩放）显示器上验证；其他硬件和光照环境需要自行测试。

## 功能

### 鼠标模式

在侧栏打开独立的“鼠标模式”开关后，以下动作不会被当作普通手势映射：

| 右手手势 | 指针行为 |
|---|---|
| 稳定 `Pointing_Up` | 由掌心中心驱动光标移动 |
| `Pointing_Up` + 拇指外展 | 3 秒内收回拇指 = 单击；保持 3 秒 = 只双击一次 |
| 稳定 `Victory` | 右键一次 |
| 稳定 `Thumb_Up` 保持 | 按下左键并移动拖动；松开/切手势/切前台强制释放 |
| `Closed_Fist` | Clutch：冻结并结束当前指针会话，复位手部后重新起手 |
| `Thumb_Down` 保持 0.8 秒 | 光标回到主显示器物理中心 |
| `Open_Palm` 上下移动 | 单手滚轮；手机上滑式自然滚动（手上移查看下方内容） |

- 左手 `Pointing_Up` 仍可作为兼容滚轮方式。
- 鼠标关闭后，上述 Pointer Mode 保留手势不会驱动系统鼠标。
- 指针使用掌心中心、x/y 独立 One Euro 滤波、浮点虚拟光标及绝对坐标输出。
- 屏幕适配使用物理像素：速度按当前显示器分辨率相对 2560×1600 参考屏缩放，边界按物理屏幕裁剪；摄像头实际分辨率约束最小死区（每轴 0.4 个摄像头像素）。
- 点击/拖动/右键带锚点补偿、手势优先级与强制 `mouseup` 安全释放。

### 普通手势映射

- 内置六类手势：`Closed_Fist`、`Open_Palm`、`Pointing_Up`、`Thumb_Down`、`Thumb_Up`、`Victory`。
- 默认 Global 映射包含播放/暂停、音量加减。
- 可在主界面添加软件配置、添加/启停/删除映射。
- 手部稳定器使用置信度门控、多数票、连续确认、迟滞与丢帧宽限。

### 本地界面

- 中 / English 界面即时切换。
- 摄像头窗口显示实际分辨率/FPS 调试面板、21 点手部骨架叠加及 `[GestureDesk]` 日志。
- 摄像头默认请求 640×480@30fps；曾测得 1280×720 输入会显著降低处理帧率，因此不是默认值。
- 配置与日志保存在项目目录 `.runtime/`，不进入版本控制。

## 安装与启动

环境要求：

- Windows 10/11 x64（需要能访问摄像头的桌面会话）
- Node.js **≥ 22.12**（Electron 45 安装要求）
- npm
- 普通 USB 或内置摄像头

```powershell
npm ci
npm run build
.\start-local.cmd
```

`npm ci` 的 `postinstall` 会下载 Electron 运行时。若所在网络无法访问 Electron 的 GitHub Release 下载源，可在安装前设置可信镜像，例如：

```powershell
$env:ELECTRON_MIRROR = "https://npmmirror.com/mirrors/electron/"
npm ci
```

启动后点击主界面的 **开启摄像头 / Open camera**，并在首次使用时确认权限。请从资源管理器启动；受限终端或自动化会话可能无法访问摄像头。

可选：从源码构建本地启动器（该二进制不进入版本控制）：

```powershell
C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe /nologo /target:winexe /out:start-local.exe tools\StartLocal.cs
.\start-local.exe
```

如果希望先看开发界面，可使用 `npm run dev`。

### 权限说明

- GestureDesk 默认以普通用户权限运行，不请求管理员权限。
- 需要控制以管理员身份运行的目标窗口时，Windows UIPI 会阻止普通权限程序发送的模拟输入。此时只有用户明确确认 UAC 后，才以相同权限启动 GestureDesk。
- 管理员模式会给予程序更广的系统输入能力；请只运行自己信任的源码/构建，并自行确认目标软件的服务条款和反作弊政策。
- 项目没有自动提权、驱动、内核组件或反作弊绕过功能。

## 隐私与本地数据

- 摄像头只在用户主动打开摄像头窗口后访问；画面不离开本机，也不上传云端。
- 主进程日志：`.runtime/logs/app.log`
- 渲染日志：`.runtime/logs/electron.log`（包含手势分数/状态遥测与摄像头设备信息）
- 配置：`.runtime/userdata/config.json`（包含软件名称、进程名与映射）
- 这些文件可能包含前台程序名、使用习惯和设备信息，默认被 `.gitignore` 忽略。公开 issue 或分享日志前请先自行脱敏，不要公开包含个人画面或环境的截图。
- 本项目不包含云端请求或遥测上传；模型/WASM 从仓库本地加载。

## 安全设计

- Electron 渲染窗口启用 `contextIsolation`、禁用 `nodeIntegration`、启用 `sandbox` 与 `webSecurity`；启动脚本不再使用 `--no-sandbox`。
- preload 只暴露最小 `gestureApi` 方法。
- IPC 仅接受来自 GestureDesk 自有窗口主 frame、且 URL 位于本地 `dist/index.html`（开发模式为已配置的 Vite origin）的请求。
- 禁止新窗口、外部导航和 `webview` 附加。
- 摄像头/媒体权限只对受信任的 GestureDesk 摄像头窗口开放。
- 生产构建通过 CSP 限制脚本、样式、媒体、Worker 和连接来源，并允许本地 WASM。
- 这些措施降低攻击面，但不能替代对依赖升级和代码变更的审查；安全问题请见 [SECURITY.md](SECURITY.md)。

## 开发与验证

```powershell
npm test
npm run typecheck
npm run build
```

测试使用 Node 内置测试运行器，覆盖手势稳定器、拇指点击几何、One Euro/掌心中心/滚轮方向、滚轮累积器、Pointer Mode 规则与分辨率换算。摄像头、Electron 权限和桌面输入仍需要真实设备验证。

### 目录

- `common/`：配置类型、映射、Pointer Mode 规则、滚轮累积和显示缩放纯函数
- `src/helpers/`：One Euro、掌心中心、手势稳定器和拇指点击几何
- `src/pages/Camera.tsx`：摄像头窗口、MediaPipe 流水线、各手势状态机与调试面板
- `src/pages/Dashboard.tsx`：主界面、配置管理、鼠标模式说明和调参
- `electron/main.ts`：窗口、IPC、权限、配置持久化、前台进程监控与系统输入
- `electron/preload.ts`：最小化 `contextBridge` API
- `public/models/`、`public/mediapipe/wasm/`：本地模型与 WASM 运行资源
- `tests/`、`tools/`：单元测试与本地启动器源码

## 已知限制

- 摄像头视角、光照、遮挡、手型与距离会影响识别；连续举手指向会疲劳。
- 640×480 输入的处理帧率约 13–15fps，不适合高精度/高速场景。
- 相对移动需要多次 Clutch 或回中才能跨越较大屏幕范围；灵敏度和死区因手型与摄像头而异。
- 可选高分辨率开关、按应用启用/禁用 Pointer Mode、完整 DPI 校准和自动化 E2E 测试仍未实现。
- 无安装包、代码签名或自动更新；公开源码不等于已完成 Windows 发布工程。
- 游戏/管理员窗口兼容性取决于权限与目标软件；不保证在所有游戏中可用，也不支持绕过反作弊。

更多计划见 [TODO.md](TODO.md)，版本记录见 [CHANGELOG.md](CHANGELOG.md)。

## 许可证与第三方组件

本项目源码采用 MIT License，见 [LICENSE](LICENSE)。

随仓库分发的 MediaPipe WASM/JS 与 Gesture Recognizer 模型采用 Apache License 2.0；其他依赖的版权与许可证见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。第三方组件归各自作者所有。

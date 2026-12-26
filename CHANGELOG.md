# Changelog

## 文档更新 — 2026-12-26 — 添加实机演示 GIF

- 新增 `docs/MEDIA.md` 演示页与 `docs/assets/`：回中、左右键单击、左键长按、Clutch 指针冻结、滚轮共 5 个操作 GIF。
- README 首页仅新增一条演示页入口。

## 文档更新 — 2026-12-25 — README 首页精简

- README 首页改为项目定位、核心重点、三步快速开始与文档入口。
- 详细手势表、权限、隐私、调参与故障排查移至 `docs/USAGE.md`；架构、安全实现与测试移至 `docs/DEVELOPMENT.md`。

## v0.2.0-alpha.17 — 2026-12-25 — GitHub 发布前安全与合规整改

- 升级 Electron `29.4.6` → `45.8.2`（Electron 29 已停止安全支持）；升级
  Vite `5.4.19` → `8.4.6`、
  `@vitejs/plugin-react` 6.4.0、`vite-plugin-electron` 1.2.0 并补齐
  `vite-plugin-electron-renderer` 1.0.0。为 Electron 主进程保留原生依赖
  external 配置，避免 Node native addon 被错误打包。
- 移除启动器 `--no-sandbox` 与 `icacls` 修改；渲染窗口显式启用 sandbox。
- 添加生产构建 CSP、IPC sender/frame 校验、窗口导航/新窗口/webview 限制、
  摄像头/媒体权限仅允许受信任摄像头窗口。
- 添加 MIT LICENSE、SECURITY.md、THIRD_PARTY_NOTICES.md 与 Apache-2.0
  许可证文本；本地日志/未签名启动器不再进入公开跟踪。
- README、Roadmap 与公开变更日志清理本地绝对路径、个人使用环境与本地
  验证流水；依赖改用官方 npm registry 锁定。
- 完善 `npm test` 脚本，覆盖全部现有纯函数/状态机测试。
- 官方 registry 完整 `npm audit`（含 dev）：0 vulnerabilities；`package-lock`
  的 resolved URL 全部为 `registry.npmjs.org`。
- 用内置 Windows PowerShell 的轻量 Win32 `GetForegroundWindow` 轮询替代
  `get-windows`/node-pre-gyp 原生依赖，避免公开用户安装时访问 GitHub
  Release 下载预编译二进制、或需要本机 C++ 构建链；安装依赖进一步减少。
- Electron 45 不再自动下载运行时，新增根 `postinstall` 显式执行其
  `install.js`，并记录可选 `ELECTRON_MIRROR` 安装说明；已用独立空目录
  `npm ci` 验证。

## v0.2.0-alpha.16 — 2026-12-25 — 物理像素修正

- 修复 Electron 的 DIP 坐标（1707×1067）与 robotjs 物理像素（2560×1600）
  混用造成的屏幕内部限位。
- 使用主屏物理尺寸校正、次屏按 scaleFactor 换算，按物理显示器选择缩放
  与裁剪；回中改为物理屏幕中心 (1280,800)。
- 屏幕缩放参考改为物理 2560×1600。

## v0.2.0-alpha.15 — 2026-12-25 — 分辨率自适应

- 指针增益按显示分辨率相对参考屏缩放；摄像头真实尺寸决定每轴至少
  0.4 像素的归一化死区下限。
- 会话日志记录实际 cameraWidth/Height 与有效死区。

## v0.2.0-alpha.14 — 2026-12-25 — 手机式滚轮方向

- 手上移 → 查看下方内容（滚轮向下），手下移 → 回看上方；右手掌心与
  左手 Pointing_Up 共用同一方向。

## v0.2.0-alpha.13 — 2026-12-25 — 单手掌心滚轮

- 右手 `Open_Palm` 稳定后上下移动掌心驱动滚轮，保留左手 `Pointing_Up`。
- 收紧拇指点击 arming 条件并处理手势切换取消，避免 Open_Palm 误点击。

## v0.2.0-alpha.12 — 2026-12-25 — 右手倒拇指回中

- `Thumb_Down` 稳定保持 800ms → 主屏中心；倒计时进度条与松开重置。

## v0.2.0-alpha.11 — 2026-12-25 — 右手竖大拇指拖动

- `Thumb_Up` 稳定后按下左键，掌心位移拖动；松开/丢手/切前台/Clutch/
  关闭窗口/退出强制 `mouseup`。

## v0.2.0-alpha.10 — 2026-12-25 — Victory 右键

- `Victory` 候选提前冻结与锚点锁存，稳定后单次右键，需释放再触发。

## v0.2.0-alpha.9 — 2026-12-25 — 拇指外展单击/双击

- 食指保持指向移动，拇指外展锁定锚点；3 秒内收回单击，保持 3 秒只双击。

## v0.2.0-alpha.8 — 2026-12-25 — 灵敏度设置

- 指针/滚轮增益与死区、One Euro minCutoff/beta/dCutoff 可调，恢复默认。

## v0.2.0-alpha.7 — 2026-12-25 — 分辨率默认

- 默认 640×480@30fps；1280×720 全幅输入因处理帧率明显下降而回退。

## v0.2.0-alpha.6 — 2026-12-25 — Clutch

- 右手 `Closed_Fist` 冻结/结束指针会话，复位后重新起手不跳变。

## v0.2.0-alpha.5 — 2026-12-25 — 稳定手势驱动

- 原始短暂抖动不重建指针会话；丢帧宽限与关键点缺失冻结。

## v0.2.0-alpha.4 — 2026-12-25 — 输入与过滤

- 掌心中心、x/y One Euro、浮动虚拟坐标、绝对鼠标输出、浮点滚轮累积。

## v0.2.0-alpha.1–3 — 2026-12-25 — 基础重建

- 本地 MediaPipe VIDEO 识别、稳定器、双语配置界面、旧映射迁移与独立
  Pointer Mode 开关。

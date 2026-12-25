# 开发与架构

[返回首页](../README.md) · [使用指南](USAGE.md) · [安全策略](../SECURITY.md)

## 技术栈

- Electron `45.8.2`、React `18`、TypeScript `5.8`（锁文件解析）
- Vite `8.4.6`、`@vitejs/plugin-react` 6、`vite-plugin-electron` 1.2
- MediaPipe Tasks Vision `0.10.12`（本地 WASM 与 Gesture Recognizer 模型）
- `@hurdlegroup/robotjs`（N-API 预编译桌面输入）
- Node.js **≥ 22.12**

## 目录

```text
common/                    配置类型、映射、Pointer Mode、滚轮、显示缩放纯函数
src/helpers/               One Euro、掌心中心、手势稳定器、拇指点击几何、骨架绘制
src/hooks/                 配置状态、视频帧调度
src/pages/Camera.tsx       摄像头窗口、MediaPipe 流水线、Pointer Mode 状态机
src/pages/Dashboard.tsx    主界面、配置管理、鼠标模式说明和调参
electron/main.ts           窗口、IPC、权限、配置、输入执行、前台进程监控
electron/preload.ts        最小 contextBridge API
public/models/             gesture_recognizer.task（Apache-2.0）
public/mediapipe/wasm/     本地 WASM/JS 运行资源（Apache-2.0）
tests/                     Node 内置测试运行器测试
tools/StartLocal.cs        本地启动器源码
```

## 脚本

```powershell
npm ci               # 安装锁定依赖；postinstall 下载 Electron 运行时
npm run dev          # Vite 开发模式
npm test             # 全量纯逻辑/状态机测试
npm run typecheck    # tsc --noEmit
npm run build        # 构建 renderer、Electron main、preload 到 dist / dist-electron
npm start            # electron .（先执行 build）
```

`vite-plugin-electron` 的 `notBundle()` 会保持 `@hurdlegroup/robotjs` 等原生依赖 external，避免 `node-gyp-build` 在打包产物目录寻找 native addon。启动器的 `--no-sandbox` 已移除；Electron 45 不再自动下载运行时，因此根 `postinstall` 显式执行 `node_modules/electron/install.js`。

## 输入流水线

1. 浏览器 `getUserMedia` 获取摄像头帧（默认理想 640×480@30fps），通过 `requestVideoFrameCallback` 调度。
2. `GestureRecognizer` VIDEO 模式在本机输出 21 点手部关键点、左右手 handedness 与手势分数。
3. `gestureStabilizer` 按左右手独立做置信度门控、多数票、连续确认、迟滞与丢帧宽限，输出稳定标签。
4. `Camera.tsx` 按优先级分派 Pointer Mode 状态机：
   - Victory 右键 → Thumb_Up 拖动 → Thumb_Down 回中 → 拇指点击 → Clutch → 普通指针/滚轮
   - 各动作有锚点锁存、候选宽限、冷却或强制释放；状态切换会取消不适用的待定动作。
5. 鼠标移动/滚轮经 `window.gestureApi.pointer` 到主进程。渲染层输出参考屏像素增量或滚轮单位；主进程累加浮点虚拟光标/滚轮余量并用绝对坐标或整数滚轮发送。
6. Clutch、退出、丢手、切换前台、关闭窗口等安全路径释放拖动与锚点。

### 滤波与分辨率

- 掌心中心 = wrist(0) 与 MCP(5,9,13,17) 平均。
- x/y 各一个 One Euro；`minCutoff`、`beta`、`dCutoff` 和速度/死区由 `pointerMode.tuning` 配置。
- 屏幕坐标：Electron `display.bounds` 是 DIP，robotjs/SendInput 是物理像素。`common/displayScaling.ts` 的 `toPhysicalDisplay` 用 `robot.getScreenSize()` 校正主屏尺寸，次屏按 `scaleFactor` 换算；`findPhysicalDisplayAt` 按物理矩形选择显示器，边界裁剪也用物理坐标。
- 物理参考屏 2560×1600；当前屏幕指针位移按物理宽高分别缩放。
- 摄像头像素死区 `minimumCameraDeadzone = 0.4 / dimensionPx`，实际每轴阈值 `max(用户死区, 最小值)`；实际 `tempCanvas` 宽高变化后下一帧自动采用新下限。
- 滚轮采用手机式自然滚动：Camera y 向下增长，手上移（负 delta）产生负滚轮单位（向下查看）；左右手共用同一方向函数。

## 安全实现

- BrowserWindow：`contextIsolation: true`、`nodeIntegration: false`、`sandbox: true`、`webSecurity: true`，preload 只暴露最小 `gestureApi`。
- IPC：`onTrusted` / `handleTrusted` 要求 sender 属于 GestureDesk main/camera 窗口、事件来自 main frame，并且 frame URL 是本地 `dist/index.html`（开发模式为 Vite origin）。
- 禁止弹新窗口、外部导航与 `webview` attach。
- 权限：媒体权限仅授予受信任的 GestureDesk 摄像头窗口。摄像头和识别只在用户打开摄像头窗口后运行。
- 生产构建由 Vite 插件注入 CSP：限制脚本/样式/媒体/Worker/连接来源，允许本地 WASM 需要的 `wasm-unsafe-eval`。
- 前台进程监控：使用 Windows 自带 PowerShell 调用固定内联 Win32 `GetForegroundWindow`/`GetWindowThreadProcessId` 查询，不依赖 `get-windows` 或额外原生预编译下载。Node 按行读取进程名并发送给摄像头窗口。
- 日志与配置写入项目 `.runtime/`，已 `.gitignore`；不要提交日志、用户配置或截图。

## 测试

```powershell
npm test
npm run typecheck
npm run build
```

当前测试文件：

- `gestureStabilizer.test.ts`：置信度门控、连续确认、迟滞与丢帧
- `thumbClick.test.ts`：拇指点击/双击几何阈值
- `pointerFilter.test.ts`：掌心中心、One Euro、暂停重置、滚轮方向
- `wheelAccumulator.test.ts`：浮点滚轮累积
- `pointerMode.test.ts`：迁移、配置校验、Pointer Mode 手势保留规则
- `displayScaling.test.ts`：参考屏幕比例、DIP→物理尺寸校正、物理矩形选择、摄像头死区

实机验证仍需 Windows 摄像头与桌面交互；纯函数测试不能替代权限/设备/前台窗口测试。

## 已知研究/改进方向

- 静止锁定与运动迟滞、掌尺度归一化、关键点置信度与 `thumbReach` 平滑
- GPU delegate / Worker、ROI 高分辨率关键点，提高有效帧率与精度
- 用户校准 profile、可选目标吸附、每应用启用/禁用
- 混合 DPI 多显示器的更多硬件验证、完整 E2E 自动化

版本记录见 [CHANGELOG.md](../CHANGELOG.md)，计划见 [TODO.md](../TODO.md)。

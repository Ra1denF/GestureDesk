# Third-Party Notices

GestureDesk 的原创源码采用 MIT License（见 `LICENSE`）。以下第三方组件、
模型和运行资源仍适用其各自许可证。本文件不改变这些许可证。

## 随仓库分发的资源

### MediaPipe Gesture Recognizer

- 文件：`public/models/gesture_recognizer.task`
- 文件：`public/mediapipe/wasm/vision_wasm_internal.{js,wasm}`、
  `vision_wasm_nosimd_internal.{js,wasm}`
- 来源：Google AI Edge / MediaPipe Tasks Vision `@mediapipe/tasks-vision`
  `0.10.12`，以及 MediaPipe Gesture Recognizer 模型文件。
- 许可证：Apache License 2.0。完整条款见 `LICENSES/Apache-2.0.txt`。
- 参考：
  - https://github.com/google-ai-edge/mediapipe
  - https://developers.google.com/edge/mediapipe/solutions/vision/gesture_recognizer
  - https://developers.google.com/edge/mediapipe/solutions/customization/gesture_recognizer
- 模型与 WASM 从上游发布物取得；本项目未修改这些二进制资源。

## 直接运行时依赖

以下版本来自 `package-lock.json`；完整传递依赖树及许可证元数据可在安装后的
`node_modules` 中查看。

| 组件 | 版本 | 许可证 | 上游 |
|---|---:|---|---|
| `@mediapipe/tasks-vision` | 0.10.12 | Apache-2.0 | Google AI Edge |
| `@hurdlegroup/robotjs` | 0.12.3 | MIT | https://github.com/hurdlegroup/robotjs |
| `react` / `react-dom` | 18.3.1 | MIT | https://github.com/facebook/react |
| `react-webcam` | 7.2.0 | MIT | https://github.com/mozmorris/react-webcam |

## 开发与构建依赖

- Electron `45.8.2`：MIT；其分发包含 Chromium、Node.js 和其他组件，适用各自的
  BSD 风格与第三方许可证。公开的桌面二进制若打包 Electron，必须同时附带其
  `LICENSE.electron.txt` 与 Chromium/第三方许可文件。
- Vite、React 插件、TypeScript、vite-plugin-electron、`@types/*` 等：使用
  各自 package metadata 中的 MIT/Apache-2.0/BSD 等许可证。

## 使用说明

MIT 与 Apache-2.0 的完整条款分别见 `LICENSE` 与 `LICENSES/Apache-2.0.txt`。
若再分发包含依赖的桌面构建、安装包或源码快照，请保留相应版权声明、许可证
文本与 NOTICE（如上游提供）。此清单不是法律意见；发布前请按实际打包内容核对。

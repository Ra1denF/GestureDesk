# Security Policy

GestureDesk is an Alpha desktop input-automation tool. It reads a local camera,
monitors foreground process names, stores local configuration, and can send
keyboard shortcuts and mouse input. It does not run a server, require an
account, or upload camera frames.

## Supported versions

Only the latest version on the default branch receives security fixes.

## Reporting a vulnerability

Please do not publish a working exploit, camera image, log, or configuration
containing personal information in a public issue. If the repository is hosted
on GitHub, use a private **Security → Report a vulnerability** advisory with:

- affected version / commit;
- reproduction steps and expected impact;
- whether the issue needs local access, a malicious dependency, or only a
  crafted web page.

If private reporting is unavailable, open a minimal public issue asking for a
private contact without including exploit details.

## Security-relevant scope

- Electron renderer sandbox, navigation, permissions, CSP, preload bridge and
  IPC sender validation.
- Input automation unintentionally typing, clicking or holding a mouse button.
- Camera access outside the user-opened camera window.
- Accidental collection/upload of camera frames or local runtime logs.
- Dependency and release-artifact integrity.

## Local data and diagnostic logs

`.runtime/` is ignored by Git. Logs can contain hand-pose telemetry, camera
settings, window titles/process names and click coordinates. Review and
redact logs before sharing them. Never attach screenshots or video that show
your camera preview or personal desktop.

## Running elevated input automation

GestureDesk does not auto-elevate. Windows UIPI can block input sent to an
administrator window. If you explicitly choose to run GestureDesk elevated,
you give it the same broad desktop-input privileges as other elevated
applications. Only use source or builds you trust and follow the target
application's terms of service and anti-cheat rules.

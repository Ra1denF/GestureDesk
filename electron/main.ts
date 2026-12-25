import { app, BrowserWindow, ipcMain, screen, session } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawn, type ChildProcess } from 'node:child_process';

import robot from '@hurdlegroup/robotjs';

import { createDefaultConfig } from '../common/defaults';
import {
    computeDisplayScale,
    findPhysicalDisplayAt,
    toPhysicalDisplay,
    type PhysicalDisplay,
} from '../common/displayScaling';
import { normalizePointerMode } from '../common/pointerMode';
import { WheelAccumulator } from '../common/wheelAccumulator';
import {
    ACTION_TYPES,
    GLOBAL_PROFILE_ID,
    type ActionType,
    type AppConfig,
} from '../common/types';

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const APP_ROOT = path.resolve(currentDir, '..');
const RUNTIME_DIR = path.join(APP_ROOT, '.runtime');
const USER_DATA_DIR = path.join(RUNTIME_DIR, 'userdata');
const LOG_DIR = path.join(RUNTIME_DIR, 'logs');
const CONFIG_PATH = path.join(USER_DATA_DIR, 'config.json');

fs.mkdirSync(USER_DATA_DIR, { recursive: true });
fs.mkdirSync(LOG_DIR, { recursive: true });
app.setPath('userData', USER_DATA_DIR);

let mainWindow: BrowserWindow | null = null;
let cameraWindow: BrowserWindow | null = null;
let foregroundTimer: NodeJS.Timeout | null = null;
let foregroundProcess = '';
let foregroundMonitor: ChildProcess | null = null;
let foregroundOutput = '';
let virtualCursor: { x: number; y: number } | null = null;
let clickAnchor: { x: number; y: number } | null = null;
let dragActive = false;
let lastPointerDisplayKey = '';
const wheelAccumulator = new WheelAccumulator();

function logMain(message: string) {
    try {
        fs.appendFileSync(
            path.join(LOG_DIR, 'app.log'),
            `${new Date().toISOString()} ${message}\n`,
            'utf8',
        );
    } catch {
        // Logging must never take down the app.
    }
}

function normalizeConfig(value: unknown): AppConfig {
    const fallback = createDefaultConfig('zh');
    if (!value || typeof value !== 'object') return fallback;
    const raw = value as Partial<AppConfig>;
    if (!Array.isArray(raw.profiles)) return fallback;

    const profiles = raw.profiles
        .filter(profile => profile && typeof profile.id === 'string')
        .map(profile => ({
            id: profile.id,
            name: typeof profile.name === 'string' && profile.name ? profile.name : profile.processName || 'Software',
            processName: typeof profile.processName === 'string' ? profile.processName : '',
            mappings: Array.isArray(profile.mappings)
                ? profile.mappings.filter(mapping => mapping && ACTION_TYPES.includes(mapping.action as ActionType))
                : [],
        }));

    if (!profiles.some(profile => profile.id === GLOBAL_PROFILE_ID)) {
        profiles.unshift(fallback.profiles[0]);
    }
    const normalizedPointers = normalizePointerMode(raw.pointerMode, profiles);
    return {
        version: 1,
        settings: {
            language: raw.settings?.language === 'en' ? 'en' : 'zh',
            showDebug: raw.settings?.showDebug !== false,
        },
        pointerMode: normalizedPointers.pointerMode,
        profiles: normalizedPointers.profiles,
    };
}

function loadConfig(): AppConfig {
    try {
        if (!fs.existsSync(CONFIG_PATH)) {
            const initial = createDefaultConfig('zh');
            writeConfig(initial);
            return initial;
        }
        const parsed = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'));
        const normalized = normalizeConfig(parsed);
        if (JSON.stringify(parsed) !== JSON.stringify(normalized)) {
            // Persist one-time migrations so the file on disk matches the
            // independent pointerMode schema even if the user never saves.
            writeConfig(normalized);
            logMain('config migrated to current schema');
        }
        return normalized;
    } catch (error) {
        logMain(`config load failed, using defaults: ${String(error)}`);
        return createDefaultConfig('zh');
    }
}

function writeConfig(config: AppConfig) {
    const tmp = `${CONFIG_PATH}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(config, null, 2), 'utf8');
    fs.renameSync(tmp, CONFIG_PATH);
}

let config = loadConfig();

function broadcastConfig() {
    for (const window of [mainWindow, cameraWindow]) {
        if (window && !window.isDestroyed()) {
            window.webContents.send('config:updated', config);
        }
    }
}

const AUDIO_KEYS: Partial<Record<ActionType, string>> = {
    audio_play_pause: 'audio_pause',
    audio_volume_up: 'audio_vol_up',
    audio_volume_down: 'audio_vol_down',
    audio_mute: 'audio_mute',
    audio_prev: 'audio_prev',
    audio_next: 'audio_next',
};

const MODIFIER_KEYS = new Set([
    'control', 'left_control', 'right_control',
    'alt', 'right_alt', 'shift', 'right_shift',
    'command', 'win',
]);

function triggerShortcut(shortcut: string) {
    const parts = shortcut.split('+').map(part => part.trim()).filter(Boolean);
    const modifiers = parts.filter(part => MODIFIER_KEYS.has(part));
    const keys = parts.filter(part => !MODIFIER_KEYS.has(part));
    if (keys.length !== 1) {
        logMain(`ignore unsupported shortcut: ${shortcut}`);
        return;
    }
    robot.keyTap(keys[0], modifiers);
    logMain(`shortcut sent: ${shortcut}`);
}

function triggerAction(action: ActionType, shortcut: string) {
    if (action === 'shortcut') {
        triggerShortcut(shortcut);
        return;
    }
    const audioKey = AUDIO_KEYS[action];
    if (audioKey) {
        robot.keyTap(audioKey);
        logMain(`audio key sent: ${action}`);
        return;
    }
    if (action === 'mouse_click_right') {
        robot.mouseClick('right', false);
        logMain('right mouse click sent');
    }
}

function movePointer(action: ActionType, dx: number, dy: number) {
    if (!Number.isFinite(dx) || !Number.isFinite(dy)) return;
    // A thumb-click candidate locks the pointer at its anchor. The renderer
    // stops sending moves too, but this hard gate also covers IPC in flight.
    if (clickAnchor) return;
    try {
        if (action === 'mouse_move') {
            const cursor = robot.getMousePos();
            // Keep a floating-point absolute cursor so sub-pixel steps are not
            // lost to rounding. If the real pointer moved externally (or was
            // clamped by a screen edge), re-anchor instead of fighting it.
            if (!virtualCursor
                || Math.abs(cursor.x - Math.round(virtualCursor.x)) > 3
                || Math.abs(cursor.y - Math.round(virtualCursor.y)) > 3) {
                virtualCursor = { x: cursor.x, y: cursor.y };
            }
            const primary = screen.getPrimaryDisplay();
            const primaryPhysicalSize = robot.getScreenSize();
            const electronDisplays = screen.getAllDisplays();
            const displays: PhysicalDisplay[] = electronDisplays.map(display =>
                toPhysicalDisplay(display, primary.id, primaryPhysicalSize));
            const currentDisplay = findPhysicalDisplayAt(displays, virtualCursor.x, virtualCursor.y) ?? displays[0];
            if (!currentDisplay) return;
            const sourceDisplay = electronDisplays.find(display => display.id === currentDisplay.id);
            const displayScale = computeDisplayScale(currentDisplay.width, currentDisplay.height);
            const displayKey = `${currentDisplay.id}:${currentDisplay.width}x${currentDisplay.height}`;
            if (displayKey !== lastPointerDisplayKey) {
                lastPointerDisplayKey = displayKey;
                logMain(`pointer display adaptation physical=${currentDisplay.width}x${currentDisplay.height} gainScale=${displayScale.x.toFixed(3)},${displayScale.y.toFixed(3)} dip=${sourceDisplay?.bounds.width}x${sourceDisplay?.bounds.height}@${sourceDisplay?.scaleFactor}`);
            }
            // Camera-normalized deltas arrive as reference pixels. Scale each
            // axis for the actual display under the cursor before accumulating.
            virtualCursor.x += dx * displayScale.x;
            virtualCursor.y += dy * displayScale.y;

            const minX = Math.min(...displays.map(display => display.x));
            const minY = Math.min(...displays.map(display => display.y));
            const maxX = Math.max(...displays.map(display => display.x + display.width - 1));
            const maxY = Math.max(...displays.map(display => display.y + display.height - 1));
            virtualCursor.x = Math.min(maxX, Math.max(minX, virtualCursor.x));
            virtualCursor.y = Math.min(maxY, Math.max(minY, virtualCursor.y));

            robot.moveMouse(Math.round(virtualCursor.x), Math.round(virtualCursor.y));
        } else if (action === 'mouse_scroll') {
            // The renderer sends wheel units (not pixels). Accumulate fractional
            // units so slow, steady palm motion is not truncated away by the
            // integer-only Windows scroll API.
            const wheelY = wheelAccumulator.push(dy);
            if (wheelY !== 0) robot.scrollMouse(0, wheelY);
        }
    } catch (error) {
        logMain(`pointer action failed: ${String(error)}`);
    }
}

function releasePointerDrag(reason: string) {
    if (!dragActive) return;
    try {
        robot.mouseToggle('up', 'left');
        logMain(`pointer drag released: ${reason}`);
    } catch (error) {
        logMain(`pointer drag release failed: ${String(error)}`);
    }
    dragActive = false;
    clickAnchor = null;
    virtualCursor = null;
    wheelAccumulator.reset();
}

function pageUrl(route: string): string | null {
    const base = process.env.VITE_DEV_SERVER_URL;
    if (!base) return null;
    return `${base.replace(/\/$/, '')}/#${route}`;
}

function isTrustedUrl(url: string): boolean {
    try {
        const parsed = new URL(url);
        const devBase = process.env.VITE_DEV_SERVER_URL;
        if (devBase) {
            return parsed.origin === new URL(devBase).origin;
        }
        if (parsed.protocol !== 'file:') return false;
        const distDir = path.resolve(APP_ROOT, 'dist');
        return path.resolve(fileURLToPath(parsed)) === path.join(distDir, 'index.html');
    } catch {
        return false;
    }
}

function isTrustedSender(event: Electron.IpcMainEvent | Electron.IpcMainInvokeEvent): boolean {
    const sender = event.sender;
    const frame = event.senderFrame;
    if (!frame || frame !== sender.mainFrame) return false;
    return (sender === mainWindow?.webContents || sender === cameraWindow?.webContents)
        && isTrustedUrl(frame.url);
}

function onTrusted(channel: string, listener: (event: Electron.IpcMainEvent, ...args: any[]) => void) {
    ipcMain.on(channel, (event, ...args) => {
        if (!isTrustedSender(event)) {
            logMain(`blocked untrusted IPC: ${channel}`);
            return;
        }
        listener(event, ...args);
    });
}

function handleTrusted(channel: string, listener: (event: Electron.IpcMainInvokeEvent, ...args: any[]) => unknown) {
    ipcMain.handle(channel, (event, ...args) => {
        if (!isTrustedSender(event)) {
            logMain(`blocked untrusted IPC: ${channel}`);
            throw new Error('Untrusted IPC sender');
        }
        return listener(event, ...args);
    });
}

function hardenWebContents(window: BrowserWindow) {
    const contents = window.webContents;
    contents.setWindowOpenHandler(() => ({ action: 'deny' }));
    contents.on('will-navigate', (event, url) => {
        if (!isTrustedUrl(url)) {
            event.preventDefault();
            logMain(`blocked navigation: ${url.slice(0, 160)}`);
        }
    });
    contents.on('will-attach-webview', event => event.preventDefault());
}

function createMainWindow() {
    mainWindow = new BrowserWindow({
        width: 1160,
        height: 780,
        minWidth: 980,
        minHeight: 680,
        title: 'GestureDesk',
        backgroundColor: '#f5f7fb',
        autoHideMenuBar: true,
        webPreferences: {
            preload: path.join(currentDir, 'preload.mjs'),
            contextIsolation: true,
            nodeIntegration: false,
            sandbox: true,
            webSecurity: true,
            backgroundThrottling: false,
        },
    });
    hardenWebContents(mainWindow);
    const url = pageUrl('/main');
    if (url) {
        void mainWindow.loadURL(url);
    } else {
        const file = path.join(APP_ROOT, 'dist', 'index.html');
        void mainWindow.loadURL(`${pathToFileURL(file).href}#/main`);
    }
    mainWindow.on('closed', () => {
        mainWindow = null;
        if (cameraWindow && !cameraWindow.isDestroyed()) cameraWindow.close();
        app.quit();
    });
}

const FOREGROUND_MONITOR_SCRIPT = [
    "Add-Type -TypeDefinition @'",
    'using System;',
    'using System.Runtime.InteropServices;',
    'public static class GestureDeskForeground {',
    '    [DllImport("user32.dll")] private static extern IntPtr GetForegroundWindow();',
    '    [DllImport("user32.dll")] private static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint pid);',
    '    public static string GetName() {',
    '        uint pid;',
    '        IntPtr hwnd = GetForegroundWindow();',
    '        if (hwnd == IntPtr.Zero) return "";',
    '        GetWindowThreadProcessId(hwnd, out pid);',
    '        if (pid == 0) return "";',
    '        try { return System.Diagnostics.Process.GetProcessById((int)pid).ProcessName + ".exe"; } catch { return ""; }',
    '    }',
    '}',
    "'@",
    '$last = ""',
    'while ($true) {',
    '    try { $name = [GestureDeskForeground]::GetName() } catch { $name = "" }',
    '    if ($name -and $name -ne $last) { [Console]::Out.WriteLine($name); [Console]::Out.Flush(); $last = $name }',
    '    Start-Sleep -Milliseconds 250',
    '}',
].join('\n');
const FOREGROUND_MONITOR_COMMAND = Buffer.from(FOREGROUND_MONITOR_SCRIPT, 'utf16le').toString('base64');

function stopForegroundMonitor() {
    if (foregroundTimer) {
        clearTimeout(foregroundTimer);
        foregroundTimer = null;
    }
    const child = foregroundMonitor;
    foregroundMonitor = null;
    foregroundOutput = '';
    if (child && !child.killed) child.kill();
}

function startForegroundMonitor(window: BrowserWindow) {
    stopForegroundMonitor();
    foregroundProcess = '';
    const powerShell = path.join(
        process.env.SystemRoot ?? 'C:\\Windows',
        'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe',
    );
    const child = spawn(powerShell, [
        '-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass',
        '-EncodedCommand', FOREGROUND_MONITOR_COMMAND,
    ], { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
    foregroundMonitor = child;
    child.stdout?.setEncoding('utf8');
    child.stdout?.on('data', (chunk: string) => {
        foregroundOutput += chunk;
        const lines = foregroundOutput.split(/\r?\n/);
        foregroundOutput = lines.pop() ?? '';
        for (const rawName of lines) {
            const name = rawName.trim();
            if (!name || name === foregroundProcess || window.isDestroyed()) continue;
            foregroundProcess = name;
            window.webContents.send('foreground:changed', name);
        }
    });
    child.on('error', error => logMain(`foreground monitor failed: ${String(error)}`));
    child.on('exit', code => {
        if (foregroundMonitor !== child) return;
        foregroundMonitor = null;
        if (window.isDestroyed()) return;
        logMain(`foreground monitor exited: ${String(code)}`);
        foregroundTimer = setTimeout(() => {
            foregroundTimer = null;
            if (!window.isDestroyed()) startForegroundMonitor(window);
        }, 1000);
    });
}

function createCameraWindow() {
    if (cameraWindow && !cameraWindow.isDestroyed()) {
        cameraWindow.focus();
        return;
    }
    cameraWindow = new BrowserWindow({
        width: 1040,
        height: 780,
        minWidth: 860,
        minHeight: 620,
        title: 'GestureDesk Camera',
        backgroundColor: '#05070d',
        autoHideMenuBar: true,
        webPreferences: {
            preload: path.join(currentDir, 'preload.mjs'),
            contextIsolation: true,
            nodeIntegration: false,
            sandbox: true,
            webSecurity: true,
            backgroundThrottling: false,
        },
    });
    hardenWebContents(cameraWindow);
    const url = pageUrl('/camera');
    if (url) {
        void cameraWindow.loadURL(url);
    } else {
        const file = path.join(APP_ROOT, 'dist', 'index.html');
        void cameraWindow.loadURL(`${pathToFileURL(file).href}#/camera`);
    }
    const createdWindow = cameraWindow;
    startForegroundMonitor(createdWindow);
    createdWindow.on('closed', () => {
        releasePointerDrag('camera window closed');
        stopForegroundMonitor();
        if (cameraWindow === createdWindow) cameraWindow = null;
    });
}

app.whenReady().then(() => {
    session.defaultSession.setPermissionCheckHandler((webContents, permission) => {
        return permission === 'media'
            && !!webContents
            && webContents === cameraWindow?.webContents
            && isTrustedUrl(webContents.getURL());
    });
    session.defaultSession.setPermissionRequestHandler((_webContents, permission, callback) => {
        callback(permission === 'media'
            && _webContents === cameraWindow?.webContents
            && isTrustedUrl(_webContents.getURL()));
    });

    handleTrusted('config:load', () => config);
    handleTrusted('config:save', (_event, next: AppConfig) => {
        const normalized = normalizeConfig(next);
        writeConfig(normalized);
        config = normalized;
        if (!config.pointerMode.enabled) {
            releasePointerDrag('pointer mode disabled');
            virtualCursor = null;
            clickAnchor = null;
            wheelAccumulator.reset();
        }
        broadcastConfig();
        logMain(`config saved: ${config.profiles.length} profiles`);
        return config;
    });
    onTrusted('camera:open', () => createCameraWindow());
    onTrusted('camera:close', event => {
        const window = BrowserWindow.fromWebContents(event.sender);
        if (window === cameraWindow) window?.close();
    });
    handleTrusted('foreground:get', () => foregroundProcess);
    onTrusted('pointer:start', () => {
        // Camera starts a new pointer session; the first move re-anchors from
        // the real cursor position.
        if (!config.pointerMode.enabled) return;
        virtualCursor = null;
        clickAnchor = null;
        wheelAccumulator.reset();
        logMain('pointer session started');
    });
    onTrusted('pointer:end', () => {
        releasePointerDrag('pointer session ended');
        virtualCursor = null;
        clickAnchor = null;
        wheelAccumulator.reset();
    });
    onTrusted('action:trigger', (_event, action: ActionType, shortcut: string) => {
        triggerAction(action, typeof shortcut === 'string' ? shortcut : '');
    });
    onTrusted('pointer', (_event, action: ActionType, dx: number, dy: number) => {
        // Hard gate in the action process closes the small IPC window between
        // the user turning Pointer Mode off and the camera renderer updating.
        if (!config.pointerMode.enabled) return;
        movePointer(action, dx, dy);
    });
    onTrusted('pointer:anchor', () => {
        if (!config.pointerMode.enabled || dragActive) return;
        try {
            const cursor = virtualCursor ?? robot.getMousePos();
            clickAnchor = { x: cursor.x, y: cursor.y };
            logMain(`pointer click anchor locked at ${Math.round(clickAnchor.x)},${Math.round(clickAnchor.y)}`);
        } catch (error) {
            logMain(`pointer click anchor failed: ${String(error)}`);
        }
    });
    onTrusted('pointer:release', () => {
        if (!clickAnchor || dragActive) return;
        clickAnchor = null;
        logMain('pointer click anchor released');
    });
    const performPointerClick = (button: 'left' | 'right', doubleClick: boolean) => {
        if (!config.pointerMode.enabled || dragActive) return;
        try {
            // Put the cursor back at the position captured before the gesture
            // began (thumb-out or Victory), so pose-transition drift cannot
            // shift the click target. Keep the anchor locked until release.
            if (clickAnchor) {
                robot.moveMouse(Math.round(clickAnchor.x), Math.round(clickAnchor.y));
                virtualCursor = { x: clickAnchor.x, y: clickAnchor.y };
            }
            robot.mouseClick(button, doubleClick);
            const action = doubleClick ? 'double click' : 'click';
            logMain(clickAnchor ? `pointer ${button} ${action} at anchor` : `pointer ${button} ${action}`);
        } catch (error) {
            logMain(`pointer ${button} ${doubleClick ? 'double click' : 'click'} failed: ${String(error)}`);
        }
    };
    onTrusted('pointer:click', () => performPointerClick('left', false));
    onTrusted('pointer:double-click', () => performPointerClick('left', true));
    onTrusted('pointer:right-click', () => performPointerClick('right', false));
    onTrusted('pointer:drag-start', () => {
        if (!config.pointerMode.enabled || dragActive) return;
        try {
            const cursor = clickAnchor ?? virtualCursor ?? robot.getMousePos();
            robot.moveMouse(Math.round(cursor.x), Math.round(cursor.y));
            virtualCursor = { x: cursor.x, y: cursor.y };
            clickAnchor = null;
            wheelAccumulator.reset();
            robot.mouseToggle('down', 'left');
            dragActive = true;
            logMain(`pointer drag started at ${Math.round(cursor.x)},${Math.round(cursor.y)}`);
        } catch (error) {
            dragActive = false;
            logMain(`pointer drag start failed: ${String(error)}`);
        }
    });
    onTrusted('pointer:drag-end', () => releasePointerDrag('gesture ended'));
    onTrusted('pointer:recenter', () => {
        if (!config.pointerMode.enabled || dragActive) return;
        try {
            const primary = screen.getPrimaryDisplay();
            const physicalPrimary = toPhysicalDisplay(primary, primary.id, robot.getScreenSize());
            const center = {
                x: Math.round(physicalPrimary.x + physicalPrimary.width / 2),
                y: Math.round(physicalPrimary.y + physicalPrimary.height / 2),
            };
            robot.moveMouse(center.x, center.y);
            virtualCursor = { x: center.x, y: center.y };
            clickAnchor = null;
            wheelAccumulator.reset();
            logMain(`pointer recentered at ${center.x},${center.y}`);
        } catch (error) {
            logMain(`pointer recenter failed: ${String(error)}`);
        }
    });

    logMain('app ready');
    createMainWindow();
});

app.on('window-all-closed', () => {
    releasePointerDrag('window closed');
    if (process.platform !== 'darwin') app.quit();
});

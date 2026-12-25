import { contextBridge, ipcRenderer } from 'electron';

import type { ActionType, AppConfig } from '../common/types';

contextBridge.exposeInMainWorld('gestureApi', {
    loadConfig: () => ipcRenderer.invoke('config:load'),
    saveConfig: (config: AppConfig) => ipcRenderer.invoke('config:save', config),
    openCamera: () => ipcRenderer.send('camera:open'),
    closeCamera: () => ipcRenderer.send('camera:close'),
    getForegroundProcess: () => ipcRenderer.invoke('foreground:get'),
    onConfigUpdated: (callback: (config: AppConfig) => void) => {
        const listener = (_event: Electron.IpcRendererEvent, config: AppConfig) => callback(config);
        ipcRenderer.on('config:updated', listener);
        return () => ipcRenderer.removeListener('config:updated', listener);
    },
    onForegroundProcess: (callback: (processName: string) => void) => {
        const listener = (_event: Electron.IpcRendererEvent, processName: string) => callback(processName);
        ipcRenderer.on('foreground:changed', listener);
        return () => ipcRenderer.removeListener('foreground:changed', listener);
    },
    triggerAction: (action: ActionType, shortcut: string) => ipcRenderer.send('action:trigger', action, shortcut),
    pointer: (action: ActionType, dx: number, dy: number) => ipcRenderer.send('pointer', action, dx, dy),
    pointerStart: () => ipcRenderer.send('pointer:start'),
    pointerEnd: () => ipcRenderer.send('pointer:end'),
    pointerAnchor: () => ipcRenderer.send('pointer:anchor'),
    pointerClick: () => ipcRenderer.send('pointer:click'),
    pointerDoubleClick: () => ipcRenderer.send('pointer:double-click'),
    pointerRightClick: () => ipcRenderer.send('pointer:right-click'),
    pointerDragStart: () => ipcRenderer.send('pointer:drag-start'),
    pointerDragEnd: () => ipcRenderer.send('pointer:drag-end'),
    pointerRecenter: () => ipcRenderer.send('pointer:recenter'),
    pointerRelease: () => ipcRenderer.send('pointer:release'),
});

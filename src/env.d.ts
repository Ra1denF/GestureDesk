/// <reference types="vite/client" />

import type { ActionType, AppConfig } from '../common/types';

declare global {
    interface Window {
        gestureApi: {
            loadConfig: () => Promise<AppConfig>;
            saveConfig: (config: AppConfig) => Promise<AppConfig>;
            openCamera: () => void;
            closeCamera: () => void;
            getForegroundProcess: () => Promise<string>;
            onConfigUpdated: (callback: (config: AppConfig) => void) => () => void;
            onForegroundProcess: (callback: (processName: string) => void) => () => void;
            triggerAction: (action: ActionType, shortcut: string) => void;
            pointer: (action: ActionType, dx: number, dy: number) => void;
            pointerStart: () => void;
            pointerEnd: () => void;
            pointerAnchor: () => void;
            pointerClick: () => void;
            pointerDoubleClick: () => void;
            pointerRightClick: () => void;
            pointerDragStart: () => void;
            pointerDragEnd: () => void;
            pointerRecenter: () => void;
            pointerRelease: () => void;
        };
    }
}

export {};

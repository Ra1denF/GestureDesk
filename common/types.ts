export const GESTURE_NAMES = [
    'Closed_Fist',
    'Open_Palm',
    'Pointing_Up',
    'Thumb_Down',
    'Thumb_Up',
    'Victory',
] as const;

export type GestureName = typeof GESTURE_NAMES[number];

export const ACTION_TYPES = [
    'shortcut',
    'mouse_move',
    'mouse_scroll',
    'mouse_click_right',
    'audio_play_pause',
    'audio_volume_up',
    'audio_volume_down',
    'audio_mute',
    'audio_prev',
    'audio_next',
] as const;

export type ActionType = typeof ACTION_TYPES[number];
export type InterfaceLanguage = 'zh' | 'en';
export type HandSelection = 'left' | 'right';

export const POINTER_ACTIONS: ActionType[] = ['mouse_move', 'mouse_scroll'];
export const GLOBAL_PROFILE_ID = 'global';
export const MAPPING_ACTION_TYPES: ActionType[] = ACTION_TYPES.filter(action =>
    action !== 'mouse_move' && action !== 'mouse_scroll',
);

export interface PointerTuning {
    pointerGain: number;
    pointerDeadzone: number;
    scrollGain: number;
    scrollDeadzone: number;
    minCutoff: number;
    beta: number;
    dCutoff: number;
}

export interface PointerModeConfig {
    enabled: boolean;
    moveHand: HandSelection;
    scrollHand: HandSelection;
    tuning: PointerTuning;
}

export interface GestureMapping {
    id: string;
    gestureLeft: GestureName | '';
    gestureRight: GestureName | '';
    action: ActionType;
    shortcut: string;
    enabled: boolean;
}

export interface SoftwareProfile {
    id: string;
    name: string;
    /** Empty for the built-in Global profile. */
    processName: string;
    mappings: GestureMapping[];
}

export interface AppSettings {
    language: InterfaceLanguage;
    showDebug: boolean;
}

export interface AppConfig {
    version: number;
    settings: AppSettings;
    profiles: SoftwareProfile[];
    pointerMode: PointerModeConfig;
}

export function isPointerAction(action: ActionType): boolean {
    return action === 'mouse_move' || action === 'mouse_scroll';
}

export function normalizeProcessName(name: string): string {
    return name.trim().toLowerCase().replace(/\.exe$/i, '');
}

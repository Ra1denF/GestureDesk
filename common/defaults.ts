import {
    GLOBAL_PROFILE_ID,
    type AppConfig,
    type GestureMapping,
    type InterfaceLanguage,
    type PointerModeConfig,
    type PointerTuning,
} from './types.ts';

const defaultMappings: GestureMapping[] = [
    {
        id: 'default-play-pause',
        gestureLeft: 'Open_Palm',
        gestureRight: '',
        action: 'audio_play_pause',
        shortcut: '',
        enabled: true,
    },
    {
        id: 'default-volume-down',
        gestureLeft: 'Thumb_Down',
        gestureRight: '',
        action: 'audio_volume_down',
        shortcut: '',
        enabled: true,
    },
    {
        id: 'default-volume-up',
        gestureLeft: 'Thumb_Up',
        gestureRight: '',
        action: 'audio_volume_up',
        shortcut: '',
        enabled: true,
    },
];

export const DEFAULT_POINTER_TUNING: PointerTuning = {
    pointerGain: 4000,
    pointerDeadzone: 0.0007,
    scrollGain: 4000,
    scrollDeadzone: 0.0009,
    minCutoff: 1.2,
    beta: 5.0,
    dCutoff: 1.0,
};

export const POINTER_TUNING_LIMITS: Record<keyof PointerTuning, { min: number; max: number }> = {
    pointerGain: { min: 1000, max: 10000 },
    pointerDeadzone: { min: 0, max: 0.003 },
    scrollGain: { min: 500, max: 10000 },
    scrollDeadzone: { min: 0, max: 0.003 },
    minCutoff: { min: 0.3, max: 5.0 },
    beta: { min: 0, max: 20.0 },
    dCutoff: { min: 0.5, max: 3.0 },
};

export const DEFAULT_POINTER_MODE: PointerModeConfig = {
    enabled: true,
    moveHand: 'right',
    scrollHand: 'left',
    tuning: { ...DEFAULT_POINTER_TUNING },
};

export function createDefaultConfig(language: InterfaceLanguage = 'zh'): AppConfig {
    return {
        version: 1,
        settings: {
            language,
            showDebug: true,
        },
        pointerMode: { ...DEFAULT_POINTER_MODE, tuning: { ...DEFAULT_POINTER_TUNING } },
        profiles: [
            {
                id: GLOBAL_PROFILE_ID,
                name: 'Global',
                processName: '',
                mappings: defaultMappings.map(mapping => ({ ...mapping })),
            },
        ],
    };
}

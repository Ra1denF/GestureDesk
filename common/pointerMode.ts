import {
    DEFAULT_POINTER_MODE,
    DEFAULT_POINTER_TUNING,
    POINTER_TUNING_LIMITS,
} from './defaults.ts';
import {
    isPointerAction,
    type HandSelection,
    type PointerModeConfig,
    type PointerTuning,
    type SoftwareProfile,
} from './types.ts';

export const CLUTCH_GESTURE = 'Closed_Fist' as const;

export interface PointerModeNormalization {
    pointerMode: PointerModeConfig;
    profiles: SoftwareProfile[];
}

export function normalizePointerTuning(raw: unknown): PointerTuning {
    const source = raw && typeof raw === 'object'
        ? raw as Partial<Record<keyof PointerTuning, unknown>>
        : {};
    const tuning = { ...DEFAULT_POINTER_TUNING };
    for (const key of Object.keys(tuning) as (keyof PointerTuning)[]) {
        const value = source[key];
        if (typeof value !== 'number' || !Number.isFinite(value)) continue;
        const limits = POINTER_TUNING_LIMITS[key];
        tuning[key] = Math.min(limits.max, Math.max(limits.min, value));
    }
    return tuning;
}

function sideOfMapping(mapping: SoftwareProfile['mappings'][number]): HandSelection | null {
    if (mapping.gestureLeft === 'Pointing_Up' && mapping.gestureRight !== 'Pointing_Up') return 'left';
    if (mapping.gestureRight === 'Pointing_Up' && mapping.gestureLeft !== 'Pointing_Up') return 'right';
    return null;
}

/**
 * Mouse movement/scroll used to live inside profile gesture mappings. Strip
 * those legacy entries and carry their hand selection into the independent
 * Pointer Mode config. On later loads the saved pointerMode is sanitized and
 * used as-is.
 */
export function normalizePointerMode(
    rawPointerMode: unknown,
    inputProfiles: SoftwareProfile[],
): PointerModeNormalization {
    const profiles = inputProfiles.map(profile => ({
        ...profile,
        mappings: profile.mappings.filter(mapping => !isPointerAction(mapping.action)),
    }));

    const raw = rawPointerMode && typeof rawPointerMode === 'object'
        ? rawPointerMode as Partial<PointerModeConfig>
        : null;

    if (raw) {
        return {
            pointerMode: {
                enabled: raw.enabled !== false,
                moveHand: raw.moveHand === 'left' ? 'left' : DEFAULT_POINTER_MODE.moveHand,
                scrollHand: raw.scrollHand === 'right' ? 'right' : DEFAULT_POINTER_MODE.scrollHand,
                tuning: normalizePointerTuning(raw.tuning),
            },
            profiles,
        };
    }

    const pointerMode: PointerModeConfig = {
        ...DEFAULT_POINTER_MODE,
        enabled: true,
        tuning: { ...DEFAULT_POINTER_TUNING },
    };
    for (const profile of inputProfiles) {
        for (const mapping of profile.mappings) {
            if (!mapping.enabled) continue;
            const side = sideOfMapping(mapping);
            if (!side) continue;
            if (mapping.action === 'mouse_move') pointerMode.moveHand = side;
            if (mapping.action === 'mouse_scroll') pointerMode.scrollHand = side;
        }
    }
    return { pointerMode, profiles };
}

/**
 * In Pointer Mode a fist on the movement hand is a clutch: it freezes the
 * cursor and resets the motion baseline so the hand can be repositioned
 * without moving the pointer. It has no effect outside Pointer Mode.
 */
export function isClutchActive(pointerMode: PointerModeConfig, gestureLeft: string, gestureRight: string): boolean {
    if (!pointerMode.enabled) return false;
    const movementGesture = pointerMode.moveHand === 'left' ? gestureLeft : gestureRight;
    return movementGesture === CLUTCH_GESTURE;
}

/**
 * Pointer actions follow the stabilized gesture, not the per-frame raw
 * classifier label. Pointing_Up must be the only pointing hand; both hands or
 * neither stay disarmed. Clutch always wins over movement and scrolling.
 */
export function getStablePointerAction(
    pointerMode: PointerModeConfig,
    gestureLeft: string,
    gestureRight: string,
): 'mouse_move' | 'mouse_scroll' | null {
    if (!pointerMode.enabled) return null;
    if (isClutchActive(pointerMode, gestureLeft, gestureRight)) return null;
    const leftPointing = gestureLeft === 'Pointing_Up';
    const rightPointing = gestureRight === 'Pointing_Up';
    if (leftPointing === rightPointing) return null;
    const pointingHand = rightPointing ? 'right' : 'left';
    if (pointingHand === pointerMode.moveHand) return 'mouse_move';
    if (pointingHand === pointerMode.scrollHand) return 'mouse_scroll';
    return null;
}

/**
 * Right-hand Victory is the right-click gesture only while Pointer Mode is
 * enabled. Outside Pointer Mode the gesture keeps its ordinary mapping role.
 */
export function isRightClickGesture(pointerMode: PointerModeConfig, gestureRight: string): boolean {
    return pointerMode.enabled && gestureRight === 'Victory';
}

/** Right-hand Thumb_Up is the press-and-move drag gesture in Pointer Mode. */
export function isDragGesture(pointerMode: PointerModeConfig, gestureRight: string): boolean {
    return pointerMode.enabled && gestureRight === 'Thumb_Up';
}

/** Right-hand Thumb_Down held is the pointer recenter gesture in Pointer Mode. */
export function isRecenterGesture(pointerMode: PointerModeConfig, gestureRight: string): boolean {
    return pointerMode.enabled && gestureRight === 'Thumb_Down';
}

/**
 * In Pointer Mode a stable right-hand Open_Palm is the single-hand wheel
 * gesture. Movement of the palm vertically then drives the existing scroll
 * pipeline; left-hand Pointing_Up scrolling remains available as a fallback.
 */
export function isRightPalmScrollGesture(pointerMode: PointerModeConfig, gestureRight: string): boolean {
    return pointerMode.enabled && gestureRight === 'Open_Palm';
}

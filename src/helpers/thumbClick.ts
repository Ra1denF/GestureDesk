export interface ClickPoint {
    x: number;
    y: number;
}

export interface ThumbClickMetrics {
    /** Distance(thumb tip 4, index MCP 5) divided by palm size. */
    thumbReach: number;
    /** Distance(wrist 0, index tip 8) divided by palm size. */
    indexReach: number;
    indexExtended: boolean;
}

// Normalized by wrist(0)-middle MCP(9) distance, so camera-distance changes
// scale both values down together. Tuned from typical pointing-hand geometry;
// the live reach values are logged in telemetry to refine them with real use.
export const THUMB_CLICK_LOW = 0.55;
export const THUMB_CLICK_HIGH = 0.68;
export const THUMB_CLICK_RELEASE = 0.45;
export const THUMB_CLICK_CONFIRM_FRAMES = 3;
export const INDEX_EXTENDED_MIN = 1.5;
/** After the high-threshold confirmation, holding this long means double-click. */
export const THUMB_DOUBLE_CLICK_HOLD_MS = 3000;

export function getThumbHoldProgress(elapsedMs: number): number {
    if (!Number.isFinite(elapsedMs) || elapsedMs <= 0) return 0;
    return Math.min(1, elapsedMs / THUMB_DOUBLE_CLICK_HOLD_MS);
}

export function isThumbDoubleClickHoldComplete(elapsedMs: number): boolean {
    return Number.isFinite(elapsedMs) && elapsedMs >= THUMB_DOUBLE_CLICK_HOLD_MS;
}

function distance(a: ClickPoint, b: ClickPoint): number {
    return Math.hypot(a.x - b.x, a.y - b.y);
}

export function measureThumbClick(landmarks: readonly ClickPoint[]): ThumbClickMetrics | null {
    if (landmarks.length < 21) return null;
    const palmSize = distance(landmarks[0], landmarks[9]);
    if (!Number.isFinite(palmSize) || palmSize < 1e-4) return null;

    const thumbReach = distance(landmarks[4], landmarks[5]) / palmSize;
    const indexReach = distance(landmarks[0], landmarks[8]) / palmSize;
    if (!Number.isFinite(thumbReach) || !Number.isFinite(indexReach)) return null;
    return {
        thumbReach,
        indexReach,
        indexExtended: indexReach >= INDEX_EXTENDED_MIN,
    };
}

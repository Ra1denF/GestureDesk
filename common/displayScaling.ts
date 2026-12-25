/**
 * Pointer sensitivity is expressed in physical pixels on the measured test
 * display (2560×1600). Scale each axis to the physical display under the
 * virtual cursor so the same palm travel covers a similar fraction of it.
 * Electron screen.bounds are DIP and must not be used directly here.
 */
export const POINTER_REFERENCE_WIDTH = 2560;
export const POINTER_REFERENCE_HEIGHT = 1600;

export interface AxisScale {
    x: number;
    y: number;
}

export function computeDisplayScale(width: number, height: number): AxisScale {
    if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
        return { x: 1, y: 1 };
    }
    return {
        x: width / POINTER_REFERENCE_WIDTH,
        y: height / POINTER_REFERENCE_HEIGHT,
    };
}

export interface DisplayGeometry {
    id: number;
    bounds: { x: number; y: number; width: number; height: number };
    scaleFactor: number;
}

export interface PhysicalDisplay {
    id: number;
    x: number;
    y: number;
    width: number;
    height: number;
}

/**
 * Electron's display.bounds are DIP while robotjs/SendInput use physical
 * pixels. Robot's primary screen size is authoritative and corrects the
 * half-pixel rounding loss from DIP→physical conversion (1707×1.5=2560.5).
 */
export function toPhysicalDisplay(
    display: DisplayGeometry,
    primaryDisplayId: number,
    primaryPhysicalSize: { width: number; height: number } | null,
): PhysicalDisplay {
    const scale = Number.isFinite(display.scaleFactor) && display.scaleFactor > 0 ? display.scaleFactor : 1;
    const x = Math.round(display.bounds.x * scale);
    const y = Math.round(display.bounds.y * scale);
    if (display.id === primaryDisplayId
        && primaryPhysicalSize
        && Number.isFinite(primaryPhysicalSize.width) && primaryPhysicalSize.width > 0
        && Number.isFinite(primaryPhysicalSize.height) && primaryPhysicalSize.height > 0) {
        return { id: display.id, x, y, width: primaryPhysicalSize.width, height: primaryPhysicalSize.height };
    }
    return {
        id: display.id,
        x,
        y,
        width: Math.max(1, Math.round(display.bounds.width * scale)),
        height: Math.max(1, Math.round(display.bounds.height * scale)),
    };
}

export function findPhysicalDisplayAt(displays: readonly PhysicalDisplay[], x: number, y: number): PhysicalDisplay | null {
    if (displays.length === 0 || !Number.isFinite(x) || !Number.isFinite(y)) return null;
    const containing = displays.find(display =>
        x >= display.x && x < display.x + display.width
        && y >= display.y && y < display.y + display.height,
    );
    if (containing) return containing;
    let nearest = displays[0];
    let best = Number.POSITIVE_INFINITY;
    for (const display of displays) {
        const cx = display.x + display.width / 2;
        const cy = display.y + display.height / 2;
        const distance = (x - cx) ** 2 + (y - cy) ** 2;
        if (distance < best) {
            best = distance;
            nearest = display;
        }
    }
    return nearest;
}

/**
 * Landmark coordinates are normalized [0,1]. One image pixel is 1/width
 * horizontally or 1/height vertically. A deadzone below 0.4 pixel lets
 * quantization noise move the cursor at low camera resolution; higher camera
 * resolution naturally permits a smaller floor.
 */
export const CAMERA_PIXEL_DEADZONE_FLOOR = 0.4;

export function minimumCameraDeadzone(dimensionPx: number): number {
    if (!Number.isFinite(dimensionPx) || dimensionPx <= 0) return 0;
    return CAMERA_PIXEL_DEADZONE_FLOOR / dimensionPx;
}

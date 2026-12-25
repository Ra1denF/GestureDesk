/**
 * One Euro Filter for pointer coordinates plus the palm-center extractor used
 * as the stable control point. Coordinates are camera-normalized [0, 1].
 */

const TWO_PI = Math.PI * 2;

export interface Point2D {
    x: number;
    y: number;
}

export interface OneEuroOptions {
    minCutoff?: number;
    beta?: number;
    dCutoff?: number;
}

class LowPassFilter {
    private value: number | null = null;

    reset() {
        this.value = null;
    }

    filter(sample: number, alpha: number): number {
        if (this.value === null) {
            this.value = sample;
        } else {
            this.value = alpha * sample + (1 - alpha) * this.value;
        }
        return this.value;
    }
}

/**
 * Adaptive low-pass filter: slow/stationary hands get heavy smoothing, fast
 * hands get a higher cut-off so the pointer stays responsive.
 * Defaults are tuned for normalized camera coordinates (not pixels).
 */
export class OneEuroFilter {
    private readonly minCutoff: number;
    private readonly beta: number;
    private readonly dCutoff: number;
    private xPrev: number | null = null;
    private timestampPrevMs: number | null = null;
    private readonly xFilter = new LowPassFilter();
    private readonly dxFilter = new LowPassFilter();
    private lastOutput: number | null = null;

    constructor(options: OneEuroOptions = {}) {
        this.minCutoff = options.minCutoff ?? 1.2;
        this.beta = options.beta ?? 5.0;
        this.dCutoff = options.dCutoff ?? 1.0;
    }

    reset() {
        this.xPrev = null;
        this.timestampPrevMs = null;
        this.xFilter.reset();
        this.dxFilter.reset();
        this.lastOutput = null;
    }

    private alpha(cutoff: number, dt: number): number {
        const tau = 1 / (TWO_PI * cutoff);
        return 1 / (1 + tau / dt);
    }

    filter(x: number, timestampMs: number): number {
        if (!Number.isFinite(x) || !Number.isFinite(timestampMs)) {
            return this.lastOutput ?? x;
        }

        if (this.xPrev === null || this.timestampPrevMs === null) {
            this.xPrev = x;
            this.timestampPrevMs = timestampMs;
            const output = this.xFilter.filter(x, 1);
            this.lastOutput = output;
            return output;
        }

        const dt = (timestampMs - this.timestampPrevMs) / 1000;
        if (dt <= 0) return this.lastOutput ?? x;
        if (dt > 0.5) {
            // A long pause means the old motion is no longer relevant. Start a
            // fresh filter at the current position instead of lagging towards it.
            this.reset();
            return this.filter(x, timestampMs);
        }

        const dx = (x - this.xPrev) / dt;
        const filteredDx = this.dxFilter.filter(dx, this.alpha(this.dCutoff, dt));
        const cutoff = this.minCutoff + this.beta * Math.abs(filteredDx);
        const output = this.xFilter.filter(x, this.alpha(cutoff, dt));
        this.xPrev = x;
        this.timestampPrevMs = timestampMs;
        this.lastOutput = output;
        return output;
    }
}

export const PALM_CENTER_INDICES = [0, 5, 9, 13, 17] as const;

/** Average the wrist and the four finger-root landmarks for a stable palm point. */
export function computePalmCenter(landmarks: readonly Point2D[]): Point2D {
    let x = 0;
    let y = 0;
    for (const index of PALM_CENTER_INDICES) {
        const landmark = landmarks[index];
        if (!landmark) return { x: 0, y: 0 };
        x += landmark.x;
        y += landmark.y;
    }
    const count = PALM_CENTER_INDICES.length;
    return { x: x / count, y: y / count };
}

/**
 * Phone-style natural scrolling. Camera Y grows downward: moving the hand up
 * gives a negative deltaY and a negative wheel unit (wheel down / view lower
 * content), matching an upward touch swipe on a phone.
 */
export function scrollWheelUnitsFromPalmDelta(deltaY: number, gain: number): number {
    if (!Number.isFinite(deltaY) || !Number.isFinite(gain)) return 0;
    return deltaY * gain;
}

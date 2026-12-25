/**
 * Accumulate fractional wheel units between frames. robotjs' Windows
 * scrollMouse accepts integers only, so rounding each camera frame discarded
 * most slow scroll motion. This keeps the fractional remainder.
 */
export class WheelAccumulator {
    private remainder = 0;

    push(deltaUnits: number): number {
        if (!Number.isFinite(deltaUnits)) return 0;
        this.remainder += deltaUnits;
        const whole = Math.trunc(this.remainder);
        this.remainder -= whole;
        return whole === 0 ? 0 : whole;
    }

    reset() {
        this.remainder = 0;
    }
}

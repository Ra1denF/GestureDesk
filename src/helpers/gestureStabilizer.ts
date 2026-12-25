/**
 * Per-hand confidence gate and temporal stabilizer for gesture control.
 *
 * The goal is precision rather than fast recognition:
 * - only confident, clearly separated gesture candidates enter the window;
 * - a gesture needs several recent, consecutive frames before it becomes stable;
 * - hysteresis keeps an already-confirmed gesture through short unstable spells;
 * - a stable gesture is released after enough invalid frames, without waiting
 *   for a long timeout.
 *
 * This module contains no DOM/MediaPipe code so it can be unit-tested with
 * synthetic observation sequences.
 */

export type HandSide = 'left' | 'right';

export interface GestureObservation {
    label: string;
    score: number;
    /** score(top-1) - score(top-2); should be non-negative */
    margin: number;
}

export interface HandStabilizerConfig {
    windowSize?: number;
    confirmVotes?: number;
    exitVotes?: number;
    consecutiveFrames?: number;
    enterScore?: number;
    enterMargin?: number;
    exitScore?: number;
    exitMargin?: number;
}

export interface HandStabilizerSnapshot {
    rawLabel: string;
    rawScore: number;
    rawMargin: number;
    accepted: boolean;
    stableLabel: string;
    stableVotes: number;
    rawVotes: number;
    windowSize: number;
}

export interface StabilizerUpdate {
    changed: boolean;
    snapshot: HandStabilizerSnapshot;
}

export const DEFAULT_STABILIZER_CONFIG: Required<HandStabilizerConfig> = {
    windowSize: 7,
    confirmVotes: 4,
    exitVotes: 3,
    consecutiveFrames: 4,
    // Tuned from this camera/model: Open_Palm and Thumb_Up often sit around
    // 0.62-0.66 even while held steadily. 0.75 rejected both; four consecutive
    // frames above 0.60 still rejects the short 0.52-0.55 transition frames.
    enterScore: 0.60,
    enterMargin: 0.10,
    exitScore: 0.50,
    exitMargin: 0.05,
};

function isRealGesture(label: string | null | undefined): label is string {
    return Boolean(label) && label !== 'None' && label !== 'Unknown';
}

function trailingCount(window: (string | null)[], label: string): number {
    let count = 0;
    for (let index = window.length - 1; index >= 0; index -= 1) {
        if (window[index] !== label) break;
        count += 1;
    }
    return count;
}

export class HandGestureStabilizer {
    private readonly config: Required<HandStabilizerConfig>;
    private window: (string | null)[] = [];
    private stable: string | null = null;

    constructor(config: HandStabilizerConfig = {}) {
        this.config = { ...DEFAULT_STABILIZER_CONFIG, ...config };
        if (this.config.exitVotes > this.config.confirmVotes) {
            throw new Error('exitVotes must not be greater than confirmVotes');
        }
        if (this.config.consecutiveFrames > this.config.confirmVotes) {
            throw new Error('consecutiveFrames must not be greater than confirmVotes');
        }
    }

    reset(): void {
        this.window = [];
        this.stable = null;
    }

    update(observation: GestureObservation | null): StabilizerUpdate {
        const rawLabel = isRealGesture(observation?.label) ? observation.label : '';
        // A label such as "None" can still carry a high classifier score. For
        // diagnostics it is cleaner to show no candidate rather than "无 95%".
        const rawScore = rawLabel ? observation?.score ?? 0 : 0;
        const rawMargin = rawLabel ? observation?.margin ?? 0 : 0;

        // While a gesture is already stable, lower exit thresholds prevent
        // borderline frames from dropping it. A different gesture must still
        // clear the stricter entry thresholds.
        const isCurrent = rawLabel !== '' && rawLabel === this.stable;
        const scoreThreshold = isCurrent ? this.config.exitScore : this.config.enterScore;
        const marginThreshold = isCurrent ? this.config.exitMargin : this.config.enterMargin;
        const acceptedLabel = rawLabel !== ''
            && rawScore >= scoreThreshold
            && rawMargin >= marginThreshold
            ? rawLabel
            : null;

        this.window.push(acceptedLabel);
        if (this.window.length > this.config.windowSize) {
            this.window.shift();
        }

        const counts = new Map<string, number>();
        for (const item of this.window) {
            if (item !== null) counts.set(item, (counts.get(item) ?? 0) + 1);
        }

        // Prefer a challenger that passes the entry requirements. The vote
        // count breaks ties between two simultaneously valid candidates.
        const eligible = Array.from(counts.entries())
            .filter(([label, votes]) => votes >= this.config.confirmVotes
                && trailingCount(this.window, label) >= this.config.consecutiveFrames)
            .sort((a, b) => b[1] - a[1])[0];

        const previous = this.stable;
        if (eligible) {
            this.stable = eligible[0];
        } else if (this.stable && (counts.get(this.stable) ?? 0) < this.config.exitVotes) {
            this.stable = null;
        }

        const stableLabel = this.stable ?? '';
        return {
            changed: this.stable !== previous,
            snapshot: {
                rawLabel,
                rawScore,
                rawMargin,
                accepted: acceptedLabel !== null,
                stableLabel,
                stableVotes: stableLabel ? counts.get(stableLabel) ?? 0 : 0,
                rawVotes: rawLabel ? counts.get(rawLabel) ?? 0 : 0,
                windowSize: this.window.length,
            },
        };
    }
}

export function createHandStabilizers(): Record<HandSide, HandGestureStabilizer> {
    return {
        left: new HandGestureStabilizer(),
        right: new HandGestureStabilizer(),
    };
}

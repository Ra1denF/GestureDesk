import assert from 'node:assert/strict';
import test from 'node:test';

import {
    INDEX_EXTENDED_MIN,
    THUMB_CLICK_HIGH,
    THUMB_CLICK_LOW,
    THUMB_CLICK_RELEASE,
    THUMB_DOUBLE_CLICK_HOLD_MS,
    getThumbHoldProgress,
    isThumbDoubleClickHoldComplete,
    measureThumbClick,
    type ClickPoint,
} from '../src/helpers/thumbClick.ts';

function landmarks(thumbTip: ClickPoint, indexTip: ClickPoint = { x: 0.47, y: 0.15 }): ClickPoint[] {
    const points: ClickPoint[] = Array.from({ length: 21 }, () => ({ x: 0.5, y: 0.6 }));
    points[0] = { x: 0.5, y: 0.8 }; // wrist
    points[5] = { x: 0.45, y: 0.55 }; // index MCP
    points[8] = indexTip; // index tip
    points[9] = { x: 0.5, y: 0.55 }; // middle MCP, palm size 0.25
    points[4] = thumbTip; // thumb tip
    return points;
}

test('extended index with a folded thumb stays below click thresholds', () => {
    const metrics = measureThumbClick(landmarks({ x: 0.40, y: 0.58 }));
    assert.ok(metrics);
    assert.equal(metrics.indexExtended, true);
    assert.ok(metrics.thumbReach < THUMB_CLICK_RELEASE);
    assert.ok(metrics.thumbReach < THUMB_CLICK_LOW);
});

test('an abducted thumb rises from low to high while the index remains extended', () => {
    const folded = measureThumbClick(landmarks({ x: 0.40, y: 0.58 }));
    const moving = measureThumbClick(landmarks({ x: 0.32, y: 0.47 }));
    const out = measureThumbClick(landmarks({ x: 0.30, y: 0.40 }));
    assert.ok(folded && moving && out);
    assert.ok(folded.thumbReach < THUMB_CLICK_LOW);
    assert.ok(moving.thumbReach >= THUMB_CLICK_LOW && moving.thumbReach < THUMB_CLICK_HIGH);
    assert.ok(out.thumbReach >= THUMB_CLICK_HIGH);
    assert.equal(out.indexExtended, true);
});

test('a curled index is not an extended pointing index', () => {
    const metrics = measureThumbClick(landmarks({ x: 0.30, y: 0.40 }, { x: 0.48, y: 0.58 }));
    assert.ok(metrics);
    assert.equal(metrics.indexExtended, false);
    assert.ok(metrics.indexReach < INDEX_EXTENDED_MIN);
});

test('missing points or a zero palm size produce no metrics', () => {
    assert.equal(measureThumbClick(landmarks({ x: 0.4, y: 0.58 }).slice(0, 10)), null);
    const collapsed = landmarks({ x: 0.4, y: 0.58 });
    collapsed[9] = { ...collapsed[0] };
    assert.equal(measureThumbClick(collapsed), null);
});

test('thumb hold triggers a double click only after three seconds', () => {
    assert.equal(THUMB_DOUBLE_CLICK_HOLD_MS, 3000);
    assert.equal(isThumbDoubleClickHoldComplete(2999), false);
    assert.equal(isThumbDoubleClickHoldComplete(3000), true);
    assert.equal(getThumbHoldProgress(1500), 0.5);
    assert.equal(getThumbHoldProgress(4000), 1);
    assert.equal(getThumbHoldProgress(Number.NaN), 0);
});

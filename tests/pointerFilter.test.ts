import assert from 'node:assert/strict';
import test from 'node:test';

import {
    computePalmCenter,
    OneEuroFilter,
    scrollWheelUnitsFromPalmDelta,
} from '../src/helpers/pointerFilter.ts';

test('palm center is the average of wrist and four finger roots', () => {
    const landmarks = Array.from({ length: 21 }, (_, index) => ({ x: index, y: index * 2 }));
    const center = computePalmCenter(landmarks);
    assert.equal(center.x, (0 + 5 + 9 + 13 + 17) / 5);
    assert.equal(center.y, (0 + 5 + 9 + 13 + 17) * 2 / 5);
});

test('palm center safely handles incomplete landmarks', () => {
    assert.deepEqual(computePalmCenter([{ x: 1, y: 1 }]), { x: 0, y: 0 });
});

test('first sample is returned unchanged and a zero-velocity signal stays constant', () => {
    const filter = new OneEuroFilter();
    assert.equal(filter.filter(0.5, 0), 0.5);
    assert.equal(filter.filter(0.5, 33), 0.5);
    assert.equal(filter.filter(0.5, 66), 0.5);
});

test('small movement is smoothed while a fast movement follows more quickly', () => {
    const slow = new OneEuroFilter();
    slow.filter(0.5, 0);
    const slowOutput = slow.filter(0.5003, 33);

    const fast = new OneEuroFilter();
    fast.filter(0.5, 0);
    const fastOutput = fast.filter(0.53, 33);

    assert.ok(slowOutput > 0.5 && slowOutput < 0.5003);
    assert.ok(fastOutput > 0.5 && fastOutput < 0.53);
    // The fast step should cover a much larger fraction of its input change.
    assert.ok((fastOutput - 0.5) / 0.03 > (slowOutput - 0.5) / 0.0003 * 2);
});

test('jitter around a fixed point is attenuated', () => {
    const filter = new OneEuroFilter();
    const input = [0.5, 0.503, 0.497, 0.502, 0.498, 0.501, 0.499, 0.502];
    const output = input.map((value, index) => filter.filter(value, index * 33));
    const inputRange = Math.max(...input) - Math.min(...input);
    const outputRange = Math.max(...output) - Math.min(...output);
    assert.ok(outputRange < inputRange * 0.65, `expected ${outputRange} < ${inputRange * 0.65}`);
});

test('reset makes the next sample start a fresh filter', () => {
    const filter = new OneEuroFilter();
    filter.filter(0.2, 0);
    filter.filter(0.8, 33);
    filter.reset();
    assert.equal(filter.filter(0.3, 1000), 0.3);
});

test('long pauses do not cause lagging towards an old position', () => {
    const filter = new OneEuroFilter();
    filter.filter(0.2, 0);
    assert.equal(filter.filter(0.8, 1000), 0.8);
});

test('non-finite or duplicate-timestamp samples are harmless', () => {
    const filter = new OneEuroFilter();
    assert.equal(filter.filter(0.5, 0), 0.5);
    assert.equal(filter.filter(0.6, 0), 0.5);
    assert.equal(filter.filter(Number.NaN, 33), 0.5);
});

test('scroll direction follows phone-style natural scrolling', () => {
    // Camera y increases downward. Hand moving up (negative dy) now sends a
    // negative wheel unit (wheel down) to reveal lower content.
    assert.ok(scrollWheelUnitsFromPalmDelta(-0.01, 4000) < 0);
    assert.ok(scrollWheelUnitsFromPalmDelta(0.01, 4000) > 0);
    assert.equal(scrollWheelUnitsFromPalmDelta(0, 4000), 0);
    assert.equal(scrollWheelUnitsFromPalmDelta(Number.NaN, 4000), 0);
});

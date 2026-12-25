import assert from 'node:assert/strict';
import test from 'node:test';

import { WheelAccumulator } from '../common/wheelAccumulator.ts';

test('small fractional wheel deltas accumulate instead of vanishing', () => {
    const accumulator = new WheelAccumulator();
    assert.equal(accumulator.push(0.4), 0);
    assert.equal(accumulator.push(0.4), 0);
    assert.equal(accumulator.push(0.4), 1);
    assert.equal(accumulator.push(0.4), 0);
});

test('positive and negative wheel directions accumulate independently', () => {
    const accumulator = new WheelAccumulator();
    assert.equal(accumulator.push(-0.4), 0);
    assert.equal(accumulator.push(-0.4), 0);
    assert.equal(accumulator.push(-0.4), -1);
    assert.equal(accumulator.push(0.4), 0);
    assert.equal(accumulator.push(0.5), 0);
    assert.equal(accumulator.push(0.5), 1);
});

test('reset clears the fractional remainder and invalid input is ignored', () => {
    const accumulator = new WheelAccumulator();
    assert.equal(accumulator.push(0.9), 0);
    accumulator.reset();
    assert.equal(accumulator.push(0.2), 0);
    assert.equal(accumulator.push(Number.NaN), 0);
    assert.equal(accumulator.push(Number.POSITIVE_INFINITY), 0);
});

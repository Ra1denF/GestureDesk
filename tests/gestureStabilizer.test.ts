import assert from 'node:assert/strict';
import test from 'node:test';

import { HandGestureStabilizer, type GestureObservation } from '../src/helpers/gestureStabilizer.ts';

const A: GestureObservation = { label: 'Open_Palm', score: 0.96, margin: 0.8 };
const B: GestureObservation = { label: 'Closed_Fist', score: 0.95, margin: 0.8 };

function feed(stabilizer: HandGestureStabilizer, observation: GestureObservation | null, count: number) {
    let last = stabilizer.update(observation);
    for (let index = 1; index < count; index += 1) {
        last = stabilizer.update(observation);
    }
    return last;
}

test('requires four consecutive confident frames before entering a gesture', () => {
    const stabilizer = new HandGestureStabilizer();
    assert.equal(stabilizer.update(A).snapshot.stableLabel, '');
    assert.equal(stabilizer.update(A).snapshot.stableLabel, '');
    assert.equal(stabilizer.update(A).snapshot.stableLabel, '');
    const fourth = stabilizer.update(A);
    assert.equal(fourth.changed, true);
    assert.equal(fourth.snapshot.stableLabel, 'Open_Palm');
    assert.equal(fourth.snapshot.stableVotes, 4);
});

test('rejects low scores and ambiguous candidates', () => {
    const lowScore = new HandGestureStabilizer();
    assert.equal(feed(lowScore, { ...A, score: 0.59 }, 10).snapshot.stableLabel, '');

    const lowMargin = new HandGestureStabilizer();
    assert.equal(feed(lowMargin, { ...A, margin: 0.09 }, 10).snapshot.stableLabel, '');
    assert.equal(lowMargin.update(A).snapshot.accepted, true);
});

test('two-frame wrong-label flicker does not replace a stable gesture', () => {
    const stabilizer = new HandGestureStabilizer();
    feed(stabilizer, A, 5);
    assert.equal(feed(stabilizer, B, 2).snapshot.stableLabel, 'Open_Palm');
    const restored = stabilizer.update(A);
    assert.equal(restored.snapshot.stableLabel, 'Open_Palm');
});

test('a sustained different gesture is adopted after its own confirmation window', () => {
    const stabilizer = new HandGestureStabilizer();
    feed(stabilizer, A, 5);
    let last = stabilizer.update(B);
    assert.notEqual(last.snapshot.stableLabel, 'Closed_Fist');
    last = feed(stabilizer, B, 3);
    assert.equal(last.snapshot.stableLabel, 'Closed_Fist');
});

test('stable gesture survives borderline frames using exit hysteresis', () => {
    const stabilizer = new HandGestureStabilizer();
    feed(stabilizer, A, 5);
    const borderline = { ...A, score: 0.52, margin: 0.08 };
    assert.equal(feed(stabilizer, borderline, 3).snapshot.stableLabel, 'Open_Palm');
});

test('low-confidence frames clear the stable gesture after the exit window', () => {
    const stabilizer = new HandGestureStabilizer();
    feed(stabilizer, A, 5);
    assert.equal(feed(stabilizer, null, 4).snapshot.stableLabel, 'Open_Palm');
    const fifth = stabilizer.update(null);
    assert.equal(fifth.changed, true);
    assert.equal(fifth.snapshot.stableLabel, '');
});

test('explicit None output is treated as no gesture', () => {
    const stabilizer = new HandGestureStabilizer();
    const none = feed(stabilizer, { label: 'None', score: 0.99, margin: 0.99 }, 8);
    assert.equal(none.snapshot.rawLabel, '');
    assert.equal(none.snapshot.rawScore, 0);
    assert.equal(none.snapshot.rawMargin, 0);
    assert.equal(none.snapshot.accepted, false);
    assert.equal(none.snapshot.stableLabel, '');
});

test('reset clears all temporal state immediately', () => {
    const stabilizer = new HandGestureStabilizer();
    feed(stabilizer, A, 6);
    stabilizer.reset();
    const afterReset = stabilizer.update(null);
    assert.equal(afterReset.snapshot.stableLabel, '');
    assert.equal(afterReset.snapshot.windowSize, 1);
    assert.equal(feed(stabilizer, A, 3).snapshot.stableLabel, '');
    assert.equal(stabilizer.update(A).snapshot.stableLabel, 'Open_Palm');
});

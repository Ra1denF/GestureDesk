import assert from 'node:assert/strict';
import test from 'node:test';

import {
    CAMERA_PIXEL_DEADZONE_FLOOR,
    computeDisplayScale,
    findPhysicalDisplayAt,
    minimumCameraDeadzone,
    POINTER_REFERENCE_HEIGHT,
    POINTER_REFERENCE_WIDTH,
    toPhysicalDisplay,
} from '../common/displayScaling.ts';

test('screen scale is one on the reference desktop and follows both axes', () => {
    assert.deepEqual(computeDisplayScale(POINTER_REFERENCE_WIDTH, POINTER_REFERENCE_HEIGHT), { x: 1, y: 1 });
    const double = computeDisplayScale(POINTER_REFERENCE_WIDTH * 2, POINTER_REFERENCE_HEIGHT * 2);
    assert.equal(double.x, 2);
    assert.equal(double.y, 2);
    const laptop = computeDisplayScale(1366, 768);
    assert.ok(laptop.x < 1 && laptop.y < 1);
});

test('screen scale falls back to one for invalid display dimensions', () => {
    assert.deepEqual(computeDisplayScale(0, 1080), { x: 1, y: 1 });
    assert.deepEqual(computeDisplayScale(1920, Number.NaN), { x: 1, y: 1 });
});

test('camera-resolution deadzone floor is 0.4 pixel per axis', () => {
    assert.equal(CAMERA_PIXEL_DEADZONE_FLOOR, 0.4);
    assert.equal(minimumCameraDeadzone(640), 0.4 / 640);
    assert.equal(minimumCameraDeadzone(1280), 0.4 / 1280);
    assert.ok(minimumCameraDeadzone(1280) < minimumCameraDeadzone(640));
    assert.equal(minimumCameraDeadzone(0), 0);
    assert.equal(minimumCameraDeadzone(Number.NaN), 0);
});

test('DIP display bounds become physical pixels with the primary screen corrected', () => {
    const primary = toPhysicalDisplay({
        id: 1,
        bounds: { x: 0, y: 0, width: 1707, height: 1067 },
        scaleFactor: 1.5,
    }, 1, { width: 2560, height: 1600 });
    assert.deepEqual(primary, { id: 1, x: 0, y: 0, width: 2560, height: 1600 });
    const secondary = toPhysicalDisplay({
        id: 2,
        bounds: { x: -1280, y: 0, width: 1280, height: 720 },
        scaleFactor: 1,
    }, 1, { width: 2560, height: 1600 });
    assert.deepEqual(secondary, { id: 2, x: -1280, y: 0, width: 1280, height: 720 });
});

test('physical display selection finds the full primary rectangle and nearest fallback', () => {
    const displays = [
        { id: 1, x: 0, y: 0, width: 2560, height: 1600 },
        { id: 2, x: 2560, y: 0, width: 1280, height: 720 },
    ];
    assert.equal(findPhysicalDisplayAt(displays, 2559, 1599)?.id, 1);
    assert.equal(findPhysicalDisplayAt(displays, 2560, 0)?.id, 2);
    assert.equal(findPhysicalDisplayAt(displays, -100, 900)?.id, 1);
    assert.equal(findPhysicalDisplayAt([], 10, 10), null);
    assert.equal(findPhysicalDisplayAt(displays, Number.NaN, 10), null);
});

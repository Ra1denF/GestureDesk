import assert from 'node:assert/strict';
import test from 'node:test';

import {
    createDefaultConfig,
    DEFAULT_POINTER_TUNING,
    POINTER_TUNING_LIMITS,
} from '../common/defaults.ts';
import {
    getStablePointerAction,
    isClutchActive,
    isRightClickGesture,
    isDragGesture,
    isRecenterGesture,
    isRightPalmScrollGesture,
    normalizePointerMode,
    normalizePointerTuning,
} from '../common/pointerMode.ts';

test('new default config has independent pointer mode and no pointer mappings', () => {
    const config = createDefaultConfig();
    assert.equal(config.pointerMode.enabled, true);
    assert.equal(config.pointerMode.moveHand, 'right');
    assert.equal(config.pointerMode.scrollHand, 'left');
    const actions = config.profiles[0].mappings.map(mapping => mapping.action);
    assert.deepEqual(actions, ['audio_play_pause', 'audio_volume_down', 'audio_volume_up']);
});

test('legacy default pointer mappings migrate into pointer mode and leave normal mappings', () => {
    const legacy = createDefaultConfig();
    legacy.profiles[0].mappings.push(
        { id: 'old-move', gestureLeft: '', gestureRight: 'Pointing_Up', action: 'mouse_move', shortcut: '', enabled: true },
        { id: 'old-scroll', gestureLeft: 'Pointing_Up', gestureRight: '', action: 'mouse_scroll', shortcut: '', enabled: true },
    );
    delete (legacy as Partial<typeof legacy>).pointerMode;

    const migrated = normalizePointerMode(undefined, legacy.profiles);
    assert.equal(migrated.pointerMode.enabled, true);
    assert.equal(migrated.pointerMode.moveHand, 'right');
    assert.equal(migrated.pointerMode.scrollHand, 'left');
    const actions = migrated.profiles[0].mappings.map(mapping => mapping.action);
    assert.ok(!actions.includes('mouse_move'));
    assert.ok(!actions.includes('mouse_scroll'));
    assert.equal(actions.length, 3);
});

test('legacy custom hand selection is carried into pointer mode', () => {
    const config = createDefaultConfig();
    config.profiles[0].mappings.push(
        { id: 'old-move', gestureLeft: 'Pointing_Up', gestureRight: '', action: 'mouse_move', shortcut: '', enabled: true },
        { id: 'old-scroll', gestureLeft: '', gestureRight: 'Pointing_Up', action: 'mouse_scroll', shortcut: '', enabled: true },
    );
    const migrated = normalizePointerMode(undefined, config.profiles);
    assert.equal(migrated.pointerMode.moveHand, 'left');
    assert.equal(migrated.pointerMode.scrollHand, 'right');
});

test('saved pointer mode is preserved and invalid values fall back safely', () => {
    const config = createDefaultConfig();
    assert.deepEqual(normalizePointerMode(config.pointerMode, config.profiles).pointerMode, config.pointerMode);
    assert.deepEqual(normalizePointerMode({ enabled: false, moveHand: 'bad', scrollHand: 'bad' }, config.profiles).pointerMode, {
        enabled: false,
        moveHand: 'right',
        scrollHand: 'left',
        tuning: DEFAULT_POINTER_TUNING,
    });
});

test('pointer tuning defaults are copied and saved values are clamped', () => {
    const config = createDefaultConfig();
    assert.deepEqual(config.pointerMode.tuning, DEFAULT_POINTER_TUNING);
    assert.notEqual(config.pointerMode.tuning, DEFAULT_POINTER_TUNING);
    const normalized = normalizePointerTuning({
        pointerGain: 99999,
        pointerDeadzone: -1,
        scrollGain: 6500,
        scrollDeadzone: 0.0015,
        minCutoff: 2.4,
        beta: 'bad',
        dCutoff: Number.NaN,
    });
    assert.equal(normalized.pointerGain, POINTER_TUNING_LIMITS.pointerGain.max);
    assert.equal(normalized.pointerDeadzone, 0);
    assert.equal(normalized.scrollGain, 6500);
    assert.equal(normalized.scrollDeadzone, 0.0015);
    assert.equal(normalized.minCutoff, 2.4);
    assert.equal(normalized.beta, DEFAULT_POINTER_TUNING.beta);
    assert.equal(normalized.dCutoff, DEFAULT_POINTER_TUNING.dCutoff);
});

test('clutch is a Closed_Fist on the movement hand while pointer mode is enabled', () => {
    const config = createDefaultConfig();
    assert.equal(isClutchActive(config.pointerMode, '', 'Closed_Fist'), true);
    assert.equal(isClutchActive(config.pointerMode, 'Closed_Fist', ''), false);
    assert.equal(isClutchActive(config.pointerMode, '', 'Pointing_Up'), false);
    assert.equal(isClutchActive({ ...config.pointerMode, enabled: false }, '', 'Closed_Fist'), false);
    assert.equal(isClutchActive({ ...config.pointerMode, moveHand: 'left' }, 'Closed_Fist', ''), true);
});

test('stable pointer actions ignore raw labels and disarm on both hands, none, or clutch', () => {
    const mode = createDefaultConfig().pointerMode;
    assert.equal(getStablePointerAction(mode, '', 'Pointing_Up'), 'mouse_move');
    assert.equal(getStablePointerAction(mode, 'Pointing_Up', ''), 'mouse_scroll');
    assert.equal(getStablePointerAction(mode, 'Pointing_Up', 'Pointing_Up'), null);
    assert.equal(getStablePointerAction(mode, '', ''), null);
    assert.equal(getStablePointerAction(mode, '', 'Closed_Fist'), null);
    assert.equal(getStablePointerAction(mode, '', 'Open_Palm'), null);
    assert.equal(getStablePointerAction({ ...mode, enabled: false }, '', 'Pointing_Up'), null);
    assert.equal(getStablePointerAction({ ...mode, moveHand: 'left', scrollHand: 'right' }, '', 'Pointing_Up'), 'mouse_scroll');
});

test('Victory is reserved for right click only in pointer mode', () => {
    const mode = createDefaultConfig().pointerMode;
    assert.equal(isRightClickGesture(mode, 'Victory'), true);
    assert.equal(isRightClickGesture(mode, 'Pointing_Up'), false);
    assert.equal(isRightClickGesture(mode, 'Open_Palm'), false);
    assert.equal(isRightClickGesture({ ...mode, enabled: false }, 'Victory'), false);
});

test('Thumb_Up is reserved for drag only in pointer mode', () => {
    const mode = createDefaultConfig().pointerMode;
    assert.equal(isDragGesture(mode, 'Thumb_Up'), true);
    assert.equal(isDragGesture(mode, 'Victory'), false);
    assert.equal(isDragGesture(mode, 'Pointing_Up'), false);
    assert.equal(isDragGesture({ ...mode, enabled: false }, 'Thumb_Up'), false);
});

test('Thumb_Down is reserved for recenter only in pointer mode', () => {
    const mode = createDefaultConfig().pointerMode;
    assert.equal(isRecenterGesture(mode, 'Thumb_Down'), true);
    assert.equal(isRecenterGesture(mode, 'Thumb_Up'), false);
    assert.equal(isRecenterGesture({ ...mode, enabled: false }, 'Thumb_Down'), false);
});

test('right-hand Open_Palm is the single-hand scroll gesture in pointer mode', () => {
    const mode = createDefaultConfig().pointerMode;
    assert.equal(isRightPalmScrollGesture(mode, 'Open_Palm'), true);
    assert.equal(isRightPalmScrollGesture(mode, 'Pointing_Up'), false);
    assert.equal(isRightPalmScrollGesture({ ...mode, enabled: false }, 'Open_Palm'), false);
});

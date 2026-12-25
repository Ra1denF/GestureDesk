import { useState, type FormEvent, type KeyboardEvent } from 'react';

import {
    MAPPING_ACTION_TYPES,
    GESTURE_NAMES,
    type ActionType,
    type GestureMapping,
    type GestureName,
    type SoftwareProfile,
} from '../../common/types';
import { ACTION_LABEL_KEYS, GESTURE_EMOJI, type Translator } from '../i18n';
import { isPointerAction as isPointerActionHelper } from '../../common/types';
import { isValidShortcut, shortcutFromKeyboardEvent } from '../helpers/keyboard';
import Modal from './Modal';

interface MappingModalProps {
    t: Translator;
    profile: SoftwareProfile;
    onClose: () => void;
    onSubmit: (mapping: GestureMapping) => void;
}

function createId(): string {
    return `mapping-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export default function MappingModal({ t, profile, onClose, onSubmit }: MappingModalProps) {
    const [left, setLeft] = useState<GestureName | ''>('');
    const [right, setRight] = useState<GestureName | ''>('');
    const [action, setAction] = useState<ActionType>('shortcut');
    const [shortcut, setShortcut] = useState('');
    const [error, setError] = useState('');

    const pointerAction = isPointerActionHelper(action);

    function handleActionChange(next: ActionType) {
        setAction(next);
        setError('');
        if (next === 'mouse_move') {
            setLeft('');
            setRight('Pointing_Up');
        } else if (next === 'mouse_scroll') {
            setLeft('Pointing_Up');
            setRight('');
        }
    }

    function handleShortcutKeyDown(event: KeyboardEvent<HTMLInputElement>) {
        if (event.key === 'Tab') return;
        event.preventDefault();
        if (event.key === 'Backspace' || event.key === 'Delete') {
            setShortcut('');
            setError('');
            return;
        }
        const captured = shortcutFromKeyboardEvent(event.nativeEvent);
        setShortcut(captured ?? '');
        setError('');
    }

    function submit(event: FormEvent) {
        event.preventDefault();
        if (!left && !right) {
            setError(t('bothHandsRequired'));
            return;
        }
        if (action === 'shortcut' && !isValidShortcut(shortcut)) {
            setError(t('shortcutRequired'));
            return;
        }
        const duplicate = profile.mappings.some(mapping =>
            mapping.gestureLeft === left && mapping.gestureRight === right,
        );
        if (duplicate) {
            setError(t('duplicateMapping'));
            return;
        }
        onSubmit({
            id: createId(),
            gestureLeft: left,
            gestureRight: right,
            action,
            shortcut: action === 'shortcut' ? shortcut : '',
            enabled: true,
        });
    }

    function gestureSelect(side: 'left' | 'right', value: GestureName | '', setValue: (value: GestureName | '') => void) {
        return (
            <label className="field">
                <span>{side === 'left' ? t('leftHand') : t('rightHand')}</span>
                <select
                    className="select-input"
                    value={value}
                    disabled={pointerAction}
                    onChange={event => {
                        setValue(event.target.value as GestureName | '');
                        setError('');
                    }}
                >
                    <option value="">{t('none')}</option>
                    {GESTURE_NAMES.map(name => (
                        <option key={name} value={name}>{GESTURE_EMOJI[name]} {name}</option>
                    ))}
                </select>
            </label>
        );
    }

    return (
        <Modal title={t('addMappingTitle')} onClose={onClose} closeLabel={t('close')}>
            <form onSubmit={submit}>
                <div className="gesture-fields">
                    {gestureSelect('left', left, setLeft)}
                    <div className="gesture-plus">+</div>
                    {gestureSelect('right', right, setRight)}
                </div>
                <label className="field">
                    <span>{t('action')}</span>
                    <select
                        className="select-input"
                        value={action}
                        onChange={event => handleActionChange(event.target.value as ActionType)}
                    >
                        {MAPPING_ACTION_TYPES.map(item => (
                            <option key={item} value={item}>{t(ACTION_LABEL_KEYS[item])}</option>
                        ))}
                    </select>
                </label>
                {pointerAction && <p className="field-hint">{t('pointerFixedHint')}</p>}
                {action === 'shortcut' && (
                    <label className="field">
                        <span>{t('keyboardShortcut')}</span>
                        <input
                            className="text-input shortcut-input"
                            readOnly
                            value={shortcut}
                            onKeyDown={handleShortcutKeyDown}
                            placeholder={t('shortcutPlaceholder')}
                        />
                        <span className="field-hint">{t('shortcutHint')}</span>
                    </label>
                )}
                {error && <p className="form-error">{error}</p>}
                <div className="modal-actions">
                    <button type="button" className="btn btn-ghost" onClick={onClose}>{t('cancel')}</button>
                    <button type="submit" className="btn btn-primary">{t('add')}</button>
                </div>
            </form>
        </Modal>
    );
}

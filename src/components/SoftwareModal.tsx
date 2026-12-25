import { useState, type FormEvent } from 'react';

import { normalizeProcessName, type SoftwareProfile } from '../../common/types';
import type { Translator } from '../i18n';
import Modal from './Modal';

interface SoftwareModalProps {
    t: Translator;
    profiles: SoftwareProfile[];
    onClose: () => void;
    onSubmit: (name: string, processName: string) => void;
}

function createId(prefix: string): string {
    return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function newProfileId(): string {
    return createId('profile');
}

export default function SoftwareModal({ t, profiles, onClose, onSubmit }: SoftwareModalProps) {
    const [displayName, setDisplayName] = useState('');
    const [processName, setProcessName] = useState('');
    const [error, setError] = useState('');

    function submit(event: FormEvent) {
        event.preventDefault();
        const cleanedProcess = processName.trim();
        if (!cleanedProcess) {
            setError(t('processRequired'));
            return;
        }
        const exists = profiles.some(profile =>
            profile.id !== 'global'
            && normalizeProcessName(profile.processName) === normalizeProcessName(cleanedProcess),
        );
        if (exists) {
            setError(t('duplicateProcess'));
            return;
        }
        onSubmit(displayName.trim() || cleanedProcess, cleanedProcess);
    }

    return (
        <Modal title={t('addSoftwareTitle')} onClose={onClose} closeLabel={t('close')}>
            <form onSubmit={submit}>
                <label className="field">
                    <span>{t('softwareName')}</span>
                    <input
                        className="text-input"
                        value={displayName}
                        onChange={event => setDisplayName(event.target.value)}
                        placeholder={t('softwareNamePlaceholder')}
                        autoFocus
                    />
                </label>
                <label className="field">
                    <span>{t('processName')}</span>
                    <input
                        className="text-input"
                        value={processName}
                        onChange={event => {
                            setProcessName(event.target.value);
                            setError('');
                        }}
                        placeholder={t('processNamePlaceholder')}
                    />
                </label>
                <p className="field-hint">{t('processHint')}</p>
                {error && <p className="form-error">{error}</p>}
                <div className="modal-actions">
                    <button type="button" className="btn btn-ghost" onClick={onClose}>{t('cancel')}</button>
                    <button type="submit" className="btn btn-primary">{t('add')}</button>
                </div>
            </form>
        </Modal>
    );
}

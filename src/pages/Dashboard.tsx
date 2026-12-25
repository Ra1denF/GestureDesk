import { useEffect, useState } from 'react';

import {
    GLOBAL_PROFILE_ID,
    isPointerAction,
    type ActionType,
    type GestureMapping,
    type GestureName,
    type InterfaceLanguage,
    type PointerTuning,
    type SoftwareProfile,
} from '../../common/types';
import { DEFAULT_POINTER_TUNING, POINTER_TUNING_LIMITS } from '../../common/defaults';
import MappingModal from '../components/MappingModal';
import SoftwareModal, { newProfileId } from '../components/SoftwareModal';
import { ACTION_LABEL_KEYS, GESTURE_EMOJI, makeT } from '../i18n';
import { useAppConfig } from '../hooks/useAppConfig';

const avatarPalette = ['#0f766e', '#2563eb', '#7c3aed', '#c2410c', '#be185d', '#0369a1'];

type TuningSliderProps = {
    id: string;
    label: string;
    hint: string;
    value: number;
    min: number;
    max: number;
    step: number;
    display: string;
    onChange: (value: number) => void;
};

function TuningSlider({ id, label, hint, value, min, max, step, display, onChange }: TuningSliderProps) {
    return (
        <div className="tuning-row">
            <div className="tuning-row-copy">
                <label htmlFor={id}>{label}</label>
                <p>{hint}</p>
            </div>
            <div className="tuning-control">
                <input
                    id={id}
                    type="range"
                    min={min}
                    max={max}
                    step={step}
                    value={value}
                    onChange={event => onChange(Number(event.target.value))}
                />
                <span className="tuning-value">{display}</span>
            </div>
        </div>
    );
}

function GestureChip({ name, hand, t }: { name: GestureName | ''; hand: 'left' | 'right'; t: ReturnType<typeof makeT> }) {
    return (
        <div className={`gesture-chip ${name ? '' : 'gesture-chip-empty'}`}>
            <div className="gesture-emoji">{name ? GESTURE_EMOJI[name] : '—'}</div>
            <div>
                <span className="gesture-hand">{hand === 'left' ? t('leftHand') : t('rightHand')}</span>
                <strong>{name || t('noGesture')}</strong>
            </div>
        </div>
    );
}

function MappingCard({
    mapping,
    t,
    onToggle,
    onDelete,
}: {
    mapping: GestureMapping;
    t: ReturnType<typeof makeT>;
    onToggle: () => void;
    onDelete: () => void;
}) {
    return (
        <article className={`mapping-card ${mapping.enabled ? '' : 'mapping-card-disabled'}`}>
            <div className="mapping-gestures">
                <GestureChip name={mapping.gestureLeft} hand="left" t={t} />
                <span className="mapping-plus">+</span>
                <GestureChip name={mapping.gestureRight} hand="right" t={t} />
            </div>
            <div className="mapping-arrow">→</div>
            <div className="mapping-action">
                <span className="action-badge">{t(ACTION_LABEL_KEYS[mapping.action])}</span>
                {mapping.action === 'shortcut' && <kbd>{mapping.shortcut}</kbd>}
            </div>
            <div className="mapping-controls">
                <button
                    type="button"
                    className={`toggle ${mapping.enabled ? 'toggle-on' : ''}`}
                    role="switch"
                    aria-checked={mapping.enabled}
                    onClick={onToggle}
                >
                    <span className="toggle-knob" />
                </button>
                <button
                    type="button"
                    className="icon-button icon-button-danger"
                    title={t('delete')}
                    aria-label={t('delete')}
                    onClick={onDelete}
                >
                    ×
                </button>
            </div>
        </article>
    );
}

export default function Dashboard() {
    const { config, saveConfig, error } = useAppConfig();
    const [selectedId, setSelectedId] = useState(GLOBAL_PROFILE_ID);
    const [section, setSection] = useState<'profile' | 'pointer'>('profile');
    const [showSoftwareModal, setShowSoftwareModal] = useState(false);
    const [showMappingModal, setShowMappingModal] = useState(false);

    useEffect(() => {
        if (config && !config.profiles.some(profile => profile.id === selectedId)) {
            setSelectedId(GLOBAL_PROFILE_ID);
        }
    }, [config, selectedId]);

    if (!config) {
        return <div className="loading-screen">GestureDesk…</div>;
    }

    const language: InterfaceLanguage = config.settings.language;
    const t = makeT(language);
    const selectedProfile = config.profiles.find(profile => profile.id === selectedId) ?? config.profiles[0];
    const isGlobal = selectedProfile.id === GLOBAL_PROFILE_ID;
    const profileTitle = isGlobal ? t('globalProfile') : selectedProfile.name;
    const isPointerView = section === 'pointer';
    const tuning = config.pointerMode.tuning;

    function updateProfile(profileId: string, updater: (profile: SoftwareProfile) => SoftwareProfile) {
        const next = {
            ...config!,
            profiles: config!.profiles.map(profile => profile.id === profileId ? updater(profile) : profile),
        };
        void saveConfig(next);
    }

    function addSoftware(name: string, processName: string) {
        const profile: SoftwareProfile = {
            id: newProfileId(),
            name,
            processName,
            mappings: [],
        };
        void saveConfig({ ...config!, profiles: [...config!.profiles, profile] });
        setSelectedId(profile.id);
        setSection('profile');
        setShowSoftwareModal(false);
    }

    function addMapping(mapping: GestureMapping) {
        updateProfile(selectedProfile.id, profile => ({
            ...profile,
            mappings: [...profile.mappings, mapping],
        }));
        setShowMappingModal(false);
    }

    function toggleMapping(mappingId: string) {
        updateProfile(selectedProfile.id, profile => ({
            ...profile,
            mappings: profile.mappings.map(mapping =>
                mapping.id === mappingId ? { ...mapping, enabled: !mapping.enabled } : mapping,
            ),
        }));
    }

    function deleteMapping(mappingId: string) {
        updateProfile(selectedProfile.id, profile => ({
            ...profile,
            mappings: profile.mappings.filter(mapping => mapping.id !== mappingId),
        }));
    }

    function deleteSoftware() {
        if (isGlobal) return;
        if (!window.confirm(t('deleteSoftwareConfirm', { name: selectedProfile.name }))) return;
        void saveConfig({
            ...config!,
            profiles: config!.profiles.filter(profile => profile.id !== selectedProfile.id),
        });
        setSelectedId(GLOBAL_PROFILE_ID);
    }

    function switchLanguage(next: InterfaceLanguage) {
        if (next === language) return;
        void saveConfig({ ...config!, settings: { ...config!.settings, language: next } });
    }

    function togglePointerMode() {
        void saveConfig({
            ...config!,
            pointerMode: { ...config!.pointerMode, enabled: !config!.pointerMode.enabled },
        });
    }

    function updatePointerTuning(patch: Partial<PointerTuning>) {
        void saveConfig({
            ...config!,
            pointerMode: {
                ...config!.pointerMode,
                tuning: { ...config!.pointerMode.tuning, ...patch },
            },
        });
    }

    function resetPointerTuning() {
        updatePointerTuning({ ...DEFAULT_POINTER_TUNING });
    }

    return (
        <div className="app-shell">
            <aside className="sidebar">
                <div className="brand">
                    <div className="brand-mark">✋</div>
                    <div>
                        <div className="brand-name">{t('appName')}</div>
                        <div className="brand-tagline">{t('tagline')}</div>
                    </div>
                </div>

                <button
                    type="button"
                    className={`pointer-mode-button ${isPointerView ? 'pointer-mode-button-active' : ''}`}
                    onClick={() => setSection('pointer')}
                >
                    <span className="pointer-mode-icon">🖱️</span>
                    <span className="pointer-mode-copy">
                        <strong>{t('pointerMode')}</strong>
                        <small>{config.pointerMode.enabled ? t('pointerModeEnabledShort') : t('pointerModeDisabledShort')}</small>
                    </span>
                    <span className={`pointer-mode-dot ${config.pointerMode.enabled ? 'pointer-mode-dot-on' : ''}`} />
                </button>

                <div className="sidebar-section-title">{t('profiles')}</div>
                <nav className="profile-list">
                    {config.profiles.map((profile, index) => {
                        const global = profile.id === GLOBAL_PROFILE_ID;
                        const active = !isPointerView && selectedProfile.id === profile.id;
                        return (
                            <button
                                key={profile.id}
                                type="button"
                                className={`profile-button ${active ? 'profile-button-active' : ''}`}
                                onClick={() => {
                                    setSelectedId(profile.id);
                                    setSection('profile');
                                }}
                            >
                                <span
                                    className="profile-avatar"
                                    style={{ background: global ? '#0f766e' : avatarPalette[index % avatarPalette.length] }}
                                >
                                    {global ? 'G' : profile.name.trim().charAt(0).toUpperCase() || '?'}
                                </span>
                                <span className="profile-copy">
                                    <strong>{global ? t('globalProfile') : profile.name}</strong>
                                    <small>{global ? t('globalDescription') : profile.processName}</small>
                                </span>
                                <span className="profile-count">{profile.mappings.length}</span>
                            </button>
                        );
                    })}
                </nav>
                <button type="button" className="add-software-button" onClick={() => setShowSoftwareModal(true)}>
                    <span>＋</span> {t('addSoftware')}
                </button>

                <div className="sidebar-footer">
                    <div className="sidebar-section-title">{t('language')}</div>
                    <div className="language-switch">
                        <button
                            type="button"
                            className={language === 'zh' ? 'active' : ''}
                            onClick={() => switchLanguage('zh')}
                        >{t('languageZh')}</button>
                        <button
                            type="button"
                            className={language === 'en' ? 'active' : ''}
                            onClick={() => switchLanguage('en')}
                        >{t('languageEn')}</button>
                    </div>
                    <div className="version-label">{t('appName')} · {t('version')} 0.2.0-alpha.17</div>
                </div>
            </aside>

            <main className="main-area">
                <header className="topbar">
                    <div>
                        <div className="eyebrow">
                            {isPointerView
                                ? t('pointerModeEyebrow')
                                : (isGlobal ? t('globalDescription') : `${t('softwareProfile')} · ${selectedProfile.processName}`)}
                        </div>
                        <h1>{isPointerView ? t('pointerMode') : profileTitle}</h1>
                    </div>
                    <button type="button" className="camera-button" onClick={() => window.gestureApi.openCamera()}>
                        <span className="camera-dot" />
                        {t('openCamera')}
                    </button>
                </header>

                {error && <div className="banner-error">{t('saveError', { detail: error })}</div>}

                {isPointerView ? (
                    <section className="pointer-mode-section">
                        <div className="pointer-mode-card">
                            <div className="pointer-mode-card-head">
                                <div className="pointer-mode-glyph">🖱️</div>
                                <div className="pointer-mode-card-copy">
                                    <h2>{config.pointerMode.enabled ? t('pointerModeEnabledShort') : t('pointerModeDisabledShort')}</h2>
                                    <p>{t('pointerModeIntro')}</p>
                                </div>
                                <button
                                    type="button"
                                    className={`toggle pointer-toggle ${config.pointerMode.enabled ? 'toggle-on' : ''}`}
                                    role="switch"
                                    aria-checked={config.pointerMode.enabled}
                                    onClick={togglePointerMode}
                                >
                                    <span className="toggle-knob" />
                                </button>
                            </div>
                            <div className="pointer-mode-features">
                                <div className="pointer-mode-feature">
                                    <span className="pointer-feature-icon">☝️</span>
                                    <div>
                                        <h3>{t('pointerModeMoveTitle')}</h3>
                                        <p>{t('pointerModeMoveDesc')}</p>
                                    </div>
                                </div>
                                <div className="pointer-mode-feature">
                                    <span className="pointer-feature-icon">✋</span>
                                    <div>
                                        <h3>{t('pointerModeScrollTitle')}</h3>
                                        <p>{t('pointerModeScrollDesc')}</p>
                                    </div>
                                </div>
                                <div className="pointer-mode-feature">
                                    <span className="pointer-feature-icon">✊</span>
                                    <div>
                                        <h3>{t('pointerModeClutchTitle')}</h3>
                                        <p>{t('pointerModeClutchDesc')}</p>
                                    </div>
                                </div>
                                <div className="pointer-mode-feature">
                                    <span className="pointer-feature-icon">👍</span>
                                    <div>
                                        <h3>{t('pointerModeClickTitle')}</h3>
                                        <p>{t('pointerModeClickDesc')}</p>
                                    </div>
                                </div>
                                <div className="pointer-mode-feature">
                                    <span className="pointer-feature-icon">✌️</span>
                                    <div>
                                        <h3>{t('pointerModeRightClickTitle')}</h3>
                                        <p>{t('pointerModeRightClickDesc')}</p>
                                    </div>
                                </div>
                                <div className="pointer-mode-feature">
                                    <span className="pointer-feature-icon">🖱️</span>
                                    <div>
                                        <h3>{t('pointerModeDragTitle')}</h3>
                                        <p>{t('pointerModeDragDesc')}</p>
                                    </div>
                                </div>
                                <div className="pointer-mode-feature">
                                    <span className="pointer-feature-icon">🎯</span>
                                    <div>
                                        <h3>{t('pointerModeRecenterTitle')}</h3>
                                        <p>{t('pointerModeRecenterDesc')}</p>
                                    </div>
                                </div>
                            </div>
                            <p className="field-hint pointer-mode-next">{t('pointerModeNextHint')}</p>
                        </div>
                        <div className="pointer-tuning-card">
                            <div className="pointer-tuning-head">
                                <div>
                                    <h2>{t('pointerTuningTitle')}</h2>
                                    <p>{t('pointerTuningIntro')}</p>
                                </div>
                                <button type="button" className="btn btn-ghost tuning-reset" onClick={resetPointerTuning}>
                                    {t('pointerTuningReset')}
                                </button>
                            </div>
                            <div className="tuning-grid">
                                <section className="tuning-group">
                                    <div className="tuning-group-title"><span>🖱️</span><h3>{t('pointerTuningMovement')}</h3></div>
                                    <TuningSlider
                                        id="pointer-gain"
                                        label={t('pointerGainLabel')}
                                        hint={t('pointerGainHint')}
                                        value={tuning.pointerGain}
                                        min={POINTER_TUNING_LIMITS.pointerGain.min}
                                        max={POINTER_TUNING_LIMITS.pointerGain.max}
                                        step={100}
                                        display={`${Math.round(tuning.pointerGain)} px`}
                                        onChange={value => updatePointerTuning({ pointerGain: value })}
                                    />
                                    <TuningSlider
                                        id="pointer-deadzone"
                                        label={t('pointerDeadzoneLabel')}
                                        hint={t('pointerDeadzoneHint')}
                                        value={tuning.pointerDeadzone}
                                        min={POINTER_TUNING_LIMITS.pointerDeadzone.min}
                                        max={POINTER_TUNING_LIMITS.pointerDeadzone.max}
                                        step={0.0001}
                                        display={tuning.pointerDeadzone.toFixed(4)}
                                        onChange={value => updatePointerTuning({ pointerDeadzone: value })}
                                    />
                                </section>
                                <section className="tuning-group">
                                    <div className="tuning-group-title"><span>🖲️</span><h3>{t('pointerTuningScroll')}</h3></div>
                                    <TuningSlider
                                        id="scroll-gain"
                                        label={t('scrollGainLabel')}
                                        hint={t('scrollGainHint')}
                                        value={tuning.scrollGain}
                                        min={POINTER_TUNING_LIMITS.scrollGain.min}
                                        max={POINTER_TUNING_LIMITS.scrollGain.max}
                                        step={100}
                                        display={`${Math.round(tuning.scrollGain)} u`}
                                        onChange={value => updatePointerTuning({ scrollGain: value })}
                                    />
                                    <TuningSlider
                                        id="scroll-deadzone"
                                        label={t('scrollDeadzoneLabel')}
                                        hint={t('scrollDeadzoneHint')}
                                        value={tuning.scrollDeadzone}
                                        min={POINTER_TUNING_LIMITS.scrollDeadzone.min}
                                        max={POINTER_TUNING_LIMITS.scrollDeadzone.max}
                                        step={0.0001}
                                        display={tuning.scrollDeadzone.toFixed(4)}
                                        onChange={value => updatePointerTuning({ scrollDeadzone: value })}
                                    />
                                </section>
                                <section className="tuning-group">
                                    <div className="tuning-group-title"><span>〰️</span><h3>{t('pointerTuningFilter')}</h3></div>
                                    <TuningSlider
                                        id="min-cutoff"
                                        label={t('minCutoffLabel')}
                                        hint={t('minCutoffHint')}
                                        value={tuning.minCutoff}
                                        min={POINTER_TUNING_LIMITS.minCutoff.min}
                                        max={POINTER_TUNING_LIMITS.minCutoff.max}
                                        step={0.1}
                                        display={`${tuning.minCutoff.toFixed(1)} Hz`}
                                        onChange={value => updatePointerTuning({ minCutoff: value })}
                                    />
                                    <TuningSlider
                                        id="euro-beta"
                                        label={t('betaLabel')}
                                        hint={t('betaHint')}
                                        value={tuning.beta}
                                        min={POINTER_TUNING_LIMITS.beta.min}
                                        max={POINTER_TUNING_LIMITS.beta.max}
                                        step={0.5}
                                        display={tuning.beta.toFixed(1)}
                                        onChange={value => updatePointerTuning({ beta: value })}
                                    />
                                    <TuningSlider
                                        id="d-cutoff"
                                        label={t('dCutoffLabel')}
                                        hint={t('dCutoffHint')}
                                        value={tuning.dCutoff}
                                        min={POINTER_TUNING_LIMITS.dCutoff.min}
                                        max={POINTER_TUNING_LIMITS.dCutoff.max}
                                        step={0.1}
                                        display={`${tuning.dCutoff.toFixed(1)} Hz`}
                                        onChange={value => updatePointerTuning({ dCutoff: value })}
                                    />
                                </section>
                            </div>
                            <p className="field-hint pointer-tuning-hint">{t('pointerTuningHint')}</p>
                        </div>
                    </section>
                ) : (
                    <>
                        <section className="mapping-section">
                            <div className="section-heading">
                                <h2>{t('mappings')}</h2>
                                <span>{selectedProfile.mappings.length} {t('mappingCount')}</span>
                            </div>

                            {selectedProfile.mappings.length === 0 ? (
                                <div className="empty-state">
                                    <div className="empty-mark">☝️</div>
                                    <h3>{t('emptyMappings')}</h3>
                                    <p>{t('emptyMappingsHint')}</p>
                                </div>
                            ) : (
                                <div className="mapping-list">
                                    {selectedProfile.mappings.map(mapping => (
                                        <MappingCard
                                            key={mapping.id}
                                            mapping={mapping}
                                            t={t}
                                            onToggle={() => toggleMapping(mapping.id)}
                                            onDelete={() => deleteMapping(mapping.id)}
                                        />
                                    ))}
                                </div>
                            )}
                        </section>

                        <footer className="content-footer">
                            <button type="button" className="btn btn-primary" onClick={() => setShowMappingModal(true)}>
                                ＋ {t('addMapping')}
                            </button>
                            {!isGlobal && (
                                <button type="button" className="btn btn-danger-ghost" onClick={deleteSoftware}>
                                    {t('deleteSoftware')}
                                </button>
                            )}
                        </footer>
                    </>
                )}
            </main>

            {showSoftwareModal && (
                <SoftwareModal
                    t={t}
                    profiles={config.profiles}
                    onClose={() => setShowSoftwareModal(false)}
                    onSubmit={addSoftware}
                />
            )}
            {showMappingModal && (
                <MappingModal
                    t={t}
                    profile={selectedProfile}
                    onClose={() => setShowMappingModal(false)}
                    onSubmit={addMapping}
                />
            )}
        </div>
    );
}

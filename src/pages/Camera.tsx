import { useEffect, useRef, useState } from 'react';
import Webcam from 'react-webcam';

import {
    FilesetResolver,
    GestureRecognizer,
    type GestureRecognizerResult,
    type Landmark,
} from '@mediapipe/tasks-vision';

import { findMappingForPair, resolveActiveProfile } from '../../common/mapping';
import { DEFAULT_POINTER_TUNING } from '../../common/defaults';
import {
    getStablePointerAction,
    isClutchActive,
    isDragGesture,
    isRecenterGesture,
    isRightPalmScrollGesture,
    isRightClickGesture,
} from '../../common/pointerMode';
import {
    GLOBAL_PROFILE_ID,
    isPointerAction,
    type ActionType,
    type AppConfig,
    type GestureMapping,
} from '../../common/types';
import {
    createHandStabilizers,
    type HandGestureStabilizer,
    type HandSide,
    type HandStabilizerSnapshot,
} from '../helpers/gestureStabilizer';
import { computePalmCenter, OneEuroFilter, scrollWheelUnitsFromPalmDelta } from '../helpers/pointerFilter';
import { minimumCameraDeadzone } from '../../common/displayScaling';
import { drawSkeletons } from '../helpers/skeleton';
import {
    getThumbHoldProgress,
    isThumbDoubleClickHoldComplete,
    measureThumbClick,
    THUMB_CLICK_CONFIRM_FRAMES,
    THUMB_CLICK_HIGH,
    THUMB_CLICK_LOW,
    THUMB_CLICK_RELEASE,
    type ThumbClickMetrics,
} from '../helpers/thumbClick';
import useVideoFrames from '../hooks/useVideoFrames';
import { useAppConfig } from '../hooks/useAppConfig';
import { makeT, type TranslationKey, type Translator } from '../i18n';

interface CameraIssue {
    titleKey: TranslationKey;
    detailKey?: TranslationKey;
    detail?: string;
}

interface DebugInfo {
    left: HandStabilizerSnapshot;
    right: HandStabilizerSnapshot;
    frameCount: number;
}

interface HandObservation {
    label: string;
    score: number;
    margin: number;
}

const MIN_HANDEDNESS_SCORE = 0.70;
const TRIGGER_COOLDOWN_MS = 500;
const POINTER_CLICK_COOLDOWN_MS = 250;
const RIGHT_CLICK_CANDIDATE_GRACE_MS = 250;
const DRAG_CANDIDATE_GRACE_MS = 250;
const DRAG_DROPOUT_GRACE_MS = 200;
const RECENTER_HOLD_MS = 800;
const DEBUG_UI_INTERVAL_MS = 200;
const TELEMETRY_INTERVAL_MS = 500;
const POINTER_RESET_GAP_MS = 250;
const POINTER_SESSION_GRACE_MS = 250;

interface PointerSession {
    action: ActionType;
    filterX: OneEuroFilter;
    filterY: OneEuroFilter;
    lastX: number;
    lastY: number;
    timestampMs: number;
}

type ThumbClickPhase = 'idle' | 'armed' | 'holding' | 'double-clicked';

interface ThumbClickState {
    phase: ThumbClickPhase;
    highFrames: number;
    confirmedAt: number;
}

type RightClickPhase = 'idle' | 'armed' | 'fired';

interface RightClickState {
    phase: RightClickPhase;
    startedAt: number;
    lastCandidateAt: number;
}

type DragPhase = 'idle' | 'armed' | 'active';

interface DragState {
    phase: DragPhase;
    startedAt: number;
    lastThumbSeenAt: number;
}

type RecenterPhase = 'idle' | 'holding' | 'done';

interface RecenterState {
    phase: RecenterPhase;
    startedAt: number;
}

function getErrorDetail(error: unknown): string {
    if (error instanceof Error) return `${error.name}: ${error.message}`;
    return String(error);
}

function describeCameraError(error: unknown): CameraIssue {
    const name = error instanceof Error ? error.name : '';
    switch (name) {
        case 'NotAllowedError':
        case 'PermissionDeniedError':
            return { titleKey: 'cameraPermissionTitle', detailKey: 'cameraPermissionDetail' };
        case 'NotFoundError':
        case 'DevicesNotFoundError':
            return { titleKey: 'cameraNotFoundTitle', detailKey: 'cameraNotFoundDetail' };
        case 'NotReadableError':
        case 'TrackStartError':
            return { titleKey: 'cameraBusyTitle', detailKey: 'cameraBusyDetail' };
        default:
            return { titleKey: 'cameraGenericTitle', detail: getErrorDetail(error) };
    }
}

function formatSnapshot(snapshot: HandStabilizerSnapshot, t: Translator): string {
    const raw = snapshot.rawLabel || t('debugNoHand');
    const gate = snapshot.rawLabel
        ? (snapshot.accepted ? t('debugPassed') : t('debugRejected'))
        : '—';
    return `${t('debugRaw')} ${raw} · ${Math.round(snapshot.rawScore * 100)}% (${t('debugMargin')} ${Math.round(snapshot.rawMargin * 100)}%, ${gate}) → ${t('debugStable')} ${snapshot.stableLabel || t('noGesture')} (${snapshot.stableVotes}/${snapshot.windowSize})`;
}

function activeMapping(config: AppConfig | null, foreground: string, left: string, right: string): GestureMapping | undefined {
    if (!config) return undefined;
    const profile = resolveActiveProfile(config, foreground);
    return findMappingForPair(profile, left, right);
}

export default function Camera() {
    const { config } = useAppConfig();
    const language = config?.settings.language ?? 'zh';
    const t = makeT(language);
    const pointerTuningKey = config ? JSON.stringify(config.pointerMode.tuning) : '';

    const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
    const [selectedDeviceId, setSelectedDeviceId] = useState('');
    const [recognizer, setRecognizer] = useState<GestureRecognizer | null>(null);
    const [tempCanvas, setTempCanvas] = useState<HTMLCanvasElement | null>(null);
    const [tempContext, setTempContext] = useState<CanvasRenderingContext2D | null>(null);
    const [hasFrame, setHasFrame] = useState(false);
    const [isTimedOut, setIsTimedOut] = useState(false);
    const [issue, setIssue] = useState<CameraIssue | null>(null);
    const [stable, setStable] = useState({ left: '', right: '' });
    const [debug, setDebug] = useState<DebugInfo | null>(null);
    const [foreground, setForeground] = useState('');
    const [showSkeleton, setShowSkeleton] = useState(true);
    const [cameraResolution, setCameraResolution] = useState('');
    const [pointerActive, setPointerActive] = useState(false);
    const [pointerClickLocked, setPointerClickLocked] = useState(false);
    const [thumbHoldState, setThumbHoldState] = useState<{ progress: number; fired: boolean } | null>(null);
    const [dragActive, setDragActive] = useState(false);
    const [recenterHoldState, setRecenterHoldState] = useState<{ progress: number; done: boolean } | null>(null);

    const webcamRef = useRef<Webcam | null>(null);
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const skeletonContextRef = useRef<CanvasRenderingContext2D | null>(null);
    const recognizerRef = useRef<GestureRecognizer | null>(null);
    const stabilizersRef = useRef<Record<HandSide, HandGestureStabilizer> | null>(null);
    const stableRef = useRef({ left: '', right: '' });
    const configRef = useRef<AppConfig | null>(config);
    const foregroundRef = useRef('');
    const lastTriggerTimeRef = useRef(0);
    const lastPointerClickRef = useRef(0);
    const lastRightClickRef = useRef(0);
    const pointerSessionRef = useRef<PointerSession | null>(null);
    const pointerActiveRef = useRef(false);
    const lastPointerSeenRef = useRef(0);
    const pointerClickLockedRef = useRef(false);
    const thumbClickRef = useRef<ThumbClickState>({ phase: 'idle', highFrames: 0, confirmedAt: 0 });
    const rightClickRef = useRef<RightClickState>({ phase: 'idle', startedAt: 0, lastCandidateAt: 0 });
    const dragRef = useRef<DragState>({ phase: 'idle', startedAt: 0, lastThumbSeenAt: 0 });
    const recenterRef = useRef<RecenterState>({ phase: 'idle', startedAt: 0 });
    const frameCountRef = useRef(0);
    const lastDebugUiRef = useRef(0);
    const lastTelemetryRef = useRef(0);
    const recognitionErrorLoggedRef = useRef(false);

    configRef.current = config;
    if (!stabilizersRef.current) stabilizersRef.current = createHandStabilizers();

    useEffect(() => {
        // Apply changed sliders immediately by ending the old filtered session;
        // the next Pointing_Up frame re-seeds One Euro and the virtual cursor.
        endPointerSession();
    }, [pointerTuningKey]);

    useEffect(() => {
        const applyForegroundProcess = (processName: string) => {
            const cleaned = processName.replace(/\r\n$/, '');
            if (cleaned !== foregroundRef.current) {
                foregroundRef.current = cleaned;
                endPointerSession();
                setForeground(cleaned);
            }
        };
        const unsubscribe = window.gestureApi.onForegroundProcess(applyForegroundProcess);
        // The push event can arrive before React has subscribed; pull the
        // current value once so the first foreground process is never missed.
        void window.gestureApi.getForegroundProcess().then(applyForegroundProcess).catch(() => {});
        return unsubscribe;
    }, []);

    useEffect(() => {
        if (hasFrame) {
            setIsTimedOut(false);
            return;
        }
        const timer = window.setTimeout(() => setIsTimedOut(true), 20000);
        return () => window.clearTimeout(timer);
    }, [hasFrame, selectedDeviceId]);

    useEffect(() => {
        let cancelled = false;

        navigator.mediaDevices.enumerateDevices().then(list => {
            if (cancelled) return;
            const cameras = list.filter(device => device.kind === 'videoinput');
            setDevices(cameras);
            if (cameras.length > 0) {
                setSelectedDeviceId(current => current || cameras[0].deviceId);
            } else {
                console.error('[GestureDesk] no video input devices found');
                setIssue({ titleKey: 'cameraNotFoundTitle', detailKey: 'cameraNotFoundDetail' });
            }
        }).catch(error => {
            console.error('[GestureDesk] enumerateDevices failed', error);
            if (!cancelled) setIssue({ titleKey: 'cameraListErrorTitle', detail: getErrorDetail(error) });
        });

        (async () => {
            try {
                const vision = await FilesetResolver.forVisionTasks(
                    new URL('./mediapipe/wasm/', window.location.href).href,
                );
                const created = await GestureRecognizer.createFromOptions(vision, {
                    baseOptions: { modelAssetPath: './models/gesture_recognizer.task' },
                    runningMode: 'VIDEO',
                    numHands: 2,
                    minHandDetectionConfidence: 0.6,
                    minHandPresenceConfidence: 0.6,
                    minTrackingConfidence: 0.6,
                });
                if (cancelled) {
                    created.close();
                    return;
                }
                recognizerRef.current = created;
                setRecognizer(created);
                console.info('[GestureDesk] gesture recognizer model loaded');
            } catch (error) {
                console.error('[GestureDesk] failed to load recognizer', error);
                if (!cancelled) setIssue({ titleKey: 'modelLoadErrorTitle', detail: getErrorDetail(error) });
            }
        })();

        const canvas = document.createElement('canvas');
        setTempCanvas(canvas);
        setTempContext(canvas.getContext('2d'));

        return () => {
            cancelled = true;
            endPointerSession();
            skeletonContextRef.current = null;
            recognizerRef.current?.close();
            recognizerRef.current = null;
        };
    }, []);

    function resetRuntimeState() {
        endPointerSession();
        stabilizersRef.current?.left.reset();
        stabilizersRef.current?.right.reset();
        stableRef.current = { left: '', right: '' };
        setStable({ left: '', right: '' });
        setDebug(null);
        lastTriggerTimeRef.current = 0;
        lastPointerClickRef.current = 0;
        lastRightClickRef.current = 0;
        frameCountRef.current = 0;
        lastDebugUiRef.current = 0;
        lastTelemetryRef.current = 0;
        lastPointerSeenRef.current = 0;
        recognitionErrorLoggedRef.current = false;
        setHasFrame(false);
        setIsTimedOut(false);
    }

    function handleDeviceChange(deviceId: string) {
        resetRuntimeState();
        setIssue(null);
        setSelectedDeviceId(deviceId);
    }

    const [video, setVideo] = useVideoFrames(() => {
        if (!video || !video.videoWidth || !video.videoHeight || !tempContext || !tempCanvas || !recognizer) return;
        try {
            if (tempCanvas.width !== video.videoWidth || tempCanvas.height !== video.videoHeight) {
                tempCanvas.width = video.videoWidth;
                tempCanvas.height = video.videoHeight;
            }
            const overlayCanvas = canvasRef.current;
            if (overlayCanvas) {
                if (overlayCanvas.width !== video.videoWidth || overlayCanvas.height !== video.videoHeight) {
                    overlayCanvas.width = video.videoWidth;
                    overlayCanvas.height = video.videoHeight;
                }
                if (!skeletonContextRef.current) {
                    skeletonContextRef.current = overlayCanvas.getContext('2d');
                }
            }
            tempContext.drawImage(video, 0, 0, tempCanvas.width, tempCanvas.height);
            const timestampMs = Math.round(performance.now());
            const result = recognizer.recognizeForVideo(tempCanvas, timestampMs);
            if (skeletonContextRef.current) {
                if (showSkeleton) {
                    drawSkeletons(
                        skeletonContextRef.current,
                        result,
                        video.videoWidth,
                        video.videoHeight,
                        MIN_HANDEDNESS_SCORE,
                    );
                } else {
                    skeletonContextRef.current.clearRect(0, 0, video.videoWidth, video.videoHeight);
                }
            }
            if (frameCountRef.current === 0) {
                console.info('[GestureDesk] first video frame recognized', video.videoWidth, video.videoHeight);
                setHasFrame(true);
            }
            processResult(result, timestampMs);
        } catch (error) {
            if (!recognitionErrorLoggedRef.current) {
                recognitionErrorLoggedRef.current = true;
                console.error('[GestureDesk] gesture recognition failed', error);
                setIssue({ titleKey: 'recognitionErrorTitle', detail: getErrorDetail(error) });
            }
        }
    });

    function setPointerRunning(next: boolean) {
        if (pointerActiveRef.current !== next) {
            pointerActiveRef.current = next;
            setPointerActive(next);
        }
    }

    function setClickLocked(next: boolean) {
        if (pointerClickLockedRef.current !== next) {
            pointerClickLockedRef.current = next;
            setPointerClickLocked(next);
        }
    }

    function resetThumbClickState() {
        thumbClickRef.current = { phase: 'idle', highFrames: 0, confirmedAt: 0 };
        setThumbHoldState(current => current === null ? current : null);
        setClickLocked(false);
    }

    function releaseThumbClick() {
        const phase = thumbClickRef.current.phase;
        if (phase !== 'idle') {
            window.gestureApi.pointerRelease();
            console.info('[GestureDesk] thumb click released', phase);
        }
        resetThumbClickState();
    }

    function updateThumbClick(
        metrics: ThumbClickMetrics | null,
        pointerMode: AppConfig['pointerMode'] | undefined,
        stableRight: string,
        timestampMs: number,
    ) {
        const state = thumbClickRef.current;
        if (!pointerMode?.enabled || pointerMode.moveHand !== 'right') {
            resetThumbClickState();
            return;
        }
        if (!metrics) {
            releaseThumbClick();
            return;
        }
        if (state.phase !== 'idle' && stableRight !== '' && stableRight !== 'Pointing_Up') {
            // A different stable gesture (Victory/Thumb_Up/Open_Palm/Thumb_Down)
            // supersedes a pending click, e.g. switching to palm scrolling.
            releaseThumbClick();
            return;
        }

        if (state.phase === 'idle') {
            const canArm = metrics.indexExtended
                && metrics.thumbReach >= THUMB_CLICK_LOW
                && stableRight === 'Pointing_Up';
            if (!canArm) return;
            state.phase = 'armed';
            state.highFrames = 0;
            state.confirmedAt = 0;
            window.gestureApi.pointerAnchor();
            setClickLocked(true);
            console.info('[GestureDesk] thumb click armed', JSON.stringify({
                thumbReach: Number(metrics.thumbReach.toFixed(3)),
                indexReach: Number(metrics.indexReach.toFixed(3)),
                low: THUMB_CLICK_LOW,
                high: THUMB_CLICK_HIGH,
            }));
            return;
        }

        if (state.phase === 'armed') {
            if (!metrics.indexExtended || metrics.thumbReach < THUMB_CLICK_RELEASE) {
                releaseThumbClick();
                return;
            }
            if (metrics.thumbReach >= THUMB_CLICK_HIGH) state.highFrames += 1;
            else state.highFrames = 0;

            if (state.highFrames >= THUMB_CLICK_CONFIRM_FRAMES) {
                // The thumb is confirmed extended. Do not click yet: a quick
                // retract is a single click on release, holding for 3 seconds
                // is a double click at the already locked anchor.
                state.phase = 'holding';
                state.confirmedAt = timestampMs;
                state.highFrames = 0;
                setThumbHoldState({ progress: 0, fired: false });
                console.info('[GestureDesk] thumb click holding', JSON.stringify({
                    thumbReach: Number(metrics.thumbReach.toFixed(3)),
                    holdMs: 3000,
                }));
            }
            return;
        }

        if (state.phase === 'holding') {
            if (!metrics.indexExtended) {
                releaseThumbClick();
                return;
            }
            if (metrics.thumbReach < THUMB_CLICK_RELEASE) {
                // Thumb retracted before three seconds: this was a single click.
                if (timestampMs - lastPointerClickRef.current >= POINTER_CLICK_COOLDOWN_MS) {
                    lastPointerClickRef.current = timestampMs;
                    window.gestureApi.pointerClick();
                    console.info('[GestureDesk] pointer left click on thumb release', JSON.stringify({
                        elapsedMs: Math.round(timestampMs - state.confirmedAt),
                        thumbReach: Number(metrics.thumbReach.toFixed(3)),
                    }));
                } else {
                    console.info('[GestureDesk] pointer left click suppressed by cooldown');
                }
                releaseThumbClick();
                return;
            }

            const elapsed = timestampMs - state.confirmedAt;
            if (isThumbDoubleClickHoldComplete(elapsed)) {
                state.phase = 'double-clicked';
                lastPointerClickRef.current = timestampMs;
                window.gestureApi.pointerDoubleClick();
                setThumbHoldState({ progress: 1, fired: true });
                console.info('[GestureDesk] pointer left double click after thumb hold', JSON.stringify({
                    elapsedMs: Math.round(elapsed),
                    holdMs: 3000,
                }));
                return;
            }
            const progress = getThumbHoldProgress(elapsed);
            setThumbHoldState(current => current && Math.abs(current.progress - progress) < 0.025
                ? current
                : { progress, fired: false });
            return;
        }

        // double-clicked: keep the anchor locked and wait for the thumb to
        // retract. Do not emit another click for the same hold.
        if (!metrics.indexExtended || metrics.thumbReach < THUMB_CLICK_RELEASE) releaseThumbClick();
    }

    function resetRightClickState() {
        const hadState = rightClickRef.current.phase !== 'idle';
        rightClickRef.current = { phase: 'idle', startedAt: 0, lastCandidateAt: 0 };
        if (hadState) {
            window.gestureApi.pointerRelease();
            if (thumbClickRef.current.phase === 'idle') setClickLocked(false);
        }
    }

    function updateRightClick(
        pointerMode: AppConfig['pointerMode'] | undefined,
        snapshot: HandStabilizerSnapshot,
        stableRight: string,
        timestampMs: number,
    ) {
        if (!pointerMode?.enabled) {
            resetRightClickState();
            return;
        }
        const state = rightClickRef.current;
        const rawVictory = snapshot.accepted && snapshot.rawLabel === 'Victory';
        const stableVictory = stableRight === 'Victory';

        if (state.phase === 'idle') {
            if (!rawVictory && !stableVictory) return;
            // A raw Victory candidate is enough to freeze before the four
            // confirmation frames. Original anchor is the pre-transition point.
            state.phase = 'armed';
            state.startedAt = timestampMs;
            state.lastCandidateAt = timestampMs;
            window.gestureApi.pointerAnchor();
            setClickLocked(true);
            console.info('[GestureDesk] right click candidate armed', JSON.stringify({
                rawVictory,
                stableVictory,
                score: Number(snapshot.rawScore.toFixed(3)),
            }));
        }

        if (state.phase === 'armed') {
            if (stableVictory) {
                if (timestampMs - lastRightClickRef.current >= POINTER_CLICK_COOLDOWN_MS) {
                    lastRightClickRef.current = timestampMs;
                    window.gestureApi.pointerRightClick();
                    console.info('[GestureDesk] pointer right click after Victory', JSON.stringify({
                        elapsedMs: Math.round(timestampMs - state.startedAt),
                    }));
                } else {
                    console.info('[GestureDesk] pointer right click suppressed by cooldown');
                }
                state.phase = 'fired';
                state.lastCandidateAt = timestampMs;
                return;
            }
            if (rawVictory) {
                state.lastCandidateAt = timestampMs;
                return;
            }
            if (timestampMs - state.lastCandidateAt > RIGHT_CLICK_CANDIDATE_GRACE_MS) {
                resetRightClickState();
                console.info('[GestureDesk] right click candidate cancelled');
            }
            return;
        }

        // fired: keep the anchor locked and do not repeat. The gesture must
        // leave Victory (both stable and raw candidate) before a new click.
        if (!stableVictory && !rawVictory) {
            resetRightClickState();
            console.info('[GestureDesk] right click gesture released');
        }
    }

    function resetDragState() {
        const state = dragRef.current;
        if (state.phase === 'active') {
            window.gestureApi.pointerDragEnd();
            pointerSessionRef.current = null;
            setPointerRunning(false);
            setDragActive(false);
            console.info('[GestureDesk] pointer drag ended');
        } else if (state.phase === 'armed') {
            window.gestureApi.pointerRelease();
            setClickLocked(false);
            console.info('[GestureDesk] drag candidate cancelled');
        }
        dragRef.current = { phase: 'idle', startedAt: 0, lastThumbSeenAt: 0 };
    }

    function updateDrag(
        pointerMode: AppConfig['pointerMode'],
        snapshot: HandStabilizerSnapshot,
        stableRight: string,
        timestampMs: number,
        rightLandmarks: Landmark[] | null | undefined,
    ) {
        const state = dragRef.current;
        const rawThumbUp = snapshot.accepted && snapshot.rawLabel === 'Thumb_Up';
        const stableThumbUp = stableRight === 'Thumb_Up';

        if (state.phase === 'idle') {
            if (!rawThumbUp && !stableThumbUp) return;
            state.phase = 'armed';
            state.startedAt = timestampMs;
            state.lastThumbSeenAt = timestampMs;
            window.gestureApi.pointerAnchor();
            setClickLocked(true);
            console.info('[GestureDesk] drag candidate armed', JSON.stringify({
                rawThumbUp,
                stableThumbUp,
                score: Number(snapshot.rawScore.toFixed(3)),
            }));
        }

        if (state.phase === 'armed') {
            if (stableThumbUp) {
                if (!rightLandmarks || rightLandmarks.length < 21) return;
                const elapsedMs = Math.round(timestampMs - state.startedAt);
                window.gestureApi.pointerDragStart();
                pointerSessionRef.current = null;
                state.phase = 'active';
                state.startedAt = timestampMs;
                state.lastThumbSeenAt = timestampMs;
                setClickLocked(false);
                setDragActive(true);
                lastPointerSeenRef.current = timestampMs;
                // Seed drag motion from the anchored cursor. processPointerAction
                // emits pointerStart, which re-anchors from the real cursor while
                // the left button remains down.
                processPointerAction('mouse_move', rightLandmarks, timestampMs);
                console.info('[GestureDesk] pointer drag started', JSON.stringify({
                    elapsedMs,
                    score: Number(snapshot.rawScore.toFixed(3)),
                }));
                return;
            }
            if (rawThumbUp) {
                state.lastThumbSeenAt = timestampMs;
                return;
            }
            if (timestampMs - state.lastThumbSeenAt > DRAG_CANDIDATE_GRACE_MS) resetDragState();
            return;
        }

        if (stableThumbUp) {
            state.lastThumbSeenAt = timestampMs;
            lastPointerSeenRef.current = timestampMs;
            if (rightLandmarks && rightLandmarks.length >= 21) {
                processPointerAction('mouse_move', rightLandmarks, timestampMs);
            }
            return;
        }
        if (stableRight === '' && timestampMs - state.lastThumbSeenAt <= DRAG_DROPOUT_GRACE_MS) {
            // Brief tracking dropout while the hand is still shaped like a
            // thumbs-up: freeze the drag but keep the button held.
            return;
        }
        resetDragState();
    }

    function resetRecenterState() {
        if (recenterRef.current.phase === 'idle') return;
        recenterRef.current = { phase: 'idle', startedAt: 0 };
        setRecenterHoldState(current => current === null ? current : null);
    }

    function updateRecenter(
        pointerMode: AppConfig['pointerMode'] | undefined,
        stableRight: string,
        timestampMs: number,
    ) {
        if (!pointerMode?.enabled) {
            resetRecenterState();
            return;
        }
        const state = recenterRef.current;
        const holding = stableRight === 'Thumb_Down';
        if (state.phase === 'idle') {
            if (!holding) return;
            state.phase = 'holding';
            state.startedAt = timestampMs;
            setRecenterHoldState({ progress: 0, done: false });
            console.info('[GestureDesk] recenter hold started', JSON.stringify({ holdMs: RECENTER_HOLD_MS }));
        }

        if (state.phase === 'holding') {
            if (!holding) {
                resetRecenterState();
                console.info('[GestureDesk] recenter hold cancelled');
                return;
            }
            const elapsed = timestampMs - state.startedAt;
            if (elapsed >= RECENTER_HOLD_MS) {
                state.phase = 'done';
                window.gestureApi.pointerRecenter();
                pointerSessionRef.current = null;
                lastPointerSeenRef.current = 0;
                setPointerRunning(false);
                setRecenterHoldState({ progress: 1, done: true });
                console.info('[GestureDesk] pointer recentered after Thumb_Down hold', JSON.stringify({
                    elapsedMs: Math.round(elapsed),
                    holdMs: RECENTER_HOLD_MS,
                }));
                return;
            }
            const progress = Math.max(0, Math.min(1, elapsed / RECENTER_HOLD_MS));
            setRecenterHoldState(current => current && !current.done && Math.abs(current.progress - progress) < 0.03
                ? current
                : { progress, done: false });
            return;
        }

        if (!holding) {
            resetRecenterState();
            console.info('[GestureDesk] recenter gesture released');
        }
    }

    function endPointerSession() {
        lastPointerSeenRef.current = 0;
        resetThumbClickState();
        resetRightClickState();
        resetDragState();
        resetRecenterState();
        if (pointerSessionRef.current) {
            const action = pointerSessionRef.current.action;
            pointerSessionRef.current = null;
            window.gestureApi.pointerEnd();
            console.info('[GestureDesk] pointer session end', action);
        }
        setPointerRunning(false);
    }

    function processPointerAction(action: 'mouse_move' | 'mouse_scroll', landmarks: Landmark[], timestampMs: number) {
        const center = computePalmCenter(landmarks);
        const previous = pointerSessionRef.current;
        const tuning = configRef.current?.pointerMode.tuning ?? DEFAULT_POINTER_TUNING;
        const cameraWidth = tempCanvas?.width || 640;
        const cameraHeight = tempCanvas?.height || 480;
        const pointerDeadzoneX = Math.max(tuning.pointerDeadzone, minimumCameraDeadzone(cameraWidth));
        const pointerDeadzoneY = Math.max(tuning.pointerDeadzone, minimumCameraDeadzone(cameraHeight));
        const scrollDeadzoneY = Math.max(tuning.scrollDeadzone, minimumCameraDeadzone(cameraHeight));

        // Start a new relative-motion session after a pause, action change, or
        // pointer-mode re-entry. The first sample only seeds both filters and
        // the main-process virtual cursor; no movement is emitted for it.
        if (!previous || previous.action !== action
            || timestampMs - previous.timestampMs > POINTER_RESET_GAP_MS) {
            window.gestureApi.pointerStart();
            const filterX = new OneEuroFilter({
                minCutoff: tuning.minCutoff,
                beta: tuning.beta,
                dCutoff: tuning.dCutoff,
            });
            const filterY = new OneEuroFilter({
                minCutoff: tuning.minCutoff,
                beta: tuning.beta,
                dCutoff: tuning.dCutoff,
            });
            filterX.filter(center.x, timestampMs);
            filterY.filter(center.y, timestampMs);
            pointerSessionRef.current = {
                action,
                filterX,
                filterY,
                lastX: center.x,
                lastY: center.y,
                timestampMs,
            };
            setPointerRunning(true);
            console.info('[GestureDesk] pointer session start', JSON.stringify({
                action,
                control: 'palm_center',
                filter: 'one_euro',
                minCutoff: tuning.minCutoff,
                beta: tuning.beta,
                dCutoff: tuning.dCutoff,
                gain: action === 'mouse_move' ? tuning.pointerGain : tuning.scrollGain,
                deadzone: action === 'mouse_move' ? tuning.pointerDeadzone : tuning.scrollDeadzone,
                cameraWidth,
                cameraHeight,
                effectiveDeadzoneX: action === 'mouse_move' ? pointerDeadzoneX : null,
                effectiveDeadzoneY: action === 'mouse_move' ? pointerDeadzoneY : scrollDeadzoneY,
            }));
            return;
        }

        const filteredX = previous.filterX.filter(center.x, timestampMs);
        const filteredY = previous.filterY.filter(center.y, timestampMs);
        const deltaX = filteredX - previous.lastX;
        const deltaY = filteredY - previous.lastY;
        previous.timestampMs = timestampMs;

        if (action === 'mouse_move') {
            const moveX = Math.abs(deltaX) > pointerDeadzoneX ? deltaX : 0;
            const moveY = Math.abs(deltaY) > pointerDeadzoneY ? deltaY : 0;
            if (moveX === 0 && moveY === 0) return;

            // The camera uses normalized coordinates; convert once to screen pixels.
            // The main process keeps a floating-point absolute cursor and rounds
            // only when calling robot.moveMouse, so sub-pixel steps accumulate.
            window.gestureApi.pointer('mouse_move', -moveX * tuning.pointerGain, moveY * tuning.pointerGain);
            previous.lastX = filteredX;
            previous.lastY = filteredY;
        } else {
            // Vertical-only scrolling from the filtered palm center. Fingertip
            // flex, horizontal drift and tiny frame jitter no longer drive the
            // wheel. The main process accumulates fractional wheel units.
            const scrollY = Math.abs(deltaY) > scrollDeadzoneY ? deltaY : 0;
            if (scrollY === 0) return;
            // Phone-style natural scroll: hand up (deltaY < 0) -> negative
            // wheel units (wheel down) to browse content below.
            window.gestureApi.pointer('mouse_scroll', 0, scrollWheelUnitsFromPalmDelta(scrollY, tuning.scrollGain));
            previous.lastX = filteredX;
            previous.lastY = filteredY;
        }
    }

    function handleStableEntry(nextStable: { left: string; right: string }) {
        const pointerMode = configRef.current?.pointerMode;
        if (pointerMode && isClutchActive(pointerMode, nextStable.left, nextStable.right)) {
            // The movement-hand fist is reserved for Clutch while Pointer Mode
            // is active, so it must not also fire an ordinary shortcut mapping.
            console.info('[GestureDesk] clutch gesture consumed by pointer mode');
            return;
        }
        if (pointerMode && isRightClickGesture(pointerMode, nextStable.right)) {
            // Right-hand Victory is consumed by the pointer right-click state
            // machine while Pointer Mode is enabled.
            console.info('[GestureDesk] right click gesture consumed by pointer mode');
            return;
        }
        if (pointerMode && isDragGesture(pointerMode, nextStable.right)) {
            // Right-hand Thumb_Up is the press-and-move drag gesture while
            // Pointer Mode is active, not an ordinary shortcut.
            console.info('[GestureDesk] drag gesture consumed by pointer mode');
            return;
        }
        if (pointerMode && isRecenterGesture(pointerMode, nextStable.right)) {
            console.info('[GestureDesk] recenter gesture consumed by pointer mode');
            return;
        }
        if (pointerMode && isRightPalmScrollGesture(pointerMode, nextStable.right)) {
            console.info('[GestureDesk] right palm scroll gesture consumed by pointer mode');
            return;
        }
        const mapping = activeMapping(configRef.current, foregroundRef.current, nextStable.left, nextStable.right);
        if (!mapping || isPointerAction(mapping.action)) return;
        const now = Date.now();
        if (now - lastTriggerTimeRef.current < TRIGGER_COOLDOWN_MS) {
            console.info('[GestureDesk] trigger suppressed by cooldown', mapping.action);
            return;
        }
        lastTriggerTimeRef.current = now;
        window.gestureApi.triggerAction(mapping.action, mapping.shortcut);
        console.info(`[GestureDesk] trigger action=${mapping.action} L=${nextStable.left || 'None'} R=${nextStable.right || 'None'}`);
    }

    function processResult(result: GestureRecognizerResult, timestampMs: number) {
        frameCountRef.current += 1;

        const handsBySide: Partial<Record<HandSide, { observation: HandObservation; landmarks: Landmark[] }>> = {};
        const { landmarks, handedness, gestures } = result;

        gestures.forEach((categories, index) => {
            const handednessCategory = handedness[index]?.[0];
            if (!handednessCategory || (handednessCategory.score ?? 0) < MIN_HANDEDNESS_SCORE) return;
            const rawSide = handednessCategory.categoryName;
            if (rawSide !== 'Left' && rawSide !== 'Right') return;
            const side: HandSide = rawSide === 'Left' ? 'left' : 'right';
            if (handsBySide[side]) return;

            let bestName = 'None';
            let bestScore = 0;
            let secondScore = 0;
            for (const category of categories) {
                const score = category.score ?? 0;
                if (score > bestScore) {
                    secondScore = bestScore;
                    bestScore = score;
                    bestName = category.categoryName;
                } else if (score > secondScore) {
                    secondScore = score;
                }
            }
            handsBySide[side] = {
                observation: { label: bestName, score: bestScore, margin: Math.max(0, bestScore - secondScore) },
                landmarks: landmarks[index] ?? [],
            };
        });

        const stabilizers = stabilizersRef.current!;
        const leftUpdate = stabilizers.left.update(handsBySide.left?.observation ?? null);
        const rightUpdate = stabilizers.right.update(handsBySide.right?.observation ?? null);
        const anyStableChanged = leftUpdate.changed || rightUpdate.changed;
        const nextStable = {
            left: leftUpdate.snapshot.stableLabel,
            right: rightUpdate.snapshot.stableLabel,
        };
        const pairChanged = nextStable.left !== stableRef.current.left || nextStable.right !== stableRef.current.right;

        if (pairChanged) {
            stableRef.current = nextStable;
            setStable(nextStable);
            console.info(`[GestureDesk] stable L=${nextStable.left || 'None'} R=${nextStable.right || 'None'}`);
            handleStableEntry(nextStable);
        }

        if (anyStableChanged || timestampMs - lastDebugUiRef.current >= DEBUG_UI_INTERVAL_MS) {
            lastDebugUiRef.current = timestampMs;
            setDebug({
                left: leftUpdate.snapshot,
                right: rightUpdate.snapshot,
                frameCount: frameCountRef.current,
            });
        }

        const pointerMode = configRef.current?.pointerMode;
        const rightLandmarks = handsBySide.right?.landmarks;
        const rightThumbMetrics = pointerMode?.enabled
            && pointerMode.moveHand === 'right'
            && rightLandmarks
            && rightLandmarks.length >= 21
            ? measureThumbClick(rightLandmarks)
            : null;

        if (timestampMs - lastTelemetryRef.current >= TELEMETRY_INTERVAL_MS) {
            lastTelemetryRef.current = timestampMs;
            console.info('[GestureDesk] telemetry', JSON.stringify({
                frame: frameCountRef.current,
                foreground: foregroundRef.current,
                L: {
                    raw: leftUpdate.snapshot.rawLabel,
                    score: Number(leftUpdate.snapshot.rawScore.toFixed(3)),
                    margin: Number(leftUpdate.snapshot.rawMargin.toFixed(3)),
                    stable: leftUpdate.snapshot.stableLabel,
                },
                R: {
                    raw: rightUpdate.snapshot.rawLabel,
                    score: Number(rightUpdate.snapshot.rawScore.toFixed(3)),
                    margin: Number(rightUpdate.snapshot.rawMargin.toFixed(3)),
                    stable: rightUpdate.snapshot.stableLabel,
                    ...(rightThumbMetrics ? {
                        thumbReach: Number(rightThumbMetrics.thumbReach.toFixed(3)),
                        indexReach: Number(rightThumbMetrics.indexReach.toFixed(3)),
                        indexExtended: rightThumbMetrics.indexExtended,
                    } : {}),
                },
            }));
        }

        if (!pointerMode?.enabled) {
            resetRightClickState();
            endPointerSession();
            return;
        }
        if (rightClickRef.current.phase !== 'idle') {
            // Victory right-click owns the anchor and freezes all other pointer
            // actions until the gesture is released.
            updateRightClick(pointerMode, rightUpdate.snapshot, nextStable.right, timestampMs);
            return;
        }
        if (dragRef.current.phase !== 'idle') {
            // The drag state machine owns pointer motion and the pressed
            // left button until Thumb_Up is released or fails safely.
            updateDrag(pointerMode, rightUpdate.snapshot, nextStable.right, timestampMs, rightLandmarks);
            if ((dragRef.current.phase as DragPhase) !== 'idle') return;
        }
        if (recenterRef.current.phase !== 'idle') {
            updateRecenter(pointerMode, nextStable.right, timestampMs);
            return;
        }

        updateThumbClick(rightThumbMetrics, pointerMode, nextStable.right, timestampMs);
        if (thumbClickRef.current.phase !== 'idle') {
            // The pointer is anchored in the main process while the thumb is
            // abducted. Do not run pointer movement, scrolling, Clutch or end
            // the session during this short click window.
            return;
        }
        if (isClutchActive(pointerMode, nextStable.left, nextStable.right)) {
            // Freeze the virtual cursor and end the session. Moving the
            // clenched hand now has no effect; a fresh Pointing_Up will
            // re-anchor the virtual cursor at the current real position.
            resetRightClickState();
            endPointerSession();
            return;
        }

        updateRightClick(pointerMode, rightUpdate.snapshot, nextStable.right, timestampMs);
        if (rightClickRef.current.phase !== 'idle') return;

        updateDrag(pointerMode, rightUpdate.snapshot, nextStable.right, timestampMs, rightLandmarks);
        if (dragRef.current.phase !== 'idle') return;

        updateRecenter(pointerMode, nextStable.right, timestampMs);
        if (recenterRef.current.phase !== 'idle') return;

        if (isRightPalmScrollGesture(pointerMode, nextStable.right)) {
            lastPointerSeenRef.current = timestampMs;
            if (!rightLandmarks || rightLandmarks.length < 21) return;
            processPointerAction('mouse_scroll', rightLandmarks, timestampMs);
            return;
        }

        const pointerAction = getStablePointerAction(pointerMode, nextStable.left, nextStable.right);
        if (pointerAction) {
            lastPointerSeenRef.current = timestampMs;
            // Use the stabilized gesture rather than the per-frame raw label.
            // One noisy raw frame must not tear down a healthy pointer session.
            const pointingRight = nextStable.right === 'Pointing_Up';
            const activeLandmarks = (pointingRight ? handsBySide.right : handsBySide.left)?.landmarks;
            if (!activeLandmarks || activeLandmarks.length < 21) {
                // Stable gesture is still held, landmarks are missing for this
                // frame: hold the cursor and keep the session for a moment.
                return;
            }
            processPointerAction(pointerAction, activeLandmarks, timestampMs);
            return;
        }

        // Both hands pointing, neither pointing, or the pointing hand is not
        // assigned to an action. Allow a short tracking gap to resume the same
        // session, but end immediately when both hands intentionally point up.
        const anyStablePointing = nextStable.left === 'Pointing_Up' || nextStable.right === 'Pointing_Up';
        if (!anyStablePointing
            && pointerSessionRef.current
            && lastPointerSeenRef.current > 0
            && timestampMs - lastPointerSeenRef.current <= POINTER_SESSION_GRACE_MS) {
            return;
        }
        endPointerSession();
    }

    if (!config) {
        return (
            <div className="camera-page">
                <div className="camera-loading">{t('cameraLoading')}</div>
            </div>
        );
    }

    const displayedIssue = issue ?? (isTimedOut ? {
        titleKey: 'cameraTimeoutTitle' as TranslationKey,
        detailKey: 'cameraTimeoutDetail' as TranslationKey,
    } : null);
    const activeProfile = resolveActiveProfile(config, foreground);
    const activeProfileName = activeProfile.id === GLOBAL_PROFILE_ID ? t('globalProfile') : activeProfile.name;
    const clutchActive = isClutchActive(config.pointerMode, stable.left, stable.right);
    const pointerStatusKey: TranslationKey = !config.pointerMode.enabled
        ? 'pointerStatusOff'
        : (dragActive
            ? 'pointerStatusDragging'
            : (pointerClickLocked
            ? 'pointerStatusClicking'
            : (clutchActive
                ? 'pointerStatusClutched'
                : (pointerActive ? 'pointerStatusMoving' : 'pointerStatusArmed'))));
    const pointerStatusLabel = recenterHoldState
        ? (recenterHoldState.done
            ? t('pointerStatusRecentered')
            : t('pointerStatusRecenterHold', {
                seconds: Math.max(0, (1 - recenterHoldState.progress) * (RECENTER_HOLD_MS / 1000)).toFixed(1),
            }))
        : thumbHoldState
            ? (thumbHoldState.fired
                ? t('pointerStatusDoubleClicked')
                : t('pointerStatusClickHold', {
                    seconds: Math.max(0, (1 - thumbHoldState.progress) * 3).toFixed(1),
                }))
            : t(pointerStatusKey);
    const pointerStatusClass = !config.pointerMode.enabled
        ? 'pointer-status-off'
        : (recenterHoldState
            ? (recenterHoldState.done ? 'pointer-status-recentered' : 'pointer-status-recenterhold')
            : (thumbHoldState
            ? (thumbHoldState.fired ? 'pointer-status-doublefired' : 'pointer-status-clickhold')
            : (dragActive
                ? 'pointer-status-dragging'
                : (pointerClickLocked
                ? 'pointer-status-clicking'
                : (clutchActive
                    ? 'pointer-status-clutched'
                    : (pointerActive ? 'pointer-status-moving' : 'pointer-status-armed'))))));

    return (
        <div className="camera-page">
            {displayedIssue ? (
                <div className="camera-error-overlay">
                    <div className="camera-error-card">
                        <div className="camera-error-icon">!</div>
                        <h2>{t(displayedIssue.titleKey)}</h2>
                        <p>{displayedIssue.detailKey ? t(displayedIssue.detailKey) : displayedIssue.detail}</p>
                        <button type="button" className="btn btn-primary" onClick={() => window.location.reload()}>
                            {t('reload')}
                        </button>
                    </div>
                </div>
            ) : (
                <>
                    {selectedDeviceId && (
                        <Webcam
                            ref={webcamRef}
                            className="camera-video"
                            videoConstraints={{
                                deviceId: selectedDeviceId,
                                // 640×480@30 is the measured sweet spot. A
                                // 1280×720 stream was real (30fps) but MediaPipe
                                // throughput halved (13.5 -> 6 fps), so it is not
                                // the default yet.
                                width: { ideal: 640 },
                                height: { ideal: 480 },
                                frameRate: { ideal: 30 },
                            }}
                            onUserMedia={() => {
                                console.info('[GestureDesk] camera stream ready');
                                const track = webcamRef.current?.stream?.getVideoTracks()[0];
                                if (track) {
                                    const settings = track.getSettings?.();
                                    const capabilities = track.getCapabilities?.();
                                    console.info('[GestureDesk] camera track', JSON.stringify({
                                        label: track.label,
                                        settings,
                                        capabilities,
                                    }));
                                    if (settings?.width && settings?.height) {
                                        setCameraResolution(`${settings.width}×${settings.height}`);
                                    }
                                }
                                setVideo(webcamRef.current!.video);
                            }}
                            onUserMediaError={(error) => {
                                console.error('[GestureDesk] camera error', getErrorDetail(error));
                                setIssue(describeCameraError(error));
                            }}
                        />
                    )}
                    <canvas ref={canvasRef} className="camera-canvas" width={850} height={600} />

                    {!hasFrame && (
                        <div className="camera-loading">
                            <div className="spinner" />
                            <span>{t('cameraLoading')}</span>
                        </div>
                    )}

                    <div className="camera-topbar">
                        <div className="camera-top-left">
                            <div className="camera-pill">
                                <span className="live-dot" />
                                {t('cameraWindow')}
                            </div>
                            <div className={`camera-pill pointer-status ${pointerStatusClass}`}>
                                {pointerStatusLabel}
                                {((thumbHoldState && !thumbHoldState.fired)
                                    || (recenterHoldState && !recenterHoldState.done)) && (
                                    <span className="pointer-hold-progress" aria-hidden="true">
                                        <span style={{
                                            width: `${Math.round((recenterHoldState?.progress
                                                ?? thumbHoldState?.progress
                                                ?? 0) * 100)}%`,
                                        }} />
                                    </span>
                                )}
                            </div>
                        </div>
                        <div className="camera-top-actions">
                            <button
                                type="button"
                                className={`skeleton-toggle ${showSkeleton ? 'skeleton-toggle-on' : ''}`}
                                aria-pressed={showSkeleton}
                                onClick={() => setShowSkeleton(value => !value)}
                            >
                                {showSkeleton ? t('skeletonOn') : t('skeletonOff')}
                            </button>
                            <div className="camera-pill subtle">
                                {t('activeProfile')}: {activeProfileName}
                            </div>
                            <button type="button" className="camera-close-button" onClick={() => window.gestureApi.closeCamera()}>
                                {t('closeCamera')}
                            </button>
                        </div>
                    </div>

                    <div className="camera-stable-labels">
                        {stable.left && <div className="stable-chip left">L · {stable.left}</div>}
                        {stable.right && <div className="stable-chip right">R · {stable.right}</div>}
                    </div>

                    {config.settings.showDebug && debug && (
                        <div className="debug-panel">
                            <div className="debug-title">
                                {t('debugTitle')} · {t('debugFrame')} {debug.frameCount}
                                {cameraResolution ? ` · ${t('cameraResolution')} ${cameraResolution}` : ''}
                            </div>
                            <div>{t('debugLeft')} · {formatSnapshot(debug.left, t)}</div>
                            <div>{t('debugRight')} · {formatSnapshot(debug.right, t)}</div>
                            <div className="debug-rule">{t('debugRule')}</div>
                            <div className="debug-match">
                                {t('debugMatched')}: L={stable.left || t('noGesture')} / R={stable.right || t('noGesture')}
                            </div>
                        </div>
                    )}

                    <div className="camera-bottom">
                        <label className="camera-select-label" htmlFor="camera-device">{t('cameraDevice')}</label>
                        <select
                            id="camera-device"
                            className="camera-select"
                            value={selectedDeviceId}
                            onChange={event => handleDeviceChange(event.target.value)}
                        >
                            {devices.map(device => (
                                <option key={device.deviceId} value={device.deviceId}>
                                    {device.label || device.deviceId}
                                </option>
                            ))}
                        </select>
                    </div>
                </>
            )}
        </div>
    );
}

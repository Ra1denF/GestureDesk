import type { GestureRecognizerResult, Landmark } from '@mediapipe/tasks-vision';

const FINGER_CHAINS: number[][] = [
    [0, 1, 2, 3, 4],       // thumb
    [0, 5, 6, 7, 8],       // index
    [0, 9, 10, 11, 12],    // middle
    [0, 13, 14, 15, 16],   // ring
    [0, 17, 18, 19, 20],   // pinky
];

const PALM_CHAINS: number[][] = [
    [5, 9, 13, 17],
    [0, 5],
    [0, 17],
];

const FINGER_TIPS = new Set([4, 8, 12, 16, 20]);

const COLORS = {
    left: '#5df2a2',
    right: '#4cd8ff',
};

function point(landmark: Landmark, width: number, height: number): [number, number] {
    return [landmark.x * width, landmark.y * height];
}

function drawHand(
    ctx: CanvasRenderingContext2D,
    landmarks: Landmark[],
    width: number,
    height: number,
    color: string,
) {
    if (!landmarks || landmarks.length < 21) return;
    const base = Math.max(2.4, Math.min(width, height) * 0.007);

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.shadowColor = color;
    ctx.shadowBlur = base * 2.2;

    // A subtle palm fill makes the hand silhouette easier to read on busy backgrounds.
    ctx.beginPath();
    const palmOrder = [0, 5, 9, 13, 17];
    palmOrder.forEach((index, order) => {
        const [x, y] = point(landmarks[index], width, height);
        if (order === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
    });
    ctx.closePath();
    ctx.fillStyle = `${color}24`;
    ctx.fill();

    // Dark under-stroke plus a colored stroke stays visible on both bright and dark scenes.
    for (const pass of ['under', 'color'] as const) {
        ctx.strokeStyle = pass === 'under' ? 'rgba(3, 10, 22, 0.58)' : color;
        ctx.lineWidth = pass === 'under' ? base * 2.5 : base;
        ctx.globalAlpha = pass === 'under' ? 0.9 : 0.95;

        for (const chain of [...PALM_CHAINS, ...FINGER_CHAINS]) {
            ctx.beginPath();
            chain.forEach((index, order) => {
                const [x, y] = point(landmarks[index], width, height);
                if (order === 0) ctx.moveTo(x, y);
                else ctx.lineTo(x, y);
            });
            ctx.stroke();
        }
    }

    ctx.globalAlpha = 1;
    ctx.shadowBlur = base * 1.7;
    landmarks.forEach((landmark, index) => {
        if (index > 20) return;
        const [x, y] = point(landmark, width, height);
        const radius = FINGER_TIPS.has(index) ? base * 1.45 : base * 1.05;

        ctx.beginPath();
        ctx.fillStyle = 'rgba(5, 12, 24, 0.72)';
        ctx.arc(x, y, radius + base * 0.72, 0, Math.PI * 2);
        ctx.fill();

        ctx.beginPath();
        ctx.fillStyle = FINGER_TIPS.has(index) ? '#ffffff' : color;
        ctx.arc(x, y, radius, 0, Math.PI * 2);
        ctx.fill();
    });

    ctx.restore();
}

/**
 * Draw all MediaPipe hand skeletons on the camera overlay canvas. Coordinates
 * are normalized by MediaPipe, so the canvas only has to share the video's
 * intrinsic width/height. Mirroring is applied by CSS on both elements.
 */
export function drawSkeletons(
    ctx: CanvasRenderingContext2D,
    result: GestureRecognizerResult,
    width: number,
    height: number,
    minimumHandednessScore = 0.70,
) {
    ctx.clearRect(0, 0, width, height);
    result.landmarks.forEach((landmarks, index) => {
        const handedness = result.handedness[index]?.[0];
        if (!handedness || (handedness.score ?? 0) < minimumHandednessScore) return;
        const color = handedness.categoryName === 'Left' ? COLORS.left : COLORS.right;
        drawHand(ctx, landmarks, width, height, color);
    });
}

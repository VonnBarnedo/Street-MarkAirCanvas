/**
 * handTracking.js
 * Stage 2: Initializes MediaPipe Hand Landmarker (@mediapipe/tasks-vision),
 * runs per-frame detection on the live video feed, and renders the 21 hand landmarks.
 */

const MEDIAPIPE_VISION_URL =
  'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/vision_bundle.mjs';
const MEDIAPIPE_WASM_ROOT =
  'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm';
const HAND_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

// Standard 21-landmark MediaPipe hand skeleton connections
export const HAND_CONNECTIONS = [
  [0, 1], [1, 2], [2, 3], [3, 4],       // Thumb
  [0, 5], [5, 6], [6, 7], [7, 8],       // Index
  [5, 9], [9, 10], [10, 11], [11, 12],  // Middle
  [9, 13], [13, 14], [14, 15], [15, 16],// Ring
  [13, 17], [17, 18], [18, 19], [19, 20],// Pinky
  [0, 17],                               // Palm base
];

export class HandTracker {
  constructor() {
    this.handLandmarker = null;
    this.isReady = false;
    this.isInitializing = false;
    this.lastVideoTime = -1;
  }

  /**
   * Load MediaPipe Tasks Vision WASM and HandLandmarker model.
   */
  async init() {
    if (this.isReady) return;
    if (this.isInitializing) return;

    this.isInitializing = true;
    try {
      const visionModule = await import(MEDIAPIPE_VISION_URL);
      const { FilesetResolver, HandLandmarker } = visionModule;

      const fileset = await FilesetResolver.forVisionTasks(MEDIAPIPE_WASM_ROOT);

      try {
        this.handLandmarker = await HandLandmarker.createFromOptions(fileset, {
          baseOptions: {
            modelAssetPath: HAND_MODEL_URL,
            delegate: 'GPU',
          },
          runningMode: 'VIDEO',
          numHands: 1,
          minHandDetectionConfidence: 0.6,
          minHandPresenceConfidence: 0.6,
          minTrackingConfidence: 0.6,
        });
      } catch (_gpuErr) {
        // Automatic fallback to CPU if WebGL/GPU delegate is unavailable
        this.handLandmarker = await HandLandmarker.createFromOptions(fileset, {
          baseOptions: {
            modelAssetPath: HAND_MODEL_URL,
            delegate: 'CPU',
          },
          runningMode: 'VIDEO',
          numHands: 1,
          minHandDetectionConfidence: 0.6,
          minHandPresenceConfidence: 0.6,
          minTrackingConfidence: 0.6,
        });
      }

      this.isReady = true;
    } catch (err) {
      throw new Error(
        `Failed to load MediaPipe Hand Landmarker. Check your internet connection. (${err.message})`
      );
    } finally {
      this.isInitializing = false;
    }
  }

  /**
   * Detect hand landmarks (2D normalized + 3D world metric) for the current video frame.
   * @param {HTMLVideoElement} video
   * @param {number} timestampMs
   * @returns {{landmarks: Array<{x:number,y:number,z:number}>|null, worldLandmarks: Array<{x:number,y:number,z:number}>|null, handedness: string|null, latencyMs: number}|null}
   */
  detect(video, timestampMs) {
    if (!this.isReady || !this.handLandmarker || video.readyState < 2) {
      return { landmarks: null, worldLandmarks: null, handedness: null, latencyMs: 0 };
    }

    if (video.currentTime === this.lastVideoTime) {
      return null; // Frame unchanged
    }
    this.lastVideoTime = video.currentTime;

    const start = performance.now();
    const result = this.handLandmarker.detectForVideo(video, timestampMs);
    const latencyMs = performance.now() - start;

    const landmarks = result.landmarks?.[0] || null;
    const worldLandmarks = result.worldLandmarks?.[0] || null;
    const handedness = result.handednesses?.[0]?.[0]?.categoryName || null;

    return { landmarks, worldLandmarks, handedness, latencyMs };
  }

  /**
   * Draw the 21 landmarks, skeleton connections, and active cursor highlight.
   * @param {CanvasRenderingContext2D} ctx
   * @param {Array<{x:number,y:number,z:number}>|null} landmarks
   * @param {object} options
   */
  drawOverlay(ctx, landmarks, options = {}) {
    const {
      mirrored = true,
      showLandmarks = true,
      gesture = 'NONE',
      cursorPoint = null,
      brushColor = '#F59E0B',
      brushSize = 6,
    } = options;

    const width = ctx.canvas.width;
    const height = ctx.canvas.height;
    ctx.clearRect(0, 0, width, height);

    if (!landmarks) return;

    const mapX = (nx) => (mirrored ? (1 - nx) * width : nx * width);
    const mapY = (ny) => ny * height;

    if (showLandmarks) {
      // Draw skeleton bones
      ctx.save();
      ctx.lineWidth = Math.max(2, width * 0.0028);
      ctx.strokeStyle = 'rgba(29, 78, 216, 0.9)'; // Municipal blue
      ctx.lineCap = 'round';

      ctx.beginPath();
      for (const [startIdx, endIdx] of HAND_CONNECTIONS) {
        const a = landmarks[startIdx];
        const b = landmarks[endIdx];
        ctx.moveTo(mapX(a.x), mapY(a.y));
        ctx.lineTo(mapX(b.x), mapY(b.y));
      }
      ctx.stroke();

      // Draw all 21 landmark nodes
      for (let i = 0; i < landmarks.length; i++) {
        const pt = landmarks[i];
        const x = mapX(pt.x);
        const y = mapY(pt.y);
        const isKeyTip = i === 8 || (i === 12 && gesture === 'PEACE');

        ctx.beginPath();
        ctx.arc(x, y, isKeyTip ? 7 : 4.5, 0, Math.PI * 2);
        ctx.fillStyle = isKeyTip ? '#F59E0B' : '#FFFFFF';
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = '#0F172A';
        ctx.stroke();
      }
      ctx.restore();
    }

    // Draw prominent AirCanvas annotation cursor when drawing (POINTING) or hovering (PEACE)
    if (cursorPoint && (gesture === 'POINTING' || gesture === 'PEACE')) {
      const isDrawing = gesture === 'POINTING';
      ctx.save();
      ctx.beginPath();
      ctx.arc(
        cursorPoint.x,
        cursorPoint.y,
        isDrawing ? Math.max(8, brushSize + 4) : 11,
        0,
        Math.PI * 2
      );
      ctx.fillStyle = isDrawing ? brushColor : 'rgba(255, 255, 255, 0.28)';
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = isDrawing ? '#0F172A' : '#2563EB';
      ctx.stroke();

      // Inner crosshair dot
      ctx.beginPath();
      ctx.arc(cursorPoint.x, cursorPoint.y, 2.5, 0, Math.PI * 2);
      ctx.fillStyle = '#0F172A';
      ctx.fill();
      ctx.restore();
    }
  }
}

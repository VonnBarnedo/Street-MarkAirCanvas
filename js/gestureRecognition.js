/**
 * gestureRecognition.js
 * Stage 3: Rule-based gesture classification from MediaPipe's 21 hand landmarks,
 * using reliable finger-count & orientation geometry (no fragile thumb-index pinch).
 *
 * Supported gestures:
 *  - POINTING    (1 finger: Index)          -> Draw on AirCanvas
 *  - PEACE       (2 fingers: Index+Middle)  -> Move annotation cursor (hover / pen up)
 *  - OPEN_PALM   (4–5 fingers extended)     -> Pause / safe neutral mode
 *  - CLOSED_FIST (All fingers folded)       -> Clear annotations (hold 1.2s)
 *  - THUMBS_UP   (Thumb up, 4 folded)       -> Capture annotated image (hold 1.2s)
 */

export const GESTURES = Object.freeze({
  NONE: 'NONE',
  POINTING: 'POINTING',
  PEACE: 'PEACE',
  OPEN_PALM: 'OPEN_PALM',
  CLOSED_FIST: 'CLOSED_FIST',
  THUMBS_UP: 'THUMBS_UP',
});

export const GESTURE_LABELS = Object.freeze({
  NONE: 'No Gesture',
  POINTING: 'Pointing (Drawing)',
  PEACE: 'Two Fingers (Cursor)',
  OPEN_PALM: 'Open Palm (Paused)',
  CLOSED_FIST: 'Closed Fist',
  THUMBS_UP: 'Thumbs-Up',
});

function distAspect(a, b, aspectRatio = 16 / 9) {
  const dx = (a.x - b.x) * aspectRatio;
  const dy = a.y - b.y;
  return Math.hypot(dx, dy);
}

function dist3D(a, b) {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  const dz = (a.z || 0) - (b.z || 0);
  return Math.hypot(dx, dy, dz);
}

export class GestureRecognizer {
  constructor(options = {}) {
    this.stabilityFrames = options.stabilityFrames ?? 4;

    this.candidateGesture = GESTURES.NONE;
    this.candidateCount = 0;
    this.stabilizedGesture = GESTURES.NONE;
  }

  setStabilityFrames(frames) {
    this.stabilityFrames = Math.max(1, Math.min(12, Number(frames) || 4));
  }

  reset() {
    this.candidateGesture = GESTURES.NONE;
    this.candidateCount = 0;
    this.stabilizedGesture = GESTURES.NONE;
  }

  _dist(lm, i, j, use3D, aspectRatio) {
    return use3D ? dist3D(lm[i], lm[j]) : distAspect(lm[i], lm[j], aspectRatio);
  }

  /**
   * Reliable finger extension check combining wrist distance, MCP distance,
   * and PIP joint straightness.
   */
  _isFingerExtended(lm, tipIdx, pipIdx, mcpIdx, use3D, aspectRatio) {
    const tipToWrist = this._dist(lm, tipIdx, 0, use3D, aspectRatio);
    const pipToWrist = this._dist(lm, pipIdx, 0, use3D, aspectRatio);
    const tipToMcp = this._dist(lm, tipIdx, mcpIdx, use3D, aspectRatio);
    const pipToMcp = this._dist(lm, pipIdx, mcpIdx, use3D, aspectRatio);
    return tipToWrist > pipToWrist * 1.12 && tipToMcp > pipToMcp * 1.15;
  }

  _isFingerFolded(lm, tipIdx, pipIdx, use3D, aspectRatio) {
    const tipToWrist = this._dist(lm, tipIdx, 0, use3D, aspectRatio);
    const pipToWrist = this._dist(lm, pipIdx, 0, use3D, aspectRatio);
    return tipToWrist < pipToWrist * 1.07;
  }

  /**
   * Classify a single frame's 21 landmarks and apply consecutive-frame stabilization.
   * @param {Array<{x:number,y:number,z:number}>|null} landmarks 2D image-space landmarks
   * @param {object} [options]
   * @param {Array<{x:number,y:number,z:number}>|null} [options.worldLandmarks] 3D metric landmarks
   * @param {number} [options.aspectRatio] Video width / height ratio (default 16/9)
   * @returns {{rawGesture: string, stabilizedGesture: string, extendedCount: number|null, fingers: object|null}}
   */
  recognize(landmarks, options = {}) {
    if (!landmarks || landmarks.length < 21) {
      return this._stabilize(GESTURES.NONE, null, null);
    }

    const aspectRatio = options.aspectRatio || 16 / 9;
    const use3D = Boolean(options.worldLandmarks && options.worldLandmarks.length >= 21);
    const geo = use3D ? options.worldLandmarks : landmarks;

    const palmLength = this._dist(geo, 0, 9, use3D, aspectRatio);
    const palmWidth = this._dist(geo, 5, 17, use3D, aspectRatio);
    const palmSize = Math.max(use3D ? 0.04 : 0.05, palmLength, palmWidth);

    const indexExtended = this._isFingerExtended(geo, 8, 6, 5, use3D, aspectRatio);
    const middleExtended = this._isFingerExtended(geo, 12, 10, 9, use3D, aspectRatio);
    const ringExtended = this._isFingerExtended(geo, 16, 14, 13, use3D, aspectRatio);
    const pinkyExtended = this._isFingerExtended(geo, 20, 18, 17, use3D, aspectRatio);

    const indexFolded = this._isFingerFolded(geo, 8, 6, use3D, aspectRatio);
    const middleFolded = this._isFingerFolded(geo, 12, 10, use3D, aspectRatio);
    const ringFolded = this._isFingerFolded(geo, 16, 14, use3D, aspectRatio);
    const pinkyFolded = this._isFingerFolded(geo, 20, 18, use3D, aspectRatio);

    // Thumb check
    const thumbTipToPinkyMcp = this._dist(geo, 4, 17, use3D, aspectRatio);
    const thumbMcpToPinkyMcp = this._dist(geo, 2, 17, use3D, aspectRatio);
    const thumbTipToIndexMcp = this._dist(geo, 4, 5, use3D, aspectRatio);
    const thumbExtended =
      thumbTipToPinkyMcp > thumbMcpToPinkyMcp * 1.2 &&
      thumbTipToIndexMcp > palmSize * 0.44;

    // Upright check in screen space (Y grows downward)
    const imgPalmSize = Math.max(0.05, distAspect(landmarks[0], landmarks[9], aspectRatio));
    const thumbPointingUp =
      thumbExtended && landmarks[4].y < landmarks[2].y - imgPalmSize * 0.14;

    const extendedCount =
      (thumbExtended ? 1 : 0) +
      (indexExtended ? 1 : 0) +
      (middleExtended ? 1 : 0) +
      (ringExtended ? 1 : 0) +
      (pinkyExtended ? 1 : 0);

    const fourFingersFolded = indexFolded && middleFolded && ringFolded && pinkyFolded;

    let rawGesture = GESTURES.NONE;

    if (thumbPointingUp && fourFingersFolded) {
      // Thumbs-Up -> Confirm & capture annotated image
      rawGesture = GESTURES.THUMBS_UP;
    } else if (fourFingersFolded && !thumbExtended) {
      // Closed Fist -> Clear annotations
      rawGesture = GESTURES.CLOSED_FIST;
    } else if (indexExtended && middleExtended && ringFolded && pinkyFolded) {
      // Two Fingers / Peace Sign (✌️) -> Move cursor without drawing
      rawGesture = GESTURES.PEACE;
    } else if (indexExtended && middleFolded && ringFolded && pinkyFolded) {
      // Single Pointing Finger (☝️) -> Draw on AirCanvas (regardless of thumb relaxation)
      rawGesture = GESTURES.POINTING;
    } else if (extendedCount >= 4 && indexExtended && middleExtended && ringExtended) {
      // Open Palm (🖐️) -> Pause / neutral
      rawGesture = GESTURES.OPEN_PALM;
    }

    const fingers = {
      thumb: thumbExtended,
      index: indexExtended,
      middle: middleExtended,
      ring: ringExtended,
      pinky: pinkyExtended,
    };

    return this._stabilize(rawGesture, extendedCount, fingers);
  }

  /**
   * Stabilize gesture transitions across consecutive frames.
   * Switching between POINTING (Draw) and PEACE (Cursor) uses at most 2 frames
   * so pen-down and pen-up feel crisp and immediate.
   */
  _stabilize(rawGesture, extendedCount, fingers) {
    if (rawGesture === this.candidateGesture) {
      this.candidateCount += 1;
    } else {
      this.candidateGesture = rawGesture;
      this.candidateCount = 1;
    }

    const isDrawOrCursor =
      rawGesture === GESTURES.POINTING || rawGesture === GESTURES.PEACE;
    const requiredFrames = isDrawOrCursor
      ? Math.min(2, this.stabilityFrames)
      : this.stabilityFrames;

    if (this.candidateCount >= requiredFrames) {
      this.stabilizedGesture = rawGesture;
    }

    return {
      rawGesture,
      stabilizedGesture: this.stabilizedGesture,
      extendedCount,
      fingers,
    };
  }
}

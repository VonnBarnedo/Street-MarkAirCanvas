/**
 * gestureRecognition.js
 * Stage 3: Rule-based gesture classification from MediaPipe's 21 hand landmarks,
 * paired with consecutive-frame gesture stabilization and pinch hysteresis.
 *
 * Supported gestures (Section 6 of Project Plan):
 *  - POINTING    : Move annotation cursor
 *  - PINCH       : Activate / control drawing
 *  - OPEN_PALM   : Pause / safe hover mode
 *  - CLOSED_FIST : Cancel or clear annotations (hold-to-confirm)
 *  - THUMBS_UP   : Confirm & capture annotated image (hold-to-confirm)
 */

export const GESTURES = Object.freeze({
  NONE: 'NONE',
  POINTING: 'POINTING',
  PINCH: 'PINCH',
  OPEN_PALM: 'OPEN_PALM',
  CLOSED_FIST: 'CLOSED_FIST',
  THUMBS_UP: 'THUMBS_UP',
});

export const GESTURE_LABELS = Object.freeze({
  NONE: 'No Gesture',
  POINTING: 'Pointing Finger',
  PINCH: 'Pinch (Drawing)',
  OPEN_PALM: 'Open Palm (Paused)',
  CLOSED_FIST: 'Closed Fist',
  THUMBS_UP: 'Thumbs-Up',
});

function distance2D(a, b) {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.hypot(dx, dy);
}

export class GestureRecognizer {
  constructor(options = {}) {
    this.stabilityFrames = options.stabilityFrames ?? 4;
    this.pinchThreshold = options.pinchThreshold ?? 0.36;
    this.pinchReleaseDelta = 0.08; // Hysteresis prevents stroke flicker

    this.candidateGesture = GESTURES.NONE;
    this.candidateCount = 0;
    this.stabilizedGesture = GESTURES.NONE;
    this.wasPinching = false;
  }

  setStabilityFrames(frames) {
    this.stabilityFrames = Math.max(1, Math.min(12, Number(frames) || 4));
  }

  setPinchThreshold(threshold) {
    this.pinchThreshold = Math.max(0.2, Math.min(0.6, Number(threshold) || 0.36));
  }

  reset() {
    this.candidateGesture = GESTURES.NONE;
    this.candidateCount = 0;
    this.stabilizedGesture = GESTURES.NONE;
    this.wasPinching = false;
  }

  /**
   * Evaluate whether a non-thumb finger is extended using wrist-relative geometry.
   */
  _isFingerExtended(lm, tipIdx, pipIdx, mcpIdx) {
    const wrist = lm[0];
    const tipDist = distance2D(lm[tipIdx], wrist);
    const pipDist = distance2D(lm[pipIdx], wrist);
    const tipToMcp = distance2D(lm[tipIdx], lm[mcpIdx]);
    const pipToMcp = distance2D(lm[pipIdx], lm[mcpIdx]);
    return tipDist > pipDist * 1.1 && tipToMcp > pipToMcp * 1.1;
  }

  /**
   * Evaluate whether a non-thumb finger is folded.
   */
  _isFingerFolded(lm, tipIdx, pipIdx) {
    const wrist = lm[0];
    const tipDist = distance2D(lm[tipIdx], wrist);
    const pipDist = distance2D(lm[pipIdx], wrist);
    return tipDist < pipDist * 1.06;
  }

  /**
   * Classify a single frame's 21 landmarks and apply consecutive-frame stabilization.
   * @param {Array<{x:number,y:number,z:number}>|null} landmarks
   * @returns {{rawGesture: string, stabilizedGesture: string, pinchRatio: number|null, fingers: object|null}}
   */
  recognize(landmarks) {
    if (!landmarks || landmarks.length < 21) {
      this.wasPinching = false;
      return this._stabilize(GESTURES.NONE, null, null);
    }

    const wrist = landmarks[0];
    const middleMcp = landmarks[9];
    const palmSize = Math.max(0.05, distance2D(wrist, middleMcp));

    // Normalized distance between thumb tip (#4) and index tip (#8)
    const pinchDistance = distance2D(landmarks[4], landmarks[8]);
    const pinchRatio = pinchDistance / palmSize;

    // Finger extension states
    const indexExtended = this._isFingerExtended(landmarks, 8, 6, 5);
    const middleExtended = this._isFingerExtended(landmarks, 12, 10, 9);
    const ringExtended = this._isFingerExtended(landmarks, 16, 14, 13);
    const pinkyExtended = this._isFingerExtended(landmarks, 20, 18, 17);

    const indexFolded = this._isFingerFolded(landmarks, 8, 6);
    const middleFolded = this._isFingerFolded(landmarks, 12, 10);
    const ringFolded = this._isFingerFolded(landmarks, 16, 14);
    const pinkyFolded = this._isFingerFolded(landmarks, 20, 18);

    // Thumb extension check (distance from pinky MCP #17 and index MCP #5)
    const thumbTipToPinkyMcp = distance2D(landmarks[4], landmarks[17]);
    const thumbMcpToPinkyMcp = distance2D(landmarks[2], landmarks[17]);
    const thumbTipToIndexMcp = distance2D(landmarks[4], landmarks[5]);
    const thumbExtended =
      thumbTipToPinkyMcp > thumbMcpToPinkyMcp * 1.2 &&
      thumbTipToIndexMcp > palmSize * 0.42;

    const thumbPointingUp =
      thumbExtended && landmarks[4].y < landmarks[2].y - palmSize * 0.14;

    const extendedCount =
      (thumbExtended ? 1 : 0) +
      (indexExtended ? 1 : 0) +
      (middleExtended ? 1 : 0) +
      (ringExtended ? 1 : 0) +
      (pinkyExtended ? 1 : 0);

    const fourFingersFolded =
      indexFolded && middleFolded && ringFolded && pinkyFolded;

    // Effective pinch threshold with hysteresis
    const activePinchThreshold = this.wasPinching
      ? this.pinchThreshold + this.pinchReleaseDelta
      : this.pinchThreshold;

    // Distinguish pinch from a tight closed fist: in a pinch, index tip is not tucked into palm
    const indexTipToWrist = distance2D(landmarks[8], wrist);
    const indexPipToWrist = distance2D(landmarks[6], wrist);
    const indexNotTucked = indexTipToWrist > indexPipToWrist * 0.96;

    let rawGesture = GESTURES.NONE;

    if (pinchRatio <= activePinchThreshold && indexNotTucked) {
      rawGesture = GESTURES.PINCH;
      this.wasPinching = true;
    } else {
      this.wasPinching = false;

      if (thumbPointingUp && fourFingersFolded) {
        rawGesture = GESTURES.THUMBS_UP;
      } else if (fourFingersFolded && !thumbExtended) {
        rawGesture = GESTURES.CLOSED_FIST;
      } else if (indexExtended && middleFolded && ringFolded && pinkyFolded) {
        rawGesture = GESTURES.POINTING;
      } else if (extendedCount >= 4 && indexExtended && middleExtended && ringExtended) {
        rawGesture = GESTURES.OPEN_PALM;
      }
    }

    const fingers = {
      thumb: thumbExtended,
      index: indexExtended,
      middle: middleExtended,
      ring: ringExtended,
      pinky: pinkyExtended,
    };

    return this._stabilize(rawGesture, pinchRatio, fingers);
  }

  /**
   * Require a gesture to persist for `stabilityFrames` consecutive frames
   * before updating the stabilized output.
   */
  _stabilize(rawGesture, pinchRatio, fingers) {
    if (rawGesture === this.candidateGesture) {
      this.candidateCount += 1;
    } else {
      this.candidateGesture = rawGesture;
      this.candidateCount = 1;
    }

    if (this.candidateCount >= this.stabilityFrames) {
      this.stabilizedGesture = rawGesture;
    }

    return {
      rawGesture,
      stabilizedGesture: this.stabilizedGesture,
      pinchRatio,
      fingers,
    };
  }
}

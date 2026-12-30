/**
 * app.js
 * Main orchestrator for Street-Mark AirCanvas (First Prototype).
 * Connects CameraManager, HandTracker, GestureRecognizer, AirCanvas, and ImageCapture.
 */

import { CameraManager } from './camera.js';
import { HandTracker } from './handTracking.js';
import {
  GestureRecognizer,
  GESTURES,
  GESTURE_LABELS,
} from './gestureRecognition.js';
import { AirCanvas } from './aircanvas.js';
import { captureAnnotatedImage } from './imageCapture.js';
import { requestCurrentLocation } from './gps.js';
import { submitInspectionReport, getBackendMode } from './supabaseClient.js';

const HOLD_DURATION_MS = 1200; // Hold time for Closed Fist (Clear) and Thumbs-Up (Capture)
const ACTION_COOLDOWN_MS = 1800;

// DOM references
const els = {
  viewportWrapper: document.getElementById('viewportWrapper'),
  video: document.getElementById('cameraVideo'),
  drawingCanvas: document.getElementById('drawingCanvas'),
  landmarkCanvas: document.getElementById('landmarkCanvas'),
  placeholder: document.getElementById('viewportPlaceholder'),
  placeholderStartBtn: document.getElementById('placeholderStartBtn'),

  startCameraBtn: document.getElementById('startCameraBtn'),
  stopCameraBtn: document.getElementById('stopCameraBtn'),
  cameraSelect: document.getElementById('cameraSelect'),
  mirrorToggle: document.getElementById('mirrorToggle'),
  landmarksToggle: document.getElementById('landmarksToggle'),
  mouseFallbackToggle: document.getElementById('mouseFallbackToggle'),

  cameraStatusPill: document.getElementById('cameraStatusPill'),
  handStatusPill: document.getElementById('handStatusPill'),
  gestureStatusPill: document.getElementById('gestureStatusPill'),

  hudGestureBanner: document.getElementById('hudGestureBanner'),
  hudModeTag: document.getElementById('hudModeTag'),
  hudGestureName: document.getElementById('hudGestureName'),
  holdProgressContainer: document.getElementById('holdProgressContainer'),
  holdProgressLabel: document.getElementById('holdProgressLabel'),
  holdProgressFill: document.getElementById('holdProgressFill'),
  captureFlash: document.getElementById('captureFlash'),

  swatches: Array.from(document.querySelectorAll('.swatch')),
  brushSizeInput: document.getElementById('brushSizeInput'),
  brushSizeValue: document.getElementById('brushSizeValue'),
  undoBtn: document.getElementById('undoBtn'),
  clearBtn: document.getElementById('clearBtn'),
  captureBtn: document.getElementById('captureBtn'),
  noticeBanner: document.getElementById('noticeBanner'),

  gestureItems: Array.from(document.querySelectorAll('.gesture-item')),

  captureCountBadge: document.getElementById('captureCountBadge'),
  capturePreviewBox: document.getElementById('capturePreviewBox'),
  capturePreviewActions: document.getElementById('capturePreviewActions'),
  downloadLatestBtn: document.getElementById('downloadLatestBtn'),
  openModalBtn: document.getElementById('openModalBtn'),
  captureTray: document.getElementById('captureTray'),

  metricFps: document.getElementById('metricFps'),
  metricLatency: document.getElementById('metricLatency'),
  metricFingers: document.getElementById('metricFingers'),
  metricStrokes: document.getElementById('metricStrokes'),
  stabilityFramesInput: document.getElementById('stabilityFramesInput'),
  stabilityFramesValue: document.getElementById('stabilityFramesValue'),
  smoothingInput: document.getElementById('smoothingInput'),
  smoothingValue: document.getElementById('smoothingValue'),

  previewModal: document.getElementById('previewModal'),
  modalImage: document.getElementById('modalImage'),
  modalMeta: document.getElementById('modalMeta'),
  modalDownloadBtn: document.getElementById('modalDownloadBtn'),
  closeModalBtn: document.getElementById('closeModalBtn'),

  backendModeBadge: document.getElementById('backendModeBadge'),
  reportForm: document.getElementById('inspectionReportForm'),
  hazardCategoryInput: document.getElementById('hazardCategoryInput'),
  severityInput: document.getElementById('severityInput'),
  locationSummaryInput: document.getElementById('locationSummaryInput'),
  inspectorNameInput: document.getElementById('inspectorNameInput'),
  descriptionInput: document.getElementById('descriptionInput'),
  gpsStatusBadge: document.getElementById('gpsStatusBadge'),
  gpsCoordsDisplay: document.getElementById('gpsCoordsDisplay'),
  getGpsBtn: document.getElementById('getGpsBtn'),
  clearGpsBtn: document.getElementById('clearGpsBtn'),
  evidenceIndicator: document.getElementById('evidenceIndicator'),
  submitReportBtn: document.getElementById('submitReportBtn'),
  reportFeedback: document.getElementById('reportFeedback'),
};

// Core modules
const camera = new CameraManager(els.video);
const handTracker = new HandTracker();
const gestureRecognizer = new GestureRecognizer({
  stabilityFrames: Number(els.stabilityFramesInput.value),
});
const airCanvas = new AirCanvas(els.drawingCanvas, handleStrokeCountChange);
const landmarkCtx = els.landmarkCanvas.getContext('2d');

// Runtime state
let animationFrameId = null;
let captures = [];
let selectedCapture = null;
let currentGps = null;

// Hold-to-confirm gesture tracking
let holdState = {
  gesture: null,
  startedAt: 0,
  lastTriggeredAt: 0,
};

// FPS counter
let fpsFrameCount = 0;
let fpsLastTime = performance.now();

// ---------- UI Helper Functions ----------

function setPill(pillEl, state, labelText) {
  pillEl.dataset.state = state;
  const label = pillEl.querySelector('.status-label');
  if (label) label.textContent = labelText;
}

function showNotice(message, type = 'error') {
  els.noticeBanner.textContent = message;
  els.noticeBanner.dataset.type = type;
  els.noticeBanner.hidden = false;
}

function clearNotice() {
  els.noticeBanner.hidden = true;
  els.noticeBanner.textContent = '';
}

function handleStrokeCountChange(count) {
  els.metricStrokes.textContent = String(count);
  els.undoBtn.disabled = count === 0;
  els.clearBtn.disabled = count === 0;
}

function highlightGestureGuide(activeGesture) {
  for (const item of els.gestureItems) {
    item.classList.toggle('active', item.dataset.gesture === activeGesture);
  }
}

function updateHoldBar(visible, label = '', ratio = 0) {
  els.holdProgressContainer.hidden = !visible;
  if (visible) {
    els.holdProgressLabel.textContent = label;
    els.holdProgressFill.style.width = `${Math.min(100, Math.round(ratio * 100))}%`;
  } else {
    els.holdProgressFill.style.width = '0%';
  }
}

function triggerCaptureFlash() {
  els.captureFlash.classList.add('active');
  requestAnimationFrame(() => {
    setTimeout(() => {
      els.captureFlash.classList.remove('active');
    }, 40);
  });
}

function syncCanvasDimensions(width, height) {
  els.viewportWrapper.style.aspectRatio = `${width} / ${height}`;
  els.landmarkCanvas.width = width;
  els.landmarkCanvas.height = height;
  airCanvas.resize(width, height);
}

// ---------- Camera & Tracking Lifecycle ----------

async function populateCameraList() {
  const devices = await camera.listVideoDevices();
  els.cameraSelect.innerHTML = '';

  if (devices.length === 0) {
    const opt = document.createElement('option');
    opt.value = '';
    opt.textContent = 'No cameras found';
    els.cameraSelect.appendChild(opt);
    els.cameraSelect.disabled = true;
    return;
  }

  devices.forEach((device, idx) => {
    const opt = document.createElement('option');
    opt.value = device.deviceId;
    opt.textContent = device.label || `Camera ${idx + 1}`;
    if (device.deviceId === camera.currentDeviceId) {
      opt.selected = true;
    }
    els.cameraSelect.appendChild(opt);
  });
  els.cameraSelect.disabled = false;
}

async function startSession(deviceId = '') {
  clearNotice();
  els.startCameraBtn.disabled = true;
  els.placeholderStartBtn.disabled = true;
  setPill(els.cameraStatusPill, 'loading', 'Camera: Starting...');

  try {
    const { width, height } = await camera.start(deviceId);
    camera.setMirrored(els.mirrorToggle.checked);
    syncCanvasDimensions(width, height);

    els.placeholder.hidden = true;
    els.hudGestureBanner.hidden = false;
    els.stopCameraBtn.disabled = false;
    els.captureBtn.disabled = false;
    setPill(els.cameraStatusPill, 'active', 'Camera: Live');

    await populateCameraList();

    // Initialize MediaPipe Hand Landmarker if not already loaded
    if (!handTracker.isReady) {
      setPill(els.handStatusPill, 'loading', 'Hand: Loading Model...');
      showNotice('Loading MediaPipe Hand Landmarker model (first load takes a few seconds)...', 'info');
      await handTracker.init();
      clearNotice();
    }

    setPill(els.handStatusPill, 'warning', 'Hand: Not Detected');
    gestureRecognizer.reset();
    fpsFrameCount = 0;
    fpsLastTime = performance.now();
    startLoop();
  } catch (err) {
    setPill(els.cameraStatusPill, 'error', 'Camera: Error');
    setPill(els.handStatusPill, 'idle', 'Hand: Waiting');
    showNotice(err.message, 'error');
    els.startCameraBtn.disabled = false;
    els.placeholderStartBtn.disabled = false;
  }
}

function stopSession() {
  if (animationFrameId) {
    cancelAnimationFrame(animationFrameId);
    animationFrameId = null;
  }

  camera.stop();
  airCanvas.endStroke();
  gestureRecognizer.reset();
  landmarkCtx.clearRect(0, 0, els.landmarkCanvas.width, els.landmarkCanvas.height);
  updateHoldBar(false);
  highlightGestureGuide(GESTURES.NONE);

  els.placeholder.hidden = els.mouseFallbackToggle.checked;
  els.hudGestureBanner.hidden = true;
  els.startCameraBtn.disabled = false;
  els.placeholderStartBtn.disabled = false;
  els.stopCameraBtn.disabled = true;
  els.captureBtn.disabled = !els.mouseFallbackToggle.checked;

  setPill(els.cameraStatusPill, 'idle', 'Camera: Off');
  setPill(els.handStatusPill, 'idle', 'Hand: Waiting');
  setPill(els.gestureStatusPill, 'idle', 'Gesture: None');
  els.metricFps.textContent = '0';
  els.metricLatency.textContent = '0 ms';
  els.metricFingers.textContent = '—';
}

// ---------- Per-Frame Detection & AirCanvas Loop ----------

function startLoop() {
  if (animationFrameId) cancelAnimationFrame(animationFrameId);

  const tick = (now) => {
    if (!camera.isActive) return;

    // Update FPS metric every 500ms
    fpsFrameCount += 1;
    if (now - fpsLastTime >= 500) {
      const fps = Math.round((fpsFrameCount * 1000) / (now - fpsLastTime));
      els.metricFps.textContent = String(fps);
      fpsFrameCount = 0;
      fpsLastTime = now;
    }

    const detection = handTracker.detect(els.video, now);
    if (detection) {
      processDetectionFrame(detection, now);
    }

    animationFrameId = requestAnimationFrame(tick);
  };

  animationFrameId = requestAnimationFrame(tick);
}

function processDetectionFrame(detection, now) {
  const { landmarks, worldLandmarks, latencyMs } = detection;
  if (latencyMs > 0) {
    els.metricLatency.textContent = `${latencyMs.toFixed(1)} ms`;
  }

  const aspectRatio =
    els.video.videoWidth && els.video.videoHeight
      ? els.video.videoWidth / els.video.videoHeight
      : 16 / 9;

  const { stabilizedGesture, extendedCount } = gestureRecognizer.recognize(landmarks, {
    worldLandmarks,
    aspectRatio,
  });
  els.metricFingers.textContent = extendedCount !== null ? String(extendedCount) : '—';

  const hasHand = Boolean(landmarks);
  setPill(
    els.handStatusPill,
    hasHand ? 'active' : 'warning',
    hasHand ? 'Hand: Detected' : 'Hand: Not Detected'
  );

  // Map index fingertip (#8) to AirCanvas pixel coordinates
  let cursorPoint = null;
  if (landmarks) {
    const canvasW = els.drawingCanvas.width;
    const canvasH = els.drawingCanvas.height;
    const mirrored = camera.isMirrored;

    const rawX = landmarks[8].x;
    const rawY = landmarks[8].y;
    const px = mirrored ? (1 - rawX) * canvasW : rawX * canvasW;
    const py = rawY * canvasH;

    if (stabilizedGesture === GESTURES.POINTING) {
      // 1 Finger (Pointing) -> Draw on AirCanvas
      cursorPoint = airCanvas.drawPoint(px, py);
    } else {
      // 2 Fingers (Peace) / Open Palm / Other -> Lift pen & hover
      airCanvas.endStroke();
      cursorPoint = { x: px, y: py };
    }
  } else {
    airCanvas.endStroke();
  }

  // Handle hold-to-confirm actions (Closed Fist -> Clear, Thumbs-Up -> Capture)
  handleHoldGestures(stabilizedGesture, now);

  // Update status pills, HUD, and gesture guide
  updateGestureUI(stabilizedGesture);

  // Draw 21 landmarks & cursor overlay
  handTracker.drawOverlay(landmarkCtx, landmarks, {
    mirrored: camera.isMirrored,
    showLandmarks: els.landmarksToggle.checked,
    gesture: stabilizedGesture,
    cursorPoint,
    brushColor: airCanvas.color,
    brushSize: airCanvas.brushSize,
  });
}

function handleHoldGestures(gesture, now) {
  const isHoldGesture =
    gesture === GESTURES.CLOSED_FIST || gesture === GESTURES.THUMBS_UP;

  if (!isHoldGesture) {
    holdState.gesture = null;
    holdState.startedAt = 0;
    updateHoldBar(false);
    return;
  }

  // Respect cooldown after an action just triggered
  if (now - holdState.lastTriggeredAt < ACTION_COOLDOWN_MS) {
    updateHoldBar(false);
    return;
  }

  if (holdState.gesture !== gesture) {
    holdState.gesture = gesture;
    holdState.startedAt = now;
  }

  const elapsed = now - holdState.startedAt;
  const progress = Math.min(1, elapsed / HOLD_DURATION_MS);

  const label =
    gesture === GESTURES.CLOSED_FIST
      ? 'Hold Closed Fist to Clear Canvas...'
      : 'Hold Thumbs-Up to Capture Annotated Image...';
  updateHoldBar(true, label, progress);

  if (elapsed >= HOLD_DURATION_MS) {
    holdState.lastTriggeredAt = now;
    holdState.gesture = null;
    updateHoldBar(false);

    if (gesture === GESTURES.CLOSED_FIST) {
      if (airCanvas.getStrokeCount() > 0) {
        airCanvas.clear();
        showNotice('Canvas cleared via Closed Fist gesture.', 'info');
      }
    } else if (gesture === GESTURES.THUMBS_UP) {
      performCapture('Thumbs-Up gesture');
    }
  }
}

function updateGestureUI(gesture) {
  const label = GESTURE_LABELS[gesture] || 'No Gesture';
  highlightGestureGuide(gesture);

  els.hudGestureName.textContent = label;
  if (gesture === GESTURES.POINTING) {
    setPill(els.gestureStatusPill, 'drawing', `Gesture: ${label}`);
    els.hudModeTag.textContent = 'DRAW';
    els.hudModeTag.dataset.mode = 'DRAW';
  } else if (gesture === GESTURES.PEACE) {
    setPill(els.gestureStatusPill, 'active', `Gesture: ${label}`);
    els.hudModeTag.textContent = 'CURSOR';
    els.hudModeTag.dataset.mode = 'CURSOR';
  } else if (gesture === GESTURES.OPEN_PALM) {
    setPill(els.gestureStatusPill, 'idle', `Gesture: ${label}`);
    els.hudModeTag.textContent = 'PAUSED';
    els.hudModeTag.dataset.mode = 'PAUSED';
  } else if (gesture === GESTURES.CLOSED_FIST || gesture === GESTURES.THUMBS_UP) {
    setPill(els.gestureStatusPill, 'warning', `Gesture: ${label}`);
    els.hudModeTag.textContent = 'ACTION';
    els.hudModeTag.dataset.mode = 'ACTION';
  } else {
    setPill(els.gestureStatusPill, 'idle', 'Gesture: None');
    els.hudModeTag.textContent = 'IDLE';
    els.hudModeTag.dataset.mode = 'IDLE';
  }
}

// ---------- Image Capture & Preview ----------

function performCapture(sourceLabel = 'button') {
  const capture = captureAnnotatedImage({
    video: els.video,
    drawingCanvas: els.drawingCanvas,
    isCameraActive: camera.isActive,
    mirrored: camera.isMirrored,
    strokeCount: airCanvas.getStrokeCount(),
  });

  captures.unshift(capture);
  triggerCaptureFlash();
  selectCapture(capture);
  renderCaptureTray();

  els.captureCountBadge.textContent = `${captures.length} saved`;
  showNotice(`Annotated image captured via ${sourceLabel} (${capture.filename}).`, 'info');
}

function selectCapture(capture) {
  selectedCapture = capture;

  els.capturePreviewBox.innerHTML = '';
  const img = document.createElement('img');
  img.src = capture.dataUrl;
  img.alt = `Captured inspection frame at ${capture.timestamp}`;
  els.capturePreviewBox.appendChild(img);

  els.downloadLatestBtn.href = capture.dataUrl;
  els.downloadLatestBtn.download = capture.filename;
  els.capturePreviewActions.hidden = false;
  updateEvidenceIndicator();
}

function updateEvidenceIndicator() {
  if (selectedCapture) {
    els.evidenceIndicator.dataset.ready = 'true';
    els.evidenceIndicator.innerHTML = `Attached evidence: <strong>${selectedCapture.filename}</strong> (${selectedCapture.strokeCount} stroke${selectedCapture.strokeCount === 1 ? '' : 's'})`;
  } else {
    els.evidenceIndicator.dataset.ready = 'false';
    els.evidenceIndicator.innerHTML =
      'No captured image selected yet. Click <strong>Capture Annotated Image</strong> above first.';
  }
}

// ---------- GPS & Inspection Report Submission (Section 4) ----------

function setGpsUI(state, badgeText, coordsText) {
  els.gpsStatusBadge.dataset.state = state;
  els.gpsStatusBadge.textContent = badgeText;
  els.gpsCoordsDisplay.textContent = coordsText;
  els.clearGpsBtn.hidden = !currentGps;
}

function showReportFeedback(message, type = 'error', includeDashboardLink = false) {
  els.reportFeedback.dataset.type = type;
  els.reportFeedback.hidden = false;
  els.reportFeedback.textContent = message;
  if (includeDashboardLink) {
    const link = document.createElement('a');
    link.href = 'admin/dashboard.html';
    link.textContent = 'Open Admin Dashboard →';
    els.reportFeedback.appendChild(link);
  }
}

function clearReportFeedback() {
  els.reportFeedback.hidden = true;
  els.reportFeedback.textContent = '';
}

async function handleGetGps() {
  clearReportFeedback();
  els.getGpsBtn.disabled = true;
  setGpsUI('loading', 'GPS: Locating...', 'Requesting browser geolocation...');

  try {
    currentGps = await requestCurrentLocation();
    setGpsUI(
      'active',
      `GPS: Attached (±${currentGps.accuracy}m)`,
      `Latitude: ${currentGps.latitude.toFixed(6)} · Longitude: ${currentGps.longitude.toFixed(6)}`
    );
  } catch (err) {
    currentGps = null;
    setGpsUI('error', 'GPS: Unavailable', err.message);
  } finally {
    els.getGpsBtn.disabled = false;
  }
}

function handleClearGps() {
  currentGps = null;
  setGpsUI('idle', 'GPS: Not Attached', 'Latitude: — · Longitude: —');
}

async function handleSubmitReport(event) {
  event.preventDefault();
  clearReportFeedback();

  if (!selectedCapture) {
    showReportFeedback(
      'Please capture an annotated inspection image first before submitting.',
      'error'
    );
    return;
  }

  const hazardCategory = els.hazardCategoryInput.value;
  const severity = els.severityInput.value;

  if (!hazardCategory) {
    showReportFeedback('Please select a hazard category.', 'error');
    els.hazardCategoryInput.focus();
    return;
  }
  if (!severity) {
    showReportFeedback('Please select a severity level.', 'error');
    els.severityInput.focus();
    return;
  }

  const originalLabel = els.submitReportBtn.textContent;
  els.submitReportBtn.disabled = true;
  els.submitReportBtn.textContent = 'Submitting Report...';

  try {
    const result = await submitInspectionReport({
      hazardCategory,
      severity,
      locationSummary: els.locationSummaryInput.value,
      inspectorName: els.inspectorNameInput.value,
      description: els.descriptionInput.value,
      latitude: currentGps ? currentGps.latitude : null,
      longitude: currentGps ? currentGps.longitude : null,
      imageDataUrl: selectedCapture.dataUrl,
      filename: selectedCapture.filename,
    });

    const modeNote =
      result.mode === 'supabase'
        ? 'Uploaded to Supabase Storage & Database.'
        : `Saved in local browser Demo Mode (${result.reportCode}).`;

    showReportFeedback(`Inspection report submitted! ${modeNote}`, 'success', true);

    // Reset text fields for next inspection while keeping Inspector ID convenient
    els.hazardCategoryInput.value = '';
    els.severityInput.value = '';
    els.locationSummaryInput.value = '';
    els.descriptionInput.value = '';
  } catch (err) {
    showReportFeedback(err.message || 'Unable to submit inspection report.', 'error');
  } finally {
    els.submitReportBtn.disabled = false;
    els.submitReportBtn.textContent = originalLabel;
  }
}

function initBackendModeBadge() {
  const mode = getBackendMode();
  if (mode === 'supabase') {
    els.backendModeBadge.textContent = 'Supabase Connected';
    els.backendModeBadge.className = 'badge badge-navy';
  } else {
    els.backendModeBadge.textContent = 'Demo Mode (Local Preview)';
    els.backendModeBadge.className = 'badge badge-amber';
  }
}

function renderCaptureTray() {
  if (captures.length <= 1) {
    els.captureTray.hidden = true;
    return;
  }

  els.captureTray.hidden = false;
  els.captureTray.innerHTML = '';
  captures.forEach((cap) => {
    const thumb = document.createElement('img');
    thumb.src = cap.dataUrl;
    thumb.alt = cap.filename;
    thumb.className = 'tray-thumb' + (cap === selectedCapture ? ' active' : '');
    thumb.addEventListener('click', () => {
      selectCapture(cap);
      renderCaptureTray();
    });
    els.captureTray.appendChild(thumb);
  });
}

function openCaptureModal() {
  if (!selectedCapture) return;
  els.modalImage.src = selectedCapture.dataUrl;
  els.modalMeta.textContent = `${selectedCapture.filename} • ${selectedCapture.width}×${selectedCapture.height} • ${selectedCapture.strokeCount} stroke(s)`;
  els.modalDownloadBtn.href = selectedCapture.dataUrl;
  els.modalDownloadBtn.download = selectedCapture.filename;
  els.previewModal.hidden = false;
}

function closeCaptureModal() {
  els.previewModal.hidden = true;
}

// ---------- Event Listeners ----------

els.startCameraBtn.addEventListener('click', () => startSession(els.cameraSelect.value));
els.placeholderStartBtn.addEventListener('click', () => startSession(els.cameraSelect.value));
els.stopCameraBtn.addEventListener('click', stopSession);

els.cameraSelect.addEventListener('change', () => {
  if (camera.isActive) {
    startSession(els.cameraSelect.value);
  }
});

els.mirrorToggle.addEventListener('change', () => {
  camera.setMirrored(els.mirrorToggle.checked);
});

els.mouseFallbackToggle.addEventListener('change', () => {
  const enabled = els.mouseFallbackToggle.checked;
  airCanvas.enableMouseFallback(enabled);
  if (enabled && !camera.isActive) {
    els.placeholder.hidden = true;
    els.captureBtn.disabled = false;
    showNotice('Mouse Test mode enabled. Draw directly on the stage to test annotations and capture.', 'info');
  } else if (!enabled && !camera.isActive) {
    els.placeholder.hidden = false;
    els.captureBtn.disabled = true;
    clearNotice();
  }
});

els.swatches.forEach((btn) => {
  btn.addEventListener('click', () => {
    els.swatches.forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    airCanvas.setColor(btn.dataset.color);
  });
});

els.brushSizeInput.addEventListener('input', () => {
  const size = Number(els.brushSizeInput.value);
  els.brushSizeValue.textContent = String(size);
  airCanvas.setBrushSize(size);
});

els.undoBtn.addEventListener('click', () => airCanvas.undo());
els.clearBtn.addEventListener('click', () => airCanvas.clear());
els.captureBtn.addEventListener('click', () => performCapture('Capture button'));

els.openModalBtn.addEventListener('click', openCaptureModal);
els.closeModalBtn.addEventListener('click', closeCaptureModal);
els.previewModal.addEventListener('click', (e) => {
  if (e.target === els.previewModal) closeCaptureModal();
});

els.stabilityFramesInput.addEventListener('input', () => {
  const frames = Number(els.stabilityFramesInput.value);
  els.stabilityFramesValue.textContent = String(frames);
  gestureRecognizer.setStabilityFrames(frames);
});

els.smoothingInput.addEventListener('input', () => {
  const val = Number(els.smoothingInput.value);
  els.smoothingValue.textContent = val.toFixed(2);
  airCanvas.setSmoothing(val);
});

els.getGpsBtn.addEventListener('click', handleGetGps);
els.clearGpsBtn.addEventListener('click', handleClearGps);
els.reportForm.addEventListener('submit', handleSubmitReport);

// Keyboard shortcuts for demo convenience
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !els.previewModal.hidden) {
    closeCaptureModal();
    return;
  }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
    const tag = (e.target?.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
    e.preventDefault();
    airCanvas.undo();
  }
});

// Initialize default canvas resolution & backend badge
syncCanvasDimensions(1280, 720);
initBackendModeBadge();
updateEvidenceIndicator();

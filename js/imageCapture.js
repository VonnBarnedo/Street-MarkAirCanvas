/**
 * imageCapture.js
 * Stage 5: Combines the live camera video frame and the AirCanvas annotation layer
 * into a single exportable PNG image with an inspection timestamp footer.
 */

function pad2(n) {
  return String(n).padStart(2, '0');
}

function formatTimestamp(date) {
  const yyyy = date.getFullYear();
  const mm = pad2(date.getMonth() + 1);
  const dd = pad2(date.getDate());
  const hh = pad2(date.getHours());
  const min = pad2(date.getMinutes());
  const ss = pad2(date.getSeconds());
  return {
    display: `${yyyy}-${mm}-${dd} ${hh}:${min}:${ss}`,
    file: `${yyyy}${mm}${dd}-${hh}${min}${ss}`,
  };
}

/**
 * Capture a composite PNG combining the camera video (if active) and drawing canvas.
 * @param {object} params
 * @param {HTMLVideoElement} params.video
 * @param {HTMLCanvasElement} params.drawingCanvas
 * @param {boolean} params.isCameraActive
 * @param {boolean} params.mirrored
 * @param {number} params.strokeCount
 * @returns {{dataUrl: string, filename: string, timestamp: string, width: number, height: number, strokeCount: number}}
 */
export function captureAnnotatedImage({
  video,
  drawingCanvas,
  isCameraActive,
  mirrored = true,
  strokeCount = 0,
}) {
  const width = isCameraActive && video.videoWidth ? video.videoWidth : drawingCanvas.width || 1280;
  const height = isCameraActive && video.videoHeight ? video.videoHeight : drawingCanvas.height || 720;

  const offscreen = document.createElement('canvas');
  offscreen.width = width;
  offscreen.height = height;
  const ctx = offscreen.getContext('2d');

  // 1. Draw camera frame (or dark slate backdrop if captured in Mouse Test mode without camera)
  if (isCameraActive && video.readyState >= 2) {
    ctx.save();
    if (mirrored) {
      ctx.translate(width, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(video, 0, 0, width, height);
    ctx.restore();
  } else {
    ctx.fillStyle = '#0F172A';
    ctx.fillRect(0, 0, width, height);
  }

  // 2. Overlay the transparent AirCanvas annotation layer
  ctx.drawImage(drawingCanvas, 0, 0, width, height);

  // 3. Stamp a compact high-contrast inspection footer bar
  const now = new Date();
  const ts = formatTimestamp(now);
  const barHeight = Math.max(30, Math.round(height * 0.052));

  ctx.save();
  ctx.fillStyle = 'rgba(15, 23, 42, 0.84)';
  ctx.fillRect(0, height - barHeight, width, barHeight);

  ctx.fillStyle = '#F59E0B';
  ctx.fillRect(0, height - barHeight, width, 3);

  const fontSize = Math.max(13, Math.round(barHeight * 0.48));
  ctx.font = `700 ${fontSize}px "Segoe UI", system-ui, sans-serif`;
  ctx.fillStyle = '#FFFFFF';
  ctx.textBaseline = 'middle';

  const labelLeft = 'Street-Mark AirCanvas — Annotated Inspection Capture';
  const labelRight = `${ts.display}  |  Strokes: ${strokeCount}`;

  ctx.textAlign = 'left';
  ctx.fillText(labelLeft, 14, height - barHeight / 2 + 1);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#FCD34D';
  ctx.fillText(labelRight, width - 14, height - barHeight / 2 + 1);
  ctx.restore();

  return {
    dataUrl: offscreen.toDataURL('image/png'),
    filename: `street-mark-capture-${ts.file}.png`,
    timestamp: ts.display,
    width,
    height,
    strokeCount,
  };
}

/**
 * Convert a base64 PNG data URL into a Blob for Supabase Storage upload.
 * @param {string} dataUrl
 * @returns {Blob}
 */
export function dataUrlToBlob(dataUrl) {
  const [header, base64] = dataUrl.split(',');
  const mimeMatch = header.match(/data:([^;]+);/);
  const mimeType = mimeMatch ? mimeMatch[1] : 'image/png';
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType });
}

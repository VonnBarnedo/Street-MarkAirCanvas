/**
 * camera.js
 * Stage 1: Manages browser webcam access via MediaDevices.getUserMedia(),
 * device enumeration, mirroring, and clean stream lifecycle.
 */

export class CameraManager {
  constructor(videoElement) {
    this.video = videoElement;
    this.stream = null;
    this.isActive = false;
    this.isMirrored = true;
    this.currentDeviceId = '';
  }

  /**
   * Request camera access and attach stream to the video element.
   * @param {string} [deviceId] Optional specific camera device ID.
   * @returns {Promise<{width: number, height: number}>}
   */
  async start(deviceId = '') {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error(
        'Camera API is unavailable. Please use a modern browser over localhost or HTTPS.'
      );
    }

    this.stop();

    const videoConstraints = {
      width: { ideal: 1280 },
      height: { ideal: 720 },
      facingMode: deviceId ? undefined : 'user',
    };

    if (deviceId) {
      videoConstraints.deviceId = { exact: deviceId };
    }

    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        video: videoConstraints,
        audio: false,
      });
    } catch (err) {
      if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
        throw new Error('Camera permission was denied. Allow camera access in your browser and try again.');
      }
      if (err.name === 'NotFoundError' || err.name === 'DevicesNotFoundError') {
        throw new Error('No camera device was detected. Connect a webcam or enable Mouse Test mode.');
      }
      if (err.name === 'NotReadableError') {
        throw new Error('Camera is currently in use by another application.');
      }
      throw new Error(`Unable to start camera: ${err.message}`);
    }

    this.video.srcObject = this.stream;

    await new Promise((resolve, reject) => {
      const onLoaded = () => {
        cleanup();
        resolve();
      };
      const onError = () => {
        cleanup();
        reject(new Error('Failed to load live video metadata.'));
      };
      const cleanup = () => {
        this.video.removeEventListener('loadedmetadata', onLoaded);
        this.video.removeEventListener('error', onError);
      };
      this.video.addEventListener('loadedmetadata', onLoaded);
      this.video.addEventListener('error', onError);
    });

    await this.video.play();

    const activeTrack = this.stream.getVideoTracks()[0];
    this.currentDeviceId = activeTrack?.getSettings?.().deviceId || deviceId;
    this.isActive = true;

    return {
      width: this.video.videoWidth || 1280,
      height: this.video.videoHeight || 720,
    };
  }

  /**
   * Stop all active media tracks and clear the video element.
   */
  stop() {
    if (this.stream) {
      this.stream.getTracks().forEach((track) => track.stop());
      this.stream = null;
    }
    this.video.srcObject = null;
    this.isActive = false;
  }

  /**
   * List available camera devices (labels populate after permission is granted).
   * @returns {Promise<MediaDeviceInfo[]>}
   */
  async listVideoDevices() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) {
      return [];
    }
    const devices = await navigator.mediaDevices.enumerateDevices();
    return devices.filter((device) => device.kind === 'videoinput');
  }

  /**
   * Toggle horizontal mirroring on the preview video.
   * @param {boolean} mirrored
   */
  setMirrored(mirrored) {
    this.isMirrored = Boolean(mirrored);
    this.video.classList.toggle('mirrored', this.isMirrored);
  }
}

/**
 * aircanvas.js
 * Stage 4: Transparent HTML Canvas drawing layer for touchless annotations.
 * Supports smooth stroke interpolation, stroke-based undo/clear, color & brush size,
 * and an optional mouse fallback for testing without a webcam.
 */

export class AirCanvas {
  constructor(canvasElement, onChange = () => {}) {
    this.canvas = canvasElement;
    this.ctx = canvasElement.getContext('2d');
    this.onChange = onChange;

    this.color = '#F59E0B'; // Safety Amber default
    this.brushSize = 6;
    this.strokes = [];
    this.activeStroke = null;

    // Exponential Moving Average smoothing for jitter-free fingertip drawing
    this.smoothingAlpha = 0.45;
    this.smoothedPoint = null;

    // Optional mouse test mode
    this.mouseEnabled = false;
    this.isMouseDrawing = false;
    this._bindMouseEvents();
  }

  /**
   * Align canvas internal resolution to the live video resolution.
   * Preserves existing strokes proportionally if resized.
   */
  resize(width, height) {
    if (!width || !height) return;
    const prevWidth = this.canvas.width || width;
    const prevHeight = this.canvas.height || height;

    if (prevWidth === width && prevHeight === height) return;

    const scaleX = width / prevWidth;
    const scaleY = height / prevHeight;

    for (const stroke of this.strokes) {
      for (const pt of stroke.points) {
        pt.x *= scaleX;
        pt.y *= scaleY;
      }
    }

    this.canvas.width = width;
    this.canvas.height = height;
    this.redraw();
  }

  setColor(color) {
    this.color = color;
  }

  setBrushSize(size) {
    this.brushSize = Math.max(2, Math.min(24, Number(size) || 6));
  }

  setSmoothing(alpha) {
    this.smoothingAlpha = Math.max(0.15, Math.min(0.85, Number(alpha) || 0.45));
  }

  /**
   * Smooth raw fingertip coordinates using exponential moving average.
   */
  smoothPoint(x, y) {
    if (!this.smoothedPoint) {
      this.smoothedPoint = { x, y };
    } else {
      this.smoothedPoint = {
        x: this.smoothedPoint.x + this.smoothingAlpha * (x - this.smoothedPoint.x),
        y: this.smoothedPoint.y + this.smoothingAlpha * (y - this.smoothedPoint.y),
      };
    }
    return { ...this.smoothedPoint };
  }

  resetSmoothing() {
    this.smoothedPoint = null;
  }

  /**
   * Start or continue a touchless drawing stroke.
   */
  drawPoint(x, y) {
    const pt = this.smoothPoint(x, y);

    if (!this.activeStroke) {
      this.activeStroke = {
        color: this.color,
        width: this.brushSize,
        points: [pt],
      };
      this.strokes.push(this.activeStroke);
      this._drawDot(pt, this.activeStroke.color, this.activeStroke.width);
      this.onChange(this.strokes.length);
      return pt;
    }

    const points = this.activeStroke.points;
    const prev = points[points.length - 1];
    const dist = Math.hypot(pt.x - prev.x, pt.y - prev.y);

    // Ignore micro-jitter smaller than 1.5px
    if (dist < 1.5) return pt;

    points.push(pt);
    this._drawSegment(prev, pt, this.activeStroke.color, this.activeStroke.width);
    return pt;
  }

  /**
   * Finish the active stroke (e.g., when pinch is released).
   */
  endStroke() {
    if (this.activeStroke) {
      this.activeStroke = null;
      this.onChange(this.strokes.length);
    }
    this.resetSmoothing();
  }

  /**
   * Remove the most recent stroke and redraw remaining annotations.
   */
  undo() {
    this.activeStroke = null;
    if (this.strokes.length === 0) return false;
    this.strokes.pop();
    this.redraw();
    this.onChange(this.strokes.length);
    return true;
  }

  /**
   * Clear all annotations from the canvas.
   */
  clear() {
    this.activeStroke = null;
    this.strokes = [];
    this.resetSmoothing();
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    this.onChange(0);
  }

  getStrokeCount() {
    return this.strokes.length;
  }

  /**
   * Redraw every saved stroke cleanly.
   */
  redraw() {
    const { width, height } = this.canvas;
    this.ctx.clearRect(0, 0, width, height);

    for (const stroke of this.strokes) {
      if (stroke.points.length === 0) continue;
      if (stroke.points.length === 1) {
        this._drawDot(stroke.points[0], stroke.color, stroke.width);
        continue;
      }

      this.ctx.save();
      this.ctx.lineCap = 'round';
      this.ctx.lineJoin = 'round';
      this.ctx.strokeStyle = stroke.color;
      this.ctx.lineWidth = stroke.width;
      this.ctx.shadowColor = 'rgba(15, 23, 42, 0.45)';
      this.ctx.shadowBlur = 2;

      this.ctx.beginPath();
      this.ctx.moveTo(stroke.points[0].x, stroke.points[0].y);
      for (let i = 1; i < stroke.points.length; i++) {
        const prev = stroke.points[i - 1];
        const curr = stroke.points[i];
        const midX = (prev.x + curr.x) / 2;
        const midY = (prev.y + curr.y) / 2;
        this.ctx.quadraticCurveTo(prev.x, prev.y, midX, midY);
      }
      const last = stroke.points[stroke.points.length - 1];
      this.ctx.lineTo(last.x, last.y);
      this.ctx.stroke();
      this.ctx.restore();
    }
  }

  _drawDot(pt, color, width) {
    this.ctx.save();
    this.ctx.fillStyle = color;
    this.ctx.beginPath();
    this.ctx.arc(pt.x, pt.y, width / 2, 0, Math.PI * 2);
    this.ctx.fill();
    this.ctx.restore();
  }

  _drawSegment(from, to, color, width) {
    this.ctx.save();
    this.ctx.lineCap = 'round';
    this.ctx.lineJoin = 'round';
    this.ctx.strokeStyle = color;
    this.ctx.lineWidth = width;
    this.ctx.shadowColor = 'rgba(15, 23, 42, 0.45)';
    this.ctx.shadowBlur = 2;
    this.ctx.beginPath();
    this.ctx.moveTo(from.x, from.y);
    this.ctx.lineTo(to.x, to.y);
    this.ctx.stroke();
    this.ctx.restore();
  }

  /**
   * Enable or disable mouse-based fallback drawing (for testing without a camera).
   */
  enableMouseFallback(enabled) {
    this.mouseEnabled = Boolean(enabled);
    this.canvas.classList.toggle('mouse-active', this.mouseEnabled);
    if (!this.mouseEnabled && this.isMouseDrawing) {
      this.isMouseDrawing = false;
      this.endStroke();
    }
  }

  _getCanvasCoords(event) {
    const rect = this.canvas.getBoundingClientRect();
    const scaleX = this.canvas.width / rect.width;
    const scaleY = this.canvas.height / rect.height;
    return {
      x: (event.clientX - rect.left) * scaleX,
      y: (event.clientY - rect.top) * scaleY,
    };
  }

  _bindMouseEvents() {
    this.canvas.addEventListener('pointerdown', (e) => {
      if (!this.mouseEnabled) return;
      this.canvas.setPointerCapture(e.pointerId);
      this.isMouseDrawing = true;
      const { x, y } = this._getCanvasCoords(e);
      this.resetSmoothing();
      this.drawPoint(x, y);
    });

    this.canvas.addEventListener('pointermove', (e) => {
      if (!this.mouseEnabled || !this.isMouseDrawing) return;
      const { x, y } = this._getCanvasCoords(e);
      this.drawPoint(x, y);
    });

    const stopMouse = () => {
      if (!this.isMouseDrawing) return;
      this.isMouseDrawing = false;
      this.endStroke();
    };

    this.canvas.addEventListener('pointerup', stopMouse);
    this.canvas.addEventListener('pointercancel', stopMouse);
  }
}

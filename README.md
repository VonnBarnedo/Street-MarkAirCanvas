# Street-Mark AirCanvas — First Prototype

**Project Title:** An AI-Assisted Touchless Infrastructure Inspection and Reporting System for Philippine Municipal Infrastructure (SDG 11 – Sustainable Cities and Communities)

This repository implements the **First Prototype** milestone (Stages 1–5 of the project plan): live webcam feed, MediaPipe Hand Landmarker (21 landmarks), stabilized gesture recognition, transparent AirCanvas drawing with undo/clear, and annotated PNG image capture.

## Project Structure

```text
Street-Mark AirCanvas/
├── index.html                 # Main prototype workspace
├── css/
│   └── style.css              # High-contrast outdoor light theme (Slate, Municipal Navy, Safety Amber)
├── js/
│   ├── app.js                 # Main controller & frame loop
│   ├── camera.js              # Stage 1: MediaDevices getUserMedia() & camera selector
│   ├── handTracking.js        # Stage 2: MediaPipe Hand Landmarker & 21-landmark renderer
│   ├── gestureRecognition.js  # Stage 3: 5-gesture classifier + consecutive-frame stabilization
│   ├── aircanvas.js           # Stage 4: Transparent HTML Canvas drawing, smoothing, undo/clear
│   └── imageCapture.js        # Stage 5: Video + canvas composite capture & PNG export
├── start-app.bat              # One-click Windows local server launcher
├── .gitignore
└── README.md
```

## How to Run Locally

Because this prototype uses **ES Modules** and the **Browser MediaDevices Camera API**, serve it over `http://127.0.0.1` / `localhost` or HTTPS (opening `index.html` directly via `file://` will block ES module imports).

### Option 1: One-Click Windows Launcher (Easiest)
Double-click `start-app.bat` in the project folder. It starts a local Python server on `http://127.0.0.1:8080` and opens your browser automatically. Keep the terminal window open while using the app.

### Option 2: VS Code Live Server
1. Open this folder in VS Code.
2. Right-click `index.html` → **Open with Live Server**.

### Option 3: Python Built-in HTTP Server (PowerShell / Terminal)
```bash
python -m http.server 8080 --bind 127.0.0.1
```
Then open `http://127.0.0.1:8080` in Chrome or Edge.

### Option 4: Deploy Live with GitHub Pages (HTTPS for Desktop & Mobile)
1. Push this repository to GitHub.
2. Open **Settings → Pages** in your GitHub repository.
3. Under **Build and deployment**, set **Source** to **Deploy from a branch**, select **`main`** and **`/ (root)`**, then click **Save**.
4. Open your generated `https://<your-username>.github.io/<repo-name>/` URL on desktop or mobile to test touchless camera annotation outdoors without a local server.

> **Note:** An active internet connection is required on first load to fetch `@mediapipe/tasks-vision` and the pretrained `hand_landmarker.task` model from CDN.

## Supported Hand Gestures

| Gesture | Action | Notes |
| --- | --- | --- |
| **Pointing Finger** | Move annotation cursor | Index extended; other fingers folded |
| **Pinch (Thumb + Index)** | Draw on AirCanvas | Normalized by palm size with release hysteresis |
| **Open Palm** | Pause / safe hover mode | Prevents accidental strokes while moving hand |
| **Closed Fist (Hold 1.2s)** | Clear current annotations | Hold progress bar prevents accidental wipes |
| **Thumbs-Up (Hold 1.2s)** | Capture annotated image | Composites live video + AirCanvas into a PNG |

## Prototype Testing Checklist (Section 12)

- [ ] **Camera access:** Click *Start Camera* and confirm live feed appears.
- [ ] **Hand detection:** Raise one hand and verify `Hand: Detected` pill turns green.
- [ ] **Landmark tracking:** Confirm all 21 landmarks and skeleton follow hand movement accurately.
- [ ] **Gesture recognition:** Test Pointing, Pinch, Open Palm, Closed Fist, and Thumbs-Up against the live Gesture Guide.
- [ ] **Gesture stability:** Adjust *Stabilization Frames* (1–10) and confirm small jitters do not switch modes.
- [ ] **AirCanvas drawing:** Pinch to draw, release to stop; test *Undo Stroke*, *Clear Canvas*, colors, and brush size.
- [ ] **Image capture:** Click *Capture Annotated Image* (or hold Thumbs-Up) and verify the exported PNG includes both the camera frame and annotations.

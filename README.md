# Street-Mark AirCanvas

**Project Title:** An AI-Assisted Touchless Infrastructure Inspection and Reporting System for Philippine Municipal Infrastructure (SDG 11 – Sustainable Cities and Communities)

Street-Mark AirCanvas is a web-based touchless road hazard annotation and municipal inspection reporting system combining live webcam capture, MediaPipe Hand Landmarker tracking, HTML Canvas spatial annotation, GPS tagging, and an Administrative Review Dashboard with interactive spatial mapping.

## Project Structure

```text
Street-Mark AirCanvas/
├── index.html                   # Inspector AirCanvas + Hazard Report & GPS Workspace
├── css/
│   └── style.css                # High-contrast outdoor Light Mode (Slate, Navy, Safety Amber)
├── js/
│   ├── app.js                   # Inspector workspace & report controller
│   ├── camera.js                # MediaDevices getUserMedia() & camera selector
│   ├── handTracking.js          # MediaPipe Hand Landmarker (21 landmarks)
│   ├── gestureRecognition.js    # 5-gesture classifier & frame stabilization
│   ├── aircanvas.js             # Transparent HTML Canvas drawing, smoothing, undo/clear
│   ├── imageCapture.js          # Composite video + annotation PNG capture
│   ├── gps.js                   # Browser Geolocation integration
│   ├── supabaseConfig.js        # Backend client configuration
│   └── supabaseClient.js        # Data, storage & authentication service layer
├── admin/
│   ├── dashboard.html           # Administrative Portal (Overview, Reports, Hazard Map)
│   ├── dashboard.css            # Administrative Dashboard styling
│   └── dashboard.js             # Dashboard views, filtering, status updates & Leaflet map
└── README.md
```

## Supported Hand Gestures

| Gesture | Action | Recognition Rule |
| --- | --- | --- |
| **Pointing (1 Finger)** | Draw on AirCanvas | Index finger extended; middle, ring, and pinky folded |
| **Peace Sign (2 Fingers)** | Move cursor without drawing | Index and middle fingers extended; ring and pinky folded |
| **Open Palm** | Pause / safe hover mode | Four to five fingers extended |
| **Closed Fist (Hold 1.2s)** | Clear current annotations | All fingers folded |
| **Thumbs-Up (Hold 1.2s)** | Capture annotated image | Thumb extended upward; other four fingers folded |

## System Capabilities Checklist

- [ ] Live webcam feed with camera switching and horizontal mirror toggle.
- [ ] MediaPipe 21-landmark hand tracking with automatic GPU-to-CPU fallback.
- [ ] Touchless drawing via **Pointing (1 Finger)** and cursor hover via **Peace Sign (2 Fingers)** with consecutive-frame stabilization.
- [ ] Composite PNG evidence capture combining live video frame, annotations, and timestamp footer.
- [ ] Hazard classification, severity selection, description entry, and browser GPS coordinate tagging.
- [ ] Protected Administrative Dashboard with Overview metrics, searchable/filterable Inspection Reports, evidence viewer, status management, and Leaflet GPS Hazard Map.

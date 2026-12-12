# Air Writing

**Air Writing** is an on-device browser camera studio that turns your index fingertips into virtual paintbrushes. Hold one or both hands in front of your webcam or mobile camera, pinch thumb and index finger to put the brush down, and release to move cleanly to another part of the canvas.

![React](https://img.shields.io/badge/React-19-01949a?style=flat-square)
![TypeScript](https://img.shields.io/badge/TypeScript-7-01757a?style=flat-square)
![Vite](https://img.shields.io/badge/Vite-8-072b2c?style=flat-square)
![MediaPipe](https://img.shields.io/badge/MediaPipe-Hand%20Landmarker-01949a?style=flat-square)

---

## Key Features

- **100% On-Device Processing**: Camera access is requested only after selecting **Start Camera**, and all MediaPipe WASM and model assets run locally in the browser (`public/mediapipe/wasm` and `public/models/hand_landmarker.task`). Video tracks are released immediately when stopping the camera, closing the tab, or disconnecting hardware.
- **Dual-Hand Studio Tracking**: Tracks up to two hands concurrently (`Hand 1` and `Hand 2`) with spatial channel matching (`matchHandsToChannels`), independent One Euro fingertip smoothing, and independent pinch hysteresis so both hands can draw simultaneously without cross-wiring.
- **Two Studio Modes (`Draw` & `Shape`)**:
  - **Draw Mode**: Smooth, corner-preserving air handwriting and freehand drawing (`refineFreehandPoints` trims pinch-release tail hooks and smooths curves without rounding sharp corners).
  - **Shape Mode**: Strictly geometric — rough freehand strokes snap on release to clean geometric shapes (**Line**, **Arrow**, **Circle**, **Ellipse**, **Triangle**, **Rectangle**, **Square**, **Diamond**, **Pentagon**, **Hexagon**, and **Star**) in aspect-ratio-corrected space (`src/drawing/shapeRecognizer.ts`).
- **Steady Pinch & Precision Alignment**:
  - **Coupled 2D Radial One Euro Filter** (`src/tracking/smoothing.ts`) pairs isotropic radial velocity scaling (`beta: 16.0` in normalized coordinates) with a stationary tremor deadzone and single-frame outlier spike protection so curves stay silky at speed and steady at rest.
  - **Asymmetric Normalized Pinch Hysteresis** (`src/tracking/pinchDetector.ts`) normalizes thumb-to-index distance by palm size (aspect-ratio corrected) with faster release responsiveness (`0.84`) to minimize release-tail hooks.
  - **Responsive Alignment** (`src/tracking/coordinates.ts`) maps raw landmarks to the mirrored or unmirrored `object-fit: cover` preview across desktop and portrait mobile viewports.
- **Share Canvas (Split-Screen 2-Person Studio on Desktop & Phone)**:
  - **Create / Join Rooms (Max 2 People)**: Create a room to generate a **6-digit numeric code**, scannable **QR code** (`qrcode` with `?room=XXXXXX` auto-join), and mobile-friendly invite share link. Strict **2/2 capacity enforcement** blocks a 3rd participant with a clear room-full message.
  - **Split View & Co-Draw Modes**: Split the workspace side-by-side (**Your Board** + **Friend's Live Board** with live synced fingertip cursor) or switch to **Co-Draw** to merge strokes collaboratively onto one canvas. On phones, switch effortlessly between **Split View**, **Friend Canvas**, and **Chat** tabs.
  - **Voice Mic, Mute Audio, Live Chat & Fun Extras**: Built-in WebRTC **Mic On / Mute Mic** and incoming **Audio Mute**, real-time text chat with a 1-tap **Show Drawing** snapshot button, floating emoji reactions (`✨`, `🔥`, `👏`, `😂`, `❤️`), a **Draw Prompt** generator, and a shared **60s** challenge timer.
- **Mobile-Ready & Performance-Optimized**:
  - **Zero Redundant Inference**: Skips MediaPipe inference when `video.currentTime` has not advanced, cutting CPU/GPU load on 60Hz/120Hz screens with 30fps cameras.
  - **Offscreen Stroke Cache & Discrete UI State**: Finished strokes are cached on an offscreen canvas (`committedCacheRef`), and React state updates only on discrete status transitions (`Standby` / `Hovering` / `Drawing`).
  - **Mobile Studio Ergonomics**: Switches to a portrait `4:5` viewfinder below `720px`, enlarges coarse touch targets (`>= 40px`), caps Retina DPR (`1.5x` on coarse pointers), respects safe-area insets, and provides a **Front / Rear** camera flip toggle (automatically disabling mirroring for the rear camera).
- **Exports, Overlays & Fullscreen Studio**:
  - Viewfinder toggles (**Grid**, **Skeleton**, **Dim**, **Mirror**), multi-camera **device selector**, **Snapshot** (composite video + strokes), **Copy PNG** (clipboard), and **Download PNG** (transparent artwork only).
  - **Fullscreen Mode with 3-Symbol Camera Bar & Collapsible Options Slider**: Expands the camera stage to fill the screen (with automatic CSS full-viewport fallback on iOS Safari). A persistent centered bottom camera bar keeps **Flip Camera** (left), **Start / Stop Camera** shutter (center), and **Draw / Shape** mode toggle (right) always within thumb reach, with a slide-up/down **Options** drawer above it containing Ink, Size slider, Grid/Skeleton/Dim/Mirror toggles, Undo/Redo/Clear, Snapshot, and Download PNG.
- **Accessible & Resilient**: Keyboard-accessible controls, ARIA live status updates, automatic stroke termination on tab hide (`visibilitychange`), and recovery guidance for permission denied, no camera detected, busy camera, or unexpected disconnect.

---

## Getting Started

### Prerequisites

- Node.js 20+ (tested on Node v26.8.1)
- A modern browser with WebRTC (`getUserMedia`), WebAssembly, and WebGL/CPU support
- **HTTPS or `localhost`**: Browsers (especially iOS Safari and Android Chrome) block `getUserMedia` on insecure `http://` LAN IPs. Use `https://` or `http://localhost` when testing on mobile devices.

### Run Locally

```bash
npm install
npm run dev
```

Open the local URL printed by Vite (typically `http://localhost:5173`) and select **Start Camera**.

### Production Build

```bash
npm run build
npm run preview
```

---

## Controls & Shortcuts

- **Pinch to draw. Release to move.** — Pinch thumb tip and index fingertip together to paint; release to lift the brush.
- **Ink & Size** — Pick a preset color swatch, open the custom `+` color picker, and adjust brush size (`4px`–`32px`). Existing strokes preserve their original color and size.
- **Viewfinder Bar & Fullscreen Dock** — Switch between **Draw** and **Shape** modes, toggle **Grid**, **Skeleton**, **Dim**, **Mirror**, **Front / Rear** (mobile), select cameras when multiple inputs are connected, take a **Snapshot**, or enter **Fullscreen** for the centered 3-symbol camera bar (**Flip** / **Camera Shutter** / **Mode**) and collapsible **Options** slider.
- **Share Canvas** — Click **Share Canvas** in the toolbar to split the screen, create a 2-person room with a **6-digit code & QR code** (or join via code/QR scan on phone), toggle **Mic / Mute Audio**, send **Live Chat** messages, tap **Show Drawing** to share a canvas card, and use **Reactions**, **Prompts**, or the **60s Timer**.
- **Keyboard Shortcuts**:
  - `Cmd/Ctrl + Z` — Undo Last Stroke
  - `Cmd/Ctrl + Shift + Z` or `Cmd/Ctrl + Y` — Redo
  - `Esc` — Exit Fullscreen

---

## Scripts & Verification

```bash
# Lint with Oxlint
npm run lint

# Type-check and build production bundle
npm run build

# Run unit & component tests (Vitest + Testing Library)
npm test

# Run headless Chrome end-to-end tests (Playwright — desktop & mobile viewports)
npm run test:e2e
```

---

## Documentation

- [Architecture & Tracking Pipeline](docs/ARCHITECTURE.md)
- [Contributing Guide](CONTRIBUTING.md)

---

## Project Structure

```text
├── .github/workflows/ci.yml          # CI checks (lint, typecheck/build, unit tests)
├── docs/ARCHITECTURE.md              # Tracking, coordinate math, caching, and lifecycle docs
├── e2e/air-writing.spec.ts           # Playwright E2E tests (desktop HELLO, dual-hand, mobile, disconnect)
├── public/
│   ├── mediapipe/wasm/               # Local MediaPipe WASM runtime (synced on npm install)
│   └── models/hand_landmarker.task   # Local MediaPipe Hand Landmarker model
├── scripts/setup-mediapipe.mjs       # Postinstall script copying MediaPipe WASM into public/
└── src/
    ├── __tests__/                    # Vitest unit & component tests
    ├── components/
    │   ├── BrushColorControl.tsx     # Shared ink swatch & custom color picker control
    │   ├── FullscreenDock.tsx        # Collapsible bottom options slider for fullscreen mode
    │   ├── PreviewStage.tsx          # Video stage, dual canvases, viewfinder bar, error/status overlays
    │   └── Toolbar.tsx               # Camera, ink, size, undo/redo/clear/copy/download controls
    ├── drawing/
    │   ├── palette.ts                # Preset brush color swatches
    │   └── strokeEngine.ts           # Stroke state, dual-hand cursors, studio overlays, PNG/snapshot export
    ├── hooks/
    │   └── useAirWritingController.ts # Camera lifecycle, throttled rAF loop, dual-hand orchestration
    └── tracking/
        ├── cameraErrors.ts           # Browser camera error & disconnect recovery mapping
        ├── coordinates.ts            # Mirrored & object-fit: cover coordinate mapping
        ├── handTracker.ts            # MediaPipe HandLandmarker wrapper (numHands: 2)
        ├── multiHandMatcher.ts       # Spatial slot matching for stable dual-hand tracking
        ├── pinchDetector.ts          # Palm-normalized pinch detector with hysteresis
        ├── smoothing.ts              # 1D/2D One Euro Filter
        └── types.ts                  # Shared TypeScript interfaces
```

# Air Writing

**Air Writing** is an on-device browser camera studio that turns your index fingertips into virtual paintbrushes. Hold one or both hands in front of your webcam, pinch thumb and index finger to put the brush down, and release to move cleanly to another part of the canvas.

![React](https://img.shields.io/badge/React-19-22d3ee?style=flat-square)
![TypeScript](https://img.shields.io/badge/TypeScript-7-3178c6?style=flat-square)
![Vite](https://img.shields.io/badge/Vite-8-646cff?style=flat-square)
![MediaPipe](https://img.shields.io/badge/MediaPipe-Hand%20Landmarker-34d399?style=flat-square)

---

## Features

- **100% On-Device Processing**: Camera access is requested only after selecting **Start Camera**, and all MediaPipe WASM and model assets run locally in the browser (`public/mediapipe/wasm` and `public/models/hand_landmarker.task`). Video tracks are released immediately when stopping the camera or closing the tab.
- **Dual-Hand Studio Tracking**: Tracks up to two hands concurrently (`Hand 1` and `Hand 2`) with spatial channel matching (`matchHandsToChannels`), independent One Euro fingertip smoothing, and independent pinch hysteresis so both hands can draw simultaneously without cross-wiring.
- **Steady Pinch & Alignment**:
  - **One Euro Filter** (`src/tracking/smoothing.ts`) reduces hover jitter while keeping fast writing responsive, and resets on tracking loss so reacquiring a hand never draws a stray line.
  - **Normalized Pinch Hysteresis** (`src/tracking/pinchDetector.ts`) normalizes thumb-to-index distance by palm size (aspect-ratio corrected) with separate start (`0.34`) and release (`0.48`) thresholds.
  - **Responsive Alignment** (`src/tracking/coordinates.ts`) maps raw landmarks to the mirrored `object-fit: cover` preview across viewport resizes.
- **Camera Studio Viewfinder & Overlays**:
  - Live viewfinder framing, live hand-count tally, and dual-hand channel telemetry.
  - Compact viewfinder bar: **Grid** (rule-of-thirds + baseline guide), **Skeleton** (21-point hand overlay), **Dim** (dims video background so strokes pop), **Mirror**, a multi-camera **device selector** (shown when multiple webcams are available), and **Snapshot** (exports a composite PNG of the camera frame + artwork).
- **Non-Destructive Strokes & Exports**:
  - Each stroke stores its own color, size, and normalized points (`src/drawing/strokeEngine.ts`), with an offscreen committed-stroke cache for smooth 60fps drawing.
  - **Undo Last Stroke** (`Cmd/Ctrl + Z`), **Redo** (`Cmd/Ctrl + Shift + Z` / `Cmd/Ctrl + Y`), **Clear Canvas**, **Copy PNG** (transparent PNG to clipboard), and **Download PNG** (transparent background, excluding cursor and studio overlays).
- **Accessible & Resilient**: Keyboard-accessible controls, ARIA live status updates, automatic stroke termination on tab hide (`visibilitychange`), and recovery guidance for permission denied, no camera detected, busy camera, or mid-session camera disconnect (`ended`).

---

## Getting Started

### Prerequisites

- Node.js 20+ (tested on Node v26.8.1)
- A modern browser with WebRTC (`getUserMedia`), WebAssembly, and WebGL/CPU support

### Run Locally

```bash
npm install
npm run dev
```

Open the local URL printed by Vite (typically `http://localhost:5173`) and click **Start Camera**.

### Production Build

```bash
npm run build
npm run preview
```

---

## Controls & Shortcuts

- **Pinch to draw. Release to move.** — Pinch thumb tip and index fingertip together to paint; release to lift the brush.
- **Ink & Size** — Pick a preset color swatch, open the custom color picker, and adjust brush size (`4px`–`32px`). Only new strokes use updated brush settings.
- **Studio Toggles** — Toggle **Grid**, **Skeleton**, **Dim Feed**, and **Mirror** without affecting exported artwork.
- **Keyboard Shortcuts**:
  - `Cmd/Ctrl + Z` — Undo Last Stroke
  - `Cmd/Ctrl + Shift + Z` or `Cmd/Ctrl + Y` — Redo

---

## Scripts & Verification

```bash
# Lint with Oxlint
npm run lint

# Type-check and build production bundle
npm run build

# Run unit & component tests (Vitest + Testing Library)
npm test

# Run headless Chrome end-to-end tests (Playwright)
npm run test:e2e
```

---

## Project Structure

```text
├── e2e/
│   └── air-writing.spec.ts           # Playwright E2E tests (HELLO demo, dual-hand, MediaPipe load, PNG export)
├── public/
│   ├── mediapipe/wasm/               # Local MediaPipe WASM runtime (copied on npm install)
│   └── models/hand_landmarker.task   # Local MediaPipe Hand Landmarker model
├── scripts/
│   └── setup-mediapipe.mjs           # Postinstall script syncing MediaPipe WASM into public/
└── src/
    ├── __tests__/                    # Vitest unit & component tests
    ├── components/
    │   ├── PreviewStage.tsx          # Mirrored video, dual canvases, studio HUD, error/status overlays
    │   └── Toolbar.tsx               # Camera, color, size, studio toggles, undo/redo/clear/export controls
    ├── drawing/
    │   ├── palette.ts                # Preset brush color swatches
    │   └── strokeEngine.ts           # Stroke state, dual-hand cursors, studio overlays, transparent PNG export
    ├── hooks/
    │   └── useAirWritingController.ts # Camera lifecycle, rAF tracking loop, dual-hand orchestration
    └── tracking/
        ├── cameraErrors.ts           # Browser camera error mapping & recovery hints
        ├── coordinates.ts            # Mirrored & object-fit: cover coordinate mapping
        ├── handTracker.ts            # MediaPipe HandLandmarker wrapper (numHands: 2)
        ├── multiHandMatcher.ts       # Spatial slot matching for stable dual-hand tracking
        ├── pinchDetector.ts          # Palm-normalized pinch detector with hysteresis
        ├── smoothing.ts              # 1D/2D One Euro Filter
        └── types.ts                  # Shared TypeScript interfaces
```

# Architecture & Tracking Pipeline

Air Writing processes webcam frames locally in the browser and decouples 60fps hand tracking/rendering from React UI state.

## Frame Processing Pipeline

```text
<video> frame (new currentTime only)
  │
  ▼
MediaPipe HandLandmarker (numHands: 2, local WASM + float16 .task)
  │  raw landmarks [0..20] in normalized video space [0..1]
  ▼
mapVideoLandmarkToCanvas (mirror + object-fit: cover crop alignment)
  │  normalized container coordinates [0..1]
  ▼
matchHandsToChannels (nearest-neighbor spatial continuity -> hand1 | hand2)
  │
  ├──► PointSmoother (radial 2D One Euro Filter + deadzone + outlier guard)
  ├──► PinchDetector (aspect-corrected palm scale + asymmetric hysteresis 0.34 / 0.45)
  │
  ▼
StrokeEngineState (committed strokes[], redoStack[], activeStrokes[hand1/hand2])
  │  └─ Draw Mode: refineFreehandPoints   |   Shape Mode: recognizeGeometricShape
  │
  ├──► .artwork-canvas  (offscreen committedCache + activeStrokes + Co-Draw peer strokes)
  ├──► .cursor-canvas   (grid, skeleton nodes, crosshair reticles, pinch halo)
  └──► Share Canvas RoomTransport (PeerJS WebRTC Data + Audio, BroadcastChannel)
```

## Key Design Decisions

### 1. Radial 2D One Euro Smoothing & Glitch Guard (`src/tracking/smoothing.ts`)
Normalized canvas coordinates (`[0, 1]`) have ~1000x smaller numeric derivatives than pixel coordinates. `PointSmoother` computes isotropic 2D radial speed (`beta: 16.0`, `minCutoff: 1.05`, `dCutoff: 1.2`) so fast loops track instantaneously while slow strokes stay smooth, pairs with a progressive sub-pixel tremor deadzone (`deadzone: 0.00075`), and holds single-frame landmark teleport spikes (`> 0.22`) for 1 confirmation frame so camera flicker never draws stray lines.

### 2. Stable Dual-Hand Channel Assignment (`src/tracking/multiHandMatcher.ts`)
MediaPipe returns a `landmarks` array whose order can flip between frames when two hands are present or one hand exits/re-enters. `matchHandsToChannels` pairs each incoming hand with the closest active channel (`hand1` or `hand2`) within `MAX_MATCH_DISTANCE = 0.28`, preventing cross-wired strokes. Any unmatched channel immediately ends its active stroke and resets its smoother and pinch detector.

### 3. Mirrored `object-fit: cover` Alignment (`src/tracking/coordinates.ts`)
Desktop (`16:9`) and mobile portrait (`4:5`) previews crop different edges of the underlying webcam stream via CSS `object-fit: cover`. `mapVideoLandmarkToCanvas` mirrors `x` when `studio.mirrored` is enabled (`1 - x`), computes the same cover scale and center crop offset as CSS, and outputs normalized container coordinates `[0, 1]`. Because the canvas itself is not CSS-flipped, text written left-to-right on screen renders forward and legible (`HELLO`).

### 4. Palm-Normalized Asymmetric Pinch Hysteresis (`src/tracking/pinchDetector.ts`)
Thumb-tip (`4`) to index-tip (`8`) distance is computed in aspect-ratio-corrected coordinates and divided by palm scale (`max(dist(0, 9), dist(5, 17) * 1.15)`), making pinch sensitivity consistent at varying hand distances and webcam aspect ratios. Separate start (`0.34`) and release (`0.45`) thresholds prevent chatter, with faster EMA smoothing on finger opening (`releaseSmoothing: 0.84` vs `ratioSmoothing: 0.64`) to cut release-tail drag.

### 5. Share Canvas 2-Person Room Architecture (`src/collab/`, `src/hooks/useShareRoom.ts`)
- **Dual-Path P2P Transport (`roomTransport.ts`)**: Runs PeerJS WebRTC (`DataConnection` + `MediaConnection` audio & cloned video) for cross-device phone/desktop rooms alongside `BroadcastChannel` for instant same-browser multi-tab sync and deterministic E2E testing.
- **Strict 2-Person Room Enforcement**: The host accepts only the first joining `senderId` and answers any 3rd connection attempt with `room-full` before closing the channel.
- **Face Video + Independent Mirror Alignment**: When sharing a room, cloned camera tracks (`track.clone()`) stream via WebRTC P2P so hiding your face (`Face Off`) never interrupts local MediaPipe hand tracking, while `media-state` syncs `mirrored` so front/rear friend video aligns pixel-for-pixel behind friend strokes.
- **Independent Undo in Co-Draw**: Incoming peer strokes are overlaid cleanly from `extraStrokesRef` without mutating the local user's `strokes[]` or `redoStack[]`.
- **Solo Privacy**: In solo mode, camera frames stay 100% on-device; microphone audio and Share Canvas video streams are P2P-only inside active 2-person rooms.

### 6. Performance & Battery Optimization (`src/hooks/useAirWritingController.ts`)
- **Duplicate-frame skip**: `startDetectionLoop` checks `video.currentTime !== lastVideoTimeRef.current` before running `detectForVideo`, avoiding redundant inference on 60Hz/120Hz displays receiving 30fps camera feeds.
- **Offscreen committed cache**: Completed strokes are cached onto an offscreen canvas (`committedCacheRef`) and only re-rasterized when `strokes` change or the stage resizes. Active frames copy the cache via `drawImage` and render only the 1–2 live strokes.
- **Discrete React updates**: Continuous `(x, y)` cursor updates stay in refs and draw directly to `.cursor-canvas`. React state (`trackingUiStatus`) updates only when discrete states (`Standby` / `Hovering` / `Drawing`) change.
- **Adaptive DPR**: Canvas backing resolution caps at `1.5x` on coarse-pointer (mobile/touch) devices and `2x` on desktop.

### 7. Privacy & Camera Lifecycle
- `getUserMedia` is never called until the user selects **Start Camera**.
- `MediaStreamTrack`s are stopped and `video.srcObject` is cleared on **Stop Camera**, component unmount, `pagehide`, `beforeunload`, and unexpected hardware `ended` events.
- Active strokes are committed cleanly when tracking drops or `document.hidden` becomes `true` (`visibilitychange`).

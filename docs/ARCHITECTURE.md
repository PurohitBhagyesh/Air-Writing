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
  ├──► PointSmoother (per-hand 2D One Euro Filter; resets on drop)
  ├──► PinchDetector (aspect-corrected palm scale + hysteresis 0.34 / 0.48)
  │
  ▼
StrokeEngineState (committed strokes[], redoStack[], activeStrokes[hand1/hand2])
  │
  ├──► .artwork-canvas  (blits offscreen committedCache + draws activeStrokes)
  └──► .cursor-canvas   (grid, optional skeleton, hovering/drawing cursor rings)
```

## Key Design Decisions

### 1. Stable Dual-Hand Channel Assignment (`src/tracking/multiHandMatcher.ts`)
MediaPipe returns a `landmarks` array whose order can flip between frames when two hands are present or one hand exits/re-enters. `matchHandsToChannels` pairs each incoming hand with the closest active channel (`hand1` or `hand2`) within `MAX_MATCH_DISTANCE = 0.28`, preventing cross-wired strokes. Any unmatched channel immediately ends its active stroke and resets its smoother and pinch detector.

### 2. Mirrored `object-fit: cover` Alignment (`src/tracking/coordinates.ts`)
Desktop (`16:9`) and mobile portrait (`4:5`) previews crop different edges of the underlying webcam stream via CSS `object-fit: cover`. `mapVideoLandmarkToCanvas` mirrors `x` when `studio.mirrored` is enabled (`1 - x`), computes the same cover scale and center crop offset as CSS, and outputs normalized container coordinates `[0, 1]`. Because the canvas itself is not CSS-flipped, text written left-to-right on screen renders forward and legible (`HELLO`).

### 3. Palm-Normalized Pinch Hysteresis (`src/tracking/pinchDetector.ts`)
Thumb-tip (`4`) to index-tip (`8`) distance is computed in aspect-ratio-corrected coordinates and divided by palm scale (`max(dist(0, 9), dist(5, 17) * 1.15)`), making pinch sensitivity consistent at varying hand distances and webcam aspect ratios. Separate start (`0.34`) and end (`0.48`) thresholds prevent chatter near the threshold.

### 4. Performance & Battery Optimization (`src/hooks/useAirWritingController.ts`)
- **Duplicate-frame skip**: `startDetectionLoop` checks `video.currentTime !== lastVideoTimeRef.current` before running `detectForVideo`, avoiding redundant inference on 60Hz/120Hz displays receiving 30fps camera feeds.
- **Offscreen committed cache**: Completed strokes are cached onto an offscreen canvas (`committedCacheRef`) and only re-rasterized when `strokes` change or the stage resizes. Active frames copy the cache via `drawImage` and render only the 1–2 live strokes.
- **Discrete React updates**: Continuous `(x, y)` cursor updates stay in refs and draw directly to `.cursor-canvas`. React state (`trackingUiStatus`) updates only when discrete states (`Standby` / `Hovering` / `Drawing`) change.
- **Adaptive DPR**: Canvas backing resolution caps at `1.5x` on coarse-pointer (mobile/touch) devices and `2x` on desktop.

### 5. Privacy & Camera Lifecycle
- `getUserMedia` is never called until the user selects **Start Camera**.
- `MediaStreamTrack`s are stopped and `video.srcObject` is cleared on **Stop Camera**, component unmount, `pagehide`, `beforeunload`, and unexpected hardware `ended` events.
- Active strokes are committed cleanly when tracking drops or `document.hidden` becomes `true` (`visibilitychange`).

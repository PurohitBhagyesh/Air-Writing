# Contributing to Air Writing

Thank you for contributing to **Air Writing**.

## Local Setup

```bash
git clone https://github.com/PurohitBhagyesh/Air-Writing.git
cd Air-Writing
npm install
```

`npm install` automatically runs `scripts/setup-mediapipe.mjs` (`postinstall`), which copies the MediaPipe WASM runtime files from `node_modules/@mediapipe/tasks-vision/wasm` into `public/mediapipe/wasm`.

Start the development server:

```bash
npm run dev
```

## Verification Checks

Run all checks before opening a pull request:

```bash
# 1. Lint (Oxlint)
npm run lint

# 2. Type-check & production build
npm run build

# 3. Unit & component tests (Vitest)
npm test

# 4. Browser E2E tests (Playwright)
npm run test:e2e
```

> Note: If your shell sets `HTTP_PROXY`/`HTTPS_PROXY` for outbound traffic, bypass localhost when running Playwright locally:
> `NO_PROXY=localhost,127.0.0.1 no_proxy=localhost,127.0.0.1 npm run test:e2e`

## Code Guidelines

- Keep all tracking frames on-device and never request `getUserMedia` before explicit user action.
- Preserve existing stroke isolation: strokes must store their own brush color/size and normalized points independently of current toolbar brush settings.
- Never bake cursors, hand skeletons, grids, or studio HUD overlays onto `.artwork-canvas` or exported transparent PNGs.
- Follow the 4px spacing scale and Mint Green (`#dbe8d8`) / Teal Blue (`#01949a`) token ramp in `src/index.css` and `src/App.css`.

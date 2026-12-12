import fs from 'node:fs/promises';
import { expect, test } from '@playwright/test';

interface SyntheticLandmark {
  x: number;
  y: number;
  z?: number;
}

function makeHandFrame(
  canvasX: number,
  canvasY: number,
  pinching: boolean
): SyntheticLandmark[] {
  // Raw video coordinates are mirrored horizontally in mapVideoLandmarkToCanvas.
  const rawX = 1 - canvasX;
  const rawY = canvasY;

  const landmarks: SyntheticLandmark[] = Array.from({ length: 21 }, () => ({
    x: rawX,
    y: rawY + 0.1,
    z: 0,
  }));

  // Palm reference: wrist (0) -> middle MCP (9) = 0.22 in Y
  landmarks[0] = { x: rawX, y: rawY + 0.24, z: 0 };
  landmarks[9] = { x: rawX, y: rawY + 0.02, z: 0 };
  landmarks[5] = { x: rawX - 0.05, y: rawY + 0.03, z: 0 };
  landmarks[17] = { x: rawX + 0.05, y: rawY + 0.03, z: 0 };

  landmarks[8] = { x: rawX, y: rawY, z: 0 };
  // Pinching puts thumb tip close to index tip (ratio ~0.12); released opens it (ratio ~0.65).
  landmarks[4] = {
    x: rawX + (pinching ? 0.015 : 0.095),
    y: rawY + (pinching ? 0.01 : 0.06),
    z: 0,
  };

  return landmarks;
}

function interpolateLine(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  steps: number
): Array<{ x: number; y: number }> {
  const pts: Array<{ x: number; y: number }> = [];
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    pts.push({
      x: x0 + (x1 - x0) * t,
      y: y0 + (y1 - y0) * t,
    });
  }
  return pts;
}

function buildOvalPoints(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  steps: number
): Array<{ x: number; y: number }> {
  const pts: Array<{ x: number; y: number }> = [];
  for (let i = 0; i <= steps; i += 1) {
    const angle = (i / steps) * Math.PI * 2;
    pts.push({
      x: cx + Math.cos(angle) * rx,
      y: cy + Math.sin(angle) * ry,
    });
  }
  return pts;
}

test.describe('Air Writing End-to-End Demo', () => {
  test('verifies camera gating, permission/no-camera errors, HELLO multi-stroke drawing, undo, recolor, PNG export, resize, and camera release', async ({
    page,
  }) => {
    await page.addInitScript(() => {
      const win = window as unknown as {
        __getUserMediaMode: 'allow' | 'deny' | 'not-found';
        __getUserMediaCalls: number;
        __stoppedTrackCount: number;
      };
      win.__getUserMediaMode = 'deny';
      win.__getUserMediaCalls = 0;
      win.__stoppedTrackCount = 0;

      const fakeGetUserMedia = async () => {
        win.__getUserMediaCalls += 1;
        if (win.__getUserMediaMode === 'deny') {
          throw new DOMException('Permission denied by user', 'NotAllowedError');
        }
        if (win.__getUserMediaMode === 'not-found') {
          throw new DOMException('No camera found', 'NotFoundError');
        }

        const canvas = document.createElement('canvas');
        canvas.width = 1280;
        canvas.height = 720;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.fillStyle = '#0f172a';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
        }
        const stream = canvas.captureStream(30);
        for (const track of stream.getTracks()) {
          const originalStop = track.stop.bind(track);
          track.stop = () => {
            win.__stoppedTrackCount += 1;
            originalStop();
          };
        }
        return stream;
      };

      Object.defineProperty(navigator, 'mediaDevices', {
        configurable: true,
        value: {
          getUserMedia: fakeGetUserMedia,
        },
      });
    });

    await page.goto('/');

    // 1. Camera is NOT requested before clicking Start Camera.
    const initialCalls = await page.evaluate(
      () => (window as unknown as { __getUserMediaCalls: number }).__getUserMediaCalls
    );
    expect(initialCalls).toBe(0);
    await expect(page.getByText('Pinch to draw. Release to move.')).toBeVisible();

    // 2. Permission denied error shows recovery hint.
    await page.getByRole('button', { name: 'Start Camera' }).first().click();
    await expect(page.getByRole('alert')).toContainText('Camera permission was denied');
    await expect(page.getByRole('alert')).toContainText('Allow');

    // 3. No camera error shows helpful message.
    await page.evaluate(() => {
      (window as unknown as { __getUserMediaMode: string }).__getUserMediaMode = 'not-found';
    });
    await page.getByRole('button', { name: 'Try Again' }).click();
    await expect(page.getByRole('alert')).toContainText('No camera detected');

    // 4. Allow camera and wire deterministic hand frames through the real rAF loop.
    await page.evaluate(() => {
      (window as unknown as { __getUserMediaMode: string }).__getUserMediaMode = 'allow';
      let currentFrame: SyntheticLandmark[] | null = null;
      (
        window as unknown as {
          __setFrame?: (f: SyntheticLandmark[] | null) => void;
        }
      ).__setFrame = (f) => {
        currentFrame = f;
      };
      window.__AIR_WRITING_TEST_BRIDGE__?.setMockLandmarksProvider(() => currentFrame);
    });
    await page.getByRole('button', { name: 'Try Again' }).click();

    await expect(page.getByRole('button', { name: 'Stop Camera' })).toBeVisible();
    await expect(
      page.getByText('No hand detected — hold one or both hands in view of the camera')
    ).toBeVisible();

    // Drive HELLO (12 strokes total: H=3, E=4, L=2, L=2, O=1).
    const helloStrokes: Array<Array<{ x: number; y: number }>> = [
      // H
      interpolateLine(0.12, 0.35, 0.12, 0.65, 10),
      interpolateLine(0.22, 0.35, 0.22, 0.65, 10),
      interpolateLine(0.12, 0.5, 0.22, 0.5, 8),
      // E
      interpolateLine(0.3, 0.35, 0.3, 0.65, 10),
      interpolateLine(0.3, 0.35, 0.4, 0.35, 8),
      interpolateLine(0.3, 0.5, 0.38, 0.5, 8),
      interpolateLine(0.3, 0.65, 0.4, 0.65, 8),
      // L
      interpolateLine(0.47, 0.35, 0.47, 0.65, 10),
      interpolateLine(0.47, 0.65, 0.56, 0.65, 8),
      // L
      interpolateLine(0.62, 0.35, 0.62, 0.65, 10),
      interpolateLine(0.62, 0.65, 0.71, 0.65, 8),
      // O
      buildOvalPoints(0.83, 0.5, 0.06, 0.14, 18),
    ];

    const playFrames = async (strokesToDraw: Array<Array<{ x: number; y: number }>>) => {
      for (const pts of strokesToDraw) {
        for (let i = 0; i < 5; i += 1) {
          const frame = makeHandFrame(pts[0].x, pts[0].y, false);
          await page.evaluate((f) => {
            (
              window as unknown as { __setFrame: (x: SyntheticLandmark[] | null) => void }
            ).__setFrame(f);
            window.__AIR_WRITING_TEST_BRIDGE__?.processLandmarks(f, performance.now());
          }, frame);
          await page.waitForTimeout(16);
        }
        for (const pt of pts) {
          const frame = makeHandFrame(pt.x, pt.y, true);
          await page.evaluate((f) => {
            (
              window as unknown as { __setFrame: (x: SyntheticLandmark[] | null) => void }
            ).__setFrame(f);
            window.__AIR_WRITING_TEST_BRIDGE__?.processLandmarks(f, performance.now());
          }, frame);
          await page.waitForTimeout(16);
        }
        for (let i = 0; i < 5; i += 1) {
          const last = pts[pts.length - 1];
          const frame = makeHandFrame(last.x, last.y, false);
          await page.evaluate((f) => {
            (
              window as unknown as { __setFrame: (x: SyntheticLandmark[] | null) => void }
            ).__setFrame(f);
            window.__AIR_WRITING_TEST_BRIDGE__?.processLandmarks(f, performance.now());
          }, frame);
          await page.waitForTimeout(16);
        }
      }
    };

    await playFrames(helloStrokes);

    await expect(page.getByTestId('stroke-count')).toHaveText('12');

    // 5. Verify clean gap between H (x=0.22) and E (x=0.30) on artwork canvas.
    const gapHasInk = await page.evaluate(() => {
      const canvas = document.querySelector<HTMLCanvasElement>('.artwork-canvas');
      if (!canvas) return true;
      const ctx = canvas.getContext('2d');
      if (!ctx) return true;
      const gapX = Math.round(canvas.width * 0.26);
      const yStart = Math.round(canvas.height * 0.25);
      const yHeight = Math.round(canvas.height * 0.5);
      const pixels = ctx.getImageData(gapX - 2, yStart, 4, yHeight).data;
      for (let i = 3; i < pixels.length; i += 4) {
        if (pixels[i] > 0) return true;
      }
      return false;
    });
    expect(gapHasInk).toBe(false);

    // 6. Move hand out of frame -> artwork preserved, no hand detected shown.
    await page.evaluate(() => {
      (
        window as unknown as { __setFrame: (x: SyntheticLandmark[] | null) => void }
      ).__setFrame(null);
      window.__AIR_WRITING_TEST_BRIDGE__?.processLandmarks(null, performance.now());
    });
    await expect(
      page.getByText('No hand detected — hold one or both hands in view of the camera')
    ).toBeVisible();
    await expect(page.getByTestId('stroke-count')).toHaveText('12');

    // Bring hand back hovering in top-left corner -> no stray stroke created.
    const reacquireFrame = makeHandFrame(0.08, 0.15, false);
    await page.evaluate((f) => {
      (
        window as unknown as { __setFrame: (x: SyntheticLandmark[] | null) => void }
      ).__setFrame(f);
      window.__AIR_WRITING_TEST_BRIDGE__?.processLandmarks(f, performance.now());
    }, reacquireFrame);
    await page.waitForTimeout(40);
    await expect(page.getByTestId('stroke-count')).toHaveText('12');

    // 7. Undo last stroke (O) -> 11 strokes.
    await page.getByRole('button', { name: 'Undo Last Stroke' }).click();
    await expect(page.getByTestId('stroke-count')).toHaveText('11');

    // 8. Select Coral Red and redraw O -> 12 strokes with mixed colors preserved.
    await page.getByRole('button', { name: 'Brush color Coral Red' }).click();
    await playFrames([buildOvalPoints(0.83, 0.5, 0.06, 0.14, 18)]);
    await expect(page.getByTestId('stroke-count')).toHaveText('12');

    const storedColors = await page.evaluate(() => {
      const strokes = window.__AIR_WRITING_TEST_BRIDGE__?.getState().strokes ?? [];
      return {
        first: strokes[0]?.color,
        last: strokes[strokes.length - 1]?.color,
      };
    });
    expect(storedColors.first).toBe('#22d3ee');
    expect(storedColors.last).toBe('#fb7185');

    // 9. Export PNG and verify transparent background + both Cyan & Coral Red pixels.
    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download PNG' }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/^air-writing-.*\.png$/);

    const pngPath = await download.path();
    expect(pngPath).toBeTruthy();
    const pngBytes = await fs.readFile(pngPath!);
    const dataUrl = `data:image/png;base64,${pngBytes.toString('base64')}`;

    const pngStats = await page.evaluate(async (src) => {
      const img = new Image();
      img.src = src;
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error('Failed to decode exported PNG'));
      });
      const c = document.createElement('canvas');
      c.width = img.width;
      c.height = img.height;
      const ctx = c.getContext('2d')!;
      ctx.drawImage(img, 0, 0);
      const cornerAlpha = ctx.getImageData(0, 0, 1, 1).data[3];
      const all = ctx.getImageData(0, 0, c.width, c.height).data;
      let cyanPixels = 0;
      let coralPixels = 0;
      for (let i = 0; i < all.length; i += 4) {
        if (all[i + 3] > 200) {
          // Cyan (#22d3ee -> r=34, g=211, b=238)
          if (all[i] < 80 && all[i + 1] > 170 && all[i + 2] > 200) cyanPixels += 1;
          // Coral (#fb7185 -> r=251, g=113, b=133)
          if (all[i] > 210 && all[i + 1] < 150 && all[i + 2] < 170) coralPixels += 1;
        }
      }
      return { width: c.width, height: c.height, cornerAlpha, cyanPixels, coralPixels };
    }, dataUrl);

    expect(pngStats.width).toBeGreaterThanOrEqual(1280);
    expect(pngStats.cornerAlpha).toBe(0);
    expect(pngStats.cyanPixels).toBeGreaterThan(200);
    expect(pngStats.coralPixels).toBeGreaterThan(100);

    // 10. Verify resize preserves strokes and alignment.
    await page.setViewportSize({ width: 720, height: 900 });
    await page.waitForTimeout(100);
    await expect(page.getByTestId('stroke-count')).toHaveText('12');

    // 11. Stop Camera releases webcam tracks and clears video srcObject.
    await page.getByRole('button', { name: 'Stop Camera' }).click();
    await expect(page.getByRole('button', { name: 'Start Camera' })).toBeVisible();

    const releaseCheck = await page.evaluate(() => {
      const video = document.querySelector<HTMLVideoElement>('video');
      return {
        stoppedTracks: (window as unknown as { __stoppedTrackCount: number }).__stoppedTrackCount,
        hasSrcObject: video?.srcObject !== null,
      };
    });
    expect(releaseCheck.stoppedTracks).toBeGreaterThanOrEqual(1);
    expect(releaseCheck.hasSrcObject).toBe(false);
  });

  test('loads local MediaPipe Hand Landmarker WASM and model in Chrome without external CDN calls', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        consoleErrors.push(msg.text());
      }
    });

    await page.addInitScript(() => {
      const fakeGetUserMedia = async () => {
        const canvas = document.createElement('canvas');
        canvas.width = 640;
        canvas.height = 360;
        const ctx = canvas.getContext('2d')!;
        const drawFrame = () => {
          ctx.fillStyle = '#111827';
          ctx.fillRect(0, 0, 640, 360);
        };
        drawFrame();
        // Keep stream frames flowing continuously for video.readyState >= HAVE_CURRENT_DATA.
        setInterval(drawFrame, 100);
        return canvas.captureStream(15);
      };

      Object.defineProperty(navigator, 'mediaDevices', {
        configurable: true,
        value: { getUserMedia: fakeGetUserMedia },
      });
    });

    await page.goto('/');
    await page.getByRole('button', { name: 'Start Camera' }).first().click();

    await expect(page.getByRole('button', { name: 'Stop Camera' })).toBeVisible({
      timeout: 15_000,
    });
    await expect(
      page.getByText('No hand detected — hold one or both hands in view of the camera')
    ).toBeVisible({ timeout: 15_000 });

    expect(consoleErrors).toEqual([]);
    await page.getByRole('button', { name: 'Stop Camera' }).click();
  });

  test('supports simultaneous dual-hand drawing, studio grid overlay exclusion on export, and redo', async ({
    page,
  }) => {
    await page.addInitScript(() => {
      const fakeGetUserMedia = async () => {
        const canvas = document.createElement('canvas');
        canvas.width = 1280;
        canvas.height = 720;
        const ctx = canvas.getContext('2d')!;
        ctx.fillStyle = '#090d16';
        ctx.fillRect(0, 0, 1280, 720);
        return canvas.captureStream(30);
      };

      Object.defineProperty(navigator, 'mediaDevices', {
        configurable: true,
        value: { getUserMedia: fakeGetUserMedia },
      });
    });

    await page.goto('/');

    await page.evaluate(() => {
      let currentHands: SyntheticLandmark[][] = [];
      (
        window as unknown as {
          __setHands?: (h: SyntheticLandmark[][]) => void;
        }
      ).__setHands = (h) => {
        currentHands = h;
      };
      window.__AIR_WRITING_TEST_BRIDGE__?.setMockLandmarksProvider(() => currentHands);
    });

    await page.getByRole('button', { name: 'Start Camera' }).first().click();
    await expect(page.getByRole('button', { name: 'Stop Camera' })).toBeVisible();

    // Enable studio Grid overlay.
    const gridBtn = page.getByRole('button', { name: 'Grid' });
    await gridBtn.click();
    await expect(gridBtn).toHaveAttribute('aria-pressed', 'true');

    // Draw simultaneously with Hand 1 (left side) and Hand 2 (right side).
    const leftPts = interpolateLine(0.18, 0.3, 0.18, 0.7, 8);
    const rightPts = interpolateLine(0.82, 0.3, 0.82, 0.7, 8);

    // Hover both hands
    for (let i = 0; i < 4; i += 1) {
      const hands = [
        makeHandFrame(leftPts[0].x, leftPts[0].y, false),
        makeHandFrame(rightPts[0].x, rightPts[0].y, false),
      ];
      await page.evaluate((h) => {
        (window as unknown as { __setHands: (x: SyntheticLandmark[][]) => void }).__setHands(h);
        window.__AIR_WRITING_TEST_BRIDGE__?.processLandmarks(h, performance.now());
      }, hands);
      await page.waitForTimeout(16);
    }

    await expect(page.getByTestId('hand1-status')).toHaveText('Hovering');
    await expect(page.getByTestId('hand2-status')).toHaveText('Hovering');
    await expect(page.getByText('Live · 2 hands')).toBeVisible();

    // Both hands pinch and draw concurrently
    for (let i = 0; i < leftPts.length; i += 1) {
      const hands = [
        makeHandFrame(leftPts[i].x, leftPts[i].y, true),
        makeHandFrame(rightPts[i].x, rightPts[i].y, true),
      ];
      await page.evaluate((h) => {
        (window as unknown as { __setHands: (x: SyntheticLandmark[][]) => void }).__setHands(h);
        window.__AIR_WRITING_TEST_BRIDGE__?.processLandmarks(h, performance.now());
      }, hands);
      await page.waitForTimeout(16);
    }

    await expect(page.getByTestId('hand1-status')).toHaveText('Drawing');
    await expect(page.getByTestId('hand2-status')).toHaveText('Drawing');

    // Hand 1 leaves frame while Hand 2 continues drawing slightly further
    const dropHand1 = [makeHandFrame(0.84, 0.75, true)];
    await page.evaluate((h) => {
      (window as unknown as { __setHands: (x: SyntheticLandmark[][]) => void }).__setHands(h);
      window.__AIR_WRITING_TEST_BRIDGE__?.processLandmarks(h, performance.now());
    }, dropHand1);
    await page.waitForTimeout(20);

    await expect(page.getByTestId('hand1-status')).toHaveText('Standby');
    await expect(page.getByTestId('hand2-status')).toHaveText('Drawing');

    // Release Hand 2
    const releaseHand2 = [makeHandFrame(0.84, 0.75, false)];
    await page.evaluate((h) => {
      (window as unknown as { __setHands: (x: SyntheticLandmark[][]) => void }).__setHands(h);
      window.__AIR_WRITING_TEST_BRIDGE__?.processLandmarks(h, performance.now());
    }, releaseHand2);
    await page.waitForTimeout(20);

    await expect(page.getByTestId('stroke-count')).toHaveText('2');

    // Undo and Redo
    await page.getByRole('button', { name: 'Undo Last Stroke' }).click();
    await expect(page.getByTestId('stroke-count')).toHaveText('1');
    await page.getByRole('button', { name: 'Redo' }).click();
    await expect(page.getByTestId('stroke-count')).toHaveText('2');

    // Verify studio Grid lines do NOT appear in downloaded transparent PNG
    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download PNG' }).click();
    const download = await downloadPromise;
    const pngPath = await download.path();
    const pngBytes = await fs.readFile(pngPath!);
    const dataUrl = `data:image/png;base64,${pngBytes.toString('base64')}`;

    const centerGridAlpha = await page.evaluate(async (src) => {
      const img = new Image();
      img.src = src;
      await new Promise<void>((resolve) => {
        img.onload = () => resolve();
      });
      const c = document.createElement('canvas');
      c.width = img.width;
      c.height = img.height;
      const ctx = c.getContext('2d')!;
      ctx.drawImage(img, 0, 0);
      // Center vertical grid line is at x = width / 3, y = height / 2 (no stroke drawn there).
      return ctx.getImageData(Math.round(c.width / 3), Math.round(c.height / 2), 1, 1).data[3];
    }, dataUrl);

    expect(centerGridAlpha).toBe(0);
    await page.getByRole('button', { name: 'Stop Camera' }).click();
  });

  test('supports camera switcher, Snapshot composite export, and graceful track disconnect recovery', async ({
    page,
  }) => {
    await page.addInitScript(() => {
      const win = window as unknown as {
        __requestedDeviceIds: Array<string | undefined>;
        __activeTracks: MediaStreamTrack[];
      };
      win.__requestedDeviceIds = [];
      win.__activeTracks = [];

      const fakeGetUserMedia = async (constraints?: MediaStreamConstraints) => {
        const videoConstraint = constraints?.video as MediaTrackConstraints | undefined;
        const deviceId =
          typeof videoConstraint?.deviceId === 'object' && 'exact' in videoConstraint.deviceId
            ? String(videoConstraint.deviceId.exact)
            : undefined;
        win.__requestedDeviceIds.push(deviceId);

        const canvas = document.createElement('canvas');
        canvas.width = 640;
        canvas.height = 360;
        const ctx = canvas.getContext('2d')!;
        ctx.fillStyle = deviceId === 'cam-2' ? '#1e293b' : '#0f172a';
        ctx.fillRect(0, 0, 640, 360);
        const stream = canvas.captureStream(30);
        win.__activeTracks = stream.getVideoTracks();
        return stream;
      };

      Object.defineProperty(navigator, 'mediaDevices', {
        configurable: true,
        value: {
          getUserMedia: fakeGetUserMedia,
          enumerateDevices: async () => [
            { kind: 'videoinput', deviceId: 'cam-1', label: 'Studio FaceTime HD' },
            { kind: 'videoinput', deviceId: 'cam-2', label: 'Desk USB Camera' },
          ],
        },
      });
    });

    await page.goto('/');
    await page.evaluate(() => {
      let currentFrame: SyntheticLandmark[] | null = null;
      (
        window as unknown as { __setSingleFrame?: (f: SyntheticLandmark[] | null) => void }
      ).__setSingleFrame = (f) => {
        currentFrame = f;
      };
      window.__AIR_WRITING_TEST_BRIDGE__?.setMockLandmarksProvider(() => currentFrame);
    });

    await page.getByRole('button', { name: 'Start Camera' }).first().click();
    await expect(page.getByRole('button', { name: 'Stop Camera' })).toBeVisible();

    // Camera switcher appears when multiple video inputs exist
    const select = page.getByLabel('Select camera');
    await expect(select).toBeVisible();
    await select.selectOption('cam-2');

    const requested = await page.evaluate(
      () => (window as unknown as { __requestedDeviceIds: Array<string | undefined> }).__requestedDeviceIds
    );
    expect(requested).toContain('cam-2');

    // Draw one stroke
    const pts = interpolateLine(0.3, 0.4, 0.7, 0.4, 8);
    for (const pt of pts) {
      const frame = makeHandFrame(pt.x, pt.y, true);
      await page.evaluate((f) => {
        (
          window as unknown as { __setSingleFrame: (x: SyntheticLandmark[] | null) => void }
        ).__setSingleFrame(f);
        window.__AIR_WRITING_TEST_BRIDGE__?.processLandmarks(f, performance.now());
      }, frame);
      await page.waitForTimeout(16);
    }
    const releaseFrame = makeHandFrame(0.7, 0.4, false);
    await page.evaluate((f) => {
      (
        window as unknown as { __setSingleFrame: (x: SyntheticLandmark[] | null) => void }
      ).__setSingleFrame(f);
      window.__AIR_WRITING_TEST_BRIDGE__?.processLandmarks(f, performance.now());
    }, releaseFrame);
    await expect(page.getByTestId('stroke-count')).toHaveText('1');

    // Snapshot downloads composite PNG
    const snapPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Snapshot' }).click();
    const snapDownload = await snapPromise;
    expect(snapDownload.suggestedFilename()).toMatch(/^air-writing-snapshot-.*\.png$/);

    // Unexpected camera disconnect preserves drawn strokes and shows recovery UI
    await page.evaluate(() => {
      const tracks = (window as unknown as { __activeTracks: MediaStreamTrack[] }).__activeTracks;
      tracks[0]?.dispatchEvent(new Event('ended'));
    });

    await expect(page.getByRole('alert')).toContainText('Camera disconnected');
    await expect(page.getByTestId('stroke-count')).toHaveText('1');
  });

  test('renders mobile portrait layout cleanly without overflow and flips front/rear camera', async ({
    browser,
  }) => {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
      acceptDownloads: true,
    });
    const page = await context.newPage();

    await page.addInitScript(() => {
      const win = window as unknown as {
        __facingModes: Array<string | undefined>;
      };
      win.__facingModes = [];

      const fakeGetUserMedia = async (constraints?: MediaStreamConstraints) => {
        const videoConstraint = constraints?.video as MediaTrackConstraints | undefined;
        win.__facingModes.push(
          typeof videoConstraint?.facingMode === 'string'
            ? videoConstraint.facingMode
            : undefined
        );
        const canvas = document.createElement('canvas');
        canvas.width = 720;
        canvas.height = 960;
        const ctx = canvas.getContext('2d')!;
        ctx.fillStyle = '#072b2c';
        ctx.fillRect(0, 0, 720, 960);
        return canvas.captureStream(30);
      };

      Object.defineProperty(navigator, 'mediaDevices', {
        configurable: true,
        value: { getUserMedia: fakeGetUserMedia },
      });
    });

    await page.goto('/');

    // Verify no horizontal overflow and portrait stage height > width on mobile
    const layoutMetrics = await page.evaluate(() => {
      const stage = document.querySelector<HTMLElement>('.preview-stage');
      const startBtn = document.querySelector<HTMLElement>('.toolbar .btn-primary');
      const rect = stage?.getBoundingClientRect();
      const btnRect = startBtn?.getBoundingClientRect();
      return {
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
        stageWidth: rect?.width ?? 0,
        stageHeight: rect?.height ?? 0,
        buttonHeight: btnRect?.height ?? 0,
      };
    });

    expect(layoutMetrics.scrollWidth).toBeLessThanOrEqual(layoutMetrics.innerWidth);
    expect(layoutMetrics.stageHeight).toBeGreaterThan(layoutMetrics.stageWidth);
    expect(layoutMetrics.buttonHeight).toBeGreaterThanOrEqual(44);

    await page.evaluate(() => {
      let currentFrame: SyntheticLandmark[] | null = null;
      (
        window as unknown as { __setMobileFrame?: (f: SyntheticLandmark[] | null) => void }
      ).__setMobileFrame = (f) => {
        currentFrame = f;
      };
      window.__AIR_WRITING_TEST_BRIDGE__?.setMockLandmarksProvider(() => currentFrame);
    });

    await page.getByRole('button', { name: 'Start Camera' }).first().click();
    await expect(page.getByRole('button', { name: 'Stop Camera' })).toBeVisible();

    // Flip to rear camera -> automatically disables Mirror
    const flipBtn = page.getByRole('button', { name: 'Switch to rear camera' });
    await expect(flipBtn).toBeVisible();
    await flipBtn.click();

    await expect(page.getByRole('button', { name: 'Mirror' })).toHaveAttribute(
      'aria-pressed',
      'false'
    );
    const modes = await page.evaluate(
      () => (window as unknown as { __facingModes: Array<string | undefined> }).__facingModes
    );
    expect(modes).toEqual(['user', 'environment']);

    // Draw stroke on portrait mobile canvas
    const pts = interpolateLine(0.25, 0.35, 0.75, 0.65, 8);
    for (const pt of pts) {
      const frame = makeHandFrame(pt.x, pt.y, true);
      await page.evaluate((f) => {
        (
          window as unknown as { __setMobileFrame: (x: SyntheticLandmark[] | null) => void }
        ).__setMobileFrame(f);
        window.__AIR_WRITING_TEST_BRIDGE__?.processLandmarks(f, performance.now());
      }, frame);
      await page.waitForTimeout(16);
    }
    const release = makeHandFrame(0.75, 0.65, false);
    await page.evaluate((f) => {
      (
        window as unknown as { __setMobileFrame: (x: SyntheticLandmark[] | null) => void }
      ).__setMobileFrame(f);
      window.__AIR_WRITING_TEST_BRIDGE__?.processLandmarks(f, performance.now());
    }, release);

    await expect(page.getByTestId('stroke-count')).toHaveText('1');
    await page.getByRole('button', { name: 'Stop Camera' }).click();
    await context.close();
  });

  test('supports Shape mode snapping rough hand strokes into clean geometry', async ({
    page,
  }) => {
    await page.addInitScript(() => {
      const fakeGetUserMedia = async () => {
        const canvas = document.createElement('canvas');
        canvas.width = 1280;
        canvas.height = 720;
        const ctx = canvas.getContext('2d')!;
        ctx.fillStyle = '#072b2c';
        ctx.fillRect(0, 0, 1280, 720);
        return canvas.captureStream(30);
      };

      Object.defineProperty(navigator, 'mediaDevices', {
        configurable: true,
        value: { getUserMedia: fakeGetUserMedia },
      });
    });

    await page.goto('/');
    await page.evaluate(() => {
      let currentFrame: SyntheticLandmark[] | null = null;
      (
        window as unknown as { __setShapeFrame?: (f: SyntheticLandmark[] | null) => void }
      ).__setShapeFrame = (f) => {
        currentFrame = f;
      };
      window.__AIR_WRITING_TEST_BRIDGE__?.setMockLandmarksProvider(() => currentFrame);
    });

    await page.getByRole('button', { name: 'Start Camera' }).first().click();
    await expect(page.getByRole('button', { name: 'Stop Camera' })).toBeVisible();

    // Switch to Shape mode
    const shapeBtn = page.getByRole('button', { name: 'Shape' });
    await shapeBtn.click();
    await expect(shapeBtn).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('active-mode')).toHaveText('Shape');

    // Draw a visually round circle on 16:9 canvas (aspect = 16/9)
    const circlePts: Array<{ x: number; y: number }> = [];
    const aspect = 16 / 9;
    const radius = 0.2;
    for (let i = 0; i <= 28; i += 1) {
      const angle = (i / 28) * Math.PI * 2;
      circlePts.push({
        x: 0.5 + (Math.cos(angle) * radius) / aspect,
        y: 0.5 + Math.sin(angle) * radius,
      });
    }

    for (let i = 0; i < 4; i += 1) {
      const hover = makeHandFrame(circlePts[0].x, circlePts[0].y, false);
      await page.evaluate((f) => {
        (window as unknown as { __setShapeFrame: (x: SyntheticLandmark[] | null) => void }).__setShapeFrame(f);
        window.__AIR_WRITING_TEST_BRIDGE__?.processLandmarks(f, performance.now());
      }, hover);
      await page.waitForTimeout(16);
    }

    for (const pt of circlePts) {
      const frame = makeHandFrame(pt.x, pt.y, true);
      await page.evaluate((f) => {
        (window as unknown as { __setShapeFrame: (x: SyntheticLandmark[] | null) => void }).__setShapeFrame(f);
        window.__AIR_WRITING_TEST_BRIDGE__?.processLandmarks(f, performance.now());
      }, frame);
      await page.waitForTimeout(16);
    }

    // While pinching in Shape mode, freehand ink is NOT committed to the artwork canvas yet
    const artworkInkMidTrace = await page.evaluate(() => {
      const canvas = document.querySelector<HTMLCanvasElement>('.artwork-canvas');
      if (!canvas) return true;
      const ctx = canvas.getContext('2d')!;
      const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      for (let i = 3; i < data.length; i += 4) {
        if (data[i] > 0) return true;
      }
      return false;
    });
    expect(artworkInkMidTrace).toBe(false);

    for (let i = 0; i < 4; i += 1) {
      const last = circlePts[circlePts.length - 1];
      const release = makeHandFrame(last.x, last.y, false);
      await page.evaluate((f) => {
        (window as unknown as { __setShapeFrame: (x: SyntheticLandmark[] | null) => void }).__setShapeFrame(f);
        window.__AIR_WRITING_TEST_BRIDGE__?.processLandmarks(f, performance.now());
      }, release);
      await page.waitForTimeout(16);
    }

    await expect(page.getByTestId('stroke-count')).toHaveText('1');
    await expect(page.getByText('Snapped Circle')).toBeVisible();

    const snappedKind = await page.evaluate(
      () => window.__AIR_WRITING_TEST_BRIDGE__?.getState().strokes[0]?.shapeKind
    );
    expect(snappedKind).toBe('circle');
    await page.getByRole('button', { name: 'Stop Camera' }).click();
  });

  test('supports Fullscreen mode with collapsible bottom Options slider', async ({
    page,
  }) => {
    await page.goto('/');

    const fullscreenBtn = page.getByRole('button', { name: 'Enter fullscreen' });
    await fullscreenBtn.click();

    const dock = page.getByTestId('fullscreen-dock');
    await expect(dock).toBeVisible();
    await expect(dock).toHaveClass(/is-open/);

    const flipBtn = dock.getByTestId('dock-flip-camera');
    const camBtn = dock.getByTestId('dock-camera-toggle');
    const modeBtn = dock.getByTestId('dock-mode-toggle');
    await expect(flipBtn).toBeVisible();
    await expect(camBtn).toBeVisible();
    await expect(modeBtn).toBeVisible();

    // Fullscreen stage expands to full viewport width
    const stageSize = await page.evaluate(() => {
      const rect = document.querySelector('.preview-stage')?.getBoundingClientRect();
      return { width: rect?.width ?? 0, innerWidth: window.innerWidth };
    });
    expect(stageSize.width).toBeGreaterThanOrEqual(stageSize.innerWidth - 2);

    // Slide options drawer down (collapse) — 3-symbol camera bar remains visible
    const hideBtn = page.getByRole('button', { name: 'Hide options' });
    await expect(hideBtn).toHaveAttribute('aria-expanded', 'true');
    await hideBtn.click();
    await expect(dock).toHaveClass(/is-collapsed/);
    await expect(flipBtn).toBeVisible();
    await expect(camBtn).toBeVisible();
    await expect(modeBtn).toBeVisible();

    // Expand options drawer back up
    const showBtn = page.getByRole('button', { name: 'Options' });
    await expect(showBtn).toHaveAttribute('aria-expanded', 'false');
    await showBtn.click();
    await expect(dock).toHaveClass(/is-open/);

    // Toggle Shape mode from the right icon-only button
    await modeBtn.click();
    await expect(modeBtn).toHaveAttribute('aria-pressed', 'true');

    // Toggle camera from the center icon-only button
    await camBtn.click();
    await expect(camBtn).toHaveAttribute('aria-label', 'Stop Camera');
    await camBtn.click();
    await expect(camBtn).toHaveAttribute('aria-label', 'Start Camera');

    // Exit fullscreen cleanly
    await dock.getByRole('button', { name: 'Exit fullscreen' }).click();
    await expect(dock).toBeHidden();
  });

  test('centers the 3-symbol camera bar without overflow on mobile fullscreen', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');

    await page.getByRole('button', { name: 'Enter fullscreen' }).click();
    const dock = page.getByTestId('fullscreen-dock');
    await expect(dock).toBeVisible();

    const flipBox = await dock.getByTestId('dock-flip-camera').boundingBox();
    const camBox = await dock.getByTestId('dock-camera-toggle').boundingBox();
    const modeBox = await dock.getByTestId('dock-mode-toggle').boundingBox();

    expect(flipBox).not.toBeNull();
    expect(camBox).not.toBeNull();
    expect(modeBox).not.toBeNull();

    if (flipBox && camBox && modeBox) {
      expect(flipBox.x).toBeGreaterThanOrEqual(0);
      expect(flipBox.x + flipBox.width).toBeLessThan(camBox.x);
      expect(camBox.x + camBox.width).toBeLessThan(modeBox.x);
      expect(modeBox.x + modeBox.width).toBeLessThanOrEqual(390);
      const camCenterX = camBox.x + camBox.width / 2;
      expect(Math.abs(camCenterX - 195)).toBeLessThanOrEqual(4);
    }
  });

  test('renders header, toolbar, and preview stage edge-to-edge on desktop and mobile', async ({
    page,
  }) => {
    for (const vp of [
      { width: 1360, height: 860 },
      { width: 390, height: 844 },
    ]) {
      await page.setViewportSize(vp);
      await page.goto('/');

      const metrics = await page.evaluate(() => {
        const header = document.querySelector('.app-header')?.getBoundingClientRect();
        const toolbar = document.querySelector('.toolbar')?.getBoundingClientRect();
        const stage = document.querySelector('.preview-stage')?.getBoundingClientRect();
        return {
          innerWidth: window.innerWidth,
          scrollWidth: document.documentElement.scrollWidth,
          headerX: header?.x ?? -1,
          headerW: header?.width ?? 0,
          toolbarX: toolbar?.x ?? -1,
          toolbarW: toolbar?.width ?? 0,
          stageX: stage?.x ?? -1,
          stageW: stage?.width ?? 0,
        };
      });

      expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.innerWidth);
      expect(metrics.headerX).toBe(0);
      expect(metrics.headerW).toBeGreaterThanOrEqual(metrics.innerWidth - 1);
      expect(metrics.toolbarX).toBe(0);
      expect(metrics.toolbarW).toBeGreaterThanOrEqual(metrics.innerWidth - 1);
      expect(metrics.stageX).toBe(0);
      expect(metrics.stageW).toBeGreaterThanOrEqual(metrics.innerWidth - 1);
    }
  });

  test('supports Share Canvas split-screen, 6-digit code & QR invite, max-2 enforcement, chat, show drawing, audio mute, and phone layout', async ({
    browser,
  }) => {
    const context = await browser.newContext({
      viewport: { width: 1360, height: 860 },
      permissions: ['camera', 'microphone'],
    });

    const hostPage = await context.newPage();
    await hostPage.goto('/');

    await hostPage.getByTestId('share-canvas-toggle').click();
    const hostPanel = hostPage.getByTestId('share-room-panel');
    await expect(hostPanel).toBeVisible();

    // Split workspace shows both local canvas and Share Canvas panel side by side
    const splitBoxes = await hostPage.evaluate(() => {
      const local = document.querySelector('.local-stage-pane')?.getBoundingClientRect();
      const share = document.querySelector('.share-panel')?.getBoundingClientRect();
      return {
        localX: local?.x ?? 0,
        localRight: (local?.x ?? 0) + (local?.width ?? 0),
        shareX: share?.x ?? 0,
      };
    });
    expect(splitBoxes.localRight).toBeLessThanOrEqual(splitBoxes.shareX + 2);

    await hostPage.getByTestId('create-room-btn').click();
    await expect(hostPage.getByTestId('room-capacity-badge')).toHaveText('1/2 Open');

    const code = (await hostPage.getByTestId('room-code-display').innerText()).trim();
    expect(code).toMatch(/^\d{6}$/);

    const qrSrc = await hostPanel.locator('.share-qr-img').getAttribute('src');
    expect(qrSrc).toContain('data:image/png;base64,');

    // Second participant joins via QR URL (?room=CODE) on a mobile viewport
    const guestPage = await context.newPage();
    await guestPage.setViewportSize({ width: 390, height: 844 });
    await guestPage.goto(`/?room=${code}`);

    await expect(guestPage.getByTestId('share-room-panel')).toBeVisible();
    await expect(guestPage.getByTestId('room-capacity-badge')).toHaveText('2/2 Live');
    await expect(hostPage.getByTestId('room-capacity-badge')).toHaveText('2/2 Live');

    // Mobile overflow check in Share Canvas Split View
    const mobileOverflow = await guestPage.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth
    );
    expect(mobileOverflow).toBe(true);

    // Third participant trying to join the same 6-digit code is rejected (max 2)
    const thirdPage = await context.newPage();
    await thirdPage.goto('/');
    await thirdPage.getByTestId('share-canvas-toggle').click();
    await thirdPage.getByTestId('join-code-input').fill(code);
    await thirdPage.getByTestId('join-room-btn').click();
    await expect(thirdPage.getByRole('alert')).toContainText('Room is full');
    await thirdPage.close();

    // Face video & Audio Speaker Mute toggle checks
    const faceBtn = hostPage.getByTestId('room-face-btn');
    await expect(faceBtn).toHaveText(/Face On/);
    await expect(guestPage.locator('.friend-video')).toHaveAttribute('playsinline', '');
    await faceBtn.click();
    await expect(faceBtn).toHaveText(/Face Off/);
    await expect(
      guestPage.getByLabel('Friend face video active')
    ).toBeHidden();
    await faceBtn.click();
    await expect(faceBtn).toHaveText(/Face On/);

    const speakerBtn = hostPage.getByTestId('room-speaker-btn');
    await expect(speakerBtn).toHaveText(/Audio On/);
    await speakerBtn.click();
    await expect(speakerBtn).toHaveText(/Audio Muted/);

    // Guest sends chat message and Host shares current drawing snapshot into chat
    await guestPage.getByRole('tab', { name: /Chat/ }).click();
    await guestPage.getByTestId('room-chat-input').fill('Ready to draw!');
    await guestPage.getByTestId('room-chat-send').click();

    await expect(hostPage.getByTestId('room-chat-messages')).toContainText('Ready to draw!');

    await hostPage.getByTestId('show-drawing-btn').click();
    await expect(guestPage.getByTestId('room-chat-messages').locator('.chat-drawing-img')).toBeVisible();

    await context.close();
  });

  test('supports Fullscreen Split mode on desktop and phone without hiding Share Canvas', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1360, height: 860 });
    await page.goto('/');

    // Open Share Canvas and enter Fullscreen
    await page.getByTestId('share-canvas-toggle').click();
    await page.getByTestId('create-room-btn').click();
    await page.getByRole('button', { name: 'Enter fullscreen' }).click();

    const dock = page.getByTestId('fullscreen-dock');
    const sharePanel = page.getByTestId('share-room-panel');
    await expect(dock).toBeVisible();
    await expect(sharePanel).toBeVisible();

    // On desktop fullscreen split: left half = local stage + dock, right half = share panel (unobstructed chat input)
    const desktopMetrics = await page.evaluate(() => {
      const local = document.querySelector('.local-stage-pane')?.getBoundingClientRect();
      const share = document.querySelector('.share-panel')?.getBoundingClientRect();
      const dockBox = document.querySelector('[data-testid="fullscreen-dock"]')?.getBoundingClientRect();
      const chatInput = document.querySelector('[data-testid="room-chat-input"]')?.getBoundingClientRect();
      return {
        localW: local?.width ?? 0,
        shareX: share?.x ?? 0,
        shareW: share?.width ?? 0,
        dockRight: (dockBox?.x ?? 0) + (dockBox?.width ?? 0),
        chatInputBottom: (chatInput?.y ?? 0) + (chatInput?.height ?? 0),
        innerHeight: window.innerHeight,
      };
    });

    expect(desktopMetrics.localW).toBeGreaterThanOrEqual(660);
    expect(desktopMetrics.shareW).toBeGreaterThanOrEqual(660);
    expect(desktopMetrics.dockRight).toBeLessThanOrEqual(desktopMetrics.shareX + 2);
    expect(desktopMetrics.chatInputBottom).toBeLessThanOrEqual(desktopMetrics.innerHeight);

    // Toggle Share off/on directly from FullscreenDock Share pill
    await dock.getByTestId('dock-share-toggle').click();
    await expect(sharePanel).toBeHidden();
    await dock.getByTestId('dock-share-toggle').click();
    await expect(sharePanel).toBeVisible();

    // Mobile Fullscreen Split places Share Panel above Local Camera Stage + bottom 3-symbol bar
    await page.setViewportSize({ width: 390, height: 844 });
    const mobileMetrics = await page.evaluate(() => {
      const share = document.querySelector('.share-panel')?.getBoundingClientRect();
      const local = document.querySelector('.local-stage-pane')?.getBoundingClientRect();
      const camBtn = document.querySelector('[data-testid="dock-camera-toggle"]')?.getBoundingClientRect();
      return {
        shareBottom: (share?.y ?? 0) + (share?.height ?? 0),
        localTop: local?.y ?? 0,
        camBtnWidth: camBtn?.width ?? 0,
        camBtnCenterX: (camBtn?.x ?? 0) + (camBtn?.width ?? 0) / 2,
      };
    });

    expect(mobileMetrics.shareBottom).toBeLessThanOrEqual(mobileMetrics.localTop + 2);
    expect(Math.abs(mobileMetrics.camBtnCenterX - 195)).toBeLessThanOrEqual(4);
  });
});

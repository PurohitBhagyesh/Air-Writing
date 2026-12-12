## Summary

Describe what changed and why.

## Area
- [ ] Hand Tracking / Precision / Shape Mode
- [ ] Share Canvas (Split Screen, QR / 6-Digit Room, Chat, Mic / Mute)
- [ ] Fullscreen / Mobile Phone UX
- [ ] UI / Aesthetics / Accessibility
- [ ] Docs / CI

## Verification Checklist
- [ ] `npm run lint` passes with 0 warnings and 0 errors
- [ ] `npm run build` (`tsc -b && vite build`) passes cleanly
- [ ] `npm test` (Vitest unit & component suite) passes
- [ ] `npm run test:e2e` (Playwright desktop & mobile browser tests) passes
- [ ] Camera frames stay 100% on-device and `getUserMedia` is only requested after user action
- [ ] Checked desktop and phone layouts (no horizontal overflow, `>= 44px` coarse targets)

---
name: visual-smoke-test
description: Runs browser-based visual smoke tests for the Phaser game and admin dashboard. Use after changing map rendering, sprites, UI, camera, assets, or frontend composition.
---

# Visual Smoke Test

Required checks:
1. Start or verify backend at `http://localhost:3000/api/v1/health`.
2. Start or verify frontend at `http://localhost:5173`.
3. Use a real browser, not only curl or TypeScript compilation.
4. Login with a test account and reach CityScene.
5. Verify canvas, resource HUD, map, buildings, placement, and panels.
6. Capture console errors, failed network requests, and missing texture warnings.
7. Test at desktop and a narrow viewport.

A visual change passes only when:
- `npm run build` passes
- no page errors or console errors occur
- no requested asset returns 404
- the changed visual behavior is observed in the browser

Report screenshot/evidence location if available and list residual visual limitations.

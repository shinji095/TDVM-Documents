# Playtest Report — Asset Pipeline Milestone

## Scope

Validate the asset audit, processed Town Pack sheets, Phaser preload, frame
catalog, and Rome/Egypt city startup path.

## Environment

- Frontend: `http://localhost:5173`
- Backend: `http://localhost:3000/api/v1`
- Browser smoke runner: Playwright Chromium
- Asset pack: Screaming Brain Studios Isometric Town Pack, CC0/Public Domain

## Checks

| Check | Result |
|---|---|
| `npm run asset:audit` | PASS — 11 manifest entries, all files present |
| Processed PNG alpha | PASS — color type 6 RGBA |
| `npm run build` | PASS — TypeScript/Vite build succeeds |
| Rome login/city | PASS — Phaser canvas, resource HUD, no console errors |
| Egypt login/city | PASS — Phaser canvas, resource HUD, no console errors |
| Vendor source preserved | PASS |
| License recorded | PASS |

## Evidence

```text
ROME canvas=1 resources=4 errors=0
EGYPT canvas=1 resources=4 errors=0
```

## Remaining Risks

- Town Pack frame mappings are marked `PROVISIONAL`; each building needs art
  review against the sheet before release.
- The pack provides generic town tiles, not civilization-specific architecture.
- The roof sheet has not yet been composed with wall frames.

## Next Art Pass

1. Review each catalog frame in a visual contact sheet.
2. Select approved frames per building footprint.
3. Add floor/overworld/object packs from the same author if needed.
4. Compose roof/wall variants where useful.
5. Replace `PROVISIONAL` with `APPROVED` only after browser visual review.

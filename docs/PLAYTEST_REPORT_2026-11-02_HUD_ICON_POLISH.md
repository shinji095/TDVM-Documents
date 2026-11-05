# Playtest Report — City HUD & Build Panel Icon/Chrome Polish

## Build state

- Branch: working tree on top of commit `31f9183` (Initial commit).
- Changes: `apps/web-game/src/ui/icons.ts` (new), `apps/web-game/src/ui/styles/main.css`,
  `apps/web-game/src/ui/screens/CityHud.ts`, `apps/web-game/src/ui/panels/BuildMenuPanel.ts`,
  `apps/web-game/src/game/scenes/CityScene.ts`.
- `npx tsc --noEmit`: PASS.
- `npm run build` (tsc + vite build): PASS, no new warnings beyond pre-existing
  Phaser bundle size notice (unrelated to this change).

## Environment

- Backend: NestJS at `http://localhost:3000`, `GET /api/v1/health` → `{"status":"ok","database":"ok"}`.
- Frontend: Vite dev server at `http://localhost:5173`.
- Database: local PostgreSQL 14, `civilization_dev`, already seeded/migrated.
- Test account: freshly registered account per run (`demo_<timestamp>@test.com`), civilization **EGYPT** selected during the flow.

## Flow tested

1. Load `/` → Login screen.
2. Switch to Register, create a new account, submit.
3. Land on Civilization Select screen, pick a civilization card.
4. Land on CityScene — HUD top bar (resources + player chip), HUD bottom bar
   (Build/Army/World/Quests/Logout), open Build panel.
5. Repeat at a narrow viewport (390x844, iPhone-sized) to check for overflow/clipping.

All steps driven via Playwright (Chromium), with console/pageerror/failed-request
listeners attached for the full session.

## Scope of this pass

Only the **City HUD (top/bottom bars) and Build Menu panel** were polished, as
agreed with the user. Login screen, Civilization Select screen, Army/World/Quest
panels, and modals were **not** touched in this pass and still use the prior
flat styling / emoji-free-but-unpolished state where applicable.

## What changed

1. **Icon system (`src/ui/icons.ts`)** — 9 original, hand-authored inline SVG
   icons (4 resource: gold/wood/stone/food; 5 HUD actions: build/army/world/quest/logout).
   These are newly drawn for this project specifically to avoid any third-party
   licensing exposure (see "Asset sourcing" below for why this path was chosen
   over bundling a found icon pack).
2. **CSS design tokens (`main.css`)** — added `:root` CSS variables for the
   wood/bronze/parchment palette already defined conceptually in
   `docs/ART_BIBLE.md`, plus a `body[data-civ]` accent-color switch for
   ROME/EGYPT/PERSIA/ZHONGGUO so the HUD highlight color shifts per civilization
   (previously the HUD was a single fixed brown regardless of civilization).
   Added a Google Fonts `Cinzel` display font for headers/panel titles.
3. **HUD chrome rework** — resource chips now show a round bronze medallion
   with the resource icon instead of a flat color dot; HUD bottom buttons are
   now icon+label stacked buttons with carved-wood bevel shadows instead of
   plain gradient pills with emoji text; logout button gets a distinct red-bronze
   border treatment.
4. **Build panel rework** — side-panel header/background use the same wood/bronze
   gradient + inset shadow language; cost chips now show a resource icon instead
   of a text-only `WOOD: 400` string.
5. **`CityScene.ts`** — sets `document.body.dataset.civ` to the player's
   civilization code on city load, wiring the new CSS variable theme to the
   already-existing `civilization-theme.ts` data (previously that data only
   drove Phaser tile/building colors, never the HTML/CSS HUD).

## Asset sourcing (why no downloaded icon pack)

An icon-pack search (OpenGameArt + itch.io) was done before writing any code.
Result: no CC0 pack covered all 9 needed icons in a hand-illustrated style
matching the Art Bible. Closest candidates were CC-BY-SA (share-alike
obligation on derivatives) or pixel-art style (visual mismatch). Given the
user's explicit "phải ở mức có thể thương mại được" requirement, the safest
choice was 9 original SVGs authored directly for this repo — zero attribution
burden, zero share-alike risk, exact palette match.

## Verification evidence (Playwright, this session)

- `tsc --noEmit`: 0 errors.
- `vite build`: success, `dist/assets/main-*.css` includes the new rules.
- Desktop run (1440x900): `resource chips: 4`, `medallion svgs: 4`,
  `hud icon svgs: 5`, `cost-chip icon svgs: 27`, `body[data-civ]=EGYPT`.
  HUD button text confirmed emoji-free (`Xây dựng`, `Quân đội`, `Thế giới`,
  `Nhiệm vụ`, `Đăng xuất`).
- `CONSOLE_ERRORS: []`, `FAILED_REQUESTS: []` for the full flow (register →
  civ select → city → open build panel), including the Google Fonts CDN request.
- Narrow viewport (390x844): `overflowX: false`, side panel stays within
  viewport bounds (`right: 374` on a 390px-wide screen), resource bar wraps
  onto a second row via existing `flex-wrap` rather than overflowing or clipping.

Screenshots were captured by the automated browser session but **could not be
visually reviewed by me** — my current model does not support image input.
The claims above are verified via DOM assertions (element counts, computed
layout rects, console/network listeners), not visual inspection. A human or
an image-capable reviewer should still eyeball the screenshots before calling
this commercial-ready.

## Known limitations / explicitly NOT done in this pass

- Login screen, Civilization Select screen, Army/World/Quest side panels, and
  the Battle Result / Building Detail modals still use the prior CSS and are
  visually inconsistent with the new HUD/Build panel treatment. This was a
  deliberate scope decision (user chose "City HUD + Build panel" as the pilot).
- No new building/unit icons were added — only resource + 5 HUD actions.
- `Cinzel` is loaded from Google Fonts CDN at runtime; for an offline/self-hosted
  production build this should be vendored locally (same pattern as the
  Screaming Brain Studios assets) rather than fetched from `fonts.googleapis.com`.
- This is an "integration + icon/chrome polish" pass, not a full art-quality
  pass — it does not include new building/terrain art, and does not change the
  underlying Phaser isometric rendering.

## Recommended next polish pass

1. Visual review of the captured screenshots by a human or image-capable tool.
2. Apply the same wood/bronze/icon language to Login, Civilization Select,
   and the remaining side panels (Army/World/Quest) for visual consistency.
3. Vendor the `Cinzel` font file locally instead of a CDN `@import`.
4. Consider adding building-specific icons (currently BuildMenuPanel only
   shows resource cost icons, not a per-building icon/thumbnail).

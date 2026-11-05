---
name: asset-audit
description: Audits frontend game assets, sprite catalogs, dimensions, transparency, licenses, and Phaser references. Use when adding vendor art, processing a spritesheet, or diagnosing missing/bad visuals.
---

# Asset Audit Workflow

Inspect:
- `apps/web-game/public/assets/manifest.json`
- `apps/web-game/public/assets/licenses/credits.md`
- `apps/web-game/public/assets/vendor/`
- `apps/web-game/public/assets/processed/`
- `apps/web-game/src/game/data/`
- Phaser preload and render references.

Check:
- every referenced file exists
- original vendor files are preserved
- processed files have the intended alpha channel
- frame dimensions match the catalog
- anchors and footprint mappings are documented
- license is compatible with the intended distribution
- no Terra Militaris/Ministry of War proprietary extraction is present

Return findings grouped as blocking, warning, and accepted.

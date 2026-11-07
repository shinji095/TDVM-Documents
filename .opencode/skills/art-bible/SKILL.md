---
name: art-bible
description: Creates or updates the Civilization visual art bible. Use when defining the style, palette, camera, sprite dimensions, terrain, building, UI, or civilization-specific visual rules.
---

# Art Bible Workflow

Use `docs/ART_BIBLE.md` as the source of truth.

Before editing:
- Read `docs/GDD.md`, `docs/ARCHITECTURE.md`, and the current frontend renderer.
- Preserve the ancient strategy/MMORTS direction.
- Separate inspiration from copied proprietary assets.

The art bible must define:
- camera and isometric ratio
- viewport and zoom policy
- tile/footprint dimensions
- anchor and depth rules
- light/shadow direction
- terrain palette and transitions
- building silhouette rules
- Rome/Egypt/Persia/Zhongguo identity
- UI frame and typography rules
- asset naming and license requirements
- visual QA acceptance criteria

After editing, point out which current assets violate the bible and list the smallest next art tasks.

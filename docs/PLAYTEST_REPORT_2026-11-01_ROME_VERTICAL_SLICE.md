# Playtest Report — Rome Vertical Slice

## Scope

Validate the first original civilization art kit and its Phaser integration.

## Rome kit

- Town Hall / civic basilica
- Barracks / red standard
- Farm / crop rows
- Sawmill / wheel and timber
- Quarry / crane and stone yard
- Gold Mine / mineral yard
- Warehouse / granary and amphorae

## Verification

| Check | Result |
|---|---|
| Asset audit | PASS — 21 entries |
| Frontend build | PASS — TypeScript/Vite |
| Rome login/city | PASS — canvas, HUD, no console errors |
| Egypt login/city fallback path | PASS — canvas, HUD, no console errors |
| Server-authoritative map data | PASS — unchanged |
| Placement/API logic | Preserved |

Observed browser evidence:

```text
ROME canvas=1 resources=4 errors=0
EGYPT canvas=1 resources=4 errors=0
```

## Visual review status

- Rome vertical-slice assets: `PROTOTYPE_REVIEW`
- Town Pack frame mappings: `PROVISIONAL`
- Egypt/Persia/Zhongguo: existing theme/fallback pipeline

## Next step

Review the Rome kit in-browser and tune silhouette/scale before producing the
Egypt kit from the same visual language.

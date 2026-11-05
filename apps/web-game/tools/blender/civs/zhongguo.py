"""Zhongguo: rammed earth and thatch maturing into timber halls with sweeping curved roofs.
Red lacquer columns, grey and then imperial yellow tile, pagodas, lanterns and pines.
"""

from art_kit import architecture as arch
from art_kit import props
from art_kit.geometry import block
from art_kit.materials import EraStyle, Palette
from civs.shared import CASTLE_KEEP, ERA_ORDER, Ctx, build_registry, environment_spec, pad, stockade, tower  # noqa: F401

PALETTE = Palette(
    stone="#a9a497", stone_alt="#9a9588", stone_dark="#6a665c", stone_mortar="#74705f", trim="#d9d3c2",
    roof="#5d6461", roof_dark="#30342f", roof_light="#7f8784",
    wood="#6e3a22", wood_dark="#301a0d", plaster="#d6cdb6", metal="#6e6a60", gold="#d2a02d",
    cloth_primary="#a81f1b", cloth_secondary="#d2a02d", cloth_awning="#a81f1b",
    grass="#4f8a33", grass_dark="#336824", grass_light="#79a640", dirt="#8d7551",
    cobble="#9c9786", cobble_dark="#787464",
    leaf="#3a6d2c", leaf_dark="#1b3d1a", bark="#3b2a1c", water="#2f6e78", rock="#8a8a7c",
    extras={
        "cut_wood": "#b8935c", "canvas": "#8d7050", "straw": "#bda35f", "sack": "#a8946e", "cypress": "#1f3f26",
        "lichen": "#6f7a55", "leaf_light": "#6f9a3a", "water_light": "#5fa8a2",
        "thatch": "#ab8f58", "thatch_dark": "#6b5733", "thatch_light": "#c5ad74",
        "shingle": "#5d6461", "shingle_dark": "#30342f",
        "mud": "#a78c64", "mud_dark": "#7f6948",
        "marble": "#ece9de", "marble_alt": "#dcd8ca", "marble_joint": "#aaa596", "bronze": "#6f6432",
        "lacquer": "#a3271f", "lacquer_dark": "#7c1c16",
    },
)

ERAS = {
    "dark": EraStyle(wall="daub", trim="wood", roof="thatch", arches=False, cornice=False, plinth="wood", pediment=False, column="lacquer", stockade="wall"),
    "feudal": EraStyle(wall="plaster", trim="wood", roof="curved", arches=False, cornice=False, plinth="rubble", pediment=False, column="lacquer", tower_cap="roof"),
    "castle": EraStyle(wall="brick", trim="wood", roof="curved", arches=False, cornice=False, pediment=False, column="lacquer", tower_cap="roof"),
    "empire": EraStyle(
        wall="lacquer", trim="marble", roof="curved", arches=False, cornice=False, pediment=False, column="lacquer", tower_cap="roof",
        colors={"roof": "#d39a26", "roof_dark": "#8a5b12", "roof_light": "#ecc04d", "lichen": "#c8a23d"},
    ),
}
DECORATION_ERA = "castle"
FOREST = (
    [lambda m, x, seed=s: props.pine(m, x, 100, 0, height=1.05 + seed * 0.14, seed=seed + 2) for s in range(4)]
    + [lambda m, x, seed=s: props.broadleaf_tree(m, x, 100, 0, height=1.0 + seed * 0.1, seed=seed + 6) for s in range(2)]
)


def _hall(ctx, x0, y0, x1, y1, z, h, rise, ridge="X", columns=4, front="SE"):
    """Timber hall: walls set behind a row of red columns under a curved roof."""
    m = ctx.mats
    arch.walls(m, x0, y0, z, x1, y1, h)
    arch.gable_roof(m, x0, y0, x1, y1, z + h, rise, ridge, overhang=0.06)
    if columns:
        if front == "SE":
            arch.colonnade(m, "SE", x1, y0 + 0.04, y1 - 0.04, z, h, columns, radius=0.018, outset=0.035)
        else:
            arch.colonnade(m, "SW", y0, x0 + 0.04, x1 - 0.04, z, h, columns, radius=0.018, outset=0.035)


def town_hall_dark(ctx):
    """Rammed-earth compound with a thatched hall and a timber lookout."""
    m = ctx.mats
    base = pad(ctx, 0.97, material=m.dirt, curb=False)
    arch.walls(m, -0.7, -0.34, base, 0.36, 0.42, 0.3)
    arch.gable_roof(m, -0.7, -0.34, 0.36, 0.42, base + 0.3, 0.34, "X", overhang=0.09)
    arch.arch_opening(m, "SE", 0.36, 0.04, base, 0.17, 0.24, fill=m.wood_dark)
    arch.watch_tower(m, -0.7, 0.68, base, 0.13, 0.62)
    for a, b, c, d in ((-0.92, -0.92, 0.3, -0.92), (0.92, -0.92, 0.92, -0.24), (0.92, 0.24, 0.92, 0.92), (-0.92, 0.92, 0.92, 0.92), (-0.92, -0.92, -0.92, 0.92)):
        stockade(ctx, a, b, c, d, base, 0.2, 0.024)
    props.banner(m, 0.72, 0.2, base, height=0.5, width=0.07, face="SE")
    props.banner(m, 0.72, -0.2, base, height=0.5, width=0.07, face="SE")
    props.pine(m, 0.64, 0.64, base, 0.6, seed=3)
    props.barrels(m, 0.2, -0.66, base, 3, seed=8, radius=0.033)


def town_hall_feudal(ctx):
    """County yamen: timber hall on a stone step, a roofed gate and painted lanterns."""
    m = ctx.mats
    base = pad(ctx, 0.97, material=m.dirt, curb=False)
    block(-0.82, -0.5, base, 0.4, 0.62, base + 0.06, m.rubble, bevel=0.005, name="terrace")
    _hall(ctx, -0.76, -0.44, 0.3, 0.56, base + 0.06, 0.42, 0.34, columns=5)
    arch.arch_opening(m, "SE", 0.3, 0.06, base + 0.06, 0.16, 0.28, fill=m.wood_dark)
    # Gate pavilion on the street side.
    for y in (-0.12, 0.24):
        block(0.82, y - 0.05, base, 0.92, y + 0.05, base + 0.28, m.wall, bevel=0.004, name="gate_pier")
    arch.gable_roof(m, 0.76, -0.2, 0.96, 0.32, base + 0.28, 0.12, "Y", overhang=0.03)
    block(0.84, -0.95, 0, 0.92, -0.17, 0.14, m.wall, bevel=0.005, name="yard_wall")
    block(0.84, 0.29, 0, 0.92, 0.95, 0.14, m.wall, bevel=0.005, name="yard_wall")
    for y in (-0.3, 0.42):
        props.lantern(m, 0.68, y, base, 1.0)
    props.pine(m, 0.54, -0.72, base, 0.7, seed=3)
    tower(ctx, -0.68, 0.72, base, 0.14, 0.62)


def town_hall_castle(ctx):
    """Walled prefecture: grey-brick ramparts, a double-roofed gate tower, a great hall."""
    m = ctx.mats
    base = pad(ctx, 0.97)
    ring = 0.86
    for x0, y0, x1, y1 in ((-ring, ring - 0.09, ring, ring), (-ring, -ring + 0.09, -ring + 0.09, ring - 0.09), (-ring, -ring, ring, -ring + 0.09), (ring - 0.09, -ring + 0.09, ring, -0.22), (ring - 0.09, 0.22, ring, ring - 0.09)):
        block(x0, y0, base, x1, y1, base + 0.3, m.wall, bevel=0.006, name="rampart")
        arch.crenellations(m, x0 + 0.015, y0 + 0.015, x1 - 0.015, y1 - 0.015, base + 0.3, height=0.045, merlon=0.05, thickness=0.04)
    block(ring - 0.12, -0.26, base, ring + 0.04, 0.26, base + 0.36, m.wall, bevel=0.006, name="gate_base")
    arch.arch_opening(m, "SE", ring + 0.04, 0, base, 0.18, 0.28, fill=m.wood_dark)
    _hall(ctx, ring - 0.1, -0.18, ring + 0.02, 0.18, base + 0.36, 0.17, 0.12, ridge="Y", columns=0)
    # Great hall with stacked eaves, seated on a stone platform.
    block(-0.68, -0.62, base, 0.34, 0.5, base + 0.08, m.trim, bevel=0.005, name="platform")
    _hall(ctx, -0.6, -0.54, 0.26, 0.42, base + 0.08, 0.46, 0.2, columns=5)
    _hall(ctx, -0.46, -0.38, 0.12, 0.26, base + 0.62, 0.17, 0.26, columns=0)
    arch.arch_opening(m, "SE", 0.26, -0.06, base + 0.08, 0.15, 0.3, fill=m.wood_dark)
    arch.stairs(m, "SE", 0.34, -0.2, 0.08, base, base + 0.08, 3, run=0.03)
    for y in (-0.5, 0.42):
        props.lantern(m, 0.46, y, base, 1.0)
    props.banner(m, 0.6, 0.3, base, height=0.5, width=0.07, face="SE")
    props.banner(m, 0.6, -0.42, base, height=0.5, width=0.07, face="SE")
    props.pine(m, -0.68, 0.68, base, 0.62, seed=5)


def town_hall_empire(ctx):
    """Imperial palace: marble terraces, double yellow roofs, red halls and a pagoda."""
    m = ctx.mats
    base = pad(ctx, 0.97, material=m.paving)
    for inset, z, top in ((0.0, base, base + 0.06), (0.09, base + 0.06, base + 0.12), (0.18, base + 0.12, base + 0.18)):
        block(-0.78 + inset, -0.72 + inset, z, 0.5 - inset, 0.72 - inset, top, m.trim, bevel=0.004, name="terrace")
        block(0.5 - inset, -0.72 + inset, top - 0.012, 0.51 - inset, 0.72 - inset, top + 0.01, m.gold, name="terrace_rail")
    floor = base + 0.18
    _hall(ctx, -0.56, -0.5, 0.24, 0.5, floor, 0.5, 0.2, columns=7)
    _hall(ctx, -0.42, -0.34, 0.1, 0.34, floor + 0.57, 0.2, 0.3, columns=0)
    arch.arch_opening(m, "SE", 0.24, 0, floor, 0.17, 0.34, fill=m.gold)
    arch.stairs(m, "SE", 0.5, -0.14, 0.14, base, floor, 5, run=0.05)
    props.carpet(m, 0.74, -0.1, base, 0.95, 0.1, base + 0.004)
    arch.pagoda(m, -0.72, 0.72, base, 0.17, tiers=5, tier_height=0.2)
    for y in (-0.52, 0.52):
        props.statue(m, 0.62, y, base, 0.75)
    for y in (-0.82, -0.3, 0.3, 0.82):
        props.lantern(m, 0.86, y, base, 1.05)
    props.banner(m, 0.72, 0.2, base, height=0.72, width=0.08, face="SE")
    props.banner(m, 0.72, -0.2, base, height=0.72, width=0.08, face="SE")
    props.pine(m, 0.68, 0.74, base, 0.62, seed=5)
    props.pine(m, 0.68, -0.74, base, 0.62, seed=6)


def dress(ctx, name):
    """Red lanterns at the door and a pine beside every yard."""
    if name == "town-hall":
        return
    m = ctx.mats
    large = name in ("barracks", "archery-range", "stable", "castle")
    reach = 0.9 if large else 0.43
    z = 0.014
    if name == "castle":
        kx, ky, half, tall = CASTLE_KEEP
        arch.pagoda(m, kx, ky, z + tall + 0.05, half * 0.72, tiers=2, tier_height=0.2)
    props.pine(m, reach, reach, z, 0.56 if large else 0.4, seed=len(name))
    if ctx.at_least("feudal"):
        props.lantern(m, reach, -reach, z, 1.0 if large else 0.8)


def _deco_pine(ctx):
    props.pine(ctx.mats, 0, 0, 0, 0.92, seed=4)


def _deco_old_pine(ctx):
    props.pine(ctx.mats, 0, 0, 0, 1.08, seed=9)


def _deco_rock(ctx):
    props.rock_cluster(ctx.mats, 0, 0, 0, 0.13, seed=6, count=5)


def _deco_shrub(ctx):
    props.shrub(ctx.mats, 0, 0, 0, 0.1, seed=8)


BUILDINGS = build_registry({"dark": town_hall_dark, "feudal": town_hall_feudal, "castle": town_hall_castle, "empire": town_hall_empire}, dress)
DECORATIONS = {"pine": _deco_pine, "old-pine": _deco_old_pine, "rock": _deco_rock, "shrub": _deco_shrub}
ENVIRONMENT = environment_spec("#336824")

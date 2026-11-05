"""Persia: mud brick and baked brick rising to turquoise domes and four-centred iwans.
Tile-faced portals, slender columns and walled gardens with long reflecting pools.
"""

from art_kit import architecture as arch
from art_kit import props
from art_kit.geometry import block, cylinder
from art_kit.materials import EraStyle, Palette
from civs.shared import CASTLE_KEEP, ERA_ORDER, Ctx, build_registry, environment_spec, finial, pad, stockade, tower  # noqa: F401

PALETTE = Palette(
    stone="#c9a06e", stone_alt="#b98e5c", stone_dark="#7f6543", stone_mortar="#8f7450", trim="#e0cfa8",
    roof="#b8804a", roof_dark="#5e3f22", roof_light="#d09a62",
    wood="#6a4526", wood_dark="#351f0e", plaster="#d6c29a", metal="#7c6c58", gold="#d4a12c",
    cloth_primary="#1f6f7d", cloth_secondary="#d4a12c", cloth_awning="#a1472e",
    grass="#8d9a4a", grass_dark="#6c7b36", grass_light="#aeb25f", dirt="#a4845a",
    cobble="#bb9c72", cobble_dark="#92774f",
    leaf="#4e7a2c", leaf_dark="#274a17", bark="#4e3820", water="#2a6e86", rock="#a18d70",
    extras={
        "cut_wood": "#c29c60", "canvas": "#a68a60", "straw": "#c2a768", "sack": "#b39d76", "cypress": "#23452a",
        "lichen": "#8d8456", "leaf_light": "#86a23a", "water_light": "#58a4b4",
        "thatch": "#b89b5e", "thatch_dark": "#75613a", "thatch_light": "#cfb67a",
        "shingle": "#8f7a5e", "shingle_dark": "#4d3f30",
        "mud": "#b08f66", "mud_dark": "#876b49",
        "marble": "#efe7d4", "marble_alt": "#dfd3b8", "marble_joint": "#ad9f85", "bronze": "#927038",
        "glaze": "#2c97a3", "glaze_alt": "#1f7f94", "glaze_joint": "#135060",
    },
)

_SHARED = dict(roof="flat", stockade="wall", pediment=False, column="slim", arch_kind="pointed")
ERAS = {
    "dark": EraStyle(wall="mudbrick", trim="wood", plinth="wood", arches=False, cornice=False, **_SHARED),
    "feudal": EraStyle(wall="mudbrick", trim="stone", plinth="rubble", cornice=False, **_SHARED),
    "castle": EraStyle(wall="brick", trim="stone", tower_cap="dome", **_SHARED),
    "empire": EraStyle(wall="brick", trim="marble", tower_cap="dome", colors={"stone": "#dcbc8c", "stone_alt": "#cfae7e"}, **_SHARED),
}
DECORATION_ERA = "castle"
GROUND_TUFTS = 120000
FOREST_DENSITY = 0.7
FOREST = (
    [lambda m, x, seed=s: props.cypress(m, x, 100, 0, height=1.0 + seed * 0.15, seed=seed + 2) for s in range(3)]
    + [lambda m, x, seed=s: props.broadleaf_tree(m, x, 100, 0, height=0.95 + seed * 0.1, seed=seed + 5) for s in range(3)]
)


def tile_panel(m, face, plane, u0, u1, z0, z1, depth=0.012):
    """Glazed facing around a portal, the richest surface a Persian builder has."""
    a = arch.face_point(face, plane, u0, z0)
    c = arch.face_point(face, plane, u1, z1)
    arch._flat_panel(face, a, c, depth, m.glazed)


def iwan(m, face, plane, u, z, width, height, base_inset=0.06):
    """Monumental arched portal in a framed rectangular tile panel."""
    tile_panel(m, face, plane, u - width * 0.72, u + width * 0.72, z, z + height + 0.06)
    arch.arch_opening(m, face, plane - 0.012 if face == "SW" else plane + 0.012, u, z, width, height, frame=0.02, fill=m.wood_dark)


def town_hall_dark(ctx):
    """Khan's mud fort with a wind tower and a domed storeroom."""
    m = ctx.mats
    base = pad(ctx, 0.97, material=m.dirt, curb=False)
    arch.walls(m, -0.76, -0.3, base, 0.32, 0.7, 0.36)
    arch.flat_roof(m, -0.76, -0.3, 0.32, 0.7, base + 0.36)
    arch.arch_opening(m, "SE", 0.32, 0.2, base, 0.15, 0.24, fill=m.wood_dark)
    block(-0.5, 0.1, base + 0.36, -0.26, 0.34, base + 0.72, m.mudbrick, bevel=0.005, name="windcatcher")
    for z in (0.5, 0.6):
        block(-0.26, 0.14, base + z, -0.255, 0.3, base + z + 0.05, m.dark, name="wind_slot")
    arch.onion_dome(m, -0.08, 0.42, base + 0.36, 0.13, 0.16, material=m.mudbrick)
    for a, b, c, d in ((-0.92, -0.92, 0.5, -0.92), (0.92, -0.92, 0.92, -0.24), (0.92, 0.24, 0.92, 0.92), (-0.92, 0.92, 0.92, 0.92), (-0.92, -0.92, -0.92, 0.92)):
        stockade(ctx, a, b, c, d, base, 0.18, 0.024)
    props.cypress(m, 0.65, 0.62, base, 0.7, seed=2)
    props.banner(m, 0.72, 0.18, base, height=0.46, width=0.07, face="SE")
    props.banner(m, 0.72, -0.18, base, height=0.46, width=0.07, face="SE")
    props.barrels(m, -0.1, -0.62, base, 3, seed=7, radius=0.033)


def town_hall_feudal(ctx):
    """Governor's palace with a columned talar porch and its first small dome."""
    m = ctx.mats
    base = pad(ctx, 0.97, material=m.dirt, curb=False)
    arch.walls(m, -0.8, -0.56, base, 0.24, 0.8, 0.54)
    arch.flat_roof(m, -0.8, -0.56, 0.24, 0.8, base + 0.54)
    arch.colonnade(m, "SE", 0.24, -0.46, 0.7, base, 0.44, 5, radius=0.026, outset=0.16)
    block(0.24, -0.55, base + 0.44, 0.44, 0.79, base + 0.48, m.wood, name="talar_roof")
    arch.arch_opening(m, "SE", 0.24, 0.12, base, 0.17, 0.32, fill=m.wood_dark)
    for x in (-0.6, -0.3, 0.0):
        arch.window(m, "SW", -0.56, x, base + 0.34, 0.07, 0.17)
    arch.drum(m, -0.3, 0.12, base + 0.54, 0.16, 0.08)
    arch.onion_dome(m, -0.3, 0.12, base + 0.62, 0.15, 0.24, material=m.mudbrick)
    props.reflecting_pool(m, 0.54, -0.1, 0.92, 0.1, base)
    for y in (-0.4, 0.4):
        props.cypress(m, 0.7, y, base, 0.62, seed=int(y * 10) + 8)
    props.banner(m, 0.88, 0.26, base, height=0.5, width=0.07, face="SE")


def town_hall_castle(ctx):
    """Brick citadel: tile-framed iwan, turquoise dome and domed corner towers."""
    m = ctx.mats
    base = pad(ctx, 0.97)
    arch.walls(m, -0.8, -0.62, base, 0.34, 0.62, 0.62)
    arch.flat_roof(m, -0.8, -0.62, 0.34, 0.62, base + 0.62)
    iwan(m, "SE", 0.34, 0, base, 0.34, 0.5)
    for x in (-0.55, -0.15):
        tile_panel(m, "SW", -0.62, x - 0.09, x + 0.09, base + 0.1, base + 0.5)
        arch.window(m, "SW", -0.635, x, base + 0.28, 0.1, 0.3)
    arch.drum(m, -0.28, 0, base + 0.62, 0.27, 0.13)
    arch.onion_dome(m, -0.28, 0, base + 0.75, 0.26, 0.46)
    finial(ctx)(-0.28, 0, base + 1.21)
    for x, y in ((0.34, 0.62), (0.34, -0.62), (-0.8, -0.62)):
        tower(ctx, x, y, base, 0.11, 0.86)
    props.reflecting_pool(m, 0.46, -0.12, 0.94, 0.12, base)
    for y in (-0.42, 0.42):
        props.cypress(m, 0.7, y, base, 0.62, seed=int(y * 10) + 8)
    props.banner(m, 0.86, 0.28, base, height=0.5, width=0.07, face="SE")
    props.banner(m, 0.86, -0.28, base, height=0.5, width=0.07, face="SE")


def town_hall_empire(ctx):
    """Shah's palace: colossal iwan, great dome, slender towers and a charbagh garden."""
    m = ctx.mats
    base = pad(ctx, 0.97, material=m.paving)
    arch.walls(m, -0.9, -0.7, base, 0.3, 0.7, 0.72)
    arch.flat_roof(m, -0.9, -0.7, 0.3, 0.7, base + 0.72)
    # The iwan stands proud of the wall and rises past it.
    block(0.3, -0.34, base, 0.42, 0.34, base + 0.98, m.wall, bevel=0.006, name="pishtaq")
    tile_panel(m, "SE", 0.42, -0.3, 0.3, base + 0.02, base + 0.95, 0.012)
    arch.arch_opening(m, "SE", 0.432, 0, base, 0.34, 0.72, frame=0.025, fill=m.wood_dark)
    block(0.3, -0.36, base + 0.98, 0.44, 0.36, base + 1.01, m.gold, name="pishtaq_gilt")
    for x in (-0.68, -0.38, -0.08, 0.16):
        tile_panel(m, "SW", -0.7, x - 0.08, x + 0.08, base + 0.08, base + 0.58)
        arch.window(m, "SW", -0.715, x, base + 0.32, 0.09, 0.32)
    arch.drum(m, -0.34, 0, base + 0.72, 0.33, 0.18, material=m.glazed)
    arch.onion_dome(m, -0.34, 0, base + 0.9, 0.33, 0.64)
    finial(ctx)(-0.34, 0, base + 1.54)
    for y in (-0.42, 0.42):
        cylinder((0.36, y, base), 0.055, 1.18, m.wall, radius_top=0.042, segments=14, name="minar")
        block(0.31, y - 0.05, base + 0.78, 0.41, y + 0.05, base + 0.82, m.trim, name="minar_gallery")
        arch.onion_dome(m, 0.36, y, base + 1.18, 0.05, 0.11)
    props.reflecting_pool(m, 0.5, -0.11, 0.96, 0.11, base)
    props.carpet(m, 0.42, -0.08, base, 0.5, 0.08, base + 0.004)
    for y in (-0.7, -0.44, 0.44, 0.7):
        props.cypress(m, 0.66, y, base, 0.62, seed=int(y * 10) + 12)
    props.fountain(m, 0.84, -0.48, base, 0.55)
    props.fountain(m, 0.84, 0.48, base, 0.55)


def dress(ctx, name):
    """Cypress sentinels, and tile-capped domes on buildings from the Castle Age."""
    if name == "town-hall":
        return
    m = ctx.mats
    large = name in ("barracks", "archery-range", "stable", "castle")
    reach = 0.9 if large else 0.43
    z = 0.014
    if name == "castle":
        kx, ky, half, tall = CASTLE_KEEP
        top = z + tall + 0.05
        arch.drum(m, kx, ky, top, half * 0.72, 0.07)
        arch.onion_dome(m, kx, ky, top + 0.07, half * 0.72, half * 1.3)
    props.cypress(m, reach, reach, z, 0.56 if large else 0.4, seed=len(name))
    if ctx.at_least("castle") and name in ("warehouse", "barracks", "stable"):
        dome_at = {"warehouse": (-0.16, 0.18, 0.56, 0.1), "barracks": (-0.59, 0.2, 0.5, 0.15), "stable": (0.0, 0.59, 0.42, 0.15)}[name]
        arch.drum(m, dome_at[0], dome_at[1], dome_at[2], dome_at[3], 0.05)
        arch.onion_dome(m, dome_at[0], dome_at[1], dome_at[2] + 0.05, dome_at[3], dome_at[3] * 1.7)


def _deco_cypress(ctx):
    props.cypress(ctx.mats, 0, 0, 0, 0.98, seed=2)


def _deco_orchard(ctx):
    props.broadleaf_tree(ctx.mats, 0, 0, 0, 0.72, seed=5)


def _deco_rock(ctx):
    props.rock_cluster(ctx.mats, 0, 0, 0, 0.13, seed=6, count=5)


def _deco_shrub(ctx):
    props.shrub(ctx.mats, 0, 0, 0, 0.1, seed=8)


BUILDINGS = build_registry({"dark": town_hall_dark, "feudal": town_hall_feudal, "castle": town_hall_castle, "empire": town_hall_empire}, dress)
DECORATIONS = {"cypress": _deco_cypress, "orchard": _deco_orchard, "rock": _deco_rock, "shrub": _deco_shrub}
ENVIRONMENT = environment_spec("#6c7b36")

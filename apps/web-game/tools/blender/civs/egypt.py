"""Egypt: sun-baked mud brick growing into battered sandstone temples. Flat roofs, pylon
gates, lotus columns and obelisks; a desert city on the Nile, framed by date palms.
"""

from art_kit import architecture as arch
from art_kit import props
from art_kit.geometry import block, lathe
from art_kit.materials import EraStyle, Palette
from civs.shared import ERA_ORDER, Ctx, build_registry, environment_spec, pad, stockade, tower  # noqa: F401

PALETTE = Palette(
    stone="#d9bd8b", stone_alt="#ccad78", stone_dark="#957a52", stone_mortar="#9c8058", trim="#e7d3a8",
    roof="#b9975f", roof_dark="#6b5533", roof_light="#d4b67e",
    wood="#6e4c2c", wood_dark="#38240f", plaster="#d8c497", metal="#7a6a4f", gold="#d6a431",
    cloth_primary="#1f5a94", cloth_secondary="#d6a431", cloth_awning="#2a7f8a",
    grass="#c9ac70", grass_dark="#ae8f57", grass_light="#dcc48e", dirt="#a98a57",
    cobble="#cdb383", cobble_dark="#a68a5c",
    leaf="#5a7d2e", leaf_dark="#2f4d1a", bark="#5c4426", water="#1f6d80", rock="#b59c72",
    extras={
        "cut_wood": "#c4a069", "canvas": "#b39b6c", "straw": "#c8ad6a", "sack": "#b9a57c", "cypress": "#2f5128",
        "lichen": "#a8905d", "leaf_light": "#8fa63e", "water_light": "#4f9fab",
        "thatch": "#bfa263", "thatch_dark": "#7d6a3d", "thatch_light": "#d4bd80",
        "shingle": "#8f7a5e", "shingle_dark": "#4d3f30",
        "mud": "#b4946a", "mud_dark": "#8d7049",
        "marble": "#efe3c8", "marble_alt": "#e0d0ad", "marble_joint": "#b5a076", "bronze": "#9b7a35",
    },
)

_SHARED = dict(roof="flat", stockade="wall", pediment=False, column="lotus", arches=False, cornice=True)
ERAS = {
    "dark": EraStyle(wall="mudbrick", trim="wood", plinth="wood", **{**_SHARED, "cornice": False}),
    "feudal": EraStyle(wall="mudbrick", trim="stone", plinth="rubble", batter=0.012, **_SHARED),
    "castle": EraStyle(wall="ashlar", trim="stone", batter=0.018, **_SHARED),
    "empire": EraStyle(wall="marble", trim="marble", batter=0.018, **_SHARED),
}
DECORATION_ERA = "castle"
GROUND_TUFTS = 70000
TUFT_HEIGHT = 0.045
FOREST_DENSITY = 0.42
FOREST = [lambda m, x, seed=s: props.palm(m, x, 100, 0, height=1.0 + seed * 0.14, seed=seed + 3) for s in range(5)]


def painted_band(m, x0, y0, x1, y1, z, height=0.03):
    """Lapis register around the wall head: Egypt's quickest read in a screenshot."""
    block(x0 - 0.002, y0 - 0.002, z, x1 + 0.002, y1 + 0.002, z + height, m.cloth_primary, name="painted_band")


def town_hall_dark(ctx):
    """Reed-roofed mud-brick compound with beehive granaries behind a mud wall."""
    m = ctx.mats
    base = pad(ctx, 0.97, material=m.dirt, curb=False)
    arch.walls(m, -0.72, -0.2, base, 0.3, 0.72, 0.34)
    arch.flat_roof(m, -0.72, -0.2, 0.3, 0.72, base + 0.34)
    arch.arch_opening(m, "SE", 0.3, 0.2, base, 0.15, 0.22, fill=m.wood_dark)
    for x in (-0.5, -0.15):
        arch.window(m, "SW", -0.2, x, base + 0.21, 0.06, 0.06, arched=False)
    for x, y in ((-0.6, -0.55), (-0.32, -0.62), (-0.08, -0.55)):
        lathe((x, y, base), [(0.1, 0), (0.1, 0.1), (0.07, 0.2), (0.03, 0.26), (0.0, 0.28)], m.mudbrick, segments=16, name="granary")
    for a, b, c, d in ((-0.92, -0.92, 0.4, -0.92), (0.92, -0.92, 0.92, -0.24), (0.92, 0.24, 0.92, 0.92), (-0.92, 0.92, 0.92, 0.92), (-0.92, -0.92, -0.92, 0.92)):
        stockade(ctx, a, b, c, d, base, 0.18, 0.024)
    props.palm(m, 0.62, 0.62, base, 0.68, seed=2)
    props.banner(m, 0.72, 0.18, base, height=0.46, width=0.07, face="SE")
    props.banner(m, 0.72, -0.18, base, height=0.46, width=0.07, face="SE")
    props.sack(m, 0.4, -0.55, base, 0.032)
    props.barrels(m, 0.55, -0.62, base, 2, seed=4, radius=0.032)


def town_hall_feudal(ctx):
    """Nomarch's house: stacked mud-brick terraces fronted by a small pylon gate."""
    m = ctx.mats
    base = pad(ctx, 0.97, material=m.dirt, curb=False)
    arch.walls(m, -0.8, -0.5, base, 0.2, 0.8, 0.46)
    arch.flat_roof(m, -0.8, -0.5, 0.2, 0.8, base + 0.46)
    arch.walls(m, -0.72, -0.1, base + 0.46, -0.18, 0.62, 0.26, plinth=0)
    arch.flat_roof(m, -0.72, -0.1, -0.18, 0.62, base + 0.72)
    arch.colonnade(m, "SE", 0.2, -0.36, 0.66, base, 0.36, 4, radius=0.028, outset=0.14)
    block(0.2, -0.48, base + 0.36, 0.38, 0.78, base + 0.4, m.trim, bevel=0.004, name="porch_roof")
    arch.arch_opening(m, "SE", 0.2, 0.15, base, 0.16, 0.26, fill=m.wood_dark)
    for x in (-0.6, -0.25):
        arch.window(m, "SW", -0.5, x, base + 0.28, 0.07, 0.1, arched=False)
    for y in (-0.42, 0.42):
        arch.pylon(m, 0.82, y, base, 0.09, 0.24, 0.42, batter=0.03)
    props.palm(m, 0.5, -0.76, base, 0.7, seed=3)
    props.palm(m, -0.75, -0.8, base, 0.6, seed=4)
    props.banner(m, 0.9, 0.2, base, height=0.5, width=0.07, face="SE")
    props.banner(m, 0.9, -0.2, base, height=0.5, width=0.07, face="SE")


def town_hall_castle(ctx):
    """Fortress-temple: twin sandstone pylons, a hypostyle hall and a stepped pyramid."""
    m = ctx.mats
    base = pad(ctx, 0.97)
    arch.stepped_pyramid(m, -0.56, 0.56, base, 0.38, 5, 0.16)
    arch.walls(m, -0.45, -0.62, base, 0.34, 0.2, 0.46)
    arch.flat_roof(m, -0.45, -0.62, 0.34, 0.2, base + 0.46)
    painted_band(m, -0.43, -0.6, 0.32, 0.18, base + 0.38)
    arch.colonnade(m, "SW", -0.62, -0.38, 0.28, base, 0.42, 5, radius=0.03, outset=0.1)
    block(-0.42, -0.74, base + 0.42, 0.32, -0.6, base + 0.46, m.trim, bevel=0.004, name="portico_roof")
    # Gate axis on +X.
    for y in (-0.63, 0.21):
        arch.pylon(m, 0.56, y, base, 0.13, 0.3, 0.74, batter=0.06)
    arch.arch_opening(m, "SE", 0.34, -0.21, base, 0.2, 0.3, fill=m.wood_dark)
    props.banner(m, 0.72, 0.3, base, height=0.8, width=0.06, face="SE")
    props.banner(m, 0.72, -0.72, base, height=0.8, width=0.06, face="SE")
    block(0.86, -0.97, 0, 0.95, 0.97, 0.14, m.wall, bevel=0.005, name="temenos")
    props.palm(m, 0.48, 0.74, base, 0.62, seed=6)


def town_hall_empire(ctx):
    """Pharaoh's temple city: painted pylons, gilded obelisks, sphinx avenue, pyramid."""
    m = ctx.mats
    base = pad(ctx, 0.97, material=m.paving)
    arch.pyramid(m, -0.56, 0.54, base, 0.42, 1.0)
    arch.walls(m, -0.5, -0.74, base, 0.26, 0.1, 0.56)
    arch.flat_roof(m, -0.5, -0.74, 0.26, 0.1, base + 0.56)
    painted_band(m, -0.48, -0.72, 0.24, 0.08, base + 0.46, 0.05)
    arch.colonnade(m, "SW", -0.74, -0.44, 0.2, base, 0.52, 6, radius=0.034, outset=0.12)
    block(-0.47, -0.88, base + 0.52, 0.25, -0.72, base + 0.56, m.gold, name="portico_gilt")
    for y, h in ((-0.62, 0.92), (0.2, 0.92)):
        arch.pylon(m, 0.5, y, base, 0.15, 0.34, h, batter=0.07)
        painted_band(m, 0.42, y - 0.27, 0.58, y + 0.27, base + h * 0.72, 0.04)
    arch.arch_opening(m, "SE", 0.26, -0.21, base, 0.2, 0.36, fill=m.wood_dark)
    props.carpet(m, 0.36, -0.29, base, 0.95, -0.13, base + 0.004)
    for y in (0.5, -0.92):
        arch.obelisk(m, 0.76, y, base, 0.82)
    for x in (0.48, 0.64, 0.8):
        props.statue(m, x, -0.03, base, 0.55)
        props.statue(m, x, -0.39, base, 0.55)
    props.banner(m, 0.68, 0.32, base, height=0.9, width=0.06, face="SE")
    props.palm(m, 0.88, 0.8, base, 0.6, seed=7)


def dress(ctx, name):
    """Date palms everywhere, and obelisks once the state can afford them."""
    if name == "town-hall":
        return
    m = ctx.mats
    large = name in ("barracks", "archery-range", "stable", "castle")
    reach = 0.9 if large else 0.43
    z = 0.014
    props.palm(m, reach, reach, z, 0.58 if large else 0.42, seed=len(name))
    if ctx.at_least("castle"):
        arch.obelisk(m, reach, -reach, z, 0.46 if large else 0.3)


def _deco_palm(ctx):
    props.palm(ctx.mats, 0, 0, 0, 0.88, seed=4)


def _deco_palm_tall(ctx):
    props.palm(ctx.mats, 0, 0, 0, 1.05, seed=8)


def _deco_rock(ctx):
    props.rock_cluster(ctx.mats, 0, 0, 0, 0.13, seed=6, count=5)


def _deco_shrub(ctx):
    props.shrub(ctx.mats, 0, 0, 0, 0.08, seed=8)


BUILDINGS = build_registry({"dark": town_hall_dark, "feudal": town_hall_feudal, "castle": town_hall_castle, "empire": town_hall_empire}, dress)
DECORATIONS = {"palm": _deco_palm, "date-palm": _deco_palm_tall, "rock": _deco_rock, "scrub": _deco_shrub}
ENVIRONMENT = environment_spec("#a98e58")

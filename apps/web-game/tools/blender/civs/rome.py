"""Rome. Forms and palette are original: pale dressed limestone, saturated terracotta tile,
red-and-gold standards, striped market awnings and square crenellated towers. Roman identity
comes from columns, pediments and round arches.
"""

from art_kit import architecture as arch
from art_kit import props
from art_kit.geometry import block, cylinder, lathe, ribbed_dome
from art_kit.materials import EraStyle, Palette
from civs.shared import DEFAULT_DECORATIONS, ERA_ORDER, Ctx, build_registry, environment_spec, finial, pad, stockade, tower  # noqa: F401

PALETTE = Palette(
    stone="#d2c9b4",
    stone_alt="#c3b9a3",
    stone_dark="#8b8370",
    stone_mortar="#837a69",
    trim="#e0d7c3",
    roof="#9c5230",
    roof_dark="#5a2a18",
    roof_light="#b56c42",
    wood="#68442a",
    wood_dark="#33200f",
    plaster="#d6ccb4",
    metal="#6e685e",
    gold="#c9962f",
    cloth_primary="#8c1a17",
    cloth_secondary="#c49a3c",
    cloth_awning="#4c7575",
    grass="#58802a",
    grass_dark="#3a5f1c",
    grass_light="#7f9c35",
    dirt="#9c8357",
    cobble="#b8a483",
    cobble_dark="#8d7a5e",
    leaf="#3f6a24",
    leaf_dark="#1e3a14",
    bark="#3e2b1a",
    water="#2f5a70",
    rock="#847d70",
    extras={
        "cut_wood": "#b8935c", "canvas": "#8d7050", "straw": "#bda35f", "sack": "#a8946e",
        "cypress": "#28492a", "lichen": "#77744f", "leaf_light": "#7d9a3a",
        "thatch": "#b3965c", "thatch_dark": "#6f5a35", "thatch_light": "#cdb477",
        "shingle": "#8f7a5e", "shingle_dark": "#4d3f30",
        "mud": "#a58d68", "mud_dark": "#7f6a4c",
        "marble": "#f2ecdf", "marble_alt": "#e2dac8", "marble_joint": "#b8ae9a", "bronze": "#8a6a35",
    },
)

ERAS = {
    "dark": EraStyle(wall="daub", trim="wood", roof="thatch", arches=False, cornice=False, plinth="wood"),
    "feudal": EraStyle(wall="plaster", trim="wood", roof="shingle", cornice=False, half_timber=True, plinth="rubble"),
    "castle": EraStyle(wall="ashlar", trim="stone", roof="tile"),
    "empire": EraStyle(wall="marble", trim="marble", roof="tile"),
}

DECORATION_ERA = "castle"

def basilica(ctx):
    """Basilica: tiled nave and transept behind a twin-towered pedimented front."""
    m = ctx.mats
    base = pad(ctx, 0.97)
    gold_finial = finial(ctx)

    # Raised podium, the Roman temple signature.
    podium = 0.1
    block(-0.93, -0.62, base, 0.5, 0.62, base + podium, m.wall, bevel=0.006, name="podium")
    block(-0.95, -0.64, base + podium - 0.01, 0.52, 0.64, base + podium + 0.01, m.trim, bevel=0.004, name="podium_cap")
    floor = base + podium

    # Nave along X.
    nave_h = 0.86
    front = 0.36
    arch.walls(m, -0.9, -0.42, floor, front, 0.42, nave_h, plinth=0)
    arch.gable_roof(m, -0.9, -0.42, front, 0.42, floor + nave_h, 0.38, "X", overhang=0.05)
    for x in (-0.82, -0.69, -0.03, 0.1, 0.23):
        arch.window(m, "SW", -0.42, x, floor + 0.56, 0.055, 0.26)
        arch.window(m, "SW", -0.42, x, floor + 0.2, 0.05, 0.16)
    for x in (-0.755, 0.035, 0.165):
        arch.buttress(m, "SW", -0.42, x, floor, nave_h * 0.86, width=0.035, depth=0.04)

    # Transept crossing along Y, giving a cruciform roofline.
    t_h = 0.72
    arch.walls(m, -0.56, -0.8, floor - 0.02, -0.18, 0.8, t_h, plinth=0)
    arch.gable_roof(m, -0.56, -0.8, -0.18, 0.8, floor - 0.02 + t_h, 0.26, "Y", overhang=0.04)
    block(-0.58, -0.82, base, -0.16, -0.62, floor, m.wall, bevel=0.006, name="podium_wing")
    arch.arch_opening(m, "SW", -0.8, -0.37, floor - 0.02, 0.12, 0.3)
    arch.window(m, "SW", -0.8, -0.37, floor + 0.47, 0.13, 0.26)
    arch.window(m, "SE", -0.18, -0.6, floor + 0.38, 0.06, 0.26)
    arch.window(m, "SE", -0.18, 0.6, floor + 0.38, 0.06, 0.26)
    for u in (-0.73, -0.47):
        arch.buttress(m, "SE", -0.18, u, floor, t_h * 0.8, width=0.03, depth=0.03)

    # Crossing dome, the skyline landmark.
    top = floor + nave_h
    block(-0.5, -0.13, top + 0.12, -0.24, 0.13, top + 0.46, m.wall, bevel=0.006, name="drum")
    for u in (-0.05, 0.05):
        arch.window(m, "SE", -0.24, u, top + 0.31, 0.04, 0.18)
        arch.window(m, "SW", -0.13, -0.37 + u, top + 0.31, 0.04, 0.18)
    block(-0.52, -0.15, top + 0.45, -0.22, 0.15, top + 0.485, m.trim, bevel=0.005, name="drum_cap")
    ribbed_dome((-0.37, 0, top + 0.485), 0.17, 0.33, m.gold if ctx.at_least("empire") else m.tiles, name="crossing_dome")
    gold_finial(-0.37, 0, top + 0.485 + 0.33)

    # Twin towers flank the entrance; the portico sits between them.
    arch.bell_tower(m, 0.42, 0.33, floor, 0.12, 1.02, finial=gold_finial)
    arch.bell_tower(m, 0.42, -0.33, floor, 0.12, 1.02, finial=gold_finial)

    # Portico: four columns under a pediment facing +X.
    column_h = 0.5
    arch.arch_opening(m, "SE", front, 0, floor, 0.16, 0.36)
    arch.window(m, "SE", front, 0, floor + 0.72, 0.1, 0.15)
    arch.colonnade(m, "SE", front, -0.16, 0.16, floor, column_h, 4, radius=0.021, outset=0.2)
    entablature = floor + column_h
    block(front, -0.2, entablature, front + 0.24, 0.2, entablature + 0.05, m.trim, bevel=0.005, name="entablature")
    arch.pediment(m, "SE", front, -0.2, 0.2, entablature + 0.05, 0.15, depth=0.24, accent=m.gold)
    arch.gable_roof(m, front, -0.2, front + 0.22, 0.2, entablature + 0.05, 0.15, "X", overhang=0.0, gable_mat=m.trim, ridge_cap=False)
    gold_finial(front + 0.245, 0, entablature + 0.05 + 0.15)

    # Grand stair and red carpet, a nod to the reference church entrance.
    steps = 5
    run = 0.04
    arch.stairs(m, "SE", 0.5, -0.27, 0.27, base, floor, steps, run=run)
    props.carpet(m, 0.5, -0.08, floor + 0.001, 0.58, 0.08, floor + 0.004)
    rise = podium / steps
    for i in range(steps):
        z = base + rise * (i + 1)
        props.carpet(m, 0.5 + run * (steps - 1 - i), -0.08, z, 0.5 + run * (steps - i), 0.08, z + 0.003)
    props.carpet(m, 0.7, -0.08, base, 0.95, 0.08, base + 0.003)

    # Forecourt dressing.
    for y in (-0.2, 0.2):
        props.urn_with_flowers(m, 0.8, y, base, 0.95, seed=int(y * 10) + 20)
    for y in (-0.42, 0.42):
        props.banner(m, 0.76, y, base, height=0.66, width=0.08, face="SE")
    for y in (-0.72, 0.72):
        props.urn_with_flowers(m, 0.72, y, base, 1.0, seed=int(y * 10) + 30)
    for x in (-0.85, 0.2):
        props.shrub(m, x, -0.84, base, 0.05, seed=int(x * 100) + 5)

def town_hall_dark(ctx):
    """Chieftain's longhouse behind a stockade: the settlement's first real seat of power."""
    m = ctx.mats
    base = pad(ctx, 0.97, material=m.dirt, curb=False)
    h = 0.3
    arch.walls(m, -0.72, -0.34, base, 0.42, 0.34, h)
    arch.gable_roof(m, -0.72, -0.34, 0.42, 0.34, base + h, 0.44, "X", overhang=0.09)
    arch.arch_opening(m, "SE", 0.42, 0, base, 0.17, 0.24, fill=m.wood_dark)
    for x in (-0.5, -0.1, 0.2):
        arch.window(m, "SW", -0.34, x, base + 0.17, 0.05, 0.07, arched=False)
    arch.watch_tower(m, -0.7, 0.68, base, 0.13, 0.62)
    for a, b, c, d in ((-0.92, -0.9, 0.3, -0.9), (0.9, -0.9, 0.9, -0.22), (0.9, 0.22, 0.9, 0.9), (-0.92, -0.9, -0.92, 0.9), (-0.92, 0.9, 0.9, 0.9)):
        props.palisade(m, a, b, c, d, base, 0.2, 0.022)
    props.banner(m, 0.72, -0.18, base, height=0.5, width=0.07, face="SE")
    props.banner(m, 0.72, 0.18, base, height=0.5, width=0.07, face="SE")
    cylinder((0.62, -0.55, base), 0.07, 0.016, m.rubble, segments=12, name="fire_ring")
    ctx.add_smoke(0.62, -0.55, base + 0.03)
    props.barrels(m, 0.25, -0.66, base, 3, seed=8, radius=0.033)
    props.sack(m, 0.46, -0.72, base, 0.03)
    props.hay_bale(m, -0.42, -0.7, base, 0.045, 0.09)
    props.log_pile(m, -0.3, 0.55, base, length=0.3, radius=0.028, rows=2, axis="X")

def town_hall_feudal(ctx):
    """Timber-framed moot hall on a stone base with its first masonry tower."""
    m = ctx.mats
    base = pad(ctx, 0.97, material=m.dirt, curb=False)
    h = 0.56
    arch.walls(m, -0.8, -0.42, base, 0.42, 0.42, h)
    arch.gable_roof(m, -0.8, -0.42, 0.42, 0.42, base + h, 0.42, "X", overhang=0.07)
    arch.walls(m, -0.42, -0.74, base, -0.08, -0.42, 0.44)
    arch.gable_roof(m, -0.42, -0.74, -0.08, -0.42, base + 0.44, 0.24, "Y", overhang=0.05)
    arch.arch_opening(m, "SE", 0.42, 0, base, 0.17, 0.27, fill=m.wood_dark)
    arch.arch_opening(m, "SW", -0.74, -0.25, base, 0.12, 0.22, fill=m.wood_dark)
    for u in (-0.2, 0.2):
        arch.window(m, "SE", 0.42, u, base + 0.42, 0.07, 0.13, arched=False)
    tower(ctx, -0.62, 0.62, base, 0.2, 0.92)
    props.banner(m, -0.62, 0.62, base + 1.25, height=0.32, width=0.07, face="SE")
    block(0.42, -0.14, base, 0.52, 0.14, base + 0.05, m.planks, name="steps")
    # Low rubble garden wall replaces the old stockade.
    block(0.86, -0.94, 0, 0.94, -0.24, 0.12, m.rubble, bevel=0.006, name="yard_wall")
    block(0.86, 0.24, 0, 0.94, 0.94, 0.12, m.rubble, bevel=0.006, name="yard_wall")
    block(-0.1, -0.94, 0, 0.86, -0.86, 0.12, m.rubble, bevel=0.006, name="yard_wall")
    lathe((0.62, -0.58, base), [(0.06, 0), (0.06, 0.07), (0.05, 0.07), (0.05, 0.02), (0, 0.02)], m.rubble, segments=12, name="well")
    props.banner(m, 0.7, 0.2, base, height=0.55, width=0.08, face="SE")
    props.banner(m, 0.7, -0.2, base, height=0.55, width=0.08, face="SE")
    props.barrels(m, 0.2, -0.65, base, 3, seed=8, radius=0.035)
    props.crate_stack(m, 0.55, 0.55, base, 0.065)

def town_hall_castle(ctx):
    """Stone keep inside a curtain wall with corner towers and a gatehouse."""
    m = ctx.mats
    base = pad(ctx, 0.97)
    ring = 0.86
    for x0, y0, x1, y1 in (
        (-ring, ring - 0.09, ring, ring), (-ring, -ring, -ring + 0.09, ring),
        (-ring, -ring, ring, -ring + 0.09), (ring - 0.09, -ring, ring, -0.2), (ring - 0.09, 0.2, ring, ring),
    ):
        block(x0, y0, base, x1, y1, base + 0.3, m.wall, bevel=0.006, name="curtain")
        arch.crenellations(m, x0 + 0.015, y0 + 0.015, x1 - 0.015, y1 - 0.015, base + 0.3, height=0.05, merlon=0.05, thickness=0.04)
    for x, y in ((-ring, ring), (-ring, -ring), (ring, ring), (ring, -ring)):
        arch.square_tower(m, x, y, base, 0.13, 0.54, windows=False)
    for y in (-0.28, 0.28):
        arch.square_tower(m, ring, y, base, 0.1, 0.5, windows=False)
    block(ring - 0.09, -0.2, base + 0.27, ring + 0.01, 0.2, base + 0.38, m.wall, bevel=0.006, name="gate_span")
    arch.arch_opening(m, "SE", ring + 0.01, 0, base, 0.24, 0.27, fill=m.wood_dark)
    props.carpet(m, ring + 0.02, -0.08, base, 0.97, 0.08, base + 0.003)

    # The keep: tall, thick and crowned with a tile roof.
    k = 0.34
    kx, ky = -0.28, 0.14
    arch.walls(m, kx - k, ky - k, base, kx + k, ky + k, 1.02)
    arch.hip_roof(m, kx - k + 0.03, ky - k + 0.03, kx + k - 0.03, ky + k - 0.03, base + 1.02, 0.28, overhang=0.07)
    finial(ctx)(kx, ky, base + 1.3)
    for u in (ky - 0.17, ky + 0.17):
        arch.window(m, "SE", kx + k, u, base + 0.75, 0.07, 0.2)
        arch.window(m, "SE", kx + k, u, base + 0.42, 0.06, 0.15)
    for u in (kx - 0.17, kx + 0.17):
        arch.window(m, "SW", ky - k, u, base + 0.75, 0.07, 0.2)
        arch.window(m, "SW", ky - k, u, base + 0.42, 0.06, 0.15)
    props.banner(m, kx + k + 0.03, ky + k + 0.03, base + 1.0, height=0.4, width=0.09, face="SE")
    arch.arch_opening(m, "SE", kx + k, ky, base, 0.15, 0.27, fill=m.wood_dark)
    arch.stairs(m, "SE", kx + k, ky - 0.12, ky + 0.12, base, base + 0.09, 3, run=0.04)
    # Great hall against the keep.
    arch.walls(m, -0.1, -0.74, base, 0.6, -0.34, 0.36)
    arch.gable_roof(m, -0.1, -0.74, 0.6, -0.34, base + 0.36, 0.22, "X", overhang=0.05)
    arch.arch_opening(m, "SE", 0.6, -0.54, base, 0.12, 0.23, fill=m.wood_dark)
    for x in (0.05, 0.25, 0.45):
        arch.window(m, "SW", -0.74, x, base + 0.2, 0.05, 0.14)
    props.urn_with_flowers(m, 0.55, 0.14, base, 0.9, seed=4)
    props.barrels(m, 0.3, 0.6, base, 3, seed=2, radius=0.035)
    props.banner(m, 0.6, 0.2, base, height=0.55, width=0.08, face="SE")

def town_hall_empire(ctx):
    """Capitol basilica: gilded dome, statues and a marble forum."""
    m = ctx.mats
    basilica(ctx)
    # Forum dressing on top of the shared basilica plan.
    block(0.62, -0.94, 0, 0.95, 0.94, 0.016, m.paving, name="forum")
    props.carpet(m, 0.62, -0.08, 0.016, 0.95, 0.08, 0.02)
    props.fountain(m, 0.76, 0.62, 0.016, 0.72)
    props.fountain(m, 0.76, -0.62, 0.016, 0.72)
    for y in (-0.3, 0.3):
        props.statue(m, 0.88, y, 0.016, 0.8)

def dress(ctx, name):
    """Roman roof and standard details on shared military silhouettes."""
    if not ctx.at_least("castle"):
        return
    m = ctx.mats
    if name == "castle":
        from civs.shared import CASTLE_KEEP
        kx, ky, half, tall = CASTLE_KEEP
        base = 0.014
        arch.hip_roof(m, kx-half-.025, ky-half-.025, kx+half+.025, ky+half+.025, base+tall+.055, .22)
        for y in (-.75, .75):
            props.banner(m, .75, y, base, height=.9, width=.065, face="SE")
    elif name in ("barracks", "military-center"):
        props.banner(m, .72, -.68, .04, height=.7, width=.075, face="SE")

BUILDINGS = build_registry({
    "dark": town_hall_dark, "feudal": town_hall_feudal, "castle": town_hall_castle, "empire": town_hall_empire,
}, dress)
DECORATIONS = DEFAULT_DECORATIONS
ENVIRONMENT = environment_spec("#2e5a1c")

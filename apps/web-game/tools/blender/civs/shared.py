"""Compositions shared by every civilization. A layout reads the era's EraStyle through
its materials and architecture helpers, so it comes out mud-brick and flat-roofed for one
civ and tile-roofed stone for another. Civ modules supply palette, styles, a landmark Town
Hall per era and set dressing; see civs/rome.py.

Coordinates: footprint centre is the origin, 1 unit = 1 tile, +X faces lower right,
-Y faces lower left. Tall masses go to the back corner (-X, +Y) so they never hide
what is in front of them.
"""

import math
import random

from art_kit import architecture as arch
from art_kit import props
from art_kit.geometry import blade_field, block, cylinder, icosphere, lathe, ribbed_dome, join_all, rough_rock

# Ministry of War's ages drive progression; construction advances with them.

# Ministry of War's Ages, Dark onward, as authored eras.
ERA_ORDER = ("dark", "feudal", "castle", "empire")


class Ctx:
    """Handed to each building: materials plus the effect points the game animates."""

    def __init__(self, mats, era="castle", civ=None):
        self.mats = mats
        self.era = era
        self.civ = civ
        self.smoke = []

    def style_of(self, attribute, default=None):
        """Per-civ environment setting, e.g. FOREST or GROUND_TUFTS."""
        return getattr(self.civ, attribute, default)

    def at_least(self, era):
        return ERA_ORDER.index(self.era) >= ERA_ORDER.index(era)

    def add_smoke(self, x, y, z):
        self.smoke.append((x, y, z))

def pad(ctx, half_x, half_y=None, material=None, height=0.014, curb=True):
    """Low paved base. It grounds the sprite on any terrain; kept thin so it reads
    as paving laid into the ground rather than a board-game tile."""
    m = ctx.mats
    half_y = half_y if half_y is not None else half_x
    inset = 0.002 if curb else 0.0  # coplanar faces would render black under the curb
    block(-half_x + inset, -half_y + inset, 0, half_x - inset, half_y - inset, height, material or m.cobble, name="pad")
    if curb:
        t = 0.018
        for x0, y0, x1, y1 in (
            (-half_x, -half_y, half_x, -half_y + t), (-half_x, half_y - t, half_x, half_y),
            (-half_x, -half_y + t, -half_x + t, half_y - t), (half_x - t, -half_y + t, half_x, half_y - t),
        ):
            block(x0, y0, 0, x1, y1, height + 0.003, m.stone_dark, name="curb")
    return height

def finial(ctx):
    """Gilded orb and spike: crowns Roman domes and pediments."""
    m = ctx.mats

    def place(x, y, z):
        lathe((x, y, z), [
            (0.016, 0), (0.016, 0.012), (0.03, 0.03), (0.032, 0.042), (0.024, 0.058),
            (0.008, 0.07), (0.006, 0.13), (0.0, 0.17),
        ], m.gold, segments=10, name="finial")

    return place

def shield(ctx, face, plane, u, z, radius=0.05):
    """Red round shield with a gold boss hung on a wall."""
    m = ctx.mats
    if face == "SE":
        cylinder((plane, u, z), radius, 0.01, m.gold, axis="X", segments=16, name="shield_rim")
        cylinder((plane + 0.001, u, z), radius * 0.84, 0.01, m.cloth_primary, axis="X", segments=16, name="shield")
        cylinder((plane + 0.002, u, z), radius * 0.26, 0.012, m.gold, axis="X", segments=10, name="boss")
    else:
        cylinder((u, plane, z), radius, -0.01, m.gold, axis="Y", segments=16, name="shield_rim")
        cylinder((u, plane - 0.001, z), radius * 0.84, -0.01, m.cloth_primary, axis="Y", segments=16, name="shield")
        cylinder((u, plane - 0.002, z), radius * 0.26, -0.012, m.gold, axis="Y", segments=10, name="boss")

def chimney(ctx, x, y, z, height=0.2, size=0.05):
    m = ctx.mats
    block(x - size, y - size, z, x + size, y + size, z + height, m.wall, bevel=0.004, name="chimney")
    block(x - size - 0.01, y - size - 0.01, z + height - 0.015, x + size + 0.01, y + size + 0.01, z + height + 0.005, m.trim, name="chimney_cap")
    block(x - size + 0.012, y - size + 0.012, z + height + 0.005, x + size - 0.012, y + size - 0.012, z + height + 0.007, m.dark, name="flue")
    ctx.add_smoke(x, y, z + height + 0.01)

def stepped_gable_cap(ctx, face, plane, u0, u1, z, rise, steps=3):
    """Stepped parapet over a gable end, from the reference's tall town houses."""
    m = ctx.mats
    mid = (u0 + u1) / 2
    half = (u1 - u0) / 2
    for i in range(steps):
        inner = half * (1 - (i + 1) / (steps + 1))
        step_h = rise / (steps + 0.3)
        z0, z1 = z + i * step_h, z + (i + 1) * step_h + 0.012
        for sign in (-1, 1):
            a = mid + sign * inner
            b = mid + sign * (inner + half / (steps + 1) + 0.008)
            if face == "SE":
                block(plane - 0.02, min(a, b), z0, plane + 0.02, max(a, b), z1, m.trim, bevel=0.004, name="gable_step")
            else:
                block(min(a, b), plane - 0.02, z0, max(a, b), plane + 0.02, z1, m.trim, bevel=0.004, name="gable_step")
    if face == "SE":
        block(plane - 0.02, mid - half / (steps + 1), z + rise - 0.01, plane + 0.02, mid + half / (steps + 1), z + rise + 0.03, m.trim, bevel=0.004, name="gable_top")
    else:
        block(mid - half / (steps + 1), plane - 0.02, z + rise - 0.01, mid + half / (steps + 1), plane + 0.02, z + rise + 0.03, m.trim, bevel=0.004, name="gable_top")

def barracks_stone(ctx):
    """Fortified block: hall and wing around a drill yard, corner tower, red shields."""
    m = ctx.mats
    base = pad(ctx, 0.97, material=m.dirt, curb=False)

    # Hall across the back.
    h = 0.46
    arch.walls(m, -0.9, -0.5, base, -0.28, 0.9, h)
    arch.gable_roof(m, -0.9, -0.5, -0.28, 0.9, base + h, 0.28, "Y", overhang=0.05)
    arch.arch_opening(m, "SE", -0.28, -0.25, base, 0.13, 0.25)
    arch.arch_opening(m, "SE", -0.28, 0.0, base, 0.13, 0.25)
    for u in (-0.37, -0.12, 0.13):
        arch.window(m, "SE", -0.28, u, base + 0.36, 0.05, 0.1, arched=False)
    shield(ctx, "SE", -0.28, -0.25, base + 0.335)
    shield(ctx, "SE", -0.28, 0.0, base + 0.335)
    arch.window(m, "SW", -0.5, -0.59, base + 0.3, 0.1, 0.26)
    shield(ctx, "SW", -0.5, -0.59, base + 0.6, 0.055)

    # Wing on the +Y side with a gable end facing the yard.
    wh = 0.42
    arch.walls(m, -0.28, 0.32, base, 0.62, 0.9, wh)
    arch.gable_roof(m, -0.28, 0.32, 0.62, 0.9, base + wh, 0.24, "X", overhang=0.05)
    arch.arch_opening(m, "SE", 0.62, 0.61, base, 0.16, 0.28)
    for x in (-0.08, 0.17, 0.42):
        arch.arch_opening(m, "SW", 0.32, x, base, 0.11, 0.22)
        shield(ctx, "SW", 0.32, x, base + 0.31, 0.04)
    chimney(ctx, 0.15, 0.72, base + wh + 0.05, 0.18)

    # Square watchtower: the reference's strongest silhouette.
    arch.square_tower(m, -0.6, -0.73, base, 0.2, 0.92)
    props.banner(m, -0.6, -0.73, base + 1.0, height=0.45, width=0.11, face="SW")

    # Low crenellated perimeter so the yard stays readable.
    wall_h = 0.14
    block(0.84, -0.92, 0, 0.94, 0.3, wall_h, m.wall, bevel=0.006, name="yard_wall")
    arch.crenellations(m, 0.86, -0.9, 0.92, 0.25, wall_h, height=0.05, merlon=0.05, thickness=0.05)
    block(-0.4, -0.94, 0, 0.45, -0.84, wall_h, m.wall, bevel=0.006, name="yard_wall")
    for y in (0.31,):
        block(0.8, y, 0, 0.96, y + 0.14, 0.26, m.wall, bevel=0.006, name="gate_post")
        block(0.78, y - 0.012, 0.26, 0.98, y + 0.152, 0.285, m.trim, bevel=0.005, name="gate_post_cap")
    # Gate pier on the front corner, with a brazier.
    block(0.72, -0.98, 0, 0.98, -0.74, 0.24, m.wall, bevel=0.006, name="corner_pier")
    block(0.7, -1.0, 0.24, 1.0, -0.72, 0.27, m.trim, bevel=0.005, name="corner_pier_cap")
    block(0.45, -0.98, 0, 0.72, -0.86, 0.13, m.wall, bevel=0.006, name="yard_wall")
    icosphere((0.85, -0.86, 0.3), 0.035, m.flat("brazier_fire", "#f39b2c", 0.6), subdivisions=2, name="brazier")

    # Drill yard dressing.
    for x, y in ((0.34, -0.46), (0.05, -0.2), (0.34, -0.03), (0.05, -0.65)):
        training_dummy(ctx, x, y, base)
    props.barrels(m, 0.7, 0.14, base, 3, seed=2, radius=0.04)
    props.crate_stack(m, -0.2, -0.78, base, 0.075)
    props.stone_ball_pile(m, 0.62, -0.62, base, radius=0.026)
    weapon_rack(ctx, 0.74, -0.32, base)
    props.banner(m, 0.76, -0.68, base, height=0.72, width=0.1, face="SE")

def training_dummy(ctx, x, y, z):
    m = ctx.mats
    cylinder((x, y, z), 0.01, 0.2, m.wood_dark, segments=6, name="dummy_post")
    block(x - 0.008, y - 0.07, z + 0.13, x + 0.008, y + 0.07, z + 0.145, m.wood, name="dummy_arm")
    straw = m.flat("straw", m.palette.extras["straw"], 0.95)
    block(x - 0.03, y - 0.04, z + 0.08, x + 0.03, y + 0.04, z + 0.165, straw, bevel=0.006, name="dummy_body")
    icosphere((x, y, z + 0.195), 0.026, straw, subdivisions=2, name="dummy_head")

def weapon_rack(ctx, x, y, z):
    m = ctx.mats
    block(x - 0.012, y - 0.13, z + 0.12, x + 0.012, y + 0.13, z + 0.135, m.wood, name="rack_bar")
    for sy in (-0.12, 0.12):
        cylinder((x, y + sy, z), 0.008, 0.14, m.wood_dark, segments=6, name="rack_post")
    for i in range(5):
        yy = y - 0.09 + i * 0.045
        cylinder((x + 0.012, yy, z), 0.004, 0.23, m.wood_dark, segments=5, name="spear")
        cylinder((x + 0.012, yy, z + 0.23), 0.008, 0.035, m.metal, radius_top=0.0, segments=5, name="spear_tip", smooth=False)

def archery_range_stone(ctx):
    """Open training ground: shooting lanes, straw targets and a colonnaded gallery."""
    m = ctx.mats
    base = pad(ctx, 0.97, material=m.grass, curb=False)

    # Sanded lanes from the firing line toward the targets at the back.
    for y in (-0.62, -0.26, 0.1):
        block(-0.82, y - 0.1, base, 0.74, y + 0.1, base + 0.006, m.dirt, name="lane")
        props.archery_target(m, -0.72, y, base + 0.006, 0.09)
    block(0.5, -0.8, base + 0.006, 0.53, 0.26, base + 0.012, m.trim, name="firing_line")

    # Berm stops stray arrows and sets off the targets.
    block(-0.95, -0.85, base, -0.84, 0.32, base + 0.3, m.wall, bevel=0.008, name="backstop")
    block(-0.97, -0.87, base + 0.29, -0.82, 0.34, base + 0.325, m.trim, bevel=0.005, name="backstop_cap")

    # Gallery along the +Y edge, open to the lanes.
    h = 0.34
    block(-0.92, 0.42, base, 0.92, 0.92, base + 0.03, m.trim, bevel=0.004, name="gallery_floor")
    block(-0.92, 0.72, base, 0.92, 0.92, base + h, m.wall, bevel=0.006, name="gallery_back")
    for x in (-0.6, -0.1, 0.4):
        arch.arch_opening(m, "SW", 0.72, x, base + 0.03, 0.14, 0.24)
    arch.colonnade(m, "SW", 0.72, -0.86, 0.86, base + 0.03, h - 0.03, 8, radius=0.022, outset=0.26)
    block(-0.92, 0.42, base + h, 0.92, 0.92, base + h + 0.04, m.trim, bevel=0.006, name="gallery_beam")
    arch.gable_roof(m, -0.92, 0.42, 0.92, 0.92, base + h + 0.04, 0.2, "X", overhang=0.04, gable_mat=m.wall)
    props.banner(m, 0.82, 0.3, base, height=0.62, width=0.1, face="SE")

    # Lookout at the back corner keeps a civic skyline on an otherwise low sprite.
    arch.square_tower(m, -0.74, 0.7, base, 0.15, 0.68)

    # Equipment.
    bow_rack(ctx, 0.72, -0.84, base)
    props.barrels(m, 0.74, 0.1, base, 3, seed=4, radius=0.035)
    props.crate_stack(m, 0.8, -0.28, base, 0.07)
    for x in (-0.28, 0.1):
        props.shrub(m, x, -0.9, base, 0.05, seed=int(x * 50) + 77)
    # Low kerb wall along the front edges.
    block(-0.95, -0.97, 0, 0.6, -0.92, 0.07, m.wall, bevel=0.004, name="kerb")
    block(0.92, -0.97, 0, 0.97, 0.38, 0.07, m.wall, bevel=0.004, name="kerb")
    # Volley of arrows stuck in the targets' lanes.
    for x, y in ((-0.55, -0.55), (-0.5, -0.2), (-0.58, 0.17), (-0.44, -0.68)):
        cylinder((x, y, base), 0.003, 0.08, m.wood, segments=4, name="arrow", smooth=False)

def bow_rack(ctx, x, y, z):
    m = ctx.mats
    block(x - 0.11, y - 0.012, z + 0.14, x + 0.11, y + 0.012, z + 0.155, m.wood, name="rack_bar")
    for sx in (-0.1, 0.1):
        cylinder((x + sx, y, z), 0.008, 0.16, m.wood_dark, segments=6, name="rack_post")
    for i in range(4):
        px = x - 0.07 + i * 0.047
        cylinder((px, y - 0.012, z), 0.004, 0.22, m.flat("bow", "#9a6a35", 0.6), segments=5, name="bow")

def stable_stone(ctx):
    """L-shaped stalls wrapping a fenced paddock, with hay and horses."""
    m = ctx.mats
    base = pad(ctx, 0.97, material=m.dirt, curb=False)

    # Long block along X at the back.
    h = 0.38
    arch.walls(m, -0.92, 0.28, base, 0.92, 0.9, h)
    arch.gable_roof(m, -0.92, 0.28, 0.92, 0.9, base + h, 0.24, "X", overhang=0.05)
    for x in (-0.28, -0.03, 0.22, 0.47, 0.72):
        arch.arch_opening(m, "SW", 0.28, x, base, 0.14, 0.27, fill=m.wood_dark)
    arch.arch_opening(m, "SE", 0.92, 0.59, base, 0.18, 0.3, fill=m.wood_dark)
    hay_door = base + h + 0.04
    block(0.925, 0.53, hay_door, 0.94, 0.65, hay_door + 0.11, m.planks, name="hay_door")

    # Wing along Y, gable toward the camera.
    wh = 0.36
    arch.walls(m, -0.92, -0.9, base, -0.42, 0.28, wh)
    arch.gable_roof(m, -0.92, -0.9, -0.42, 0.28, base + wh, 0.22, "Y", overhang=0.05)
    for y in (-0.72, -0.47, -0.22, 0.03):
        arch.arch_opening(m, "SE", -0.42, y, base, 0.14, 0.26, fill=m.wood_dark)
    arch.arch_opening(m, "SW", -0.9, -0.67, base, 0.18, 0.28, fill=m.wood_dark)

    # Paddock.
    x0, x1, y0, y1 = -0.3, 0.86, -0.86, 0.14
    props.fence(m, x0, y0, x1, y0, base, 0.12, 0.13)
    props.fence(m, x1, y0, x1, y1, base, 0.12, 0.13)
    props.horse(m, 0.2, -0.28, base, "#6b3f22", "X")
    props.horse(m, 0.46, -0.6, base, "#2f2219", "Y")
    props.horse(m, -0.05, -0.56, base, "#a06a38", "X")
    props.trough(m, 0.68, -0.18, base, 0.24, 0.07, "Y")
    for i, (x, y) in enumerate(((-0.18, 0.08), (-0.05, 0.08), (0.08, 0.08), (-0.12, 0.08))):
        props.hay_bale(m, x, y, base + (0.09 if i == 3 else 0), 0.05, 0.1)
    props.banner(m, 0.82, 0.22, base, height=0.62, width=0.1, face="SE")
    props.barrels(m, 0.92, -0.72, 0.0, 2, seed=5, radius=0.03)

def farm_stone(ctx):
    """Tall stepped-gable farmhouse behind ripening fields."""
    m = ctx.mats
    base = pad(ctx, 0.48, material=m.dirt, curb=False, height=0.012)

    props.crop_field(m, 0.02, -0.45, 0.45, -0.04, base, rows=5, color_a="#d6bb45", color_b="#c9ab3a", seed=2)
    props.crop_field(m, 0.02, 0.04, 0.45, 0.44, base, rows=5, color_a="#88a83b", color_b="#6f9531", seed=3)
    props.crop_field(m, -0.44, -0.45, -0.04, -0.2, base, rows=3, color_a="#9db640", color_b="#b2bf42", seed=4)

    h = 0.3
    x0, y0, x1, y1 = -0.43, -0.12, -0.05, 0.42
    arch.walls(m, x0, y0, base, x1, y1, h, material=m.plaster)
    arch.gable_roof(m, x0, y0, x1, y1, base + h, 0.26, "Y", overhang=0.035, gable_mat=m.plaster)
    stepped_gable_cap(ctx, "SW", y0, x0 - 0.01, x1 + 0.01, base + h, 0.26)
    arch.arch_opening(m, "SW", y0, -0.24, base, 0.1, 0.17, fill=m.wood_dark)
    arch.window(m, "SW", y0, -0.24, base + 0.34, 0.06, 0.1)
    arch.window(m, "SE", x1, 0.06, base + 0.2, 0.06, 0.12, arched=False)
    arch.window(m, "SE", x1, 0.27, base + 0.2, 0.06, 0.12, arched=False)
    chimney(ctx, -0.24, 0.3, base + h + 0.1, 0.14, 0.03)

    props.hay_bale(m, -0.03, -0.17, base, 0.04, 0.08)
    props.sack(m, -0.33, -0.17, base, 0.032)
    props.sack(m, -0.27, -0.17, base, 0.03)
    props.fence(m, 0.02, -0.47, 0.46, -0.47, 0.0, 0.07, 0.11)
    props.fence(m, 0.47, -0.47, 0.47, 0.44, 0.0, 0.07, 0.11)

def sawmill_stone(ctx):
    """Timber yard: stone workshop with smoking chimney, canvas shed, logs and planks."""
    m = ctx.mats
    base = pad(ctx, 0.48, material=m.dirt, curb=False, height=0.012)

    # Stone workshop at the back corner.
    h = 0.26
    x0, y0, x1, y1 = -0.44, 0.0, -0.06, 0.44
    arch.walls(m, x0, y0, base, x1, y1, h)
    arch.gable_roof(m, x0, y0, x1, y1, base + h, 0.18, "X", overhang=0.035)
    arch.arch_opening(m, "SE", x1, 0.22, base, 0.16, 0.2, fill=m.wood_dark)
    arch.window(m, "SW", y0, -0.25, base + 0.15, 0.08, 0.13)
    chimney(ctx, -0.33, 0.33, base + h + 0.04, 0.2, 0.032)

    # Timber saw shed: open posts under a tile roof, cross-cut log on the bench.
    sx0, sy0, sx1, sy1 = -0.05, 0.03, 0.42, 0.42
    for x in (sx0 + 0.03, sx1 - 0.03):
        for y in (sy0 + 0.03, sy1 - 0.03):
            cylinder((x, y, base), 0.016, 0.24, m.wood, segments=7, name="shed_post")
    arch.hip_roof(m, sx0, sy0, sx1, sy1, base + 0.24, 0.1, overhang=0.03, ridge=0.2)
    block(0.08, 0.14, base, 0.3, 0.3, base + 0.07, m.planks, name="saw_bench")
    cylinder((0.04, 0.22, base + 0.098), 0.028, 0.3, m.bark, axis="X", segments=10, name="bench_log")
    cylinder((0.19, 0.22, base + 0.098), 0.07, 0.006, m.metal, axis="X", segments=20, name="saw_blade")

    # Yard.
    props.log_pile(m, -0.38, -0.4, base, length=0.3, radius=0.035, rows=3, axis="Y")
    props.log_pile(m, 0.03, -0.38, base, length=0.3, radius=0.033, rows=2, axis="X")
    props.plank_stack(m, 0.04, -0.15, base, 0.32, 0.14, layers=5)
    props.crate(m, 0.38, 0.0, base, 0.07)

def quarry_stone(ctx):
    """Terraced limestone pit with a timber crane and a cut-block yard."""
    m = ctx.mats
    base = pad(ctx, 0.48, material=m.stone_dark, curb=False, height=0.012)

    # Benches cut back into the corner; each drop shows raw bedrock, each top a
    # pale freshly worked floor. Pale tops against dark faces is what reads as "pit".
    benches = (
        (-0.47, -0.02, 0.47, 0.47, 0.16),
        (-0.47, 0.13, 0.28, 0.47, 0.3),
        (-0.47, 0.27, 0.08, 0.47, 0.44),
        (-0.47, -0.3, -0.24, -0.02, 0.1),
    )
    for x0, y0, x1, y1, h in benches:
        block(x0, y0, base, x1, y1, base + h, m.cut_rock, bevel=0.012, name="quarry_face")
        block(x0 + 0.015, y0 + 0.015, base + h, x1 - 0.015, y1 - 0.015, base + h + 0.004, m.trim, name="quarry_floor")
    props.rock_cluster(m, -0.33, 0.37, base + 0.44, 0.09, seed=11, count=3)
    props.rock_cluster(m, 0.3, 0.3, base + 0.16, 0.07, seed=12, count=3)
    props.stone_blocks(m, 0.03, 0.03, base + 0.16, count=2, seed=14, size=0.06)

    # A-frame crane lifting a block out of the pit.
    px, py = 0.08, -0.24
    for dy in (-0.09, 0.09):
        cylinder((px, py + dy, base), 0.012, 0.62, m.wood, radius_top=0.009, segments=6, name="crane_leg")
    block(px - 0.014, py - 0.1, base + 0.59, px + 0.014, py + 0.1, base + 0.615, m.wood_dark, name="crane_head")
    cylinder((px - 0.05, py, base + 0.6), 0.012, 0.38, m.wood, axis="X", segments=6, name="crane_boom")
    cylinder((px + 0.31, py, base + 0.27), 0.002, 0.33, m.wood_dark, segments=4, name="crane_rope")
    block(px + 0.255, py - 0.05, base + 0.18, px + 0.365, py + 0.05, base + 0.27, m.trim, bevel=0.005, name="lifted_block")

    props.stone_blocks(m, -0.2, -0.46, base, count=4, seed=9, size=0.08)
    props.stone_blocks(m, 0.28, -0.08, base, count=2, seed=10, size=0.075)
    props.rock_cluster(m, -0.08, -0.08, base, 0.04, seed=4, count=3)

def gold_mine_stone(ctx):
    """Timbered adit in a rock hill: rails, an ore cart, and a smoking smelter."""
    m = ctx.mats
    base = pad(ctx, 0.48, material=m.dirt, curb=False, height=0.012)

    # Rock hill kept behind the portal plane so the entrance stays visible.
    hill = []
    rng = random.Random(21)
    for i in range(18):
        x = rng.uniform(-0.42, -0.1)
        y = rng.uniform(0.02, 0.44)
        r = rng.uniform(0.14, 0.24)
        z = base + rng.uniform(0.02, 0.26)
        hill.append(rough_rock((x, y, z), r, m.rock, squash=0.9, seed=30 + i, name="hill"))
    join_all(hill, "hill")

    # Timber portal facing +X, set into a dressed stone surround.
    px = 0.0
    py = 0.24
    block(px - 0.2, py - 0.2, base, px, py + 0.2, base + 0.36, m.cut_rock, bevel=0.012, name="portal_face")
    block(px - 0.004, py - 0.12, base, px + 0.004, py + 0.12, base + 0.25, m.dark, name="adit")
    for dy in (-0.13, 0.13):
        block(px, py + dy - 0.024, base, px + 0.05, py + dy + 0.024, base + 0.28, m.wood, name="portal_post")
    block(px - 0.005, py - 0.18, base + 0.27, px + 0.058, py + 0.18, base + 0.325, m.wood, name="portal_lintel")
    icosphere((px + 0.06, py - 0.08, base + 0.22), 0.017, m.flat("lamp", "#f7b23d", 0.5), subdivisions=1, name="lamp")

    # Rails running out to the cart.
    for dy in (-0.05, 0.05):
        block(px + 0.01, py + dy - 0.006, base + 0.005, 0.47, py + dy + 0.006, base + 0.012, m.metal, name="rail")
    for i in range(8):
        x = px + 0.03 + i * 0.056
        block(x, py - 0.08, base, x + 0.024, py + 0.08, base + 0.006, m.wood_dark, name="sleeper")

    # Ore cart heaped with gold.
    cx, cy = 0.3, py
    block(cx - 0.075, cy - 0.055, base + 0.03, cx + 0.075, cy + 0.055, base + 0.115, m.planks, name="cart")
    for dx in (-0.05, 0.05):
        cylinder((cx + dx, cy - 0.06, base + 0.03), 0.026, 0.008, m.metal, axis="Y", segments=10, name="cart_wheel")
    icosphere((cx, cy, base + 0.1), 0.05, m.stone_dark, subdivisions=2, squash=0.6, name="ore_bed")
    for i in range(34):
        angle, reach = i * 2.4, (i / 34) ** 0.5
        icosphere((cx + math.cos(angle) * reach * 0.052, cy + math.sin(angle) * reach * 0.042, base + 0.125 - reach * 0.012),
                  0.008, m.gold, subdivisions=1, jitter=0.25, seed=i, name="ore", smooth=False)

    # Smelter on the front-left with chimney smoke.
    h = 0.2
    x0, y0, x1, y1 = -0.42, -0.42, -0.1, -0.1
    arch.walls(m, x0, y0, base, x1, y1, h)
    arch.gable_roof(m, x0, y0, x1, y1, base + h, 0.13, "Y", overhang=0.03)
    arch.arch_opening(m, "SE", x1, -0.26, base, 0.1, 0.14, fill=m.flat("forge_glow", "#d9581d", 0.7))
    chimney(ctx, -0.34, -0.17, base + h + 0.02, 0.18, 0.03)

    # Gold heap in the yard: the instant read for this building.
    nuggets = random.Random(40)
    for cx, cy, spread, count in ((0.13, -0.3, 0.075, 70), (0.25, -0.27, 0.045, 32), (0.05, -0.39, 0.04, 26)):
        for _ in range(count):
            angle, reach = nuggets.uniform(0, 6.28), nuggets.uniform(0, 1) ** 0.6
            height = (1 - reach) * spread * 0.7 + 0.005
            icosphere((cx + math.cos(angle) * reach * spread, cy + math.sin(angle) * reach * spread, base + height),
                      nuggets.uniform(0.007, 0.014), m.gold, subdivisions=1, jitter=0.25, seed=nuggets.randint(0, 999), name="nugget", smooth=False)
    props.crate(m, 0.38, -0.08, base, 0.07)

def warehouse_stone(ctx):
    """Horreum: pedimented granary hall with market stalls, barrels and amphorae."""
    m = ctx.mats
    base = pad(ctx, 0.48)

    h = 0.36
    x0, y0, x1, y1 = -0.43, -0.08, 0.14, 0.43
    arch.walls(m, x0, y0, base, x1, y1, h)
    arch.gable_roof(m, x0, y0, x1, y1, base + h, 0.2, "X", overhang=0.04)
    # Temple-front gable end with a large arched loading door and pilasters.
    arch.arch_opening(m, "SE", x1, 0.175, base, 0.2, 0.28, fill=m.wood_dark)
    arch.colonnade(m, "SE", x1, -0.03, 0.38, base, h - 0.01, 2, radius=0.018, outset=0.018)
    arch.pediment(m, "SE", x1, y0, y1, base + h, 0.2, depth=0.02, accent=m.gold)
    for x in (-0.32, -0.12):
        arch.window(m, "SW", y0, x, base + 0.21, 0.07, 0.14)
    props.banner(m, x1 + 0.03, 0.46, base, height=0.42, width=0.06, face="SE")

    # Forecourt.
    props.market_stall(m, -0.14, -0.31, base, 0.3, 0.14, seed=2)
    props.barrels(m, 0.3, 0.12, base, 3, seed=7, radius=0.036)
    props.crate_stack(m, 0.17, -0.38, base, 0.065)
    for x, y in ((0.34, -0.12), (0.4, -0.2), (0.36, -0.28)):
        props.amphora(m, x, y, base, 0.75)
    props.sack(m, 0.25, -0.08, base, 0.034)
    props.sack(m, 0.2, -0.13, base, 0.03)

def stockade(ctx, x0, y0, x1, y1, z=0.0, height=0.3, radius=0.026):
    """First-line defence: driven logs, or a mud curtain where timber is scarce."""
    m = ctx.mats
    if m.style.stockade == "logs":
        props.palisade(m, x0, y0, x1, y1, z, height, radius)
        return
    t = radius * 1.3
    # Runs along X own the corners; runs along Y stop short, so no faces coincide.
    if abs(y1 - y0) < 1e-6:
        block(min(x0, x1) - t, y0 - t, z, max(x0, x1) + t, y0 + t, z + height * 1.05, m.mudbrick, name="mud_wall")
    else:
        block(x0 - t, min(y0, y1) + t, z, x0 + t, max(y0, y1) - t, z + height * 1.05, m.mudbrick, name="mud_wall")


def tower(ctx, x, y, z, half, height):
    m = ctx.mats
    if ctx.era == "dark":
        arch.watch_tower(m, x, y, z, half * 0.8, height * 0.75)
    elif ctx.era == "feudal":
        arch.walls(m, x - half, y - half, z, x + half, y + half, height, material=m.rubble, plinth=0)
        arch.window(m, "SE", x + half, y, z + height * 0.65, 0.05, 0.13)
        arch.window(m, "SW", y - half, x, z + height * 0.65, 0.05, 0.13)
        arch.hip_roof(m, x - half, y - half, x + half, y + half, z + height, half * 1.5, overhang=0.04)
    else:
        cap = m.style.tower_cap
        arch.square_tower(m, x, y, z, half, height, crenellated=cap != "roof")
        if cap == "roof" or ctx.era == "empire" and cap == "crenel":
            arch.hip_roof(m, x - half, y - half, x + half, y + half, z + height + 0.05, half * 1.1, overhang=0.07 if cap == "roof" else 0.05)
            finial(ctx)(x, y, z + height + 0.05 + half * 1.1)
        elif cap == "dome":
            arch.onion_dome(m, x, y, z + height + 0.05, half * 0.72, half * 1.6)
            finial(ctx)(x, y, z + height + 0.05 + half * 1.6)

def barracks_dark(ctx):
    """War camp: stockade, thatched huts, straw dummies and a lookout."""
    m = ctx.mats
    base = pad(ctx, 0.97, material=m.dirt, curb=False)
    for x0, y0, x1, y1, ridge in ((-0.85, 0.3, -0.25, 0.85, "Y"), (0.0, 0.42, 0.68, 0.86, "X"), (-0.85, -0.5, -0.38, 0.06, "Y")):
        arch.walls(m, x0, y0, base, x1, y1, 0.22)
        arch.gable_roof(m, x0, y0, x1, y1, base + 0.22, 0.28, ridge, overhang=0.08)
        if ridge == "Y":
            arch.arch_opening(m, "SW", y0, (x0 + x1) / 2, base, 0.1, 0.19, fill=m.wood_dark)
        else:
            arch.arch_opening(m, "SE", x1, (y0 + y1) / 2, base, 0.1, 0.19, fill=m.wood_dark)
    arch.watch_tower(m, -0.74, -0.74, base, 0.12, 0.6)
    props.banner(m, -0.74, -0.74, base + 0.84, height=0.28, width=0.08, face="SW")
    for a, b, c, d in ((-0.93, -0.93, 0.93, -0.93), (0.93, -0.93, 0.93, -0.18), (0.93, 0.18, 0.93, 0.93), (-0.93, 0.93, 0.93, 0.93), (-0.93, -0.93, -0.93, 0.93)):
        stockade(ctx, a, b, c, d, base, 0.22, 0.022)
    for x, y in ((0.3, -0.5), (0.05, -0.2), (0.45, -0.1), (0.1, -0.62)):
        training_dummy(ctx, x, y, base)
    weapon_rack(ctx, 0.74, -0.5, base)
    props.barrels(m, 0.72, 0.2, base, 2, seed=2, radius=0.035)
    cylinder((0.3, 0.14, base), 0.06, 0.015, m.rubble, segments=12, name="fire_ring")
    ctx.add_smoke(0.3, 0.14, base + 0.03)

def barracks_feudal(ctx):
    """Garrison hall with a masonry tower and a timber-fenced practice yard."""
    m = ctx.mats
    base = pad(ctx, 0.97, material=m.dirt, curb=False)
    h = 0.42
    arch.walls(m, -0.9, -0.3, base, -0.28, 0.9, h)
    arch.gable_roof(m, -0.9, -0.3, -0.28, 0.9, base + h, 0.3, "Y", overhang=0.06)
    for u in (-0.1, 0.2, 0.5):
        arch.arch_opening(m, "SE", -0.28, u, base, 0.11, 0.22, fill=m.wood_dark)
    shield(ctx, "SE", -0.28, 0.2, base + 0.33)
    arch.arch_opening(m, "SW", -0.3, -0.59, base, 0.12, 0.23, fill=m.wood_dark)
    tower(ctx, -0.6, -0.68, base, 0.2, 0.74)
    props.banner(m, -0.6, -0.68, base + 1.0, height=0.34, width=0.08, face="SW")
    props.fence(m, -0.36, -0.9, 0.9, -0.9, 0.0, 0.13, 0.12)
    props.fence(m, 0.92, -0.9, 0.92, 0.9, 0.0, 0.13, 0.12)
    for x, y in ((0.3, -0.5), (0.05, -0.2), (0.5, -0.15), (0.2, 0.2)):
        training_dummy(ctx, x, y, base)
    weapon_rack(ctx, 0.72, -0.55, base)
    props.barrels(m, 0.6, 0.6, base, 3, seed=2, radius=0.04)
    props.crate_stack(m, 0.1, 0.65, base, 0.07)
    props.banner(m, 0.72, 0.28, base, height=0.6, width=0.08, face="SE")

def barracks_empire(ctx):
    """Legion headquarters: the fortified plan in marble with a triumphal arch."""
    m = ctx.mats
    barracks_stone(ctx)
    # Triumphal arch standing clear of the corner pier, over the yard's front wall line.
    gx, gy = 0.25, -0.74
    block(gx - 0.2, gy - 0.05, 0, gx - 0.08, gy + 0.05, 0.36, m.wall, bevel=0.005, name="arch_pier")
    block(gx + 0.08, gy - 0.05, 0, gx + 0.2, gy + 0.05, 0.36, m.wall, bevel=0.005, name="arch_pier")
    block(gx - 0.22, gy - 0.06, 0.36, gx + 0.22, gy + 0.06, 0.46, m.trim, bevel=0.006, name="arch_attic")
    block(gx - 0.08, gy - 0.05, 0.27, gx + 0.08, gy + 0.05, 0.36, m.wall, name="arch_top")
    block(gx - 0.05, gy - 0.02, 0.46, gx + 0.05, gy + 0.02, 0.5, m.gold, name="arch_quadriga")
    for x, y in ((0.2, -0.75), (0.8, -0.05)):
        props.statue(m, x, y, 0.014, 0.8)

def archery_range_dark(ctx):
    """A clearing with straw butts, a lean-to and a rough fence."""
    m = ctx.mats
    base = pad(ctx, 0.97, material=m.grass, curb=False)
    for y in (-0.5, 0.0):
        block(-0.8, y - 0.1, base, 0.5, y + 0.1, base + 0.005, m.dirt, name="lane")
        props.archery_target(m, -0.72, y, base, 0.085)
    # Earth bank behind the butts.
    props.rock_cluster(m, -0.92, -0.25, 0, 0.16, seed=4, count=4)
    for x, y in ((-0.05, 0.55), (0.6, 0.55)):
        cylinder((x, y, base), 0.016, 0.26, m.bark, segments=7, name="lean_post")
    arch.gable_roof(m, -0.25, 0.42, 0.8, 0.88, base + 0.24, 0.22, "X", overhang=0.05, gable_mat=m.daub)
    block(-0.25, 0.8, base, 0.8, 0.88, base + 0.24, m.planks, name="lean_back")
    arch.watch_tower(m, -0.72, 0.72, base, 0.1, 0.46)
    props.fence(m, -0.94, -0.92, 0.94, -0.92, 0.0, 0.1, 0.13)
    props.fence(m, 0.94, -0.92, 0.94, 0.9, 0.0, 0.1, 0.13)
    bow_rack(ctx, 0.74, 0.1, base)
    props.barrels(m, 0.5, 0.25, base, 2, seed=4, radius=0.032)

def archery_range_feudal(ctx):
    """Timber gallery along the lanes, with a stone-footed backstop."""
    m = ctx.mats
    base = pad(ctx, 0.97, material=m.grass, curb=False)
    for y in (-0.62, -0.26, 0.1):
        block(-0.82, y - 0.1, base, 0.74, y + 0.1, base + 0.005, m.dirt, name="lane")
        props.archery_target(m, -0.72, y, base, 0.09)
    block(-0.95, -0.85, 0, -0.85, 0.3, 0.22, m.rubble, bevel=0.006, name="backstop")
    h = 0.32
    block(-0.92, 0.72, base, 0.92, 0.9, base + h, m.plaster, bevel=0.005, name="gallery_back")
    arch._timber_frame(m, "SW", 0.72, -0.92, 0.92, base, base + h)
    for i in range(7):
        x = -0.86 + i * 0.287
        cylinder((x, 0.46, base), 0.018, h, m.wood, segments=8, name="gallery_post")
    arch.gable_roof(m, -0.92, 0.44, 0.92, 0.9, base + h, 0.26, "X", overhang=0.05, gable_mat=m.plaster)
    tower(ctx, -0.74, 0.72, base, 0.14, 0.6)
    bow_rack(ctx, 0.72, -0.84, base)
    props.barrels(m, 0.74, 0.1, base, 3, seed=4, radius=0.035)
    props.banner(m, 0.82, 0.3, base, height=0.55, width=0.08, face="SE")
    props.fence(m, -0.94, -0.94, 0.6, -0.94, 0.0, 0.09, 0.13)
    props.fence(m, 0.94, -0.94, 0.94, 0.38, 0.0, 0.09, 0.13)

def archery_range_empire(ctx):
    m = ctx.mats
    archery_range_stone(ctx)
    for y in (-0.84, 0.3):
        props.statue(m, 0.86, y, 0.014, 0.75)
    props.urn_with_flowers(m, 0.55, -0.84, 0.014, 0.9, seed=8)
    props.urn_with_flowers(m, -0.1, -0.84, 0.014, 0.9, seed=9)

def stable_dark(ctx):
    """Thatched horse barn beside a pole corral."""
    m = ctx.mats
    base = pad(ctx, 0.97, material=m.dirt, curb=False)
    h = 0.26
    arch.walls(m, -0.9, 0.3, base, 0.5, 0.88, h)
    arch.gable_roof(m, -0.9, 0.3, 0.5, 0.88, base + h, 0.36, "X", overhang=0.08)
    arch.arch_opening(m, "SE", 0.5, 0.59, base, 0.18, 0.22, fill=m.wood_dark)
    for x in (-0.6, -0.25, 0.1):
        arch.arch_opening(m, "SW", 0.3, x, base, 0.14, 0.2, fill=m.wood_dark)
    props.fence(m, -0.75, -0.86, 0.86, -0.86, base, 0.13, 0.15)
    props.fence(m, 0.86, -0.86, 0.86, 0.15, base, 0.13, 0.15)
    props.fence(m, -0.75, -0.86, -0.75, 0.15, base, 0.13, 0.15)
    props.horse(m, 0.25, -0.3, base, "#6b3f22", "X")
    props.horse(m, -0.2, -0.55, base, "#2f2219", "Y")
    props.trough(m, 0.65, -0.05, base, 0.22, 0.07, "Y")
    for x, y in ((0.68, 0.45), (0.8, 0.5)):
        props.hay_bale(m, x, y, base, 0.05, 0.1)

def stable_feudal(ctx):
    """Timber-framed stable block with a hayloft over stone stalls."""
    m = ctx.mats
    base = pad(ctx, 0.97, material=m.dirt, curb=False)
    h = 0.36
    arch.walls(m, -0.92, 0.28, base, 0.92, 0.9, h)
    arch.gable_roof(m, -0.92, 0.28, 0.92, 0.9, base + h, 0.3, "X", overhang=0.06)
    for x in (-0.55, -0.2, 0.15, 0.5):
        arch.arch_opening(m, "SW", 0.28, x, base, 0.14, 0.2, fill=m.wood_dark)
    arch.arch_opening(m, "SE", 0.92, 0.59, base, 0.18, 0.22, fill=m.wood_dark)
    block(0.925, 0.53, base + h - 0.02, 0.94, 0.65, base + h + 0.1, m.planks, name="hay_door")
    props.fence(m, -0.9, -0.88, 0.88, -0.88, base, 0.13, 0.14)
    props.fence(m, 0.88, -0.88, 0.88, 0.14, base, 0.13, 0.14)
    props.horse(m, 0.25, -0.28, base, "#6b3f22", "X")
    props.horse(m, 0.5, -0.6, base, "#2f2219", "Y")
    props.horse(m, -0.3, -0.5, base, "#a06a38", "X")
    props.trough(m, 0.68, -0.08, base, 0.24, 0.07, "Y")
    for x, y in ((-0.6, 0.12), (-0.47, 0.12), (-0.34, 0.12)):
        props.hay_bale(m, x, y, base, 0.05, 0.1)
    props.banner(m, 0.82, 0.2, base, height=0.55, width=0.08, face="SE")

def stable_empire(ctx):
    m = ctx.mats
    stable_stone(ctx)
    props.fountain(m, 0.12, -0.08, 0.014, 0.6)
    props.statue(m, 0.92, -0.92, 0.0, 0.85)

def farm_dark(ctx):
    """Round-shouldered thatched cot and a small strip field."""
    m = ctx.mats
    base = pad(ctx, 0.48, material=m.dirt, curb=False, height=0.012)
    props.crop_field(m, 0.02, -0.44, 0.44, 0.02, base, rows=4, color_a="#b9a23f", color_b="#a3913a", seed=2)
    x0, y0, x1, y1 = -0.42, -0.02, -0.06, 0.4
    arch.walls(m, x0, y0, base, x1, y1, 0.17)
    arch.gable_roof(m, x0, y0, x1, y1, base + 0.17, 0.24, "Y", overhang=0.06)
    arch.arch_opening(m, "SW", y0, -0.24, base, 0.08, 0.14, fill=m.wood_dark)
    props.hay_bale(m, -0.36, -0.2, base, 0.04, 0.08)
    props.sack(m, -0.22, -0.16, base, 0.03)
    props.fence(m, 0.0, -0.46, 0.46, -0.46, 0.0, 0.07, 0.11)
    props.fence(m, 0.47, -0.46, 0.47, 0.06, 0.0, 0.07, 0.11)

def farm_feudal(ctx):
    """Timber-framed farmhouse with a shingle roof and larger fields."""
    m = ctx.mats
    base = pad(ctx, 0.48, material=m.dirt, curb=False, height=0.012)
    props.crop_field(m, 0.02, -0.45, 0.45, -0.04, base, rows=5, color_a="#d6bb45", color_b="#c9ab3a", seed=2)
    props.crop_field(m, 0.02, 0.04, 0.45, 0.44, base, rows=5, color_a="#88a83b", color_b="#6f9531", seed=3)
    x0, y0, x1, y1 = -0.43, -0.1, -0.05, 0.42
    arch.walls(m, x0, y0, base, x1, y1, 0.26)
    arch.gable_roof(m, x0, y0, x1, y1, base + 0.26, 0.26, "Y", overhang=0.04)
    arch.arch_opening(m, "SW", y0, -0.24, base, 0.09, 0.15, fill=m.wood_dark)
    chimney(ctx, -0.24, 0.3, base + 0.34, 0.14, 0.03)
    props.hay_bale(m, -0.03, -0.17, base, 0.04, 0.08)
    props.fence(m, 0.02, -0.47, 0.46, -0.47, 0.0, 0.07, 0.11)
    props.fence(m, 0.47, -0.47, 0.47, 0.44, 0.0, 0.07, 0.11)

def farm_empire(ctx):
    """Villa rustica: columned portico over ordered vines and cypress."""
    m = ctx.mats
    base = pad(ctx, 0.48, material=m.dirt, curb=False, height=0.012)
    props.crop_field(m, 0.05, -0.45, 0.45, -0.1, base, rows=5, color_a="#d6bb45", color_b="#c9ab3a", seed=2)
    props.crop_field(m, 0.05, -0.02, 0.45, 0.2, base, rows=4, color_a="#5f8a2e", color_b="#4d7526", seed=3)
    x0, y0, x1, y1 = -0.44, -0.14, 0.02, 0.44
    block(x0 - 0.02, y0 - 0.14, base, x1 + 0.02, y1, base + 0.03, m.paving, name="villa_floor")
    arch.walls(m, x0, y0, base + 0.03, x1, y1, 0.26)
    arch.gable_roof(m, x0, y0 - 0.1, x1, y1, base + 0.29, 0.17, "Y", overhang=0.03)
    arch.colonnade(m, "SW", y0, x0 + 0.03, x1 - 0.03, base + 0.03, 0.26, 4, radius=0.015, outset=0.1)
    arch.arch_opening(m, "SW", y0, -0.21, base + 0.03, 0.08, 0.17, fill=m.wood_dark)
    arch.window(m, "SE", x1, 0.1, base + 0.18, 0.05, 0.11)
    arch.window(m, "SE", x1, 0.3, base + 0.18, 0.05, 0.11)
    props.cypress(m, 0.28, 0.36, base, 0.5, seed=2)
    props.cypress(m, 0.4, 0.36, base, 0.42, seed=3)
    props.urn_with_flowers(m, -0.2, -0.36, base, 0.65, seed=6)
    props.fence(m, 0.02, -0.47, 0.46, -0.47, 0.0, 0.06, 0.11)

def sawmill_dark(ctx):
    """Saw pit under a thatched lean-to, logs stacked where they fell."""
    m = ctx.mats
    base = pad(ctx, 0.48, material=m.dirt, curb=False, height=0.012)
    sx0, sy0, sx1, sy1 = -0.42, 0.02, 0.2, 0.44
    for x in (sx0 + 0.03, sx1 - 0.03):
        for y in (sy0 + 0.03, sy1 - 0.03):
            cylinder((x, y, base), 0.016, 0.2, m.bark, segments=7, name="shed_post")
    arch.gable_roof(m, sx0, sy0, sx1, sy1, base + 0.2, 0.2, "X", overhang=0.05, gable_mat=m.planks)
    block(-0.28, 0.14, base, 0.06, 0.3, base + 0.07, m.planks, name="saw_bench")
    cylinder((-0.3, 0.22, base + 0.098), 0.028, 0.38, m.bark, axis="X", segments=10, name="bench_log")
    props.log_pile(m, -0.38, -0.4, base, length=0.3, radius=0.033, rows=3, axis="Y")
    props.log_pile(m, 0.05, -0.38, base, length=0.3, radius=0.033, rows=2, axis="X")
    props.plank_stack(m, 0.08, -0.12, base, 0.28, 0.12, layers=3)

def sawmill_feudal(ctx):
    """Timber mill with a water wheel, the era's big leap in sawing."""
    m = ctx.mats
    base = pad(ctx, 0.48, material=m.dirt, curb=False, height=0.012)
    x0, y0, x1, y1 = -0.44, 0.0, 0.14, 0.44
    arch.walls(m, x0, y0, base, x1, y1, 0.3)
    arch.gable_roof(m, x0, y0, x1, y1, base + 0.3, 0.24, "X", overhang=0.05)
    arch.arch_opening(m, "SE", x1, 0.22, base, 0.16, 0.2, fill=m.wood_dark)
    props.spoked_wheel(m, -0.15, y0 - 0.02, base + 0.17, 0.15, axis="Y", width=0.03)
    block(-0.34, y0 - 0.12, base, 0.05, y0 - 0.05, base + 0.03, m.water, name="mill_race")
    props.log_pile(m, -0.38, -0.42, base, length=0.28, radius=0.033, rows=3, axis="Y")
    props.log_pile(m, 0.05, -0.4, base, length=0.3, radius=0.033, rows=3, axis="X")
    props.plank_stack(m, 0.2, 0.02, base, 0.24, 0.14, layers=5)
    props.crate(m, 0.38, 0.32, base, 0.07)

def sawmill_empire(ctx):
    """State timber works: arcaded stone mill and sorted seasoned stock."""
    m = ctx.mats
    base = pad(ctx, 0.48, material=m.paving, curb=False, height=0.012)
    x0, y0, x1, y1 = -0.44, 0.0, 0.2, 0.44
    arch.walls(m, x0, y0, base, x1, y1, 0.32)
    arch.gable_roof(m, x0, y0, x1, y1, base + 0.32, 0.18, "X", overhang=0.04)
    arch.pediment(m, "SE", x1, y0, y1, base + 0.32, 0.18, depth=0.02, accent=m.gold)
    arch.arch_opening(m, "SE", x1, 0.22, base, 0.18, 0.24, fill=m.wood_dark)
    for x in (-0.3, -0.1, 0.1):
        arch.arch_opening(m, "SW", y0, x, base, 0.11, 0.2, fill=m.wood_dark)
    chimney(ctx, -0.33, 0.33, base + 0.38, 0.2, 0.032)
    props.spoked_wheel(m, 0.34, 0.26, base + 0.14, 0.12, axis="X", width=0.03)
    props.log_pile(m, -0.38, -0.42, base, length=0.3, radius=0.035, rows=3, axis="Y")
    props.plank_stack(m, 0.0, -0.36, base, 0.34, 0.14, layers=7)
    props.plank_stack(m, 0.02, -0.14, base, 0.3, 0.12, layers=5)
    props.banner(m, 0.42, -0.1, base, height=0.42, width=0.06, face="SE")

def quarry_dark(ctx):
    """Surface diggings: a bank of raw rock, a tripod and rough-broken blocks."""
    m = ctx.mats
    base = pad(ctx, 0.48, material=m.dirt, curb=False, height=0.012)
    for x, y, r, seed in ((-0.28, 0.26, 0.2, 31), (0.08, 0.32, 0.16, 32), (-0.34, -0.06, 0.13, 33)):
        rough_rock((x, y, base + r * 0.25), r, m.rock, squash=0.75, seed=seed, name="outcrop")
    px, py = 0.15, -0.14
    for angle in (0.5, 2.6, 4.7):
        dx, dy = math.cos(angle) * 0.12, math.sin(angle) * 0.12
        cylinder((px + dx, py + dy, base), 0.01, 0.34, m.bark, segments=6, name="tripod")
    cylinder((px, py, base + 0.08), 0.002, 0.24, m.wood_dark, segments=4, name="rope")
    block(px - 0.04, py - 0.035, base + 0.03, px + 0.04, py + 0.035, base + 0.09, m.rock, name="hung_stone")
    props.rock_cluster(m, -0.08, -0.36, base, 0.07, seed=4, count=4)
    props.crate(m, 0.36, -0.36, base, 0.07)

def quarry_feudal(ctx):
    """First cut benches with a timber shear-legs crane."""
    m = ctx.mats
    base = pad(ctx, 0.48, material=m.stone_dark, curb=False, height=0.012)
    for x0, y0, x1, y1, h in ((-0.47, 0.0, 0.47, 0.47, 0.14), (-0.47, 0.17, 0.2, 0.47, 0.28)):
        block(x0, y0, base, x1, y1, base + h, m.cut_rock, bevel=0.012, name="quarry_face")
        block(x0 + 0.015, y0 + 0.015, base + h, x1 - 0.015, y1 - 0.015, base + h + 0.004, m.rock, name="quarry_floor")
    props.rock_cluster(m, -0.3, 0.33, base + 0.28, 0.09, seed=11, count=3)
    px, py = 0.08, -0.24
    for dy in (-0.09, 0.09):
        cylinder((px, py + dy, base), 0.012, 0.52, m.wood, radius_top=0.009, segments=6, name="crane_leg")
    block(px - 0.014, py - 0.1, base + 0.49, px + 0.014, py + 0.1, base + 0.515, m.wood_dark, name="crane_head")
    cylinder((px - 0.03, py, base + 0.5), 0.01, 0.3, m.wood, axis="X", segments=6, name="crane_boom")
    cylinder((px + 0.25, py, base + 0.2), 0.002, 0.3, m.wood_dark, segments=4, name="crane_rope")
    block(px + 0.2, py - 0.045, base + 0.13, px + 0.3, py + 0.045, base + 0.2, m.rock, name="lifted_block")
    props.stone_blocks(m, -0.3, -0.42, base, count=3, seed=9, size=0.08)

def quarry_empire(ctx):
    """Marble works: deep terraces, a treadwheel crane and drums for imperial columns."""
    m = ctx.mats
    quarry_stone(ctx)
    base = 0.012
    # Finished column drums waiting to be shipped.
    material = m.marble_trim
    for x, y in ((-0.38, -0.42), (-0.26, -0.42), (-0.14, -0.42)):
        cylinder((x, y, base), 0.05, 0.075, material, segments=16, name="column_drum")
    cylinder((-0.26, -0.3, base), 0.05, 0.075, material, segments=16, name="column_drum")
    lathe((0.38, -0.38, base), [(0.04, 0), (0.04, 0.02), (0.03, 0.03), (0.026, 0.2), (0.038, 0.225), (0.038, 0.24)], material, segments=14, name="finished_column")
    props.banner(m, 0.44, -0.12, base, height=0.42, width=0.06, face="SE")

def gold_mine_dark(ctx):
    """A timbered hole in a rock face, with ore hauled out by bucket."""
    m = ctx.mats
    base = pad(ctx, 0.48, material=m.dirt, curb=False, height=0.012)
    hill = []
    rng = random.Random(21)
    for i in range(14):
        hill.append(rough_rock((rng.uniform(-0.42, -0.08), rng.uniform(0.0, 0.44), base + rng.uniform(0.02, 0.2)), rng.uniform(0.13, 0.22), m.rock, squash=0.9, seed=30 + i, name="hill"))
    join_all(hill, "hill")
    px, py = -0.02, 0.22
    block(px - 0.18, py - 0.17, base, px, py + 0.17, base + 0.28, m.cut_rock, bevel=0.012, name="portal_face")
    block(px - 0.004, py - 0.09, base, px + 0.004, py + 0.09, base + 0.17, m.dark, name="adit")
    for dy in (-0.1, 0.1):
        cylinder((px + 0.03, py + dy, base), 0.018, 0.2, m.bark, segments=7, name="portal_post")
    cylinder((px + 0.03, py - 0.14, base + 0.205), 0.018, 0.28, m.bark, axis="Y", segments=7, name="portal_lintel")
    props.barrel(m, 0.2, 0.2, base, 0.04)
    nuggets = random.Random(44)
    for _ in range(36):
        angle, reach = nuggets.uniform(0, 6.28), nuggets.uniform(0, 1) ** 0.6
        icosphere((0.18 + math.cos(angle) * reach * 0.06, -0.2 + math.sin(angle) * reach * 0.06, base + (1 - reach) * 0.04 + 0.004),
                  nuggets.uniform(0.007, 0.012), m.gold, subdivisions=1, jitter=0.25, seed=nuggets.randint(0, 999), name="nugget", smooth=False)
    props.sack(m, 0.36, -0.1, base, 0.03)
    cylinder((-0.2, -0.3, base), 0.06, 0.015, m.rubble, segments=12, name="fire_ring")
    ctx.add_smoke(-0.2, -0.3, base + 0.03)

def gold_mine_empire(ctx):
    """Imperial mint: the mine entrance framed in marble, with a colonnaded treasury."""
    m = ctx.mats
    gold_mine_stone(ctx)
    base = 0.012
    arch.colonnade(m, "SW", -0.42, -0.4, -0.12, base, 0.2, 3, radius=0.012, outset=0.03)
    props.banner(m, 0.44, -0.44, base, height=0.42, width=0.06, face="SE")
    props.statue(m, 0.38, 0.0, base, 0.65)

def warehouse_dark(ctx):
    """Raised thatched grain store on stilts, keeping stock from damp and rats."""
    m = ctx.mats
    base = pad(ctx, 0.48, material=m.dirt, curb=False, height=0.012)
    x0, y0, x1, y1 = -0.4, -0.05, 0.14, 0.42
    for x in (x0 + 0.03, x1 - 0.03):
        for y in (y0 + 0.03, y1 - 0.03):
            cylinder((x, y, base), 0.018, 0.1, m.bark, segments=7, name="stilt")
    block(x0, y0, base + 0.1, x1, y1, base + 0.12, m.planks, name="store_floor")
    arch.walls(m, x0 + 0.01, y0 + 0.01, base + 0.12, x1 - 0.01, y1 - 0.01, 0.17, plinth=0)
    arch.gable_roof(m, x0, y0, x1, y1, base + 0.29, 0.22, "X", overhang=0.06)
    arch.arch_opening(m, "SE", x1 - 0.01, 0.18, base + 0.12, 0.1, 0.15, fill=m.wood_dark)
    props.barrels(m, 0.3, 0.18, base, 3, seed=7, radius=0.034)
    for x, y in ((-0.2, -0.28), (-0.1, -0.3), (-0.15, -0.22), (0.02, -0.3)):
        props.sack(m, x, y, base, 0.033)
    props.fence(m, -0.46, -0.46, 0.46, -0.46, 0.0, 0.07, 0.11)

def warehouse_feudal(ctx):
    """Market-town storehouse with a jettied upper floor and a stall."""
    m = ctx.mats
    base = pad(ctx, 0.48, material=m.dirt, curb=False, height=0.012)
    x0, y0, x1, y1 = -0.43, -0.08, 0.14, 0.43
    arch.walls(m, x0, y0, base, x1, y1, 0.34)
    arch.gable_roof(m, x0, y0, x1, y1, base + 0.34, 0.24, "X", overhang=0.05)
    arch.arch_opening(m, "SE", x1, 0.175, base, 0.18, 0.2, fill=m.wood_dark)
    arch.window(m, "SW", y0, -0.15, base + 0.24, 0.06, 0.1, arched=False)
    props.market_stall(m, -0.14, -0.31, base, 0.3, 0.14, seed=2)
    props.barrels(m, 0.3, 0.12, base, 3, seed=7, radius=0.036)
    props.crate_stack(m, 0.17, -0.38, base, 0.065)
    props.sack(m, 0.25, -0.08, base, 0.034)

def warehouse_empire(ctx):
    m = ctx.mats
    warehouse_stone(ctx)
    base = 0.014
    props.statue(m, 0.42, 0.42, base, 0.6)

def _deco_broadleaf(ctx):
    props.broadleaf_tree(ctx.mats, 0, 0, 0, height=0.8, seed=4)


def _deco_oak(ctx):
    props.broadleaf_tree(ctx.mats, 0, 0, 0, height=0.9, seed=9)


def _deco_cypress(ctx):
    props.cypress(ctx.mats, 0, 0, 0, height=0.95, seed=2)


def _deco_rock(ctx):
    props.rock_cluster(ctx.mats, 0, 0, 0, 0.13, seed=6, count=5)


def _deco_shrub(ctx):
    props.shrub(ctx.mats, 0, 0, 0, 0.11, seed=8)
    props.shrub(ctx.mats, 0.12, -0.08, 0, 0.07, seed=5)


DEFAULT_DECORATIONS = {
    "olive": _deco_broadleaf, "oak": _deco_oak, "cypress": _deco_cypress, "rock": _deco_rock, "shrub": _deco_shrub,
}


WALL_RADIUS = 7.8

GROUND_SIZE = 64.0  # ground plane edge in tiles

def road_mask(xs, ys):
    """Road, dirt and river masks evaluated in world space. Lives here rather than in
    the kit because the street plan and river course are specific to this city."""
    import numpy as np

    def strip(values, center, half_width):
        return np.clip(half_width - np.abs(values - center), 0.0, None)

    road = np.zeros_like(xs)
    ring = 5.28
    road = np.maximum(road, np.where(np.abs(ys) < ring + 0.2, strip(xs, ring, 0.17), 0))
    road = np.maximum(road, np.where(np.abs(ys) < ring + 0.2, strip(xs, -ring, 0.17), 0))
    road = np.maximum(road, np.where(np.abs(xs) < ring + 0.2, strip(ys, ring, 0.17), 0))
    road = np.maximum(road, np.where(np.abs(xs) < ring + 0.2, strip(ys, -ring, 0.17), 0))
    # Two streets crossing the city, plus the avenue out through the front gate.
    road = np.maximum(road, np.where(np.abs(ys) < ring, strip(xs, 0.5, 0.2), 0))
    road = np.maximum(road, np.where(np.abs(xs) < ring, strip(ys, 0.5, 0.2), 0))
    road = np.maximum(road, np.where(xs > 0, strip(ys, 0.5, 0.26), 0))

    river_center = 11.0 + 1.6 * np.sin(xs * 0.2 + 0.6) + 0.5 * np.sin(xs * 0.53)
    river = np.clip(1.15 - np.abs(ys - river_center), 0.0, None)
    return road, river

def scatter_grass(ctx, road_fn):
    """Grass tufts as real geometry, thinned out near roads and absent on the river."""
    import numpy as np

    m = ctx.mats
    rng = np.random.default_rng(5)
    count = ctx.style_of("GROUND_TUFTS", 170000)
    xs = rng.uniform(-30, 30, count)
    ys = rng.uniform(-30, 30, count)
    road, river = road_fn(xs, ys)
    keep = (road <= 0.0) & (river <= 0.0)
    # Only what the camera can see: a diamond around the origin in world space.
    keep &= (np.abs(xs + ys) < 29) & (np.abs(xs - ys) < 29)
    points = [(float(x), float(y), 0.0) for x, y in zip(xs[keep], ys[keep])]
    p = m.palette
    colors = [m.linear(c) for c in (p.grass, p.grass_dark, p.grass_light, p.grass, p.extras["straw"])]
    blade_field(points, m.cards, colors, height=ctx.style_of("TUFT_HEIGHT", 0.06), width=0.008, blades=3, seed=9)

def build_ground(ctx):
    """One terrain plane: painted grass, cobbled streets, sandy-banked river."""
    import bpy
    import numpy as np

    from art_kit.materials import srgb

    m = ctx.mats
    size = 1536
    half = GROUND_SIZE / 2
    axis = np.linspace(-half, half, size)
    xs, ys = np.meshgrid(axis, axis)
    road, river = road_mask(xs, ys)

    image = bpy.data.images.new("ground_mask", size, size, alpha=True, float_buffer=True)
    pixels = np.zeros((size, size, 4), dtype=np.float32)
    pixels[..., 0] = np.clip(road * 8.0, 0, 1)
    pixels[..., 1] = np.clip(river, 0, 1)
    pixels[..., 3] = 1.0
    image.colorspace_settings.name = "Non-Color"
    image.pixels.foreach_set(pixels.ravel())
    image.update()

    bpy.ops.mesh.primitive_plane_add(size=GROUND_SIZE, location=(0, 0, 0))
    plane = bpy.context.object
    plane.name = "ground"

    mat = bpy.data.materials.new("ground")
    mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    bsdf = nodes["Principled BSDF"]
    bsdf.inputs["Roughness"].default_value = 0.95

    coord = nodes.new("ShaderNodeTexCoord")
    tex = nodes.new("ShaderNodeTexImage")
    tex.image = image
    tex.interpolation = "Cubic"
    links.new(coord.outputs["UV"], tex.inputs["Vector"])
    channels = nodes.new("ShaderNodeSeparateColor")
    links.new(tex.outputs["Color"], channels.inputs["Color"])

    def noise(scale, detail=8.0):
        node = nodes.new("ShaderNodeTexNoise")
        node.inputs["Scale"].default_value = scale
        node.inputs["Detail"].default_value = detail
        node.inputs["Roughness"].default_value = 0.6
        links.new(coord.outputs["Object"], node.inputs["Vector"])
        return node

    def ramp(fac_output, low, high, color_low, color_high):
        node = nodes.new("ShaderNodeValToRGB")
        node.color_ramp.elements[0].position = low
        node.color_ramp.elements[0].color = color_low
        node.color_ramp.elements[1].position = high
        node.color_ramp.elements[1].color = color_high
        links.new(fac_output, node.inputs["Fac"])
        return node

    def mix(fac, a, b):
        node = nodes.new("ShaderNodeMixRGB")
        links.new(fac, node.inputs["Fac"])
        links.new(a, node.inputs[1])
        links.new(b, node.inputs[2])
        return node

    palette = m.palette
    # Layered grass: broad light/dark drifts, fine blade speckle, and worn patches.
    broad = ramp(noise(0.55).outputs["Fac"], 0.36, 0.64, srgb(palette.grass_dark), srgb(palette.grass))
    fine = ramp(noise(26.0, 10.0).outputs["Fac"], 0.3, 0.72, (0.62, 0.62, 0.62, 1), (1.18, 1.18, 1.18, 1))
    speck = ramp(noise(5.0, 6.0).outputs["Fac"], 0.5, 0.74, (0, 0, 0, 1), (1, 1, 1, 1))
    grass = mix(speck.outputs["Color"], broad.outputs["Color"], ramp(noise(9.0).outputs["Fac"], 0.3, 0.7, srgb(palette.grass), srgb(palette.grass_light)).outputs["Color"])
    wear = ramp(noise(1.1, 9.0).outputs["Fac"], 0.59, 0.67, (0, 0, 0, 1), (0.8, 0.8, 0.8, 1))
    grass = mix(wear.outputs["Color"], grass.outputs["Color"], ramp(noise(14.0).outputs["Fac"], 0.3, 0.7, srgb(palette.dirt), srgb(palette.grass)).outputs["Color"])
    shaded = nodes.new("ShaderNodeMixRGB")
    shaded.blend_type = "MULTIPLY"
    shaded.inputs["Fac"].default_value = 1.0
    links.new(grass.outputs["Color"], shaded.inputs[1])
    links.new(fine.outputs["Color"], shaded.inputs[2])

    # Cobbles, with a noisy edge so streets look laid into the turf.
    uv_brick = nodes.new("ShaderNodeTexBrick")
    uv_brick.offset = 0.5
    # Roads pave over with the era: trodden earth, gravel, cobbles, pale imperial flagstone.
    road_a, road_b, road_joint = {
        "dark": (palette.dirt, "#7f6843", "#79633f"),
        "feudal": (palette.dirt, palette.cobble_dark, "#6f5a3c"),
        "castle": (palette.cobble, palette.cobble_dark, "#2f2318"),
        "empire": (palette.stone, palette.stone_alt, palette.stone_mortar),
    }[ctx.era]
    # Water and bank tones come from the palette so the Nile and a jade river differ.
    uv_brick.inputs["Color1"].default_value = srgb(road_a)
    uv_brick.inputs["Color2"].default_value = srgb(road_b)
    uv_brick.inputs["Mortar"].default_value = srgb(road_joint)
    uv_brick.inputs["Scale"].default_value = 26.0
    uv_brick.inputs["Mortar Size"].default_value = 0.1
    uv_brick.inputs["Brick Width"].default_value = 1.5
    uv_brick.inputs["Row Height"].default_value = 1.0
    links.new(coord.outputs["Object"], uv_brick.inputs["Vector"])

    add = nodes.new("ShaderNodeMath")
    add.operation = "ADD"
    links.new(channels.outputs[0], add.inputs[0])
    offset = nodes.new("ShaderNodeMath")
    offset.operation = "MULTIPLY_ADD"
    links.new(noise(9.0, 6.0).outputs["Fac"], offset.inputs[0])
    offset.inputs[1].default_value = 0.8
    offset.inputs[2].default_value = -0.4
    links.new(offset.outputs[0], add.inputs[1])
    road_edge = ramp(add.outputs[0], 0.45, 0.55, (0, 0, 0, 1), (1, 1, 1, 1))
    ground = mix(road_edge.outputs["Color"], shaded.outputs["Color"], uv_brick.outputs["Color"])

    # River and banks.
    bank = ramp(channels.outputs[1], 0.0, 0.07, (0, 0, 0, 1), (1, 1, 1, 1))
    ground = mix(bank.outputs["Color"], ground.outputs["Color"], ramp(noise(16.0).outputs["Fac"], 0.3, 0.7, srgb(palette.dirt), srgb(palette.extras["straw"])).outputs["Color"])
    water_mask = ramp(channels.outputs[1], 0.14, 0.18, (0, 0, 0, 1), (1, 1, 1, 1))
    water_color = ramp(noise(2.2).outputs["Fac"], 0.35, 0.65, srgb(palette.water), srgb(palette.extras.get("water_light", "#6a9db0")))
    ground = mix(water_mask.outputs["Color"], ground.outputs["Color"], water_color.outputs["Color"])
    links.new(ground.outputs["Color"], bsdf.inputs["Base Color"])

    rough = nodes.new("ShaderNodeMapRange")
    rough.inputs["To Min"].default_value = 0.95
    rough.inputs["To Max"].default_value = 0.25
    links.new(water_mask.outputs["Color"], rough.inputs["Value"])
    links.new(rough.outputs["Result"], bsdf.inputs["Roughness"])

    # Blade and cobble relief.
    bump = nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.6
    bump.inputs["Distance"].default_value = 0.06
    links.new(mix(road_edge.outputs["Color"], noise(30.0).outputs["Fac"], uv_brick.outputs["Fac"]).outputs["Color"], bump.inputs["Height"])
    links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])

    plane.data.materials.append(mat)

def build_forest(ctx):
    """Scattered trees outside the walls, instanced so the big render stays fast."""
    import bpy

    m = ctx.mats
    # Each template is modelled far off-camera at (source_x, 100), then instanced.
    templates = []
    sources = {}
    species = ctx.style_of("FOREST") or (
        [lambda mm, x, seed=s: props.broadleaf_tree(mm, x, 100, 0, height=1.0 + seed * 0.12, seed=seed + 2) for s in range(5)]
        + [lambda mm, x: props.cypress(mm, x, 100, 0, height=1.1, seed=2)]
    )
    for index, plant in enumerate(species):
        before = set(bpy.data.objects)
        source_x = 100 + index * 3
        plant(m, source_x)
        template = join_all([o for o in bpy.data.objects if o not in before], f"tree_template_{index}")
        templates.append(template)
        sources[template.name] = source_x

    rng = random.Random(1337)
    placed = []
    attempts = 0
    target = int({"dark": 1100, "feudal": 900, "castle": 800, "empire": 520}[ctx.era] * ctx.style_of("FOREST_DENSITY", 1.0))
    while len(placed) < target and attempts < 16000:
        attempts += 1
        x = rng.uniform(-28, 28)
        y = rng.uniform(-28, 28)
        if max(abs(x), abs(y)) < WALL_RADIUS + 1.1:
            continue
        # Keep the gate avenue and the river clear.
        if x > 0 and abs(y - 0.5) < 1.0:
            continue
        river_center = 11.0 + 1.6 * math.sin(x * 0.2 + 0.6) + 0.5 * math.sin(x * 0.53)
        if abs(y - river_center) < 1.75:
            continue
        if any((x - px) ** 2 + (y - py) ** 2 < 0.5 for px, py in placed):
            continue
        # Clearings keep the outskirts from reading as a solid carpet of canopy.
        if math.sin(x * 0.55) * math.cos(y * 0.47) > 0.45:
            continue
        placed.append((x, y))

    for x, y in placed:
        template = rng.choice(templates)
        source_x = sources[template.name]
        copy = template.copy()
        bpy.context.scene.collection.objects.link(copy)
        scale = rng.uniform(0.8, 1.2)
        copy.scale = (scale, scale, scale)
        # Template meshes are authored at (source_x, 100); rotate around that point.
        copy.location = (x - source_x * scale, y - 100 * scale, 0)
    for template in templates:
        bpy.data.objects.remove(template)

    for i in range(26):
        x, y = rng.uniform(-14, 14), rng.uniform(-14, 14)
        if max(abs(x), abs(y)) < WALL_RADIUS + 0.9 or (x > 0 and abs(y - 0.5) < 1.0):
            continue
        river_center = 11.0 + 1.6 * math.sin(x * 0.2 + 0.6) + 0.5 * math.sin(x * 0.53)
        if abs(y - river_center) < 1.5:
            continue
        props.rock_cluster(m, x, y, 0, rng.uniform(0.15, 0.3), seed=i + 50, count=3)

def build_river_bridge(ctx):
    """Stone bridge carrying the back road over the river toward the city."""
    m = ctx.mats
    x = -3.5
    center = 11.0 + 1.6 * math.sin(x * 0.2 + 0.6) + 0.5 * math.sin(x * 0.53)
    block(x - 0.3, center - 1.4, 0.0, x + 0.3, center + 1.4, 0.16, m.wall, bevel=0.01, name="bridge")
    for side in (-1, 1):
        block(x + side * 0.3 - 0.03, center - 1.4, 0.16, x + side * 0.3 + 0.03, center + 1.4, 0.24, m.wall, bevel=0.006, name="bridge_rail")

def environment(ctx):
    build_ground(ctx)
    scatter_grass(ctx, road_mask)
    build_forest(ctx)
    build_river_bridge(ctx)


def production_center(ctx):
    """Workshop where crafts are worked out: a drafting bench and tool stores beside a hall."""
    m = ctx.mats
    base = pad(ctx, 0.48, material=m.paving if ctx.at_least("empire") else m.dirt, curb=False, height=0.012)
    h = {"dark": 0.2, "feudal": 0.3, "castle": 0.34, "empire": 0.38}[ctx.era]
    x0, y0, x1, y1 = -0.44, -0.06, 0.2, 0.44
    arch.walls(m, x0, y0, base, x1, y1, h)
    arch.gable_roof(m, x0, y0, x1, y1, base + h, 0.2, "X", overhang=0.05)
    arch.arch_opening(m, "SE", x1, 0.19, base, 0.16, min(h * 0.8, 0.24), fill=m.wood_dark)
    arch.window(m, "SW", y0, -0.26, base + h * 0.6, 0.06, 0.1)
    arch.window(m, "SW", y0, -0.04, base + h * 0.6, 0.06, 0.1)
    if ctx.at_least("castle"):
        chimney(ctx, -0.33, 0.33, base + h + 0.08, 0.16, 0.03)
    if ctx.at_least("empire"):
        arch.colonnade(m, "SW", y0, x0 + 0.04, x1 - 0.04, base, h, 4, radius=0.016, outset=0.07)
    # Open-air bench with plans, measuring rods and sample tools.
    block(-0.3, -0.36, base, 0.02, -0.2, base + 0.07, m.planks, name="bench")
    block(-0.26, -0.33, base + 0.07, -0.08, -0.23, base + 0.074, m.flat("plan_sheet", "#c9b98f", 0.9), name="plan_sheet")
    for x in (0.0, 0.02):
        cylinder((x, -0.28, base + 0.074), 0.006, 0.12, m.wood_dark, axis="Y", segments=6, name="scroll")
    props.crate_stack(m, 0.22, -0.4, base, 0.065)
    props.barrels(m, 0.34, -0.08, base, 2, seed=11, radius=0.032)
    props.plank_stack(m, -0.42, -0.42, base, 0.2, 0.09, layers=3)
    if ctx.at_least("feudal"):
        props.banner(m, 0.34, 0.3, base, height=0.42, width=0.06, face="SE")


def military_center(ctx):
    """Armoury and drill school: a long hall hung with shields, racks in the yard."""
    m = ctx.mats
    base = pad(ctx, 0.48, material=m.cobble if ctx.at_least("castle") else m.dirt, curb=False, height=0.012)
    h = {"dark": 0.22, "feudal": 0.32, "castle": 0.36, "empire": 0.4}[ctx.era]
    x0, y0, x1, y1 = -0.44, 0.02, 0.26, 0.44
    arch.walls(m, x0, y0, base, x1, y1, h)
    arch.gable_roof(m, x0, y0, x1, y1, base + h, 0.18, "X", overhang=0.05)
    arch.arch_opening(m, "SE", x1, 0.23, base, 0.15, min(h * 0.8, 0.24), fill=m.wood_dark)
    for x in (-0.28, -0.08, 0.12):
        shield(ctx, "SW", y0, x, base + h * 0.62, 0.042)
    tower(ctx, -0.34, -0.32, base, 0.11, {"dark": 0.5, "feudal": 0.52, "castle": 0.6, "empire": 0.68}[ctx.era])
    weapon_rack(ctx, 0.3, -0.2, base)
    training_dummy(ctx, 0.0, -0.22, base)
    props.barrels(m, 0.36, 0.1, base, 2, seed=14, radius=0.032)
    props.banner(m, 0.42, -0.42, base, height=0.5, width=0.07, face="SE")
    if ctx.at_least("empire"):
        props.statue(m, 0.12, -0.42, base, 0.6)


def tavern(ctx):
    """An inn where heroes wait for hire: two storeys, a hanging sign, barrels and a yard table."""
    m = ctx.mats
    base = pad(ctx, 0.46, material=m.cobble if ctx.at_least("castle") else m.dirt, curb=False, height=0.012)
    h = {"dark": 0.3, "feudal": 0.36, "castle": 0.4, "empire": 0.44}[ctx.era]
    x0, y0, x1, y1 = -0.4, -0.08, 0.22, 0.42
    arch.walls(m, x0, y0, base, x1, y1, h)
    arch.gable_roof(m, x0, y0, x1, y1, base + h, 0.2, "X", overhang=0.05)
    arch.arch_opening(m, "SE", x1, 0.17, base, 0.13, min(h * 0.62, 0.2), fill=m.wood_dark)
    # The sign, hung from a beam by the door: a tankard's worth of invitation.
    from art_kit.figures import limb
    limb((x1 + 0.1, 0.0, base), (x1 + 0.1, 0.0, base + h * 0.95), 0.012, 0.012, m.wood_dark, segments=6, name="sign_post")
    limb((x1 + 0.1, 0.0, base + h * 0.95), (x1 + 0.1, -0.13, base + h * 0.95), 0.008, 0.008, m.wood_dark, segments=5, name="sign_arm")
    shield(ctx, "SE", x1 + 0.1, -0.09, base + h * 0.72, 0.05)
    props.barrels(m, -0.26, -0.22, base, 3, seed=9, radius=0.036)
    props.crate(m, -0.08, -0.26, base, 0.07)
    # A table in the yard with stools.
    props.barrel(m, 0.2, -0.26, base, radius=0.042, height=0.09)
    props.crate(m, 0.09, -0.26, base, 0.04)
    props.crate(m, 0.31, -0.26, base, 0.04)
    props.lantern(m, 0.36, 0.1, base, 0.8)
    props.banner(m, -0.38, -0.4, base, height=0.42, width=0.07, face="SE")


def arsenal(ctx):
    """Where siege engines are built, as on the wiki: a timber workshop, a trebuchet in the yard
    and a giant crossbow by the door, with logs and stone shot waiting."""
    from art_kit.siege import giant_crossbow, trebuchet
    m = ctx.mats
    base = pad(ctx, 0.92, material=m.cobble if ctx.at_least("castle") else m.dirt, curb=False, height=0.014)
    h = {"dark": 0.3, "feudal": 0.36, "castle": 0.42, "empire": 0.46}[ctx.era]
    x0, y0, x1, y1 = -0.85, 0.15, 0.1, 0.85
    arch.walls(m, x0, y0, base, x1, y1, h)
    arch.gable_roof(m, x0, y0, x1, y1, base + h, 0.24, "X", overhang=0.06)
    arch.arch_opening(m, "SE", x1, 0.5, base, 0.26, min(h * 0.82, 0.32), fill=m.wood_dark)
    trebuchet(m, 0.45, 0.35, base, 0.085, flag=m.cloth_primary)
    giant_crossbow(m, -0.35, -0.5, base, 0.12, flag=m.cloth_primary)
    props.log_pile(m, 0.55, -0.55, base, length=0.34, radius=0.03, rows=3, axis="Y")
    props.stone_ball_pile(m, 0.2, -0.75, base, 0.035)
    props.stone_ball_pile(m, 0.32, -0.8, base, 0.03)
    props.banner(m, 0.85, -0.85, base, height=0.62, width=0.1, face="SE")


def civilian_house(ctx):
    """Homes for the people who work the city: a tall house with a yard, washing and a well."""
    m = ctx.mats
    base = pad(ctx, 0.46, material=m.cobble if ctx.at_least("castle") else m.dirt, curb=False, height=0.012)
    h = {"dark": 0.26, "feudal": 0.32, "castle": 0.38, "empire": 0.42}[ctx.era]
    x0, y0, x1, y1 = -0.36, -0.02, 0.2, 0.4
    arch.walls(m, x0, y0, base, x1, y1, h, material=m.plaster if ctx.at_least("feudal") else None)
    arch.gable_roof(m, x0, y0, x1, y1, base + h, 0.18, "Y", overhang=0.05)
    arch.arch_opening(m, "SE", x1, 0.2, base, 0.11, min(h * 0.6, 0.18), fill=m.wood_dark)
    arch.window(m, "SW", y0, -0.2, base + h * 0.62, 0.05, 0.08)
    arch.window(m, "SW", y0, 0.02, base + h * 0.62, 0.05, 0.08)
    if ctx.at_least("castle"):
        chimney(ctx, -0.26, 0.3, base + h + 0.06, 0.13, 0.025)
    # A well and a line of washing in the yard.
    cylinder((0.24, -0.22, base), 0.07, 0.07, m.rubble if hasattr(m, "rubble") else m.wall, segments=14)
    props.barrel(m, -0.3, -0.28, base, radius=0.035, height=0.08)
    props.sack(m, -0.2, -0.32, base, 0.035)
    props.fence(m, -0.42, -0.42, 0.1, -0.42, base, height=0.07)
    props.urn_with_flowers(m, 0.33, 0.1, base, 0.8, seed=4)


def trade_post(ctx):
    """A warehouse and yard where merchants load up: stalls, crates, a cart's worth of sacks."""
    m = ctx.mats
    base = pad(ctx, 0.46, material=m.cobble if ctx.at_least("castle") else m.dirt, curb=False, height=0.012)
    h = {"dark": 0.24, "feudal": 0.28, "castle": 0.32, "empire": 0.36}[ctx.era]
    x0, y0, x1, y1 = -0.42, 0.06, 0.2, 0.42
    arch.walls(m, x0, y0, base, x1, y1, h)
    arch.gable_roof(m, x0, y0, x1, y1, base + h, 0.16, "X", overhang=0.05)
    arch.arch_opening(m, "SE", x1, 0.24, base, 0.13, min(h * 0.72, 0.2), fill=m.wood_dark)
    props.market_stall(m, -0.24, -0.2, base, seed=3)
    props.market_stall(m, 0.12, -0.26, base, seed=8)
    props.crate_stack(m, 0.34, 0.08, base, 0.07)
    props.sack(m, 0.3, -0.06, base, 0.04)
    props.sack(m, 0.37, -0.1, base, 0.035)
    props.barrels(m, -0.4, -0.02, base, 2, seed=5, radius=0.03)
    props.banner(m, 0.4, -0.38, base, height=0.42, width=0.07, face="SE")


def holy_place(ctx):
    """A small sanctuary in town: a tall shrine behind a courtyard with a sacred fire and urns."""
    m = ctx.mats
    base = pad(ctx, 0.46, material=m.cobble if ctx.at_least("feudal") else m.dirt, curb=False, height=0.014)
    h = {"dark": 0.34, "feudal": 0.4, "castle": 0.46, "empire": 0.52}[ctx.era]
    x0, y0, x1, y1 = -0.26, 0.04, 0.2, 0.4
    arch.walls(m, x0, y0, base, x1, y1, h)
    arch.gable_roof(m, x0, y0, x1, y1, base + h, 0.2, "Y", overhang=0.05)
    arch.arch_opening(m, "SE", x1, 0.22, base, 0.14, min(h * 0.7, 0.24), fill=m.wood_dark)
    tower(ctx, -0.36, -0.2, base, 0.08, {"dark": 0.46, "feudal": 0.54, "castle": 0.62, "empire": 0.7}[ctx.era])
    props.urn_with_flowers(m, 0.28, 0.02, base, 1.0, seed=2)
    props.urn_with_flowers(m, 0.28, 0.36, base, 1.0, seed=5)
    props.lantern(m, 0.08, -0.14, base, 0.9)
    props.statue(m, 0.2, -0.3, base, 0.5)
    props.banner(m, 0.4, -0.04, base, height=0.4, width=0.06, face="SE")


# Defences are built tile by tile, so a wall is a post plus an arm toward each neighbour. The game
# stacks the sprites that a tile's neighbours call for, at one shared anchor.
WALL_HALF = 0.15
WALL_SPEC = {
    "dark": {"h": 0.34, "tower": 0.72, "half": 0.2},
    "feudal": {"h": 0.42, "tower": 0.82, "half": 0.24},
    "castle": {"h": 0.5, "tower": 0.94, "half": 0.27},
    "empire": {"h": 0.56, "tower": 1.04, "half": 0.3},
}


def wall_segment(ctx, x0, y0, x1, y1):
    m = ctx.mats
    h = WALL_SPEC[ctx.era]["h"]
    if ctx.era == "dark":
        # Logs along the middle of the run, whichever way it goes.
        cx0, cy0, cx1, cy1 = (x0, (y0 + y1) / 2, x1, (y0 + y1) / 2) if abs(x1 - x0) > abs(y1 - y0) else ((x0 + x1) / 2, y0, (x0 + x1) / 2, y1)
        stockade(ctx, cx0, cy0, cx1, cy1, 0, h, 0.04)
        return
    block(x0, y0, 0, x1, y1, h, m.wall, bevel=0.008, name="city_wall")
    block(x0 - 0.02, y0 - 0.02, h - 0.03, x1 + 0.02, y1 + 0.02, h + 0.02, m.wall, bevel=0.006, name="city_wall_top")
    block(x0, y0, h + 0.015, x1, y1, h + 0.025, m.stone_dark, name="wall_walk")
    arch.crenellations(m, x0 - 0.01, y0 - 0.01, x1 + 0.01, y1 + 0.01, h + 0.02, height=0.07, merlon=0.09, thickness=0.05)


def wall_post(ctx):
    wall_segment(ctx, -WALL_HALF, -WALL_HALF, WALL_HALF, WALL_HALF)


def wall_arm_x_plus(ctx):
    wall_segment(ctx, WALL_HALF, -WALL_HALF, 0.5, WALL_HALF)


def wall_arm_x_minus(ctx):
    wall_segment(ctx, -0.5, -WALL_HALF, -WALL_HALF, WALL_HALF)


# Grid y runs along world -Y, so a neighbour at grid y + 1 is toward -Y.
def wall_arm_y_plus(ctx):
    wall_segment(ctx, -WALL_HALF, -0.5, WALL_HALF, -WALL_HALF)


def wall_arm_y_minus(ctx):
    wall_segment(ctx, -WALL_HALF, WALL_HALF, WALL_HALF, 0.5)


def watch_tower(ctx):
    spec = WALL_SPEC[ctx.era]
    if ctx.era == "dark":
        arch.watch_tower(ctx.mats, 0, 0, 0, spec["half"], spec["tower"])
    else:
        tower(ctx, 0, 0, 0, spec["half"], spec["tower"])


def _gate(ctx, along_x):
    """A gatehouse the wall runs through: two small towers, a span over the road and dark doors."""
    m = ctx.mats
    spec = WALL_SPEC[ctx.era]
    h = spec["h"]
    pier_height = spec["tower"] * 0.8
    for sign in (-1, 1):
        x, y = (sign * 0.34, 0) if along_x else (0, sign * 0.34)
        if ctx.era == "dark":
            arch.watch_tower(m, x, y, 0, 0.12, pier_height)
        else:
            tower(ctx, x, y, 0, 0.16, pier_height)
    a0, a1 = -0.2, 0.2
    c0, c1 = -WALL_HALF, WALL_HALF
    # What the camera sees of the doors is the face toward it: -Y when the wall runs along X, +X otherwise.
    if along_x:
        block(a0, c0, h * 0.72, a1, c1, h + 0.08, m.wood_dark if ctx.era == "dark" else m.wall, bevel=0.006, name="gate_span")
        block(a0, c0, 0, a1, c0 + 0.03, h * 0.72, m.wood_dark, name="gate_doors")
        block(-0.006, c0 - 0.004, 0, 0.006, c0 + 0.03, h * 0.72, m.stone_dark, name="gate_seam")
    else:
        block(c0, a0, h * 0.72, c1, a1, h + 0.08, m.wood_dark if ctx.era == "dark" else m.wall, bevel=0.006, name="gate_span")
        block(c1 - 0.03, a0, 0, c1, a1, h * 0.72, m.wood_dark, name="gate_doors")
        block(c1 - 0.03, -0.006, 0, c1 + 0.004, 0.006, h * 0.72, m.stone_dark, name="gate_seam")
    if ctx.at_least("feudal"):
        if along_x:
            arch.crenellations(m, a0, c0, a1, c1, h + 0.08, height=0.07, merlon=0.09, thickness=0.05)
        else:
            arch.crenellations(m, c0, a0, c1, a1, h + 0.08, height=0.07, merlon=0.09, thickness=0.05)


def gate_x(ctx):
    _gate(ctx, True)


def gate_y(ctx):
    _gate(ctx, False)


CASTLE_KEEP = (-0.14, 0.14, 0.34, 0.86)  # x, y, half width, height; civ dressing caps it


def castle(ctx):
    """Fortress where tier 5 units are raised: curtain wall, gatehouse and a tall keep."""
    m = ctx.mats
    base = pad(ctx, 0.97, material=m.paving, curb=False)
    ring, thick, height = 0.76, 0.05, 0.34

    # Curtain wall. Runs end inside the towers, so no two end faces meet.
    runs = (
        (-ring, ring - thick, ring, ring + thick),
        (-ring - thick, -ring, -ring + thick, ring),
        (-ring, -ring - thick, ring, -ring + thick),
        (ring - thick, -ring, ring + thick, -0.26),
        (ring - thick, 0.26, ring + thick, ring),
    )
    for x0, y0, x1, y1 in runs:
        block(x0, y0, base, x1, y1, base + height, m.wall, bevel=0.005, name="curtain")
        along_x = x1 - x0 > y1 - y0
        start, end = (x0, x1) if along_x else (y0, y1)
        count = int((end - start) / 0.13)
        for i in range(1, count):
            u = start + (end - start) * i / count
            if along_x:
                block(u - 0.03, y0 + 0.008, base + height, u + 0.03, y1 - 0.008, base + height + 0.06, m.wall, bevel=0.004, name="merlon")
            else:
                block(x0 + 0.008, u - 0.03, base + height, x1 - 0.008, u + 0.03, base + height + 0.06, m.wall, bevel=0.004, name="merlon")
    for sx in (-1, 1):
        for sy in (-1, 1):
            arch.square_tower(m, sx * ring, sy * ring, base, 0.14, 0.66)

    # Gatehouse on the camera-facing side.
    for y in (-0.22, 0.22):
        arch.square_tower(m, ring, y, base, 0.09, 0.5, windows=False)
    block(ring - 0.07, -0.13, base + 0.27, ring + 0.07, 0.13, base + 0.42, m.wall, bevel=0.005, name="gate_lintel")
    arch.arch_opening(m, "SE", ring + 0.07, 0.0, base, 0.2, 0.27, fill=m.wood_dark)
    block(0.2, -0.1, base, ring - 0.08, 0.1, base + 0.006, m.cobble, name="gate_road")

    # Keep, with a stair to its raised door and a smaller turret on top.
    kx, ky, half, tall = CASTLE_KEEP
    roman_tiled_keep = getattr(ctx.civ, "__name__", "").endswith(".rome") and ctx.at_least("castle")
    arch.square_tower(m, kx, ky, base, half, tall, crenellated=not roman_tiled_keep)
    arch.stairs(m, "SE", kx + half, ky - 0.12, ky + 0.12, base, base + 0.14, 5)
    arch.arch_opening(m, "SE", kx + half, ky, base + 0.14, 0.13, 0.2, fill=m.wood_dark)
    arch.window(m, "SW", ky - half, kx - 0.14, base + tall * 0.42, 0.07, 0.15)
    arch.window(m, "SW", ky - half, kx + 0.14, base + tall * 0.42, 0.07, 0.15)
    props.banner(m, kx + half + 0.05, ky - half - 0.05, base, height=0.72, width=0.08, face="SE")

    # Muster yard, where the elite troops drill in front of the keep.
    weapon_rack(ctx, 0.44, -0.46, base)
    training_dummy(ctx, 0.14, -0.5, base)
    props.crate_stack(m, -0.5, -0.52, base, 0.06)
    props.barrels(m, -0.26, -0.56, base, 2, seed=21, radius=0.03)
    props.statue(m, 0.56, 0.5, base, 0.7)


def construction_site(ctx, half):
    """Worked ground under a rising building: trodden earth, stone, timber and a crane."""
    m = ctx.mats
    base = 0.012
    block(-half, -half, 0, half, half, base, m.dirt, name="site_ground")
    props.stone_blocks(m, half * 0.45, -half * 0.92, base, count=4, seed=31, size=0.07)
    props.log_pile(m, -half * 0.9, -half * 0.86, base, length=half * 0.6, radius=0.024, rows=3, axis="X")
    props.plank_stack(m, half * 0.3, half * 0.6, base, half * 0.5, 0.1, layers=3)
    for side, y in ((-1, half * 0.9), (1, half * 0.9)):
        cylinder((side * half * 0.92, y, base), 0.016, 0.34 * half + 0.3, m.bark, segments=6, name="stake")
    cylinder((-half * 0.92, half * 0.9, base + 0.3), 0.009, half * 1.84, m.wood, axis="X", segments=6, name="rail")
    # Timber crane at the back corner, boom over the works.
    px, py = -half * 0.8, half * 0.8
    height = 0.7 + half * 0.5
    for dx, dy in ((-0.05, 0.05), (0.05, -0.05)):
        cylinder((px + dx, py + dy, base), 0.012, height, m.wood, radius_top=0.008, segments=6, name="crane_leg")
    limb_end = (px + half * 0.9, py - half * 0.9, base + height * 0.92)
    from art_kit.figures import limb
    limb((px, py, base + height * 0.9), limb_end, 0.011, 0.008, m.wood, segments=6, name="crane_boom")
    limb(limb_end, (limb_end[0], limb_end[1], base + height * 0.3), 0.003, 0.003, m.wood_dark, segments=4, name="crane_rope")
    block(limb_end[0] - 0.05, limb_end[1] - 0.04, base + height * 0.22, limb_end[0] + 0.05, limb_end[1] + 0.04, base + height * 0.3, m.trim, bevel=0.004, name="crane_load")


def construction_scaffold(ctx, half):
    """Poles, ledgers and ladders along the two camera-facing sides, drawn over a building."""
    from art_kit.figures import limb

    m = ctx.mats
    height = 0.55 + half * 0.75
    lifts = (0.32, 0.62, 0.92)
    reach = half * 1.02
    posts = 4 if half < 0.7 else 6
    for i in range(posts + 1):
        t = -reach + 2 * reach * i / posts
        cylinder((reach, t, 0.0), 0.012, height, m.bark, segments=6, name="pole")
        cylinder((t, -reach, 0.0), 0.012, height, m.bark, segments=6, name="pole")
    for lift in lifts:
        z = height * lift
        limb((reach, -reach, z), (reach, reach, z), 0.008, 0.008, m.wood, segments=5, name="ledger")
        limb((-reach, -reach, z), (reach, -reach, z), 0.008, 0.008, m.wood, segments=5, name="ledger")
        block(reach + 0.012, -reach, z + 0.008, reach + 0.075, reach, z + 0.016, m.planks, name="boards")
        block(-reach, -reach - 0.075, z + 0.008, reach, -reach - 0.012, z + 0.016, m.planks, name="boards")
    # Diagonal bracing and a ladder: the shapes that say "scaffold" at a glance.
    limb((reach, -reach, 0.02), (reach, 0.0, height * 0.92), 0.006, 0.006, m.wood_dark, segments=5, name="brace")
    limb((0.0, -reach, 0.02), (reach, -reach, height * 0.62), 0.006, 0.006, m.wood_dark, segments=5, name="brace")
    lx, ly = reach + 0.05, reach * 0.5
    for dy in (-0.03, 0.03):
        limb((lx + 0.06, ly + dy, 0.0), (lx, ly + dy, height * 0.62), 0.006, 0.006, m.wood, segments=5, name="ladder_rail")
    for k in range(7):
        t = (k + 0.5) / 7
        z = height * 0.62 * t
        x = lx + 0.06 * (1 - t)
        limb((x, ly - 0.03, z), (x, ly + 0.03, z), 0.004, 0.004, m.wood, segments=4, name="ladder_rung")


LAYOUTS = {
    "barracks": ("BARRACKS", (2, 2), (barracks_dark, barracks_feudal, barracks_stone, barracks_empire)),
    "archery-range": ("ARCHERY_RANGE", (2, 2), (archery_range_dark, archery_range_feudal, archery_range_stone, archery_range_empire)),
    "stable": ("STABLE", (2, 2), (stable_dark, stable_feudal, stable_stone, stable_empire)),
    "farm": ("FARM", (1, 1), (farm_dark, farm_feudal, farm_stone, farm_empire)),
    "sawmill": ("SAWMILL", (1, 1), (sawmill_dark, sawmill_feudal, sawmill_stone, sawmill_empire)),
    "quarry": ("QUARRY", (1, 1), (quarry_dark, quarry_feudal, quarry_stone, quarry_empire)),
    "gold-mine": ("GOLD_MINE", (1, 1), (gold_mine_dark, gold_mine_stone, gold_mine_stone, gold_mine_empire)),
    "warehouse": ("WAREHOUSE", (1, 1), (warehouse_dark, warehouse_feudal, warehouse_stone, warehouse_empire)),
    "production-center": ("PRODUCTION_CENTER", (1, 1), (production_center,) * 4),
    "military-center": ("MILITARY_CENTER", (1, 1), (military_center,) * 4),
    "tavern": ("TAVERN", (1, 1), (tavern,) * 4),
    "wall-post": ("WALL_POST", (1, 1), (wall_post,) * 4),
    "wall-arm-x-plus": ("WALL_ARM_X_PLUS", (1, 1), (wall_arm_x_plus,) * 4),
    "wall-arm-x-minus": ("WALL_ARM_X_MINUS", (1, 1), (wall_arm_x_minus,) * 4),
    "wall-arm-y-plus": ("WALL_ARM_Y_PLUS", (1, 1), (wall_arm_y_plus,) * 4),
    "wall-arm-y-minus": ("WALL_ARM_Y_MINUS", (1, 1), (wall_arm_y_minus,) * 4),
    "watch-tower": ("WATCH_TOWER", (1, 1), (watch_tower,) * 4),
    "gate-x": ("GATE_X", (1, 1), (gate_x,) * 4),
    "gate-y": ("GATE_Y", (1, 1), (gate_y,) * 4),
    "trade-post": ("TRADE_POST", (1, 1), (trade_post,) * 4),
    "civilian-house": ("CIVILIAN_HOUSE", (1, 1), (civilian_house,) * 4),
    "arsenal": ("ARSENAL", (2, 2), (arsenal,) * 4),
    "holy-place": ("HOLY_PLACE", (1, 1), (holy_place,) * 4),
    # Unlocks in the Empire Age, so only that era is rendered: --only castle --eras empire.
    "castle": ("CASTLE", (2, 2), (castle,) * 4),
}


def build_registry(town_halls, dress=None):
    """Sprite table for a civ: its Town Hall landmarks plus shared layouts. `dress(ctx, name)`
    runs after each building to add the civ's signature details."""

    def finished(builder, name):
        def run(ctx):
            builder(ctx)
            if dress:
                dress(ctx, name)
        return run

    registry = {"town-hall": ("TOWN_HALL", (2, 2), {era: finished(town_halls[era], "town-hall") for era in ERA_ORDER})}
    for name, (code, footprint, builders) in LAYOUTS.items():
        registry[name] = (code, footprint, {era: finished(b, name) for era, b in zip(ERA_ORDER, builders)})
    return registry


def environment_spec(background):
    return {
        "builder": environment,
        "game_width": 3328,
        "game_height": 1664,
        "texture_width": 4096,
        "texture_height": 2048,
        # Which grid coordinate the image centre lines up with (centre of a 10x10 city).
        "grid_center": (4.5, 4.5),
        "background": background,
    }

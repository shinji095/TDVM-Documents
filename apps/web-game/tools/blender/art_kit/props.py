"""Reusable set dressing. The small props do most of the work of making a building
read as a lived-in place instead of a box: barrels, crates, stalls, urns, trees."""

import math
import random

from .geometry import palm_fronds, blade_field, block, box, cylinder, icosphere, lathe, leaf_cloud, polygon_prism, quad, rough_rock


def barrel(mats, x, y, z=0.0, radius=0.045, height=0.12):
    profile = [
        (radius * 0.82, 0), (radius * 0.95, height * 0.25), (radius, height * 0.5),
        (radius * 0.95, height * 0.75), (radius * 0.82, height),
    ]
    lathe((x, y, z), profile, mats.wood, segments=12, name="barrel")
    for t in (0.22, 0.78):
        cylinder((x, y, z + height * t), radius * 0.99, height * 0.05, mats.metal, segments=12, name="hoop")


def barrels(mats, x, y, z=0.0, count=3, seed=1, radius=0.045):
    rng = random.Random(seed)
    for i in range(count):
        angle = i * 2.4 + rng.uniform(0, 0.5)
        distance = radius * 1.5 * math.sqrt(i)
        barrel(mats, x + math.cos(angle) * distance, y + math.sin(angle) * distance, z, radius)


def crate(mats, x, y, z=0.0, size=0.08):
    block(x - size / 2, y - size / 2, z, x + size / 2, y + size / 2, z + size * 0.85, mats.planks, bevel=0.004, name="crate")
    block(x - size / 2 - 0.003, y - size / 2 - 0.003, z + size * 0.7, x + size / 2 + 0.003, y + size / 2 + 0.003, z + size * 0.8, mats.wood_dark, name="crate_band")


def crate_stack(mats, x, y, z=0.0, size=0.08):
    crate(mats, x, y, z, size)
    crate(mats, x + size * 1.08, y, z, size)
    crate(mats, x, y + size * 1.08, z, size)
    crate(mats, x + size * 0.05, y + size * 0.1, z + size * 0.85, size * 0.9)


def sack(mats, x, y, z=0.0, radius=0.04):
    icosphere((x, y, z + radius * 0.65), radius, mats.flat("sack", mats.palette.extras.get("sack", "#cbb48a"), 0.95), squash=0.8, jitter=0.1, seed=int(x * 97 + y * 41), name="sack")


def amphora(mats, x, y, z=0.0, scale=1.0):
    s = scale
    lathe((x, y, z), [
        (0.008 * s, 0), (0.022 * s, 0.018 * s), (0.04 * s, 0.06 * s), (0.044 * s, 0.09 * s),
        (0.035 * s, 0.125 * s), (0.014 * s, 0.15 * s), (0.013 * s, 0.17 * s), (0.02 * s, 0.178 * s),
    ], mats.flat("amphora", mats.palette.roof, 0.65), segments=12, name="amphora")


def log_pile(mats, x, y, z=0.0, length=0.32, radius=0.032, rows=3, axis="Y"):
    """Timber stack showing pale cut ends toward the camera."""
    end_material = mats.flat("cut_wood", mats.palette.extras.get("cut_wood", "#d3a868"), 0.8)
    for row in range(rows):
        for i in range(rows - row):
            offset = (i - (rows - row - 1) / 2) * radius * 2.05
            lift = z + radius + row * radius * 1.75
            if axis == "Y":
                base = (x + offset, y, lift)
                cylinder(base, radius, length, mats.bark, axis="Y", segments=10, name="log")
                cylinder((base[0], base[1] - 0.002, lift), radius * 0.86, 0.004, end_material, axis="Y", segments=10, name="log_end")
            else:
                base = (x, y + offset, lift)
                cylinder(base, radius, length, mats.bark, axis="X", segments=10, name="log")
                cylinder((base[0] + length - 0.002, base[1], lift), radius * 0.86, 0.004, end_material, axis="X", segments=10, name="log_end")


def plank_stack(mats, x, y, z=0.0, length=0.3, width=0.14, layers=5):
    light = mats.flat("cut_plank", mats.palette.extras.get("cut_wood", "#d3a868"), 0.8)
    for i in range(layers):
        zz = z + i * 0.018
        for j in range(3):
            yy = y + (j - 1) * width / 3
            block(x, yy - width / 7, zz, x + length, yy + width / 7, zz + 0.015, light if (i + j) % 2 else mats.wood, name="plank")


def stone_blocks(mats, x, y, z=0.0, count=4, seed=3, size=0.09):
    rng = random.Random(seed)
    for i in range(count):
        sx = size * rng.uniform(0.8, 1.3)
        sy = size * rng.uniform(0.7, 1.1)
        sz = size * rng.uniform(0.55, 0.85)
        px = x + (i % 2) * size * 1.3 + rng.uniform(-0.01, 0.01)
        py = y + (i // 2) * size * 1.2 + rng.uniform(-0.01, 0.01)
        block(px, py, z, px + sx, py + sy, z + sz, mats.trim, bevel=0.006, name="cut_block")


def stone_ball_pile(mats, x, y, z=0.0, radius=0.03):
    material = mats.flat("stone_ball", mats.palette.stone, 0.85)
    for row, count in enumerate((3, 2, 1)):
        for i in range(count):
            icosphere((x + (i - (count - 1) / 2) * radius * 2.05, y + row * radius * 0.55, z + radius + row * radius * 1.55),
                      radius, material, subdivisions=2, name="ball")


def urn_with_flowers(mats, x, y, z=0.0, scale=1.0, seed=0):
    """Tall stone planter with a colourful bouquet, as lining the reference church steps."""
    s = scale
    lathe((x, y, z), [
        (0.03 * s, 0), (0.03 * s, 0.015 * s), (0.015 * s, 0.03 * s), (0.016 * s, 0.09 * s),
        (0.045 * s, 0.135 * s), (0.05 * s, 0.17 * s), (0.04 * s, 0.17 * s),
    ], mats.trim, segments=12, name="urn")
    rng = random.Random(seed)
    _foliage(mats, [((x, y, z + 0.2 * s), 0.048 * s, 420)], seed + 1, 0.007 * s)
    colors = ("#e0473a", "#f1c23c", "#f4f0e4", "#d9743a")
    for i in range(26):
        angle = rng.uniform(0, 2 * math.pi)
        distance = rng.uniform(0.005, 0.05) * s
        material = mats.flat(f"flower{i % 4}", colors[i % 4], 0.8)
        icosphere((x + math.cos(angle) * distance, y + math.sin(angle) * distance, z + (0.2 + rng.uniform(0, 0.05)) * s),
                  0.0085 * s, material, subdivisions=1, name="flower")


def carpet(mats, x0, y0, z0, x1, y1, z1):
    """Red runner laid down a stair or across the ground."""
    material = mats.cloth_primary
    block(min(x0, x1), min(y0, y1), min(z0, z1), max(x0, x1), max(y0, y1), max(z0, z1), material, name="carpet")


def banner(mats, x, y, z, height=0.5, width=0.13, face="SE", finial_mat=None):
    """Tall pole with a hanging standard: the quickest civilization read in a screenshot."""
    cylinder((x, y, z), 0.011, height + 0.05, mats.metal, segments=8, name="pole")
    icosphere((x, y, z + height + 0.065), 0.02, finial_mat or mats.gold, subdivisions=2, name="finial")
    top = z + height
    drop = width * 2.0
    if face == "SE":
        a, b = (x + 0.016, y - width / 2, top), (x + 0.016, y + width / 2, top)
        c, d = (x + 0.016, y + width / 2, top - drop), (x + 0.016, y - width / 2, top - drop)
        tip = (x + 0.016, y, top - drop - width * 0.5)
    else:
        a, b = (x - width / 2, y - 0.016, top), (x + width / 2, y - 0.016, top)
        c, d = (x + width / 2, y - 0.016, top - drop), (x - width / 2, y - 0.016, top - drop)
        tip = (x, y - 0.016, top - drop - width * 0.5)
    polygon_prism([a, b, c, tip, d], (0, 0, 0), (0.002, -0.002, 0), mats.cloth_primary, name="banner")
    block(min(a[0], b[0]) - 0.006, min(a[1], b[1]) - 0.006, top - 0.012, max(a[0], b[0]) + 0.006, max(a[1], b[1]) + 0.006, top + 0.006, mats.gold, name="banner_bar")
    # A gold mark on the cloth stays legible even at game zoom.
    mid_z = top - drop * 0.55
    if face == "SE":
        cylinder((x + 0.0175, y, mid_z), width * 0.24, 0.002, mats.gold, axis="X", segments=14, name="banner_mark")
    else:
        cylinder((x, y - 0.0175, mid_z), width * 0.24, -0.002, mats.gold, axis="Y", segments=14, name="banner_mark")


def awning(mats, x0, y0, x1, y1, z_high, z_low, stripes_mat, posts=True):
    """Striped cloth stall roof sloping down toward -Y."""
    quad((x0, y0, z_low), (x1, y0, z_low), (x1, y1, z_high), (x0, y1, z_high), stripes_mat, 0.006, "awning")
    if posts:
        for x in (x0, x1):
            cylinder((x, y0, 0.0), 0.009, z_low, mats.wood, segments=6, name="post")
            cylinder((x, y1, 0.0), 0.009, z_high, mats.wood, segments=6, name="post")


def market_stall(mats, x, y, z=0.0, width=0.24, depth=0.13, stripes_mat=None, seed=0):
    stripes_mat = stripes_mat or mats.striped("awning_stripes", mats.palette.cloth_awning, "#e9e3cf", 14.0)
    awning(mats, x - width / 2, y - depth / 2, x + width / 2, y + depth / 2, z + 0.2, z + 0.14, stripes_mat)
    block(x - width / 2 + 0.01, y - depth / 2 + 0.01, z, x + width / 2 - 0.01, y + depth / 2 - 0.01, z + 0.06, mats.planks, name="counter")
    rng = random.Random(seed)
    colors = ("#6d9e3f", "#c8452c", "#e6a92e")
    for i in range(7):
        material = mats.flat(f"produce{i % 3}", colors[i % 3], 0.8)
        icosphere((x - width / 2 + 0.03 + i * (width - 0.06) / 6, y + rng.uniform(-0.03, 0.03), z + 0.067),
                  0.014, material, subdivisions=1, name="produce")


def rock_cluster(mats, x, y, z=0.0, radius=0.14, seed=1, count=4):
    rng = random.Random(seed)
    for i in range(count):
        angle = rng.uniform(0, 2 * math.pi)
        distance = radius * rng.uniform(0.3, 0.95) if i else 0
        size = radius * (rng.uniform(0.3, 0.65) if i else 0.8)
        rough_rock((x + math.cos(angle) * distance, y + math.sin(angle) * distance, z + size * 0.25),
                   size, mats.rock, squash=rng.uniform(0.6, 0.85), seed=seed + i, name="rock")


def _foliage(mats, clumps, seed, leaf_size, dark=None, mid=None, light=None):
    p = mats.palette
    return leaf_cloud(
        clumps, mats.cards,
        mats.linear(dark or p.leaf_dark), mats.linear(mid or p.leaf), mats.linear(light or p.extras.get("leaf_light", p.grass_light)),
        leaf_size, seed,
    )


def shrub(mats, x, y, z=0.0, radius=0.07, seed=1):
    rng = random.Random(seed)
    clumps = []
    for i in range(6):
        angle = i * 1.3 + rng.uniform(0, 1)
        r = radius * rng.uniform(0.45, 0.7)
        center = (x + math.cos(angle) * radius * 0.6, y + math.sin(angle) * radius * 0.6, z + r * 0.9)
        clumps.append((center, r, int(900 * r / 0.07) + 60))
        icosphere(center, r * 0.62, mats.flat("foliage_core", "#1c2d10", 0.95), subdivisions=2, name="shrub_core")
    return _foliage(mats, clumps, seed, radius * 0.11)


def broadleaf_tree(mats, x, y, z=0.0, height=0.55, seed=1):
    """Branching trunk under a canopy of individual leaf cards, with a dark core
    so gaps between clumps read as deep shadow instead of showing through."""
    rng = random.Random(seed)
    trunk_h = height * 0.5
    cylinder((x, y, z), height * 0.04, trunk_h, mats.bark, radius_top=height * 0.022, segments=10, name="trunk")
    crown = z + height * 0.66
    radius = height * 0.34
    clumps = []
    for i in range(30):
        theta = rng.uniform(0, 2 * math.pi)
        phi = math.acos(rng.uniform(-0.65, 1))
        distance = radius * rng.uniform(0.45, 1.0)
        center = (
            x + math.cos(theta) * math.sin(phi) * distance,
            y + math.sin(theta) * math.sin(phi) * distance,
            crown + math.cos(phi) * distance * 0.82,
        )
        r = radius * rng.uniform(0.26, 0.42)
        clumps.append((center, r, 300))
        icosphere(center, r * 0.6, mats.flat("foliage_core", "#1c2d10", 0.95), subdivisions=2, name="core")
        if i < 5:
            # A few visible limbs fork out of the trunk into the lower canopy.
            polygon_limb(mats, (x, y, z + trunk_h * 0.75), center, height * 0.016)
    return _foliage(mats, clumps, seed, height * 0.016)


def polygon_limb(mats, start, end, radius):
    """Tapered branch between two points, built as a thin four-sided prism."""
    sx, sy, sz = start
    ex, ey, ez = end
    return quad((sx - radius, sy, sz), (sx + radius, sy, sz), (ex + radius * 0.4, ey, ez), (ex - radius * 0.4, ey, ez), mats.bark, radius, "limb")


def cypress(mats, x, y, z=0.0, height=0.75, seed=1):
    """Slim Mediterranean spire; a strong vertical accent for Roman streets."""
    rng = random.Random(seed)
    cylinder((x, y, z), height * 0.022, height * 0.16, mats.bark, segments=7, name="trunk")
    profile = [(0.1, 0.05), (0.2, 0.085), (0.32, 0.098), (0.45, 0.09), (0.58, 0.075), (0.7, 0.055), (0.82, 0.036), (0.93, 0.016)]
    clumps = []
    for level, r in profile:
        center_z = z + height * level
        for _ in range(4):
            angle = rng.uniform(0, 6.28)
            size = height * r * 0.8
            center = (x + math.cos(angle) * size * 0.4, y + math.sin(angle) * size * 0.4, center_z)
            clumps.append((center, size, 340))
    lathe((x, y, z), [(0.0, height * 0.1), (height * 0.07, height * 0.2), (height * 0.07, height * 0.5), (height * 0.03, height * 0.82), (0.0, height * 0.94)],
          mats.flat("foliage_core", "#1c2d10", 0.95), segments=8, name="cypress_core")
    p = mats.palette
    return _foliage(mats, clumps, seed, height * 0.016, dark="#16301a", mid=p.extras.get("cypress", "#2c5a2c"), light="#4f7a3a")


def fence(mats, x0, y0, x1, y1, z=0.0, height=0.1, spacing=0.11):
    length = math.hypot(x1 - x0, y1 - y0)
    count = max(1, int(length / spacing))
    for i in range(count + 1):
        t = i / count
        cylinder((x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, z), 0.008, height, mats.wood_dark, segments=6, name="fence_post")
    for rail in (0.45, 0.85):
        if abs(y1 - y0) < 1e-6:
            cylinder((min(x0, x1), y0, z + height * rail), 0.005, abs(x1 - x0), mats.wood, axis="X", segments=5, name="fence_rail")
        else:
            cylinder((x0, min(y0, y1), z + height * rail), 0.005, abs(y1 - y0), mats.wood, axis="Y", segments=5, name="fence_rail")


def crop_field(mats, x0, y0, x1, y1, z=0.0, rows=6, color_a="#c9b13f", color_b="#84a43a", seed=1):
    """Ploughed furrows with individual stalks of grain."""
    block(x0, y0, z, x1, y1, z + 0.01, mats.dirt, name="field")
    rng = random.Random(seed)
    points = []
    for row in range(rows):
        y = y0 + (row + 0.5) * (y1 - y0) / rows
        for _ in range(int((x1 - x0) * 420)):
            points.append((rng.uniform(x0, x1), y + rng.gauss(0, (y1 - y0) / rows * 0.2), z + 0.01))
    colors = [mats.linear(color_a), mats.linear(color_b)]
    blade_field(points, mats.cards, colors, height=0.075, width=0.0055, blades=2, seed=seed)


def archery_target(mats, x, y, z=0.0, radius=0.08, face="SE"):
    straw = mats.flat("straw", mats.palette.extras.get("straw", "#d8bd76"), 0.95)
    for offset in (-0.05, 0.05):
        cylinder((x - 0.02, y + offset, z), 0.009, radius * 2.2, mats.wood_dark, segments=6, name="target_leg")
    rings = ((radius, straw), (radius * 0.72, mats.flat("target_w", "#efe8d2", 0.9)), (radius * 0.48, mats.cloth_primary), (radius * 0.2, mats.gold))
    center_z = z + radius * 1.35
    for i, (ring_radius, material) in enumerate(rings):
        length = 0.03 + i * 0.002
        if face == "SE":
            cylinder((x - 0.01, y, center_z), ring_radius, length, material, axis="X", segments=20, name="target")
        else:
            cylinder((x, y + 0.01, center_z), ring_radius, -length, material, axis="Y", segments=20, name="target")


def hay_bale(mats, x, y, z=0.0, radius=0.05, length=0.1):
    straw = mats.flat("straw", mats.palette.extras.get("straw", "#d8bd76"), 0.95)
    cylinder((x, y, z + radius), radius, length, straw, axis="Y", segments=14, name="hay")


def trough(mats, x, y, z=0.0, length=0.2, width=0.06, axis="Y"):
    half_x, half_y = (width / 2, length / 2) if axis == "Y" else (length / 2, width / 2)
    block(x - half_x, y - half_y, z, x + half_x, y + half_y, z + 0.045, mats.planks, name="trough")
    block(x - half_x + 0.007, y - half_y + 0.007, z + 0.045, x + half_x - 0.007, y + half_y - 0.007, z + 0.047, mats.water, name="trough_water")


def horse(mats, x, y, z=0.0, color="#6b3f22", facing="X", scale=1.35):
    """Blocky but proportionate; reads as a horse at sprite scale."""
    k = scale
    coat = mats.flat(f"horse_{color}", color, 0.75)
    dark = mats.flat("horse_mane", "#1e140d", 0.9)
    along_x = facing == "X"

    def at(along, up):
        return (x + along * k, y, z + up * k) if along_x else (x, y - along * k, z + up * k)

    def size(along, across, up):
        return (along * k, across * k, up * k) if along_x else (across * k, along * k, up * k)

    box(at(0, 0.085), size(0.12, 0.056, 0.05), coat, bevel=0.012, name="horse_body")
    for along in (-0.05, 0.05):
        for across in (-0.018, 0.018):
            px = x + along * k if along_x else x + across * k
            py = y + across * k if along_x else y - along * k
            cylinder((px, py, z), 0.007 * k, 0.075 * k, coat, segments=6, name="horse_leg")
    box(at(0.066, 0.125), size(0.028, 0.022, 0.05), coat, bevel=0.006, name="horse_neck")
    box(at(0.088, 0.15), size(0.042, 0.02, 0.022), coat, bevel=0.005, name="horse_head")
    box(at(-0.066, 0.085), size(0.012, 0.012, 0.055), dark, bevel=0.003, name="horse_tail")


def spoked_wheel(mats, x, y, z, radius, axis="X", width=0.02):
    """Timber wheel seen face-on from the camera side; rim, hub and spokes."""
    hub_len = width
    if axis == "X":
        cylinder((x, y, z), radius, width, mats.wood_dark, axis="X", segments=22, name="wheel_rim")
        cylinder((x + width + 0.001, y, z), radius * 0.78, 0.002, mats.dark, axis="X", segments=22, name="wheel_gap")
        cylinder((x, y, z), radius * 0.14, hub_len + 0.012, mats.wood, axis="X", segments=10, name="wheel_hub")
        for i in range(4):
            angle = math.pi * i / 4
            dy, dz = math.cos(angle) * radius * 0.8, math.sin(angle) * radius * 0.8
            steps = 7
            for s in range(-steps, steps + 1):
                t = s / steps
                box((x + width + 0.004, y + dy * t, z + dz * t), (0.005, 0.012, 0.012), mats.wood, name="spoke")
    else:
        cylinder((x, y, z), radius, -width, mats.wood_dark, axis="Y", segments=22, name="wheel_rim")
        cylinder((x, y - width - 0.001, z), radius * 0.78, -0.002, mats.dark, axis="Y", segments=22, name="wheel_gap")
        cylinder((x, y, z), radius * 0.14, -(hub_len + 0.012), mats.wood, axis="Y", segments=10, name="wheel_hub")
        for i in range(4):
            angle = math.pi * i / 4
            dx, dz = math.cos(angle) * radius * 0.8, math.sin(angle) * radius * 0.8
            steps = 7
            for s in range(-steps, steps + 1):
                t = s / steps
                box((x + dx * t, y - width - 0.004, z + dz * t), (0.012, 0.005, 0.012), mats.wood, name="spoke")


def palisade(mats, x0, y0, x1, y1, z=0.0, height=0.3, radius=0.026):
    """Row of sharpened logs. `height` jitters per stake so the line looks hand-driven."""
    length = math.hypot(x1 - x0, y1 - y0)
    count = max(1, int(length / (radius * 2.05)))
    rng = random.Random(int(x0 * 91 + y0 * 37 + x1 * 13))
    for i in range(count + 1):
        t = i / count
        px, py = x0 + (x1 - x0) * t, y0 + (y1 - y0) * t
        h = height * rng.uniform(0.86, 1.08)
        cylinder((px, py, z), radius, h, mats.bark, segments=7, name="stake")
        cylinder((px, py, z + h), radius, radius * 2.6, mats.wood, radius_top=0.0, segments=7, name="stake_tip")


def statue(mats, x, y, z=0.0, scale=1.0):
    """Bronze figure on a dressed pedestal, an Empire-age civic marker."""
    s = scale
    block(x - 0.05 * s, y - 0.05 * s, z, x + 0.05 * s, y + 0.05 * s, z + 0.14 * s, mats.marble_trim, bevel=0.004, name="pedestal")
    block(x - 0.06 * s, y - 0.06 * s, z + 0.14 * s, x + 0.06 * s, y + 0.06 * s, z + 0.155 * s, mats.marble_trim, bevel=0.003, name="pedestal_cap")
    bronze = mats.flat("bronze", mats.palette.extras.get("bronze", "#8a6a35"), 0.4, 0.9)
    top = z + 0.155 * s
    lathe((x, y, top), [
        (0.018 * s, 0), (0.024 * s, 0.05 * s), (0.02 * s, 0.1 * s), (0.026 * s, 0.135 * s),
        (0.012 * s, 0.155 * s), (0.017 * s, 0.175 * s), (0.0, 0.195 * s),
    ], bronze, segments=10, name="statue")
    cylinder((x + 0.02 * s, y, top + 0.11 * s), 0.004 * s, 0.11 * s, bronze, segments=6, name="statue_arm")


def fountain(mats, x, y, z=0.0, scale=1.0):
    s = scale
    lathe((x, y, z), [(0.15 * s, 0), (0.15 * s, 0.05 * s), (0.135 * s, 0.05 * s), (0.135 * s, 0.03 * s), (0.0, 0.03 * s)], mats.marble_trim, segments=24, name="basin")
    cylinder((x, y, z + 0.032 * s), 0.133 * s, 0.002, mats.water, segments=24, name="pool")
    lathe((x, y, z + 0.03 * s), [(0.03 * s, 0), (0.016 * s, 0.05 * s), (0.016 * s, 0.11 * s), (0.055 * s, 0.13 * s), (0.055 * s, 0.14 * s), (0.012 * s, 0.14 * s), (0.008 * s, 0.19 * s), (0.0, 0.2 * s)], mats.marble_trim, segments=14, name="fountain_body")


def palm(mats, x, y, z=0.0, height=0.9, seed=1):
    """Date palm: slim leaning trunk under drooping fronds."""
    rng = random.Random(seed)
    lean_x, lean_y = rng.uniform(-0.1, 0.1) * height, rng.uniform(-0.1, 0.1) * height
    segments = 8
    for i in range(segments):
        t = i / segments
        cylinder((x + lean_x * t * t, y + lean_y * t * t, z + height * t), height * (0.03 - 0.01 * t), height / segments + 0.004,
                 mats.bark, segments=8, name="palm_trunk")
    p = mats.palette
    top = (x + lean_x, y + lean_y, z + height)
    return palm_fronds(top, height * 0.42, mats.cards, mats.linear(p.leaf_dark), mats.linear(p.leaf), mats.linear(p.extras.get("leaf_light", p.grass_light)), seed=seed)


def pine(mats, x, y, z=0.0, height=0.9, seed=1):
    """Windswept pine: bare trunk carrying flat layered cushions of needles."""
    rng = random.Random(seed)
    cylinder((x, y, z), height * 0.04, height * 0.72, mats.bark, radius_top=height * 0.018, segments=9, name="pine_trunk")
    clumps = []
    for level, spread in ((0.5, 0.36), (0.68, 0.3), (0.84, 0.22), (0.97, 0.12)):
        for _ in range(6):
            angle = rng.uniform(0, 6.28)
            reach = height * spread * rng.uniform(0.25, 1.0)
            r = height * rng.uniform(0.08, 0.12)
            clumps.append(((x + math.cos(angle) * reach, y + math.sin(angle) * reach, z + height * level + rng.uniform(-0.02, 0.02)), r, 200))
    return _foliage(mats, clumps, seed, height * 0.016)


def lantern(mats, x, y, z=0.0, scale=1.0, post=True):
    """Red silk lantern; gives a Chinese street its colour even at game zoom."""
    s = scale
    if post:
        cylinder((x, y, z), 0.009 * s, 0.24 * s, mats.wood_dark, segments=6, name="lantern_post")
        z += 0.2 * s
    icosphere((x, y, z), 0.036 * s, mats.flat("lantern_silk", "#b5241d", 0.5), subdivisions=2, squash=0.85, name="lantern")
    block(x - 0.018 * s, y - 0.018 * s, z + 0.026 * s, x + 0.018 * s, y + 0.018 * s, z + 0.036 * s, mats.gold, name="lantern_cap")
    block(x - 0.014 * s, y - 0.014 * s, z - 0.038 * s, x + 0.014 * s, y + 0.014 * s, z - 0.028 * s, mats.gold, name="lantern_cap")


def reflecting_pool(mats, x0, y0, x1, y1, z=0.0):
    """Long stone-rimmed pool, the axis of a Persian garden."""
    block(x0, y0, z, x1, y1, z + 0.016, mats.trim, bevel=0.003, name="pool_rim")
    block(x0 + 0.018, y0 + 0.018, z + 0.016, x1 - 0.018, y1 - 0.018, z + 0.0175, mats.water, name="pool_water")

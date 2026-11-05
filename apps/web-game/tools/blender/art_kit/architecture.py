"""Architectural vocabulary: walls, roofs, arches, colonnades, towers. Style-agnostic;
a civilization composes these with its own Materials and proportions."""

import math

from mathutils import Vector

from .geometry import (
    barrel_tiles, block, box, curved_sheet, cylinder, frustum, lathe, polygon_prism, quad, ribbed_dome, shingle_surface, thatch_surface,
)

# Openings and façade details live on the two camera-facing planes:
#   "SE" -> the +X wall (screen lower right), u runs along Y
#   "SW" -> the -Y wall (screen lower left),  u runs along X


def face_point(face, plane, u, z, outset=0.0):
    if face == "SE":
        return (plane + outset, u, z)
    return (u, plane - outset, z)


def _arch_outline(face, plane, u, base_z, width, height, outset=0.0, segments=10, pointed=False):
    half = width / 2
    if pointed:
        # Two arcs meeting at a crown: the Persian four-centred arch.
        spring = base_z + height - half * 1.3
        points = [face_point(face, plane, u - half, base_z, outset)]
        for i in range(segments + 1):
            x = -1 + 2 * i / segments
            points.append(face_point(face, plane, u + x * half, spring + half * 1.3 * (1 - abs(x) ** 1.6), outset))
        points.append(face_point(face, plane, u + half, base_z, outset))
        return points
    spring = base_z + height - half
    points = [face_point(face, plane, u - half, base_z, outset)]
    for i in range(segments + 1):
        angle = math.pi - math.pi * i / segments
        points.append(face_point(face, plane, u + math.cos(angle) * half, spring + math.sin(angle) * half, outset))
    points.append(face_point(face, plane, u + half, base_z, outset))
    return points


def _depth_vector(face, amount):
    return (amount, 0, 0) if face == "SE" else (0, -amount, 0)


def arch_opening(mats, face, plane, u, base_z, width, height, frame=0.026, frame_mat=None, fill=None):
    """Dressed stone arch with a dark recess, standing proud of the wall."""
    frame_mat = frame_mat or mats.trim
    fill = fill or mats.dark
    if not mats.style.arches:
        # Before dressed stone, openings are simple post-and-lintel timber frames.
        a = face_point(face, plane, u - width / 2 - frame, base_z)
        c = face_point(face, plane, u + width / 2 + frame, base_z + height * 0.86 + frame)
        _flat_panel(face, a, c, 0.03, mats.wood)
        a = face_point(face, plane, u - width / 2, base_z, 0.031)
        c = face_point(face, plane, u + width / 2, base_z + height * 0.86, 0.031)
        _flat_panel(face, a, c, 0.003, fill)
        return
    pointed = mats.style.arch_kind == "pointed"
    polygon_prism(
        _arch_outline(face, plane, u, base_z, width + frame * 2, height + frame, 0.0, pointed=pointed),
        (0, 0, 0), _depth_vector(face, 0.035), frame_mat, name="arch_frame",
    )
    polygon_prism(
        _arch_outline(face, plane, u, base_z, width, height, 0.036, pointed=pointed),
        (0, 0, 0), _depth_vector(face, 0.004), fill, name="arch_recess",
    )


def window(mats, face, plane, u, z, width=0.12, height=0.26, arched=True):
    base = z - height / 2
    if arched:
        arch_opening(mats, face, plane, u, base, width, height, frame=0.016)
    else:
        a = face_point(face, plane, u - width / 2 - 0.03, base - 0.03)
        c = face_point(face, plane, u + width / 2 + 0.03, base + height + 0.03)
        _flat_panel(face, a, c, 0.025, mats.trim)
        a = face_point(face, plane, u - width / 2, base, 0.026)
        c = face_point(face, plane, u + width / 2, base + height, 0.026)
        _flat_panel(face, a, c, 0.004, mats.dark)
    # A sill catches light under every window, even at small sizes.
    a = face_point(face, plane, u - width / 2 - 0.025, base - 0.028)
    c = face_point(face, plane, u + width / 2 + 0.025, base - 0.006)
    _flat_panel(face, a, c, 0.04, mats.trim)


def _flat_panel(face, a, c, thickness, material):
    d = _depth_vector(face, thickness)
    block(a[0], a[1], a[2], c[0] + d[0], c[1] + d[1], c[2], material, name="panel")


def walls(mats, x0, y0, z0, x1, y1, height, material=None, plinth=0.05, cornice=True):
    """Solid building mass, finished in the current era's construction: a mud or stone
    body, plinth and cornice bands, and timber framing where the period calls for it."""
    style = mats.style
    material = material or mats.wall
    if style.batter:
        frustum(x0, y0, x1, y1, z0, z0 + height, style.batter, material, bevel=0.006, name="wall")
    else:
        block(x0, y0, z0, x1, y1, z0 + height, material, bevel=0.008, name="wall")
    if plinth:
        band = plinth * 2.2 if style.half_timber else plinth
        block(x0 - 0.016, y0 - 0.016, z0, x1 + 0.016, y1 + 0.016, z0 + band, mats.plinth, bevel=0.005, name="plinth")
    if cornice and style.cornice:
        top = z0 + height
        block(x0 - 0.022, y0 - 0.022, top - 0.018, x1 + 0.022, y1 + 0.022, top + 0.012, mats.trim, bevel=0.006, name="cornice")
    if style.half_timber:
        _timber_frame(mats, "SE", x1, y0, y1, z0 + plinth * 2.2, z0 + height)
        _timber_frame(mats, "SW", y0, x0, x1, z0 + plinth * 2.2, z0 + height)
    if style.wall == "daub" and style.roof != "flat":
        for x, y in ((x1, y0), (x1, y1), (x0, y0)):
            cylinder((x, y, z0), 0.02, height + 0.02, mats.bark, segments=8, name="corner_post")


def _timber_frame(mats, face, plane, u0, u1, z0, z1, spacing=0.26):
    """Dark oak studs, rails and braces over a pale plaster panel."""
    material = mats.wood_dark
    count = max(2, round((u1 - u0) / spacing))
    thick = 0.012
    for i in range(count + 1):
        u = u0 + (u1 - u0) * i / count
        _flat_panel(face, face_point(face, plane, u - thick, z0), face_point(face, plane, u + thick, z1), 0.012, material)
    mid = (z0 + z1) / 2
    for z in (z0, mid, z1 - thick * 2):
        _flat_panel(face, face_point(face, plane, u0, z), face_point(face, plane, u1, z + thick * 2), 0.012, material)
    d = _depth_vector(face, 0.012)
    for i in range(0, count, 2):
        ua = u0 + (u1 - u0) * i / count
        ub = u0 + (u1 - u0) * (i + 1) / count
        polygon_prism(
            (face_point(face, plane, ua, mid), face_point(face, plane, ua + 0.02, mid),
             face_point(face, plane, ub, z1), face_point(face, plane, ub - 0.02, z1)),
            (0, 0, 0), d, material, name="brace",
        )


_slope_seed = 0


def _slope(mats, a, b, c, d):
    """One roof plane: dark sarking plus individually laid tiles on top."""
    global _slope_seed
    _slope_seed += 1
    p = mats.palette
    if mats.style.roof == "thatch":
        quad(a, b, c, d, mats.flat("thatch_base", p.extras["thatch_dark"], 0.95), 0.02, "roof_base")
        colors = [mats.linear(p.extras[k]) for k in ("thatch", "thatch", "thatch_dark", "thatch_light")]
        thatch_surface(a, b, c, d, mats.barrel_tile, colors, seed=_slope_seed)
        return
    if mats.style.roof == "shingle":
        quad(a, b, c, d, mats.flat("shingle_base", p.extras["shingle_dark"], 0.9), 0.02, "roof_base")
        shingle_surface(a, b, c, d, mats.barrel_tile, mats.linear(p.extras["shingle_dark"]), mats.linear(p.extras["shingle"]), seed=_slope_seed)
        return
    if mats.style.roof == "curved":
        warp = _curve_warp(a, b, d)
        curved_sheet(a, b, c, d, warp, mats.flat("sarking", p.roof_dark, 0.9))
        barrel_tiles(
            a, b, c, d, mats.barrel_tile,
            mats.linear(p.roof_dark), mats.linear(p.roof), mats.linear(p.roof_light),
            mats.linear(p.extras.get("lichen", "#7d7a55")), seed=_slope_seed, warp=warp,
        )
        return
    quad(a, b, c, d, mats.flat("sarking", p.roof_dark, 0.9), 0.02, "roof_base")
    barrel_tiles(
        a, b, c, d, mats.barrel_tile,
        mats.linear(p.roof_dark), mats.linear(p.roof), mats.linear(p.roof_light),
        mats.linear(p.extras.get("lichen", "#7d7a55")), seed=_slope_seed,
    )


def _curve_warp(a, b, d):
    """Concave slope with flaring corners: the silhouette of an East Asian roof."""
    a, b, d = Vector(a), Vector(b), Vector(d)
    normal = (b - a).cross(d - a).normalized()
    span = (d - a).length

    def warp(s, t):
        sag = -normal * span * 0.13 * math.sin(math.pi * s)
        flare = Vector((0, 0, span * 0.26 * (1 - s) ** 2 * abs(2 * t - 1) ** 3))
        return sag + flare

    return warp


def flat_roof(mats, x0, y0, x1, y1, z, parapet=0.04):
    """Terrace roof behind a low parapet, with projecting beam ends on mud construction."""
    b = mats.style.batter
    x0, y0, x1, y1 = x0 + b, y0 + b, x1 - b, y1 - b
    # Deck sits clear of the cornice below: coplanar faces render black in Cycles.
    block(x0 + 0.01, y0 + 0.01, z, x1 - 0.01, y1 - 0.01, z + 0.021, mats.flat("roof_deck", mats.palette.stone_alt, 0.95), name="roof_deck")
    t = 0.028
    for a, c in (
        ((x0 - 0.008, y0 - 0.008), (x1 + 0.008, y0 + t)), ((x0 - 0.008, y1 - t), (x1 + 0.008, y1 + 0.008)),
        ((x0 - 0.008, y0 + t), (x0 + t, y1 - t)), ((x1 - t, y0 + t), (x1 + 0.008, y1 - t)),
    ):
        block(a[0], a[1], z - 0.01, c[0], c[1], z + parapet, mats.wall, bevel=0.004, name="parapet")
    if mats.style.trim == "wood":
        for i in range(int((x1 - x0) / 0.09)):
            cylinder((x0 + 0.05 + i * 0.09, y0 - 0.03, z - 0.03), 0.011, 0.03, mats.bark, axis="Y", segments=6, name="beam_end")
        for i in range(int((y1 - y0) / 0.09)):
            cylinder((x1, y0 + 0.05 + i * 0.09, z - 0.03), 0.011, 0.03, mats.bark, axis="X", segments=6, name="beam_end")


def _ridge_horns(mats, a, b):
    """Upswept finials at both ridge ends, part of the curved-roof silhouette."""
    for point in (a, b):
        block(point[0] - 0.018, point[1] - 0.018, point[2], point[0] + 0.018, point[1] + 0.018, point[2] + 0.055, mats.ridge, bevel=0.005, name="ridge_horn")


def gable_roof(mats, x0, y0, x1, y1, z, rise, ridge_axis="X", overhang=0.07, gable_mat=None, ridge_cap=True):
    """Two tile slopes with real overhang and solid gable triangles. `ridge_axis`
    selects which way the ridge runs; gables end up on the perpendicular walls."""
    if mats.style.roof == "flat":
        flat_roof(mats, x0, y0, x1, y1, z)
        return
    if mats.style.roof == "curved":
        overhang += 0.05
    gable_mat = gable_mat or mats.wall
    if ridge_axis == "X":
        mid = (y0 + y1) / 2
        ridge_a = (x0 - overhang, mid, z + rise)
        ridge_b = (x1 + overhang, mid, z + rise)
        slope = rise / max((y1 - y0) / 2, 1e-3)
        drop = overhang * slope
        low = z - drop
        _slope(mats, (x0 - overhang, y0 - overhang, low), (x1 + overhang, y0 - overhang, low), ridge_b, ridge_a)
        _slope(mats, ridge_a, ridge_b, (x1 + overhang, y1 + overhang, low), (x0 - overhang, y1 + overhang, low))
        for x in (x0, x1):
            polygon_prism(
                [(x, y0, z), (x, y1, z), (x, mid, z + rise)],
                (0, 0, 0), (0.01 if x == x1 else -0.01, 0, 0), gable_mat, name="gable",
            )
        block(x0, y0, z - 0.01, x1, y1, z + 0.001, mats.dark, name="soffit")
        if ridge_cap:
            cylinder((x0 - overhang, mid, z + rise + 0.012), 0.024, x1 - x0 + overhang * 2, mats.ridge, axis="X", segments=8, name="ridge")
            if mats.style.roof == "curved":
                _ridge_horns(mats, ridge_a, ridge_b)
    else:
        mid = (x0 + x1) / 2
        ridge_a = (mid, y0 - overhang, z + rise)
        ridge_b = (mid, y1 + overhang, z + rise)
        slope = rise / max((x1 - x0) / 2, 1e-3)
        low = z - overhang * slope
        _slope(mats, (x1 + overhang, y0 - overhang, low), (x1 + overhang, y1 + overhang, low), ridge_b, ridge_a)
        _slope(mats, ridge_a, ridge_b, (x0 - overhang, y1 + overhang, low), (x0 - overhang, y0 - overhang, low))
        for y in (y0, y1):
            polygon_prism(
                [(x0, y, z), (x1, y, z), (mid, y, z + rise)],
                (0, 0, 0), (0, -0.01 if y == y0 else 0.01, 0), gable_mat, name="gable",
            )
        block(x0, y0, z - 0.01, x1, y1, z + 0.001, mats.dark, name="soffit")
        if ridge_cap:
            cylinder((mid, y0 - overhang, z + rise + 0.012), 0.024, y1 - y0 + overhang * 2, mats.ridge, axis="Y", segments=8, name="ridge")
            if mats.style.roof == "curved":
                _ridge_horns(mats, ridge_a, ridge_b)


def hip_roof(mats, x0, y0, x1, y1, z, rise, overhang=0.07, ridge=0.0):
    """Four-sided roof. `ridge` > 0 leaves a short ridge along X instead of a point."""
    if mats.style.roof == "flat":
        flat_roof(mats, x0, y0, x1, y1, z)
        return
    if mats.style.roof == "curved":
        overhang += 0.05
    ax0, ay0, ax1, ay1 = x0 - overhang, y0 - overhang, x1 + overhang, y1 + overhang
    mx, my = (x0 + x1) / 2, (y0 + y1) / 2
    half = ridge / 2
    r0 = (mx - half, my, z + rise)
    r1 = (mx + half, my, z + rise)
    low = z - overhang * 0.5
    a, b, c, d = (ax0, ay0, low), (ax1, ay0, low), (ax1, ay1, low), (ax0, ay1, low)
    _slope(mats, a, b, r1, r0)
    _slope(mats, c, d, r0, r1)
    _slope(mats, b, c, r1, r1)
    _slope(mats, d, a, r0, r0)
    block(x0, y0, z - 0.01, x1, y1, z + 0.001, mats.dark, name="soffit")


def column(mats, x, y, z, height, radius=0.045):
    """Free-standing column, turned to the era's order."""
    kind = mats.style.column
    if kind == "lotus":
        profile = [
            (radius * 1.2, 0.0), (radius * 1.2, height * 0.04), (radius * 1.05, height * 0.09), (radius * 1.15, height * 0.45),
            (radius * 0.95, height * 0.78), (radius * 1.5, height * 0.93), (radius * 1.6, height), 
        ]
    elif kind == "lacquer":
        profile = [(radius * 1.35, 0.0), (radius * 1.35, height * 0.05), (radius * 0.95, height * 0.07), (radius * 0.9, height)]
    elif kind == "slim":
        profile = [
            (radius * 1.35, 0.0), (radius * 1.35, height * 0.05), (radius * 0.72, height * 0.1), (radius * 0.62, height * 0.86),
            (radius * 1.25, height * 0.92), (radius * 1.25, height),
        ]
    else:
        profile = [
            (radius * 1.5, 0.0), (radius * 1.5, height * 0.035), (radius * 1.15, height * 0.06),
            (radius, height * 0.085), (radius * 0.86, height * 0.9), (radius * 1.15, height * 0.93),
            (radius * 1.45, height * 0.98), (radius * 1.45, height),
        ]
    lathe((x, y, z), profile, mats.column_material, segments=12, name="column")


def colonnade(mats, face, plane, u0, u1, z, height, count, radius=0.045, outset=0.13):
    for i in range(count):
        u = u0 + (u1 - u0) * i / max(count - 1, 1)
        px, py, _ = face_point(face, plane, u, z, outset)
        column(mats, px, py, z, height, radius)


def pediment(mats, face, plane, u0, u1, z, rise, depth=0.14, material=None, accent=None):
    """Triangular temple front with a raking cornice, plus a tympanum disc."""
    if not mats.style.pediment:
        return
    material = material or mats.trim
    mid = (u0 + u1) / 2
    outline = [
        face_point(face, plane, u0 - 0.05, z, depth),
        face_point(face, plane, u1 + 0.05, z, depth),
        face_point(face, plane, mid, z + rise, depth),
    ]
    d = _depth_vector(face, -depth - 0.04)
    polygon_prism(outline, (0, 0, 0), d, material, bevel=0.008, name="pediment")
    inner = [
        face_point(face, plane, u0 + 0.05, z + 0.035, depth + 0.002),
        face_point(face, plane, u1 - 0.05, z + 0.035, depth + 0.002),
        face_point(face, plane, mid, z + rise - 0.045, depth + 0.002),
    ]
    polygon_prism(inner, (0, 0, 0), _depth_vector(face, 0.002), mats.stone_dark, name="tympanum")
    if accent is not None:
        center = face_point(face, plane, mid, z + rise * 0.36, depth + 0.002)
        axis = "X" if face == "SE" else "Y"
        length = 0.012 if face == "SE" else -0.012
        cylinder(center, rise * 0.17, length, accent, axis=axis, segments=18, name="tympanum_disc")


def stairs(mats, face, plane, u0, u1, base_z, top_z, steps, run=0.05, material=None):
    material = material or mats.trim
    rise = (top_z - base_z) / steps
    for i in range(steps):
        extent = run * (steps - i)
        z1 = base_z + rise * (i + 1)
        if face == "SE":
            block(plane, u0, base_z + rise * i, plane + extent, u1, z1, material, bevel=0.005, name="step")
        else:
            block(u0, plane, base_z + rise * i, u1, plane - extent, z1, material, bevel=0.005, name="step")


def crenellations(mats, x0, y0, x1, y1, z, height=0.09, merlon=0.1, thickness=0.09, material=None):
    material = material or mats.wall
    for ax, ay, bx, by in ((x0, y0, x1, y0), (x1, y0, x1, y1), (x1, y1, x0, y1), (x0, y1, x0, y0)):
        length = math.hypot(bx - ax, by - ay)
        count = max(2, int(length / (merlon * 2)))
        # Each side stops short of its end corner: overlapping merlons would be
        # coplanar, and coincident faces render as black patches in Cycles.
        for i in range(count):
            t = i / count
            cx, cy = ax + (bx - ax) * t, ay + (by - ay) * t
            size_x = merlon if ay == by else thickness
            size_y = merlon if ax == bx else thickness
            box((cx, cy, z + height / 2), (size_x, size_y, height), material, bevel=0.006, name="merlon")


def square_tower(mats, cx, cy, z, half, height, windows=True, crenellated=True):
    x0, y0, x1, y1 = cx - half, cy - half, cx + half, cy + half
    walls(mats, x0, y0, z, x1, y1, height, cornice=False)
    # Corbelled parapet: flared top with merlons, the signature reference silhouette.
    top = z + height
    flare = 0.05
    block(x0 - flare, y0 - flare, top - 0.07, x1 + flare, y1 + flare, top + 0.05, mats.wall, bevel=0.01, name="parapet")
    if crenellated:
        crenellations(mats, x0 - flare + 0.03, y0 - flare + 0.03, x1 + flare - 0.03, y1 + flare - 0.03, top + 0.05, merlon=0.1, thickness=0.065)
    block(x0, y0, top + 0.02, x1, y1, top + 0.055, mats.stone_dark, name="roof_deck")
    if windows:
        window(mats, "SE", x1, cy, z + height * 0.68, 0.08, 0.2)
        window(mats, "SW", y0, cx, z + height * 0.68, 0.08, 0.2)


def watch_tower(mats, cx, cy, z, half, height):
    """Timber lookout on braced stilts with a rough thatched or shingled cap."""
    for sx in (-1, 1):
        for sy in (-1, 1):
            cylinder((cx + sx * half, cy + sy * half, z), 0.02, height + 0.22, mats.bark, segments=7, name="stilt")
    deck = z + height
    block(cx - half - 0.05, cy - half - 0.05, deck, cx + half + 0.05, cy + half + 0.05, deck + 0.02, mats.planks, name="deck")
    block(cx + half + 0.04, cy - half - 0.05, deck, cx + half + 0.05, cy + half + 0.05, deck + 0.11, mats.planks, name="rail")
    block(cx - half - 0.05, cy - half - 0.05, deck, cx + half + 0.05, cy - half - 0.04, deck + 0.11, mats.planks, name="rail")
    for rail_z in (0.33, 0.66):
        zz = z + height * rail_z
        cylinder((cx - half, cy - half, zz), 0.008, half * 2, mats.wood, axis="X", segments=6, name="brace")
        cylinder((cx + half, cy - half, zz), 0.008, half * 2, mats.wood, axis="Y", segments=6, name="brace")
    hip_roof(mats, cx - half, cy - half, cx + half, cy + half, deck + 0.22, 0.2, overhang=0.07)


def bell_tower(mats, cx, cy, z, half, height, finial=None):
    """Square shaft, open belfry and stepped tile dome: the reference's twin towers."""
    x0, y0, x1, y1 = cx - half, cy - half, cx + half, cy + half
    walls(mats, x0, y0, z, x1, y1, height, cornice=True)
    window(mats, "SE", x1, cy, z + height * 0.55, half * 0.55, half * 1.3)
    window(mats, "SW", y0, cx, z + height * 0.55, half * 0.55, half * 1.3)
    belfry = half * 1.45
    top = z + height
    pillar = half * 0.3
    for sx in (-1, 1):
        for sy in (-1, 1):
            block(cx + sx * half * 0.72 - pillar / 2, cy + sy * half * 0.72 - pillar / 2, top,
                  cx + sx * half * 0.72 + pillar / 2, cy + sy * half * 0.72 + pillar / 2, top + belfry,
                  mats.trim, bevel=0.005, name="belfry")
    block(cx - half * 0.55, cy - half * 0.55, top, cx + half * 0.55, cy + half * 0.55, top + belfry, mats.dark, name="belfry_core")
    block(x0 - 0.02, y0 - 0.02, top + belfry, x1 + 0.02, y1 + 0.02, top + belfry + 0.035, mats.trim, bevel=0.008, name="belfry_cap")
    dome_base = top + belfry + 0.035
    dome_height = half * 1.9
    ribbed_dome((cx, cy, dome_base), half * 0.95, dome_height, mats.tiles, name="dome")
    if finial:
        finial(cx, cy, dome_base + dome_height)
    return dome_base + dome_height


def buttress(mats, face, plane, u, z, height, width=0.06, depth=0.06):
    a = face_point(face, plane, u - width / 2, z)
    c = face_point(face, plane, u + width / 2, z + height)
    _flat_panel(face, a, c, depth, mats.wall)


def onion_dome(mats, x, y, z, radius, height, material=None):
    """Swelling Persian dome on a short drum, glazed unless told otherwise."""
    material = material or mats.glazed
    r, h = radius, height
    lathe((x, y, z), [
        (r * 0.92, 0), (r * 1.04, h * 0.1), (r * 1.1, h * 0.26), (r * 1.0, h * 0.46), (r * 0.74, h * 0.66),
        (r * 0.42, h * 0.82), (r * 0.16, h * 0.95), (0.0, h),
    ], material, segments=28, name="onion_dome")


def drum(mats, x, y, z, radius, height, material=None):
    material = material or mats.wall
    cylinder((x, y, z), radius, height, material, segments=24, name="drum")
    cylinder((x, y, z + height - 0.012), radius * 1.06, 0.024, mats.trim, segments=24, name="drum_cap")


def pylon(mats, x, y, z, half_x, half_y, height, batter=0.05, material=None):
    """Egyptian gate tower: steeply battered walls under a heavy cornice."""
    material = material or mats.wall
    frustum(x - half_x, y - half_y, x + half_x, y + half_y, z, z + height, batter, material, bevel=0.005, name="pylon")
    t = z + height
    block(x - half_x + batter - 0.02, y - half_y + batter - 0.02, t - 0.012, x + half_x - batter + 0.02, y + half_y - batter + 0.02, t + 0.022, mats.trim, bevel=0.004, name="pylon_cornice")


def obelisk(mats, x, y, z, height, tip=None):
    w = height * 0.08
    block(x - w * 1.4, y - w * 1.4, z, x + w * 1.4, y + w * 1.4, z + height * 0.07, mats.trim, bevel=0.004, name="obelisk_base")
    frustum(x - w, y - w, x + w, y + w, z + height * 0.07, z + height * 0.92, w * 0.3, mats.trim, name="obelisk")
    frustum(x - w * 0.7, y - w * 0.7, x + w * 0.7, y + w * 0.7, z + height * 0.92, z + height, w * 0.69, tip or mats.gold, name="obelisk_tip")


def pyramid(mats, x, y, z, half, height, material=None, cap=None):
    material = material or mats.wall
    frustum(x - half, y - half, x + half, y + half, z, z + height * 0.92, half * 0.92, material, name="pyramid")
    i = half * 0.08
    frustum(x - i, y - i, x + i, y + i, z + height * 0.92, z + height, i * 0.98, cap or mats.gold, name="pyramid_cap")


def stepped_pyramid(mats, x, y, z, half, tiers, tier_height):
    for i in range(tiers):
        h = half * (1 - i / tiers)
        block(x - h, y - h, z + i * tier_height, x + h, y + h, z + (i + 1) * tier_height, mats.wall, bevel=0.006, name="pyramid_step")


def pagoda(mats, x, y, z, half, tiers=4, tier_height=0.22):
    """Tiered tower with a flared roof over every storey, narrowing as it rises."""
    level = z
    for i in range(tiers):
        h = half * (1 - i * 0.14)
        walls(mats, x - h, y - h, level, x + h, y + h, tier_height, plinth=0, cornice=False)
        window(mats, "SE", x + h, y, level + tier_height * 0.55, h * 0.55, tier_height * 0.5, arched=False)
        window(mats, "SW", y - h, x, level + tier_height * 0.55, h * 0.55, tier_height * 0.5, arched=False)
        rise = h * 0.5
        hip_roof(mats, x - h, y - h, x + h, y + h, level + tier_height, rise, overhang=0.05)
        level += tier_height + rise * 0.45
    return level

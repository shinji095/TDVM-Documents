"""Warhorses, camels and their barding: the cavalry line's mounts.

The horse is built the way a sculptor blocks one in: a deep barrel, a thick arched neck, a
wedge of a head, and legs with real joints (the hind leg folds forward at the stifle and back
at the hock). Everything that can be worn goes on in layers over that body, from a saddle
blanket up to a full metal coat with a cloth caparison, a face plate and a plume. A `Barding`
says which layers a mount wears; civs/units.py picks one per civ and tier.

Mounts face -Y, ground at z = 0, metres. Both builders return the saddle's seat height.
"""

import math
import random
from dataclasses import dataclass

import bmesh
import bpy
from mathutils import Vector

from .figures import (
    GOLD, _aged, _border, _cloth, _leather, _metal, _mute, _painted, _shade, blob, limb, loft, organic, strands, tube_y,
)
from .geometry import cylinder, from_bmesh, icosphere, lathe, polygon_prism
from .materials import srgb, weather


@dataclass
class Barding:
    coat: str = "#6b3f22"          # the horse's own colour
    mane: str = "#1e140d"
    blanket: str = ""              # saddle cloth under the saddle
    blanket_trim: str = ""
    caparison: str = ""            # cloth draped over the body, down to the knees
    caparison_trim: str = ""       # woven border along its hem
    caparison_stripe: str = ""     # second colour: the caparison is striped in this and `caparison`
    armor: str = ""                # "", "mail", "scale", "lamellar": a metal coat over neck and body
    armor_color: str = "#8a8378"
    armor_metal: bool = True
    chamfron: bool = False         # face plate
    plume: str = ""                # plume on the brow, in this colour
    tassels: str = ""              # tassels hanging from the hem and under the chin
    phalerae: bool = False         # discs on the breast strap
    gilded: bool = False           # gold fittings


# The barrel, as (y, cz, rx, rz) stations from tail to chest. Barding is draped from these.
BODY = [
    (0.98, 1.36, 0.08, 0.09), (0.86, 1.33, 0.26, 0.26), (0.62, 1.27, 0.35, 0.36), (0.3, 1.2, 0.36, 0.39),
    (-0.05, 1.16, 0.37, 0.41), (-0.38, 1.2, 0.37, 0.42), (-0.62, 1.26, 0.31, 0.37), (-0.8, 1.34, 0.17, 0.23),
]


def _body_at(y):
    """Interpolated barrel cross-section at `y`."""
    stations = sorted(BODY)
    if y <= stations[0][0]:
        return stations[0][1:]
    for a, b in zip(stations, stations[1:]):
        if a[0] <= y <= b[0]:
            t = (y - a[0]) / (b[0] - a[0])
            return tuple(a[i] + (b[i] - a[i]) * t for i in (1, 2, 3))
    return stations[-1][1:]


def _barding_material(m, kind, color, metal, gilded):
    tint = _mute(GOLD if gilded else color, 0.75, 0.82)
    rows = {"mail": 210.0, "scale": 85.0, "lamellar": 60.0}[kind]
    aspect = {"mail": 1.0, "scale": 0.8, "lamellar": 0.4}[kind]
    material = m._brick(f"barding_{kind}_{tint}", tint, _shade(tint, 0.72), _shade(tint, 0.22), rows=rows, aspect=aspect, mortar=0.13, bump=1.3, occlusion=0.72)
    bsdf = material.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Metallic"].default_value = 0.85 if metal else 0.1
    bsdf.inputs["Roughness"].default_value = 0.42 if metal else 0.55
    return material


def _striped_cloth(m, a, b):
    """Broad vertical stripes running down the flanks, woven in two colours: Egypt's nemes
    pattern, Persia's dyed wool."""

    def build(key):
        from .materials import _new_material
        mat, bsdf = _new_material(key)
        nodes, links = mat.node_tree.nodes, mat.node_tree.links
        coord = nodes.new("ShaderNodeTexCoord")
        wave = nodes.new("ShaderNodeTexWave")
        wave.wave_type = "BANDS"
        wave.bands_direction = "Y"
        wave.wave_profile = "SAW"
        wave.inputs["Scale"].default_value = 2.2
        wave.inputs["Distortion"].default_value = 0.0
        links.new(coord.outputs["Object"], wave.inputs["Vector"])
        split = nodes.new("ShaderNodeMath")
        split.operation = "GREATER_THAN"
        split.inputs[1].default_value = 0.5
        links.new(wave.outputs["Fac"], split.inputs[0])
        mix = nodes.new("ShaderNodeMix")
        mix.data_type = "RGBA"
        links.new(split.outputs[0], mix.inputs[0])
        mix.inputs[6].default_value = srgb(_mute(a, 0.72, 0.8))
        mix.inputs[7].default_value = srgb(_mute(b, 0.72, 0.8))
        links.new(weather(mat, mix.outputs[2], occlusion=0.72, grime=0.25), bsdf.inputs["Base Color"])
        bsdf.inputs["Roughness"].default_value = 0.85
        return mat

    return m._cached(f"stripes_{a}_{b}", build)


def _hem_at(hem, v, dags):
    """Hem height along the sheet; `dags` scallops it."""
    return hem + (0.04 * abs(math.sin(v * math.pi * dags)) if dags else 0.0)


def drape(material, y0, y1, hem, offset=0.03, spread=1.0, dags=0, fold=0.025, name="drape", band=None):
    """A sheet laid over the barrel from `y0` to `y1`, hanging to `hem` on both sides.

    Over the back it follows the body's cross-section; from the widest point it falls to the
    hem, flaring out by `spread`. `fold` ripples the hanging part into soft folds. With
    `band` = (low, high) only the hanging strip between those heights above the hem is built:
    a woven border or an edging that follows the sheet exactly."""

    def point(v, depth, side):
        """`depth` runs 0 at the spine, 1 at the widest point, 2 at the hem."""
        y = y0 + (y1 - y0) * v
        cz, rx, rz = _body_at(y)
        rx, rz = rx + offset, rz + offset
        if depth <= 1 and not band:
            theta = depth * math.pi / 2
            return Vector((side * math.sin(theta) * rx, y, cz + math.cos(theta) * rz))
        t = max(0.0, depth - 1)
        bottom = _hem_at(hem, v, dags)
        if band:
            bottom = bottom + band[1] - (band[1] - band[0]) * t
            t = (cz - bottom) / max(cz - hem, 1e-3)
        z = cz + (bottom - cz) * t if not band else bottom
        ripple = (math.sin(v * math.pi * 13 + side) + 0.5 * math.sin(v * math.pi * 29 + 1.3 * side)) * fold * t
        return Vector((side * (rx * (1 + (spread - 1) * t) + 0.03 * t * t + ripple), y, z))

    bm = bmesh.new()
    rows = 30
    if band:
        strips = [[(side, 1 + k / 3) for k in range(4)] for side in (-1, 1)]
    else:
        strips = [[(-1, 2 - k / 12) for k in range(13)] + [(-1, 1 - k / 12) for k in range(1, 12)] + [(1, k / 12) for k in range(13)] + [(1, 1 + k / 12) for k in range(1, 13)]]
    for strip in strips:
        grid = [[bm.verts.new(point(r / rows, depth, side)) for side, depth in strip] for r in range(rows + 1)]
        for r in range(rows):
            for c in range(len(strip) - 1):
                bm.faces.new((grid[r][c], grid[r][c + 1], grid[r + 1][c + 1], grid[r + 1][c]))
    obj = from_bmesh(bm, name, material, 0.0, True)
    obj.modifiers.new("thick", "SOLIDIFY").thickness = 0.012
    return obj


def _hem_points(y0, y1, hem, offset, spread, count):
    points = []
    for k in range(count):
        y = y0 + (y1 - y0) * (k + 0.5) / count
        _, rx, _ = _body_at(y)
        for side in (-1, 1):
            points.append(Vector((side * ((rx + offset) * spread + 0.03), y, hem)))
    return points


def _tassel(m, top, color, length=0.11):
    cord = _cloth(m, color)
    icosphere(top, 0.018, cord, subdivisions=1, name="tassel_knot")
    lathe(top - Vector((0, 0, length)), [(0.028, 0.0), (0.022, length * 0.6), (0.012, length)], cord, segments=10, name="tassel")


def horse(m, kit: Barding):
    """Warhorse standing square, head carried high; faces -Y."""
    coat = _mute(kit.coat, 0.8, 0.82)
    hide = _aged(m, f"coat_{kit.coat}", coat, _shade(coat, 0.66), 9.0, 0.32, 0.5, occlusion=0.64, grime=0.14, ground=0.0)
    parts = [tube_y([(0, y, cz, rx, rz) for y, cz, rx, rz in BODY], hide, segments=32, name="horse_body")]
    # Withers, and the chest muscles either side of the breastbone.
    parts.append(blob((0, -0.5, 1.56), 0.16, hide, squash=0.7, name="withers"))
    for side in (-1, 1):
        parts.append(blob((side * 0.12, -0.72, 1.2), 0.15, hide, squash=1.25, name="breast"))
        parts.append(blob((side * 0.17, -0.5, 1.22), 0.18, hide, squash=1.35, name="shoulder"))
        parts.append(blob((side * 0.15, 0.62, 1.24), 0.22, hide, squash=1.2, name="haunch"))
    # A thick neck, arched along the crest, set deep into the chest.
    parts += [
        limb((0, -0.62, 1.36), (0, -0.86, 1.76), 0.27, 0.17, hide, name="neck"),
        limb((0, -0.86, 1.76), (0, -0.99, 1.98), 0.17, 0.13, hide, name="neck_top"),
        limb((0, -0.5, 1.6), (0, -0.96, 2.06), 0.09, 0.07, hide, name="crest"),
    ]
    # The head: broad flat forehead and round cheeks tapering to a long, narrow muzzle.
    cheek = blob((0, -1.07, 1.86), 0.14, hide, squash=1.0, name="cheek")
    cheek.scale = (0.78, 1.0, 1.0)
    bpy.context.view_layer.update()
    parts += [
        cheek,
        blob((0, -1.04, 1.98), 0.11, hide, squash=0.9, name="forehead"),
        limb((0, -1.08, 1.94), (0, -1.36, 1.66), 0.095, 0.075, hide, name="nose_bridge"),
        limb((0, -1.1, 1.8), (0, -1.33, 1.6), 0.08, 0.07, hide, name="lower_jaw"),
        blob((0, -1.37, 1.62), 0.088, hide, squash=1.05, name="muzzle"),
    ]
    # Legs: forearm, knee, cannon, fetlock; behind, thigh forward to the stifle, gaskin back to the hock.
    fore = ((-1, -0.52), (1, -0.58))
    hind = ((-1, 0.62), (1, 0.56))
    hooves = []
    for side, y in fore:
        x = side * 0.2
        parts += [
            limb((x, y, 1.12), (x, y + 0.02, 0.6), 0.14, 0.075, hide, name="forearm"),
            blob((x, y + 0.01, 0.58), 0.078, hide, name="knee"),
            limb((x, y + 0.01, 0.58), (x, y, 0.2), 0.062, 0.052, hide, name="cannon"),
            blob((x, y, 0.17), 0.066, hide, name="fetlock"),
            limb((x, y, 0.17), (x, y - 0.04, 0.08), 0.052, 0.058, hide, name="pastern"),
        ]
        hooves.append((x, y - 0.045))
    for side, y in hind:
        x = side * 0.21
        stifle, hock = Vector((x, y - 0.14, 0.86)), Vector((x, y + 0.12, 0.5))
        parts += [
            limb((x, y, 1.2), stifle, 0.22, 0.15, hide, name="thigh"),
            limb(stifle, hock, 0.13, 0.07, hide, name="gaskin"),
            blob(hock, 0.075, hide, name="hock"),
            limb(hock, (x, y + 0.08, 0.2), 0.062, 0.052, hide, name="cannon"),
            blob((x, y + 0.08, 0.17), 0.066, hide, name="fetlock"),
            limb((x, y + 0.08, 0.17), (x, y + 0.04, 0.08), 0.052, 0.058, hide, name="pastern"),
        ]
        hooves.append((x, y + 0.035))
    organic(parts, voxel=0.013, smooth=6, name="horse")
    hoof = m.flat("hoof", "#1f1711", 0.42)
    for x, y in hooves:
        lathe((x, y, 0.0), [(0.082, 0.0), (0.074, 0.05), (0.058, 0.09)], hoof, segments=16, name="hoof")
    # Feathering at the fetlocks.
    hair = [m.linear(kit.mane), m.linear(_shade(kit.mane, 1.4))]
    for x, y in hooves:
        strands([(x, y + 0.03, 0.15)], m.cards, hair, length=0.09, width=0.008, droop=1.6, direction=(0, 0.4, -1), count=14, seed=int(abs(y) * 100))
    for side in (-1, 1):
        limb((side * 0.055, -0.99, 2.08), (side * 0.07, -0.99, 2.24), 0.04, 0.006, hide, segments=8, name="ear")
        icosphere((side * 0.1, -1.13, 1.93), 0.026, m.flat("horse_eye", "#0d0806", 0.12), subdivisions=2, name="eye")
        icosphere((side * 0.06, -1.43, 1.63), 0.02, m.dark, subdivisions=1, name="nostril")
    roots = [Vector((0, -0.5, 1.68)).lerp(Vector((0, -0.97, 2.1)), i / 34) for i in range(35)]
    strands(roots, m.cards, hair, length=0.3, width=0.006, droop=1.5, direction=(0.25, 0.6, 0.1), count=18, seed=11)
    strands([(0, -1.0, 2.1)], m.cards, hair, length=0.2, width=0.012, droop=1.4, direction=(0, -1, 0.3), count=20, seed=12)
    strands([(0, 0.98, 1.36)], m.cards, hair, length=1.0, width=0.007, droop=1.2, direction=(0, 0.8, 0.2), count=260, seed=13, segments=7)

    metal = _metal(m, GOLD if kit.gilded else "#a59f92", 0.3)
    leather = _leather(m, "#2a190c")
    _barding(m, kit, metal)
    seat = 1.64
    _saddle(m, kit, leather, metal, seat)
    _bridle(m, kit, leather, metal)
    return seat


def _barding(m, kit, metal):
    plates = None
    if kit.armor:
        plates = _barding_material(m, kit.armor, kit.armor_color, kit.armor_metal, kit.gilded)
        # Crinet over the neck and a coat over the barrel down to the elbows.
        crinet = [(0, -0.6, 1.4, 0.3, 0.3), (0, -0.78, 1.7, 0.2, 0.22), (0, -0.94, 1.98, 0.15, 0.15)]
        for (x0, y0, z0, r0, _), (x1, y1, z1, r1, _) in zip(crinet, crinet[1:]):
            limb((x0, y0, z0), (x1, y1, z1), r0 + 0.02, r1 + 0.02, plates, segments=32, name="crinet")
        drape(plates, -0.86, 0.9, 0.78, offset=0.05, spread=1.04, fold=0.008, name="armor_coat")
        edge = _metal(m, GOLD if kit.gilded else kit.armor_color, 0.32) if kit.armor_metal else _leather(m, "#2a190c")
        drape(edge, -0.86, 0.9, 0.78, offset=0.056, spread=1.05, fold=0.008, band=(0.0, 0.035), name="armor_edge")
    if kit.caparison:
        cloth = _striped_cloth(m, kit.caparison, kit.caparison_stripe) if kit.caparison_stripe else _cloth(m, kit.caparison)
        # Over armour the cloth covers only the hindquarters, the classic half caparison.
        y0 = 0.05 if kit.armor else -0.84
        hem = 0.62
        offset = 0.09 if kit.armor else 0.05
        drape(cloth, y0, 1.0, hem, offset=offset, spread=1.08, dags=7, fold=0.04, name="caparison")
        if kit.caparison_trim:
            border = _border(m, kit.caparison_trim, GOLD if kit.gilded else _shade(kit.caparison_trim, 0.6), scale=55.0)
            drape(border, y0, 1.0, hem, offset=offset + 0.006, spread=1.085, fold=0.04, band=(0.0, 0.09), name="caparison_border")
        if kit.tassels:
            for point in _hem_points(y0 + 0.04, 0.94, hem, offset, 1.08, 7):
                _tassel(m, point, kit.tassels)
    if kit.chamfron:
        plate = _metal(m, GOLD if kit.gilded else kit.armor_color, 0.26)
        polygon_prism([Vector((-0.11, -1.08, 2.03)), Vector((0.11, -1.08, 2.03)), Vector((0.075, -1.42, 1.7)), Vector((-0.075, -1.42, 1.7))],
                      Vector((0, 0, 0)), Vector((0, -0.016, -0.016)), plate, name="chamfron")
        limb((0, -1.13, 1.98), (0, -1.38, 1.73), 0.025, 0.018, _metal(m, GOLD, 0.3), segments=8, name="chamfron_ridge")
    if kit.plume:
        feather = [m.linear(kit.plume), m.linear(_shade(kit.plume, 1.35))]
        icosphere((0, -1.03, 2.12), 0.03, _metal(m, GOLD, 0.3), subdivisions=2, name="plume_holder")
        strands([(0, -1.03, 2.14)], m.cards, feather, length=0.32, width=0.022, droop=0.9, direction=(0, 0.35, 1), count=26, seed=31, segments=5)
    if kit.tassels:
        # A great dyed tassel hung under the jaw.
        _tassel(m, Vector((0, -1.18, 1.68)), kit.tassels, length=0.2)
    if kit.phalerae or kit.armor:
        disc = _metal(m, GOLD, 0.3)
        for side in (-1, 0, 1):
            y = -0.86 + abs(side) * 0.1
            cylinder(Vector((side * 0.22, y, 1.2 - abs(side) * 0.02)), 0.055, -0.012, disc, axis="Y", segments=20, name="phalera")
            blob((side * 0.22, y - 0.016, 1.2 - abs(side) * 0.02), 0.024, disc, squash=0.8, name="phalera_boss")


def _saddle(m, kit, leather, metal, seat):
    if kit.blanket:
        cloth = _cloth(m, kit.blanket)
        drape(cloth, -0.36, 0.34, 1.02, offset=0.045 + (0.05 if kit.armor else 0.0), spread=1.02, fold=0.006, name="saddle_blanket")
        if kit.blanket_trim:
            border = _border(m, kit.blanket_trim, GOLD, scale=55.0)
            drape(border, -0.36, 0.34, 1.02, offset=0.052 + (0.05 if kit.armor else 0.0), spread=1.025, band=(0.0, 0.06), fold=0.006, name="blanket_border")
    lift = 0.05 if kit.armor else 0.0
    tube_y([(0, 0.3, seat - 0.04 + lift, 0.2, 0.09), (0, 0.18, seat - 0.08 + lift, 0.25, 0.14), (0, -0.14, seat - 0.08 + lift, 0.25, 0.13), (0, -0.26, seat - 0.02 + lift, 0.17, 0.1)], leather, name="saddle")
    # High pommel and cantle: a war saddle that holds the rider in at the charge.
    for y, h in ((-0.27, 0.1), (0.3, 0.12)):
        # A bow arching over the withers in front and a cantle behind the seat.
        arc = [Vector((math.cos(a) * 0.2, y, seat + lift - 0.06 + math.sin(a) * h)) for a in [math.pi * k / 8 for k in range(9)]]
        for p0, p1 in zip(arc, arc[1:]):
            limb(p0, p1, 0.035, 0.035, leather, segments=8, name="saddle_bow")
        limb(arc[3] + Vector((0, -0.012, 0.03)), arc[5] + Vector((0, -0.012, 0.03)), 0.014, 0.014, metal, segments=6, name="saddle_bow_rim")
    for side in (-1, 1):
        limb((side * 0.36, 0.03, 1.42), (side * 0.38, 0.03, 0.92), 0.02, 0.02, leather, segments=6, name="girth")
        limb((side * 0.3, -0.04, 1.55), (side * 0.5, -0.14, 0.9), 0.009, 0.009, leather, segments=5, name="stirrup_leather")
        lathe(Vector((side * 0.5, -0.14, 0.86)), [(0.06, 0.0), (0.06, 0.012)], metal, segments=12, name="stirrup")
    for side in (-1, 1):
        limb((side * 0.3, -0.6, 1.52), (0, -0.88, 1.34), 0.016, 0.016, leather, segments=6, name="breast_strap")
        limb((side * 0.32, 0.7, 1.5), (side * 0.38, 0.95, 1.05), 0.014, 0.014, leather, segments=6, name="crupper")


def _bridle(m, kit, leather, metal):
    for side in (-1, 1):
        limb((side * 0.08, -1.38, 1.66), (side * 0.12, -1.06, 1.88), 0.0095, 0.0095, leather, segments=5, name="cheek_strap")
        limb((side * 0.12, -1.06, 1.88), (side * 0.15, -0.46, 1.74), 0.008, 0.008, leather, segments=5, name="rein")
        icosphere((side * 0.085, -1.38, 1.66), 0.02, metal, subdivisions=1, name="bit")
        icosphere((side * 0.12, -1.06, 1.88), 0.018, metal, subdivisions=1, name="rosette")
    limb((-0.12, -1.1, 2.04), (0.12, -1.1, 2.04), 0.01, 0.01, leather, segments=5, name="browband")
    limb((-0.1, -1.32, 1.76), (0.1, -1.32, 1.76), 0.01, 0.01, leather, segments=5, name="noseband")
    limb((-0.13, -1.05, 1.86), (0.13, -1.05, 1.86), 0.009, 0.009, leather, segments=5, name="throatlatch")


def camel(m, kit: Barding):
    """Dromedary under a saddle on the hump, with bags and a fringed blanket; faces -Y."""
    coat = _mute(kit.coat, 0.75, 0.8)
    hide = _aged(m, f"camel_{kit.coat}", coat, _shade(coat, 0.66), 26.0, 1.0, 0.74, occlusion=0.66, grime=0.2, ground=0.0)
    parts = [
        tube_y([
            (0, 0.9, 1.36, 0.1, 0.11), (0, 0.72, 1.4, 0.3, 0.29), (0, 0.38, 1.44, 0.37, 0.36),
            (0, 0.02, 1.46, 0.37, 0.38), (0, -0.34, 1.38, 0.35, 0.36), (0, -0.6, 1.3, 0.22, 0.24),
        ], hide, segments=32, name="camel_body"),
        blob((0, 0.06, 1.8), 0.33, hide, squash=1.05, name="camel_hump"),
        limb((0, -0.56, 1.3), (0, -0.92, 1.2), 0.2, 0.12, hide, name="camel_neck_low"),
        limb((0, -0.92, 1.2), (0, -1.1, 1.72), 0.12, 0.085, hide, name="camel_neck_up"),
        blob((0, -1.14, 1.84), 0.11, hide, name="camel_skull"),
        limb((0, -1.14, 1.84), (0, -1.42, 1.76), 0.1, 0.075, hide, name="camel_face"),
        blob((0, -1.43, 1.74), 0.075, hide, squash=1.1, name="camel_lips"),
    ]
    legs = ((-1, -0.42), (1, -0.48), (-1, 0.62), (1, 0.56))
    feet = []
    for index, (side, y) in enumerate(legs):
        x = side * 0.21
        if index < 2:
            parts += [
                limb((x, y, 1.28), (x, y + 0.02, 0.66), 0.14, 0.062, hide, name="camel_upper"),
                blob((x, y + 0.01, 0.64), 0.08, hide, name="camel_knee"),
                limb((x, y + 0.01, 0.64), (x, y, 0.12), 0.058, 0.044, hide, name="camel_lower"),
            ]
        else:
            stifle, hock = Vector((x, y - 0.1, 0.92)), Vector((x, y + 0.1, 0.56))
            parts += [
                limb((x, y, 1.3), stifle, 0.2, 0.12, hide, name="camel_thigh"),
                limb(stifle, hock, 0.11, 0.06, hide, name="camel_gaskin"),
                blob(hock, 0.07, hide, name="camel_hock"),
                limb(hock, (x, y + 0.06, 0.12), 0.056, 0.044, hide, name="camel_lower"),
            ]
            y += 0.06
        feet.append((x, y))
    organic(parts, voxel=0.015, smooth=6, name="camel")
    pad = m.flat("camel_pad", "#2c2015", 0.8)
    for x, y in feet:
        lathe((x, y - 0.03, 0.0), [(0.1, 0.0), (0.094, 0.05), (0.056, 0.13)], pad, segments=16, name="camel_foot")
    for side in (-1, 1):
        limb((side * 0.065, -1.1, 1.93), (side * 0.08, -1.08, 2.01), 0.022, 0.006, hide, segments=6, name="camel_ear")
        icosphere((side * 0.09, -1.24, 1.88), 0.02, m.flat("camel_eye", "#120c08", 0.15), subdivisions=2, name="camel_eye")
    wool = [m.linear(_shade(kit.coat, 0.55)), m.linear(_shade(kit.coat, 0.72))]
    # Shaggy wool on the hump, the throat, the upper legs; and a tufted tail.
    rnd = random.Random(5)
    roots = []
    for k in range(160):
        a, r = rnd.uniform(0, math.tau), rnd.uniform(0, 0.3)
        roots.append((math.cos(a) * r * 0.9, 0.06 + math.sin(a) * r, 1.8 + 0.3 * math.sqrt(max(0.0, 1 - (r / 0.33) ** 2))))
    strands(roots, m.cards, wool, length=0.07, width=0.012, droop=1.4, direction=(0, 0, 1), count=2, seed=23)
    strands([(0, -0.66 - i * 0.025, 1.12 - i * 0.003) for i in range(18)], m.cards, wool, length=0.2, width=0.014, droop=1.6, direction=(0, 0.1, -1), count=5, seed=21)
    for side, y in legs:
        strands([(side * 0.24, y, 1.05 - k * 0.04) for k in range(5)], m.cards, wool, length=0.12, width=0.012, droop=1.5, direction=(side, 0, -0.6), count=4, seed=int(y * 100) + side)
    strands([(0, 0.96, 1.4)], m.cards, wool, length=0.7, width=0.013, droop=1.1, direction=(0, 0.6, -0.2), count=30, seed=22, segments=6)

    metal = _metal(m, GOLD if kit.gilded else "#a59f92", 0.3)
    leather = _leather(m, "#2e1c0e")
    seat = 2.08
    if kit.blanket:
        cloth = _striped_cloth(m, kit.blanket, kit.caparison_stripe) if kit.caparison_stripe else _cloth(m, kit.blanket)
        loft([(0, 0.06, 1.0, 0.44, 0.52), (0, 0.06, 1.5, 0.43, 0.5), (0, 0.06, 1.9, 0.34, 0.36), (0, 0.06, 2.06, 0.2, 0.18)], cloth, segments=48, pleats=20, depth=0.03, name="camel_blanket")
        if kit.blanket_trim:
            border = _border(m, kit.blanket_trim, GOLD, scale=55.0)
            loft([(0, 0.06, 0.99, 0.445, 0.525), (0, 0.06, 1.08, 0.442, 0.522)], border, segments=48, pleats=20, depth=0.03, name="camel_blanket_border")
        tassel = kit.tassels or kit.blanket_trim or kit.blanket
        for k in range(20):
            a = k / 20 * math.tau
            _tassel(m, Vector((math.cos(a) * 0.45, 0.06 + math.sin(a) * 0.53, 0.99)), tassel, length=0.08)
    tube_y([(0, 0.32, seat - 0.06, 0.2, 0.1), (0, 0.2, seat - 0.1, 0.26, 0.15), (0, -0.12, seat - 0.1, 0.26, 0.14), (0, -0.24, seat - 0.04, 0.18, 0.1)], leather, name="camel_saddle")
    for y, h in ((-0.25, 0.17), (0.32, 0.14)):
        cylinder(Vector((-0.17, y, seat - 0.04)), h, 0.34, _leather(m, "#4a2c14"), axis="X", segments=20, name="saddle_bow")
    # Saddlebags either side, and a rolled blanket behind.
    bag = _leather(m, "#5e3a1c")
    for side in (-1, 1):
        lathe(Vector((side * 0.5, 0.46, 1.42)), [(0.0, 0.0), (0.16, 0.02), (0.18, 0.22), (0.15, 0.36), (0.0, 0.38)], bag, segments=20, name="saddlebag")
        limb((side * 0.5, 0.46, 1.82), (side * 0.2, 0.42, 2.0), 0.012, 0.012, leather, segments=5, name="bag_strap")
        limb((side * 0.34, -0.04, 1.96), (side * 0.52, -0.16, 1.1), 0.009, 0.009, leather, segments=5, name="stirrup_leather")
        lathe(Vector((side * 0.52, -0.16, 1.06)), [(0.06, 0.0), (0.06, 0.012)], metal, segments=12, name="stirrup")
    cylinder(Vector((-0.3, 0.5, seat + 0.02)), 0.09, 0.6, _cloth(m, kit.blanket_trim or "#8a6a3e"), axis="X", segments=18, name="bedroll")
    # Halter, lead rope and a string of beads on the neck.
    for side in (-1, 1):
        limb((side * 0.08, -1.42, 1.76), (side * 0.12, -1.16, 1.9), 0.009, 0.009, leather, segments=5, name="halter")
        limb((side * 0.12, -1.16, 1.9), (side * 0.16, -0.48, 1.96), 0.007, 0.007, leather, segments=5, name="rein")
    limb((-0.1, -1.3, 1.8), (0.1, -1.3, 1.8), 0.01, 0.01, leather, segments=5, name="noseband")
    beads = _metal(m, GOLD, 0.3) if kit.gilded else _cloth(m, kit.tassels or "#1f6f7d")
    for k in range(16):
        a = k / 16 * math.tau
        icosphere((math.cos(a) * 0.14, -0.98 + math.sin(a) * 0.06, 1.42 + math.sin(a) * 0.1), 0.022, beads, subdivisions=1, name="bead")
    if kit.plume:
        feather = [m.linear(kit.plume), m.linear(_shade(kit.plume, 1.35))]
        strands([(0, -1.14, 1.96)], m.cards, feather, length=0.24, width=0.02, droop=0.9, direction=(0, 0.3, 1), count=20, seed=32, segments=5)
    return seat

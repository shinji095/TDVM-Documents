"""Soldiers and mounts. A figure is real anatomy merged into one continuous skin by voxel
remeshing, posed with two-bone IK, then dressed in kit chosen by a `Look`. That keeps
4 civs x 4 tiers x several unit lines to a small data table in civs/units.py.

Scale is real-world: 1 unit = 1 metre, ground at z = 0. Figures are modelled facing -Y; a
figure's right hand is on -X and left hand on +X. render_units.py turns the finished figure
toward the camera.
"""

import math
import random
from contextlib import contextmanager
from dataclasses import dataclass, field

import bmesh
import bpy
from mathutils import Matrix, Vector

from .geometry import _color_mesh, _new_object, block, box, cylinder, from_bmesh, icosphere, join_all, lathe, polygon_prism
from .materials import _new_material, _ramp, srgb, weather


# Set by render_people.py: close-up portraits get skin that lets light through and wet eyes.
# Sprites are seen too small for either to show, and both cost render time.
PORTRAIT = False


# ---- mesh helpers -----------------------------------------------------------

def limb(a, b, ra, rb, material, segments=14, name="limb"):
    """Tapered capsule between two points."""
    a, b = Vector(a), Vector(b)
    axis = (b - a).normalized()
    side = axis.orthogonal().normalized()
    other = axis.cross(side)
    length = (b - a).length
    stations = []
    for k in range(3):
        angle = (math.pi / 2) * k / 3
        stations.append((-ra * math.cos(angle), ra * math.sin(angle)))
    for k in range(3):
        angle = (math.pi / 2) * k / 3
        stations.append((length + rb * math.sin(angle), rb * math.cos(angle)))
    bm = bmesh.new()
    rings = []
    for along, radius in stations:
        center = a + axis * along
        rings.append([
            bm.verts.new(center + (side * math.cos(2 * math.pi * i / segments) + other * math.sin(2 * math.pi * i / segments)) * max(radius, 0.0005))
            for i in range(segments)
        ])
    for r0, r1 in zip(rings, rings[1:]):
        for i in range(segments):
            j = (i + 1) % segments
            bm.faces.new((r0[i], r0[j], r1[j], r1[i]))
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return from_bmesh(bm, name, material, 0.0, True)


def loft(rings, material, segments=28, name="loft", caps=True, pleats=0, depth=0.0):
    """Surface through elliptical rings (cx, cy, z, rx, ry) up Z. `pleats` ripples the outline
    by `depth`, growing toward the hem, for cloth that hangs in real folds."""
    bm = bmesh.new()
    loops = []
    count = len(rings)
    if pleats:
        segments = max(segments, pleats * 6)
    for index, (cx, cy, z, rx, ry) in enumerate(rings):
        loop = []
        for i in range(segments):
            angle = 2 * math.pi * i / segments
            ripple = 1.0
            if pleats:
                # Three out-of-step waves: real cloth gathers unevenly, a single sine reads as tin.
                fold = math.sin(angle * pleats) * 0.55 + math.sin(angle * pleats * 0.37 + 1.3) * 0.75 + math.sin(angle * pleats * 1.7 + 4.1) * 0.25
                ripple += fold * depth * (1 - index / max(count - 1, 1))
            loop.append(bm.verts.new((cx + math.cos(angle) * rx * ripple, cy + math.sin(angle) * ry * ripple, z)))
        loops.append(loop)
    for l0, l1 in zip(loops, loops[1:]):
        for i in range(segments):
            j = (i + 1) % segments
            bm.faces.new((l0[i], l0[j], l1[j], l1[i]))
    if caps:
        bm.faces.new(list(reversed(loops[0])))
        bm.faces.new(loops[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return from_bmesh(bm, name, material, 0.0, True)


def tube_y(rings, material, segments=24, name="tube"):
    """Surface through elliptical rings (cx, y, cz, rx, rz) along Y: animal bodies."""
    bm = bmesh.new()
    loops = []
    for cx, y, cz, rx, rz in rings:
        loops.append([bm.verts.new((cx + math.cos(2 * math.pi * i / segments) * rx, y, cz + math.sin(2 * math.pi * i / segments) * rz)) for i in range(segments)])
    for l0, l1 in zip(loops, loops[1:]):
        for i in range(segments):
            j = (i + 1) % segments
            bm.faces.new((l0[i], l0[j], l1[j], l1[i]))
    bm.faces.new(list(reversed(loops[0])))
    bm.faces.new(loops[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return from_bmesh(bm, name, material, 0.0, True)


def _catmull(a, b, c, d, t):
    return 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t)


def bumps_at(bumps, x, z):
    """Height of a set of soft Gaussians (x0, z0, width, height, amount) at a point."""
    total = 0.0
    for x0, z0, sx, sz, amount in bumps:
        dx, dz = (x - x0) / sx, (z - z0) / sz
        if dx * dx + dz * dz < 12:
            total += amount * math.exp(-(dx * dx + dz * dz))
    return total


def sculpted(rings, bumps, material, nz=90, nt=128, name="sculpted", tint=None):
    """Smooth surface through elliptical rings (cy, z, rx, ry), pressed in and out on its -Y face
    by `bumps`. Unlike fused primitives this can go concave, which is what eye sockets, cheek
    hollows and a sternum need. `tint(x, z)` paints an RGB colour attribute named "tone"."""
    verts, faces, tones = [], [], []
    last = len(rings) - 1
    for i in range(nz):
        u = i / (nz - 1) * last
        k = min(int(u), last - 1)
        t = u - k
        p0, p1, p2, p3 = rings[max(k - 1, 0)], rings[k], rings[k + 1], rings[min(k + 2, last)]
        cy, z, rx, ry = (_catmull(p0[n], p1[n], p2[n], p3[n], t) for n in range(4))
        rx, ry = max(rx, 0.0005), max(ry, 0.0005)
        for j in range(nt):
            angle = 2 * math.pi * j / nt
            x = math.cos(angle) * rx
            front = max(0.0, min(1.0, -math.sin(angle) / 0.45))
            front = front * front * (3 - 2 * front)
            y = cy + math.sin(angle) * ry - bumps_at(bumps, x, z) * front
            verts.append((x, y, z))
            if tint:
                tones.append(tint(x, z) if front > 0 else tint(9, z))
    for i in range(nz - 1):
        for j in range(nt):
            n = (j + 1) % nt
            faces.append((i * nt + j, i * nt + n, (i + 1) * nt + n, (i + 1) * nt + j))
    faces.append(tuple(reversed(range(nt))))
    faces.append(tuple((nz - 1) * nt + j for j in range(nt)))
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    mesh.polygons.foreach_set("use_smooth", [True] * len(mesh.polygons))
    if tint:
        layer = mesh.color_attributes.new("tone", "FLOAT_COLOR", "POINT")
        for index, tone in enumerate(tones):
            layer.data[index].color = (*tone, 1.0)
    mesh.update()
    return _new_object(mesh, name, material)


# The face, in head space: x across, z up from eye level, all pressed along -Y.
FACE_RINGS = [
    (-0.055, -0.128, 0.012, 0.012), (-0.055, -0.118, 0.036, 0.036), (-0.045, -0.1, 0.053, 0.05), (-0.034, -0.075, 0.067, 0.062),
    (-0.024, -0.04, 0.079, 0.074), (-0.012, 0.0, 0.088, 0.085), (-0.002, 0.04, 0.094, 0.096), (0.006, 0.08, 0.092, 0.1),
    (0.012, 0.115, 0.072, 0.085), (0.016, 0.14, 0.04, 0.05), (0.016, 0.152, 0.006, 0.008),
]
FACE_BUMPS = [
    # Brow ridge and the crease between the brows.
    (-0.044, 0.038, 0.036, 0.012, 0.0085), (0.044, 0.038, 0.036, 0.012, 0.0085), (0.0, 0.032, 0.014, 0.012, 0.0045),
    (-0.009, 0.03, 0.004, 0.01, -0.0022), (0.009, 0.03, 0.004, 0.01, -0.0022),
    # Eye sockets, deep at the inner corner.
    (-0.036, 0.009, 0.027, 0.016, -0.0145), (0.036, 0.009, 0.027, 0.016, -0.0145), (-0.018, 0.012, 0.009, 0.012, -0.006), (0.018, 0.012, 0.009, 0.012, -0.006),
    # Upper lid fold and bag under the eye.
    (-0.036, 0.0165, 0.018, 0.0036, 0.0034), (0.036, 0.0165, 0.018, 0.0036, 0.0034), (-0.037, -0.006, 0.016, 0.003, 0.0022), (0.037, -0.006, 0.016, 0.003, 0.0022),
    # Nose: bridge rising into the tip, wings, and the dents below.
    (0.0, 0.015, 0.0085, 0.014, 0.0095), (0.0, -0.007, 0.0092, 0.016, 0.019), (0.0, -0.03, 0.0105, 0.012, 0.024),
    (-0.0135, -0.037, 0.0062, 0.0062, 0.0085), (0.0135, -0.037, 0.0062, 0.0062, 0.0085),
    (-0.0065, -0.0445, 0.0042, 0.0028, -0.0075), (0.0065, -0.0445, 0.0042, 0.0028, -0.0075), (0.0, -0.0465, 0.009, 0.0032, -0.0035),
    # Philtrum, lips, the line between them and the dents at the corners.
    (0.0, -0.056, 0.0034, 0.006, -0.0016), (-0.008, -0.064, 0.012, 0.0042, 0.0058), (0.008, -0.064, 0.012, 0.0042, 0.0058),
    (0.0, -0.078, 0.017, 0.0062, 0.0072), (0.0, -0.0705, 0.027, 0.0014, -0.0048), (-0.03, -0.071, 0.005, 0.005, -0.0036), (0.03, -0.071, 0.005, 0.005, -0.0036),
    # Hollow under the lip, then a square chin.
    (0.0, -0.09, 0.016, 0.0052, -0.0048), (0.0, -0.105, 0.021, 0.011, 0.0105),
    # Cheekbones over gaunt cheeks, folds from nose to mouth: years outdoors.
    (-0.06, -0.012, 0.022, 0.012, 0.0072), (0.06, -0.012, 0.022, 0.012, 0.0072), (-0.054, -0.052, 0.019, 0.02, -0.0075), (0.054, -0.052, 0.019, 0.02, -0.0075),
    (-0.022, -0.052, 0.0034, 0.009, -0.0022), (0.022, -0.052, 0.0034, 0.009, -0.0022), (-0.031, -0.065, 0.0034, 0.009, -0.0018), (0.031, -0.065, 0.0034, 0.009, -0.0018),
    # Square jaw corners.
    (-0.056, -0.09, 0.018, 0.014, 0.006), (0.056, -0.09, 0.018, 0.014, 0.006),
    # Almond eye openings: the eyeball behind shows only through these.
    (-0.036, 0.0085, 0.0145, 0.0048, -0.0062), (0.036, 0.0085, 0.0145, 0.0048, -0.0062),
]


def face_front(x, z, bumps):
    """Y of the face surface at (x, z) under a given set of bumps."""
    rings = FACE_RINGS
    for a, b in zip(rings, rings[1:]):
        if a[1] <= z <= b[1]:
            t = (z - a[1]) / (b[1] - a[1])
            cy = a[0] + (b[0] - a[0]) * t
            rx = a[2] + (b[2] - a[2]) * t
            ry = a[3] + (b[3] - a[3]) * t
            return cy - ry * math.sqrt(max(0.0, 1 - (x / rx) ** 2)) - bumps_at(bumps, x, z)
    raise ValueError(z)


def face_tone(x, z):
    """Painted-on colour: red lips, flushed nose and cheeks, stubble, shadowed sockets."""
    r, g, b = 1.0, 1.0, 1.0
    ax = abs(x)
    near = lambda x0, z0, sx, sz: math.exp(-(((ax - x0) / sx) ** 2 + ((z - z0) / sz) ** 2))
    lips = math.exp(-((x / 0.027) ** 2 + ((z + 0.071) / 0.0125) ** 2))
    flush = near(0.052, -0.022, 0.03, 0.022) * 0.14 + math.exp(-((x / 0.017) ** 2 + ((z + 0.028) / 0.016) ** 2)) * 0.13
    r *= 1.0 + flush * 0.3
    g *= 1.0 - flush
    b *= 1.0 - flush * 1.1
    r *= 1.0 - lips * 0.12
    g *= 1.0 - lips * 0.42
    b *= 1.0 - lips * 0.4
    socket = near(0.036, 0.009, 0.024, 0.014) * 0.38
    # Shaved beard shadow: jaw and upper lip, stopping short of the cheekbones and the lips.
    stubble = max(0.0, min(1.0, (-0.04 - z) / 0.022)) * (1 - lips) * 0.48
    stubble = max(stubble, math.exp(-((x / 0.024) ** 2 + ((z + 0.054) / 0.006) ** 2)) * 0.36)
    # Weathered skin: darker and warmer at the temples and under the cheekbones.
    socket = socket + near(0.07, 0.0, 0.02, 0.05) * 0.12 + near(0.05, -0.05, 0.02, 0.02) * 0.1
    shade = (1 - socket) * (1 - stubble)
    return (r * shade, g * shade, b * shade)


def curtain(center, profile, material, opening=70, segments=36, name="curtain"):
    """A lathe left open at the front by `opening` degrees either side of -Y: neck guards and mail
    that hang around a face instead of sealing it in. `profile` is (radius, height) pairs."""
    cx, cy, cz = center
    span = 2 * math.pi - 2 * math.radians(opening)
    start = -math.pi / 2 + math.radians(opening)
    bm = bmesh.new()
    rows = [[bm.verts.new((cx + math.cos(start + span * j / segments) * r, cy + math.sin(start + span * j / segments) * r, cz + h)) for j in range(segments + 1)] for r, h in profile]
    for a, b in zip(rows, rows[1:]):
        for j in range(segments):
            bm.faces.new((a[j], a[j + 1], b[j + 1], b[j]))
    obj = from_bmesh(bm, name, material, 0.0, True)
    obj.modifiers.new("thick", "SOLIDIFY").thickness = 0.008
    return obj


def blob(center, radius, material, squash=1.0, name="blob"):
    return icosphere(center, radius, material, subdivisions=3, squash=squash, name=name)


def organic(parts, voxel, smooth=8, name="organic"):
    """Fuses overlapping primitives into one seamless skin. Visible seams at shoulders, hips
    and knees are what made the earlier figures read as jointed wooden dolls."""
    merged = join_all(list(parts), name)
    remesh = merged.modifiers.new("fuse", "REMESH")
    remesh.mode = "VOXEL"
    remesh.voxel_size = voxel
    remesh.use_smooth_shade = True
    relax = merged.modifiers.new("relax", "LAPLACIANSMOOTH")
    relax.lambda_factor = 0.6
    relax.iterations = smooth
    relax.use_volume_preserve = True
    return merged


@contextmanager
def transformed(matrix):
    """Everything built inside the block is moved by `matrix` when it exits."""
    before = set(bpy.data.objects)
    yield
    for obj in set(bpy.data.objects) - before:
        obj.matrix_world = matrix @ obj.matrix_world


def strands(root_points, material, colors, length=0.2, width=0.008, droop=0.6, direction=(0, 0, 1), count=3, seed=1, segments=4):
    """Hair: a thin curved ribbon per strand for crests, plumes, manes and tails."""
    rng = random.Random(seed)
    direction = Vector(direction).normalized()

    def build(add_face):
        for root in root_points:
            for _ in range(count):
                pick = rng.choice(colors)
                shade = rng.uniform(0.72, 1.15)
                color = (pick[0] * shade, pick[1] * shade, pick[2] * shade, 1.0)
                start = Vector(root) + Vector((rng.uniform(-1, 1), rng.uniform(-1, 1), rng.uniform(-1, 1))) * width * 1.5
                heading = (direction + Vector((rng.gauss(0, 0.16), rng.gauss(0, 0.16), rng.gauss(0, 0.1)))).normalized()
                side = heading.orthogonal().normalized()
                step = length * rng.uniform(0.72, 1.15) / segments
                previous = start
                half = width * rng.uniform(0.7, 1.2)
                for k in range(segments):
                    heading = (heading + Vector((0, 0, -droop / segments))).normalized()
                    point = previous + heading * step
                    taper = half * (1 - (k + 1) / (segments + 1))
                    taper_prev = half * (1 - k / (segments + 1))
                    add_face((previous - side * taper_prev, previous + side * taper_prev, point + side * taper, point - side * taper), color)
                    previous = point

    return _color_mesh("strands", material, build)


def two_bone(start, end, upper, lower, pole):
    """Elbow or knee position for a limb reaching from `start` to `end`."""
    start, end = Vector(start), Vector(end)
    reach = end - start
    distance = min(reach.length, (upper + lower) * 0.999)
    axis = reach.normalized()
    along = (upper ** 2 - lower ** 2 + distance ** 2) / (2 * distance)
    height = math.sqrt(max(upper ** 2 - along ** 2, 0.0))
    bend = (Vector(pole) - axis * Vector(pole).dot(axis)).normalized()
    return start + axis * along + bend * height


# ---- what a soldier wears ----------------------------------------------------

@dataclass
class Look:
    """Everything that distinguishes one soldier from another."""

    skin: str = "#c99a72"
    hair: str = "#2a1c12"
    tunic: str = "#8c1a17"
    trim: str = ""  # hem and belt accent
    garment: str = "tunic"  # tunic | kilt | robe
    trousers: str = ""
    armor: str = ""  # leather | mail | segmented | scale | lamellar | muscle
    armor_color: str = "#6e685e"
    armor_metal: bool = False
    pauldrons: bool = False
    pteruges: str = ""  # hanging waist strips
    greaves: bool = False
    bracers: bool = False
    boots: str = "#3d2a18"
    collar: str = ""  # Egyptian broad collar colour
    helmet: str = ""  # see Figure._helmet
    helmet_color: str = "#8a8378"
    helmet_metal: bool = True
    crest: str = ""  # crest or plume colour
    cape: str = ""
    shield: str = ""  # scutum | round | hide | rect
    shield_color: str = "#8c1a17"
    shield_trim: str = "#c9962f"
    shield_motif: str = ""  # a painted rosette on a round shield, in this colour
    weapon: str = "sword"  # sword | axe | khopesh | dao | spear | pike | halberd | bow | crossbow | repeater | trident
    weapon_metal: str = "#8e8a80"
    gilded: bool = False
    extras: dict = field(default_factory=dict)


GOLD = "#a88a4c"  # old gilding over bronze, never bright yellow


def _shade(color, factor):
    value = color.lstrip("#")
    return "#%02x%02x%02x" % tuple(min(255, int(int(value[i:i + 2], 16) * factor)) for i in (0, 2, 4))


def _mute(color, saturation=0.62, value=0.82):
    """Natural dyes, sun and dirt: nothing on a campaigning soldier is a clean, pure colour.
    Saturated fills are the single strongest cue that a figure is a toy or a cartoon."""
    value_hex = color.lstrip("#")
    r, g, b = (int(value_hex[i:i + 2], 16) / 255 for i in (0, 2, 4))
    grey = 0.3 * r + 0.59 * g + 0.11 * b
    channels = [(grey + (c - grey) * saturation) * value for c in (r, g, b)]
    return "#%02x%02x%02x" % tuple(min(255, int(c * 255)) for c in channels)


def _aged(m, name, color, dark, scale, bump, rough, metallic=0.0, occlusion=0.72, grime=0.4, ground=0.35, scratch=1.0, spread=0.34):
    """Shared worn-surface shader: colour drifts in patches, crevices fill with dirt and
    roughness varies, so light breaks up instead of sliding off like it does on plastic."""

    def build(key):
        mat, bsdf = _new_material(key)
        nodes, links = mat.node_tree.nodes, mat.node_tree.links
        coord = nodes.new("ShaderNodeTexCoord")

        def noise(size, detail=8.0, stretch=None):
            node = nodes.new("ShaderNodeTexNoise")
            node.inputs["Scale"].default_value = size
            node.inputs["Detail"].default_value = detail
            node.inputs["Roughness"].default_value = 0.62
            if stretch:
                mapping = nodes.new("ShaderNodeMapping")
                mapping.inputs["Scale"].default_value = stretch
                links.new(coord.outputs["Object"], mapping.inputs["Vector"])
                links.new(mapping.outputs["Vector"], node.inputs["Vector"])
            else:
                links.new(coord.outputs["Object"], node.inputs["Vector"])
            return node.outputs["Fac"]

        tone = _ramp(nodes, links, noise(scale), 0.34, 0.66, srgb(dark), srgb(color))
        aged = weather(mat, tone, occlusion=occlusion, grime=grime, ground=ground)
        links.new(aged, bsdf.inputs["Base Color"])

        lo = nodes.new("ShaderNodeMapRange")
        lo.inputs["To Min"].default_value = rough
        lo.inputs["To Max"].default_value = min(1.0, rough + spread)
        links.new(noise(scale * 0.7), lo.inputs["Value"])
        links.new(lo.outputs["Result"], bsdf.inputs["Roughness"])
        bsdf.inputs["Metallic"].default_value = metallic

        relief = nodes.new("ShaderNodeMath")
        relief.operation = "MULTIPLY_ADD"
        links.new(noise(scale * 2.6, 6.0), relief.inputs[0])
        relief.inputs[1].default_value = 0.6
        # Long fine marks: scratches on metal, weave and stretch in cloth and hide.
        marks = nodes.new("ShaderNodeMath")
        marks.operation = "MULTIPLY"
        links.new(noise(1.0, 4.0, (260.0, 18.0, 18.0)), marks.inputs[0])
        marks.inputs[1].default_value = scratch
        links.new(marks.outputs[0], relief.inputs[2])
        height = nodes.new("ShaderNodeBump")
        height.inputs["Strength"].default_value = bump
        height.inputs["Distance"].default_value = 0.01
        links.new(relief.outputs[0], height.inputs["Height"])
        links.new(height.outputs["Normal"], bsdf.inputs["Normal"])
        return mat

    return m._cached(name, build)


def _cloth(m, color):
    tint = _mute(color)
    return _aged(m, f"cloth_{color}", tint, _shade(tint, 0.76), 16.0, 0.3, 0.82, scratch=0.28, grime=0.28, ground=0.2)


def _skin(m, color):
    """Weathered flesh: redder and darker in patches, no gloss, a little translucency."""

    def build(key):
        mat, bsdf = _new_material(key)
        nodes, links = mat.node_tree.nodes, mat.node_tree.links
        tint = _mute(color, 0.9, 0.74)
        coord = nodes.new("ShaderNodeTexCoord")
        patch = nodes.new("ShaderNodeTexNoise")
        patch.inputs["Scale"].default_value = 7.0
        patch.inputs["Detail"].default_value = 4.0
        links.new(coord.outputs["Object"], patch.inputs["Vector"])
        tone = _ramp(nodes, links, patch.outputs["Fac"], 0.36, 0.64, srgb(_shade(tint, 0.9)), srgb(tint))
        links.new(weather(mat, tone, occlusion=0.68), bsdf.inputs["Base Color"])
        bsdf.inputs["Roughness"].default_value = 0.56
        pores = nodes.new("ShaderNodeTexNoise")
        pores.inputs["Scale"].default_value = 420.0
        pores.inputs["Detail"].default_value = 3.0
        links.new(coord.outputs["Object"], pores.inputs["Vector"])
        relief = nodes.new("ShaderNodeBump")
        relief.inputs["Strength"].default_value = 0.14
        relief.inputs["Distance"].default_value = 0.002
        links.new(pores.outputs["Fac"], relief.inputs["Height"])
        links.new(relief.outputs["Normal"], bsdf.inputs["Normal"])
        bsdf.inputs["Subsurface Weight"].default_value = 0.14
        bsdf.inputs["Subsurface Radius"].default_value = (0.03, 0.012, 0.008)
        bsdf.inputs["Subsurface Scale"].default_value = 0.5
        if PORTRAIT:
            # Real skin up close: light scatters well into it (reddest deepest), the surface is
            # oilier on the nose and brow than the cheeks, and fine down catches grazing light.
            bsdf.inputs["Subsurface Weight"].default_value = 0.22
            bsdf.inputs["Subsurface Radius"].default_value = (1.0, 0.36, 0.2)
            bsdf.inputs["Subsurface Scale"].default_value = 0.006
            oil = nodes.new("ShaderNodeTexNoise")
            oil.inputs["Scale"].default_value = 26.0
            oil.inputs["Detail"].default_value = 6.0
            links.new(coord.outputs["Object"], oil.inputs["Vector"])
            shine = nodes.new("ShaderNodeMapRange")
            shine.inputs["To Min"].default_value = 0.36
            shine.inputs["To Max"].default_value = 0.62
            links.new(oil.outputs["Fac"], shine.inputs["Value"])
            links.new(shine.outputs["Result"], bsdf.inputs["Roughness"])
            bsdf.inputs["Specular IOR Level"].default_value = 0.42
            bsdf.inputs["Sheen Weight"].default_value = 0.12
            bsdf.inputs["Sheen Roughness"].default_value = 0.45
            # Fine creases and weathering on top of the pores, and blotchier colour: sun, wind, scars.
            creases = nodes.new("ShaderNodeTexWave")
            creases.inputs["Scale"].default_value = 150.0
            creases.inputs["Distortion"].default_value = 22.0
            creases.inputs["Detail"].default_value = 6.0
            links.new(coord.outputs["Object"], creases.inputs["Vector"])
            both = nodes.new("ShaderNodeMath")
            both.operation = "MULTIPLY_ADD"
            both.inputs[1].default_value = 0.1
            links.new(creases.outputs["Fac"], both.inputs[0])
            links.new(pores.outputs["Fac"], both.inputs[2])
            links.new(both.outputs[0], relief.inputs["Height"])
            relief.inputs["Strength"].default_value = 0.2
            patch.inputs["Scale"].default_value = 11.0
        return mat

    return m._cached(f"skin_{color}", build)


def _face_skin(m, color):
    """The body's skin, multiplied by the colour painted onto the face mesh."""

    def build(key):
        mat = _skin(m, color).copy()
        mat.name = key
        nodes, links = mat.node_tree.nodes, mat.node_tree.links
        bsdf = nodes["Principled BSDF"]
        tone = nodes.new("ShaderNodeVertexColor")
        tone.layer_name = "tone"
        mix = nodes.new("ShaderNodeMix")
        mix.data_type = "RGBA"
        mix.blend_type = "MULTIPLY"
        mix.inputs[0].default_value = 1.0
        source = bsdf.inputs["Base Color"].links[0].from_socket
        links.new(source, mix.inputs[6])
        links.new(tone.outputs["Color"], mix.inputs[7])
        links.new(mix.outputs[2], bsdf.inputs["Base Color"])
        return mat

    return m._cached(f"face_skin_{color}", build)


def _cornea(m):
    def build(key):
        mat, bsdf = _new_material(key)
        bsdf.inputs["Base Color"].default_value = (1, 1, 1, 1)
        bsdf.inputs["Roughness"].default_value = 0.02
        bsdf.inputs["IOR"].default_value = 1.376
        bsdf.inputs["Transmission Weight"].default_value = 1.0
        return mat

    return m._cached("cornea", build)


def _metal(m, color, rough=0.3):
    """Campaign-worn metal: soft tarnish and scratches, dirt only in the seams. Keep the patch
    contrast low; hard blotches break up under the paint filter and read as a mosaic."""
    tint = _mute(color, 0.78, 0.94)
    return _aged(m, f"metal_{color}_{rough}", tint, _shade(tint, 0.78), 6.0, 0.22, max(rough, 0.22), metallic=0.95, occlusion=0.78, grime=0.16, ground=0.0, scratch=0.12, spread=0.16)


def _leather(m, color="#3a2412"):
    tint = _mute(color, 0.8, 0.9)
    return _aged(m, f"leather_{color}", tint, _shade(tint, 0.55), 30.0, 0.8, 0.56)


def _painted(m, color):
    """Painted board: faded, dirty, chipped back to the wood along random patches."""

    def build(key):
        mat, bsdf = _new_material(key)
        nodes, links = mat.node_tree.nodes, mat.node_tree.links
        tint = _mute(color, 0.55, 0.78)
        coord = nodes.new("ShaderNodeTexCoord")
        fade = nodes.new("ShaderNodeTexNoise")
        fade.inputs["Scale"].default_value = 9.0
        fade.inputs["Detail"].default_value = 8.0
        links.new(coord.outputs["Object"], fade.inputs["Vector"])
        paint = _ramp(nodes, links, fade.outputs["Fac"], 0.3, 0.7, srgb(_shade(tint, 0.62)), srgb(tint))
        chips = nodes.new("ShaderNodeTexNoise")
        chips.inputs["Scale"].default_value = 48.0
        chips.inputs["Detail"].default_value = 10.0
        chips.inputs["Roughness"].default_value = 0.7
        links.new(coord.outputs["Object"], chips.inputs["Vector"])
        chipped = _ramp(nodes, links, chips.outputs["Fac"], 0.63, 0.67, (0, 0, 0, 1), (1, 1, 1, 1))
        mix = nodes.new("ShaderNodeMixRGB")
        links.new(chipped, mix.inputs["Fac"])
        links.new(paint, mix.inputs[1])
        mix.inputs[2].default_value = srgb("#4c3a26")
        links.new(weather(mat, mix.outputs["Color"], occlusion=0.7, grime=0.45), bsdf.inputs["Base Color"])
        bsdf.inputs["Roughness"].default_value = 0.72
        return mat

    return m._cached(f"painted_{color}", build)


def _border(m, color_a, color_b, scale=70.0):
    """Woven hem: a small repeating check, the geometry of a meander at this size."""

    def build(key):
        mat, bsdf = _new_material(key)
        nodes, links = mat.node_tree.nodes, mat.node_tree.links
        coord = nodes.new("ShaderNodeTexCoord")
        check = nodes.new("ShaderNodeTexChecker")
        check.inputs["Scale"].default_value = scale
        check.inputs["Color1"].default_value = srgb(_mute(color_a, 0.8, 0.9))
        check.inputs["Color2"].default_value = srgb(_mute(color_b, 0.8, 0.9))
        links.new(coord.outputs["Object"], check.inputs["Vector"])
        links.new(weather(mat, check.outputs["Color"], occlusion=0.75, grime=0.2), bsdf.inputs["Base Color"])
        bsdf.inputs["Roughness"].default_value = 0.7
        return mat

    return m._cached(f"border_{color_a}_{color_b}_{scale}", build)


def _armor_material(m, look):
    if look.armor in ("mail", "scale", "lamellar"):
        rows = {"mail": 170.0, "scale": 70.0, "lamellar": 52.0}[look.armor]
        aspect = {"mail": 1.0, "scale": 0.8, "lamellar": 0.42}[look.armor]
        tint = _mute(look.armor_color, 0.72, 0.78)
        material = m._brick(f"armor_{look.armor}_{look.armor_color}", tint, _shade(tint, 0.76), _shade(tint, 0.25), rows=rows, aspect=aspect, mortar=0.13, bump=1.2, occlusion=0.72)
        if look.armor_metal:
            bsdf = material.node_tree.nodes["Principled BSDF"]
            bsdf.inputs["Metallic"].default_value = 0.82
            bsdf.inputs["Roughness"].default_value = 0.48
        return material
    if look.armor_metal:
        return _metal(m, look.armor_color)
    return _leather(m, look.armor_color)


def _trim_metal(m, look):
    return _metal(m, GOLD if look.gilded else look.armor_color)


# ---- poses --------------------------------------------------------------------
# Hands and feet in figure space; twist turns the shoulders, lean tips them forward.

POSES = {
    # Soldiers at the ready, not heroes mid-leap: weight settled, weapon low, shield in close.
    "melee": {"twist": 10, "lean": 3, "head": -6, "right": (-0.34, -0.26, 1.03), "left": (0.33, -0.24, 1.08), "tilt": 20, "splay": 24,
              "feet": ((-0.15, 0.1, 0.0), (0.13, -0.14, 0.0))},
    "pole": {"twist": 6, "lean": 2, "head": -3, "right": (-0.3, -0.2, 1.12), "left": (0.34, -0.2, 1.08), "tilt": 4,
             "feet": ((-0.14, 0.06, 0.0), (0.12, -0.1, 0.0))},
    "crossbow": {"twist": 24, "lean": 4, "head": -20, "right": (-0.06, -0.36, 1.38), "left": (0.14, -0.68, 1.31), "tilt": 0,
                 "feet": ((-0.17, 0.12, 0.0), (0.14, -0.14, 0.0))},
    "bow": {"twist": 52, "lean": 2, "head": -44, "right": (0.04, -0.14, 1.46), "left": (0.05, -0.68, 1.44), "tilt": 0,
            "feet": ((-0.16, 0.14, 0.0), (0.17, -0.1, 0.0))},
}


def _pose_for(look):
    if look.weapon in ("spear", "pike", "halberd", "trident"):
        return POSES["pole"]
    if look.weapon in ("crossbow", "repeater"):
        return POSES["crossbow"]
    if look.weapon == "bow":
        return POSES["bow"]
    return POSES["melee"]


class Figure:
    """One soldier being assembled. `flesh` collects skin parts to fuse at the end."""

    def __init__(self, m, look, offset=(0, 0, 0)):
        self.m = m
        self.look = look
        self.pose = _pose_for(look)
        self.flesh = []
        self.fine = []  # hands and toes: fine grain, light smoothing, fingers stay apart
        self.offset = Vector(offset)
        pivot = Vector((0, 0, 0.95))
        self.torso = (
            Matrix.Translation(self.offset)
            @ Matrix.Translation(pivot)
            @ Matrix.Rotation(math.radians(-self.pose["twist"]), 4, "Z")
            @ Matrix.Rotation(math.radians(self.pose["lean"]), 4, "X")
            @ Matrix.Translation(-pivot)
        )
        neck = Vector((0, -0.012, 1.5))
        self.head = self.torso @ Matrix.Translation(neck) @ Matrix.Rotation(math.radians(-self.pose["head"]), 4, "Z") @ Matrix.Scale(1.1, 4) @ Matrix.Translation(-neck)
        self.skin = _skin(m, look.skin)

    def world(self, point):
        return self.offset + Vector(point)

    # -- anatomy -----------------------------------------------------------

    def legs(self):
        look, m = self.look, self.m
        trousers = _cloth(m, look.trousers) if look.trousers else None
        for index, side in enumerate((-1, 1)):
            foot = Vector(self.pose["feet"][index])
            hip = self.torso @ Vector((side * 0.095, 0, 0.93))
            ankle = self.offset + foot + Vector((0, 0, 0.09))
            knee = two_bone(hip, ankle, 0.45, 0.43, (side * 0.3, -1, 0))
            self._leg_parts(hip, knee, ankle, foot, trousers)

    def seated_legs(self):
        look, m = self.look, self.m
        trousers = _cloth(m, look.trousers) if look.trousers else None
        for side in (-1, 1):
            hip = self.torso @ Vector((side * 0.095, 0, 0.93))
            knee = hip + Vector((side * 0.27, -0.26, -0.3))
            ankle = knee + Vector((side * -0.02, 0.1, -0.42))
            foot = ankle - Vector((0, 0, 0.09)) - self.offset
            self._leg_parts(hip, knee, ankle, foot, trousers)

    def _leg_parts(self, hip, knee, ankle, foot, trousers):
        look, m = self.look, self.m
        skin = self.skin
        back = Vector((0, 1, 0))
        out = Vector((1 if hip.x > self.torso.translation.x else -1, 0, 0))
        thigh_mid = hip.lerp(knee, 0.45)
        shin_mid = knee.lerp(ankle, 0.3)
        self.flesh.extend([
            limb(hip, knee, 0.086, 0.05, skin, name="thigh"),
            # Rectus and vastus up the front, hamstrings behind, so the thigh isn't a tube.
            limb(hip.lerp(knee, 0.2) - back * 0.03, hip.lerp(knee, 0.82) - back * 0.024, 0.052, 0.034, skin, name="quad"),
            limb(thigh_mid + out * 0.03 - back * 0.012, hip.lerp(knee, 0.88) + out * 0.022 - back * 0.012, 0.042, 0.026, skin, name="vastus"),
            limb(hip.lerp(knee, 0.2) + back * 0.04, hip.lerp(knee, 0.85) + back * 0.026, 0.05, 0.026, skin, name="hamstring"),
            # Knee: cap and tendon on a narrower joint.
            blob(knee - back * 0.026, 0.03, skin, squash=1.15, name="patella"),
            limb(knee - back * 0.026, knee.lerp(ankle, 0.14) - back * 0.024, 0.016, 0.012, skin, segments=8, name="patellar_tendon"),
            # Shin bone in front, the two heads of the calf bulging behind it.
            limb(knee, ankle, 0.044, 0.028, skin, name="shin"),
            limb(knee.lerp(ankle, 0.08) + back * 0.024 + out * 0.016, shin_mid.lerp(ankle, 0.3) + back * 0.02 + out * 0.012, 0.032, 0.022, skin, segments=10, name="calf_outer"),
            limb(knee.lerp(ankle, 0.08) + back * 0.026 - out * 0.016, shin_mid.lerp(ankle, 0.4) + back * 0.022 - out * 0.014, 0.034, 0.022, skin, segments=10, name="calf_inner"),
            limb(shin_mid.lerp(ankle, 0.5) + back * 0.022, ankle + back * 0.024, 0.016, 0.012, skin, segments=8, name="achilles"),
            blob(ankle + out * 0.03, 0.014, skin, name="ankle_bone"),
            blob(ankle - out * 0.03, 0.014, skin, name="ankle_bone"),
        ])
        if trousers:
            limb(hip, knee, 0.102, 0.072, trousers, name="trouser_thigh")
            limb(knee, ankle, 0.074, 0.048, trousers, name="trouser_shin")
            limb(thigh_mid + out * 0.02, thigh_mid + out * 0.03 + back * 0.03, 0.03, 0.026, trousers, segments=8, name="trouser_fold")
        self._footwear(knee, ankle, foot)
        if look.greaves:
            shell = _trim_metal(m, look)
            limb(knee + Vector((0, -0.01, -0.03)), knee.lerp(ankle, 0.78) + Vector((0, -0.01, 0)), 0.06, 0.044, shell, name="greave")
            limb(knee.lerp(ankle, 0.12) - back * 0.06, knee.lerp(ankle, 0.74) - back * 0.052, 0.008, 0.006, shell, segments=6, name="greave_ridge")
            blob(knee + Vector((0, -0.028, 0.0)), 0.048, shell, squash=0.9, name="knee_cop")
            strap = _leather(m, "#2c1b0e")
            for t in (0.2, 0.62):
                centre = knee.lerp(ankle, t) + back * 0.008
                limb(centre - Vector((0, 0, 0.007)), centre + Vector((0, 0, 0.007)), 0.0605 - t * 0.016, 0.0605 - t * 0.016, strap, segments=14, name="greave_strap")

    def _footwear(self, knee, ankle, foot):
        look, m = self.look, self.m
        base = self.offset + Vector(foot)
        heel = base + Vector((0, 0.05, 0.05))
        toe = base + Vector((0, -0.16, 0.038))
        sole = _leather(m, "#1d130a")
        block(base.x - 0.046, base.y - 0.195, base.z, base.x + 0.046, base.y + 0.09, base.z + 0.017, sole, bevel=0.012, name="sole")
        if look.boots == look.skin:
            # Bare foot in a sandal: toes on the sole, straps over the instep.
            limb(heel, toe, 0.042, 0.03, self.skin, name="foot")
            for i in range(5):
                x = base.x - 0.03 + i * 0.015
                self.fine.append(limb((x, base.y - 0.165, base.z + 0.03), (x, base.y - 0.19, base.z + 0.027), 0.0085, 0.0075, self.skin, segments=8, name="toe"))
            strap = _leather(m, "#3a2412")
            for y in (-0.1, -0.02):
                block(base.x - 0.043, base.y + y, base.z + 0.016, base.x + 0.043, base.y + y + 0.02, base.z + 0.075, strap, bevel=0.006, name="sandal_strap")
            return
        boot = _leather(m, look.boots)
        limb(heel, toe, 0.046, 0.036, boot, name="foot")
        blob(toe - Vector((0, 0.008, 0.002)), 0.037, boot, squash=0.8, name="toe_cap")
        limb(heel, ankle, 0.046, 0.041, boot, name="boot_ankle")
        limb(ankle.lerp(knee, 0.02), ankle.lerp(knee, 0.34), 0.043, 0.05, boot, name="boot_shaft")
        limb(ankle.lerp(knee, 0.33), ankle.lerp(knee, 0.37), 0.056, 0.056, boot, segments=16, name="boot_cuff")
        # Lacing: crossed thongs up the front of the shaft, where the eye goes first.
        thong = _leather(m, "#20150b")
        for k in range(5):
            low = ankle.lerp(knee, 0.03 + k * 0.06)
            high = ankle.lerp(knee, 0.03 + (k + 1) * 0.06)
            front = Vector((0, -0.047 - k * 0.0012, 0))
            for sign in (-1, 1):
                limb(low + front + Vector((sign * 0.021, 0, 0)), high + front + Vector((-sign * 0.021, 0, 0)), 0.0034, 0.0034, thong, segments=5, name="lace")

    def trunk(self):
        skin = self.skin
        with transformed(self.torso):
            self.flesh.extend([
                loft([(0, 0, 0.88, 0.17, 0.125), (0, 0, 1.0, 0.15, 0.108), (0, 0, 1.15, 0.172, 0.116), (0, 0, 1.33, 0.235, 0.135), (0, 0, 1.43, 0.2, 0.11), (0, 0, 1.49, 0.075, 0.07)], skin, name="ribcage"),
                blob((-0.09, -0.052, 1.315), 0.074, skin, squash=0.72, name="pec"),
                blob((0.09, -0.052, 1.315), 0.074, skin, squash=0.72, name="pec"),
                blob((-0.07, 0.04, 0.88), 0.09, skin, name="glute"),
                blob((0.07, 0.04, 0.88), 0.09, skin, name="glute"),
                limb((-0.2, 0.0, 1.43), (0, 0.02, 1.53), 0.05, 0.045, skin, name="trap"),
                limb((0.2, 0.0, 1.43), (0, 0.02, 1.53), 0.05, 0.045, skin, name="trap"),
                # Collarbones, serratus and two columns of abdominals for bare chests.
            ])
            if self.look.armor or self.look.garment != "kilt":
                return
            self.flesh.append(limb((-0.19, -0.075, 1.445), (-0.02, -0.105, 1.42), 0.014, 0.013, skin, segments=8, name="clavicle"))
            self.flesh.append(limb((0.19, -0.075, 1.445), (0.02, -0.105, 1.42), 0.014, 0.013, skin, segments=8, name="clavicle"))
            for side in (-1, 1):
                self.flesh.append(limb((side * 0.15, -0.05, 1.03), (side * 0.185, -0.07, 1.22), 0.035, 0.03, skin, segments=10, name="oblique"))
                for z in (1.215, 1.14, 1.065):
                    self.flesh.append(blob((side * 0.041, -0.1, z), 0.037, skin, squash=0.72, name="abdominal"))

    def arm(self, side, hand):
        look, m = self.look, self.m
        shoulder = self.torso @ Vector((side * 0.262, 0, 1.385))
        hand = self.world(hand)
        elbow = two_bone(shoulder, hand, 0.3, 0.28, (side * 1.0, 0.45, -0.75))
        skin = self.skin
        back = Vector((0, 1, 0))
        out = Vector((side, 0, 0))
        self.flesh.extend([
            blob(shoulder + out * 0.006, 0.072, skin, name="deltoid"),
            limb(shoulder - back * 0.02 + out * 0.008, shoulder.lerp(elbow, 0.42) + out * 0.03, 0.044, 0.018, skin, segments=10, name="deltoid_front"),
            limb(shoulder, elbow, 0.052, 0.036, skin, name="upper_arm"),
            limb(shoulder.lerp(elbow, 0.26) - back * 0.024, shoulder.lerp(elbow, 0.74) - back * 0.018, 0.04, 0.03, skin, name="biceps"),
            limb(shoulder.lerp(elbow, 0.18) + back * 0.028, shoulder.lerp(elbow, 0.8) + back * 0.02, 0.036, 0.026, skin, name="triceps"),
            blob(elbow + back * 0.018, 0.024, skin, name="elbow_point"),
            # Forearm: thick muscle near the elbow, narrowing to a flat wrist.
            limb(elbow, hand, 0.036, 0.025, skin, name="forearm"),
            limb(elbow.lerp(hand, 0.06) + out * 0.02, elbow.lerp(hand, 0.62) + out * 0.008, 0.033, 0.017, skin, segments=10, name="brachioradialis"),
            limb(elbow.lerp(hand, 0.08) - out * 0.016 + back * 0.012, elbow.lerp(hand, 0.6) - out * 0.008, 0.03, 0.016, skin, segments=10, name="flexors"),
        ])
        self._fist(side, elbow, hand)
        if look.garment == "robe" or look.trousers:
            cloth = _cloth(m, look.tunic)
            blob(shoulder + Vector((side * 0.006, 0, 0)), 0.088, cloth, name="sleeve_head")
            limb(shoulder, elbow, 0.08, 0.054, cloth, name="sleeve")
            limb(elbow, elbow.lerp(hand, 0.7), 0.055, 0.044, cloth, name="sleeve_lower")
        elif look.garment == "tunic":
            blob(shoulder + Vector((side * 0.006, 0, 0)), 0.088, _cloth(m, look.tunic), name="sleeve_head")
            limb(shoulder, shoulder.lerp(elbow, 0.5), 0.08, 0.062, _cloth(m, look.tunic), name="sleeve")
            cuff = shoulder.lerp(elbow, 0.5)
            axis = (elbow - shoulder).normalized()
            limb(cuff - axis * 0.012, cuff + axis * 0.006, 0.0665, 0.0645, _cloth(m, _shade(look.tunic, 0.6)), segments=16, name="sleeve_cuff")
        if look.bracers:
            shell = _trim_metal(m, look)
            strap = _leather(m, "#2c1b0e")
            limb(elbow.lerp(hand, 0.3), elbow.lerp(hand, 0.86), 0.05, 0.034, shell, name="bracer")
            for t in (0.42, 0.74):
                centre = elbow.lerp(hand, t)
                axis = (hand - elbow).normalized()
                limb(centre - axis * 0.007, centre + axis * 0.007, 0.0515 - t * 0.016, 0.0515 - t * 0.016, strap, segments=14, name="bracer_strap")
        else:
            # A soldier's wrist is wrapped, even in a plain tunic.
            limb(elbow.lerp(hand, 0.74), elbow.lerp(hand, 0.9), 0.031, 0.028, _leather(m, "#4a3019"), segments=12, name="wrist_wrap")
        if look.pauldrons:
            shell = _trim_metal(m, look)
            # Laminated, not a dome: three overlapping plates stepping down the arm.
            for k in range(3):
                drop = Vector((side * 0.024 * k, 0, -0.034 * k + 0.018))
                blob(shoulder + drop, 0.084 - 0.006 * k, shell, squash=0.5, name="pauldron")

    def _fist(self, side, elbow, hand):
        """A closed hand: palm, four curled fingers on a knuckle row, and a thumb across them."""
        skin = self.skin
        along = (hand - elbow).normalized()
        grip = Vector((0, 0, 1))
        if abs(along.dot(grip)) > 0.9:
            grip = Vector((0, 1, 0))
        grip = (grip - along * grip.dot(along)).normalized()
        across = along.cross(grip).normalized()
        palm = hand - along * 0.012
        self.fine.append(limb(hand - along * 0.05, palm, 0.026, 0.03, skin, segments=12, name="wrist"))
        self.fine.append(blob(palm - across * 0.012, 0.036, skin, squash=0.9, name="palm"))
        for i in range(4):
            base = hand + grip * ((i - 1.5) * 0.0215) + along * 0.022 - across * 0.016
            previous = base
            radius = 0.0115 - i * 0.0004
            for k in range(3):
                angle = math.radians(35 + k * 72)
                point = hand + grip * ((i - 1.5) * 0.0215) + (along * math.cos(angle) + across * math.sin(angle)) * 0.031
                self.fine.append(limb(previous, point, radius, radius * 0.92, skin, segments=10, name="finger"))
                radius *= 0.92
                previous = point
            self.fine.append(blob(base, 0.0125, skin, name="knuckle"))
        thumb_base = hand - along * 0.012 + across * 0.016 - grip * 0.03
        thumb_mid = hand + along * 0.008 + across * 0.034 - grip * 0.022
        thumb_tip = hand + along * 0.03 + across * 0.03 - grip * 0.004
        self.fine.append(limb(thumb_base, thumb_mid, 0.016, 0.012, skin, segments=10, name="thumb"))
        self.fine.append(limb(thumb_mid, thumb_tip, 0.012, 0.0095, skin, segments=10, name="thumb"))

    def head_parts(self):
        """The neck stays in the body and runs up inside the sculpted head."""
        skin = self.skin
        if PORTRAIT and self.look.extras.get("mpfb"):
            return  # the MakeHuman head brings its own neck
        with transformed(self.head):
            self.flesh.append(limb((0, -0.005, 1.44), (0, -0.012, 1.58), 0.062, 0.05, skin, name="neck"))
            for side in (-1, 1):
                self.flesh.append(limb((side * 0.05, 0.0, 1.45), (side * 0.03, -0.03, 1.56), 0.016, 0.012, skin, segments=8, name="neck_tendon"))

    def face_details(self):
        look, m = self.look, self.m
        z = 1.615
        if PORTRAIT and look.extras.get("mpfb"):
            # A real face from MakeHuman in place of the sculpt; see mpfb_heads.
            from art_kit import mpfb_heads
            mpfb_heads.build_head(self, z)
            with transformed(self.head):
                self._helmet(z + 0.03)
            return
        hair = m.flat(f"hair_{look.hair}", look.hair, 0.72)
        white = m.flat("eye_white", "#a89d8d", 0.2)
        iris = m.flat(f"iris_{look.extras.get('eyes', '#3a2614')}", look.extras.get("eyes", "#3a2614"), 0.14)
        hair_color = [m.linear(look.hair), m.linear(_shade(look.hair, 1.5))]
        skin = _face_skin(m, look.skin)
        lifted = [(cy, level + z, rx, ry) for cy, level, rx, ry in FACE_RINGS]
        bumps = [(x0, z0 + z, sx, sz, amount) for x0, z0, sx, sz, amount in FACE_BUMPS]
        with transformed(self.head):
            sculpted(lifted, bumps, skin, nz=170, nt=220, name="face", tint=lambda x, level: face_tone(x, level - z) if x < 9 else (1.0, 1.0, 1.0))
            for side in (-1, 1):
                # Eyeball tucked just behind the skin; only the almond opening reveals it.
                surface = face_front(side * 0.036, 0.0085, FACE_BUMPS[:-2])
                radius = 0.0142
                eye_y = surface + radius + 0.0006
                icosphere((side * 0.036, eye_y, z + 0.0085), radius, white, subdivisions=4, name="eye")
                icosphere((side * 0.0345, eye_y - radius + 0.0028, z + 0.0085), 0.0072, iris, subdivisions=3, name="iris")
                icosphere((side * 0.0345, eye_y - radius + 0.0006, z + 0.0085), 0.0034, m.dark, subdivisions=2, name="pupil")
                if PORTRAIT:
                    # A clear, wet cornea over the eye: the catchlight that makes it look alive.
                    icosphere((side * 0.036, eye_y - 0.0004, z + 0.0085), radius * 1.06, _cornea(m), subdivisions=4, name="cornea")
                # Brows: short hairs laid along the ridge, angled down toward the nose.
                roots = []
                for k in range(22):
                    t = k / 21
                    bx = 0.012 + t * 0.062
                    bz = 0.031 + t * 0.012 - (t * t) * 0.006
                    roots.append((side * bx, face_front(side * bx, bz, FACE_BUMPS) - 0.0008, z + bz))
                strands(roots, m.cards, hair_color, length=0.01, width=0.0022, droop=0.9, direction=(side * 0.9, -0.1, 0.3), count=4, seed=20 + side, segments=2)
                # Ear: a flat, angled lobe with a raised rim.
                ear = _skin(m, look.skin)
                lobe = icosphere((0, 0, 0), 0.021, ear, subdivisions=3, squash=1.4, name="ear")
                lobe.scale.x = 0.42
                lobe.location = (side * 0.09, 0.008, z - 0.004)
                lobe.rotation_euler = (0, 0, side * 0.35)
                if look.extras.get("kohl"):
                    kohl = m.flat("kohl", "#0c0a08", 0.4)
                    lid = [side * (0.02 + k * 0.006) for k in range(8)]
                    for x0, x1 in zip(lid, lid[1:]):
                        y0, y1 = face_front(x0, 0.0135, FACE_BUMPS), face_front(x1, 0.0135, FACE_BUMPS)
                        limb((x0, y0 - 0.0006, z + 0.0135), (x1, y1 - 0.0006, z + 0.0135), 0.0016, 0.0016, kohl, segments=5, name="kohl")
            if look.helmet in ("", "headband"):
                # Close-cropped hair, thick enough at the crown to hide the scalp.
                lathe((0, 0.006, z + 0.052), [(0.104, 0.0), (0.108, 0.035), (0.096, 0.072), (0.056, 0.104), (0.0, 0.114)], hair, segments=28, name="hair_cap")
                roots = []
                for i in range(240):
                    angle = i * 2.39996
                    r = 0.106 * math.sqrt((i + 1) / 240)
                    roots.append((math.cos(angle) * r, 0.006 + math.sin(angle) * r, z + 0.164 - (r / 0.106) ** 2 * 0.1))
                strands(roots, m.cards, hair_color, length=0.026, width=0.0042, droop=2.4, direction=(0, 0.3, 0.4), count=3, seed=11, segments=2)
            if look.extras.get("beard"):
                roots = []
                for i in range(70):
                    t = i / 69
                    bx = -0.05 + 0.1 * t
                    bz = -0.1 + (abs(bx) / 0.05) * 0.03
                    roots.append((bx, face_front(bx, bz, FACE_BUMPS) + 0.001, z + bz))
                strands(roots, m.cards, hair_color, length=0.07, width=0.0042, droop=2.2, direction=(0, -0.28, -0.6), count=6, seed=12, segments=3)
                roots = []
                for side in (-1, 1):
                    for k in range(10):
                        bx = side * (0.004 + k * 0.0032)
                        roots.append((bx, face_front(bx, -0.052, FACE_BUMPS) - 0.0004, z - 0.052))
                strands(roots, m.cards, hair_color, length=0.021, width=0.003, droop=2.0, direction=(0, -0.2, -0.4), count=3, seed=13, segments=2)
            # Helmets were cut for a lower brow; lifting them keeps the eyes in the open.
            self._helmet(z + 0.03)

    def fuse(self):
        organic(self.flesh, voxel=0.0065, smooth=5, name="body")
        # Two remeshes of one skin: the grain that keeps a nose would make the body enormous.
        organic(self.fine, voxel=0.003, smooth=2, name="hands")

    # -- clothing ----------------------------------------------------------

    def clothes(self):
        look, m = self.look, self.m
        with transformed(self.torso):
            tunic = _cloth(m, look.tunic)
            if look.garment == "kilt":
                loft([(0, -0.03, 0.6, 0.27, 0.27), (0, -0.015, 0.78, 0.215, 0.195), (0, 0, 0.93, 0.172, 0.13), (0, 0, 1.01, 0.163, 0.122)], tunic, segments=96, name="kilt", pleats=22, depth=0.045)
            elif look.garment == "robe":
                loft([(0, 0, 0.24, 0.3, 0.26), (0, 0, 0.6, 0.235, 0.19), (0, 0, 0.94, 0.17, 0.13), (0, 0, 1.15, 0.188, 0.133), (0, 0, 1.33, 0.247, 0.148), (0, 0, 1.44, 0.205, 0.118), (0, 0, 1.5, 0.085, 0.08)], tunic, name="robe", pleats=18, depth=0.035)
            else:
                loft([(0, -0.035, 0.56, 0.28, 0.285), (0, -0.015, 0.76, 0.22, 0.2), (0, 0, 0.94, 0.17, 0.13), (0, 0, 1.15, 0.188, 0.133), (0, 0, 1.33, 0.247, 0.148), (0, 0, 1.44, 0.205, 0.118), (0, 0, 1.5, 0.085, 0.08)], tunic, segments=96, name="tunic", pleats=16, depth=0.05)
            if look.trim:
                accent = _cloth(m, look.trim)
                hem = {"kilt": 0.6, "robe": 0.24, "tunic": 0.56}[look.garment]
                radius = {"kilt": (0.273, 0.273), "robe": (0.303, 0.263), "tunic": (0.283, 0.288)}[look.garment]
                shift = 0.0 if look.garment == "robe" else -0.033
                loft([(0, shift, hem, *radius), (0, shift, hem + 0.032, radius[0] - 0.004, radius[1] - 0.004)], accent, segments=96, name="hem", pleats=16, depth=0.03)
                pattern = _border(m, look.trim, GOLD)
                loft([(0, shift, hem + 0.034, radius[0] - 0.003, radius[1] - 0.003), (0, shift, hem + 0.072, radius[0] - 0.012, radius[1] - 0.012)], pattern, segments=96, name="hem_pattern", pleats=16, depth=0.03)
            if look.garment != "kilt":
                # Yoke over the shoulders, and a bound neckline to finish the garment.
                for side in (-1, 1):
                    limb((side * 0.07, 0.0, 1.47), (side * 0.25, 0.0, 1.405), 0.06, 0.074, tunic, name="yoke")
                loft([(0, -0.004, 1.455, 0.098, 0.09), (0, -0.004, 1.5, 0.076, 0.072)], _cloth(m, _shade(look.tunic, 0.6)), name="neck_band")
            self._armor()
            self._belt()
            self._cape()

    def _belt(self):
        look, m = self.look, self.m
        leather = _leather(m, look.extras.get("belt", "#3a2412"))
        loft([(0, 0, 0.93, 0.182, 0.142), (0, 0, 0.985, 0.18, 0.14)], leather, name="belt")
        metal = _metal(m, GOLD, 0.35)
        # Plated military belt: the plates, not the leather, catch the eye.
        plates = 18 if look.armor else 8
        for i in range(plates):
            angle = 2 * math.pi * i / plates
            x, y = math.cos(angle), math.sin(angle)
            size = 0.016 if look.armor else 0.0075
            icosphere((x * 0.184, y * 0.144, 0.958), size, metal, subdivisions=2, squash=1.4 if look.armor else 1.0, name="belt_stud")
        block(-0.038, -0.156, 0.926, 0.038, -0.138, 0.992, metal, bevel=0.004, name="buckle")
        block(-0.02, -0.16, 0.942, 0.02, -0.154, 0.976, _metal(m, look.weapon_metal, 0.3), bevel=0.002, name="buckle_tongue")
        # Hanging kit: a flapped pouch and, on the sword side, a scabbard with a metal tip.
        limb((0.17, -0.03, 0.89), (0.178, -0.03, 0.8), 0.036, 0.044, leather, segments=10, name="pouch")
        block(0.135, -0.075, 0.855, 0.218, -0.03, 0.905, leather, bevel=0.01, name="pouch_flap")
        icosphere((0.178, -0.078, 0.872), 0.008, metal, subdivisions=1, name="pouch_stud")
        if look.weapon not in ("sword", "dao", "khopesh"):
            start, end = Vector((-0.18, 0.05, 0.93)), Vector((-0.22, 0.14, 0.48))
            limb(start, end, 0.024, 0.016, leather, segments=8, name="sheath")
            limb(start.lerp(end, 0.88), end - Vector((0.002, -0.003, 0.02)), 0.019, 0.012, metal, segments=8, name="sheath_chape")
            limb(start, start + Vector((0, 0, 0.09)), 0.016, 0.014, _leather(m, "#2c1b0e"), segments=8, name="sheathed_hilt")
            blob(start + Vector((0, 0, 0.098)), 0.02, metal, name="sheathed_pommel")

    def _armor(self):
        look, m = self.look, self.m
        if look.armor:
            material = _armor_material(m, look)
            if look.armor == "segmented":
                band = _metal(m, look.armor_color, 0.26)
                dark_strap = _leather(m, "#2c1b0e")
                for i in range(7):
                    z = 0.985 + i * 0.058
                    w = 0.188 + 0.068 * (i / 6)
                    d = 0.147 + 0.02 * (i / 6)
                    # Each hoop flares a little at its lower edge and laps over the next, like
                    # shingles, so the stack reads as hammered plate rather than stacked tubes.
                    loft([(0, 0, z - 0.004, w - 0.016, d - 0.014), (0, 0, z + 0.034, w - 0.002, d - 0.001), (0, 0, z + 0.058, w + 0.01, d + 0.01), (0, 0, z + 0.062, w + 0.006, d + 0.006)], band, caps=False, name="lorica_band")
                loft([(0, 0, 1.385, 0.256, 0.17), (0, 0, 1.46, 0.2, 0.13)], band, name="lorica_collar")
                brass = _metal(m, GOLD, 0.35)
                for side in (-1, 1):
                    block(side * 0.06 - 0.013, -0.178, 1.0, side * 0.06 + 0.013, -0.156, 1.3, dark_strap, name="lorica_strap")
                    for z in (1.03, 1.09, 1.15, 1.21, 1.27):
                        icosphere((side * 0.06, -0.182, z), 0.0085, brass, subdivisions=1, name="lorica_hinge")
                    # Breast plates above the hoops, buckled over the sternum.
                    block(side * 0.02 if side > 0 else -0.15, -0.19, 1.3, 0.15 if side > 0 else side * 0.02, -0.15, 1.45, band, bevel=0.012, name="lorica_breast")
                    block(side * 0.03 - 0.018, -0.196, 1.34, side * 0.03 + 0.018, -0.188, 1.4, brass, bevel=0.003, name="lorica_buckle")
                    # Four hoops arching over each shoulder.
                    for k in range(4):
                        reach = 0.155 + k * 0.032
                        fall = k * 0.014
                        points = [Vector((side * reach, y * 0.14, 1.43 - fall - y * y * 0.075)) for y in (-1, -0.5, 0, 0.5, 1)]
                        for a, b in zip(points, points[1:]):
                            limb(a, b, 0.019, 0.019, band, segments=8, name="lorica_shoulder")
            elif look.armor == "muscle":
                # Anatomy beaten into one plate: breasts, a sternum groove, rows of abdominals.
                rings = [(0, 0.965, 0.187, 0.148), (0, 1.15, 0.21, 0.152), (0, 1.33, 0.263, 0.162), (0, 1.45, 0.205, 0.128), (0, 1.5, 0.09, 0.09)]
                cuirass = [(side * 0.105, 1.335, 0.082, 0.055, 0.03) for side in (-1, 1)]
                cuirass += [(0.0, 1.27, 0.012, 0.11, -0.012), (0.0, 1.11, 0.0085, 0.12, -0.009)]
                for side in (-1, 1):
                    cuirass += [(side * 0.052, level, 0.03, 0.024, 0.011) for level in (1.215, 1.145, 1.075)]
                    cuirass += [(side * 0.105, 1.26, 0.08, 0.009, -0.009), (side * 0.15, 1.1, 0.012, 0.09, -0.009), (side * 0.13, 1.44, 0.07, 0.012, 0.005)]
                sculpted(rings, cuirass, material, nz=110, nt=160, name="cuirass")
                for side in (-1, 1):
                    limb((side * 0.15, -0.14, 1.42), (side * 0.15, 0.12, 1.42), 0.024, 0.024, _trim_metal(m, look), segments=8, name="shoulder_strap")
                    icosphere((side * 0.15, -0.155, 1.405), 0.017, _metal(m, GOLD, 0.3), subdivisions=2, name="strap_boss")
                edge = _metal(m, GOLD, 0.32)
                loft([(0, 0, 0.955, 0.19, 0.151), (0, 0, 0.985, 0.189, 0.15)], edge, name="cuirass_rim")
                loft([(0, 0, 1.445, 0.212, 0.133), (0, 0, 1.475, 0.17, 0.118)], edge, name="cuirass_collar")
                # Gorgon's-head medallion between the breasts.
                cylinder((0, -0.165, 1.415), 0.03, -0.01, edge, axis="Y", segments=24, name="medallion")
                blob((0, -0.176, 1.415), 0.019, material, squash=0.8, name="medallion_face")
            else:
                lower = 0.74 if look.armor in ("lamellar", "mail", "scale") else 0.97
                loft([(0, -0.012, lower, 0.262, 0.24), (0, 0, 0.96, 0.188, 0.148), (0, 0, 1.15, 0.208, 0.158), (0, 0, 1.33, 0.262, 0.17), (0, 0, 1.45, 0.205, 0.128), (0, 0, 1.5, 0.09, 0.09)], material, name="corselet")
                for side in (-1, 1):
                    limb((side * 0.07, 0.0, 1.475), (side * 0.255, 0.0, 1.41), 0.062, 0.076, material, name="corselet_yoke")
                edge = _leather(m, "#2c1b0e") if not look.gilded else _metal(m, GOLD, 0.35)
                loft([(0, -0.012, lower - 0.004, 0.265, 0.243), (0, -0.012, lower + 0.024, 0.256, 0.234)], edge, name="corselet_edge")
                loft([(0, 0, 1.45, 0.208, 0.13), (0, 0, 1.49, 0.13, 0.11)], edge, name="corselet_neck")
                for side in (-1, 1):
                    limb((side * 0.15, -0.135, 1.42), (side * 0.15, 0.12, 1.42), 0.02, 0.02, edge, segments=6, name="shoulder_strap")
                    # Harness crossing the chest to a disc: phalerae, the mark of a veteran.
                    limb((side * 0.18, -0.118, 1.43), (0, -0.183, 1.235), 0.012, 0.012, edge, segments=6, name="harness")
                    icosphere((side * 0.165, -0.14, 1.415), 0.011, _trim_metal(m, look), subdivisions=1, name="harness_stud")
                disc = _trim_metal(m, look)
                cylinder((0, -0.176, 1.235), 0.04, -0.014, disc, axis="Y", segments=22, name="phalera")
                blob((0, -0.192, 1.235), 0.019, disc, squash=0.8, name="phalera_boss")
        if look.pteruges:
            strap = m.flat(f"strap_{look.pteruges}", look.pteruges, 0.55)
            metal = _trim_metal(m, look) if look.gilded else _metal(m, "#8e8a80", 0.35)
            for i in range(18):
                angle = 2 * math.pi * i / 18
                x, y = math.cos(angle), math.sin(angle)
                box((x * 0.2, y * 0.158, 0.82), (0.012 + abs(y) * 0.03, 0.012 + abs(x) * 0.03, 0.24), strap, name="pteruges")
                icosphere((x * 0.205, y * 0.163, 0.71), 0.008, metal, subdivisions=1, name="pteruges_stud")
        if look.collar:
            gold = _metal(m, look.collar, 0.34)
            loft([(0, -0.003, 1.33, 0.23, 0.15), (0, -0.003, 1.42, 0.172, 0.125), (0, -0.003, 1.5, 0.09, 0.09)], gold, name="broad_collar", pleats=26, depth=0.05)
            loft([(0, -0.003, 1.385, 0.2, 0.138), (0, -0.003, 1.41, 0.19, 0.134)], _cloth(m, "#1f5a94"), name="collar_inlay")
        if look.gilded and look.armor in ("segmented", "muscle"):
            loft([(0, 0, 0.965, 0.19, 0.15), (0, 0, 0.995, 0.19, 0.15)], _metal(m, GOLD, 0.34), name="gold_waist")

    def _cape(self):
        look, m = self.look, self.m
        if not look.cape:
            return
        material = _cloth(m, look.cape)
        bm = bmesh.new()
        rows, cols = 18, 28
        grid = []
        for r in range(rows + 1):
            t = r / rows
            z = 1.46 - t * 1.05
            half = 0.24 + t * 0.2
            row = []
            for c in range(cols + 1):
                u = c / cols
                x = (u - 0.5) * 2 * half
                fold = (math.sin(u * math.pi * 7 + t * 1.2) + math.sin(u * math.pi * 3.3 + 2.0) * 0.8 + math.sin(u * math.pi * 13 + t * 3) * 0.3) * (0.008 + 0.042 * t)
                y = 0.14 + 0.2 * t + (1 - (2 * u - 1) ** 2) * 0.07 + fold
                row.append(bm.verts.new((x, y, z)))
            grid.append(row)
        for r in range(rows):
            for c in range(cols):
                bm.faces.new((grid[r][c], grid[r][c + 1], grid[r + 1][c + 1], grid[r + 1][c]))
        solid = from_bmesh(bm, "cape", material, 0.0, True)
        solid.modifiers.new("thick", "SOLIDIFY").thickness = 0.008
        # Bunched over the shoulders and pinned at the front.
        limb((-0.235, 0.05, 1.45), (0, 0.135, 1.5), 0.04, 0.05, material, name="cape_roll")
        limb((0.235, 0.05, 1.45), (0, 0.135, 1.5), 0.04, 0.05, material, name="cape_roll")
        for side in (-1, 1):
            limb((side * 0.235, 0.05, 1.45), (side * 0.14, -0.1, 1.45), 0.038, 0.024, material, name="cape_drape")
        gold = _metal(m, GOLD, 0.34)
        for side in (-1, 1):
            cylinder((side * 0.14, -0.118, 1.45), 0.03, -0.012, gold, axis="Y", segments=20, name="cape_fibula")
            blob((side * 0.14, -0.132, 1.45), 0.016, gold, squash=0.7, name="cape_fibula_boss")

    def _helmet(self, z):
        look, m = self.look, self.m
        kind = look.helmet
        if not kind:
            return
        material = _metal(m, look.helmet_color, 0.24) if look.helmet_metal else _cloth(m, look.helmet_color)
        trim = _metal(m, GOLD, 0.3)
        crest_colors = [m.linear(_mute(look.crest, 0.7, 0.8))] if look.crest else None
        cards = m.cards
        if kind == "headband":
            loft([(0, 0.006, z + 0.002, 0.1, 0.106), (0, 0.006, z + 0.03, 0.1, 0.106)], material, name="headband")
        elif kind == "kerchief":
            lathe((0, 0.008, z - 0.02), [(0.126, 0.06), (0.128, 0.09), (0.114, 0.14), (0.06, 0.168), (0.0, 0.174)], material, segments=20, name="kerchief")
            limb((0, 0.09, z + 0.02), (0, 0.14, z - 0.2), 0.07, 0.028, material, name="kerchief_tail")
        elif kind == "cap":
            lathe((0, 0.004, z), [(0.128, 0.0), (0.13, 0.05), (0.11, 0.11), (0.054, 0.148), (0.0, 0.158)], material, segments=24, name="cap")
            loft([(0, 0.004, z - 0.004, 0.131, 0.131), (0, 0.004, z + 0.02, 0.13, 0.13)], _leather(m, "#3a2412"), name="cap_band")
        elif kind == "galea":
            lathe((0, 0.004, z), [(0.13, 0.0), (0.131, 0.05), (0.112, 0.112), (0.055, 0.15), (0.0, 0.158)], material, segments=28, name="galea")
            loft([(0, 0.004, z + 0.012, 0.135, 0.135), (0, 0.004, z + 0.038, 0.134, 0.134)], trim if look.gilded else material, name="browband")
            polygon_prism(((-0.115, 0.07, z - 0.02), (0.115, 0.07, z - 0.02), (0.135, 0.17, z - 0.09), (-0.135, 0.17, z - 0.09)), (0, 0, 0), (0, 0, -0.012), material, name="neck_guard")
            for side in (-1, 1):
                polygon_prism(((side * 0.118, -0.075, z + 0.005), (side * 0.118, 0.03, z + 0.005), (side * 0.112, 0.02, z - 0.1), (side * 0.095, -0.06, z - 0.125)), (0, 0, 0), (side * 0.01, 0, 0), material, name="cheek_piece")
                for dz in (-0.03, -0.075):
                    icosphere((side * 0.128, -0.02, z + dz), 0.008, trim, subdivisions=1, name="cheek_rivet")
                # Embossed ear guard and a raised rib running over the bowl.
                limb((side * 0.12, 0.05, z + 0.03), (side * 0.122, 0.052, z - 0.02), 0.022, 0.022, trim if look.gilded else material, segments=8, name="ear_guard")
                limb((side * 0.09, -0.098, z + 0.052), (side * 0.128, 0.02, z + 0.06), 0.008, 0.008, trim, segments=6, name="brow_rib")
            limb((-0.098, -0.106, z + 0.062), (0, -0.142, z + 0.066), 0.011, 0.012, trim, segments=8, name="helmet_peak")
            limb((0.098, -0.106, z + 0.062), (0, -0.142, z + 0.066), 0.011, 0.012, trim, segments=8, name="helmet_peak")
            for dx in (-0.09, -0.05, 0.05, 0.09):
                icosphere((dx, -0.128 + abs(dx) * 0.2, z + 0.038), 0.006, trim, subdivisions=1, name="band_rivet")
            if crest_colors:
                block(-0.012, -0.1, z + 0.14, 0.012, 0.11, z + 0.165, trim, name="crest_holder")
                roots = [(0, -0.1 + i * 0.012, z + 0.165) for i in range(18)]
                strands(roots, cards, crest_colors, length=0.16, width=0.0052, droop=0.15, count=26, seed=3, segments=3)
        elif kind == "gladiator":
            lathe((0, 0.004, z - 0.03), [(0.185, 0.035), (0.135, 0.06), (0.13, 0.11), (0.095, 0.17), (0.02, 0.2), (0.0, 0.2)], material, segments=26, name="brimmed_helm")
            block(-0.098, -0.135, z - 0.11, 0.098, -0.11, z + 0.05, _metal(m, "#3b3a36", 0.4), name="visor")
            block(-0.016, -0.1, z + 0.16, 0.016, 0.1, z + 0.22, trim, name="helm_comb")
        elif kind == "nemes":
            lathe((0, 0.01, z - 0.02), [(0.128, 0.05), (0.132, 0.09), (0.118, 0.14), (0.054, 0.178), (0.0, 0.184)], material, segments=22, name="nemes")
            for side in (-1, 1):
                polygon_prism(((side * 0.122, -0.06, z + 0.05), (side * 0.122, 0.08, z + 0.05), (side * 0.2, 0.05, z - 0.2), (side * 0.15, -0.06, z - 0.2)), (0, 0, 0), (side * 0.016, 0, 0), material, name="nemes_lappet")
            loft([(0, 0.01, z + 0.03, 0.134, 0.134), (0, 0.01, z + 0.055, 0.132, 0.132)], trim, name="nemes_band")
        elif kind == "khepresh":
            lathe((0, 0.024, z - 0.02), [(0.126, 0.05), (0.128, 0.09), (0.142, 0.17), (0.118, 0.245), (0.05, 0.28), (0.0, 0.282)], material, segments=24, name="khepresh")
            loft([(0, 0.024, z + 0.03, 0.13, 0.13), (0, 0.024, z + 0.056, 0.13, 0.13)], trim, name="khepresh_band")
            limb((0, -0.11, z + 0.07), (0, -0.14, z + 0.14), 0.012, 0.018, trim, segments=8, name="uraeus")
        elif kind == "jackal":
            black = m.flat("jackal", "#16130f", 0.32)
            # A narrow canine skull running into a long muzzle, from fused forms, not a ball.
            skull = [
                blob((0, 0.01, z + 0.03), 0.112, black, squash=1.0, name="jackal_skull"),
                limb((0, -0.07, z + 0.012), (0, -0.3, z - 0.058), 0.07, 0.022, black, name="jackal_muzzle"),
                limb((0, -0.12, z + 0.05), (0, -0.2, z - 0.005), 0.036, 0.02, black, segments=10, name="jackal_brow"),
                blob((0, -0.308, z - 0.056), 0.026, black, squash=0.9, name="jackal_nose"),
                limb((0, -0.07, z - 0.05), (0, -0.27, z - 0.092), 0.04, 0.014, black, name="jackal_jaw"),
            ]
            for side in (-1, 1):
                skull.append(limb((side * 0.066, -0.075, z + 0.06), (side * 0.03, -0.14, z + 0.028), 0.022, 0.012, black, segments=10, name="jackal_ridge"))
            organic(skull, voxel=0.004, smooth=8, name="jackal_head")
            for side in (-1, 1):
                polygon_prism(((side * 0.03, 0.03, z + 0.1), (side * 0.11, 0.03, z + 0.08), (side * 0.085, 0.05, z + 0.38)), (0, 0, 0), (0, 0.03, 0), black, name="jackal_ear")
                polygon_prism(((side * 0.05, 0.022, z + 0.13), (side * 0.095, 0.022, z + 0.115), (side * 0.08, 0.036, z + 0.32)), (0, 0, 0), (0, 0.008, 0), trim, name="jackal_ear_inner")
                icosphere((side * 0.052, -0.142, z + 0.036), 0.012, trim, subdivisions=2, name="jackal_eye")
                # Striped headcloth falling behind the jaw, the Egyptian royal mark.
                for k in range(5):
                    limb((side * (0.1 + k * 0.006), 0.03, z - 0.02 - k * 0.04), (side * (0.106 + k * 0.006), 0.03, z - 0.052 - k * 0.04), 0.03, 0.03, trim if k % 2 else _cloth(m, "#1f5a94"), segments=10, name="jackal_lappet")
            lathe((0, -0.26, z - 0.075), [(0.024, 0.0), (0.026, 0.012)], trim, segments=12, name="jackal_muzzle_ring")
            lathe((0, 0, z - 0.2), [(0.21, 0.0), (0.14, 0.09), (0.085, 0.13)], trim, segments=24, name="jackal_gorget")
        elif kind == "tiara":
            lathe((0, 0.006, z), [(0.128, 0.0), (0.13, 0.07), (0.104, 0.16), (0.054, 0.24), (0.014, 0.275), (0.0, 0.275)], material, segments=20, name="tiara")
            limb((0, 0.09, z + 0.01), (0, 0.13, z - 0.15), 0.056, 0.028, material, name="tiara_flap")
            for side in (-1, 1):
                limb((side * 0.09, -0.05, z + 0.005), (side * 0.07, -0.08, z - 0.1), 0.03, 0.018, material, segments=8, name="tiara_cheek")
        elif kind == "spangen":
            lathe((0, 0.004, z), [(0.13, 0.0), (0.132, 0.05), (0.104, 0.13), (0.048, 0.21), (0.008, 0.28), (0.0, 0.292)], material, segments=26, name="spangenhelm")
            loft([(0, 0.004, z + 0.005, 0.135, 0.135), (0, 0.004, z + 0.034, 0.134, 0.134)], trim, name="spangen_band")
            aventail = m._brick(f"aventail_{look.helmet_color}", look.helmet_color, _shade(look.helmet_color, 0.8), "#2c2a26", rows=130.0, aspect=1.0, mortar=0.13, bump=0.9)
            curtain((0, 0.012, z - 0.23), [(0.165, 0.0), (0.142, 0.1), (0.128, 0.235)], aventail, opening=62, name="aventail")
            block(-0.012, -0.139, z - 0.055, 0.012, -0.118, z + 0.07, trim, name="nasal")
            if crest_colors:
                strands([(0, 0.01, z + 0.285)], cards, crest_colors, length=0.32, width=0.016, droop=0.5, direction=(0, 0.5, 1), count=22, seed=4)
        elif kind == "turban":
            for i in range(5):
                zz = z + 0.012 + i * 0.03
                r = 0.142 - abs(i - 1.5) * 0.008
                lean = (i % 2) * 0.012
                loft([(0, 0.004 + lean, zz, r, r - 0.006), (0, 0.004 + lean, zz + 0.032, r - 0.004, r - 0.01)], material, name="turban_wrap")
            lathe((0, 0.004, z + 0.14), [(0.1, 0.0), (0.05, 0.05), (0.0, 0.06)], material, segments=18, name="turban_top")
            blob((0, -0.135, z + 0.075), 0.022, trim, name="turban_jewel")
        elif kind == "lamellar_helm":
            lathe((0, 0.004, z), [(0.131, 0.0), (0.132, 0.06), (0.11, 0.122), (0.054, 0.165), (0.014, 0.185), (0.006, 0.27)], material, segments=26, name="china_helm")
            loft([(0, 0.004, z + 0.012, 0.136, 0.136), (0, 0.004, z + 0.04, 0.135, 0.135)], trim, name="china_helm_band")
            curtain((0, 0.012, z - 0.2), [(0.18, 0.0), (0.145, 0.09), (0.13, 0.205)], material, opening=58, name="china_neck_guard")
            if crest_colors:
                strands([(0, 0.004, z + 0.27)], cards, crest_colors, length=0.13, width=0.012, droop=2.0, count=26, seed=5)
        elif kind == "fur_hat":
            fur = m._noisy("fur", "#5a4129", "#2a1d12", 120.0, 1.6, True)
            lathe((0, 0.004, z + 0.02), [(0.155, 0.0), (0.158, 0.06), (0.125, 0.095)], fur, segments=20, name="fur_brim")
            lathe((0, 0.004, z + 0.05), [(0.114, 0.03), (0.094, 0.15), (0.0, 0.215)], material, segments=16, name="fur_hat_crown")
        if look.gilded and kind in ("spangen", "lamellar_helm"):
            limb((0, -0.135, z + 0.03), (0, -0.14, z + 0.09), 0.018, 0.012, trim, segments=8, name="helm_ornament")

    # -- equipment ---------------------------------------------------------

    def shield(self, hand):
        if not self.look.shield:
            return
        grip = self.world(hand) + Vector((0.03, -0.05, -0.05))
        swing = Matrix.Translation(grip) @ Matrix.Rotation(math.radians(14), 4, "Z") @ Matrix.Translation(-grip)
        with transformed(swing):
            self._shield_parts(grip)

    def _shield_parts(self, grip):
        look, m = self.look, self.m
        x, y, z = grip
        face = _painted(m, look.shield_color)
        rim = _metal(m, look.shield_trim, 0.34)
        if look.shield == "scutum":
            # Curved like a section of a barrel, so it catches a gradient of light.
            w, h = 0.22, 0.47
            bulge = -0.07
            bm = bmesh.new()
            grid = []
            for r in range(9):
                zz = z - h + 2 * h * r / 8
                row = []
                for c in range(15):
                    u = -1 + 2 * c / 14
                    row.append(bm.verts.new((x + u * w, y + (1 - u * u) * bulge, zz)))
                grid.append(row)
            for r in range(8):
                for c in range(14):
                    bm.faces.new((grid[r][c], grid[r][c + 1], grid[r + 1][c + 1], grid[r + 1][c]))
            from_bmesh(bm, "scutum", face, 0.0, True)
            for zz in (z - h, z + h):
                for c in range(14):
                    u0, u1 = -1 + 2 * c / 14, -1 + 2 * (c + 1) / 14
                    limb((x + u0 * w, y + (1 - u0 * u0) * bulge, zz), (x + u1 * w, y + (1 - u1 * u1) * bulge, zz), 0.012, 0.012, rim, segments=6, name="scutum_edge")
            for sign in (-1, 1):
                limb((x + sign * w, y, z - h), (x + sign * w, y, z + h), 0.012, 0.012, rim, segments=6, name="scutum_edge")
            # Painted thunderbolts: the classic legionary device.
            for sign in (-1, 1):
                for k in range(4):
                    a = Vector((x + 0.04 * k, y + bulge - 0.008, z + sign * (0.09 + k * 0.075)))
                    limb(a, a + Vector((0.042, 0, sign * 0.075)), 0.012, 0.006, rim, segments=6, name="thunderbolt")
                    limb(Vector((2 * x - a.x, a.y, a.z)), Vector((2 * x - a.x - 0.042, a.y, a.z + sign * 0.075)), 0.012, 0.006, rim, segments=6, name="thunderbolt")
            blob((x, y + bulge - 0.02, z), 0.07, rim, squash=0.8, name="boss")
        elif look.shield == "round":
            cylinder((x, y, z), 0.285, -0.028, rim, axis="Y", segments=36, name="shield_rim")
            cylinder((x, y - 0.002, z), 0.255, -0.031, face, axis="Y", segments=36, name="shield_face")
            cylinder((x, y - 0.004, z), 0.16, -0.031, rim, axis="Y", segments=30, name="shield_ring")
            cylinder((x, y - 0.006, z), 0.145, -0.031, face, axis="Y", segments=30, name="shield_inner")
            for i in range(12):
                angle = 2 * math.pi * i / 12
                icosphere((x + math.cos(angle) * 0.27, y - 0.03, z + math.sin(angle) * 0.27), 0.011, rim, subdivisions=1, name="shield_rivet")
            blob((x, y - 0.04, z), 0.072, rim, squash=0.75, name="boss")
            if look.shield_motif:
                # Rosette: petals between the ring and the rim, dots between them.
                paint = _painted(m, look.shield_motif)
                for i in range(8):
                    angle = 2 * math.pi * (i + 0.5) / 8
                    petal = icosphere((0, 0, 0), 0.05, paint, subdivisions=2, squash=1.0, name="shield_petal")
                    petal.scale = (0.45, 0.12, 1.0)
                    petal.rotation_euler = (0, -angle + math.pi / 2, 0)
                    petal.location = (x + math.cos(angle) * 0.205, y - 0.033, z + math.sin(angle) * 0.205)
                    bpy.context.view_layer.update()  # so the swing below moves it from here
                    dot = 2 * math.pi * i / 8
                    icosphere((x + math.cos(dot) * 0.2, y - 0.033, z + math.sin(dot) * 0.2), 0.014, rim, subdivisions=1, name="shield_dot")
                for i in range(6):
                    angle = 2 * math.pi * i / 6
                    limb((x + math.cos(angle) * 0.075, y - 0.035, z + math.sin(angle) * 0.075), (x + math.cos(angle) * 0.135, y - 0.035, z + math.sin(angle) * 0.135), 0.014, 0.004, paint, segments=6, name="shield_ray")
        elif look.shield == "hide":
            points = [(x - 0.2, y, z - 0.42), (x + 0.2, y, z - 0.42), (x + 0.2, y, z + 0.24)]
            for i in range(1, 12):
                angle = math.pi * i / 12
                points.append((x + math.cos(angle) * 0.2, y, z + 0.24 + math.sin(angle) * 0.2))
            points.append((x - 0.2, y, z + 0.24))
            hide = _painted(m, look.shield_color)
            polygon_prism(points, (0, 0, 0), (0, -0.025, 0), hide, name="hide_shield")
            for i in range(14):
                icosphere((x - 0.185 + 0.37 * i / 13, y - 0.03, z - 0.405), 0.009, rim, subdivisions=1, name="hide_stud")
            # Bound edge, a cross-band and a sun disc with rays.
            outline = points + [points[0]]
            for a, b in zip(outline, outline[1:]):
                limb((a[0], a[1] - 0.027, a[2]), (b[0], b[1] - 0.027, b[2]), 0.0085, 0.0085, rim, segments=6, name="hide_edge")
            limb((x - 0.2, y - 0.028, z - 0.14), (x + 0.2, y - 0.028, z - 0.14), 0.007, 0.007, rim, segments=6, name="hide_band")
            cylinder((x, y - 0.026, z + 0.2), 0.062, -0.006, rim, axis="Y", segments=24, name="hide_disc")
            blob((x, y - 0.034, z + 0.2), 0.036, rim, squash=0.7, name="hide_sun")
            for i in range(12):
                angle = 2 * math.pi * i / 12
                limb((x + math.cos(angle) * 0.075, y - 0.027, z + 0.2 + math.sin(angle) * 0.075), (x + math.cos(angle) * 0.125, y - 0.027, z + 0.2 + math.sin(angle) * 0.125), 0.006, 0.0018, rim, segments=5, name="hide_ray")
        elif look.shield == "rect":
            block(x - 0.22, y - 0.025, z - 0.42, x + 0.22, y, z + 0.38, face, bevel=0.012, name="rect_shield")
            block(x - 0.2, y - 0.03, z - 0.4, x + 0.2, y - 0.026, z + 0.36, rim, name="rect_shield_edge")
            block(x - 0.18, y - 0.034, z - 0.38, x + 0.18, y - 0.03, z + 0.34, face, name="rect_shield_panel")
            blob((x, y - 0.045, z - 0.02), 0.09, rim, squash=0.5, name="rect_emblem")

    def weapon(self, hand, offhand=None):
        grip = self.world(hand)
        tilt = math.radians(self.pose["tilt"])
        splay = math.radians(self.pose.get("splay", 0))
        rotate = Matrix.Translation(grip) @ Matrix.Rotation(-splay, 4, "Y") @ Matrix.Rotation(tilt, 4, "X") @ Matrix.Translation(-grip)
        with transformed(rotate):
            self._weapon_parts(grip, offhand)

    def _weapon_parts(self, grip, offhand):
        look, m = self.look, self.m
        x, y, z = grip
        steel = _metal(m, look.weapon_metal, 0.18)
        shaft = m._noisy("shaft", "#6a4526", "#3e2813", 40.0, 0.4, True)
        wrap = _leather(m, "#2c1b0e")
        gold = _metal(m, GOLD, 0.32)
        kind = look.weapon
        if kind in ("sword", "dao"):
            length = 0.72 if kind == "sword" else 0.82
            limb((x, y, z - 0.07), (x, y, z + 0.055), 0.017, 0.017, wrap, segments=8, name="hilt")
            blob((x, y, z - 0.085), 0.027, gold, name="pommel")
            block(x - 0.02, y - 0.075, z + 0.05, x + 0.02, y + 0.075, z + 0.078, gold, bevel=0.005, name="guard")
            curve = -0.1 if kind == "dao" else 0.0
            points = ((x, y - 0.042, z + 0.08), (x, y + 0.042, z + 0.08), (x, y + 0.038 + curve * 0.5, z + length * 0.86), (x, y + curve, z + length), (x, y - 0.038 + curve * 0.9, z + length * 0.86))
            polygon_prism(points, (0, 0, 0), (0.009, 0, 0), steel, name="blade")
            limb((x + 0.0045, y, z + 0.09), (x + 0.0045, y + curve * 0.8, z + length * 0.84), 0.0055, 0.0035, _metal(m, _shade(look.weapon_metal, 1.3), 0.14), segments=6, name="fuller")
        elif kind == "khopesh":
            limb((x, y, z - 0.06), (x, y, z + 0.14), 0.017, 0.019, wrap, segments=8, name="hilt")
            blob((x, y, z - 0.075), 0.024, gold, name="pommel")
            points = []
            for i in range(14):
                t = i / 13
                points.append((x, y + math.sin(t * 2.7) * 0.17 - t * 0.03, z + 0.14 + t * 0.52))
            inner = [(px, py + 0.055 * (1 - abs(2 * k / 13 - 1)) + 0.012, pz) for k, (px, py, pz) in enumerate(points)]
            polygon_prism(points + list(reversed(inner)), (0, 0, 0), (0.009, 0, 0), steel, name="khopesh_blade")
        elif kind == "axe":
            limb((x, y, z - 0.22), (x, y, z + 0.54), 0.018, 0.015, shaft, segments=8, name="axe_haft")
            points = ((x, y, z + 0.36), (x, y, z + 0.52), (x, y - 0.08, z + 0.5), (x, y - 0.22, z + 0.6), (x, y - 0.25, z + 0.44), (x, y - 0.22, z + 0.27), (x, y - 0.08, z + 0.38))
            polygon_prism(points, (0, 0, 0), (0.012, 0, 0), steel, name="axe_head")
        elif kind in ("spear", "pike", "halberd", "trident"):
            length = {"spear": 2.2, "pike": 2.7, "halberd": 2.45, "trident": 2.15}[kind]
            base = z - 1.1
            limb((x, y, base), (x, y, base + length - 0.2), 0.018, 0.015, shaft, segments=8, name="shaft")
            limb((x, y, base), (x, y, base + 0.06), 0.022, 0.018, steel, segments=8, name="butt_spike")
            top = base + length - 0.2
            limb((x, y, top - 0.08), (x, y, top + 0.01), 0.022, 0.022, gold if look.gilded else steel, segments=8, name="socket")
            if kind == "halberd":
                cylinder((x, y, top), 0.018, 0.3, steel, radius_top=0.0, segments=8, name="halberd_spike", smooth=False)
                points = ((x, y, top - 0.08), (x, y, top + 0.1), (x, y - 0.13, top + 0.12), (x, y - 0.27, top + 0.2), (x, y - 0.3, top + 0.02), (x, y - 0.27, top - 0.16), (x, y - 0.12, top - 0.1))
                polygon_prism(points, (0, 0, 0), (0.011, 0, 0), steel, name="halberd_blade")
                limb((x, y + 0.012, top + 0.02), (x, y + 0.19, top + 0.09), 0.012, 0.003, steel, segments=6, name="halberd_hook")
                strands([(x, y, top - 0.08)], m.cards, [m.linear("#a81f1b")], length=0.2, width=0.01, droop=1.5, count=16, seed=7)
            elif kind == "trident":
                for dy in (-0.1, 0, 0.1):
                    cylinder((x, y + dy, top + 0.03), 0.012, 0.3, steel, radius_top=0.002, segments=6, name="tine", smooth=False)
                block(x - 0.012, y - 0.112, top + 0.01, x + 0.012, y + 0.112, top + 0.05, steel, name="trident_bar")
            else:
                points = ((x, y - 0.018, top), (x, y - 0.046, top + 0.1), (x, y, top + 0.42), (x, y + 0.046, top + 0.1), (x, y + 0.018, top))
                polygon_prism(points, (0, 0, 0), (0.013, 0, 0), steel, name="spear_head")
        elif kind == "bow":
            # Drawn recurve: limbs bend back from the grip, string pulled to the right hand.
            wood = m._noisy("bow_wood", "#7a5228", "#41290f", 40.0, 0.4, True)
            string = m.flat("string", "#e0d8c2", 0.7)
            anchor = Vector(offhand) if offhand else Vector((x, y + 0.5, z))
            for sign in (-1, 1):
                previous = Vector((x, y, z))
                for i in range(1, 9):
                    t = i / 8
                    point = Vector((x, y + 0.32 * t * t - 0.05 * t, z + sign * 0.76 * t))
                    limb(previous, point, 0.017 - 0.008 * t, 0.017 - 0.008 * (t + 0.1), wood, segments=7, name="bow_limb")
                    previous = point
                recurve = previous + Vector((0, -0.05, sign * 0.07))
                limb(previous, recurve, 0.009, 0.005, wood, segments=6, name="bow_tip")
                limb(recurve, anchor, 0.0035, 0.0035, string, segments=5, name="bow_string")
            limb((x, y, z - 0.06), (x, y, z + 0.06), 0.022, 0.022, wrap, segments=8, name="bow_grip")
            limb(anchor, (x, y - 0.22, z), 0.006, 0.005, shaft, segments=5, name="arrow_shaft")
            limb((x, y - 0.22, z), (x, y - 0.3, z), 0.011, 0.001, steel, segments=5, name="arrow_tip")
        elif kind in ("crossbow", "repeater"):
            wood = m._noisy("stock", "#7a5228", "#41290f", 40.0, 0.4, True)
            tip_y = y - 0.62
            box((x + 0.1, (y + tip_y) / 2, z - 0.015), (0.05, abs(tip_y - y) + 0.14, 0.05), wood, name="stock")
            prod_y = tip_y + 0.05
            bar = steel if kind == "crossbow" else wood
            for sign in (-1, 1):
                limb((x + 0.1, prod_y, z), (x + 0.1 + sign * 0.2, prod_y + 0.02, z), 0.02, 0.016, bar, segments=8, name="prod")
                limb((x + 0.1 + sign * 0.2, prod_y + 0.02, z), (x + 0.1 + sign * 0.36, prod_y + 0.11, z), 0.016, 0.008, bar, segments=8, name="prod")
                limb((x + 0.1 + sign * 0.36, prod_y + 0.11, z), (x + 0.1, y - 0.2, z + 0.012), 0.0035, 0.0035, m.flat("string", "#e0d8c2", 0.7), segments=5, name="string")
            block(x + 0.08, prod_y - 0.03, z - 0.01, x + 0.12, prod_y + 0.04, z + 0.035, gold if look.gilded else steel, name="nut")
            if kind == "repeater":
                # The Chu-Ko-Nu's defining box magazine and cocking lever.
                box((x + 0.1, y - 0.34, z + 0.095), (0.075, 0.38, 0.15), _painted(m, "#7a1d18"), name="magazine")
                limb((x + 0.1, y - 0.16, z + 0.02), (x + 0.1, y - 0.1, z + 0.32), 0.013, 0.013, wood, segments=6, name="lever")
                limb((x + 0.1, y - 0.1, z + 0.32), (x + 0.1, y - 0.42, z + 0.17), 0.011, 0.011, wood, segments=6, name="lever_arm")
            else:
                limb((x + 0.1, y - 0.2, z + 0.022), (x + 0.1, prod_y - 0.05, z + 0.022), 0.006, 0.005, shaft, segments=5, name="bolt")
        if kind in ("bow", "crossbow", "repeater"):
            # Quiver worn at the hip, with fletched shafts showing.
            quiver = _leather(m, "#5e3a1f")
            base = self.torso @ Vector((-0.19, 0.12, 0.84))
            top = self.torso @ Vector((-0.23, 0.17, 1.2))
            limb(base, top, 0.052, 0.06, quiver, name="quiver")
            for i in range(5):
                offset = Vector(((i - 2) * 0.016, (i % 2) * 0.016, 0))
                limb(top + offset, top + offset + Vector((-0.01, 0.015, 0.14)), 0.005, 0.005, m.flat("fletch", "#d6cdb4", 0.8), segments=5, name="arrow")


def _build(figure, mounted=False):
    """Assembly order matters: skin parts are gathered first and fused once complete."""
    look = figure.look
    pose = figure.pose
    if mounted:
        figure.seated_legs()
    else:
        figure.legs()
    figure.trunk()
    figure.clothes()
    figure.head_parts()
    figure.arm(-1, pose["right"])
    figure.arm(1, pose["left"])
    figure.face_details()
    figure.fuse()
    figure.shield(pose["left"])
    offhand = figure.world(pose["right"]) if look.weapon == "bow" else None
    grip = pose["left"] if look.weapon == "bow" else pose["right"]
    figure.weapon(grip, offhand)


def soldier(m, look):
    _build(Figure(m, look))


def rider(m, look, seat, seat_y=0.0):
    """Mounted soldier. The torso is lifted so the pelvis sits on the saddle at `seat`."""
    _build(Figure(m, look, offset=(0, seat_y, seat + 0.06 - 0.93)), mounted=True)


# ---- mounts ---------------------------------------------------------------------

def horse(m, coat="#6b3f22", mane="#1e140d", barding="", blanket="", gilded=False, saddled=True):
    """Warhorse standing collected: deep chest, muscled haunch, arched neck; faces -Y."""
    hide = _aged(m, f"coat_{coat}", _mute(coat, 0.8, 0.82), _shade(_mute(coat, 0.8, 0.82), 0.68), 11.0, 0.3, 0.52, occlusion=0.66, grime=0.15, ground=0.0)
    parts = [
        tube_y([
            (0, 0.94, 1.14, 0.1, 0.1), (0, 0.82, 1.17, 0.28, 0.28), (0, 0.46, 1.2, 0.34, 0.36),
            (0, 0.05, 1.16, 0.32, 0.37), (0, -0.34, 1.2, 0.33, 0.39), (0, -0.6, 1.25, 0.27, 0.34), (0, -0.78, 1.34, 0.14, 0.2),
        ], hide, name="horse_body"),
        limb((0, -0.62, 1.34), (0, -0.86, 1.72), 0.215, 0.13, hide, name="horse_neck"),
        limb((0, -0.86, 1.72), (0, -0.98, 1.93), 0.13, 0.1, hide, name="horse_neck_top"),
        limb((0, -0.99, 1.95), (0, -1.2, 1.74), 0.122, 0.09, hide, name="horse_skull"),
        limb((0, -1.2, 1.74), (0, -1.36, 1.58), 0.09, 0.07, hide, name="horse_muzzle"),
        blob((0, -0.95, 1.8), 0.11, hide, name="horse_jaw"),
    ]
    for side in (-1, 1):
        parts.append(blob((side * 0.17, -0.47, 1.2), 0.165, hide, squash=1.3, name="horse_shoulder"))
        parts.append(blob((side * 0.15, 0.62, 1.22), 0.2, hide, squash=1.2, name="horse_haunch"))
    legs = ((-1, -0.5, 0.0), (1, -0.56, 0.02), (-1, 0.66, 0.02), (1, 0.6, 0.0))
    for side, y, lift in legs:
        x = side * 0.205
        knee_z = 0.58 if y < 0 else 0.62
        parts.extend([
            limb((x, y, 1.04), (x, y - 0.02, knee_z), 0.125, 0.062, hide, name="horse_forearm"),
            blob((x, y - 0.025, knee_z), 0.066, hide, name="horse_knee"),
            limb((x, y - 0.02, knee_z), (x, y, 0.19 + lift), 0.052, 0.04, hide, name="horse_cannon"),
            blob((x, y, 0.17 + lift), 0.05, hide, name="horse_fetlock"),
            limb((x, y, 0.17 + lift), (x, y - 0.03, 0.09 + lift), 0.04, 0.05, hide, name="horse_pastern"),
        ])
    organic(parts, voxel=0.016, smooth=8, name="horse")
    hoof = m.flat("hoof", "#1f1711", 0.42)
    for side, y, lift in legs:
        lathe((side * 0.205, y - 0.03, lift), [(0.074, 0.0), (0.066, 0.05), (0.052, 0.085)], hoof, segments=14, name="hoof")
    for side in (-1, 1):
        limb((side * 0.05, -0.96, 2.02), (side * 0.065, -0.95, 2.17), 0.034, 0.005, hide, segments=8, name="horse_ear")
        icosphere((side * 0.105, -1.13, 1.86), 0.024, m.flat("horse_eye", "#120c08", 0.15), subdivisions=2, name="horse_eye")
        icosphere((side * 0.058, -1.38, 1.6), 0.016, m.dark, subdivisions=1, name="horse_nostril")
    colors = [m.linear(mane), m.linear(_shade(mane, 1.4))]
    roots = [Vector((0, -0.58, 1.56)).lerp(Vector((0, -0.97, 2.06)), i / 30) for i in range(31)]
    strands(roots, m.cards, colors, length=0.3, width=0.005, droop=1.5, direction=(0.2, 0.7, 0.1), count=16, seed=11)
    strands([(0, -1.0, 2.07)], m.cards, colors, length=0.2, width=0.012, droop=1.4, direction=(0, -1, 0.3), count=18, seed=12)
    strands([(0, 0.98, 1.34)], m.cards, colors, length=1.05, width=0.006, droop=1.25, direction=(0, 0.75, 0.25), count=220, seed=13, segments=7)
    # Tack.
    leather = _leather(m, "#2e1c0e")
    metal = _metal(m, GOLD if gilded else "#a59f92", 0.32)
    if barding:
        cloth = _cloth(m, blanket or "#6e685e")
        loft([(0, 0.28, 0.62, 0.47, 0.82), (0, 0.28, 1.24, 0.455, 0.8), (0, 0.28, 1.6, 0.2, 0.56)], cloth, name="caparison", segments=40, pleats=32, depth=0.05)
        plate = _metal(m, GOLD if gilded else barding, 0.28)
        tube_y([(0, -0.87, 1.38, 0.17, 0.2), (0, -0.76, 1.33, 0.29, 0.34), (0, -0.6, 1.27, 0.355, 0.41)], plate, name="peytral")
        polygon_prism(((-0.1, -1.03, 2.0), (0.1, -1.03, 2.0), (0.066, -1.36, 1.66), (-0.066, -1.36, 1.66)), (0, 0, 0), (0, -0.014, -0.014), plate, name="chamfron")
    elif blanket:
        tube_y([(0, 0.36, 1.2, 0.35, 0.385), (0, 0.04, 1.18, 0.345, 0.39), (0, -0.28, 1.2, 0.345, 0.4)], _cloth(m, blanket), name="saddle_blanket")
    if saddled:
        tube_y([(0, 0.3, 1.56, 0.2, 0.09), (0, 0.22, 1.52, 0.24, 0.14), (0, -0.14, 1.52, 0.24, 0.13), (0, -0.24, 1.58, 0.17, 0.1)], leather, name="saddle")
    for side in (-1, 1):
        if saddled:
            limb((side * 0.345, 0.03, 1.4), (side * 0.36, 0.03, 0.92), 0.018, 0.018, leather, segments=6, name="girth")
            limb((side * 0.3, -0.04, 1.5), (side * 0.47, -0.14, 0.88), 0.008, 0.008, leather, segments=5, name="stirrup_leather")
            limb((side * 0.47, -0.2, 0.86), (side * 0.47, -0.08, 0.86), 0.012, 0.012, metal, segments=6, name="stirrup")
        limb((side * 0.075, -1.32, 1.64), (side * 0.11, -1.04, 1.8), 0.0085, 0.0085, leather, segments=5, name="bridle_cheek")
        limb((side * 0.1, -1.04, 1.8), (side * 0.13, -0.42, 1.68), 0.007, 0.007, leather, segments=5, name="rein")
        icosphere((side * 0.08, -1.32, 1.64), 0.018, metal, subdivisions=1, name="bit")
    limb((-0.11, -1.17, 1.96), (0.11, -1.17, 1.96), 0.009, 0.009, leather, segments=5, name="browband")
    limb((-0.09, -1.27, 1.71), (0.09, -1.27, 1.71), 0.009, 0.009, leather, segments=5, name="noseband")
    for side in (-1, 1):
        limb((side * 0.28, -0.58, 1.48), (0, -0.84, 1.3), 0.012, 0.012, leather, segments=5, name="breast_strap")
    return 1.56  # seat height


def camel(m, coat="#b08c5a", blanket="", gilded=False):
    """Dromedary: long legs, one tall hump, the neck carried in a low S-curve."""
    hide = _aged(m, f"camel_{coat}", _mute(coat, 0.75, 0.8), _shade(_mute(coat, 0.75, 0.8), 0.68), 24.0, 0.9, 0.72, occlusion=0.66, grime=0.2, ground=0.0)
    parts = [
        tube_y([
            (0, 0.9, 1.34, 0.09, 0.1), (0, 0.72, 1.38, 0.27, 0.27), (0, 0.38, 1.42, 0.34, 0.34),
            (0, 0.02, 1.44, 0.34, 0.36), (0, -0.34, 1.36, 0.32, 0.34), (0, -0.6, 1.3, 0.19, 0.22),
        ], hide, name="camel_body"),
        blob((0, 0.08, 1.78), 0.31, hide, squash=1.05, name="camel_hump"),
        limb((0, -0.56, 1.3), (0, -0.92, 1.22), 0.17, 0.1, hide, name="camel_neck_low"),
        limb((0, -0.92, 1.22), (0, -1.08, 1.72), 0.1, 0.075, hide, name="camel_neck_up"),
        limb((0, -1.08, 1.8), (0, -1.28, 1.8), 0.1, 0.075, hide, name="camel_skull"),
        limb((0, -1.28, 1.8), (0, -1.45, 1.74), 0.075, 0.062, hide, name="camel_muzzle"),
    ]
    legs = ((-1, -0.4), (1, -0.46), (-1, 0.62), (1, 0.56))
    for side, y in legs:
        x = side * 0.2
        parts.extend([
            limb((x, y, 1.26), (x, y - 0.02, 0.66), 0.12, 0.052, hide, name="camel_upper"),
            blob((x, y - 0.025, 0.66), 0.068, hide, name="camel_knee"),
            limb((x, y - 0.02, 0.66), (x, y, 0.12), 0.05, 0.036, hide, name="camel_lower"),
        ])
    organic(parts, voxel=0.018, smooth=8, name="camel")
    pad = m.flat("camel_pad", "#2c2015", 0.8)
    for side, y in legs:
        lathe((side * 0.2, y - 0.03, 0.0), [(0.092, 0.0), (0.086, 0.05), (0.05, 0.12)], pad, segments=14, name="camel_foot")
    for side in (-1, 1):
        limb((side * 0.06, -1.05, 1.89), (side * 0.072, -1.04, 1.97), 0.02, 0.005, hide, segments=6, name="camel_ear")
        icosphere((side * 0.086, -1.21, 1.86), 0.018, m.flat("camel_eye", "#120c08", 0.15), subdivisions=2, name="camel_eye")
    wool = [m.linear(_shade(coat, 0.55)), m.linear(_shade(coat, 0.7))]
    strands([(0, -0.82 - i * 0.012, 1.14) for i in range(16)], m.cards, wool, length=0.17, width=0.014, droop=1.6, direction=(0, 0.1, -1), count=4, seed=21)
    strands([(0, 0.95, 1.38)], m.cards, wool, length=0.75, width=0.012, droop=1.1, direction=(0, 0.6, -0.2), count=24, seed=22, segments=6)
    if blanket:
        tube_y([(0, 0.4, 1.48, 0.355, 0.355), (0, 0.04, 1.58, 0.36, 0.41), (0, -0.3, 1.45, 0.345, 0.35)], _cloth(m, blanket), name="camel_blanket")
    leather = _leather(m, "#2e1c0e")
    tube_y([(0, 0.26, 1.87, 0.2, 0.12), (0, -0.08, 1.9, 0.22, 0.14), (0, -0.2, 1.92, 0.17, 0.1)], leather, name="camel_saddle")
    for side in (-1, 1):
        limb((side * 0.3, -0.04, 1.8), (side * 0.48, -0.14, 1.08), 0.008, 0.008, leather, segments=5, name="stirrup_leather")
        limb((side * 0.05, -1.42, 1.76), (side * 0.1, -0.5, 1.68), 0.006, 0.006, leather, segments=5, name="rein")
    if gilded:
        limb((0, -0.95, 1.33), (0, -1.03, 1.58), 0.1, 0.086, _metal(m, GOLD), name="camel_collar")
    return 2.0


def elephant(m, howdah_color="#1f6f7d", gold="#d0a53c"):
    """War elephant carrying a towered howdah, with gold-capped tusks and wrinkled hide."""
    hide = m._noisy("elephant_hide", "#7c7468", "#4a453c", 75.0, 2.2, True)
    parts = [
        tube_y([
            (0, 1.42, 1.68, 0.22, 0.3), (0, 1.2, 1.78, 0.66, 0.76), (0, 0.5, 1.92, 0.86, 0.96),
            (0, -0.3, 1.92, 0.84, 0.96), (0, -0.82, 1.96, 0.66, 0.76), (0, -1.14, 2.08, 0.4, 0.5),
        ], hide, name="elephant_body"),
        blob((0, -1.4, 2.34), 0.54, hide, squash=1.05, name="elephant_head"),
        blob((-0.2, -1.62, 2.74), 0.24, hide, name="elephant_dome"),
        blob((0.2, -1.62, 2.74), 0.24, hide, name="elephant_dome"),
    ]
    trunk = [Vector((0, -1.78, 2.2)), Vector((0, -2.08, 1.78)), Vector((0, -2.18, 1.24)), Vector((0, -2.14, 0.72)), Vector((0, -2.26, 0.32)), Vector((0, -2.5, 0.2))]
    for i, (a, b) in enumerate(zip(trunk, trunk[1:])):
        parts.append(limb(a, b, 0.25 - i * 0.04, 0.21 - i * 0.04, hide, name="trunk"))
    legs = ((-1, -0.62), (1, -0.68), (-1, 0.94), (1, 0.88))
    for side, y in legs:
        x = side * 0.54
        parts.append(limb((x, y, 1.5), (x, y, 0.2), 0.34, 0.27, hide, name="elephant_leg"))
        parts.append(blob((x, y, 0.72), 0.285, hide, name="elephant_knee"))
    organic(parts, voxel=0.03, smooth=8, name="elephant")
    nail = m.flat("elephant_nail", "#c7bda6", 0.6)
    for side, y in legs:
        x = side * 0.54
        lathe((x, y, 0.0), [(0.31, 0.0), (0.3, 0.09), (0.26, 0.17)], hide, segments=20, name="elephant_foot")
        for k in range(4):
            angle = -math.pi / 2 + (k - 1.5) * 0.45
            blob((x + math.cos(angle) * 0.285, y + math.sin(angle) * 0.285, 0.055), 0.05, nail, squash=0.9, name="toenail")
    gilt = _metal(m, gold, 0.3)
    for side in (-1, 1):
        polygon_prism(
            ((side * 0.42, -1.26, 2.72), (side * 0.98, -0.96, 2.72), (side * 1.12, -0.82, 2.26), (side * 0.94, -0.86, 1.74), (side * 0.62, -1.02, 1.62), (side * 0.42, -1.2, 1.98)),
            (0, 0, 0), (0, 0.03, 0), hide, name="elephant_ear",
        )
        icosphere((side * 0.38, -1.78, 2.44), 0.034, m.flat("elephant_eye", "#120c08", 0.15), subdivisions=2, name="elephant_eye")
        ivory = m.flat("ivory", "#ece4cc", 0.28)
        points = [Vector((side * 0.23, -1.78, 2.0)), Vector((side * 0.31, -2.14, 1.82)), Vector((side * 0.33, -2.46, 1.92)), Vector((side * 0.32, -2.64, 2.14))]
        for i, (a, b) in enumerate(zip(points, points[1:])):
            limb(a, b, 0.06 - i * 0.014, 0.046 - i * 0.014, ivory, name="tusk")
        limb(points[-2], points[-1], 0.034, 0.016, gilt, name="tusk_cap")
        limb(points[0].lerp(points[1], 0.5), points[0].lerp(points[1], 0.62), 0.058, 0.056, gilt, name="tusk_ring")
    strands([(0, 1.45, 1.92)], m.cards, [m.linear("#2c2720")], length=1.0, width=0.016, droop=1.2, direction=(0, 0.4, -0.5), count=16, seed=31, segments=6)
    limb((0, 1.42, 1.92), (0, 1.58, 1.0), 0.05, 0.028, hide, segments=8, name="elephant_tail")
    # Saddle cloth, harness and towered howdah.
    tube_y([(0, 0.86, 2.02, 0.895, 0.93), (0, 0.2, 2.02, 0.915, 0.995), (0, -0.48, 2.02, 0.895, 0.975)], _cloth(m, howdah_color), name="saddle_cloth")
    for y in (0.84, -0.46):
        tube_y([(0, y, 2.02, 0.91, 0.99), (0, y + 0.05, 2.02, 0.91, 0.99)], gilt, name="saddle_cloth_trim")
    tube_y([(0, 0.12, 1.95, 0.935, 1.01), (0, 0.22, 1.95, 0.935, 1.01)], _leather(m, "#3a2412"), name="girth")
    for k in range(9):
        for side in (-1, 1):
            icosphere((side * 0.92, 0.17, 1.95 + (k - 4) * 0.09), 0.017, gilt, subdivisions=1, name="girth_stud")
    block(-0.6, -0.42, 2.92, 0.6, 0.72, 3.38, m.planks, bevel=0.01, name="howdah")
    block(-0.64, -0.46, 3.34, 0.64, 0.76, 3.42, gilt, name="howdah_rail")
    for x in (-0.6, 0.6):
        for y in (-0.42, 0.72):
            limb((x, y, 3.4), (x, y, 4.42), 0.03, 0.03, gilt, segments=8, name="howdah_post")
    lathe((0, 0.15, 4.4), [(0.86, 0.0), (0.62, 0.16), (0.22, 0.32), (0.0, 0.38)], _cloth(m, "#a1472e"), segments=30, name="canopy")
    blob((0, 0.15, 4.82), 0.055, gilt, name="canopy_finial")
    for i in range(16):
        angle = 2 * math.pi * i / 16
        limb((math.cos(angle) * 0.86, 0.15 + math.sin(angle) * 0.86, 4.4), (math.cos(angle) * 0.87, 0.15 + math.sin(angle) * 0.87, 4.32), 0.018, 0.006, gilt, segments=6, name="canopy_tassel")


def chariot(m, body_color="#1f5a94", gold="#d6a431"):
    """Egyptian two-horse war chariot; returns the axle's Y so crew can stand over it."""
    wood = m._noisy("chariot_wood", "#8a5e2e", "#4a3216", 40.0, 0.5, True)
    gilt = _metal(m, gold, 0.3)
    axle_y = 0.75
    for x in (-0.72, 0.72):
        # A rim of short segments, open between the spokes so the wheel reads as a wheel.
        for i in range(32):
            a0, a1 = 2 * math.pi * i / 32, 2 * math.pi * (i + 1) / 32
            limb((x, axle_y + math.cos(a0) * 0.53, 0.55 + math.sin(a0) * 0.53), (x, axle_y + math.cos(a1) * 0.53, 0.55 + math.sin(a1) * 0.53), 0.024, 0.024, gilt, segments=8, name="wheel_rim")
        cylinder((x - 0.05, axle_y, 0.55), 0.09, 0.1, gilt, axis="X", segments=14, name="hub")
        for i in range(6):
            angle = math.pi * i / 3
            limb((x, axle_y, 0.55), (x, axle_y + math.cos(angle) * 0.52, 0.55 + math.sin(angle) * 0.52), 0.017, 0.014, wood, segments=6, name="spoke")
    limb((-0.72, axle_y, 0.55), (0.72, axle_y, 0.55), 0.024, 0.024, wood, segments=8, name="axle")
    block(-0.5, 0.3, 0.55, 0.5, 1.02, 0.6, m.planks, name="chariot_floor")
    panel = _painted(m, body_color)
    block(-0.5, 0.26, 0.6, 0.5, 0.31, 1.24, panel, bevel=0.008, name="chariot_front")
    for x in (-0.52, 0.5):
        block(x, 0.3, 0.6, x + 0.02, 0.8, 1.06, panel, name="chariot_side")
    block(-0.52, 0.24, 1.22, 0.52, 0.31, 1.27, gilt, name="chariot_rail")
    for k in range(5):
        blob((-0.32 + k * 0.16, 0.25, 0.95), 0.04, gilt, squash=0.6, name="chariot_stud")
    limb((0, 0.3, 0.74), (0, -0.92, 1.2), 0.028, 0.024, wood, segments=8, name="pole")
    limb((-0.62, -0.72, 1.22), (0.62, -0.72, 1.22), 0.024, 0.024, wood, segments=8, name="yoke")
    return axle_y

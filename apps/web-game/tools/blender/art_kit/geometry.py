"""Low-level mesh primitives. Each one writes world-scale UVs so procedural masonry
and tile shaders line up without per-object tweaking."""

import math
import random

import bmesh
import bpy
from mathutils import Quaternion, Vector, noise

_counter = 0


def _new_object(mesh, name, material):
    global _counter
    _counter += 1
    obj = bpy.data.objects.new(f"{name}.{_counter}", mesh)
    bpy.context.scene.collection.objects.link(obj)
    if material is not None:
        mesh.materials.append(material)
    return obj


def world_uv(bm):
    """Planar UV per face, in world units: v runs up the surface, u along it. Roof
    slopes get rows parallel to the eave and walls get level masonry courses."""
    uv_layer = bm.loops.layers.uv.verify()
    up = Vector((0, 0, 1))
    for face in bm.faces:
        normal = face.normal
        if abs(normal.dot(up)) > 0.98:
            axis_v = Vector((0, 1, 0))
        else:
            axis_v = (up - normal * up.dot(normal)).normalized()
        axis_u = axis_v.cross(normal).normalized()
        for loop in face.loops:
            co = loop.vert.co
            loop[uv_layer].uv = (co.dot(axis_u), co.dot(axis_v))


def from_bmesh(bm, name, material, bevel=0.0, smooth=False):
    bm.normal_update()
    world_uv(bm)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = _new_object(mesh, name, material)
    if smooth:
        for poly in mesh.polygons:
            poly.use_smooth = True
    if bevel:
        modifier = obj.modifiers.new("bevel", "BEVEL")
        modifier.width = bevel
        modifier.segments = 2
        modifier.limit_method = "ANGLE"
        modifier.harden_normals = False
    return obj


def box(center, size, material, bevel=0.0, name="box"):
    bm = bmesh.new()
    cx, cy, cz = center
    sx, sy, sz = size[0] / 2, size[1] / 2, size[2] / 2
    verts = [
        bm.verts.new((cx + x * sx, cy + y * sy, cz + z * sz))
        for x, y, z in (
            (-1, -1, -1), (1, -1, -1), (1, 1, -1), (-1, 1, -1),
            (-1, -1, 1), (1, -1, 1), (1, 1, 1), (-1, 1, 1),
        )
    ]
    for face in ((0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)):
        bm.faces.new([verts[i] for i in face])
    return from_bmesh(bm, name, material, bevel)


def block(x0, y0, z0, x1, y1, z1, material, bevel=0.0, name="block"):
    """Axis-aligned box from two opposite corners."""
    return box(
        ((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2),
        (abs(x1 - x0), abs(y1 - y0), abs(z1 - z0)),
        material, bevel, name,
    )


def cylinder(base, radius, height, material, segments=16, radius_top=None, axis="Z", name="cyl", smooth=True, bevel=0.0):
    """Cylinder or cone standing on `base`; `axis` lets logs and wheels lie down."""
    radius_top = radius if radius_top is None else radius_top
    bm = bmesh.new()
    bottom, top = [], []
    for i in range(segments):
        angle = 2 * math.pi * i / segments
        ca, sa = math.cos(angle), math.sin(angle)
        for ring, r, h in ((bottom, radius, 0.0), (top, radius_top, height)):
            if axis == "Z":
                offset = (ca * r, sa * r, h)
            elif axis == "X":
                offset = (h, ca * r, sa * r)
            else:
                offset = (ca * r, h, sa * r)
            ring.append(bm.verts.new((base[0] + offset[0], base[1] + offset[1], base[2] + offset[2])))
    for i in range(segments):
        j = (i + 1) % segments
        bm.faces.new((bottom[i], bottom[j], top[j], top[i]))
    bm.faces.new(list(reversed(bottom)))
    if radius_top > 0.0001:
        bm.faces.new(top)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    obj = from_bmesh(bm, name, material, bevel, smooth)
    # Keep caps crisp while the sides shade round.
    for poly in obj.data.polygons:
        if len(poly.vertices) > 4:
            poly.use_smooth = False
    return obj


def lathe(base, profile, material, segments=20, name="lathe", smooth=True):
    """Surface of revolution from (radius, height) pairs: columns, urns, domes."""
    bm = bmesh.new()
    rings = []
    for radius, height in profile:
        ring = []
        for i in range(segments):
            angle = 2 * math.pi * i / segments
            ring.append(bm.verts.new((
                base[0] + math.cos(angle) * radius,
                base[1] + math.sin(angle) * radius,
                base[2] + height,
            )))
        rings.append(ring)
    for a, b in zip(rings, rings[1:]):
        for i in range(segments):
            j = (i + 1) % segments
            bm.faces.new((a[i], a[j], b[j], b[i]))
    if profile[0][0] > 0.0001:
        bm.faces.new(list(reversed(rings[0])))
    if profile[-1][0] > 0.0001:
        bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return from_bmesh(bm, name, material, 0.0, smooth)


def ribbed_dome(base, radius, height, material, ribs=14, rings=7, rib_depth=0.1, name="dome"):
    """Onion-less pointed dome with stepped tile rings, as on the reference bell towers."""
    bm = bmesh.new()
    layers = []
    for r in range(rings * 2 + 1):
        t = r / (rings * 2)
        step = 1.0 if r % 2 == 0 else 1.0 - rib_depth
        ring_radius = radius * math.cos(t * math.pi / 2) ** 0.8 * step
        z = base[2] + height * math.sin(t * math.pi / 2) ** 1.25
        layer = []
        for i in range(ribs):
            angle = 2 * math.pi * i / ribs
            layer.append(bm.verts.new((
                base[0] + math.cos(angle) * ring_radius,
                base[1] + math.sin(angle) * ring_radius,
                z,
            )))
        layers.append(layer)
    for a, b in zip(layers, layers[1:]):
        for i in range(ribs):
            j = (i + 1) % ribs
            bm.faces.new((a[i], a[j], b[j], b[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return from_bmesh(bm, name, material, 0.0, True)


def polygon_prism(points, axis_from, axis_to, material, bevel=0.0, name="prism"):
    """Extrude a closed outline, given as 3D points at `axis_from`, by the vector
    (axis_to - axis_from). Used for arches, gable walls and pediments."""
    bm = bmesh.new()
    delta = Vector(axis_to) - Vector(axis_from)
    front = [bm.verts.new(Vector(p)) for p in points]
    back = [bm.verts.new(Vector(p) + delta) for p in points]
    count = len(points)
    bm.faces.new(front)
    bm.faces.new(list(reversed(back)))
    for i in range(count):
        j = (i + 1) % count
        bm.faces.new((front[j], front[i], back[i], back[j]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return from_bmesh(bm, name, material, bevel)


def quad(a, b, c, d, material, thickness=0.0, name="quad"):
    """Four-point surface; `thickness` extrudes it behind the face (a -> b -> d winding)."""
    if thickness:
        normal = (Vector(b) - Vector(a)).cross(Vector(d) - Vector(a)).normalized()
        return polygon_prism((a, b, c, d), (0, 0, 0), tuple(-normal * thickness), material, name=name)
    bm = bmesh.new()
    bm.faces.new([bm.verts.new(p) for p in (a, b, c, d)])
    return from_bmesh(bm, name, material)


def icosphere(center, radius, material, subdivisions=2, squash=1.0, jitter=0.0, seed=0, name="ico", smooth=True):
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=subdivisions, radius=radius)
    rng = random.Random(seed)
    for vert in bm.verts:
        vert.co += Vector((rng.uniform(-1, 1), rng.uniform(-1, 1), rng.uniform(-1, 1))) * jitter * radius
        vert.co.z *= squash
        vert.co += Vector(center)
    return from_bmesh(bm, name, material, 0.0, smooth)


def join_all(objects, name="joined"):
    """Merge many small parts into one object to keep large scenes fast to render."""
    if not objects:
        return None
    bpy.ops.object.select_all(action="DESELECT")
    for obj in objects:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]
    bpy.ops.object.join()
    joined = bpy.context.view_layer.objects.active
    joined.name = name
    return joined


# ---- high-detail surfaces ---------------------------------------------------
# Real geometry for what shaders can't fake at sprite scale: broken silhouettes
# along eaves and canopies are what separate a rendered look from a toy look.

def _color_mesh(name, material, build):
    """Builds a mesh of per-element coloured faces, exposed to shaders as attribute 'Col'."""
    bm = bmesh.new()
    color_layer = bm.loops.layers.float_color.new("Col")

    def add_face(points, color):
        face = bm.faces.new([bm.verts.new(p) for p in points])
        for loop in face.loops:
            loop[color_layer] = color
        return face

    build(add_face)
    bm.normal_update()
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    return _new_object(mesh, name, material)


def _mix(a, b, t):
    t = max(0.0, min(1.0, t))
    return tuple(a[i] + (b[i] - a[i]) * t for i in range(3)) + (1.0,)


def barrel_tiles(a, b, c, d, material, dark, mid, light, lichen, col_width=0.042, row_height=0.04, seed=1, warp=None):
    """Overlapping half-round terracotta tiles over the slope a-b (eave) to d-c (ridge).
    Each tile gets its own colour, lift and slight skew, as on a hand-laid roof."""
    a, b, c, d = Vector(a), Vector(b), Vector(c), Vector(d)
    normal = (b - a).cross(d - a).normalized()
    across = (b - a).normalized()
    rows = max(2, int((d - a).length / row_height))
    rng = random.Random(seed)

    def build(add_face):
        for row in range(rows):
            s0 = row / rows
            s1 = min(1.0, (row + 1.28) / rows)
            width = ((a.lerp(d, s0) - b.lerp(c, s0))).length
            cols = int(width / col_width)
            for col in range(cols):
                t = (col + 0.5) / cols
                low = a.lerp(b, t).lerp(d.lerp(c, t), s0)
                high = a.lerp(b, t).lerp(d.lerp(c, t), s1)
                if warp:
                    low = low + warp(s0, t)
                    high = high + warp(s1, t)
                half = col_width * 0.47
                rise = col_width * 0.42
                lift = 0.006 + rng.uniform(0, 0.004)
                skew = across * rng.uniform(-0.003, 0.003)
                patch = noise.noise(low * 5.0 + Vector((seed, 0, 0)))
                shade = 0.5 + rng.uniform(-0.34, 0.34) + patch * 0.55
                color = _mix(dark, mid, shade * 2) if shade < 0.5 else _mix(mid, light, (shade - 0.5) * 2)
                if patch > 0.16 and rng.random() < 0.55:
                    color = _mix(color, lichen, rng.uniform(0.25, 0.7))
                lows, highs = [], []
                for k in range(5):
                    angle = math.pi * k / 4
                    offset = across * (math.cos(angle) * half) + normal * (math.sin(angle) * rise)
                    lows.append(low + offset + normal * lift + skew)
                    highs.append(high + offset)
                for k in range(4):
                    add_face((lows[k + 1], lows[k], highs[k], highs[k + 1]), color)
                add_face(lows, _mix(dark, (0, 0, 0), 0.65))

    obj = _color_mesh("tiles", material, build)
    for poly in obj.data.polygons:
        poly.use_smooth = len(poly.vertices) == 4
    return obj


def leaf_cloud(clumps, material, dark, mid, light, leaf_size=0.03, seed=1):
    """Thousands of small leaf cards on clump shells; `clumps` is (center, radius, count).
    Leaves further inside a clump or lower on the plant are darker, faking occlusion."""
    rng = random.Random(seed)
    lowest = min(center[2] - radius for center, radius, _ in clumps)
    highest = max(center[2] + radius for center, radius, _ in clumps)
    span = max(highest - lowest, 1e-3)

    def build(add_face):
        for center, radius, count in clumps:
            origin = Vector(center)
            for _ in range(count):
                direction = Vector((rng.gauss(0, 1), rng.gauss(0, 1), rng.gauss(0, 1))).normalized()
                depth = rng.uniform(0.55, 1.0) ** 0.5
                point = origin + direction * radius * depth
                face_normal = (direction + Vector((rng.gauss(0, 0.7), rng.gauss(0, 0.7), rng.gauss(0.8, 0.5)))).normalized()
                tangent = face_normal.orthogonal().normalized()
                tangent.rotate(Quaternion(face_normal, rng.uniform(0, 6.28)))
                bitangent = face_normal.cross(tangent)
                size = leaf_size * rng.uniform(0.7, 1.3)
                height = (point.z - lowest) / span
                exposure = 0.15 + 0.5 * height + 0.5 * (depth - 0.75) * 2 + rng.uniform(-0.2, 0.2)
                color = _mix(dark, mid, exposure * 2) if exposure < 0.5 else _mix(mid, light, (exposure - 0.5) * 2)
                add_face((
                    point - tangent * size, point - bitangent * size * 0.55,
                    point + tangent * size, point + bitangent * size * 0.55,
                ), color)

    return _color_mesh("leaves", material, build)


def blade_field(points, material, colors, height=0.05, width=0.009, blades=3, seed=1):
    """Tufts of upright tapered blades at `points`: grass, grain and undergrowth."""
    rng = random.Random(seed)

    def build(add_face):
        for x, y, z in points:
            base_color = rng.choice(colors)
            shade = rng.uniform(0.82, 1.15)
            color = (base_color[0] * shade, base_color[1] * shade, base_color[2] * shade, 1.0)
            for _ in range(blades):
                angle = rng.uniform(0, 6.28)
                dx, dy = math.cos(angle), math.sin(angle)
                bx, by = x + rng.uniform(-0.012, 0.012), y + rng.uniform(-0.012, 0.012)
                h = height * rng.uniform(0.65, 1.25)
                lean = rng.uniform(-0.3, 0.3) * h
                add_face((
                    (bx - dx * width, by - dy * width, z),
                    (bx + dx * width, by + dy * width, z),
                    (bx + dy * lean, by - dx * lean, z + h),
                ), color)

    return _color_mesh("blades", material, build)


def rough_rock(center, radius, material, squash=0.85, seed=0, subdivisions=4, name="rock"):
    """Fractal-displaced boulder: fractured detail instead of low-poly facets."""
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=subdivisions, radius=1.0)
    offset = Vector((seed * 7.3, seed * 3.1, seed * 1.7))
    for vert in bm.verts:
        direction = vert.co.normalized()
        large = noise.fractal(direction * 1.4 + offset, 1.0, 2.0, 3)
        fine = noise.fractal(direction * 6.0 + offset, 0.9, 2.1, 4)
        # Faceting the fractal gives the sharp ledges of split stone.
        ledge = round(large * 4.0) / 4.0
        distance = radius * (1.0 + 0.3 * ledge + 0.14 * large + 0.07 * fine)
        vert.co = direction * distance
        vert.co.z *= squash
        vert.co += Vector(center)
    return from_bmesh(bm, name, material, 0.0, True)


def thatch_surface(a, b, c, d, material, colors, seed=1):
    """Long straw bundles laid down a slope, with a shaggy uneven eave."""
    a, b, c, d = Vector(a), Vector(b), Vector(c), Vector(d)
    normal = (b - a).cross(d - a).normalized()
    rng = random.Random(seed)
    rows = max(3, int((d - a).length / 0.035))

    def build(add_face):
        for row in range(rows):
            s = row / rows
            width = (a.lerp(d, s) - b.lerp(c, s)).length
            for _ in range(int(width / 0.0075)):
                t = rng.random()
                base = a.lerp(b, t).lerp(d.lerp(c, t), s)
                up = (d.lerp(c, t) - a.lerp(b, t)).normalized()
                across = up.cross(normal)
                length = rng.uniform(0.07, 0.11)
                half = rng.uniform(0.004, 0.0075)
                tilt = across * rng.uniform(-0.012, 0.012)
                low = base - up * rng.uniform(0, 0.02) + normal * rng.uniform(0.002, 0.016)
                high = low + up * length + tilt
                shade = rng.uniform(0.75, 1.15)
                pick = rng.choice(colors)
                color = (pick[0] * shade, pick[1] * shade, pick[2] * shade, 1.0)
                add_face((low - across * half, low + across * half, high + across * half, high - across * half), color)

    return _color_mesh("thatch", material, build)


def shingle_surface(a, b, c, d, material, dark, light, row_height=0.036, col_width=0.05, seed=1):
    """Rows of overlapping split-wood shingles, each slightly lifted and uneven."""
    a, b, c, d = Vector(a), Vector(b), Vector(c), Vector(d)
    normal = (b - a).cross(d - a).normalized()
    across = (b - a).normalized()
    rng = random.Random(seed)
    rows = max(2, int((d - a).length / row_height))

    def build(add_face):
        for row in range(rows):
            s0, s1 = row / rows, min(1.0, (row + 1.45) / rows)
            width = (a.lerp(d, s0) - b.lerp(c, s0)).length
            cols = max(1, int(width / col_width))
            offset = 0.5 if row % 2 else 0.0
            for col in range(cols):
                t = min(1.0, (col + offset + 0.5) / cols)
                low = a.lerp(b, t).lerp(d.lerp(c, t), s0)
                high = a.lerp(b, t).lerp(d.lerp(c, t), s1)
                half = col_width * rng.uniform(0.42, 0.5)
                lift = normal * rng.uniform(0.004, 0.012)
                color = _mix(dark, light, rng.random() * 0.8 + noise.noise(low * 4.0) * 0.5)
                add_face((low - across * half + lift, low + across * half + lift, high + across * half, high - across * half), color)

    return _color_mesh("shingles", material, build)


def frustum(x0, y0, x1, y1, z0, z1, inset, material, bevel=0.0, name="frustum"):
    """Box whose upper face is pulled in by `inset`: battered walls, pylons, pyramids."""
    bm = bmesh.new()
    bottom = [bm.verts.new(p) for p in ((x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0))]
    top = [bm.verts.new(p) for p in (
        (x0 + inset, y0 + inset, z1), (x1 - inset, y0 + inset, z1), (x1 - inset, y1 - inset, z1), (x0 + inset, y1 - inset, z1),
    )]
    bm.faces.new(list(reversed(bottom)))
    bm.faces.new(top)
    for i in range(4):
        j = (i + 1) % 4
        bm.faces.new((bottom[i], bottom[j], top[j], top[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return from_bmesh(bm, name, material, bevel)


def curved_sheet(a, b, c, d, warp, material, steps=10, name="roof_sheet"):
    """Subdivided quad displaced by warp(s, t): the solid body under a curved tile roof."""
    a, b, c, d = Vector(a), Vector(b), Vector(c), Vector(d)
    bm = bmesh.new()
    grid = []
    for i in range(steps + 1):
        s = i / steps
        grid.append([bm.verts.new(a.lerp(b, j / steps).lerp(d.lerp(c, j / steps), s) + warp(s, j / steps)) for j in range(steps + 1)])
    for i in range(steps):
        for j in range(steps):
            bm.faces.new((grid[i][j], grid[i][j + 1], grid[i + 1][j + 1], grid[i + 1][j]))
    return from_bmesh(bm, name, material, 0.0, True)


def palm_fronds(center, length, material, dark, mid, light, count=16, seed=1):
    """Drooping fronds of paired leaflets radiating from a palm's crown."""
    rng = random.Random(seed)
    center = Vector(center)

    def build(add_face):
        for frond in range(count):
            angle = frond * 2.4 + rng.uniform(-0.2, 0.2)
            direction = Vector((math.cos(angle), math.sin(angle), 0))
            side = Vector((-direction.y, direction.x, 0))
            lift = rng.uniform(0.25, 0.75)
            frond_length = length * rng.uniform(0.8, 1.15)
            for k in range(12):
                t = k / 12
                spine = center + direction * frond_length * t + Vector((0, 0, frond_length * (lift * t - 0.95 * t * t)))
                leaf = frond_length * 0.3 * (1 - t) ** 0.7 + 0.006
                tone = rng.uniform(0, 1)
                color = _mix(dark, mid, tone * 2) if tone < 0.5 else _mix(mid, light, (tone - 0.5) * 2)
                for sign in (-1, 1):
                    tip = spine + side * sign * leaf + direction * leaf * 0.5 + Vector((0, 0, -leaf * 0.65))
                    next_spine = spine + direction * frond_length * 0.045
                    add_face((spine, next_spine, tip), color)

    return _color_mesh("palm_fronds", material, build)

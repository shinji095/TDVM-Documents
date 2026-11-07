"""Armour, clothes and arms for the full-length heroes, cut from and fitted to the posed MakeHuman
body (hero_body.py) so they sit on it the way real kit does: a cuirass is the torso's own surface
pushed out and ironed smooth, greaves are the shins', a helmet is the skull's.

Everything is built in world space, front -Y, the hero's left +X.
"""

import math
import os
import random

import bmesh
import bpy
from mathutils import Matrix, Vector

# --- colour and materials ---------------------------------------------------------------------


def lin(hex_color):
    hex_color = hex_color.lstrip("#")
    out = []
    for i in (0, 2, 4):
        c = int(hex_color[i:i + 2], 16) / 255.0
        out.append(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4)
    return (*out, 1.0)


def _new_material(name):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    return mat, nodes, mat.node_tree.links, nodes["Principled BSDF"]


def _noise(nodes, links, scale, detail=6.0, coord="Object", stretch=None, distortion=0.0):
    tc = nodes.new("ShaderNodeTexCoord")
    tex = nodes.new("ShaderNodeTexNoise")
    tex.inputs["Scale"].default_value = scale
    tex.inputs["Detail"].default_value = detail
    tex.inputs["Distortion"].default_value = distortion
    if stretch:
        mapping = nodes.new("ShaderNodeMapping")
        mapping.inputs["Scale"].default_value = stretch
        links.new(tc.outputs[coord], mapping.inputs["Vector"])
        links.new(mapping.outputs["Vector"], tex.inputs["Vector"])
    else:
        links.new(tc.outputs[coord], tex.inputs["Vector"])
    return tex


def _mix(nodes, links, a, b, factor, blend="MIX"):
    mix = nodes.new("ShaderNodeMix")
    mix.data_type = "RGBA"
    mix.blend_type = blend
    for socket, value in ((6, a), (7, b)):
        if isinstance(value, tuple):
            mix.inputs[socket].default_value = value
        else:
            links.new(value, mix.inputs[socket])
    if isinstance(factor, float):
        mix.inputs["Factor"].default_value = factor
    else:
        links.new(factor, mix.inputs["Factor"])
    return mix.outputs[2]


# Photo-scanned surfaces (Poly Haven, CC0) in the gitignored vendor folder; without them the
# materials stay purely procedural. See tools/blender/README.md.
SCANS = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "vendor", "polyhaven")
_MEANS = {}


def _scan_image(name, kind):
    path = os.path.join(SCANS, name, f"{kind}.jpg")
    if not os.path.exists(path):
        return None
    image = bpy.data.images.load(path, check_existing=True)
    if kind != "diffuse":
        image.colorspace_settings.name = "Non-Color"
    return image


def _scan_node(nodes, links, image, scale):
    """The image laid on by box projection in object space (metres): no UVs needed."""
    tc = nodes.new("ShaderNodeTexCoord")
    mapping = nodes.new("ShaderNodeMapping")
    mapping.inputs["Scale"].default_value = (scale, scale, scale)
    links.new(tc.outputs["Object"], mapping.inputs["Vector"])
    tex = nodes.new("ShaderNodeTexImage")
    tex.image = image
    tex.projection = "BOX"
    tex.projection_blend = 0.3
    links.new(mapping.outputs["Vector"], tex.inputs["Vector"])
    return tex


def _mean_luma(image):
    if image.name not in _MEANS:
        import numpy as np
        px = np.empty(len(image.pixels), dtype=np.float32)
        image.pixels.foreach_get(px)
        px = px.reshape(-1, 4)[:, :3]
        _MEANS[image.name] = float((px @ np.array([0.2126, 0.7152, 0.0722], dtype=np.float32)).mean()) or 0.5
    return _MEANS[image.name]


def apply_scan(mat, name, scale, color=0.6, rough=None, normal=0.6):
    """Lay a scanned surface over a material: its light and dark (not its hue) mottle the base
    colour, its roughness map replaces the procedural one (remapped into `rough` = (lo, hi)),
    and its normal map feeds the bump so chased patterns stay."""
    diffuse = _scan_image(name, "diffuse")
    if diffuse is None:
        return mat
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    bsdf = nodes["Principled BSDF"]
    def feeding(socket):
        return next((l for l in links if l.to_socket == socket), None)
    if color:
        tex = _scan_node(nodes, links, diffuse, scale)
        bw = nodes.new("ShaderNodeRGBToBW")
        links.new(tex.outputs["Color"], bw.inputs["Color"])
        rel = nodes.new("ShaderNodeMath")
        rel.operation = "DIVIDE"
        rel.inputs[1].default_value = _mean_luma(diffuse)
        links.new(bw.outputs["Val"], rel.inputs[0])
        k = nodes.new("ShaderNodeMix")
        k.data_type = "FLOAT"
        k.inputs["Factor"].default_value = color
        k.inputs[2].default_value = 1.0
        links.new(rel.outputs[0], k.inputs[3])
        shade = nodes.new("ShaderNodeCombineColor")
        for ch in ("Red", "Green", "Blue"):
            links.new(k.outputs[0], shade.inputs[ch])
        old = feeding(bsdf.inputs["Base Color"])
        base = old.from_socket if old else tuple(bsdf.inputs["Base Color"].default_value)
        links.new(_mix(nodes, links, base, shade.outputs["Color"], 1.0, "MULTIPLY"), bsdf.inputs["Base Color"])
    if rough:
        tex = _scan_node(nodes, links, _scan_image(name, "rough"), scale)
        rmap = nodes.new("ShaderNodeMapRange")
        rmap.inputs["To Min"].default_value, rmap.inputs["To Max"].default_value = rough
        links.new(tex.outputs["Color"], rmap.inputs["Value"])
        links.new(rmap.outputs["Result"], bsdf.inputs["Roughness"])
    if normal:
        tex = _scan_node(nodes, links, _scan_image(name, "nor_gl"), scale)
        nmap = nodes.new("ShaderNodeNormalMap")
        nmap.inputs["Strength"].default_value = normal
        links.new(tex.outputs["Color"], nmap.inputs["Color"])
        old = feeding(bsdf.inputs["Normal"])
        if old and old.from_node.bl_idname == "ShaderNodeBump":
            links.new(nmap.outputs["Normal"], old.from_node.inputs["Normal"])
        else:
            links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def _grime(nodes, links, color, distance=0.04, dark=0.35):
    """Dirt gathered in the creases (ambient occlusion) of a base colour."""
    ao = nodes.new("ShaderNodeAmbientOcclusion")
    ao.inputs["Distance"].default_value = distance
    ao.samples = 8
    ramp = nodes.new("ShaderNodeMapRange")
    ramp.inputs["From Min"].default_value = 0.2
    ramp.inputs["From Max"].default_value = 1.0
    ramp.inputs["To Min"].default_value = dark
    links.new(ao.outputs["AO"], ramp.inputs["Value"])
    shade = nodes.new("ShaderNodeCombineColor")
    for ch in ("Red", "Green", "Blue"):
        links.new(ramp.outputs["Result"], shade.inputs[ch])
    return _mix(nodes, links, color, shade.outputs["Color"], 1.0, "MULTIPLY")


def metal(name, hex_color, rough=0.28, pattern=None):
    """Polished metal that has been worn on campaign: brighter on worn edges, dark in the
    creases, fine scratches, and an optional chased pattern (`pattern`: a texture builder)."""
    key = f"metal_{name}"
    if key in bpy.data.materials:
        return bpy.data.materials[key]
    mat, nodes, links, bsdf = _new_material(key)
    base = lin(hex_color)
    tarnish = tuple(c * 0.45 for c in base[:3]) + (1.0,)
    blotch = _noise(nodes, links, 6.0, 8.0)
    ramp = nodes.new("ShaderNodeMapRange")
    ramp.inputs["From Min"].default_value = 0.35
    ramp.inputs["From Max"].default_value = 0.75
    links.new(blotch.outputs["Fac"], ramp.inputs["Value"])
    color = _mix(nodes, links, tarnish, base, ramp.outputs["Result"])
    geo = nodes.new("ShaderNodeNewGeometry")
    edge = nodes.new("ShaderNodeMapRange")
    edge.inputs["From Min"].default_value = 0.5
    edge.inputs["From Max"].default_value = 0.56
    links.new(geo.outputs["Pointiness"], edge.inputs["Value"])
    bright = tuple(min(1.0, c * 1.35 + 0.05) for c in base[:3]) + (1.0,)
    color = _mix(nodes, links, color, bright, edge.outputs["Result"])
    color = _grime(nodes, links, color, 0.03, 0.25)
    links.new(color, bsdf.inputs["Base Color"])
    bsdf.inputs["Metallic"].default_value = 1.0
    scratches = _noise(nodes, links, 40.0, 10.0, stretch=(1.0, 1.0, 22.0))
    rmap = nodes.new("ShaderNodeMapRange")
    rmap.inputs["To Min"].default_value = rough * 0.6
    rmap.inputs["To Max"].default_value = rough * 1.6
    links.new(scratches.outputs["Fac"], rmap.inputs["Value"])
    links.new(rmap.outputs["Result"], bsdf.inputs["Roughness"])
    bump = nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.08
    bump.inputs["Distance"].default_value = 0.0005
    height = scratches.outputs["Fac"]
    if pattern:
        height = pattern(nodes, links, height)
        bump.inputs["Strength"].default_value = 0.5
        bump.inputs["Distance"].default_value = 0.002
    links.new(height, bump.inputs["Height"])
    links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    # Real wear: the scratches and scuffs of a scanned hide, as tarnish and polish.
    return apply_scan(mat, "fabric_leather_02", 4.0, color=0.25, rough=(rough * 0.5, rough * 2.2), normal=0.0)


def cloth(name, hex_color, sheen=0.25, weave=900.0, rough=0.85, stripe=None, scan="caban"):
    """Woven wool or linen: a fine cross weave, slubs, sheen at grazing angles, dirt in folds.
    `stripe`: (hex, z_from, z_to) a border band in world height."""
    key = f"cloth_{name}"
    if key in bpy.data.materials:
        return bpy.data.materials[key]
    mat, nodes, links, bsdf = _new_material(key)
    base = lin(hex_color)
    slub = _noise(nodes, links, 30.0, 4.0, stretch=(1.0, 1.0, 8.0))
    shade = nodes.new("ShaderNodeMapRange")
    shade.inputs["To Min"].default_value = 0.78
    shade.inputs["To Max"].default_value = 1.1
    links.new(slub.outputs["Fac"], shade.inputs["Value"])
    tint = nodes.new("ShaderNodeCombineColor")
    for ch in ("Red", "Green", "Blue"):
        links.new(shade.outputs["Result"], tint.inputs[ch])
    color = _mix(nodes, links, base, tint.outputs["Color"], 1.0, "MULTIPLY")
    if stripe:
        hex_band, z0, z1 = stripe
        tc = nodes.new("ShaderNodeTexCoord")
        sep = nodes.new("ShaderNodeSeparateXYZ")
        links.new(tc.outputs["Object"], sep.inputs["Vector"])
        lo = nodes.new("ShaderNodeMath")
        lo.operation = "GREATER_THAN"
        lo.inputs[1].default_value = z0
        hi = nodes.new("ShaderNodeMath")
        hi.operation = "LESS_THAN"
        hi.inputs[1].default_value = z1
        links.new(sep.outputs["Z"], lo.inputs[0])
        links.new(sep.outputs["Z"], hi.inputs[0])
        band = nodes.new("ShaderNodeMath")
        band.operation = "MULTIPLY"
        links.new(lo.outputs[0], band.inputs[0])
        links.new(hi.outputs[0], band.inputs[1])
        color = _mix(nodes, links, color, lin(hex_band), band.outputs[0])
    color = _grime(nodes, links, color, 0.08, 0.3)
    links.new(color, bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Sheen Weight"].default_value = sheen
    bsdf.inputs["Sheen Tint"].default_value = base
    # Weave: two wave textures at right angles.
    tc = nodes.new("ShaderNodeTexCoord")
    waves = []
    for axis in ("X", "Z"):
        wave = nodes.new("ShaderNodeTexWave")
        wave.bands_direction = axis
        wave.inputs["Scale"].default_value = weave
        wave.inputs["Distortion"].default_value = 2.0
        links.new(tc.outputs["Object"], wave.inputs["Vector"])
        waves.append(wave)
    add = nodes.new("ShaderNodeMath")
    links.new(waves[0].outputs["Fac"], add.inputs[0])
    links.new(waves[1].outputs["Fac"], add.inputs[1])
    bump = nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.25
    bump.inputs["Distance"].default_value = 0.0004
    links.new(add.outputs[0], bump.inputs["Height"])
    links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    if scan and _scan_image(scan, "diffuse"):
        # The scanned weave replaces the wave-texture one.
        bump.inputs["Strength"].default_value = 0.0
        apply_scan(mat, scan, 5.0, color=0.7, rough=(rough - 0.12, min(1.0, rough + 0.1)), normal=0.9)
    return mat


def leather(name, hex_color, rough=0.55):
    key = f"leather_{name}"
    if key in bpy.data.materials:
        return bpy.data.materials[key]
    mat, nodes, links, bsdf = _new_material(key)
    base = lin(hex_color)
    grain = _noise(nodes, links, 260.0, 8.0)
    blotch = _noise(nodes, links, 8.0, 5.0)
    shade = nodes.new("ShaderNodeMapRange")
    shade.inputs["To Min"].default_value = 0.6
    shade.inputs["To Max"].default_value = 1.25
    links.new(blotch.outputs["Fac"], shade.inputs["Value"])
    tint = nodes.new("ShaderNodeCombineColor")
    for ch in ("Red", "Green", "Blue"):
        links.new(shade.outputs["Result"], tint.inputs[ch])
    color = _mix(nodes, links, base, tint.outputs["Color"], 1.0, "MULTIPLY")
    geo = nodes.new("ShaderNodeNewGeometry")
    edge = nodes.new("ShaderNodeMapRange")
    edge.inputs["From Min"].default_value = 0.5
    edge.inputs["From Max"].default_value = 0.6
    links.new(geo.outputs["Pointiness"], edge.inputs["Value"])
    worn = tuple(min(1.0, c * 1.3 + 0.02) for c in base[:3]) + (1.0,)
    color = _mix(nodes, links, color, worn, edge.outputs["Result"])
    color = _grime(nodes, links, color, 0.03, 0.4)
    links.new(color, bsdf.inputs["Base Color"])
    rmap = nodes.new("ShaderNodeMapRange")
    rmap.inputs["To Min"].default_value = rough - 0.2
    rmap.inputs["To Max"].default_value = rough + 0.15
    links.new(blotch.outputs["Fac"], rmap.inputs["Value"])
    links.new(rmap.outputs["Result"], bsdf.inputs["Roughness"])
    bump = nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.3
    bump.inputs["Distance"].default_value = 0.0005
    links.new(grain.outputs["Fac"], bump.inputs["Height"])
    links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    bsdf.inputs["Specular IOR Level"].default_value = 0.25
    apply_scan(mat, "fabric_leather_02", 3.0, color=0.85, rough=(rough - 0.2, rough + 0.25), normal=0.7)
    return mat


def striped(name, hex_a, hex_b, period=0.035, sheen=0.3):
    """Linen dyed in level bands of two colours (an Egyptian nemes)."""
    key = f"striped_{name}"
    if key in bpy.data.materials:
        return bpy.data.materials[key]
    mat, nodes, links, bsdf = _new_material(key)
    tc = nodes.new("ShaderNodeTexCoord")
    sep = nodes.new("ShaderNodeSeparateXYZ")
    links.new(tc.outputs["Object"], sep.inputs["Vector"])
    wave = nodes.new("ShaderNodeMath")
    wave.operation = "SINE"
    scale = nodes.new("ShaderNodeMath")
    scale.operation = "MULTIPLY"
    scale.inputs[1].default_value = math.pi / period
    links.new(sep.outputs["Z"], scale.inputs[0])
    links.new(scale.outputs[0], wave.inputs[0])
    edge = nodes.new("ShaderNodeMapRange")
    edge.inputs["From Min"].default_value = -0.15
    edge.inputs["From Max"].default_value = 0.15
    links.new(wave.outputs[0], edge.inputs["Value"])
    color = _mix(nodes, links, lin(hex_a), lin(hex_b), edge.outputs["Result"])
    color = _grime(nodes, links, color, 0.03, 0.45)
    links.new(color, bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = 0.8
    bsdf.inputs["Sheen Weight"].default_value = sheen
    bsdf.inputs["Specular IOR Level"].default_value = 0.3
    return mat


def wood(name="shaft", hex_color="#5a3a20"):
    key = f"wood_{name}"
    if key in bpy.data.materials:
        return bpy.data.materials[key]
    mat, nodes, links, bsdf = _new_material(key)
    grain = _noise(nodes, links, 3.0, 6.0, stretch=(30.0, 30.0, 1.0), distortion=3.0)
    ramp = nodes.new("ShaderNodeValToRGB")
    base = lin(hex_color)
    ramp.color_ramp.elements[0].color = tuple(c * 0.55 for c in base[:3]) + (1,)
    ramp.color_ramp.elements[1].color = base
    links.new(grain.outputs["Fac"], ramp.inputs["Fac"])
    links.new(ramp.outputs["Color"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = 0.45
    return mat


# Chased patterns for armour (height fields fed to a bump).

def pattern_bands(nodes, links, fine):
    """Raised horizontal bands and a fine floral scroll between them."""
    tc = nodes.new("ShaderNodeTexCoord")
    wave = nodes.new("ShaderNodeTexWave")
    wave.bands_direction = "Z"
    wave.inputs["Scale"].default_value = 9.0
    wave.wave_profile = "SAW"
    links.new(tc.outputs["Object"], wave.inputs["Vector"])
    scroll = nodes.new("ShaderNodeTexVoronoi")
    scroll.feature = "DISTANCE_TO_EDGE"
    scroll.inputs["Scale"].default_value = 60.0
    links.new(tc.outputs["Object"], scroll.inputs["Vector"])
    a = nodes.new("ShaderNodeMath")
    a.operation = "MULTIPLY_ADD"
    links.new(scroll.outputs["Distance"], a.inputs[0])
    a.inputs[1].default_value = 0.6
    links.new(wave.outputs["Fac"], a.inputs[2])
    b = nodes.new("ShaderNodeMath")
    b.operation = "MULTIPLY_ADD"
    links.new(fine, b.inputs[0])
    b.inputs[1].default_value = 0.05
    links.new(a.outputs[0], b.inputs[2])
    return b.outputs[0]


def pattern_scales(nodes, links, fine):
    """Overlapping scales (Persian scale armour)."""
    tc = nodes.new("ShaderNodeTexCoord")
    mapping = nodes.new("ShaderNodeMapping")
    mapping.inputs["Scale"].default_value = (1.0, 1.0, 1.4)
    links.new(tc.outputs["Object"], mapping.inputs["Vector"])
    vor = nodes.new("ShaderNodeTexVoronoi")
    vor.voronoi_dimensions = "3D"
    vor.feature = "F1"
    vor.inputs["Scale"].default_value = 70.0
    vor.inputs["Randomness"].default_value = 0.15
    links.new(mapping.outputs["Vector"], vor.inputs["Vector"])
    inv = nodes.new("ShaderNodeMath")
    inv.operation = "SUBTRACT"
    inv.inputs[0].default_value = 1.0
    links.new(vor.outputs["Distance"], inv.inputs[1])
    return inv.outputs[0]


def pattern_lamellar(nodes, links, fine):
    """Rows of small lacquered plates laced together (Chinese lamellar)."""
    tc = nodes.new("ShaderNodeTexCoord")
    brick = nodes.new("ShaderNodeTexBrick")
    brick.inputs["Scale"].default_value = 26.0
    brick.inputs["Mortar Size"].default_value = 0.015
    brick.inputs["Brick Width"].default_value = 0.35
    brick.inputs["Row Height"].default_value = 0.9
    brick.offset = 0.5
    mapping = nodes.new("ShaderNodeMapping")
    mapping.inputs["Rotation"].default_value = (math.radians(90), 0, 0)
    links.new(tc.outputs["Object"], mapping.inputs["Vector"])
    links.new(mapping.outputs["Vector"], brick.inputs["Vector"])
    return brick.outputs["Fac"]


# --- mesh helpers -----------------------------------------------------------------------------

SKIP = ("body", "Left", "Right", "Mid", "HelperGeometry", "JointCubes")


def dominant(body):
    """Each vertex's strongest bone."""
    names = {g.index: g.name for g in body.vertex_groups}
    out = []
    for v in body.data.vertices:
        best, weight = None, 0.0
        for g in v.groups:
            n = names[g.group]
            if n in SKIP or n.startswith("helper") or n.startswith("Delete"):
                continue
            if g.weight > weight:
                best, weight = n, g.weight
        out.append(best)
    return out


def link(obj, smooth=True):
    bpy.context.scene.collection.objects.link(obj)
    if smooth and obj.type == "MESH":
        for p in obj.data.polygons:
            p.use_smooth = True
    return obj


def shell(body, name, keep, offset, thickness, material, *, iron=0, subsurf=2, cut_below=None, cut_above=None, push=None, planes=(), fill=False):
    """The body's faces whose vertices all pass `keep(index, world_co)`, pushed `offset` metres
    out along their normals, `iron`ed smooth (rigid plate loses the muscles' finer lines), cut by
    horizontal planes, then given thickness."""
    world = body.matrix_world
    bm = bmesh.new()
    bm.from_mesh(body.data)
    bm.transform(world)
    bm.verts.ensure_lookup_table()
    ok = [keep(v.index, v.co) for v in bm.verts]
    doomed = [f for f in bm.faces if not all(ok[v.index] for v in f.verts)]
    bmesh.ops.delete(bm, geom=doomed, context="FACES")
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")
    if fill:
        # Nipples, navel and the like belong to other bones: close those small holes.
        bmesh.ops.holes_fill(bm, edges=bm.edges[:], sides=16)
        bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4])
    # Drop slivers left at the edge, which push out into spikes.
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.calc_area() < 1e-7], context="FACES")
    bm.normal_update()
    for v in bm.verts:
        v.co += v.normal * offset
        if push:
            v.co += push(v.co)
    for _ in range(iron):
        bmesh.ops.smooth_vert(bm, verts=[v for v in bm.verts if not v.is_boundary], factor=0.5, use_axis_x=True, use_axis_y=True, use_axis_z=True)
    # Open edges follow whole skin faces and zigzag: smooth them along themselves into a hem.
    for _ in range(8):
        edge = [v for v in bm.verts if v.is_boundary]
        moves = {}
        for v in edge:
            ring = [e.other_vert(v) for e in v.link_edges if e.is_boundary]
            if len(ring) == 2:
                moves[v] = (ring[0].co + ring[1].co) / 2
        for v, co in moves.items():
            v.co = v.co.lerp(co, 0.5)
    cuts = list(planes)
    if cut_below is not None:
        cuts.append((Vector((0, 0, cut_below)), Vector((0, 0, -1))))
    if cut_above is not None:
        cuts.append((Vector((0, 0, cut_above)), Vector((0, 0, 1))))
    for co, no in cuts:
        # Keep the side the normal points away from.
        geom = bm.verts[:] + bm.edges[:] + bm.faces[:]
        bmesh.ops.bisect_plane(bm, geom=geom, plane_co=co, plane_no=no, clear_outer=True)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    for attr in [a.name for a in mesh.attributes if a.name in ("rest_co",)]:
        mesh.attributes.remove(mesh.attributes[attr])
    obj = link(bpy.data.objects.new(name, mesh))
    obj.vertex_groups.clear()
    mesh.materials.append(material)
    if thickness:
        solid = obj.modifiers.new("solid", "SOLIDIFY")
        solid.thickness = thickness
        solid.offset = 1.0
    if subsurf:
        sub = obj.modifiers.new("sub", "SUBSURF")
        sub.levels = 1
        sub.render_levels = subsurf
    return obj


def section(body, z, test=None, band=0.012):
    """Extent of the body around height z: (centre x, centre y, half width, half depth)."""
    world = body.matrix_world
    pts = []
    for v in body.data.vertices:
        co = world @ v.co
        if abs(co.z - z) < band and (test is None or test(v.index, co)):
            pts.append(co)
    if not pts:
        return 0.0, 0.0, 0.15, 0.1
    xs = [p.x for p in pts]
    ys = [p.y for p in pts]
    return (min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2, (max(xs) - min(xs)) / 2, (max(ys) - min(ys)) / 2


def from_pydata(name, verts, faces, material, smooth=True):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    obj = link(bpy.data.objects.new(name, mesh), smooth)
    mesh.materials.append(material)
    return obj


def tube(name, rings, material, segments=64, closed_bottom=False):
    """A tube through `rings`: lists of (centre, radius_x, radius_y, ripple(theta)->scale)."""
    verts, faces = [], []
    for c, rx, ry, ripple in rings:
        for i in range(segments):
            t = 2 * math.pi * i / segments
            k = ripple(t) if ripple else 1.0
            verts.append((c.x + math.sin(t) * rx * k, c.y - math.cos(t) * ry * k, c.z))
    for r in range(len(rings) - 1):
        for i in range(segments):
            a, b = r * segments + i, r * segments + (i + 1) % segments
            faces.append((a, b, b + segments, a + segments))
    return from_pydata(name, verts, faces, material)


def add_mods(obj, thickness=0.0, subsurf=2, offset=1.0):
    if thickness:
        solid = obj.modifiers.new("solid", "SOLIDIFY")
        solid.thickness = thickness
        solid.offset = offset
    if subsurf:
        sub = obj.modifiers.new("sub", "SUBSURF")
        sub.levels = 1
        sub.render_levels = subsurf
    return obj


def box(name, center, size, material, rotation=None, bevel=0.0):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bm.transform(Matrix.Diagonal((*size, 1.0)))
    if rotation is not None:
        bm.transform(rotation.to_4x4())
    bm.transform(Matrix.Translation(center))
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = link(bpy.data.objects.new(name, mesh), smooth=False)
    mesh.materials.append(material)
    if bevel:
        bev = obj.modifiers.new("bevel", "BEVEL")
        bev.width = bevel
        bev.segments = 2
    return obj


def cylinder(name, a, b, radius, material, segments=24, radius_b=None):
    a, b = Vector(a), Vector(b)
    axis = b - a
    rot = axis.to_track_quat("Z", "Y").to_matrix()
    rb = radius if radius_b is None else radius_b
    verts, faces = [], []
    for z, r in ((0.0, radius), (axis.length, rb)):
        for i in range(segments):
            t = 2 * math.pi * i / segments
            verts.append(a + rot @ Vector((math.cos(t) * r, math.sin(t) * r, z)))
    for i in range(segments):
        j = (i + 1) % segments
        faces.append((i, j, j + segments, i + segments))
    faces.append(tuple(range(segments))[::-1])
    faces.append(tuple(range(segments, 2 * segments)))
    obj = from_pydata(name, [tuple(v) for v in verts], faces, material)
    return obj


def sphere(name, center, radius, material, scale=(1, 1, 1)):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=24, v_segments=14, radius=radius)
    bm.transform(Matrix.Diagonal((*scale, 1.0)))
    bm.transform(Matrix.Translation(center))
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = link(bpy.data.objects.new(name, mesh))
    mesh.materials.append(material)
    return obj


# --- the kit ----------------------------------------------------------------------------------

TORSO = {"spine01", "spine02", "spine03", "spine04", "spine05", "breast.L", "breast.R", "clavicle.L", "clavicle.R", "pelvis.L", "pelvis.R", "root", "neck01"}
UPPERARM = {"upperarm01.L", "upperarm01.R", "upperarm02.L", "upperarm02.R"}
FOREARM = {"lowerarm01.L", "lowerarm01.R", "lowerarm02.L", "lowerarm02.R", "wrist.L", "wrist.R"}
THIGH = {"upperleg01.L", "upperleg01.R", "upperleg02.L", "upperleg02.R"}
SHIN = {"lowerleg01.L", "lowerleg01.R", "lowerleg02.L", "lowerleg02.R"}
HEAD = {"head", "scalp", "ears", "jaw"}
NECK = {"neck01", "neck02", "neck03"}
ARMS = UPPERARM | FOREARM | {f"finger{f}-{j}.{s}" for f in range(1, 6) for j in range(1, 4) for s in "LR"} | {f"metacarpal{m}.{s}" for m in range(1, 5) for s in "LR"}
LEGS = THIGH | SHIN | {"foot.L", "foot.R"}


def neckline(p, radius):
    """Keep test for a round neck opening of `radius` round the neck."""
    neck = p["neck"]
    def outside(co):
        flat = Vector((co.x - neck.x, (co.y - neck.y) * 1.15))
        return flat.length > radius or co.z < neck.z - 0.16
    return outside


class Kit:
    """The hero's whole outfit, built piece by piece onto the posed body."""

    def __init__(self, body, points, seed):
        self.body = body
        self.p = points
        self.dom = dominant(body)
        self.rnd = random.Random(seed)
        world = body.matrix_world
        self.co = [world @ v.co for v in body.data.vertices]

    def group(self, names):
        return lambda i, co: self.dom[i] in names

    # Under-layer: a tunic or robe over torso, upper arms and hips.
    def tunic(self, material, sleeve=0.5, collar=0.06):
        p = self.p
        shoulder_z = p["shoulder.R"].z
        round_neck = neckline(p, 0.085)
        def keep(i, co):
            d = self.dom[i]
            if d in TORSO or d in NECK:
                return co.z < p["neck"].z and round_neck(co)
            if d in UPPERARM:
                side = "L" if d.endswith(".L") else "R"
                return (co - p[f"shoulder.{side}"]).length < 0.07 + sleeve * (p[f"elbow.{side}"] - p[f"shoulder.{side}"]).length
            if d in THIGH:
                return co.z > p["pelvis"].z - 0.12
            # Shoulder and chest helper bones (and unweighted skin) between those: keep, or
            # the cloth shows holes at the shoulders.
            return d not in ARMS | LEGS | HEAD and co.z < p["neck"].z and round_neck(co)
        return shell(self.body, "tunic", keep, 0.006, 0.003, material, iron=1, cut_above=shoulder_z + 0.2, fill=True)

    def skirt(self, material, top, bottom, flare=0.08, pleats=22, depth=0.022, name="skirt"):
        """A pleated skirt from `top` to `bottom` (heights), wide enough to clear the legs."""
        p = self.p
        rings = []
        steps = 14
        legs_low = section(self.body, bottom + 0.02, lambda i, co: self.dom[i] in THIGH | SHIN)
        hips = section(self.body, top, lambda i, co: self.dom[i] in TORSO | THIGH)
        phase = self.rnd.random() * 6
        for s in range(steps + 1):
            f = s / steps
            z = top + (bottom - top) * f
            cx = hips[0] * (1 - f) + legs_low[0] * f
            cy = hips[1] * (1 - f) + legs_low[1] * f
            rx = max(hips[2] + 0.02, legs_low[2] + flare) * f + (hips[2] + 0.025) * (1 - f)
            ry = max(hips[3] + 0.02, legs_low[3] + flare * 0.7) * f + (hips[3] + 0.025) * (1 - f)
            # Never narrower than the legs inside it, wherever the stance puts them.
            legs = section(self.body, z, lambda i, co: self.dom[i] in TORSO | THIGH | SHIN, band=0.02)
            rx = max(rx, legs[2] + 0.035 + flare * 0.3 * f)
            ry = max(ry, legs[3] + 0.03 + flare * 0.2 * f)
            cx = cx * 0.5 + legs[0] * 0.5
            cy = cy * 0.5 + legs[1] * 0.5
            amp = depth * min(1.0, f * 2.2)
            ripple = (lambda a, f=f, amp=amp: 1.0 + amp / 0.2 * math.sin(pleats * a + phase + 1.6 * math.sin(a * 3 + f * 4)))
            rings.append((Vector((cx, cy, z)), rx, ry, ripple))
        obj = tube(name, rings, material, segments=128)
        return add_mods(obj, 0.004, 2)

    def cuirass(self, material, top_gap=0.07, hem=0.04, iron=3, offset=0.022):
        """Breast- and backplate in one, cut level at the waist and round the neck."""
        p = self.p
        bottom = p["pelvis"].z + hem
        round_neck = neckline(p, 0.105)
        def keep(i, co):
            d = self.dom[i]
            # Deltoid skin reaches over the upper chest; the armhole planes below trim the arms.
            arm = d in UPPERARM and (co - p[f"shoulder.{d[-1]}"]).length < 0.16
            return (arm or d not in ARMS | LEGS | HEAD) and d is not None and co.z < p["neck"].z and round_neck(co)
        planes = []
        for side, sign in (("L", 1), ("R", -1)):
            sh = p[f"shoulder.{side}"]
            # Armholes: a plane through the shoulder joint, leaning out at the top.
            planes.append((sh - Vector((sign * 0.035, 0, 0)), Vector((sign, 0, 0.45)).normalized()))
        obj = shell(self.body, "cuirass", keep, offset, 0.005, material, iron=iron, cut_below=bottom, subsurf=2, planes=planes, fill=True)
        return obj

    def collar(self, material, inner=0.08, outer=0.2, rows=7, palette=None):
        """An Egyptian broad collar (usekh): a disc of beaded bands over chest and shoulders."""
        p = self.p
        neck = p["neck"]
        opening = neckline(p, inner + 0.01)
        def keep(i, co):
            d = self.dom[i]
            if d not in TORSO | UPPERARM or not opening(co) or co.z > neck.z:
                return False
            flat = Vector((co.x - neck.x, (co.y - neck.y) * 1.2, (co.z - neck.z) * 1.4))
            return flat.length < outer + 0.06 and co.z > neck.z - 0.3
        return shell(self.body, "collar", keep, 0.01, 0.004, material, iron=2, cut_below=neck.z - outer)

    def pteruges(self, material, top, length, count=26, width=0.05, layer=0, name="pteruges", studs=None):
        """Leather straps hanging round the hips below the cuirass."""
        hips = section(self.body, top - 0.02, lambda i, co: self.dom[i] in TORSO | THIGH)
        objs = []
        for k in range(count):
            t = 2 * math.pi * (k + 0.5 * layer) / count
            rx, ry = hips[2] + 0.035 + layer * 0.01, hips[3] + 0.035 + layer * 0.01
            out = Vector((math.sin(t), -math.cos(t), 0.0))
            root = Vector((hips[0] + math.sin(t) * rx, hips[1] - math.cos(t) * ry, top - layer * 0.03))
            tilt = Matrix.Rotation(math.radians(8 + self.rnd.uniform(-3, 3)), 3, Vector((-out.y, out.x, 0)))
            rot = tilt @ Matrix.Rotation(-t, 3, "Z")
            center = root + rot @ Vector((0, 0, -length / 2))
            objs.append(box(f"{name}{k}", center, (width, 0.006, length), material, rot, bevel=0.002))
            if studs:
                tip = root + rot @ Vector((0, -0.006, -length + 0.02))
                objs.append(sphere(f"{name}_stud{k}", tip, 0.008, studs, (1.0, 0.5, 1.0)))
        return objs

    def shoulder_straps(self, material, side, count=6, length=0.15, studs=None):
        p = self.p
        sh, el = p[f"shoulder.{side}"], p[f"elbow.{side}"]
        axis = (el - sh).normalized()
        sign = 1 if side == "L" else -1
        objs = []
        for k in range(count):
            a = math.radians(-70 + 140 * k / (count - 1))
            outward = Vector((sign * math.cos(a), math.sin(a) * 0.9, 0.0)).normalized()
            root = sh + outward * 0.065 + Vector((0, 0, 0.03))
            rot = axis.to_track_quat("-Z", "Y").to_matrix()
            yaw = Matrix.Rotation(math.atan2(outward.x, -outward.y), 3, "Z")
            center = root + axis * (length / 2)
            objs.append(box(f"strap{side}{k}", center, (0.04, 0.006, length), material, rot @ yaw.transposed() @ yaw, bevel=0.002))
            if studs:
                objs.append(sphere(f"strapstud{side}{k}", root + axis * (length - 0.02) + outward * 0.006, 0.007, studs, (1, 1, 0.6)))
        return objs

    def greaves(self, material):
        p = self.p
        def keep(i, co):
            d = self.dom[i]
            if d not in SHIN:
                return False
            side = "L" if d.endswith(".L") else "R"
            knee, ankle = p[f"knee.{side}"], p[f"ankle.{side}"]
            return ankle.z + 0.07 < co.z < knee.z + 0.07 and co.y < knee.y + 0.035
        obj = shell(self.body, "greaves", keep, 0.012, 0.003, material, iron=3)
        return obj

    def bracers(self, material):
        p = self.p
        def keep(i, co):
            d = self.dom[i]
            if d not in FOREARM:
                return False
            side = "L" if d.endswith(".L") else "R"
            return (co - p[f"elbow.{side}"]).length > 0.09
        return shell(self.body, "bracers", keep, 0.007, 0.003, material, iron=2)

    def boots(self, material, height=0.2):
        p = self.p
        def keep(i, co):
            d = self.dom[i] or ""
            return (d.startswith("foot") or d.startswith("toe") or d in SHIN) and co.z < max(p["ankle.L"].z, p["ankle.R"].z) + height
        # The foot's convex hull, remeshed and relaxed: a closed boot with a smooth toe box
        # instead of a skin of the toes.
        world = self.body.matrix_world
        out = []
        for side in "LR":
            # Toenails and the like carry no side in their group name: go by which side of the
            # body they are on (the hero's left is +X).
            mid = self.p["pelvis"].x
            def on_side(i, co):
                d = self.dom[i] or ""
                if d.endswith((".L", ".R")):
                    return d.endswith(side)
                return (co.x > mid) == (side == "L")
            pts = [co for i, co in enumerate(self.co) if keep(i, co) and on_side(i, co)]
            if len(pts) < 8:
                continue
            bm = bmesh.new()
            for co in pts:
                bm.verts.new(co)
            bmesh.ops.convex_hull(bm, input=bm.verts[:])
            bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")
            mesh = bpy.data.meshes.new(f"boot.{side}")
            bm.to_mesh(mesh)
            bm.free()
            obj = link(bpy.data.objects.new(f"boot.{side}", mesh))
            mesh.materials.append(material)
            remesh = obj.modifiers.new("remesh", "REMESH")
            remesh.mode = "VOXEL"
            remesh.voxel_size = 0.006
            smooth = obj.modifiers.new("smooth", "SMOOTH")
            smooth.factor = 0.6
            smooth.iterations = 3
            disp = obj.modifiers.new("inflate", "DISPLACE")
            disp.strength = 0.011
            disp.mid_level = 0.0
            sub = obj.modifiers.new("sub", "SUBSURF")
            sub.levels = 1
            sub.render_levels = 1
            for poly in mesh.polygons:
                poly.use_smooth = True
            out.append(obj)
        return out

    def belt(self, material, z, height=0.05, plates=None):
        hips = section(self.body, z, lambda i, co: self.dom[i] in TORSO)
        c = Vector((hips[0], hips[1], z))
        rings = [(c + Vector((0, 0, -height / 2)), hips[2] + 0.03, hips[3] + 0.03, None),
                 (c + Vector((0, 0, height / 2)), hips[2] + 0.028, hips[3] + 0.028, None)]
        obj = add_mods(tube("belt", rings, material, 64), 0.006, 2)
        out = [obj]
        if plates:
            for k in range(16):
                t = 2 * math.pi * k / 16
                pos = c + Vector((math.sin(t) * (hips[2] + 0.04), -math.cos(t) * (hips[3] + 0.04), 0))
                out.append(box(f"beltplate{k}", pos, (0.03, 0.006, height * 0.8), plates, Matrix.Rotation(-t, 3, "Z"), bevel=0.002))
        return out

    def cape(self, material, length=1.2, width=0.62, wrap=0.12, clasp=None):
        """A cloak pinned at both shoulders, falling behind in heavy folds."""
        p = self.p
        sl, sr = p["shoulder.L"], p["shoulder.R"]
        back = section(self.body, sl.z - 0.12, lambda i, co: self.dom[i] in TORSO)
        cols, rows = 48, 30
        verts, faces = [], []
        phase = self.rnd.random() * 6
        for r in range(rows + 1):
            v = r / rows
            z = sl.z + 0.05 - v * length
            spread = 0.24 + (width / 2 - 0.24) * min(1.0, v * 1.6)
            for c in range(cols + 1):
                u = c / cols * 2 - 1
                x = u * spread
                # Over the shoulders it hugs the back; lower down it hangs straight and away.
                hug = max(0.0, 1.0 - v * 3.5)
                y = back[1] + back[3] + 0.04 + 0.05 * v - hug * 0.06 * (1 - u * u)
                y -= wrap * (abs(u) ** 3) * (1 - v * 0.6)
                folds = 0.03 * v * math.sin(u * 9.5 + phase + v * 1.5) + 0.012 * math.sin(u * 23 + phase * 2)
                y += folds
                verts.append((x, y, z))
        for r in range(rows):
            for c in range(cols):
                a = r * (cols + 1) + c
                faces.append((a, a + 1, a + cols + 2, a + cols + 1))
        obj = from_pydata("cape", verts, faces, material)
        add_mods(obj, 0.004, 2, offset=0.0)
        out = [obj]
        if clasp:
            for s in (sl, sr):
                out.append(sphere("fibula", s + Vector((0, -0.05, 0.03)), 0.022, clasp, (1, 0.45, 1)))
        return out

    # Heads.
    def trousers(self, material, top, ankle_gap=0.1):
        """Loose trousers, seen from under a tunic hem at `top` down to the boots."""
        p = self.p
        def keep(i, co):
            d = self.dom[i]
            if d in THIGH or d in SHIN:
                side = "L" if d.endswith(".L") else "R"
                return p[f"ankle.{side}"].z + ankle_gap < co.z < top
            return False
        return shell(self.body, "trousers", keep, 0.014, 0.003, material, iron=4)

    def tall_cap(self, material, height=0.2, name="cap"):
        """A tall felt cap (Persian kidaris): a band round the brow rising to a rounded crown."""
        p = self.p
        eye = p["eye"]
        base_z = eye.z + 0.035
        sec = section(self.body, base_z + 0.02, lambda i, co: self.dom[i] in HEAD)
        c = Vector((sec[0], sec[1] + 0.008, base_z))
        rx, ry = sec[2] + 0.028, sec[3] + 0.028
        rings = []
        for s in range(13):
            f = s / 12
            # Rising and narrowing a little, leaning back, with a rounded top.
            taper = 1.0 + 0.06 * math.sin(f * math.pi) - 0.22 * f
            k = taper * (math.cos((f - 0.62) / 0.38 * math.pi / 2) ** 0.6 if f > 0.62 else 1.0)
            rings.append((c + Vector((0, 0.03 * f * f, height * f)), max(rx * k, 0.004), max(ry * k, 0.004), None))
        obj = tube(name, rings, material, segments=96)
        return add_mods(obj, 0.004, 2)

    def skullcap(self, material, offset=0.024, brow=0.045, nape=0.05, iron=4, name="helmet"):
        """A helmet bowl: the skull pushed out, rim just above the brows, lower at the back."""
        p = self.p
        eye = p["eye"]
        head = p["head"]
        def keep(i, co):
            d = self.dom[i]
            if d not in HEAD and d not in {"neck03", "neck02"}:
                return False
            return co.z > eye.z - nape - 0.04
        # A clean rim: one plane from just above the brows at the front, sloping down to the
        # nape at the back, instead of the ragged edge of whole skin faces.
        front = Vector((eye.x, eye.y - 0.02, eye.z + brow))
        back = Vector((eye.x, eye.y + 0.17, eye.z - nape))
        slope = back - front
        down = Vector((0, slope.z, -slope.y)).normalized()
        if down.z > 0:
            down = -down
        return shell(self.body, name, keep, offset, 0.004, material, iron=iron, fill=True, planes=[(front, down)])

    def cheek_guards(self, material):
        p = self.p
        eye = p["eye"]
        out = []
        for sign in (1, -1):
            pts = []
            def keep(i, co, sign=sign):
                return self.dom[i] in {"head", "jaw"} and sign * (co.x - eye.x) > 0.045 and eye.z - 0.1 < co.z < eye.z + 0.04 and eye.y - 0.01 < co.y < eye.y + 0.06
            out.append(shell(self.body, "cheek", keep, 0.02, 0.003, material, iron=3))
        return out

    def crest(self, color, hex_root, helmet):
        """A horsehair crest along the helmet's ridge, brow to nape."""
        world = helmet.matrix_world
        cx = self.p["eye"].x
        ridge = {}
        for v in helmet.data.vertices:
            co = world @ v.co
            if abs(co.x - cx) < 0.02:
                key = round(co.y / 0.012)
                ridge[key] = max(ridge.get(key, -1.0), co.z)
        keys = sorted(ridge)
        top = max(ridge.values())
        # The crest runs over the crown only, where the dome is within 9 cm of its top.
        keys = [k for k in keys if ridge[k] > top - 0.09]
        verts, faces = [], []
        for k in keys:
            y, z = k * 0.012, ridge[k] + 0.006
            verts += [(cx - 0.012, y, z), (cx + 0.012, y, z)]
        for k in range(len(keys) - 1):
            a = 2 * k
            faces.append((a, a + 1, a + 3, a + 2))
        holder = from_pydata("crest_root", verts, faces, leather("crest_root", hex_root))
        add_mods(holder, 0.03, 1, offset=1.0)
        emitter = from_pydata("crest_hair", [(x, y, z + 0.028) for x, y, z in verts], faces, holder.data.materials[0])
        emitter.modifiers.new("hair", "PARTICLE_SYSTEM")
        ps = emitter.particle_systems[0].settings
        ps.type = "HAIR"
        ps.use_advanced_hair = True
        ps.count = 3000
        c = 0.13 / 4.0
        ps.normal_factor = 0.0
        ps.object_align_factor = (0.0, 0.12 * c, 1.0 * c)
        ps.factor_random = 0.15 * c
        ps.hair_step = 6
        ps.child_type = "INTERPOLATED"
        ps.rendered_child_count = 12
        ps.clump_factor = 0.4
        ps.roughness_1 = 0.01
        ps.roughness_2 = 0.012
        ps.roughness_endpoint = 0.01
        ps.root_radius = 1.0
        ps.tip_radius = 0.2
        ps.radius_scale = 0.0006
        ps.use_close_tip = True
        # A plain matte dyed fibre: the hair BSDF's glints turned the dark red pink.
        mat, nodes, links, bsdf = _new_material("crest_hair")
        bsdf.inputs["Base Color"].default_value = lin(color)
        bsdf.inputs["Roughness"].default_value = 0.65
        emitter.data.materials.append(mat)
        ps.material = len(emitter.data.materials)
        emitter.show_instancer_for_render = False
        return [holder, emitter]

    def headcloth(self, material, length=0.22, name="nemes"):
        """A cloth headdress: the skull covered, falling in lappets behind the ears to the chest."""
        p = self.p
        eye = p["eye"]
        def keep(i, co):
            d = self.dom[i]
            if d not in HEAD | {"neck01", "neck02", "neck03"}:
                return False
            face = co.y < eye.y + 0.06 and co.z < eye.z + 0.04 and abs(co.x - eye.x) < 0.065
            return not face and co.z > eye.z - length and not (co.y < eye.y + 0.02 and co.z < eye.z - 0.03)
        def flare(co):
            # The sides stand out stiffly behind the ears and widen towards the shoulders.
            drop = max(0.0, min(1.0, (eye.z + 0.03 - co.z) / 0.13))
            side = 1.0 if co.x > eye.x else -1.0
            return Vector((side * 0.05 * drop, 0.012 * drop, 0.0))
        return shell(self.body, name, keep, 0.02, 0.004, material, iron=6, push=flare)

    # Arms.
    def spear(self, shaft_mat, head_mat, length=2.4, blade=0.32):
        h = self.p["grip.R"]
        base = Vector((h.x, h.y + 0.005, 0.03))
        tip = Vector((h.x - 0.02, h.y - 0.01, base.z + length))
        axis = (tip - base).normalized()
        out = [cylinder("spear_shaft", base, tip, 0.017, shaft_mat, 20, 0.014)]
        out.append(cylinder("spear_socket", tip - axis * 0.1, tip, 0.019, head_mat, 20, 0.015))
        out.append(cylinder("spear_butt", base, base + axis * 0.08, 0.019, head_mat, 20))
        out.append(sphere("spear_blade", tip + axis * blade / 2, blade / 2, head_mat, (0.17, 0.035, 1.0)))
        return out

    def sword(self, grip_mat, metal_mat, scabbard_mat):
        p = self.p
        hand = p["hand.L"]
        hilt = hand + Vector((0.0, 0.0, -0.02))
        down = Vector((0.06, 0.45, -1.0)).normalized()
        out = [cylinder("scabbard", hilt + down * 0.06, hilt + down * 0.72, 0.026, scabbard_mat, 16, 0.02)]
        out.append(cylinder("scabbard_chape", hilt + down * 0.66, hilt + down * 0.74, 0.024, metal_mat, 16, 0.012))
        out.append(box("guard", hilt + down * 0.05, (0.11, 0.035, 0.022), metal_mat, down.to_track_quat("Z", "Y").to_matrix(), bevel=0.004))
        out.append(cylinder("grip", hilt + down * 0.04, hilt - down * 0.09, 0.015, grip_mat, 12))
        out.append(sphere("pommel", hilt - down * 0.11, 0.028, metal_mat))
        return out


# --- cloth --------------------------------------------------------------------------------------

def drape(obj, colliders, pin_above, frames=45, cuts=1, stiffness=12.0, bending=0.6, mass=0.3):
    """Let a built garment fall under its own weight onto the body: pinned along everything
    above `pin_above` (world height), simulated for `frames` and applied, so it hangs and folds
    over legs, hips and back the way cloth does instead of keeping its built shape."""
    scene = bpy.context.scene
    if cuts:
        bm = bmesh.new()
        bm.from_mesh(obj.data)
        bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=cuts, use_grid_fill=True)
        bm.to_mesh(obj.data)
        bm.free()
    world = obj.matrix_world
    pins = obj.vertex_groups.new(name="pin")
    top = [v.index for v in obj.data.vertices if (world @ v.co).z > pin_above]
    pins.add(top, 1.0, "REPLACE")
    hits = []
    for body in colliders:
        mod = body.modifiers.new("collide", "COLLISION")
        # First in the stack: collide with the base mesh, not its subdivided render copy.
        with bpy.context.temp_override(object=body):
            bpy.ops.object.modifier_move_to_index(modifier=mod.name, index=0)
        body.collision.thickness_outer = 0.008
        body.collision.cloth_friction = 8.0
        hits.append((body, mod))
    cloth = obj.modifiers.new("cloth", "CLOTH")
    with bpy.context.temp_override(object=obj):
        bpy.ops.object.modifier_move_to_index(modifier=cloth.name, index=0)
    s = cloth.settings
    s.quality = 6
    s.mass = mass
    s.tension_stiffness = s.compression_stiffness = s.shear_stiffness = stiffness
    s.bending_stiffness = bending
    s.air_damping = 2.0
    s.vertex_group_mass = "pin"
    cloth.collision_settings.distance_min = 0.006
    cloth.collision_settings.use_self_collision = False
    cloth.point_cache.frame_start = 1
    cloth.point_cache.frame_end = frames
    scene.frame_start, scene.frame_end = 1, frames
    for f in range(1, frames + 1):
        scene.frame_set(f)
    with bpy.context.temp_override(object=obj, active_object=obj):
        bpy.ops.object.modifier_apply(modifier=cloth.name)
    for body, mod in hits:
        body.modifiers.remove(mod)
    if "pin" in obj.vertex_groups:
        obj.vertex_groups.remove(obj.vertex_groups["pin"])
    scene.frame_set(1)
    return obj

"""Object icons for research, equipment, items and trade goods, into public/assets/icons/.

    blender -b --python tools/blender/render_icons.py --
    blender -b --python tools/blender/render_icons.py -- --only sword,anvil --samples 32

Each is a small still life built from the art kit's primitives and lit like the soldier portraits,
so the panels look like one game. Backgrounds are transparent; the UI's frame supplies them.
"""

import argparse
import math
import os
import random
import sys

import bmesh

import bpy
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import render_portraits as base  # noqa: E402
from art_kit import rig  # noqa: E402
from art_kit.figures import limb  # noqa: E402
from art_kit.geometry import block, box, cylinder, from_bmesh, icosphere, lathe, polygon_prism, rough_rock  # noqa: E402

OUT = os.path.join(base.ROOT, "public", "assets", "icons")
SIZE = 192


def mat(color, metal=0.0, rough=0.6, emit=0.0, kind="plain"):
    """A worn surface rather than a flat plastic fill: the colour drifts in patches, roughness
    breaks up, and a fine relief catches the light. `kind` adds wood grain, end grain, stone
    pitting or cloth weave."""
    material = bpy.data.materials.new(f"{color}_{kind}")
    material.use_nodes = True
    nodes, links = material.node_tree.nodes, material.node_tree.links
    node = nodes["Principled BSDF"]
    value = color.lstrip("#")
    rgb = [pow(int(value[i:i + 2], 16) / 255, 2.2) for i in (0, 2, 4)]
    coord = nodes.new("ShaderNodeTexCoord")

    def noise(scale, detail=6.0, vector=None, roughness=0.6):
        tex = nodes.new("ShaderNodeTexNoise")
        tex.inputs["Scale"].default_value = scale
        tex.inputs["Detail"].default_value = detail
        tex.inputs["Roughness"].default_value = roughness
        links.new(vector or coord.outputs["Object"], tex.inputs["Vector"])
        return tex.outputs["Fac"]

    def stretched(sx, sy, sz):
        mapping = nodes.new("ShaderNodeMapping")
        mapping.inputs["Scale"].default_value = (sx, sy, sz)
        links.new(coord.outputs["Object"], mapping.inputs["Vector"])
        return mapping.outputs["Vector"]

    pattern = noise(5.0)
    relief_source = noise(60.0, 4.0)
    relief_strength = 0.12 if metal else 0.2
    dark_factor = 0.72 if metal else 0.62
    if kind == "wood":
        wave = nodes.new("ShaderNodeTexWave")
        wave.inputs["Scale"].default_value = 3.0
        wave.inputs["Distortion"].default_value = 6.0
        wave.inputs["Detail"].default_value = 3.0
        links.new(stretched(1.0, 1.0, 0.15), wave.inputs["Vector"])
        pattern = wave.outputs["Fac"]
        relief_source, relief_strength, dark_factor = wave.outputs["Fac"], 0.35, 0.55
    elif kind == "endgrain":
        wave = nodes.new("ShaderNodeTexWave")
        wave.wave_type = "RINGS"
        wave.rings_direction = "X"
        wave.inputs["Scale"].default_value = 6.0
        wave.inputs["Distortion"].default_value = 2.5
        links.new(coord.outputs["Object"], wave.inputs["Vector"])
        pattern = wave.outputs["Fac"]
        relief_source, relief_strength, dark_factor = wave.outputs["Fac"], 0.3, 0.6
    elif kind == "stone":
        cells = nodes.new("ShaderNodeTexVoronoi")
        cells.inputs["Scale"].default_value = 9.0
        links.new(coord.outputs["Object"], cells.inputs["Vector"])
        relief_source, relief_strength, dark_factor = noise(22.0, 10.0, roughness=0.75), 0.6, 0.6
    elif kind == "cloth":
        relief_source, relief_strength = noise(180.0, 2.0), 0.25
    ramp = nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.3
    ramp.color_ramp.elements[0].color = (*[c * dark_factor for c in rgb], 1)
    ramp.color_ramp.elements[1].position = 0.75
    ramp.color_ramp.elements[1].color = (*[min(1.0, c * 1.12) for c in rgb], 1)
    links.new(pattern, ramp.inputs["Fac"])
    # Dirt settles in the crevices: ambient occlusion darkens the base colour where it gathers.
    occlusion = nodes.new("ShaderNodeAmbientOcclusion")
    occlusion.inputs["Distance"].default_value = 0.12
    links.new(ramp.outputs["Color"], occlusion.inputs["Color"])
    grime = nodes.new("ShaderNodeMix")
    grime.data_type = "RGBA"
    grime.blend_type = "MULTIPLY"
    links.new(occlusion.outputs["AO"], grime.inputs[0])
    grime.inputs[6].default_value = (*[c * 0.45 for c in rgb], 1)
    links.new(ramp.outputs["Color"], grime.inputs[7])
    flip = nodes.new("ShaderNodeMath")
    flip.operation = "SUBTRACT"
    flip.inputs[0].default_value = 1.0
    links.new(occlusion.outputs["AO"], flip.inputs[1])
    final = nodes.new("ShaderNodeMix")
    final.data_type = "RGBA"
    links.new(flip.outputs[0], final.inputs[0])
    links.new(ramp.outputs["Color"], final.inputs[6])
    links.new(grime.outputs[2], final.inputs[7])
    links.new(final.outputs[2], node.inputs["Base Color"])
    spread = nodes.new("ShaderNodeMapRange")
    spread.inputs["To Min"].default_value = rough
    spread.inputs["To Max"].default_value = min(1.0, rough + (0.18 if metal else 0.25))
    links.new(noise(14.0), spread.inputs["Value"])
    links.new(spread.outputs["Result"], node.inputs["Roughness"])
    node.inputs["Metallic"].default_value = metal
    bump = nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = relief_strength
    bump.inputs["Distance"].default_value = 0.02
    links.new(relief_source, bump.inputs["Height"])
    links.new(bump.outputs["Normal"], node.inputs["Normal"])
    if emit:
        # Fire is light, not paint: no diffuse colour to wash it pale under AgX.
        for link in list(node.inputs["Base Color"].links):
            links.remove(link)
        node.inputs["Base Color"].default_value = (0, 0, 0, 1)
        node.inputs["Specular IOR Level"].default_value = 0.0
        node.inputs["Emission Color"].default_value = (*rgb, 1)
        node.inputs["Emission Strength"].default_value = emit
    return material


def palette():
    return {
        "steel": mat("#b9bcc0", 1, 0.32), "iron": mat("#55585c", 1, 0.5), "gold": mat("#d9ae4a", 1, 0.28), "bronze": mat("#a9743a", 1, 0.38),
        "silver": mat("#dfe2e6", 1, 0.2), "wood": mat("#8a5a2e", kind="wood"), "dark": mat("#4e3119", kind="wood"), "leather": mat("#6b4324", 0, 0.7, kind="cloth"), "red": mat("#a81f1b"),
        "paper": mat("#e6d9b4", 0, 0.8, kind="cloth"), "stone": mat("#a8a294", 0, 0.85, kind="stone"), "cloth": mat("#cfc3a4", 0, 0.9, kind="cloth"), "green": mat("#3f8f4a"),
        "ruby": mat("#b31d2c", 0, 0.12), "emerald": mat("#1f9a5a", 0, 0.12), "amber": mat("#d98a1f", 0, 0.15), "agate": mat("#a3543f", 0, 0.2),
        "coral": mat("#e0603f", 0, 0.65), "nut": mat("#8f6a3f", 0, 0.8), "white": mat("#ece6d6", 0, 0.75), "blue": mat("#2a5f9c"), "flame": mat("#ff5200", 0, 0.5, 1.2),
        "flame2": mat("#ffb81a", 0, 0.5, 2.2), "glass": mat("#c8dce0", 0, 0.08),
    }


def sword(m):
    polygon_prism([Vector((-0.09, -0.02, -0.25)), Vector((0.09, -0.02, -0.25)), Vector((0.07, -0.02, 0.8)), Vector((0, -0.02, 0.98)), Vector((-0.07, -0.02, 0.8))], Vector((0, -0.02, 0)), Vector((0, 0.02, 0)), m["steel"])
    block(-0.3, -0.05, -0.32, 0.3, 0.05, -0.24, m["gold"], bevel=0.015)
    limb((0, 0, -0.32), (0, 0, -0.7), 0.04, 0.04, m["leather"])
    icosphere((0, 0, -0.76), 0.08, m["gold"])


def plow(m):
    limb((-0.75, 0, 0.55), (0.1, 0, -0.1), 0.05, 0.06, m["wood"])
    limb((0.1, 0, -0.1), (0.72, 0, -0.1), 0.045, 0.045, m["dark"])
    limb((-0.15, 0, 0.1), (0.05, 0, -0.45), 0.04, 0.04, m["wood"])
    polygon_prism([Vector((-0.2, -0.05, -0.65)), Vector((0.42, -0.05, -0.62)), Vector((0.05, -0.05, -0.32)), Vector((-0.12, -0.05, -0.32))], Vector((0, -0.05, 0)), Vector((0, 0.05, 0)), m["iron"])
    limb((-0.75, 0, 0.55), (-0.85, 0, 0.8), 0.04, 0.03, m["dark"])
    for k in range(3):
        icosphere((0.35 + k * 0.18, -0.02, -0.72), 0.09, m["dark"], squash=0.5)


def saw(m):
    limb((-0.8, 0, 0.5), (0.8, 0, 0.5), 0.045, 0.045, m["wood"])
    limb((-0.7, 0, 0.5), (-0.7, 0, -0.4), 0.05, 0.05, m["wood"])
    limb((0.7, 0, 0.5), (0.7, 0, -0.4), 0.05, 0.05, m["wood"])
    teeth = [Vector((-0.7, -0.012, -0.22)), Vector((0.7, -0.012, -0.22))]
    for k in range(14):
        x = 0.7 - (k + 0.5) * 0.1
        teeth += [Vector((x + 0.05, -0.012, -0.4)), Vector((x - 0.05, -0.012, -0.34))]
    polygon_prism(teeth, Vector((0, -0.012, 0)), Vector((0, 0.012, 0)), m["steel"])
    limb((-0.7, 0, 0.25), (0.7, 0, 0.25), 0.012, 0.012, m["dark"])


def pickaxe(m):
    limb((-0.2, 0, -0.85), (0.15, 0, 0.75), 0.05, 0.055, m["wood"])
    limb((0.12, 0, 0.62), (0.8, 0, 0.2), 0.065, 0.015, m["iron"])
    limb((0.12, 0, 0.62), (-0.55, 0, 0.45), 0.065, 0.015, m["iron"])
    icosphere((0.13, 0, 0.62), 0.1, m["steel"])


def ingots(m):
    for x, z, material in ((-0.42, -0.45, m["gold"]), (0.42, -0.45, m["gold"]), (0, 0.02, m["gold"]), (0.6, 0.02, m["bronze"]), (-0.6, 0.02, m["bronze"])):
        block(x - 0.28, -0.2, z, x + 0.28, 0.2, z + 0.32, material, bevel=0.05)


def hammer(m):
    limb((-0.45, 0, -0.85), (0.15, 0, 0.5), 0.05, 0.055, m["wood"])
    block(-0.25, -0.17, 0.42, 0.55, 0.17, 0.82, m["iron"], bevel=0.04)
    block(-0.32, -0.19, 0.4, -0.2, 0.19, 0.84, m["steel"], bevel=0.01)
    block(0.5, -0.19, 0.4, 0.62, 0.19, 0.84, m["steel"], bevel=0.01)
    for k in range(3):
        limb((0.4 + k * 0.13, 0, -0.45), (0.46 + k * 0.13, 0, -0.85), 0.02, 0.004, m["steel"])
        cylinder(Vector((0.4 + k * 0.13, 0, -0.45)), 0.05, 0.03, m["steel"])


def bow(m):
    points = []
    for k in range(13):
        t = -1 + k / 6
        points.append(Vector((0.42 - 0.9 * (1 - t * t) * -1 - 0.5 * 2 + 0.1, 0, t * 0.95)))
    for a, b in zip(points, points[1:]):
        limb(a, b, 0.045 - 0.018 * abs((a.z + b.z) / 2), 0.045 - 0.018 * abs((a.z + b.z) / 2), m["wood"])
    limb(points[0], points[-1], 0.008, 0.008, m["white"])
    limb((points[6].x - 0.02, 0, -0.1), (points[6].x - 0.02, 0, 0.1), 0.06, 0.06, m["leather"])
    arrow(m, Vector((points[0].x - 0.15, -0.02, 0)), Vector((points[6].x + 0.45, -0.02, 0)))


def arrow(m, tail, tip):
    direction = (tip - tail).normalized()
    limb(tail, tip - direction * 0.15, 0.024, 0.024, m["wood"])
    limb(tip - direction * 0.22, tip, 0.075, 0.006, m["steel"])
    for angle in (-1, 1):
        limb(tail + direction * 0.24, tail + Vector((angle * 0.08, 0, 0)), 0.03, 0.006, m["red"])


def arrows(m):
    for k, angle in enumerate((-20, 0, 20)):
        a = math.radians(angle)
        arrow(m, Vector((math.sin(a) * 0.7, 0.03 * k, -0.8)), Vector((-math.sin(a) * 0.55, 0.03 * k, 0.92)))
    limb((-0.2, -0.04, -0.2), (0.2, -0.04, -0.2), 0.07, 0.07, m["leather"])


def anvil(m):
    block(-0.3, -0.25, -0.75, 0.3, 0.25, -0.5, m["iron"], bevel=0.03)
    block(-0.16, -0.14, -0.5, 0.16, 0.14, -0.05, m["iron"], bevel=0.02)
    block(-0.52, -0.22, -0.05, 0.42, 0.22, 0.2, m["steel"], bevel=0.025)
    polygon_prism([Vector((0.42, -0.14, -0.04)), Vector((0.95, -0.03, 0.14)), Vector((0.42, -0.14, 0.2))], Vector((0, -0.0, 0)), Vector((0, 0.28, 0)), m["steel"])


def _flask(m, liquid):
    lathe(Vector((0, 0, -0.75)), [(0.02, 0), (0.4, 0.02), (0.55, 0.3), (0.5, 0.65), (0.2, 0.92), (0.14, 1.0), (0.14, 1.32), (0.18, 1.36)], liquid, segments=32)
    cylinder(Vector((0, 0, 0.6)), 0.12, 0.2, m["dark"])
    limb((-0.17, 0, 0.2), (0.17, 0, 0.2), 0.03, 0.03, m["gold"])


def potion_red(m):
    _flask(m, mat("#8c1a22", 0.1, 0.18))


def potion_green(m):
    _flask(m, mat("#1f6e3a", 0.1, 0.18))


def breastplate(m):
    body = lathe(Vector((0, 0, -0.85)), [(0.46, 0), (0.42, 0.3), (0.5, 0.75), (0.62, 1.2), (0.6, 1.45), (0.3, 1.6), (0.2, 1.62)], m["bronze"], segments=36)
    body.scale.y = 0.6
    limb((-0.2, -0.13, 0.76), (0.2, -0.13, 0.76), 0.05, 0.05, m["gold"])
    limb((0, -0.33, 0.42), (0, -0.28, -0.72), 0.022, 0.022, m["gold"])
    for side in (-1, 1):
        limb((side * 0.1, -0.36, 0.18), (side * 0.46, -0.3, 0.28), 0.03, 0.02, m["gold"])
        shoulder = icosphere((side * 0.66, 0, 0.6), 0.27, m["gold"], squash=0.55)
        shoulder.rotation_euler = (0, side * -0.4, 0)
    for x in (-0.3, -0.1, 0.1, 0.3):
        block(x - 0.08, -0.32, -1.02, x + 0.08, -0.22, -0.82, m["leather"], bevel=0.01)


def helm(m):
    """A crested bronze helmet: domed bowl, brow ridge, hinged cheek guards and a horsehair crest."""
    lathe(Vector((0, 0, -0.5)), [(0.5, 0.0), (0.52, 0.06), (0.53, 0.3), (0.51, 0.58), (0.43, 0.84), (0.27, 1.0), (0.0, 1.06)], m["bronze"], segments=56)
    lathe(Vector((0, 0, -0.5)), [(0.49, 0.0), (0.49, 0.05)], m["dark"], segments=56)
    bpy.ops.mesh.primitive_torus_add(major_radius=0.54, minor_radius=0.035, location=(0, 0, -0.18))
    bpy.context.object.data.materials.append(m["gold"])
    bpy.ops.object.shade_smooth()
    for side in (-1, 1):
        guard = icosphere((0, 0, 0), 0.3, m["bronze"], subdivisions=3, squash=1.45)
        guard.scale = (0.22, 1.0, 1.0)
        guard.location = (side * 0.47, -0.2, -0.58)
        guard.rotation_euler = (math.radians(-12), 0, side * math.radians(-18))
        icosphere((side * 0.5, -0.04, -0.22), 0.04, m["gold"], subdivisions=2)
    # Crest: a bronze saddle down the crown and a dense brush of dyed horsehair.
    def crown_z(y):
        return -0.5 + 1.08 * math.sqrt(max(0.0, 1 - (y / 0.55) ** 2))

    holder = [Vector((0, y, crown_z(y))) for y in (-0.45, -0.22, 0.0, 0.22, 0.45)]
    for a, b in zip(holder, holder[1:]):
        limb(a, b, 0.045, 0.045, m["gold"], segments=10)
    hair = mat("#8e1b17", 0, 0.85, kind="cloth")
    rnd = random.Random(2)
    for k in range(70):
        y = -0.45 + 0.9 * k / 69
        base_z = crown_z(y)
        top = Vector((rnd.uniform(-0.05, 0.05), y * 1.25 + 0.1, base_z + 0.32 + rnd.uniform(-0.04, 0.04)))
        limb((0, y, base_z), top, 0.03, 0.012, hair, segments=6)
    # A fall of hair down the back.
    for k in range(18):
        x = rnd.uniform(-0.06, 0.06)
        limb((x, 0.5, crown_z(0.45) + 0.2), (x * 2, 0.78 + rnd.uniform(0, 0.1), -0.1 + rnd.uniform(-0.08, 0.08)), 0.03, 0.01, hair, segments=6)


def leather_helm(m):
    lathe(Vector((0, 0, -0.32)), [(0.56, 0), (0.57, 0.35), (0.48, 0.7), (0.26, 0.95), (0.02, 1.02)], m["leather"], segments=36)
    lathe(Vector((0, 0, -0.38)), [(0.74, 0), (0.58, 0.08), (0.56, 0.1)], m["dark"], segments=36)
    for angle in (-50, 0, 50):
        a = math.radians(angle)
        limb((math.sin(a) * 0.57, -math.cos(a) * 0.57, -0.24), (math.sin(a) * 0.1, -math.cos(a) * 0.1, 0.7), 0.035, 0.03, m["bronze"])
    limb((-0.58, -0.05, -0.26), (0.58, -0.05, -0.26), 0.04, 0.04, m["bronze"])
    for side in (-1, 1):
        block(side * 0.5 - 0.07, -0.34, -0.78, side * 0.5 + 0.07, 0.1, -0.32, m["leather"], bevel=0.02)


def ring(m):
    bpy.ops.mesh.primitive_torus_add(major_radius=0.55, minor_radius=0.09, location=(0, 0, -0.18), rotation=(math.pi / 2, 0, 0))
    bpy.context.object.data.materials.append(m["gold"])
    bpy.ops.object.shade_smooth()
    cylinder(Vector((0, 0, 0.35)), 0.2, 0.16, m["gold"], radius_top=0.26)
    icosphere((0, 0, 0.6), 0.26, m["ruby"], subdivisions=1, smooth=False)


def censer(m):
    """A bronze brazier on three legs, burning."""
    lathe(Vector((0, 0, -0.25)), [(0.0, 0.0), (0.28, 0.0), (0.5, 0.12), (0.62, 0.3), (0.66, 0.36), (0.6, 0.36), (0.5, 0.24)], m["bronze"], segments=48)
    bpy.ops.mesh.primitive_torus_add(major_radius=0.64, minor_radius=0.03, location=(0, 0, 0.11))
    bpy.context.object.data.materials.append(m["gold"])
    bpy.ops.object.shade_smooth()
    for k in range(3):
        a = k / 3 * math.tau + 0.5
        top = Vector((math.cos(a) * 0.36, math.sin(a) * 0.36, -0.22))
        foot = Vector((math.cos(a) * 0.62, math.sin(a) * 0.62, -0.95))
        limb(top, foot, 0.04, 0.03, m["bronze"], segments=10)
        icosphere(foot, 0.06, m["gold"], subdivisions=2, squash=0.6)
    rough_rock((0, 0, 0.05), 0.42, mat("#2a1d14", 0, 0.9, kind="stone"), squash=0.35, seed=4, subdivisions=3)
    rnd = random.Random(9)
    for k in range(9):
        a = rnd.uniform(0, math.tau)
        r = rnd.uniform(0.0, 0.3)
        height = rnd.uniform(0.45, 0.95) * (1.2 - r)
        base = Vector((math.cos(a) * r, math.sin(a) * r, 0.08))
        tongue = lathe(base, [(0.14, 0.0), (0.12, height * 0.35), (0.06, height * 0.75), (0.0, height)], m["flame"], segments=12)
        tongue.rotation_euler = (rnd.uniform(-0.15, 0.15), rnd.uniform(-0.15, 0.15), 0)
    lathe(Vector((0, -0.05, 0.08)), [(0.2, 0.0), (0.15, 0.3), (0.0, 0.62)], m["flame2"], segments=16)


def chest(m):
    block(-0.68, -0.42, -0.6, 0.68, 0.42, 0.05, m["wood"], bevel=0.02)
    cylinder(Vector((-0.68, 0, 0.05)), 0.42, 1.36, m["dark"], axis="X", segments=28)
    for x in (-0.48, 0.48):
        block(x - 0.07, -0.44, -0.6, x + 0.07, 0.44, 0.1, m["gold"], bevel=0.01)
    block(-0.14, -0.46, -0.12, 0.14, -0.4, 0.2, m["gold"], bevel=0.01)


def hourglass(m):
    for z in (-0.85, 0.75):
        cylinder(Vector((0, 0, z)), 0.52, 0.1, m["wood"])
    for side in (-1, 1):
        limb((side * 0.44, 0, -0.78), (side * 0.44, 0, 0.78), 0.035, 0.035, m["gold"])
    lathe(Vector((0, 0, -0.75)), [(0.02, 0), (0.36, 0.02), (0.38, 0.32), (0.05, 0.75), (0.38, 1.18), (0.36, 1.48), (0.02, 1.5)], m["glass"], segments=28)
    lathe(Vector((0, 0, -0.72)), [(0.02, 0), (0.3, 0.02), (0.22, 0.3), (0.02, 0.42)], m["amber"], segments=24)
    lathe(Vector((0, 0, 0.1)), [(0.04, 0), (0.28, 0.32), (0.02, 0.36)], m["amber"], segments=24)


def scroll(m):
    block(-0.5, -0.02, -0.55, 0.5, 0.02, 0.55, m["paper"])
    for z in (-0.6, 0.6):
        cylinder(Vector((-0.6, 0, z)), 0.1, 1.2, m["paper"], axis="X", segments=20)
        cylinder(Vector((-0.72, 0, z)), 0.05, 1.44, m["wood"], axis="X", segments=12)
    for k in range(5):
        block(-0.34, -0.03, 0.32 - k * 0.16, 0.34 - (k % 2) * 0.14, -0.022, 0.36 - k * 0.16, m["dark"])


def herb(m):
    limb((0, 0, -0.85), (0, 0, 0.2), 0.03, 0.025, m["green"])
    for k in range(10):
        a = k / 10 * math.tau
        limb((0, 0, 0.25), (math.cos(a) * 0.55, math.sin(a) * 0.55, 0.42 + (k % 2) * 0.12), 0.05, 0.13, m["white"])
    icosphere((0, 0, 0.42), 0.16, m["amber"])
    for side in (-1, 1):
        limb((0, 0, -0.4), (side * 0.5, 0, -0.18), 0.02, 0.09, m["green"])


def coral(m):
    def branch(a, angle, length, depth):
        b = a + Vector((math.sin(angle) * length, 0, math.cos(angle) * length))
        limb(a, b, 0.05 + depth * 0.018, 0.035 + depth * 0.015, m["coral"])
        if depth:
            branch(b, angle - 0.52, length * 0.72, depth - 1)
            branch(b, angle + 0.52, length * 0.72, depth - 1)
    branch(Vector((0, 0, -0.85)), 0, 0.55, 3)
    icosphere((0, 0, -0.88), 0.28, m["stone"], squash=0.4)


def gem(m, material):
    icosphere((0, 0, 0), 0.72, material, subdivisions=1, smooth=False, squash=0.8)


def agate(m):
    gem(m, m["agate"])


def amber(m):
    icosphere((0, 0, 0), 0.68, m["amber"], subdivisions=3, squash=0.75, jitter=0.05, seed=3)


def crown(m):
    points = 8
    lathe(Vector((0, 0, -0.4)), [(0.62, 0), (0.68, 0.32), (0.62, 0.34), (0.56, 0.02)], m["gold"], segments=40)
    for k in range(points):
        a = k / points * math.tau
        c, s = math.cos(a) * 0.65, math.sin(a) * 0.65
        limb((c, s, -0.1), (c * 1.1, s * 1.1, 0.42), 0.09, 0.02, m["gold"])
        icosphere((c * 1.1, s * 1.1, 0.47), 0.06, m["ruby"] if k % 2 else m["emerald"])


def statue(m):
    block(-0.42, -0.42, -0.9, 0.42, 0.42, -0.65, m["stone"], bevel=0.02)
    lathe(Vector((0, 0, -0.65)), [(0.28, 0), (0.22, 0.45), (0.28, 0.85), (0.24, 1.08), (0.08, 1.14)], m["bronze"], segments=24)
    icosphere((0, 0, 0.66), 0.17, m["bronze"])
    limb((0.24, 0, 0.32), (0.5, 0, 0.75), 0.06, 0.045, m["bronze"])
    limb((-0.24, 0, 0.32), (-0.34, 0, -0.1), 0.06, 0.045, m["bronze"])


def silver(m):
    for x, z in ((-0.42, -0.45), (0.42, -0.45), (0, 0.02)):
        block(x - 0.32, -0.2, z, x + 0.32, 0.2, z + 0.32, m["silver"], bevel=0.05)


def lute(m):
    lathe(Vector((0, 0, -0.85)), [(0.02, 0), (0.45, 0.2), (0.5, 0.5), (0.3, 0.92), (0.06, 1.05)], m["wood"], segments=32)
    limb((0, 0, 0.1), (0, 0, 0.95), 0.05, 0.04, m["dark"])
    block(-0.1, -0.05, 0.9, 0.1, 0.05, 1.05, m["dark"], bevel=0.01)
    cylinder(Vector((0, 0, -0.35)), 0.15, 0.02, m["dark"], axis="Y")
    for x in (-0.03, 0, 0.03):
        limb((x, -0.42, -0.5), (x, -0.06, 0.95), 0.005, 0.005, m["white"])


def jug(m):
    lathe(Vector((0, 0, -0.85)), [(0.02, 0), (0.34, 0.02), (0.5, 0.45), (0.42, 0.92), (0.16, 1.2), (0.17, 1.55), (0.22, 1.6)], m["bronze"], segments=32)
    limb((0.18, 0, 0.62), (0.58, 0, 0.42), 0.04, 0.04, m["bronze"])
    limb((0.58, 0, 0.42), (0.44, 0, -0.08), 0.04, 0.04, m["bronze"])
    cylinder(Vector((0, 0, 0.72)), 0.14, 0.18, m["dark"])


def walnut(m):
    for x, z, r in ((-0.32, -0.3, 0.42), (0.36, -0.28, 0.4), (0.02, 0.28, 0.42)):
        icosphere((x, 0, z), r, m["nut"], subdivisions=3, squash=0.9, jitter=0.03, seed=int(r * 100))
        limb((x, -r * 0.92, z - r * 0.9), (x, -r * 0.92, z + r * 0.9), 0.015, 0.015, m["dark"])


def linen(m):
    cylinder(Vector((-0.7, 0, -0.4)), 0.42, 1.4, m["cloth"], axis="X", segments=28)
    block(-0.6, -0.42, -0.86, 0.6, 0.1, -0.82, m["cloth"])
    for x in (-0.38, 0.38):
        cylinder(Vector((x - 0.04, 0, -0.4)), 0.44, 0.08, m["red"], axis="X", segments=28)
    icosphere((0, 0, 0.05), 0.001, m["cloth"])


# ---- Hero kit: the other equipment slots, mana potions and skills ---------------------------


def _torus(major, minor, location, rotation, material, scale=(1, 1, 1)):
    bpy.ops.mesh.primitive_torus_add(major_radius=major, minor_radius=minor, location=location, rotation=rotation, major_segments=64, minor_segments=16)
    obj = bpy.context.object
    obj.scale = scale
    obj.data.materials.append(material)
    bpy.ops.object.shade_smooth()
    return obj


def belt(m):
    """A coiled leather war belt with a bronze buckle and studs."""
    _torus(0.62, 0.075, (0, 0.05, -0.25), (math.radians(68), 0, 0), m["leather"], (1, 1, 2.2))
    _torus(0.5, 0.07, (0.05, 0.12, -0.05), (math.radians(68), 0, 0), m["leather"], (1, 1, 2.2))
    block(-0.2, -0.62, -0.5, 0.2, -0.52, -0.08, m["bronze"], bevel=0.03)
    block(-0.12, -0.66, -0.42, 0.12, -0.6, -0.16, m["leather"], bevel=0.01)
    limb((0, -0.66, -0.29), (0.16, -0.66, -0.29), 0.022, 0.022, m["gold"], segments=8)
    for k in range(7):
        a = math.radians(200 + k * 20)
        icosphere((math.cos(a) * 0.62, 0.05 + math.sin(a) * 0.24, -0.25 - math.sin(a) * 0.55), 0.04, m["gold"], subdivisions=1)


def greaves(m):
    """A pair of bronze leg guards with knee caps."""
    for side, depth in ((-1, 0.12), (1, -0.12)):
        guard = lathe(Vector((side * 0.3, depth, -0.85)), [(0.18, 0.0), (0.24, 0.35), (0.27, 0.8), (0.24, 1.25), (0.26, 1.5)], m["bronze"], segments=36)
        guard.scale.y = 0.55
        icosphere((side * 0.3, depth - 0.12, 0.45), 0.2, m["gold"], squash=0.8)
        for z in (-0.55, 0.15):
            limb((side * 0.3 - 0.26, depth - 0.02, z), (side * 0.3 + 0.26, depth - 0.02, z), 0.025, 0.025, m["leather"], segments=8)


def boots(m):
    """Leather riding boots with bronze-studded cuffs."""
    for side, depth in ((-1, 0.15), (1, -0.15)):
        x = side * 0.32
        limb((x, depth, 0.75), (x, depth, -0.55), 0.2, 0.17, m["leather"], segments=24)
        foot = icosphere((x - 0.2, depth, -0.68), 0.26, m["leather"], squash=0.55)
        foot.scale.x = 1.6
        block(x - 0.08, depth - 0.2, -0.86, x + 0.2, depth + 0.2, -0.74, m["dark"], bevel=0.02)
        limb((x, depth, 0.62), (x, depth, 0.82), 0.23, 0.23, m["bronze"], segments=24)
        for k in range(5):
            a = math.radians(-150 + k * 30)
            icosphere((x + math.cos(a) * 0.23, depth + math.sin(a) * 0.23, 0.72), 0.03, m["gold"], subdivisions=1)


def earring(m):
    """A gold hoop with a hanging ruby drop."""
    _torus(0.38, 0.045, (0, 0, 0.35), (math.pi / 2, 0, 0), m["gold"])
    limb((0, 0, -0.03), (0, 0, -0.25), 0.03, 0.03, m["gold"], segments=8)
    icosphere((0, 0, -0.32), 0.07, m["gold"], subdivisions=2)
    drop = icosphere((0, 0, -0.6), 0.22, m["ruby"], subdivisions=2, smooth=False)
    drop.scale.z = 1.4
    for k in range(6):
        a = k / 6 * math.tau
        icosphere((math.cos(a) * 0.38, 0, 0.35 + math.sin(a) * 0.38), 0.04, m["gold"], subdivisions=1)


def necklace(m):
    """A chain of gold beads hanging in a loop, with a pendant set with an emerald."""
    for k in range(33):
        t = -1 + 2 * k / 32
        a = t * math.radians(150)
        icosphere((math.sin(a) * 0.62, -0.12 * math.cos(a), 0.15 - math.cos(a) * 0.5), 0.055, m["gold"], subdivisions=2)
    limb((0, -0.12, -0.38), (0, -0.12, -0.48), 0.03, 0.03, m["gold"], segments=8)
    _torus(0.24, 0.04, (0, -0.12, -0.72), (math.pi / 2, 0, 0), m["gold"])
    cylinder(Vector((0, -0.08, -0.72)), 0.22, 0.04, m["bronze"], axis="Y", segments=36)
    gem = icosphere((0, -0.16, -0.72), 0.17, m["emerald"], subdivisions=1, smooth=False)
    gem.scale.y = 0.6


def gauntlets(m):
    """An iron gauntlet, fingers half closed, with a flared cuff."""
    block(-0.32, -0.14, -0.35, 0.3, 0.14, 0.25, m["steel"], bevel=0.1)
    for k in range(4):
        x = -0.24 + k * 0.16
        top = 0.25
        for seg in range(3):
            a = Vector((x, -0.02 - seg * 0.05, top + seg * 0.2))
            b = Vector((x, -0.06 - (seg + 1) * 0.05, top + (seg + 1) * 0.2))
            limb(a, b, 0.07, 0.065, m["steel"], segments=12)
    limb((0.32, -0.04, -0.1), (0.5, -0.16, 0.22), 0.08, 0.07, m["steel"], segments=12)
    lathe(Vector((0, 0, -0.95)), [(0.42, 0.0), (0.36, 0.3), (0.3, 0.6)], m["iron"], segments=36)
    _torus(0.31, 0.035, (0, 0, -0.35), (0, 0, 0), m["gold"])
    _torus(0.42, 0.035, (0, 0, -0.95), (0, 0, 0), m["gold"])


def potion_blue(m):
    _flask(m, mat("#1f4c9c", 0.1, 0.18))


def skill_book(m):
    """A leather-bound book of war, gilt at the corners."""
    cover = mat("#6e1c16", 0, 0.6, kind="cloth")
    block(-0.62, -0.18, -0.8, 0.62, 0.18, 0.8, m["paper"], bevel=0.02)
    block(-0.68, -0.24, -0.86, 0.68, -0.18, 0.86, cover, bevel=0.03)
    block(-0.68, 0.18, -0.86, 0.68, 0.24, 0.86, cover, bevel=0.03)
    block(-0.72, -0.24, -0.86, -0.62, 0.24, 0.86, cover, bevel=0.04)
    for x in (-0.6, 0.6):
        for z in (-0.78, 0.78):
            block(x - 0.1, -0.27, z - 0.1, x + 0.1, -0.22, z + 0.1, m["gold"], bevel=0.02)
    _torus(0.26, 0.03, (0, -0.27, 0.05), (math.pi / 2, 0, 0), m["gold"])
    icosphere((0, -0.29, 0.05), 0.1, m["ruby"], subdivisions=1, smooth=False)


def skill_charge(m):
    """A cavalry lance couched for the charge, with a forked pennant streaming back."""
    limb((-0.95, 0, -0.85), (0.62, 0, 0.6), 0.075, 0.05, m["wood"], segments=14)
    limb((0.55, 0, 0.53), (0.95, 0, 0.92), 0.1, 0.005, m["steel"], segments=14)
    limb((0.5, 0, 0.48), (0.58, 0, 0.56), 0.065, 0.065, m["gold"], segments=14)
    grip = Vector((-0.55, 0, -0.47))
    limb(grip - Vector((0.12, 0, 0.11)), grip + Vector((0.12, 0, 0.11)), 0.085, 0.085, m["leather"], segments=14)
    guard = lathe(grip + Vector((0.15, 0, 0.14)), [(0.06, 0.0), (0.28, 0.12), (0.08, 0.32)], m["iron"], segments=28)
    guard.rotation_euler = (0, math.radians(47), 0)
    flag = cloth_sheet(0.62, 0.36, m["red"], waves=2.2, depth=0.06, notch=0.45)
    flag.rotation_euler = (0, math.radians(-42) + math.pi, 0)
    flag.location = (0.45, 0, 0.38)


def skill_wall(m):
    """A curved tower shield with an iron rim and boss."""
    paint = mat("#5a1612", 0, 0.65)
    bm = bmesh.new()
    rows, cols = 12, 10
    verts = [[bm.verts.new(((c / cols - 0.5) * 1.1, 0.25 * ((c / cols - 0.5) * 2) ** 2, (r / rows - 0.5) * 1.7)) for c in range(cols + 1)] for r in range(rows + 1)]
    for r in range(rows):
        for c in range(cols):
            bm.faces.new((verts[r][c], verts[r][c + 1], verts[r + 1][c + 1], verts[r + 1][c]))
    shield = from_bmesh(bm, "tower", paint, 0.0, True)
    shield.modifiers.new("solid", "SOLIDIFY").thickness = 0.06
    for z in (-0.86, 0.86):
        limb((-0.56, 0.24, z), (0.56, 0.24, z), 0.035, 0.035, m["iron"], segments=8)
    for x in (-0.56, 0.56):
        limb((x, 0.25, -0.86), (x, 0.25, 0.86), 0.035, 0.035, m["iron"], segments=8)
    lathe(Vector((0, -0.04, 0)), [(0.24, 0.0), (0.2, -0.06), (0.1, -0.13), (0.0, -0.15)], m["bronze"], segments=36).rotation_euler = (math.pi / 2, 0, 0)
    limb((0, -0.02, -0.82), (0, -0.02, 0.82), 0.03, 0.03, m["gold"], segments=8)
    limb((-0.52, -0.01, 0), (0.52, -0.01, 0), 0.03, 0.03, m["gold"], segments=8)


def skill_rally(m):
    """A curved war horn of pale horn, banded in bronze, with a gilt bell."""
    points = []
    for k in range(15):
        t = k / 14
        a = math.radians(-10 + t * 190)
        points.append((Vector((math.cos(a) * 0.68, 0, math.sin(a) * 0.62 - 0.15)), 0.05 + 0.27 * t ** 1.5))
    for (a, ra), (b, rb) in zip(points, points[1:]):
        limb(a, b, ra, rb, m["white"], segments=28)
    for index in (4, 8, 12):
        point, radius = points[index]
        nxt = points[index + 1][0]
        d = (nxt - point).normalized() * 0.03
        limb(point - d, point + d, radius + 0.03, radius + 0.03, m["bronze"], segments=28)
    end, radius = points[-1]
    d = (end - points[-2][0]).normalized()
    limb(end, end + d * 0.12, radius + 0.02, radius + 0.06, m["gold"], segments=28)
    limb(points[0][0], points[0][0] - Vector((0, 0, 0.1)), 0.06, 0.07, m["gold"], segments=16)


def skill_drum(m):
    """A war drum with a hide head, laced sides and crossed sticks."""
    cylinder(Vector((0, 0, -0.7)), 0.62, 0.95, m["wood"], segments=40)
    cylinder(Vector((0, 0, 0.25)), 0.63, 0.04, mat("#d9c9a0", 0, 0.7, kind="cloth"), segments=40)
    for z in (-0.72, 0.22):
        _torus(0.64, 0.035, (0, 0, z + 0.04), (0, 0, 0), m["bronze"])
    for k in range(14):
        a = k / 14 * math.tau
        b = a + math.tau / 28
        limb((math.cos(a) * 0.64, math.sin(a) * 0.64, 0.2), (math.cos(b) * 0.64, math.sin(b) * 0.64, -0.66), 0.012, 0.012, m["red"], segments=6)
    for side in (-1, 1):
        limb((side * 0.75, -0.3, 0.95), (side * -0.1, -0.1, 0.3), 0.03, 0.025, m["dark"], segments=10)
        icosphere((side * -0.12, -0.1, 0.3), 0.07, m["leather"])


def skill_fire(m):
    """Three arrows, heads wrapped in burning pitch."""
    rnd = random.Random(5)
    for k, angle in enumerate((-22, 0, 22)):
        a = math.radians(angle)
        tip = Vector((-math.sin(a) * 0.5, 0.03 * k, 0.55))
        arrow(m, Vector((math.sin(a) * 0.62, 0.03 * k, -0.95)), tip)
        icosphere(tip - Vector((-math.sin(a) * 0.12, 0, 0.22)), 0.07, mat("#2a1a10", 0, 0.9), squash=1.5)
        for j in range(5):
            base = tip - Vector((-math.sin(a) * 0.12, 0, 0.24)) + Vector((rnd.uniform(-0.04, 0.04), rnd.uniform(-0.04, 0.04), 0))
            height = rnd.uniform(0.3, 0.55)
            tongue = lathe(base, [(0.07, 0.0), (0.06, height * 0.4), (0.03, height * 0.8), (0.0, height)], m["flame"], segments=10)
            tongue.rotation_euler = (rnd.uniform(-0.2, 0.2), rnd.uniform(-0.25, 0.25), 0)
        lathe(tip - Vector((-math.sin(a) * 0.12, 0.03, 0.22)), [(0.05, 0.0), (0.035, 0.15), (0.0, 0.3)], m["flame2"], segments=10)


def skill_banner(m):
    """A war banner on a crossbar pole, topped with a gilt finial."""
    limb((0, 0, -0.95), (0, 0, 0.9), 0.035, 0.03, m["dark"], segments=10)
    limb((-0.02, 0, 0.72), (0.72, 0, 0.72), 0.025, 0.025, m["dark"], segments=8)
    lathe(Vector((0, 0, 0.9)), [(0.0, 0.0), (0.07, 0.02), (0.05, 0.12), (0.0, 0.28)], m["gold"], segments=20)
    flag = cloth_sheet(0.7, 1.15, m["red"], waves=2.0, depth=0.05, notch=0.25)
    flag.location = (0.02, 0, 0.72)
    trim = cloth_sheet(0.7, 0.08, m["gold"], waves=2.0, depth=0.05)
    trim.location = (0.02, -0.015, 0.72)
    _torus(0.13, 0.025, (0.37, -0.07, 0.2), (math.pi / 2, 0, 0), m["gold"])


def skill_berserk(m):
    """A double-bitted war axe, its edges bright from the grinding wheel."""
    limb((0, 0, -0.95), (0, 0, 0.75), 0.05, 0.045, m["dark"], segments=12)
    for z in (-0.6, -0.45, -0.3):
        limb((0, 0, z), (0, 0, z + 0.08), 0.058, 0.058, m["leather"], segments=12)
    for side in (-1, 1):
        outline = [Vector((side * 0.05, -0.03, 0.62)), Vector((side * 0.55, -0.03, 0.95)), Vector((side * 0.68, -0.03, 0.5)),
                   Vector((side * 0.55, -0.03, 0.05)), Vector((side * 0.05, -0.03, 0.32))]
        polygon_prism(outline, Vector((0, 0, 0)), Vector((0, 0.06, 0)), m["iron"])
        edge = [Vector((side * 0.55, -0.035, 0.95)), Vector((side * 0.68, -0.035, 0.5)), Vector((side * 0.55, -0.035, 0.05)), Vector((side * 0.6, -0.035, 0.5))]
        polygon_prism(edge, Vector((0, 0, 0)), Vector((0, 0.07, 0)), m["silver"])
    cylinder(Vector((0, 0, 0.3)), 0.09, 0.36, m["bronze"], segments=16)
    lathe(Vector((0, 0, 0.75)), [(0.05, 0.0), (0.03, 0.15), (0.0, 0.24)], m["iron"], segments=12)


def _round_shield(paint, m, radius=0.62):
    def build():
        lathe(Vector((0, 0, 0)), [(0.0, 0.16), (radius * 0.5, 0.13), (radius * 0.9, 0.05), (radius, 0.0), (radius + 0.04, -0.01), (radius + 0.04, -0.05), (0.0, -0.05)], paint, segments=48)
        lathe(Vector((0, 0, 0)), [(radius - 0.02, 0.02), (radius + 0.06, 0.0), (radius + 0.07, -0.04), (radius - 0.02, -0.04)], m["bronze"], segments=48)
        lathe(Vector((0, 0, 0.1)), [(0.17, 0.0), (0.14, 0.08), (0.06, 0.13), (0.0, 0.14)], m["bronze"], segments=32)
    return build


def skill_shield_wall(m):
    """Three shields locked rim over rim."""
    for k, (x, paint) in enumerate(((-0.55, mat("#2a4f7a", 0, 0.6)), (0.55, mat("#2a4f7a", 0, 0.6)), (0.0, mat("#8e1f1a", 0, 0.6)))):
        posed(place((x, -0.1 * k, -0.1 if k < 2 else 0.05), (90, 0, 0), 0.72 if k < 2 else 0.8), _round_shield(paint, m))
    for x in (-0.7, 0.0, 0.7):
        limb((x, 0.25, 0.4), (x + 0.05, 0.25, 1.0), 0.02, 0.02, m["wood"], segments=8)
        limb((x + 0.05, 0.25, 1.0), (x + 0.06, 0.25, 1.15), 0.045, 0.004, m["steel"], segments=10)


def skill_medic(m):
    """A stone mortar and pestle, a roll of linen bandage and a sprig of herbs."""
    stone = mat("#8d8678", 0, 0.8, kind="stone")
    lathe(Vector((0, 0, -0.85)), [(0.0, 0.0), (0.42, 0.0), (0.5, 0.15), (0.55, 0.5), (0.5, 0.58), (0.42, 0.52), (0.38, 0.25), (0.0, 0.2)], stone, segments=40)
    limb((-0.05, 0, -0.45), (0.45, 0, 0.45), 0.07, 0.1, stone, segments=16)
    cylinder(Vector((-0.75, -0.25, -0.85)), 0.26, 0.42, m["cloth"], axis="X", segments=28)
    limb((-0.33, -0.25, -0.85), (0.1, -0.45, -0.95), 0.12, 0.12, m["cloth"], segments=6)
    herb = mat("#3f7a3a", 0, 0.6)
    limb((0.35, -0.2, -0.5), (0.75, -0.25, 0.25), 0.015, 0.012, herb, segments=6)
    for k in range(6):
        t = 0.15 + k * 0.14
        p = Vector((0.35 + 0.4 * t, -0.2 - 0.05 * t, -0.5 + 0.75 * t))
        for side in (-1, 1):
            leaf = icosphere(p + Vector((side * 0.08, 0, 0.02)), 0.07, herb, squash=0.35)
            leaf.rotation_euler = (0, side * 0.6, 0)
            leaf.scale.x = 1.8


def skill_sword_dance(m):
    """Three swords fanned out, points up, their hilts bound in red cord."""
    for angle in (-34, 0, 34):
        posed(place((math.sin(math.radians(angle)) * 0.35, 0.03 * abs(angle) / 34, -0.75), (0, angle, 0), 0.92), _sword_parts(m, 1.35))
    for k in range(10):
        a = k / 10 * math.tau
        icosphere((math.cos(a) * 0.1, math.sin(a) * 0.1, -0.86), 0.04, m["red"], subdivisions=1)


def skill_spear_wall(m):
    """A hedge of spears, leaning forward, lashed together at the middle."""
    for k in range(5):
        x = -0.6 + k * 0.3
        lean = math.radians((k - 2) * 7)
        base = Vector((x, 0.02 * k, -0.95))
        top = base + Vector((math.sin(lean) * 1.45, -0.12, math.cos(lean) * 1.45))
        limb(base, top, 0.03, 0.026, m["wood"], segments=10)
        d = (top - base).normalized()
        limb(top - d * 0.05, top + d * 0.08, 0.04, 0.045, m["iron"], segments=10)
        blade = limb(top + d * 0.06, top + d * 0.42, 0.075, 0.004, m["steel"], segments=4)
        blade.scale.y = 0.35
    limb((-0.75, -0.1, -0.2), (0.75, -0.06, -0.2), 0.05, 0.05, m["leather"], segments=10)
    limb((-0.72, -0.12, -0.05), (0.72, -0.08, -0.05), 0.03, 0.03, m["leather"], segments=10)


def skill_volley(m):
    """A drawn bow with a sheaf of arrows rising past it."""
    posed(place((-0.1, 0, 0), (0, 0, 0), 0.95), lambda: bow(m))
    for k, angle in enumerate((-30, -15, 15, 30)):
        a = math.radians(angle)
        arrow(m, Vector((0.25 + math.sin(a) * 0.2, 0.12, -0.85)), Vector((0.25 + math.sin(a) * 1.0, 0.12, 0.9)))


def skill_cavalry(m):
    """A horseshoe of bright iron, nailed, with a gilt horse-brass hanging over it."""
    points = []
    for k in range(25):
        a = math.radians(-60 + k * 300 / 24) - math.pi / 2
        points.append(Vector((math.cos(a) * 0.62, 0, -math.sin(a) * 0.7 - 0.05)))
    for a, b in zip(points, points[1:]):
        piece = limb(a, b, 0.14, 0.14, m["steel"], segments=6)
        piece.scale.y = 0.55
    for end in (points[0], points[-1]):
        cap = icosphere(end, 0.15, m["steel"], subdivisions=2, squash=0.5)
    for k in (3, 6, 9, 15, 18, 21):
        icosphere(points[k] + Vector((0, -0.08, 0)), 0.045, m["gold"], subdivisions=1)
    _torus(0.22, 0.035, (0, -0.1, 0.05), (math.pi / 2, 0, 0), m["gold"])
    cylinder(Vector((0, -0.06, 0.05)), 0.18, 0.04, m["bronze"], axis="Y", segments=32)
    icosphere((0, -0.12, 0.05), 0.08, m["ruby"], subdivisions=1, smooth=False)


def skill_siege(m):
    """A battering ram: an iron-capped log slung from a timber frame on wheels."""
    cylinder(Vector((-0.9, 0, -0.1)), 0.17, 1.5, m["wood"], axis="X", segments=24)
    lathe(Vector((0.6, 0, -0.1)), [(0.2, 0.0), (0.22, 0.1), (0.15, 0.3), (0.0, 0.38)], m["iron"], segments=24).rotation_euler = (0, math.pi / 2, 0)
    for x in (-0.6, 0.2):
        bpy.ops.mesh.primitive_torus_add(major_radius=0.18, minor_radius=0.03, location=(x, 0, -0.1), rotation=(0, math.pi / 2, 0))
        bpy.context.object.data.materials.append(m["iron"])
    for x in (-0.65, 0.35):
        for y in (-0.3, 0.3):
            limb((x - 0.15, y, -0.65), (x, y * 0.4, 0.6), 0.04, 0.04, m["dark"], segments=8)
    limb((-0.8, 0, 0.6), (0.5, 0, 0.6), 0.05, 0.05, m["dark"], segments=8)
    for x in (-0.6, 0.2):
        limb((x, 0, 0.58), (x, 0, 0.05), 0.012, 0.012, m["leather"], segments=6)
    for x in (-0.75, 0.25):
        for y in (-0.38, 0.38):
            cylinder(Vector((x, y - 0.04, -0.72)), 0.2, 0.08, m["dark"], axis="Y", segments=24)
            cylinder(Vector((x, y - 0.06, -0.72)), 0.05, 0.12, m["iron"], axis="Y", segments=12)


def skill_march(m):
    """An hourglass with white wings: the march that outruns time."""
    posed(place((0, 0, -0.05), (0, 0, 0), 0.82), lambda: hourglass(m))
    white = mat("#efe8d8", 0, 0.7, kind="cloth")
    for side in (-1, 1):
        root = Vector((side * 0.32, 0.05, 0.1))
        for k in range(8):
            a = math.radians(70 - k * 15)
            length = 0.78 - k * 0.06
            tip = root + Vector((side * math.cos(a) * length, 0.02, math.sin(a) * length))
            feather = limb(root, tip, 0.08 - k * 0.003, 0.022, white, segments=10)
            feather.scale.y = 0.3
            limb(root, root + (tip - root) * 0.9, 0.009, 0.004, m["gold"], segments=4)
        icosphere(root, 0.08, m["gold"], subdivisions=2)


def skill_supply(m):
    """A sack of grain, mouth open, with a loaf beside it."""
    sack = mat("#a98a5c", 0, 0.9, kind="cloth")
    body = lathe(Vector((0, 0, -0.9)), [(0.0, 0.0), (0.5, 0.02), (0.62, 0.35), (0.58, 0.85), (0.32, 1.12), (0.22, 1.18), (0.3, 1.3), (0.34, 1.35)], sack, segments=36)
    body.scale.y = 0.85
    grain = mat("#d6ad55", 0, 0.5)
    rnd = random.Random(7)
    for k in range(40):
        a, r = rnd.uniform(0, math.tau), math.sqrt(rnd.uniform(0, 1)) * 0.26
        icosphere((math.cos(a) * r, math.sin(a) * r * 0.85, 0.42 + rnd.uniform(0, 0.06)), 0.035, grain, subdivisions=1, squash=1.6)
    for k in range(12):
        a0, a1 = k / 12 * math.tau, (k + 1) / 12 * math.tau
        limb((math.cos(a0) * 0.24, math.sin(a0) * 0.2, 0.3), (math.cos(a1) * 0.24, math.sin(a1) * 0.2, 0.3), 0.03, 0.03, m["leather"], segments=6)
    loaf = icosphere((0.6, -0.4, -0.72), 0.28, mat("#b5732e", 0, 0.7), squash=0.6)
    loaf.scale.x = 1.5
    for k in range(3):
        limb((0.42 + k * 0.17, -0.62, -0.62), (0.5 + k * 0.17, -0.6, -0.6), 0.02, 0.02, mat("#e3c08a", 0, 0.8), segments=5)


def skill_plunder(m):
    """A sack of loot tipped over, gold coins, a cup and a ruby spilling from it."""
    sack = mat("#7a5232", 0, 0.9, kind="cloth")
    def build():
        lathe(Vector((0, 0, 0)), [(0.0, 0.0), (0.45, 0.02), (0.56, 0.35), (0.5, 0.75), (0.3, 0.95), (0.34, 1.05), (0.38, 1.1)], sack, segments=36)
    posed(place((-0.75, 0.15, -0.45), (0, 68, 0)), build)
    rnd = random.Random(3)
    for k in range(18):
        _coin(m, (0.2 + rnd.uniform(-0.1, 0.65), -0.25 + rnd.uniform(-0.2, 0.15), -0.85 + rnd.uniform(0, 0.2) + k * 0.01), (rnd.uniform(-50, 50), rnd.uniform(-50, 50), 0), 0.14)
    lathe(Vector((0.55, 0.2, -0.85)), [(0.15, 0.0), (0.05, 0.05), (0.04, 0.3), (0.2, 0.42), (0.24, 0.68), (0.22, 0.69)], m["gold"], segments=28)
    icosphere((0.05, -0.45, -0.72), 0.13, m["ruby"], subdivisions=1, smooth=False)


def skill_leadership(m):
    """A gilt laurel wreath with a commander's baton across it."""
    leaf = m["gold"]
    for side in (-1, 1):
        stem = []
        for k in range(10):
            a = math.radians(-75 + k * 16)
            stem.append(Vector((side * math.cos(a) * 0.62, 0.02, math.sin(a) * 0.62 + 0.05)))
        for a, b in zip(stem, stem[1:]):
            limb(a, b, 0.022, 0.022, leaf, segments=6)
        for k, p in enumerate(stem):
            a = math.radians(-75 + k * 16)
            tangent = Vector((side * -math.sin(a), 0, math.cos(a)))
            outward = Vector((side * math.cos(a), 0, math.sin(a)))
            for out in (-1, 1):
                d = (tangent + outward * out * 0.9).normalized()
                blade = limb(p, p + d * 0.22, 0.065, 0.008, leaf, segments=8)
                blade.scale.y = 0.3
    for k in range(3):
        limb((-0.06 + k * 0.06, -0.04, -0.55), (-0.2 + k * 0.2, -0.06, -0.9), 0.035, 0.02, m["red"], segments=6)
    limb((-0.78, -0.18, -0.58), (0.78, -0.18, 0.58), 0.065, 0.065, mat("#4a1712", 0, 0.5), segments=14)
    for end in ((-0.78, -0.18, -0.58), (0.78, -0.18, 0.58)):
        icosphere(end, 0.1, m["gold"], subdivisions=2)
    for t in (0.3, 0.5, 0.7):
        p = Vector((-0.78 + 1.56 * t, -0.18, -0.58 + 1.16 * t))
        limb(p - Vector((0.03, 0, 0.022)), p + Vector((0.03, 0, 0.022)), 0.075, 0.075, m["gold"], segments=14)



# ---- HUD icons: resources and the main buttons ---------------------------------------------


def posed(matrix, build):
    """Runs a builder and moves everything it made by `matrix`."""
    before = set(bpy.data.objects)
    build()
    for obj in set(bpy.data.objects) - before:
        obj.matrix_world = matrix @ obj.matrix_world


def place(location=(0, 0, 0), rotate=(0, 0, 0), scale=1.0):
    rx, ry, rz = (math.radians(a) for a in rotate)
    return (Matrix.Translation(Vector(location)) @ Matrix.Rotation(rz, 4, "Z") @ Matrix.Rotation(ry, 4, "Y")
            @ Matrix.Rotation(rx, 4, "X") @ Matrix.Scale(scale, 4))


def cloth_sheet(width, height, material, waves=2.5, depth=0.06, name="sheet", notch=0.0):
    """A hanging flag in the XZ plane, fixed along x=0, rippling in Y away from the pole.
    `notch` cuts a swallowtail into the bottom edge, as deep as that fraction of the height."""
    bm = bmesh.new()
    rows, cols = 16, 22
    grid = []
    for r in range(rows + 1):
        v = r / rows
        row = []
        for c in range(cols + 1):
            u = c / cols
            z = -v * height
            y = math.sin(u * math.pi * waves + v * 1.4) * depth * u
            row.append(bm.verts.new((u * width, y, z - u * u * 0.08)))
        grid.append(row)
    for r in range(rows):
        for c in range(cols):
            v = (r + 0.5) / rows
            u = (c + 0.5) / cols
            if notch and v > 1 - notch * (1 - abs(u - 0.5) * 2) and u > 0.15:
                continue
            bm.faces.new((grid[r][c], grid[r][c + 1], grid[r + 1][c + 1], grid[r + 1][c]))
    obj = from_bmesh(bm, name, material, 0.0, True)
    obj.modifiers.new("thick", "SOLIDIFY").thickness = 0.02
    return obj


def hud_food(m):
    straw = mat("#b88f3e", 0, 0.75, kind="wood")
    grain = mat("#d6ad55", 0, 0.5)
    tie = mat("#7c3a1c", 0, 0.85, kind="cloth")
    rnd = random.Random(4)
    for k in range(26):
        angle, r = rnd.uniform(0, math.tau), math.sqrt(rnd.uniform(0, 1)) * 0.15
        bx, by = math.cos(angle) * r, math.sin(angle) * r
        bottom = Vector((bx * 2.0, by * 1.2, -0.95))
        waist = Vector((bx * 0.8, by * 0.8, -0.3))
        top = Vector((bx * 3.6 + rnd.uniform(-0.04, 0.04), by * 2.2, 0.35 + rnd.uniform(-0.08, 0.1)))
        limb(bottom, waist, 0.017, 0.015, straw, segments=8)
        limb(waist, top, 0.015, 0.012, straw, segments=8)
        d = (top - waist).normalized()
        for j in range(8):
            p = top + d * (0.04 + j * 0.05)
            for side in (-1, 1):
                kernel = icosphere(p + Vector((side * 0.02, -0.004 * side, 0)), 0.026 - j * 0.0012, grain, subdivisions=1, squash=1.7)
                kernel.rotation_euler = (0, side * 0.35, 0)
        tip = top + d * 0.42
        for side in (-1, 0, 1):
            limb(tip - d * 0.08, tip + d * 0.18 + Vector((side * 0.06, 0, 0)), 0.004, 0.002, grain, segments=5)
    for k in range(18):
        a0, a1 = k / 18 * math.tau, (k + 1) / 18 * math.tau
        limb((math.cos(a0) * 0.17, math.sin(a0) * 0.17, -0.3), (math.cos(a1) * 0.17, math.sin(a1) * 0.17, -0.3), 0.04, 0.04, tie, segments=8)
    limb((-0.02, -0.18, -0.3), (-0.2, -0.22, -0.55), 0.03, 0.02, tie, segments=8)
    limb((0.02, -0.18, -0.3), (0.16, -0.24, -0.58), 0.03, 0.02, tie, segments=8)


def _log(m, start, length, radius, bark, rings):
    cylinder(Vector(start), radius, length, bark, axis="X", segments=24)
    cylinder(Vector(start) + Vector((-0.012, 0, 0)), radius * 0.9, 0.014, rings, axis="X", segments=24)
    cylinder(Vector(start) + Vector((length - 0.002, 0, 0)), radius * 0.9, 0.014, rings, axis="X", segments=24)


def hud_wood(m):
    bark = mat("#4a2e1a", 0, 0.9, kind="stone")
    rings = mat("#c79a5e", 0, 0.75, kind="endgrain")
    _log(m, (-0.85, -0.05, -0.6), 1.55, 0.26, bark, rings)
    _log(m, (-0.75, 0.42, -0.6), 1.5, 0.25, bark, rings)
    _log(m, (-0.8, 0.18, -0.12), 1.5, 0.25, bark, rings)
    # A felling axe bitten into the top log.
    limb((0.15, 0.1, 0.1), (0.75, -0.2, 0.85), 0.04, 0.045, m["wood"])
    polygon_prism([Vector((0.0, 0, 0.0)), Vector((0.3, 0, 0.14)), Vector((0.36, 0, -0.08)), Vector((0.14, 0, -0.22)), Vector((-0.02, 0, -0.1))],
                  Vector((0, -0.03, 0)), Vector((0, 0.03, 0)), m["steel"]).matrix_world = place((0.05, 0.12, 0.08), (0, -25, -30))


def hud_stone(m):
    stone = mat("#5f584d", 0, 0.9, kind="stone")
    pale = mat("#6f675a", 0, 0.88, kind="stone")
    block(-0.8, -0.35, -0.85, 0.05, 0.35, -0.3, stone, bevel=0.05)
    block(0.0, -0.32, -0.85, 0.75, 0.38, -0.32, pale, bevel=0.05)
    block(-0.45, -0.3, -0.3, 0.4, 0.34, 0.22, pale, bevel=0.05)
    rough_rock((0.62, -0.42, -0.72), 0.2, stone, squash=0.7, seed=3)
    rough_rock((-0.72, -0.5, -0.78), 0.14, stone, squash=0.7, seed=5)
    # A mason's chisel resting on the top block.
    limb((-0.35, -0.2, 0.26), (0.3, -0.1, 0.26), 0.035, 0.03, m["iron"], segments=10)
    limb((0.3, -0.1, 0.26), (0.46, -0.08, 0.255), 0.03, 0.006, m["steel"], segments=10)


def _coin(m, center, tilt=(0, 0, 0), radius=0.22):
    def build():
        lathe(Vector((0, 0, 0)), [(radius, 0.0), (radius, 0.05), (radius * 0.86, 0.05), (radius * 0.84, 0.04), (0.0, 0.04)], m["gold"], segments=36)
        lathe(Vector((0, 0, 0.038)), [(radius * 0.42, 0.0), (radius * 0.3, 0.018), (0.0, 0.022)], m["gold"], segments=24)
    posed(place(center, tilt), build)


def hud_gold(m):
    block(-0.25, 0.2, -0.62, 0.8, 0.75, -0.24, m["gold"], bevel=0.07)
    for k in range(8):
        _coin(m, (-0.35 + math.sin(k) * 0.02, -0.05, -0.75 + k * 0.07), (0, 0, k * 17), radius=0.3)
    for k in range(5):
        _coin(m, (0.3 + math.cos(k) * 0.02, -0.3, -0.75 + k * 0.07), (0, 0, k * 23), radius=0.3)
    _coin(m, (0.5, -0.65, -0.72), (12, 0, 30), radius=0.26)
    _coin(m, (-0.15, -0.68, -0.62), (65, 0, 10), radius=0.26)


def _sword_parts(m, length=1.45):
    def build():
        polygon_prism([Vector((-0.07, 0, 0)), Vector((0.07, 0, 0)), Vector((0.055, 0, length)), Vector((0, 0, length + 0.16)), Vector((-0.055, 0, length))],
                      Vector((0, -0.016, 0)), Vector((0, 0.016, 0)), m["steel"])
        limb((0, -0.018, 0.05), (0, -0.018, length * 0.85), 0.008, 0.006, m["iron"], segments=6)
        block(-0.24, -0.045, -0.06, 0.24, 0.045, 0.0, m["gold"], bevel=0.015)
        limb((0, 0, -0.06), (0, 0, -0.36), 0.035, 0.035, m["leather"], segments=10)
        icosphere((0, 0, -0.41), 0.065, m["gold"])
    return build


def hud_army(m):
    posed(place((-0.15, 0.25, -0.35), (0, 38, 0)), _sword_parts(m))
    posed(place((0.15, 0.25, -0.35), (0, -38, 0)), _sword_parts(m))
    paint = mat("#8e1f1a", 0, 0.65)
    def shield():
        lathe(Vector((0, 0, 0)), [(0.0, 0.16), (0.3, 0.13), (0.55, 0.05), (0.62, 0.0), (0.66, -0.01), (0.66, -0.05), (0.0, -0.05)], paint, segments=48)
        lathe(Vector((0, 0, 0)), [(0.6, 0.02), (0.68, 0.0), (0.69, -0.04), (0.6, -0.04)], m["bronze"], segments=48)
        lathe(Vector((0, 0, 0.1)), [(0.17, 0.0), (0.14, 0.08), (0.06, 0.13), (0.0, 0.14)], m["bronze"], segments=32)
        for k in range(12):
            a = k / 12 * math.tau
            icosphere((math.cos(a) * 0.6, math.sin(a) * 0.6, 0.04), 0.025, m["bronze"], subdivisions=1)
    posed(place((0, -0.25, -0.15), (90, 0, 0)), shield)


def hud_world(m):
    canvas = mat("#cbb68a", 0, 0.9, kind="cloth")
    stripe = mat("#8e2a1e", 0, 0.85, kind="cloth")
    lathe(Vector((0, 0, -0.85)), [(0.82, 0.0), (0.78, 0.05), (0.42, 0.62), (0.05, 1.1), (0.0, 1.12)], canvas, segments=7, smooth=False)
    lathe(Vector((0, 0, -0.85)), [(0.83, 0.0), (0.8, 0.12), (0.78, 0.12)], stripe, segments=7, smooth=False)
    block(-0.18, -0.74, -0.85, 0.18, -0.6, -0.35, mat("#2a1a10", 0, 0.9), bevel=0.0)
    limb((0, 0, 0.2), (0, 0, 0.95), 0.025, 0.02, m["dark"], segments=8)
    flag = cloth_sheet(0.45, 0.26, stripe, waves=2.0, depth=0.04)
    flag.location = (0.02, 0, 0.93)
    for side in (-1, 1):
        limb((side * 0.6, -0.4, -0.65), (side * 1.0, -0.75, -0.9), 0.008, 0.008, mat("#c9b48a", 0, 0.8), segments=5)


def hud_map(m):
    sea = mat("#2f5f7d", 0, 0.35)
    land = mat("#9a8a52", 0, 0.8)
    globe = icosphere((0, 0, 0.1), 0.62, sea, subdivisions=5)
    rnd = random.Random(7)
    for k in range(9):
        center = Vector((rnd.uniform(-1, 1), rnd.uniform(-1, 1), rnd.uniform(-0.8, 0.8))).normalized() * 0.6 + Vector((0, 0, 0.1))
        patch = rough_rock(center, rnd.uniform(0.12, 0.22), land, squash=1.0, seed=k + 1, subdivisions=3)
        patch.scale = (1.0, 1.0, 1.0)
    # Shrink-wrap the continents onto the sea so they sit as low relief.
    for obj in list(bpy.data.objects):
        if obj.type == "MESH" and obj != globe and obj.data.materials and obj.data.materials[0] == land:
            wrap = obj.modifiers.new("wrap", "SHRINKWRAP")
            wrap.target = globe
            wrap.offset = 0.012
    bpy.ops.mesh.primitive_torus_add(major_radius=0.72, minor_radius=0.028, location=(0, 0, 0.1), rotation=(math.radians(90), math.radians(23), 0))
    bpy.context.object.data.materials.append(m["bronze"])
    bpy.ops.object.shade_smooth()
    limb((0, 0, -0.62), (0, 0, -0.5), 0.05, 0.05, m["bronze"])
    lathe(Vector((0, 0, -0.95)), [(0.42, 0.0), (0.4, 0.08), (0.2, 0.16), (0.08, 0.34), (0.06, 0.36)], m["wood"], segments=32)


def hud_guild(m):
    banner = mat("#8c1c1a", 0, 0.8, kind="cloth")
    limb((0, 0, -0.98), (0, 0, 0.95), 0.035, 0.03, m["dark"], segments=10)
    icosphere((0, 0, 1.0), 0.07, m["gold"])
    limb((-0.02, 0, 0.82), (0.9, 0, 0.82), 0.022, 0.022, m["dark"], segments=8)
    flag = cloth_sheet(0.86, 1.45, banner, waves=1.6, depth=0.07, notch=0.22)
    flag.location = (0.04, 0, 0.8)
    def emblem():
        lathe(Vector((0, 0, 0)), [(0.2, 0.0), (0.2, 0.02), (0.16, 0.035), (0.0, 0.04)], m["gold"], segments=32)
        for k in range(8):
            a = k / 8 * math.tau
            limb((math.cos(a) * 0.08, math.sin(a) * 0.08, 0.04), (math.cos(a) * 0.15, math.sin(a) * 0.15, 0.04), 0.018, 0.006, m["gold"], segments=6)
    posed(place((0.47, -0.08, 0.15), (90, 0, 0)), emblem)
    for x in (0.12, 0.47, 0.82):
        limb((x, -0.02, -0.62), (x, -0.02, -0.82), 0.012, 0.012, m["gold"], segments=6)


def hud_trade(m):
    limb((0, 0, -0.8), (0, 0, 0.7), 0.04, 0.035, m["bronze"], segments=12)
    lathe(Vector((0, 0, -0.95)), [(0.42, 0.0), (0.38, 0.1), (0.12, 0.18), (0.06, 0.2)], m["wood"], segments=32)
    limb((-0.8, 0, 0.6), (0.8, 0, 0.6), 0.03, 0.03, m["bronze"], segments=10)
    icosphere((0, 0, 0.75), 0.07, m["gold"])
    for side, drop in ((-1, 0.0), (1, 0.12)):
        hook = Vector((side * 0.78, 0, 0.6))
        pan = Vector((side * 0.78, 0, -0.25 - drop))
        for a in (0, 2.1, 4.2):
            limb(hook, pan + Vector((math.cos(a) * 0.26, math.sin(a) * 0.26, 0.04)), 0.007, 0.007, m["gold"], segments=5)
        lathe(pan, [(0.0, -0.06), (0.22, -0.04), (0.3, 0.04), (0.29, 0.05)], m["bronze"], segments=32)
    _coin(m, (-0.78, 0, -0.27), (0, 0, 0), radius=0.13)
    _coin(m, (-0.74, 0.02, -0.21), (0, 0, 20), radius=0.13)


def hud_quest(m):
    paper = m["paper"]
    cylinder(Vector((-0.75, 0, -0.1)), 0.27, 1.5, paper, axis="X", segments=36)
    for x in (-0.82, 0.75):
        cylinder(Vector((x, 0, -0.1)), 0.05, 0.07, m["wood"], axis="X", segments=12)
        icosphere((x + (0.1 if x > 0 else -0.02), 0, -0.1), 0.07, m["gold"])
    ribbon = mat("#7d1714", 0, 0.7, kind="cloth")
    cylinder(Vector((-0.08, 0, -0.1)), 0.285, 0.12, ribbon, axis="X", segments=36)
    limb((0.0, -0.28, -0.2), (-0.12, -0.33, -0.7), 0.04, 0.03, ribbon, segments=8)
    limb((0.0, -0.28, -0.2), (0.14, -0.32, -0.66), 0.04, 0.03, ribbon, segments=8)
    wax = mat("#a2201c", 0, 0.35)
    def seal():
        lathe(Vector((0, 0, 0)), [(0.17, 0.0), (0.18, 0.03), (0.15, 0.06), (0.08, 0.07), (0.0, 0.065)], wax, segments=24)
        lathe(Vector((0, 0, 0.06)), [(0.07, 0.0), (0.05, 0.02), (0.0, 0.02)], wax, segments=16)
    posed(place((-0.02, -0.29, -0.18), (90, 0, 0)), seal)


def hud_research(m):
    cover = mat("#5b2216", 0, 0.7, kind="cloth")
    paper = m["paper"]
    for side in (-1, 1):
        def half(side=side):
            block(0.0, -0.6, -0.02, 0.72, 0.6, 0.02, cover, bevel=0.01)
            block(0.03, -0.56, 0.02, 0.69, 0.56, 0.12, paper, bevel=0.02)
            for k in range(6):
                block(0.12, -0.4 + k * 0.13, 0.121, 0.6 - (k % 3) * 0.08, -0.38 + k * 0.13, 0.124, mat("#3a2a1c", 0, 0.9))
        # The left page is the right one mirrored; both tip up a little from the spine.
        posed(place((0, 0, -0.45), (0, side * -10, 0)) @ Matrix.Scale(side, 4, Vector((1, 0, 0))), half)
    # Quill over the open book, and an ink pot.
    feather = mat("#ece6d6", 0, 0.8, kind="cloth")
    limb((-0.1, -0.25, -0.2), (0.75, 0.35, 0.75), 0.012, 0.008, feather, segments=6)
    for k in range(16):
        t = 0.3 + k * 0.04
        p = Vector((-0.1, -0.25, -0.2)).lerp(Vector((0.75, 0.35, 0.75)), t)
        w = math.sin((k + 1) / 17 * math.pi) * 0.13
        limb(p, p + Vector((-w, w * 0.4, w * 0.2)), 0.012, 0.004, feather, segments=5)
        limb(p, p + Vector((w * 0.7, -w * 0.3, -w * 0.1)), 0.012, 0.004, feather, segments=5)
    lathe(Vector((-0.75, -0.35, -0.55)), [(0.0, 0.0), (0.18, 0.0), (0.2, 0.1), (0.15, 0.22), (0.09, 0.26), (0.1, 0.3)], mat("#20262b", 0.3, 0.2), segments=28)


def hud_logout(m):
    planks = m["wood"]
    for k in range(4):
        block(-0.55 + k * 0.275, -0.05, -0.95, -0.28 + k * 0.275, 0.05, 0.45, planks, bevel=0.012)
    cylinder(Vector((0, -0.05, 0.45)), 0.55, 0.1, planks, axis="Y", segments=32)
    for z in (-0.6, 0.15):
        block(-0.58, -0.09, z, 0.58, -0.05, z + 0.1, m["iron"], bevel=0.01)
        for x in (-0.45, -0.15, 0.15, 0.45):
            icosphere((x, -0.1, z + 0.05), 0.028, m["iron"], subdivisions=1)
    bpy.ops.mesh.primitive_torus_add(major_radius=0.1, minor_radius=0.018, location=(0.3, -0.12, -0.2), rotation=(math.radians(90), 0, 0))
    bpy.context.object.data.materials.append(m["iron"])
    stone = mat("#8f897c", 0, 0.9, kind="stone")
    for k in range(9):
        a = math.pi * k / 8
        block(-0.08, -0.12, -0.08, 0.08, 0.12, 0.08, stone, bevel=0.015).matrix_world = place((math.cos(a) * 0.68, -0.02, 0.45 + math.sin(a) * 0.68), (0, -math.degrees(a), 0))
    for side in (-1, 1):
        block(side * 0.68 - 0.09, -0.12, -0.95, side * 0.68 + 0.09, 0.12, 0.45, stone, bevel=0.015)


def hud_build(m):
    stone = mat("#5f584d", 0, 0.9, kind="stone")
    block(-0.85, -0.42, -0.95, 0.8, 0.42, -0.45, stone, bevel=0.05)
    block(-0.55, -0.38, -0.45, 0.35, 0.36, -0.05, mat("#6f675a", 0, 0.9, kind="stone"), bevel=0.05)
    # A mason's hammer lying across the top course, handle over the edge.
    limb((-0.72, -0.45, 0.05), (0.25, -0.05, 0.05), 0.045, 0.055, m["wood"], segments=12)
    block(0.12, -0.3, -0.04, 0.42, 0.22, 0.2, m["iron"], bevel=0.035).matrix_world = place((0.0, 0.0, 0.0), (0, 0, 22))
    for k, (x, y) in enumerate(((0.55, -0.6), (0.68, -0.52), (0.6, -0.72))):
        limb((x, y, -0.44), (x + 0.04, y - 0.02, -0.12 - k * 0.04), 0.004, 0.018, m["steel"], segments=8)
        cylinder(Vector((x + 0.04, y - 0.02, -0.12 - k * 0.04)), 0.04, 0.02, m["steel"])


def hud_items(m):
    chest(m)


def hud_heroes(m):
    # Three-quarter view, so the cheek guards and the sweep of the crest both read.
    posed(place((0, 0, -0.2), (0, 0, 58), 0.82), lambda: helm(m))


def hud_religion(m):
    censer(m)


def hud_menu(m):
    crown(m)


ICONS = {
    fn.__name__: fn for fn in (
        sword, plow, saw, pickaxe, ingots, hammer, bow, arrows, anvil, potion_red, potion_green, breastplate, helm, leather_helm, ring, censer,
        chest, hourglass, scroll, herb, coral, agate, amber, crown, statue, silver, lute, jug, walnut, linen,
        hud_food, hud_wood, hud_stone, hud_gold, hud_build, hud_army, hud_world, hud_map, hud_items, hud_heroes, hud_guild,
        hud_menu, hud_trade, hud_religion, hud_quest, hud_research, hud_logout,
        belt, greaves, boots, earring, necklace, gauntlets, potion_blue, skill_book, skill_charge, skill_wall, skill_rally, skill_drum, skill_fire, skill_banner,
        skill_berserk, skill_shield_wall, skill_medic, skill_sword_dance, skill_spear_wall, skill_volley, skill_cavalry, skill_siege,
        skill_march, skill_supply, skill_plunder, skill_leadership,
    )
}


def tilt_all(scene):
    """Turns the still life a little, so it isn't flat on to the camera."""
    rotation = Matrix.Rotation(math.radians(-28), 4, "Z") @ Matrix.Rotation(math.radians(10), 4, "Y")
    for obj in scene.objects:
        if obj.type == "MESH":
            obj.matrix_world = rotation @ obj.matrix_world


def render(name, samples):
    scene = rig.reset_scene()
    rig.configure_cycles(scene, samples)
    ICONS[name](palette())
    tilt_all(scene)
    frame = {"focus": (0.0, 0.0, 0.0), "span": 2.05 if name.startswith("hud_") else 2.3, "azimuth": 0, "height": 1.0}
    base.add_camera(scene, frame)
    scene.render.resolution_x = scene.render.resolution_y = SIZE
    base.add_lights(scene, (0, 0, 0), 1.9)
    base.add_area_light(scene, (-1.5, -4.5, 2.5), (0, 0, 0), 170, (1.0, 0.93, 0.84), 3.0)
    # Metal needs something to reflect, or it goes black.
    scene.world.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.42
    path = os.path.join(OUT, f"{name}.png")
    base.shoot(scene, path)


def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    parser = argparse.ArgumentParser()
    parser.add_argument("--only", default="")
    parser.add_argument("--samples", type=int, default=64)
    args = parser.parse_args(argv)
    os.makedirs(OUT, exist_ok=True)
    for name in filter(None, args.only.split(",")) if args.only else ICONS:
        print(f"== icon {name}")
        render(name, args.samples)


main()

"""Object icons for research, equipment, items and trade goods, into public/assets/icons/.

    blender -b --python tools/blender/render_icons.py --
    blender -b --python tools/blender/render_icons.py -- --only sword,anvil --samples 32

Each is a small still life built from the art kit's primitives and lit like the soldier portraits,
so the panels look like one game. Backgrounds are transparent; the UI's frame supplies them.
"""

import argparse
import math
import os
import sys

import bpy
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import render_portraits as base  # noqa: E402
from art_kit import rig  # noqa: E402
from art_kit.figures import limb  # noqa: E402
from art_kit.geometry import block, box, cylinder, icosphere, lathe, polygon_prism  # noqa: E402

OUT = os.path.join(base.ROOT, "public", "assets", "icons")
SIZE = 192


def mat(color, metal=0.0, rough=0.6, emit=0.0):
    material = bpy.data.materials.new(color)
    material.use_nodes = True
    node = material.node_tree.nodes["Principled BSDF"]
    value = color.lstrip("#")
    rgb = [pow(int(value[i:i + 2], 16) / 255, 2.2) for i in (0, 2, 4)]
    node.inputs["Base Color"].default_value = (*rgb, 1)
    node.inputs["Metallic"].default_value = metal
    node.inputs["Roughness"].default_value = rough
    if emit:
        node.inputs["Emission Color"].default_value = (*rgb, 1)
        node.inputs["Emission Strength"].default_value = emit
    return material


def palette():
    return {
        "steel": mat("#b9bcc0", 1, 0.32), "iron": mat("#55585c", 1, 0.5), "gold": mat("#d9ae4a", 1, 0.28), "bronze": mat("#a9743a", 1, 0.38),
        "silver": mat("#dfe2e6", 1, 0.2), "wood": mat("#8a5a2e"), "dark": mat("#4e3119"), "leather": mat("#6b4324", 0, 0.7), "red": mat("#a81f1b"),
        "paper": mat("#e6d9b4", 0, 0.8), "stone": mat("#a8a294", 0, 0.85), "cloth": mat("#cfc3a4", 0, 0.9), "green": mat("#3f8f4a"),
        "ruby": mat("#b31d2c", 0, 0.12), "emerald": mat("#1f9a5a", 0, 0.12), "amber": mat("#d98a1f", 0, 0.15), "agate": mat("#a3543f", 0, 0.2),
        "coral": mat("#e0603f", 0, 0.65), "nut": mat("#8f6a3f", 0, 0.8), "white": mat("#ece6d6", 0, 0.75), "blue": mat("#2a5f9c"), "flame": mat("#e0651c", 0, 0.5, 2.2),
        "flame2": mat("#f2b23c", 0, 0.5, 3.0), "glass": mat("#c8dce0", 0, 0.08),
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
    lathe(Vector((0, 0, -0.3)), [(0.55, 0), (0.56, 0.3), (0.5, 0.65), (0.3, 0.92), (0.02, 1.0)], m["steel"], segments=36)
    limb((-0.56, 0, -0.3), (0.56, 0, -0.3), 0.04, 0.04, m["gold"])
    for side in (-1, 1):
        block(side * 0.5 - 0.1, -0.55, -0.72, side * 0.5 + 0.08, -0.15, -0.28, m["gold"], bevel=0.02)
    for k in range(13):
        y = -0.42 + k * 0.07
        limb((0, y, 0.62 + 0.3 * (1 - (y / 0.5) ** 2)), (0, y, 1.0 + 0.3 * (1 - (y / 0.5) ** 2)), 0.04, 0.012, m["red"])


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
    lathe(Vector((0, 0, -0.85)), [(0.34, 0), (0.1, 0.1), (0.08, 0.32), (0.42, 0.42), (0.55, 0.7), (0.5, 0.8)], m["gold"], segments=32)
    lathe(Vector((0, 0, -0.05)), [(0.42, 0), (0.3, 0.32), (0.16, 0.62), (0.02, 1.0)], m["flame"], segments=20)
    lathe(Vector((0, -0.12, -0.05)), [(0.24, 0), (0.17, 0.25), (0.02, 0.55)], m["flame2"], segments=16)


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


ICONS = {
    fn.__name__: fn for fn in (
        sword, plow, saw, pickaxe, ingots, hammer, bow, arrows, anvil, potion_red, potion_green, breastplate, helm, leather_helm, ring, censer,
        chest, hourglass, scroll, herb, coral, agate, amber, crown, statue, silver, lute, jug, walnut, linen,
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
    frame = {"focus": (0.0, 0.0, 0.0), "span": 2.3, "azimuth": 0, "height": 1.0}
    base.add_camera(scene, frame)
    scene.render.resolution_x = scene.render.resolution_y = SIZE
    base.add_lights(scene, (0, 0, 0), 1.9)
    base.add_area_light(scene, (-1.5, -4.5, 2.5), (0, 0, 0), 170, (1.0, 0.93, 0.84), 3.0)
    # Metal needs something to reflect, or it goes black.
    scene.world.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.42
    path = os.path.join(OUT, f"{name}.png")
    rig.render_to(scene, path)
    base.grade(path)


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

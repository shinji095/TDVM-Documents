"""Render close-up soldier portraits into public/assets/civilizations/<civ>/units/portraits/.

    blender -b --python tools/blender/render_portraits.py -- --civ rome
    blender -b --python tools/blender/render_portraits.py -- --civ rome --only foot-t4,special-1 --samples 48

The map sprites keep the high game camera. These are for the UI: a low, long-lens camera close
to the figure, a hard key light and a strong rim, so a soldier reads as a presence rather than a
small figure seen from above. The background is transparent; the card supplies it.
"""

import argparse
import math
import os
import sys

import bpy
import numpy as np
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

from art_kit import rig  # noqa: E402
from art_kit.materials import EraStyle, Materials  # noqa: E402
from civs.units import unit_table  # noqa: E402

ROOT = os.path.abspath(os.path.join(HERE, "..", ".."))
CIVS = ("rome", "egypt", "persia", "zhongguo")
WIDTH, HEIGHT = 480, 600
CLOSE = False  # --close frames a standing soldier's head, for checking the face

# Each kind: the point looked at (metres), the height the frame covers, camera azimuth from the
# figure's front and camera height. Chosen by eye on test renders.
FRAMING = {
    "foot": {"focus": (0.0, 0.0, 1.22), "span": 1.45, "azimuth": -18, "height": 1.2},
    "cavalry": {"focus": (0.1, 0.0, 1.7), "span": 2.55, "azimuth": -36, "height": 0.8},
    "chariot": {"focus": (0.0, 0.0, 1.25), "span": 2.8, "azimuth": -40, "height": 0.7},
    "heavy": {"focus": (0.0, 0.0, 2.25), "span": 5.0, "azimuth": -40, "height": 0.8},
}


def add_area_light(scene, location, target, power, color, size):
    light = bpy.data.lights.new("portrait_light", "AREA")
    light.energy = power
    light.color = color
    light.size = size
    obj = bpy.data.objects.new("portrait_light", light)
    scene.collection.objects.link(obj)
    obj.location = location
    obj.rotation_euler = (Vector(target) - Vector(location)).to_track_quat("-Z", "Y").to_euler()


def add_lights(scene, focus, scale):
    """Steep warm key that lets a helmet shadow the face, two strong rims behind, almost no
    fill. The figures hold up as shapes and lit edges better than as faces in full light."""
    f = Vector(focus)
    add_area_light(scene, f + Vector((-1.2, -2.2, 2.2)) * scale, f, 190 * scale * scale, (1.0, 0.86, 0.7), 0.9 * scale)
    add_area_light(scene, f + Vector((1.6, -2.4, 0.4)) * scale, f, 26 * scale * scale, (0.72, 0.8, 1.0), 1.6 * scale)
    add_area_light(scene, f + Vector((2.2, 2.2, 1.3)) * scale, f, 520 * scale * scale, (0.62, 0.74, 1.0), 0.7 * scale)
    add_area_light(scene, f + Vector((-2.6, 2.0, 0.9)) * scale, f, 380 * scale * scale, (1.0, 0.6, 0.38), 0.7 * scale)
    scene.world.use_nodes = True
    world = scene.world.node_tree.nodes["Background"]
    world.inputs["Color"].default_value = (0.5, 0.56, 0.7, 1)
    world.inputs["Strength"].default_value = 0.1


def add_camera(scene, frame):
    focus = Vector(frame["focus"])
    azimuth = math.radians(frame["azimuth"])
    distance = frame["span"] * 3.4
    location = Vector((math.sin(azimuth) * distance, -math.cos(azimuth) * distance, frame["height"]))
    camera = bpy.data.cameras.new("portrait")
    camera.type = "PERSP"
    camera.sensor_fit = "VERTICAL"
    camera.sensor_height = 24
    camera.lens = 24 * distance / frame["span"]
    obj = bpy.data.objects.new("portrait", camera)
    scene.collection.objects.link(obj)
    obj.location = location
    obj.rotation_euler = (focus - location).to_track_quat("-Z", "Y").to_euler()
    scene.camera = obj
    scene.render.resolution_x = WIDTH
    scene.render.resolution_y = HEIGHT
    scene.render.resolution_percentage = 100


def grade(path):
    """Painted strokes, crushed shadows and a little less saturation."""
    image = bpy.data.images.load(path)
    width, height = image.size
    pixels = np.empty(width * height * 4, dtype=np.float32)
    image.pixels.foreach_get(pixels)
    # Kuwahara strokes lose the plastic CG gradient; a portrait reads as painted, not modelled.
    pixels = (pixels.reshape(height, width, 4) * 0.45 + rig.painterly(pixels.reshape(height, width, 4), 1) * 0.55).reshape(-1, 4)
    rgb = np.clip((pixels[:, :3] - 0.012) * 1.1, 0, 1)
    rgb = rgb * rgb * (3 - 2 * rgb) * 0.55 + rgb * 0.45
    luma = (rgb * np.array([0.2126, 0.7152, 0.0722])).sum(axis=1, keepdims=True)
    pixels[:, :3] = luma + (rgb - luma) * 0.88
    image.pixels.foreach_set(pixels.ravel())
    image.save()
    bpy.data.images.remove(image)


def render_portrait(civ, row, out_dir, samples):
    stem, _, _, kind, builder, _ = row
    scene = rig.reset_scene()
    rig.configure_cycles(scene, samples)
    frame = dict(FRAMING[kind])
    if CLOSE:
        frame.update(focus=(0.0, -0.05, 1.62), span=0.5, azimuth=-18, height=1.6)
    builder(Materials(__import__(f"civs.{civ}", fromlist=["PALETTE"]).PALETTE, EraStyle()))
    add_camera(scene, frame)
    add_lights(scene, frame["focus"], frame["span"] / 1.18)
    path = os.path.join(out_dir, f"{stem}.png")
    rig.render_to(scene, path)
    grade(path)


def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    parser = argparse.ArgumentParser()
    parser.add_argument("--civ", default="")
    parser.add_argument("--only", default="")
    parser.add_argument("--samples", type=int, default=128)
    parser.add_argument("--close", action="store_true")
    args = parser.parse_args(argv)
    global CLOSE
    CLOSE = args.close
    only = set(filter(None, args.only.split(",")))
    for civ in ([args.civ] if args.civ else CIVS):
        out_dir = os.path.join(ROOT, "public", "assets", "civilizations", civ, "units", "portraits")
        if CLOSE:
            out_dir = os.environ.get("PORTRAIT_CLOSE_DIR", "/tmp")
        os.makedirs(out_dir, exist_ok=True)
        for row in unit_table(civ):
            if not only or row[0] in only:
                print(f"== portrait {civ} {row[0]}")
                render_portrait(civ, row, out_dir, args.samples)


if __name__ == "__main__":
    main()

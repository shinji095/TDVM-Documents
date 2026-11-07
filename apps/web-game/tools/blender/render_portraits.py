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
SUPERSAMPLE = 2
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


def add_environment(scene, strength=0.7):
    """A dim studio around the figure: dark earth below, a warm horizon, cool sky above. The
    camera never sees it (the film is transparent), but metal and wet skin reflect it, which is
    what separates polished bronze from grey plastic."""
    scene.world.use_nodes = True
    nodes, links = scene.world.node_tree.nodes, scene.world.node_tree.links
    background = nodes["Background"]
    coord = nodes.new("ShaderNodeTexCoord")
    split = nodes.new("ShaderNodeSeparateXYZ")
    links.new(coord.outputs["Generated"], split.inputs[0])
    height = nodes.new("ShaderNodeMapRange")
    height.inputs["From Min"].default_value = -1
    height.inputs["From Max"].default_value = 1
    links.new(split.outputs["Z"], height.inputs["Value"])
    ramp = nodes.new("ShaderNodeValToRGB")
    stops = ramp.color_ramp.elements
    stops[0].position, stops[0].color = 0.35, (0.05, 0.035, 0.022, 1)
    stops[1].position, stops[1].color = 0.78, (0.42, 0.52, 0.7, 1)
    horizon = stops.new(0.5)
    horizon.color = (0.85, 0.68, 0.48, 1)
    links.new(height.outputs["Result"], ramp.inputs["Fac"])
    links.new(ramp.outputs["Color"], background.inputs["Color"])
    background.inputs["Strength"].default_value = strength


def add_lights(scene, focus, scale):
    """Cinematic low key: a warm key high on the left that lets a helmet shadow the eyes, a
    faint cool fill, two strong rims behind and a broad softbox overhead that draws a long
    highlight down every plate and blade."""
    f = Vector(focus)
    add_area_light(scene, f + Vector((-1.6, -2.0, 2.4)) * scale, f, 260 * scale * scale, (1.0, 0.84, 0.66), 1.2 * scale)
    add_area_light(scene, f + Vector((1.8, -2.2, 0.6)) * scale, f, 30 * scale * scale, (0.7, 0.78, 1.0), 2.0 * scale)
    add_area_light(scene, f + Vector((2.0, 2.4, 1.6)) * scale, f, 600 * scale * scale, (0.75, 0.82, 1.0), 0.6 * scale)
    add_area_light(scene, f + Vector((-2.4, 2.2, 1.0)) * scale, f, 420 * scale * scale, (1.0, 0.62, 0.36), 0.6 * scale)
    add_area_light(scene, f + Vector((0.0, -1.5, 3.2)) * scale, f, 60 * scale * scale, (1.0, 0.95, 0.88), 3.0 * scale)
    add_environment(scene)
    # AgX rolls highlights off like film instead of clipping them to flat white.
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = "AgX - Punchy"
    scene.view_settings.exposure = 0.45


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


def _blur(values, radius):
    out = values
    for axis in (0, 1):
        pad = [(0, 0)] * values.ndim
        pad[axis] = (radius + 1, radius)
        total = np.cumsum(np.pad(out, pad, mode="edge"), axis=axis)
        size = out.shape[axis]
        out = (np.take(total, range(2 * radius + 1, 2 * radius + 1 + size), axis=axis) - np.take(total, range(0, size), axis=axis)) / (2 * radius + 1)
    return out


def shoot(scene, path):
    """Renders at twice the size and grades back down: the averaged pixels keep rivets, mail and
    hair crisp where a direct render at the final size smears them."""
    scene.render.resolution_x *= SUPERSAMPLE
    scene.render.resolution_y *= SUPERSAMPLE
    rig.render_to(scene, path)
    grade(path)


def grade(path):
    """Downsample, sharpen, and a slightly muted, warm finish. No paint filter: it smudged the
    small detail that makes armour read as forged and cloth as woven."""
    image = bpy.data.images.load(path)
    width, height = image.size
    pixels = np.empty(width * height * 4, dtype=np.float32)
    image.pixels.foreach_get(pixels)
    pixels = pixels.reshape(height, width, 4)
    k = SUPERSAMPLE if width % SUPERSAMPLE == 0 and height % SUPERSAMPLE == 0 and width >= 2 * SUPERSAMPLE * 64 else 1
    alpha = pixels[..., 3:4]
    premultiplied = pixels[..., :3] * alpha
    if k > 1:
        height, width = height // k, width // k
        premultiplied = premultiplied.reshape(height, k, width, k, 3).mean(axis=(1, 3))
        alpha = alpha.reshape(height, k, width, k, 1).mean(axis=(1, 3))
    rgb = premultiplied / np.maximum(alpha, 1e-4)
    soft = _blur(premultiplied, 2) / np.maximum(_blur(alpha, 2), 1e-4)
    rgb = np.clip(rgb + (rgb - soft) * 0.55 * (alpha > 0.3), 0, 1)
    luma = (rgb * np.array([0.2126, 0.7152, 0.0722])).sum(axis=2, keepdims=True)
    rgb = luma + (rgb - luma) * 0.9
    rgb = rgb * np.array([1.02, 1.0, 0.96])
    out = np.concatenate([np.clip(rgb, 0, 1), alpha], axis=2).astype(np.float32)
    bpy.data.images.remove(image)
    result = bpy.data.images.new("graded", width, height, alpha=True)
    result.pixels.foreach_set(out.ravel())
    result.filepath_raw = path
    result.file_format = "PNG"
    result.save()
    bpy.data.images.remove(result)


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
    shoot(scene, path)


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

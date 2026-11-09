"""Shared camera, light and output rig. Every civilization renders through this,
so all sprites line up with the Phaser grid and share one lighting language.

World convention (1 Blender unit = 1 grid tile):
    +X -> grid x -> screen down-right
    -Y -> grid y -> screen down-left
    (0, 0, 0) is the centre of a sprite's footprint.
The two wall faces the camera sees are therefore +X (lower right) and -Y (lower left).
"""

import json
import math
import os

import bpy
import numpy as np
from bpy_extras.object_utils import world_to_camera_view
from mathutils import Vector

# True 2:1 dimetric: sin(elevation) = 1/2, so a square tile projects to a 2:1 diamond.
CAMERA_ELEVATION = math.radians(30)
CAMERA_AZIMUTH = math.radians(45)
TILE_WIDTH_GAME = 128  # must match TILE_WIDTH in src/game/textures/generateTextures.ts
SUPERSAMPLE = 2  # sprites are authored at 2x so they stay crisp at max camera zoom

# Sun sits off screen-right, so +X walls are lit, -Y walls catch only a grazing
# rake and shadows fall up-left, as in the reference art. Changing SUN_AZIMUTH
# relights the whole kit on the next render.
SUN_AZIMUTH = math.radians(-12)
SUN_ELEVATION = math.radians(52)
SUN_COLOR = (1.0, 0.86, 0.66)
SUN_STRENGTH = 4.5
SUN_SOFTNESS = math.radians(2.5)
SKY_COLOR = (0.55, 0.70, 1.0)
SKY_STRENGTH = 0.58

GRADE_CONTRAST = 0.3
GRADE_GAMMA = 0.92  # below 1 lifts midtones without clipping the highlights
GRADE_SATURATION = 0.98

CAMERA_DISTANCE = 60.0


def pixels_per_unit(density=SUPERSAMPLE):
    """Horizontal texels per world unit: a tile's diamond is sqrt(2) units wide."""
    return TILE_WIDTH_GAME * density / math.sqrt(2)


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.world = bpy.data.worlds.new("sky")
    return scene


def configure_cycles(scene, samples):
    scene.render.engine = "CYCLES"
    scene.cycles.samples = samples
    scene.cycles.use_denoising = True
    scene.cycles.max_bounces = 6
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.adaptive_threshold = 0.02
    try:
        prefs = bpy.context.preferences.addons["cycles"].preferences
        prefs.compute_device_type = "METAL"
        prefs.get_devices()
        for device in prefs.devices:
            device.use = device.type == "METAL"
        scene.cycles.device = "GPU"
    except (TypeError, KeyError):
        scene.cycles.device = "CPU"

    # "Standard" keeps the saturated painted palette; AgX would wash it out.
    scene.view_settings.view_transform = "Standard"
    scene.view_settings.look = "None"
    scene.render.film_transparent = True


def add_lights(scene):
    bpy.ops.object.light_add(type="SUN", location=(0, 0, 50))
    sun = bpy.context.object
    sun.name = "sun"
    sun.data.color = SUN_COLOR
    sun.data.energy = SUN_STRENGTH
    sun.data.angle = SUN_SOFTNESS
    direction = Vector((
        math.cos(SUN_ELEVATION) * math.cos(SUN_AZIMUTH),
        math.cos(SUN_ELEVATION) * math.sin(SUN_AZIMUTH),
        math.sin(SUN_ELEVATION),
    ))
    sun.rotation_mode = "QUATERNION"
    sun.rotation_quaternion = direction.to_track_quat("Z", "Y")

    scene.world.use_nodes = True
    background = scene.world.node_tree.nodes["Background"]
    background.inputs["Color"].default_value = (*SKY_COLOR, 1)
    background.inputs["Strength"].default_value = SKY_STRENGTH


def configure_building_style(scene):
    """Textured historical materials without clipped highlights; opt-in for buildings only."""
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = "None"
    scene.view_settings.exposure = 0.35
    sun = bpy.data.objects.get("sun")
    if sun:
        sun.data.energy = 3.0
        sun.data.color = (1.0, 0.91, 0.78)
        sun.data.angle = math.radians(5)
    background = scene.world.node_tree.nodes.get("Background")
    if background:
        background.inputs["Color"].default_value = (0.7, 0.77, 0.85, 1)
        background.inputs["Strength"].default_value = 0.38


def add_camera(scene, width_px, height_px, anchor_y_px, density=SUPERSAMPLE):
    """Orthographic camera framing `width_px` x `height_px` with the world origin
    projected onto (centre, anchor_y_px)."""
    data = bpy.data.cameras.new("iso")
    data.type = "ORTHO"
    data.ortho_scale = max(width_px, height_px) / pixels_per_unit(density)
    camera = bpy.data.objects.new("iso", data)
    scene.collection.objects.link(camera)
    scene.camera = camera

    camera.rotation_euler = (math.pi / 2 - CAMERA_ELEVATION, 0, CAMERA_AZIMUTH)
    camera.location = (
        CAMERA_DISTANCE * math.cos(CAMERA_ELEVATION) * math.sin(CAMERA_AZIMUTH),
        -CAMERA_DISTANCE * math.cos(CAMERA_ELEVATION) * math.cos(CAMERA_AZIMUTH),
        CAMERA_DISTANCE * math.sin(CAMERA_ELEVATION),
    )
    data.clip_end = CAMERA_DISTANCE * 3

    # shift_y moves the image vertically, measured in units of the larger render side.
    data.shift_y = (anchor_y_px - height_px / 2) / max(width_px, height_px)

    scene.render.resolution_x = width_px
    scene.render.resolution_y = height_px
    scene.render.resolution_percentage = 100
    return camera


def project_to_pixels(scene, camera, world_point):
    uv = world_to_camera_view(scene, camera, Vector(world_point))
    return uv.x * scene.render.resolution_x, (1 - uv.y) * scene.render.resolution_y


def add_shadow_catcher(size=40):
    """Invisible ground that bakes only the cast shadow into the sprite's alpha."""
    bpy.ops.mesh.primitive_plane_add(size=size, location=(0, 0, 0))
    plane = bpy.context.object
    plane.name = "shadow_catcher"
    plane.is_shadow_catcher = True
    return plane


def opaque_bounds(path, threshold=0.8):
    """Bounding box of solid pixels, ignoring the soft cast shadow, so the game can
    place labels and hit areas against the visible building, not the empty canvas."""
    image = bpy.data.images.load(path)
    width, height = image.size
    pixels = np.empty(width * height * 4, dtype=np.float32)
    image.pixels.foreach_get(pixels)
    alpha = pixels[3::4].reshape(height, width)[::-1]
    bpy.data.images.remove(image)
    rows = np.where(alpha.max(axis=1) > threshold)[0]
    cols = np.where(alpha.max(axis=0) > threshold)[0]
    if not len(rows):
        return None
    return {
        "left": int(cols[0]),
        "top": int(rows[0]),
        "right": int(cols[-1]) + 1,
        "bottom": int(rows[-1]) + 1,
    }


def _box_blur(values, radius):
    """Three box passes along both axes, a cheap close match to a Gaussian."""
    result = values
    size = radius * 2 + 1
    for _ in range(3):
        for axis in (0, 1):
            padded = np.concatenate([
                np.take(result, [0] * (radius + 1), axis=axis),
                result,
                np.take(result, [-1] * radius, axis=axis),
            ], axis=axis)
            total = np.cumsum(padded, axis=axis)
            high = np.take(total, range(size, total.shape[axis]), axis=axis)
            low = np.take(total, range(0, total.shape[axis] - size), axis=axis)
            result = (high - low) / size
    return result


def grade(pixels):
    """Finishing pass on straight-alpha RGBA in display space: unsharp mask plus a gentle
    S-curve, the crisp printed look of classic pre-rendered sprites."""
    alpha = pixels[..., 3:4]
    premultiplied = pixels[..., :3] * alpha
    blurred = _box_blur(premultiplied, 1) / np.maximum(_box_blur(alpha, 1), 1e-3)
    rgb = pixels[..., :3] + (pixels[..., :3] - blurred) * 0.55 * (alpha > 0.5)
    rgb = np.clip(rgb, 0, 1)
    rgb = rgb ** GRADE_GAMMA
    rgb = rgb + (np.sin((rgb - 0.5) * 2 * np.pi) / (2 * np.pi)) * GRADE_CONTRAST
    luma = rgb.mean(axis=2, keepdims=True)
    rgb = luma + (rgb - luma) * GRADE_SATURATION
    return np.concatenate([np.clip(rgb, 0, 1), alpha], axis=2)


def painterly(pixels, radius=3):
    """Kuwahara filter: each pixel takes the calmest neighbouring quadrant. Edges stay sharp
    while surfaces settle into small flat strokes, which removes the smooth CG gradient that
    reads as plastic, and gives the hand-painted surface of classic strategy-game sprites."""
    alpha = pixels[..., 3:4]
    rgb = pixels[..., :3] * alpha
    size = radius + 1

    def windows(values):
        padded = np.pad(values, ((size, size), (size, size), (0, 0)), mode="edge")
        table = np.cumsum(np.cumsum(padded, axis=0), axis=1)
        results = []
        height, width = values.shape[:2]
        for dy in (-radius, 0):
            for dx in (-radius, 0):
                y0, x0 = size + dy - 1, size + dx - 1
                y1, x1 = y0 + size, x0 + size
                results.append((
                    table[y1:y1 + height, x1:x1 + width] - table[y0:y0 + height, x1:x1 + width]
                    - table[y1:y1 + height, x0:x0 + width] + table[y0:y0 + height, x0:x0 + width]
                ) / (size * size))
        return results

    means = windows(rgb)
    squares = windows(rgb ** 2)
    variances = [(sq - mean ** 2).sum(axis=2) for sq, mean in zip(squares, means)]
    best = np.argmin(np.stack(variances), axis=0)
    result = np.take_along_axis(np.stack(means), best[None, ..., None], axis=0)[0]
    straight = np.where(alpha > 1e-3, result / np.maximum(alpha, 1e-3), pixels[..., :3])
    return np.concatenate([np.clip(straight, 0, 1), alpha], axis=2)


def render_to(scene, path, file_format="PNG", quality=90):
    settings = scene.render.image_settings
    settings.file_format = file_format
    settings.color_mode = "RGBA" if file_format == "PNG" else "RGB"
    settings.quality = quality
    settings.compression = 90
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)


def finish_image(path, output_path=None, file_format="PNG", quality=90, paint_radius=0):
    """Grades a rendered image in place, or converts it to `output_path`."""
    image = bpy.data.images.load(path)
    width, height = image.size
    pixels = np.empty(width * height * 4, dtype=np.float32)
    image.pixels.foreach_get(pixels)
    source = pixels.reshape(height, width, 4)
    if paint_radius:
        # Half and half: enough to lose the CG sheen, not enough to posterize small detail.
        source = source * 0.5 + painterly(source, paint_radius) * 0.5
    graded = grade(source)
    image.pixels.foreach_set(graded.ravel())
    image.file_format = file_format
    image.save(filepath=output_path or path, quality=quality)
    bpy.data.images.remove(image)


def write_manifest(path, manifest):
    with open(path, "w", encoding="utf-8") as handle:
        json.dump(manifest, handle, indent=2)
        handle.write("\n")
    print(f"wrote {os.path.relpath(path)}")

"""Bust portraits of heroes, merchants and missionaries, into each civ's units/portraits/.

    blender -b --python tools/blender/render_people.py -- --civ rome
    blender -b --python tools/blender/render_people.py -- --civ rome --only hero-1 --samples 32

With the vendored MakeHuman profile the faces are real MakeHuman heads, one per person (see
art_kit/mpfb_heads.py); without it they fall back to the sculpted faces:

    BLENDER_USER_RESOURCES=$PWD/tools/blender/vendor/blender_user blender -b --python ...

They share the soldiers' bodies, lighting and paint with render_portraits.py, framed closer:
these are people the player gets to know by name, so the face has to read. Which hero wears
which picture is settled on the client from the hero's name.
"""

import argparse
import copy
import math
import os
import random
import sys

import bpy
import numpy as np
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import render_portraits as base  # noqa: E402
from art_kit import figures as fig  # noqa: E402
from art_kit import mpfb_heads, rig  # noqa: E402
from art_kit.figures import Look  # noqa: E402
from art_kit.materials import EraStyle, Materials  # noqa: E402
from civs import units  # noqa: E402

# Head and shoulders, at a portrait lens's distance (about 80 mm), eyes a third from the top.
BUST = {"focus": (0.0, 0.0, 1.58), "span": 0.66, "azimuth": -22, "height": 1.64}
EYES = Vector((0.0, -0.1, 1.625))
# What stands behind each civ's people, out of focus: a dark room lit by fire or lamps.
BACKDROP = {
    "rome": ("#1a0f0b", "#7a3a1c", "#d9802e"),
    "egypt": ("#1a130a", "#7a5a26", "#e0a440"),
    "persia": ("#0b1416", "#1f4a52", "#d08a3a"),
    "zhongguo": ("#140b0a", "#5a1c16", "#d4762a"),
}
SOLDIER = {"rome": units._rome, "egypt": units._egypt, "persia": units._persia, "zhongguo": units._zhongguo}
# Bare heads and plain robes look unfinished this close, so everyone wears something on the head
# and a cloak over the shoulders. Each civ's helmets, in the order its heroes wear them.
HELMETS = {
    "rome": (("galea", True), ("cap", True), ("galea", True), ("cap", True), ("galea", False), ("galea", True)),
    "egypt": (("khepresh", True), ("nemes", False), ("khepresh", True), ("jackal", True), ("nemes", False), ("khepresh", False)),
    "persia": (("spangen", True), ("turban", False), ("tiara", False), ("spangen", True), ("turban", False), ("tiara", False)),
    "zhongguo": (("lamellar_helm", True), ("fur_hat", False), ("lamellar_helm", True), ("cap", True), ("fur_hat", False), ("lamellar_helm", True)),
}
CIVILIAN = {
    "rome": {"skin": "#c99a72", "hair": "#2a1c12", "robe": ("#5a2d4a", "#7a6a4e"), "cloak": "#3f2a3a", "hat": ("turban", "kerchief"), "beard": False},
    "egypt": {"skin": "#a06f47", "hair": "#120c08", "robe": ("#1f5a94", "#ece4d0"), "cloak": "#17406e", "hat": ("kerchief", "nemes"), "beard": False},
    "persia": {"skin": "#bd8e63", "hair": "#16100b", "robe": ("#1f6f7d", "#8c2a54"), "cloak": "#14505a", "hat": ("turban", "tiara"), "beard": True},
    "zhongguo": {"skin": "#d2a877", "hair": "#0f0b08", "robe": ("#2f4a5e", "#8c1d18"), "cloak": "#22384a", "hat": ("fur_hat", "kerchief"), "beard": False},
}
MPFB = False  # set in main(): MakeHuman heads in place of the sculpted faces
MISSIONARY_CLOAK = {"rome": "#d8d0ba", "egypt": "#d8d0ba", "persia": "#e0d8c4", "zhongguo": "#c9b98a"}


def hero_looks(civ):
    looks = []
    for index, (helmet, metal) in enumerate(HELMETS[civ]):
        # The first three are gilded commanders, the rest officers in steel.
        look = SOLDIER[civ]("foot", 3 if index < 3 else 2)
        look.helmet, look.helmet_metal = helmet, metal
        if metal:
            look.helmet_color = units.GOLD if index < 3 else look.helmet_color
        else:
            look.helmet_color = look.cape or look.tunic
        look.cape = SOLDIER[civ]("foot", 3).cape
        look.shield, look.weapon = "", ""
        looks.append(look)
    return looks


def civilian(civ, index, kind):
    c = CIVILIAN[civ]
    merchant = kind == "merchant"
    look = Look(skin=c["skin"], hair=c["hair"], tunic=c["robe"][index], garment="robe", boots="#3d2a18", weapon="", shield="")
    look.helmet, look.helmet_metal = c["hat"][index], False
    look.helmet_color = c["cloak"] if merchant else MISSIONARY_CLOAK[civ]
    look.cape = c["cloak"] if merchant else MISSIONARY_CLOAK[civ]
    if c["beard"]:
        look.extras = {"beard": True}
    return look


def people(civ):
    rows = [(f"hero-{i + 1}", look) for i, look in enumerate(hero_looks(civ))]
    rows += [(f"merchant-{i + 1}", civilian(civ, i, "merchant")) for i in range(2)]
    rows += [(f"missionary-{i + 1}", civilian(civ, i, "missionary")) for i in range(2)]
    return rows


def _emission(name, color, strength):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    nodes.clear()
    out = nodes.new("ShaderNodeOutputMaterial")
    glow = nodes.new("ShaderNodeEmission")
    glow.inputs["Color"].default_value = (*color, 1)
    glow.inputs["Strength"].default_value = strength
    links.new(glow.outputs[0], out.inputs[0])
    return mat, nodes, links, glow


def add_backdrop(scene, civ, camera):
    """A smoky, firelit room behind the sitter, far enough back to fall out of focus, with a few
    embers drifting in it. It also lights the edges a little, as a real room would."""
    from art_kit.materials import srgb
    dark, mid, fire = (srgb(c)[:3] for c in BACKDROP[civ])
    forward = (EYES - camera.location).normalized()
    centre = EYES + forward * 2.2
    bpy.ops.mesh.primitive_plane_add(size=5.0, location=centre)
    plane = bpy.context.object
    plane.rotation_euler = forward.to_track_quat("Z", "Y").to_euler()
    mat, nodes, links, glow = _emission("backdrop", dark, 1.0)
    coord = nodes.new("ShaderNodeTexCoord")
    mapping = nodes.new("ShaderNodeMapping")
    mapping.inputs["Location"].default_value = (-0.62, -0.62, 0)
    links.new(coord.outputs["Generated"], mapping.inputs["Vector"])
    # A warm glow behind and a little left of the head, fading to dark at the edges.
    radial = nodes.new("ShaderNodeTexGradient")
    radial.gradient_type = "SPHERICAL"
    links.new(mapping.outputs["Vector"], radial.inputs["Vector"])
    smoke = nodes.new("ShaderNodeTexNoise")
    smoke.inputs["Scale"].default_value = 3.2
    smoke.inputs["Detail"].default_value = 9.0
    smoke.inputs["Roughness"].default_value = 0.62
    smoke.inputs["Distortion"].default_value = 0.8
    links.new(coord.outputs["Generated"], smoke.inputs["Vector"])
    shaped = nodes.new("ShaderNodeMath")
    shaped.operation = "MULTIPLY"
    links.new(radial.outputs["Fac"], shaped.inputs[0])
    links.new(smoke.outputs["Fac"], shaped.inputs[1])
    ramp = nodes.new("ShaderNodeValToRGB")
    stops = ramp.color_ramp.elements
    stops[0].position, stops[0].color = 0.02, (*dark, 1)
    stops[1].position, stops[1].color = 0.55, (*fire, 1)
    middle = stops.new(0.24)
    middle.color = (*mid, 1)
    links.new(shaped.outputs[0], ramp.inputs["Fac"])
    links.new(ramp.outputs["Color"], glow.inputs["Color"])
    glow.inputs["Strength"].default_value = 0.55
    plane.data.materials.append(mat)
    # Embers between the sitter and the wall, blurred into soft discs by the lens.
    ember, *_ = _emission("ember", fire, 14.0)
    rnd = random.Random(sum(map(ord, civ)))
    side = forward.cross(Vector((0, 0, 1))).normalized()
    for _ in range(14):
        depth = rnd.uniform(0.9, 1.9)
        point = EYES + forward * depth + side * rnd.uniform(-1.1, 1.1) + Vector((0, 0, rnd.uniform(-0.55, 0.65)))
        bpy.ops.mesh.primitive_ico_sphere_add(radius=rnd.uniform(0.006, 0.014), location=point, subdivisions=2)
        bpy.context.object.data.materials.append(ember)


def add_portrait_lights(scene, civ):
    """A portrait photographer's set: a big soft key high on the left that shapes the face, a
    weak cool fill so the shadow side keeps detail, warm and cool rims that cut the sitter out
    of the dark, and a small light from above on the helmet."""
    f = EYES
    base.add_area_light(scene, f + Vector((-1.6, -1.15, 0.8)), f, 160, (1.0, 0.82, 0.62), 1.1)
    base.add_area_light(scene, f + Vector((1.5, -1.6, 0.05)), f, 9, (0.78, 0.82, 1.0), 2.2)
    base.add_area_light(scene, f + Vector((-1.3, 1.5, 0.55)), f + Vector((0, 0, -0.1)), 200, (1.0, 0.6, 0.32), 0.45)
    base.add_area_light(scene, f + Vector((1.4, 1.4, 0.7)), f + Vector((0, 0, -0.1)), 150, (0.7, 0.8, 1.0), 0.45)
    base.add_area_light(scene, f + Vector((0.0, 0.5, 1.7)), f, 40, (1.0, 0.92, 0.8), 0.7)
    base.add_environment(scene, 0.22)
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = "AgX - Punchy"
    scene.view_settings.exposure = 0.3


def finish_portrait(path, seed):
    """What a lens and film add: darker corners, a faint bloom round the brightest highlights,
    a gentle S-curve and fine grain, so the picture reads as photographed rather than drawn."""
    image = bpy.data.images.load(path)
    width, height = image.size
    pixels = np.empty(width * height * 4, dtype=np.float32)
    image.pixels.foreach_get(pixels)
    rgb = pixels.reshape(height, width, 4)[..., :3].copy()
    ys, xs = np.mgrid[0:height, 0:width]
    dx, dy = (xs / width - 0.5) / 0.62, (ys / height - 0.55) / 0.7
    vignette = np.clip(1.0 - 0.42 * (dx * dx + dy * dy) ** 1.2, 0.0, 1.0)[..., None]
    rgb *= vignette
    bright = np.clip(rgb - 0.72, 0, None)
    rgb += base._blur(bright, 6) * 0.55
    rgb = np.clip(rgb, 0, 1)
    rgb = rgb + 0.12 * (rgb - 0.5) * (1 - np.abs(rgb - 0.5) * 2)
    grain = np.random.default_rng(seed).normal(0, 0.012, (height, width, 1)).astype(np.float32)
    rgb = np.clip(rgb + grain * (0.4 + 0.6 * (1 - rgb)), 0, 1)
    out = np.concatenate([rgb, np.ones((height, width, 1), np.float32)], axis=2)
    image.pixels.foreach_set(out.ravel())
    image.filepath_raw = path
    image.file_format = "PNG"
    image.save()
    bpy.data.images.remove(image)


def render(civ, stem, look, out_dir, samples):
    scene = rig.reset_scene()
    rig.configure_cycles(scene, samples)
    scene.render.film_transparent = False
    scene.cycles.max_bounces = 10
    palette = __import__(f"civs.{civ}", fromlist=["PALETTE"]).PALETTE
    look = copy.deepcopy(look)
    if MPFB:
        beard = "full" if look.extras.get("beard") else None
        look.extras["mpfb"] = mpfb_heads.spec_for(civ, stem, look.hair, beard)
    fig.soldier(Materials(palette, EraStyle()), look)
    base.add_camera(scene, BUST)
    camera = scene.camera
    camera.data.dof.use_dof = True
    camera.data.dof.focus_distance = (EYES - camera.location).length
    camera.data.dof.aperture_fstop = 2.0
    add_backdrop(scene, civ, camera)
    add_portrait_lights(scene, civ)
    path = os.path.join(out_dir, f"{stem}.png")
    base.shoot(scene, path)
    finish_portrait(path, sum(map(ord, civ + stem)))


def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    parser = argparse.ArgumentParser()
    parser.add_argument("--civ", default="")
    parser.add_argument("--only", default="")
    parser.add_argument("--samples", type=int, default=96)
    parser.add_argument("--sculpted", action="store_true", help="keep the sculpted faces even with MakeHuman installed")
    parser.add_argument("--out", default="", help="write here instead of the game's portraits folder")
    args = parser.parse_args(argv)
    global MPFB
    MPFB = not args.sculpted and mpfb_heads.available()
    print("== faces:", "MakeHuman" if MPFB else "sculpted")
    only = set(filter(None, args.only.split(",")))
    fig.PORTRAIT = True
    for civ in ([args.civ] if args.civ else base.CIVS):
        out_dir = args.out or os.path.join(base.ROOT, "public", "assets", "civilizations", civ, "units", "portraits")
        os.makedirs(out_dir, exist_ok=True)
        for stem, look in people(civ):
            # Heroes now come from render_heroes.py (full length, plus the bust); the old busts
            # here render only when asked for by name.
            if (not only and not stem.startswith("hero-")) or stem in only:
                print(f"== person {civ} {stem}")
                render(civ, stem, look, out_dir, args.samples)


main()

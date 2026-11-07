"""Full-length hero portraits for the hero window, into each civ's units/portraits/ as
hero-<n>-full.png (the standing figure) and hero-<n>.png (head and shoulders, for lists).

    BLENDER_USER_RESOURCES=$PWD/tools/blender/vendor/blender_user \\
        blender -b --python tools/blender/render_heroes.py -- --civ rome --only hero-1 --samples 64

Each hero is a whole MakeHuman body (art_kit/hero_body.py) posed with spear and sword, wearing
armour cut from that body (art_kit/hero_gear.py), against a stormy evening sky. Needs the
vendored MakeHuman profile (see tools/blender/README.md).
"""

import argparse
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
from art_kit import hero_body, mpfb_heads, rig  # noqa: E402
from art_kit import hero_gear as gear  # noqa: E402
from art_kit.hero_gear import Kit, cloth, leather, metal, wood  # noqa: E402

FULL = (640, 1000)
BUST = (480, 600)
HAIR = {"rome": "#2a1c12", "egypt": "#120c08", "persia": "#16100b", "zhongguo": "#0f0b08"}
BEARD = {
    "rome": ("short", "stubble", "short", "stubble", "short", "stubble"),
    "egypt": ("", "stubble", "", "goatee", "", "stubble"),
    "persia": ("full", "short", "full", "short", "full", "short"),
    "zhongguo": ("goatee", "short", "stubble", "goatee", "short", "stubble"),
}
GOLD, BRONZE, STEEL, IRON = "#d8a94a", "#b07a3c", "#a9adb0", "#6c6e70"


class Materials:
    """The colour conversion mpfb_heads' beard code expects."""

    @staticmethod
    def linear(hex_color):
        return gear.lin(hex_color)


# --- outfits ----------------------------------------------------------------------------------

def outfit_rome(kit, index, rnd):
    commander = index < 3
    # Polished, not chased: a Roman muscle cuirass is smooth bronze.
    plate = metal(f"rome_plate{index}", "#c08a3a" if commander else BRONZE, 0.22)
    trim = metal("rome_trim", GOLD, 0.2)
    red = ("#6e0e0a", "#5a0c16", "#74140e", "#4e0e1c", "#6a1a08", "#5e0c0c")[index]
    wool = cloth(f"rome_wool{index}", red, 0.5)
    strap = leather("rome_strap", "#2e140a")
    hide = leather("rome_boot", "#3a2010")
    p = kit.p
    kit.tunic(wool, sleeve=0.45)
    kit.skirt(wool, p["pelvis"].z + 0.02, p["knee.L"].z + 0.14, flare=0.05)
    kit.cuirass(plate, hem=0.03)
    kit.pteruges(strap, p["pelvis"].z + 0.04, 0.2, 24, 0.048, 0, studs=trim)
    kit.pteruges(strap, p["pelvis"].z + 0.04, 0.17, 24, 0.048, 1, name="pteruges_b", studs=trim)
    for side in ("L", "R"):
        kit.shoulder_straps(strap, side, 6, 0.14, trim)
    kit.belt(strap, p["pelvis"].z + 0.05, 0.045, trim)
    kit.greaves(plate)
    kit.bracers(strap)
    kit.boots(hide, 0.16)
    kit.cape(wool, length=1.35, clasp=trim)
    helmet = kit.skullcap(plate)
    kit.crest("#4a0604" if commander else "#b8a888", "#2a1a10", helmet)
    kit.spear(wood(), metal("spearhead", STEEL, 0.25))
    kit.sword(leather("grip", "#2a1a10"), trim, leather("scabbard", "#3a1a12"))


def outfit_egypt(kit, index, rnd):
    """Pleated white linen kilt, broad collar and nemes; commanders wear a scale corselet."""
    commander = index < 3
    p = kit.p
    gold = metal("egypt_gold", GOLD, 0.22, gear.pattern_bands)
    linen = cloth("egypt_linen", "#e6dcc4", 0.35, weave=1400.0, rough=0.8, scan="rough_linen")
    stripe = ("#1c3a8a", "#20405a", "#6a1a12", "#1c3a8a", "#20405a", "#2a2a5a")[index]
    nemes = gear.striped(f"nemes{index}", "#d6b04a", stripe, 0.03)
    hide = leather("egypt_sandal", "#4a2c14")
    kit.skirt(linen, p["pelvis"].z + 0.05, p["knee.L"].z + 0.08, flare=0.06, pleats=46, depth=0.012)
    if commander:
        scales = metal(f"egypt_scale{index}", BRONZE, 0.32, gear.pattern_scales)
        kit.cuirass(scales, hem=0.04, offset=0.016)
    kit.collar(metal("egypt_collar", GOLD, 0.3, gear.pattern_bands), inner=0.075, outer=0.17)
    kit.belt(gold, p["pelvis"].z + 0.06, 0.05)
    kit.bracers(gold)
    kit.boots(hide, 0.03)
    kit.headcloth(nemes, 0.3)
    kit.spear(wood(), metal("spearhead", BRONZE, 0.25))
    kit.sword(leather("grip", "#2a1a10"), gold, leather("scabbard", "#3a1a12"))


def outfit_persia(kit, index, rnd):
    """Long-sleeved tunic over trousers, a tall felt cap; commanders in gilded scale."""
    commander = index < 3
    p = kit.p
    colour = ("#4a1450", "#7a4a10", "#1a3a5a", "#5a1418", "#2a4a2a", "#6a3a10")[index]
    tunic = cloth(f"persia_tunic{index}", colour, 0.45)
    legs = cloth(f"persia_trousers{index}", ("#c8a050", "#3a2a40", "#b88a40", "#2a2a3a", "#a87a3a", "#3a2a20")[index], 0.4)
    trim = metal("persia_gold", GOLD, 0.22)
    hide = leather("persia_boot", "#3a2414")
    kit.trousers(legs, p["knee.L"].z + 0.12)
    kit.tunic(tunic, sleeve=1.0)
    kit.skirt(tunic, p["pelvis"].z + 0.02, p["knee.L"].z + 0.05, flare=0.07, pleats=18, depth=0.016)
    if commander:
        kit.cuirass(metal(f"persia_scale{index}", "#b89040", 0.3, gear.pattern_scales), hem=0.03)
        kit.cape(cloth(f"persia_cape{index}", "#3a0e3e", 0.5), length=1.3, clasp=trim)
    kit.belt(leather("persia_belt", "#2a1a10"), p["pelvis"].z + 0.05, 0.05, trim)
    kit.boots(hide, 0.24)
    kit.tall_cap(cloth(f"persia_cap{index}", "#d8c8a0" if commander else "#8a6a40", 0.3), 0.2)
    kit.spear(wood(), metal("spearhead", STEEL, 0.25))
    kit.sword(leather("grip", "#2a1a10"), trim, leather("scabbard", "#3a1a12"))


def outfit_zhongguo(kit, index, rnd):
    """Robe to the shins under lamellar iron, lamellar tassets, a plumed iron helmet."""
    commander = index < 3
    p = kit.p
    robe = cloth(f"zh_robe{index}", ("#7a0e0e", "#1a1a20", "#6a120a", "#202630", "#7a1a10", "#1a2018")[index], 0.45)
    iron = metal(f"zh_iron{index}", "#8a7a5a" if commander else IRON, 0.35, gear.pattern_lamellar)
    trim = metal("zh_bronze", BRONZE, 0.25)
    cord = leather("zh_cord", "#4a1010")
    kit.tunic(robe, sleeve=0.9)
    kit.skirt(robe, p["pelvis"].z + 0.02, p["knee.L"].z - 0.22, flare=0.08, pleats=14, depth=0.012)
    kit.cuirass(iron, hem=0.05)
    kit.pteruges(iron, p["pelvis"].z + 0.06, 0.26, 12, 0.085, 0, name="tassets", studs=trim)
    for side in ("L", "R"):
        kit.shoulder_straps(iron, side, 5, 0.16, trim)
    kit.belt(cord, p["pelvis"].z + 0.06, 0.05, trim)
    kit.bracers(leather("zh_bracer", "#2a1a12"))
    kit.boots(leather("zh_boot", "#18120e"), 0.3)
    helmet = kit.skullcap(iron, nape=0.08)
    kit.crest("#6a0a08" if commander else "#2a2018", "#2a1a10", helmet)
    kit.spear(wood("shaft", "#3a2414"), metal("spearhead", STEEL, 0.25))
    kit.sword(cord, trim, leather("scabbard", "#1a1210"))


OUTFITS = {"rome": outfit_rome, "egypt": outfit_egypt, "persia": outfit_persia, "zhongguo": outfit_zhongguo}


# --- scene ------------------------------------------------------------------------------------

SKY = {
    # horizon glow, upper sky, cloud lit side, cloud shadow side
    "rome": ("#f0a050", "#3a4658", "#e8b07a", "#4a3c3c"),
    "egypt": ("#f6c060", "#4a5a74", "#f0c890", "#5a4a40"),
    "persia": ("#e89060", "#2e3e58", "#e0a080", "#3e3444"),
    "zhongguo": ("#e88a4a", "#34404e", "#e0a070", "#3e3436"),
}


# A photographed sunset sky (Poly Haven, CC0), when present: its low sun sits behind the hero,
# just out of frame to the right, so it rims armour and hair the way a real evening does.
HDRI = os.path.join(gear.SCANS, "kloppenheim_06_puresky_4k.hdr")
HDRI_TURN = 80.0  # degrees about z that put the sun there


def add_hdri(scene, strength=0.4):
    """Light and reflections from the photographed sky; the camera keeps seeing the painted
    storm (built by add_sky before this), which reads better behind a hero than a real one."""
    world = scene.world
    nodes, links = world.node_tree.nodes, world.node_tree.links
    painted = nodes["Background"]
    out = next(n for n in nodes if n.type == "OUTPUT_WORLD")
    real = nodes.new("ShaderNodeBackground")
    real.inputs["Strength"].default_value = strength
    path = nodes.new("ShaderNodeLightPath")
    pick = nodes.new("ShaderNodeMixShader")
    links.new(path.outputs["Is Camera Ray"], pick.inputs["Fac"])
    links.new(real.outputs[0], pick.inputs[1])
    links.new(painted.outputs[0], pick.inputs[2])
    links.new(pick.outputs[0], out.inputs["Surface"])
    env = nodes.new("ShaderNodeTexEnvironment")
    env.image = bpy.data.images.load(HDRI, check_existing=True)
    tc = nodes.new("ShaderNodeTexCoord")
    mapping = nodes.new("ShaderNodeMapping")
    mapping.inputs["Rotation"].default_value = (0.0, 0.0, math.radians(HDRI_TURN))
    links.new(tc.outputs["Generated"], mapping.inputs["Vector"])
    links.new(mapping.outputs["Vector"], env.inputs["Vector"])
    links.new(env.outputs["Color"], real.inputs["Color"])


def add_sky(scene, civ):
    """A stormy evening sky: a warm band low down, heavy clouds lit from behind the hero."""
    horizon, upper, lit, dark = (gear.lin(c) for c in SKY[civ])
    world = scene.world
    world.use_nodes = True
    nodes, links = world.node_tree.nodes, world.node_tree.links
    bg = nodes["Background"]
    tc = nodes.new("ShaderNodeTexCoord")
    sep = nodes.new("ShaderNodeSeparateXYZ")
    links.new(tc.outputs["Generated"], sep.inputs["Vector"])
    grad = nodes.new("ShaderNodeValToRGB")
    grad.color_ramp.elements[0].position = 0.0
    grad.color_ramp.elements[0].color = horizon
    grad.color_ramp.elements[1].position = 0.35
    grad.color_ramp.elements[1].color = upper
    links.new(sep.outputs["Z"], grad.inputs["Fac"])
    mapping = nodes.new("ShaderNodeMapping")
    mapping.inputs["Scale"].default_value = (1.0, 1.0, 3.0)
    links.new(tc.outputs["Generated"], mapping.inputs["Vector"])
    clouds = nodes.new("ShaderNodeTexNoise")
    clouds.inputs["Scale"].default_value = 2.2
    clouds.inputs["Detail"].default_value = 12.0
    clouds.inputs["Roughness"].default_value = 0.62
    clouds.inputs["Distortion"].default_value = 0.4
    links.new(mapping.outputs["Vector"], clouds.inputs["Vector"])
    shape = nodes.new("ShaderNodeMapRange")
    shape.inputs["From Min"].default_value = 0.45
    shape.inputs["From Max"].default_value = 0.68
    links.new(clouds.outputs["Fac"], shape.inputs["Value"])
    light = nodes.new("ShaderNodeTexNoise")
    light.inputs["Scale"].default_value = 3.5
    light.inputs["Detail"].default_value = 8.0
    links.new(mapping.outputs["Vector"], light.inputs["Vector"])
    cloud_color = nodes.new("ShaderNodeValToRGB")
    cloud_color.color_ramp.elements[0].color = dark
    cloud_color.color_ramp.elements[1].color = lit
    cloud_color.color_ramp.elements[0].position = 0.35
    cloud_color.color_ramp.elements[1].position = 0.65
    links.new(light.outputs["Fac"], cloud_color.inputs["Fac"])
    mix = nodes.new("ShaderNodeMix")
    mix.data_type = "RGBA"
    links.new(shape.outputs["Result"], mix.inputs["Factor"])
    links.new(grad.outputs["Color"], mix.inputs[6])
    links.new(cloud_color.outputs["Color"], mix.inputs[7])
    links.new(mix.outputs[2], bg.inputs["Color"])
    if os.path.exists(HDRI):
        bg.inputs["Strength"].default_value = 0.8
        add_hdri(scene)
        return
    # The camera sees the sky at full strength, but it lights the hero only faintly: lit
    # evenly from the whole dome he looked flat and every dark dye washed out to beige.
    path = nodes.new("ShaderNodeLightPath")
    strength = nodes.new("ShaderNodeMapRange")
    strength.inputs["To Min"].default_value = 0.22
    strength.inputs["To Max"].default_value = 0.8
    links.new(path.outputs["Is Camera Ray"], strength.inputs["Value"])
    links.new(strength.outputs["Result"], bg.inputs["Strength"])


SKY_HAZE = "#8a6a50"


def add_ground(scene):
    """Rough stone and dust underfoot, falling away into haze."""
    bpy.ops.mesh.primitive_plane_add(size=60)
    ground = bpy.context.active_object
    mat, nodes, links, bsdf = gear._new_material("ground")
    stone = gear._noise(nodes, links, 1.6, 10.0, distortion=0.4)
    ramp = nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].color = gear.lin("#0c0a08")
    ramp.color_ramp.elements[1].color = gear.lin("#2a2219")
    links.new(stone.outputs["Fac"], ramp.inputs["Fac"])
    # Far off the ground fades into the haze of the horizon.
    tc = nodes.new("ShaderNodeTexCoord")
    dist = nodes.new("ShaderNodeVectorMath")
    dist.operation = "LENGTH"
    links.new(tc.outputs["Object"], dist.inputs[0])
    haze = nodes.new("ShaderNodeMapRange")
    haze.inputs["From Min"].default_value = 9.0
    haze.inputs["From Max"].default_value = 30.0
    links.new(dist.outputs["Value"], haze.inputs["Value"])
    color = gear._mix(nodes, links, ramp.outputs["Color"], gear.lin(SKY_HAZE), haze.outputs["Result"])
    links.new(color, bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = 1.0
    # Seen this low, any gloss mirrors the bright sky and the dark earth turns beige.
    bsdf.inputs["Specular IOR Level"].default_value = 0.05
    bump = nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.6
    links.new(stone.outputs["Fac"], bump.inputs["Height"])
    links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    # Far away the ground thins out to show the sky behind it, so there is no hard edge at
    # the horizon.
    fade = nodes.new("ShaderNodeMapRange")
    fade.inputs["From Min"].default_value = 7.0
    fade.inputs["From Max"].default_value = 22.0
    links.new(dist.outputs["Value"], fade.inputs["Value"])
    clear = nodes.new("ShaderNodeBsdfTransparent")
    mixer = nodes.new("ShaderNodeMixShader")
    links.new(fade.outputs["Result"], mixer.inputs["Fac"])
    links.new(bsdf.outputs[0], mixer.inputs[1])
    links.new(clear.outputs[0], mixer.inputs[2])
    links.new(mixer.outputs[0], nodes["Material Output"].inputs["Surface"])
    ground.data.materials.append(mat)


def add_lights(scene, real_sky=False):
    def area(name, location, target, power, color, size):
        light = bpy.data.lights.new(name, "AREA")
        light.energy = power
        light.color = color
        light.size = size
        obj = bpy.data.objects.new(name, light)
        obj.location = location
        obj.rotation_euler = (Vector(target) - Vector(location)).to_track_quat("-Z", "Y").to_euler()
        scene.collection.objects.link(obj)
    # With the real sky its sun does the rim; these only help it.
    rim_k = 0.35 if real_sky else 1.0
    # Low sun behind and to the hero's left: a hot rim on armour and hair.
    area("rim", (3.0, 4.5, 3.2), (0, 0, 1.2), 1400 * rim_k, (1.0, 0.72, 0.45), 1.5)
    area("rim2", (-3.2, 3.5, 2.5), (0, 0, 1.3), 650 * rim_k, (1.0, 0.78, 0.55), 1.2)
    # Key: warm and fairly hard, from well round to the camera's left, so the far side of the
    # face and body falls into shadow the way a painter lights a figure.
    area("key", (-3.6, -1.6, 3.0), (0, 0, 1.4), 420, (1.0, 0.86, 0.7), 1.0)
    # The faintest cool fill, so the shadow side keeps its shapes.
    area("fill", (2.8, -3.0, 1.6), (0, 0, 1.0), 12, (0.6, 0.7, 1.0), 3.0)


def add_camera(scene, target, span, azimuth=-14, height=0.95, lens=70):
    cam = bpy.data.objects.new("camera", bpy.data.cameras.new("camera"))
    scene.collection.objects.link(cam)
    scene.camera = cam
    cam.data.lens = lens
    sensor = cam.data.sensor_width
    # Distance that fits `span` metres of height in the frame.
    aspect = scene.render.resolution_y / scene.render.resolution_x
    vfov = 2 * math.atan(sensor * aspect / 2 / lens) if aspect > 1 else 2 * math.atan(sensor / 2 / lens)
    cam.data.sensor_fit = "VERTICAL" if aspect > 1 else "HORIZONTAL"
    if aspect > 1:
        cam.data.sensor_height = sensor * aspect
        vfov = 2 * math.atan(cam.data.sensor_height / 2 / lens)
    dist = span / 2 / math.tan(vfov / 2)
    a = math.radians(azimuth)
    cam.location = (target.x + math.sin(a) * dist, target.y - math.cos(a) * dist, height)
    cam.rotation_euler = (target - cam.location).to_track_quat("-Z", "Y").to_euler()
    cam.data.dof.use_dof = True
    cam.data.dof.focus_distance = dist
    cam.data.dof.aperture_fstop = 4.0
    return cam


def build_hero(civ, index, stem):
    spec = mpfb_heads.spec_for(civ, stem, HAIR[civ], BEARD[civ][index])
    body, parts, points = hero_body.build(spec)
    lift = hero_body.ground(body, parts)
    for k in points:
        points[k] = points[k] + Vector((0, 0, lift))
    body["_scale"] = 1.0
    body["_eye_z"] = points["eye"].z
    mpfb_heads._roughen_skin(body, 1.0)
    mpfb_heads._dye_hair(parts, spec, Materials())
    mpfb_heads._darken_stubble(body, spec, 0.35)
    mpfb_heads._add_beard(body, spec, Materials(), body["_mouth"], body["_chin"])
    sub = body.modifiers.new("sub", "SUBSURF")
    sub.levels = 1
    sub.render_levels = 2
    kit = Kit(body, points, f"{civ}:{stem}")
    OUTFITS[civ](kit, index, random.Random(f"{civ}:{stem}"))
    drape_cloth(body, points)
    return points


def drape_cloth(body, points):
    """Skirts and cloaks fall onto the body under cloth simulation (hero_gear.drape)."""
    solid = [body] + [bpy.data.objects[n] for n in ("cuirass", "belt", "trousers", "tunic") if n in bpy.data.objects]
    for obj in [o for o in bpy.data.objects if o.name.startswith("skirt")]:
        top = max((obj.matrix_world @ v.co).z for v in obj.data.vertices)
        gear.drape(obj, solid, top - 0.03)
    if "cape" in bpy.data.objects:
        gear.drape(bpy.data.objects["cape"], solid, points["shoulder.L"].z - 0.02, stiffness=18.0, bending=1.2, mass=0.5)


def vignette(path, amount=0.42):
    """Darken the corners, as a painter would, to hold the eye on the figure."""
    image = bpy.data.images.load(path)
    w, h = image.size
    px = np.empty(w * h * 4, dtype=np.float32)
    image.pixels.foreach_get(px)
    px = px.reshape(h, w, 4)
    y, x = np.mgrid[0:h, 0:w]
    r = np.sqrt(((x - w / 2) / (w * 0.62)) ** 2 + ((y - h * 0.55) / (h * 0.62)) ** 2)
    k = 1.0 - amount * np.clip(r - 0.45, 0, 1) ** 1.6
    px[..., :3] *= k[..., None]
    image.pixels.foreach_set(px.ravel())
    image.filepath_raw = path
    image.file_format = "PNG"
    image.save()
    bpy.data.images.remove(image)


def render(civ, index, out_dir, samples, full_only=False):
    stem = f"hero-{index + 1}"
    scene = rig.reset_scene()
    rig.configure_cycles(scene, samples)
    scene.render.film_transparent = False
    scene.cycles.max_bounces = 10
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = "AgX - Medium High Contrast"
    points = build_hero(civ, index, stem)
    add_sky(scene, civ)
    add_ground(scene)
    add_lights(scene, os.path.exists(HDRI))
    shots = [("full", FULL, Vector((0, 0, 1.08)), 2.45, 0.95, 70)]
    eye = points["eye"]
    if not full_only:
        shots.append(("bust", BUST, Vector((eye.x, eye.y, eye.z - 0.1)), 0.62, eye.z + 0.02, 85))
    for kind, (w, h), target, span, height, lens in shots:
        scene.render.resolution_x, scene.render.resolution_y = w, h
        if scene.camera:
            bpy.data.objects.remove(scene.camera)
        cam = add_camera(scene, target, span, -14, height, lens)
        if kind == "bust":
            cam.data.dof.aperture_fstop = 2.2
        path = os.path.join(out_dir, f"{stem}{'-full' if kind == 'full' else ''}.png")
        base.shoot(scene, path)
        vignette(path)
        print("wrote", path)


def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    parser = argparse.ArgumentParser()
    parser.add_argument("--civ", default="")
    parser.add_argument("--only", default="")
    parser.add_argument("--samples", type=int, default=96)
    parser.add_argument("--out", default="")
    parser.add_argument("--full-only", action="store_true", help="skip the bust (for quick looks)")
    args = parser.parse_args(argv)
    if not mpfb_heads.available():
        sys.exit("MakeHuman (MPFB) is not available: set BLENDER_USER_RESOURCES, see tools/blender/README.md")
    only = set(filter(None, args.only.split(",")))
    for civ in ([args.civ] if args.civ else list(OUTFITS)):
        out_dir = args.out or os.path.join(base.ROOT, "public", "assets", "civilizations", civ, "units", "portraits")
        os.makedirs(out_dir, exist_ok=True)
        for index in range(6):
            if not only or f"hero-{index + 1}" in only:
                print(f"== hero {civ} hero-{index + 1}")
                render(civ, index, out_dir, args.samples, args.full_only)


main()

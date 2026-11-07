"""Real faces for the portraits: heads built with MPFB (the MakeHuman add-on for Blender) from
the CC0 MakeHuman system assets, set on the procedural bodies in place of the sculpted face.

The add-on and its assets are tools, not game content, and live outside the repo's tracked
files (tools/blender/vendor, gitignored). Blender finds them through an isolated user profile:

    BLENDER_USER_RESOURCES=tools/blender/vendor/blender_user blender -b --python ...

`available()` says whether that profile is in use; without it the portraits fall back to the
sculpted faces. Every head is built from a `HeadSpec`, so the same hero always gets the same face.
"""

import math
import random
from dataclasses import dataclass, field

import bpy
from mathutils import Matrix, Vector

MODULE = "bl_ext.user_default.mpfb"
EYES_UUID = "2c12f43b-1303-432c-b7ce-d78346baf2e6"  # eyes/high-poly.mhclo, for its iris colour

# How much of each MakeHuman ancestry a civ's people carry: (asian, caucasian, african).
RACE = {
    "rome": (0.02, 0.9, 0.08),
    "egypt": (0.03, 0.47, 0.5),
    "persia": (0.1, 0.8, 0.1),
    "zhongguo": (0.9, 0.08, 0.02),
}
# Sun on the skin, multiplied into MakeHuman's indoor-pale colour maps.
TAN = {"rome": (0.84, 0.69, 0.55), "egypt": (1.0, 0.95, 0.9), "persia": (0.82, 0.67, 0.52), "zhongguo": (0.9, 0.76, 0.6)}
SKIN = {"rome": "caucasian", "egypt": "african", "persia": "caucasian", "zhongguo": "asian"}
EYE_COLORS = {
    "rome": ("brown", "brown", "brown", "green", "brown", "grey"),
    "egypt": ("brown",),
    "persia": ("brown", "brown", "brown", "green"),
    "zhongguo": ("brown",),
}
# Beard styles each civ's men wear, weighted by repetition. Romans of the age shaved; Persians
# were proud of their beards; Egyptians shaved clean; Han officers kept moustaches and goatees.
BEARDS = {
    "rome": ("", "stubble", "short", "", "stubble", "short"),
    "egypt": ("", "", "", "stubble"),
    "persia": ("full", "full", "short", "full"),
    "zhongguo": ("goatee", "moustache", "", "goatee", "stubble"),
}
# Shape keys that make one face differ from another, each as a (less, more) pair.
FEATURES = [
    ("nose-hump-decr", "nose-hump-incr"), ("nose-scale-horiz-decr", "nose-scale-horiz-incr"),
    ("nose-scale-vert-decr", "nose-scale-vert-incr"), ("nose-point-down", "nose-point-up"),
    ("nose-flaring-decr", "nose-flaring-incr"), ("nose-curve-concave", "nose-curve-convex"),
    ("chin-prominent-decr", "chin-prominent-incr"), ("chin-width-decr", "chin-width-incr"),
    ("chin-height-decr", "chin-height-incr"), ("chin-bones-decr", "chin-bones-incr"),
    ("mouth-scale-horiz-decr", "mouth-scale-horiz-incr"), ("mouth-lowerlip-volume-decr", "mouth-lowerlip-volume-incr"),
    ("mouth-upperlip-volume-decr", "mouth-upperlip-volume-incr"), ("mouth-angles-down", "mouth-angles-up"),
    ("forehead-scale-vert-decr", "forehead-scale-vert-incr"), ("forehead-nubian-decr", "forehead-nubian-incr"),
    ("head-fat-decr", "head-fat-incr"), ("head-scale-horiz-decr", "head-scale-horiz-incr"),
    ("eyebrows-trans-down", "eyebrows-trans-up"), ("eyebrows-angle-down", "eyebrows-angle-up"),
]
SIDED = [
    ("cheek-bones-decr", "cheek-bones-incr"), ("cheek-volume-decr", "cheek-volume-incr"),
    ("eye-scale-decr", "eye-scale-incr"), ("eye-bag-decr", "eye-bag-incr"),
    ("eye-height2-decr", "eye-height2-incr"), ("eye-trans-down", "eye-trans-up"),
]
# The sculpted head these replace: half its width a little above the eyes, in head space.
SCULPT_HALF_WIDTH = 0.0935
SCULPT_WIDTH_ABOVE_EYES = 0.05
SCULPT_CHIN = 0.128  # eyes to the underside of the chin


@dataclass
class HeadSpec:
    civ: str
    age: float = 0.6  # MakeHuman's 0..1, where 0.5 is 25 years and 1.0 is 90
    weight: float = 0.5
    muscle: float = 0.7
    race: tuple = (0.0, 1.0, 0.0)
    skin: str = "middleage_caucasian_male"
    eyes: str = "brown"
    eyebrows: str = "eyebrow001"
    eyelashes: str = "eyelashes01"
    beard: str = ""
    hair_color: str = "#2a1c12"
    targets: list = field(default_factory=list)


def available():
    """True when Blender runs with the vendored profile that has MPFB installed."""
    try:
        bpy.ops.preferences.addon_enable(module=MODULE)
        __import__(MODULE + ".services.humanservice")
        return True
    except Exception:  # noqa: BLE001 - any failure means fall back to the sculpted faces
        return False


def spec_for(civ, stem, hair_color, beard=None):
    """The face a person keeps across renders, drawn from their civ's looks by their name."""
    rnd = random.Random(f"{civ}:{stem}")
    elder = stem.startswith("missionary")
    age = rnd.uniform(0.84, 0.95) if elder else rnd.uniform(0.64, 0.84)
    asian, caucasian, african = RACE[civ]
    jitter = [max(0.0, v + rnd.uniform(-0.12, 0.12)) for v in (asian, caucasian, african)]
    total = sum(jitter)
    race = tuple(v / total for v in jitter)
    band = "middleage" if age < 0.86 else "old"
    targets = []
    for less, more in rnd.sample(FEATURES, 14):
        value = rnd.choice((-1, 1)) * rnd.uniform(0.3, 0.85)
        if less.startswith("mouth-angles"):
            value *= 0.35  # a strong pull reads as a grimace, not a face
        targets.append({"target": more if value > 0 else less, "value": abs(value)})
    # Men who have spent their lives outdoors: a squarer head, lines and bags that deepen with age.
    targets.append({"target": "head-square", "value": rnd.uniform(0.2, 0.5)})
    targets.append({"target": "mouth-laugh-lines-in", "value": rnd.uniform(0.2, 0.6)})
    for side in ("l", "r"):
        targets.append({"target": f"{side}-eye-bag-incr", "value": (age - 0.55) * 1.4})
    for less, more in rnd.sample(SIDED, 4):
        value = rnd.choice((-1, 1)) * rnd.uniform(0.2, 0.55)
        for side in ("l", "r"):
            targets.append({"target": f"{side}-{more if value > 0 else less}", "value": abs(value)})
    if beard is None:
        beard = rnd.choice(BEARDS[civ])
    return HeadSpec(
        civ=civ,
        age=age,
        weight=rnd.uniform(0.3, 0.8),
        muscle=rnd.uniform(0.5, 1.0),
        race=race,
        skin=f"{band}_{SKIN[civ]}_male",
        eyes=rnd.choice(EYE_COLORS[civ]),
        eyebrows=f"eyebrow{rnd.randint(1, 12):03d}",
        eyelashes=rnd.choice(("eyelashes01", "eyelashes02")),
        beard=beard,
        hair_color=hair_color,
        targets=targets,
    )


def _build_human(spec):
    from importlib import import_module
    # Each portrait starts from factory settings, which switches add-ons off again.
    if MODULE not in bpy.context.preferences.addons:
        bpy.ops.preferences.addon_enable(module=MODULE)
    HumanService = import_module(MODULE + ".services.humanservice").HumanService
    info = HumanService._create_default_human_info_dict()
    info["phenotype"].update(gender=1.0, age=spec.age, muscle=spec.muscle, weight=spec.weight)
    asian, caucasian, african = spec.race
    info["phenotype"]["race"] = {"asian": asian, "caucasian": caucasian, "african": african}
    info["eyes"] = "high-poly.mhclo"
    info["eyebrows"] = f"{spec.eyebrows}.mhclo"
    info["eyelashes"] = f"{spec.eyelashes}.mhclo"
    info["teeth"] = "teeth_base.mhclo"
    info["hair"] = "short02.mhclo"  # cropped hair: what shows under a hat's rim
    info["eyes_material_type"] = "MAKESKIN"
    info["alternative_materials"] = {EYES_UUID: f"{spec.eyes}.mhmat"}
    info["skin_mhmat"] = f"{spec.skin}.mhmat"
    info["skin_material_type"] = "ENHANCED_SSS"
    info["targets"] = spec.targets
    settings = HumanService.get_default_deserialization_settings()
    settings["load_clothes"] = False
    before = set(bpy.data.objects)
    basemesh = HumanService.deserialize_from_dict(info, settings)
    parts = [o for o in bpy.data.objects if o not in before and o.type == "MESH" and o is not basemesh]
    return basemesh, parts


def _bake(obj):
    """Freeze shape keys and the helper mask so the mesh can be cut like any other."""
    bpy.context.view_layer.objects.active = obj
    if obj.data.shape_keys:
        obj.shape_key_add(name="mix", from_mix=True)
        keys = obj.data.shape_keys.key_blocks
        mixed = [v.co.copy() for v in keys["mix"].data]
        obj.shape_key_clear()
        for v, co in zip(obj.data.vertices, mixed):
            v.co = co
    for mod in list(obj.modifiers):
        if mod.type == "MASK":
            with bpy.context.temp_override(object=obj, active_object=obj):
                bpy.ops.object.modifier_apply(modifier=mod.name)
        elif mod.type == "ARMATURE":
            obj.modifiers.remove(mod)


def _cut_below(obj, z):
    import bmesh
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    world = obj.matrix_world
    doomed = [v for v in bm.verts if (world @ v.co).z < z]
    bmesh.ops.delete(bm, geom=doomed, context="VERTS")
    bm.to_mesh(obj.data)
    bm.free()


def _eye_center(eyes):
    points = [eyes.matrix_world @ v.co for v in eyes.data.vertices]
    lo = Vector((min(p.x for p in points), min(p.y for p in points), min(p.z for p in points)))
    hi = Vector((max(p.x for p in points), max(p.y for p in points), max(p.z for p in points)))
    return (lo + hi) / 2


def _half_width(body, z, band=0.006):
    xs = [abs((body.matrix_world @ v.co).x) for v in body.data.vertices if abs((body.matrix_world @ v.co).z - z) < band]
    return max(xs) if xs else 0.08


def _chin_z(body, parts, center):
    """Underside of the chin: walk down the midline profile from the teeth until the front of
    the face falls back toward the throat."""
    teeth = next((p for p in parts if "teeth" in p.name), None)
    start = min(v.co.z for v in teeth.data.vertices) if teeth else center.z - 0.1
    profile = {}
    for v in body.data.vertices:
        if abs(v.co.x) < 0.01 and start - 0.08 < v.co.z < start:
            key = round(v.co.z, 3)
            profile[key] = min(profile.get(key, 1.0), v.co.y)
    rows = sorted(profile.items(), reverse=True)
    front = min(y for _, y in rows[:8]) if rows else center.y
    for z, y in rows:
        if y > front + 0.025:  # 2.5 cm behind the chin's front: the throat
            return z
    return start - 0.035


def _roughen_skin(obj, scale):
    """MakeHuman's skins are a colour map only. Close up that reads as wax, so give the surface
    pores, fine creases and an oilier T-zone the way the sculpted faces had them."""
    for slot in obj.material_slots:
        mat = slot.material
        if not mat or not mat.use_nodes or mat.get("_roughened"):
            continue
        mat["_roughened"] = True
        trees = [mat.node_tree] + [n.node_tree for n in mat.node_tree.nodes if n.type == "GROUP" and n.node_tree]
        for tree in trees:
            for bsdf in [n for n in tree.nodes if n.type == "BSDF_PRINCIPLED"]:
                nodes, links = tree.nodes, tree.links
                coord = nodes.new("ShaderNodeTexCoord")
                pores = nodes.new("ShaderNodeTexVoronoi")
                pores.feature = "SMOOTH_F1"
                pores.inputs["Scale"].default_value = 2600.0 / scale
                creases = nodes.new("ShaderNodeTexNoise")
                creases.inputs["Scale"].default_value = 140.0 / scale
                creases.inputs["Detail"].default_value = 6.0
                links.new(coord.outputs["Object"], pores.inputs["Vector"])
                links.new(coord.outputs["Object"], creases.inputs["Vector"])
                mix = nodes.new("ShaderNodeMath")
                mix.operation = "MULTIPLY_ADD"
                links.new(creases.outputs["Fac"], mix.inputs[0])
                mix.inputs[1].default_value = 0.35
                links.new(pores.outputs["Distance"], mix.inputs[2])
                bump = nodes.new("ShaderNodeBump")
                bump.inputs["Strength"].default_value = 0.22
                bump.inputs["Distance"].default_value = 0.0006 * scale
                links.new(mix.outputs[0], bump.inputs["Height"])
                normal = bsdf.inputs["Normal"]
                if normal.is_linked:
                    links.new(normal.links[0].from_socket, bump.inputs["Normal"])
                links.new(bump.outputs["Normal"], normal)
                oil = nodes.new("ShaderNodeTexNoise")
                oil.inputs["Scale"].default_value = 9.0 / scale
                links.new(coord.outputs["Object"], oil.inputs["Vector"])
                rough = nodes.new("ShaderNodeMapRange")
                rough.inputs["To Min"].default_value = 0.34
                rough.inputs["To Max"].default_value = 0.6
                links.new(oil.outputs["Fac"], rough.inputs["Value"])
                if not bsdf.inputs["Roughness"].is_linked:
                    links.new(rough.outputs["Result"], bsdf.inputs["Roughness"])
                bsdf.inputs["Specular IOR Level"].default_value = 0.42
                if "Sheen Weight" in bsdf.inputs:
                    bsdf.inputs["Sheen Weight"].default_value = 0.1


def _darken_stubble(body, spec, strength):
    """Sun on the skin, and a shadow of shaved beard on the jaw and lip (`strength` 0 for none),
    as one vertex colour multiplied into the skin."""
    scale, eye, world = body["_scale"], body["_eye_z"], body.matrix_world
    tan = TAN[spec.civ]
    mesh = body.data
    colors = mesh.color_attributes.new("stubble", "FLOAT_COLOR", "POINT")
    eye_local = body["_eye_local"]
    rest = mesh.attributes.get("rest_co")
    for v in mesh.vertices:
        # The mesh keeps MakeHuman's own frame (the fit lives in matrix_world): x=0 is the midline.
        co = Vector(rest.data[v.index].vector) if rest else v.co
        rel = co.z - eye_local
        x = abs(co.x)
        # Fades in below the nose and out down the neck, and across to the ears.
        k = 0.0
        if -0.16 < rel < -0.045 and x < 0.075:
            k = strength * min(1.0, (-0.045 - rel) / 0.012) * min(1.0, (rel + 0.16) / 0.03) * min(1.0, (0.075 - x) / 0.012)
            if rel > -0.064 and x > 0.028:
                k *= 0.15  # cheeks beside the mouth stay clear
        r, g, b = tan
        colors.data[v.index].color = (r * (1 - k), g * (1 - k * 0.97), b * (1 - k * 0.93), 1)
    for slot in body.material_slots:
        mat = slot.material
        if not mat or not mat.use_nodes:
            continue
        trees = [mat.node_tree] + [n.node_tree for n in mat.node_tree.nodes if n.type == "GROUP" and n.node_tree]
        for tree, bsdf in [(t, n) for t in trees for n in t.nodes if n.type == "BSDF_PRINCIPLED"]:
            socket = bsdf.inputs["Base Color"]
            attr = tree.nodes.new("ShaderNodeAttribute")
            attr.attribute_name = "stubble"
            mul = tree.nodes.new("ShaderNodeMix")
            mul.data_type = "RGBA"
            mul.blend_type = "MULTIPLY"
            mul.inputs["Factor"].default_value = 1.0
            if socket.is_linked:
                tree.links.new(socket.links[0].from_socket, mul.inputs[6])
            else:
                mul.inputs[6].default_value = socket.default_value
            tree.links.new(attr.outputs["Color"], mul.inputs[7])
            tree.links.new(mul.outputs[2], socket)


def _smooth(a, b, v):
    t = min(1.0, max(0.0, (v - a) / (b - a)))
    return t * t * (3 - 2 * t)


def _beard_weight(style, rel, x, mouth, chin):
    """How much beard grows at a point, 0..1: `rel` is height from the eyes and `x` distance
    from the midline, both in MakeHuman units; `mouth` and `chin` are heights of those."""
    lip = _smooth(mouth + 0.026, mouth + 0.018, rel) * _smooth(mouth + 0.004, mouth + 0.01, rel) * _smooth(0.034, 0.024, x)
    on_chin = _smooth(mouth - 0.006, mouth - 0.016, rel) * _smooth(chin - 0.012, chin - 0.002, rel) * _smooth(0.03, 0.02, x)
    jaw = _smooth(0.018, 0.034, x) * _smooth(0.074, 0.064, x) * _smooth(chin - 0.02, chin - 0.008, rel) \
        * _smooth(mouth + 0.026 + (x - 0.03) * 0.5, mouth + 0.012 + (x - 0.03) * 0.5, rel)
    jaw = max(jaw, _smooth(0.02, 0.03, x) * _smooth(mouth + 0.004, mouth - 0.006, rel) * _smooth(chin - 0.02, chin - 0.008, rel))
    throat = _smooth(chin - 0.045, chin - 0.02, rel) * _smooth(chin + 0.004, chin - 0.008, rel) * _smooth(0.06, 0.04, x)
    lips = _smooth(mouth + 0.01, mouth + 0.004, rel) * _smooth(mouth - 0.01, mouth - 0.003, rel) * _smooth(0.03, 0.022, x)
    w = {
        "full": max(lip, on_chin, jaw, throat),
        "short": max(lip, on_chin, jaw),
        "goatee": max(lip, on_chin),
        "moustache": lip,
    }.get(style, 0.0)
    return w * (1.0 - lips)


def _hair_material(m, spec):
    """Beard hair: strands combed downward, catching light along their length, fraying to
    nothing at the edge of the growth so the skin shows through."""
    from art_kit import figures as fig
    key = f"beard_{spec.hair_color}"
    if key in bpy.data.materials:
        return bpy.data.materials[key]
    mat = bpy.data.materials.new(key)
    mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    bsdf = nodes["Principled BSDF"]
    coord = nodes.new("ShaderNodeTexCoord")
    stretch = nodes.new("ShaderNodeMapping")
    stretch.inputs["Scale"].default_value = (1800.0, 1800.0, 90.0)
    links.new(coord.outputs["Object"], stretch.inputs["Vector"])
    combed = nodes.new("ShaderNodeTexNoise")
    combed.inputs["Scale"].default_value = 1.0
    combed.inputs["Detail"].default_value = 4.0
    combed.inputs["Distortion"].default_value = 0.6
    links.new(stretch.outputs["Vector"], combed.inputs["Vector"])
    ramp = nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].color = (*m.linear(fig._shade(spec.hair_color, 0.45))[:3], 1)
    ramp.color_ramp.elements[1].color = (*m.linear(fig._shade(spec.hair_color, 1.15))[:3], 1)
    links.new(combed.outputs["Fac"], ramp.inputs["Fac"])
    links.new(ramp.outputs["Color"], bsdf.inputs["Base Color"])
    bump = nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.45
    links.new(combed.outputs["Fac"], bump.inputs["Height"])
    links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    bsdf.inputs["Roughness"].default_value = 0.42
    bsdf.inputs["Specular IOR Level"].default_value = 0.3
    if "Sheen Weight" in bsdf.inputs:
        bsdf.inputs["Sheen Weight"].default_value = 0.12
    # Fray: growth weight plus fine noise, cut to a ragged edge.
    weight = nodes.new("ShaderNodeAttribute")
    weight.attribute_name = "beard_w"
    fuzz = nodes.new("ShaderNodeTexNoise")
    fuzz.inputs["Scale"].default_value = 1.6
    links.new(stretch.outputs["Vector"], fuzz.inputs["Vector"])
    # Strength of growth times a hair-fine noise: nothing where nothing grows, wisps at the edge.
    fuzz.inputs["Scale"].default_value = 3.5
    add = nodes.new("ShaderNodeMath")
    add.operation = "MULTIPLY"
    links.new(fuzz.outputs["Fac"], add.inputs[0])
    links.new(weight.outputs["Fac"], add.inputs[1])
    boost = nodes.new("ShaderNodeMath")
    boost.operation = "MULTIPLY"
    boost.inputs[1].default_value = 2.0
    links.new(add.outputs[0], boost.inputs[0])
    add = boost
    edge = nodes.new("ShaderNodeMapRange")
    edge.inputs["From Min"].default_value = 0.45
    edge.inputs["From Max"].default_value = 0.75
    links.new(add.outputs[0], edge.inputs["Value"])
    links.new(edge.outputs["Result"], bsdf.inputs["Alpha"])
    return mat


def _add_beard(body, spec, materials, mouth, chin):
    """A beard grown out of the face itself: the skin where it grows, copied, pushed out along
    its normals (thickest where the beard is fullest) and, for a full beard, drawn down off the
    chin."""
    import bmesh
    if spec.beard in ("", "stubble"):
        return
    scale, eye, world = body["_scale"], body["_eye_z"], body.matrix_world
    thick = 0.0015 * scale  # an undercoat just off the skin: the shadow among the roots
    drop = 0.0
    length = {"full": 0.05, "short": 0.008, "goatee": 0.026, "moustache": 0.012}[spec.beard] * scale
    bm = bmesh.new()
    bm.from_mesh(body.data)
    bm.normal_update()
    # Weights ride in a layer: indices go stale once faces are deleted.
    layer = bm.verts.layers.float_color.new("beard_w")
    eye_local = body["_eye_local"]
    # A posed body keeps its unposed positions in "rest_co" (see hero_body.py).
    rest = bm.verts.layers.float_vector.get("rest_co")
    for v in bm.verts:
        # Weighed in MakeHuman's own frame, where x=0 is the midline however the head is turned.
        co = Vector(v[rest]) if rest else v.co
        w = _beard_weight(spec.beard, co.z - eye_local, abs(co.x), mouth, chin)
        w = w if (co.y < 0.0 if rest else v.normal.y < 0.5) else 0.0  # the face, not the nape
        v[layer] = (w, w, w, 1.0)
    bm.transform(world)
    bm.normal_update()
    doomed = [f for f in bm.faces if max(v[layer][0] for v in f.verts) <= 0.0]
    bmesh.ops.delete(bm, geom=doomed, context="FACES")
    for v in bm.verts:
        w = v[layer][0]
        low = max(0.0, (eye + (mouth - 0.012) * scale - v.co.z) / (0.05 * scale))
        v.co += v.normal * thick * (0.25 + 0.75 * w)
        v.co.z -= drop * w * min(1.0, low)
        v.co.y -= drop * 0.3 * w * min(1.0, low)
    mesh = bpy.data.meshes.new("beard")
    bm.to_mesh(mesh)
    bm.free()
    beard = bpy.data.objects.new("mpfb_beard", mesh)
    bpy.context.scene.collection.objects.link(beard)
    for poly in mesh.polygons:
        poly.use_smooth = True
    mesh.materials.append(_hair_material(materials, spec))
    group = beard.vertex_groups.new(name="growth")
    weights = mesh.attributes["beard_w"].data
    for i in range(len(mesh.vertices)):
        group.add([i], weights[i].color[0], "REPLACE")
    _grow_hair(beard, spec, materials, length)


def _grow_hair(obj, spec, materials, length):
    """Hair strands out of the undercoat, combed down and a little forward, densest and longest
    where the beard is fullest."""
    from art_kit import figures as fig
    obj.modifiers.new("hair", "PARTICLE_SYSTEM")
    ps = obj.particle_systems[0].settings
    ps.type = "HAIR"
    ps.use_advanced_hair = True
    area = sum(p.area for p in obj.data.polygons)
    # Full beards are thick; a moustache or goatee is a few hundred hairs, or it reads as a patch.
    density = {"full": 2.2e6, "short": 7e5}.get(spec.beard, 3.5e5)
    ps.count = int(min(9000, max(250, area * density)))
    # Advanced hair grows 4 m per unit of growth velocity (measured; hair_length would rescale
    # only the normal part), so size both parts to the length wanted: out of the skin, then down.
    c = length / 4.0
    ps.normal_factor = 0.5 * c
    ps.object_align_factor = (0.0, -0.2 * c, -0.85 * c)
    ps.factor_random = 0.12 * c
    ps.hair_step = 5
    ps.render_step = 4
    ps.child_type = "INTERPOLATED"
    ps.rendered_child_count = 10 if spec.beard in ("full", "short") else 5
    # Only a full beard is thick enough to hide skin; under thinner ones the skin shows.
    obj.show_instancer_for_render = spec.beard == "full"
    ps.child_length = 1.0
    ps.clump_factor = 0.35
    ps.clump_shape = 0.3
    ps.roughness_1 = 0.12 * length
    ps.roughness_1_size = 0.5
    ps.roughness_2 = 0.15 * length
    ps.roughness_2_size = 1.0
    ps.roughness_endpoint = 0.1 * length
    ps.kink = "CURL"
    ps.kink_amplitude = 0.04 * length if spec.beard == "full" else 0.0
    ps.kink_frequency = 3.0
    ps.root_radius = 1.0
    ps.tip_radius = 0.0
    ps.radius_scale = 0.00022 * (length / 0.05 * 0.4 + 0.6)
    ps.use_close_tip = True
    psys = obj.particle_systems[0]
    psys.vertex_group_density = "growth"
    psys.vertex_group_length = "growth"
    psys.seed = hash(spec.civ + spec.beard) % 1000
    mat = bpy.data.materials.new(f"beard_hair_{spec.hair_color}")
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    nodes.remove(nodes["Principled BSDF"])
    hair = nodes.new("ShaderNodeBsdfHairPrincipled")
    # Melanin, as real hair is coloured: near-black for these dark-haired men, browner in the light.
    hair.parametrization = "MELANIN"
    lum = sum(materials.linear(spec.hair_color)[:3]) / 3
    hair.inputs["Melanin"].default_value = 1.0 if lum < 0.01 else 0.94
    hair.inputs["Melanin Redness"].default_value = 0.25
    hair.inputs["Roughness"].default_value = 0.4
    hair.inputs["Radial Roughness"].default_value = 0.5
    mat.node_tree.links.new(hair.outputs[0], nodes["Material Output"].inputs["Surface"])
    obj.data.materials.append(mat)
    ps.material = len(obj.data.materials)


def _dye_hair(parts, spec, materials):
    """MakeHuman's cropped hair is light brown; dye it to the person's own colour."""
    dark = materials.linear(spec.hair_color)[:3]
    # The texture's mid-tones sit near 0.25 (linear); scale them to the colour wanted.
    tint = tuple(min(1.0, c / 0.25) for c in dark)
    for obj in parts:
        if "short02" not in obj.name:
            continue
        for slot in obj.material_slots:
            mat = slot.material
            if not mat or not mat.use_nodes:
                continue
            trees = [mat.node_tree] + [n.node_tree for n in mat.node_tree.nodes if n.type == "GROUP" and n.node_tree]
            for tree, bsdf in [(t, n) for t in trees for n in t.nodes if n.type == "BSDF_PRINCIPLED"]:
                socket = bsdf.inputs["Base Color"]
                mul = tree.nodes.new("ShaderNodeMix")
                mul.data_type = "RGBA"
                mul.blend_type = "MULTIPLY"
                mul.inputs["Factor"].default_value = 1.0
                mul.inputs[7].default_value = (*tint, 1.0)
                if socket.is_linked:
                    tree.links.new(socket.links[0].from_socket, mul.inputs[6])
                else:
                    mul.inputs[6].default_value = socket.default_value
                tree.links.new(mul.outputs[2], socket)


def _fit_under_helmet(objects, figure, z, eye_world, scale):
    """The heroic sculpt had a low crown; squash a taller MakeHuman skull above the brows so it
    stays inside the helmets made for that sculpt."""
    top_limit = (figure.head @ Vector((0, 0, z + 0.148))).z
    brow = eye_world + 0.03 * scale
    top = max((o.matrix_world @ v.co).z for o in objects for v in o.data.vertices)
    if top <= top_limit:
        return
    k = (top_limit - brow) / (top - brow)
    for o in objects:
        inverse = o.matrix_world.inverted()
        for v in o.data.vertices:
            p = o.matrix_world @ v.co
            if p.z > brow:
                p.z = brow + (p.z - brow) * k
                v.co = inverse @ p


def build_head(figure, z):
    """Replace the sculpted face of `figure` with a MakeHuman head, eyes where its eyes were and
    as wide as it was, so the helmets made for it still sit right. Called inside face_details."""
    from art_kit import figures as fig
    spec = figure.look.extras.get("mpfb")
    body, parts = _build_human(spec)
    eyes = next((p for p in parts if p.name.endswith("high-poly")), None)
    for obj in [body] + parts:
        if obj.type == "MESH":
            _bake(obj)
    bpy.context.view_layer.update()
    center = _eye_center(eyes) if eyes else Vector((0, -0.07, body.dimensions.z * 0.925))
    # The sculpt is a broad, short heroic head. Match its eye-to-chin height so the chin clears
    # the armour's collar, and widen across a little (never much) toward its temples.
    chin = _chin_z(body, parts, center)
    tall = SCULPT_CHIN / (center.z - chin)
    probe = center.z + SCULPT_WIDTH_ABOVE_EYES / tall
    wide = min(SCULPT_HALF_WIDTH / _half_width(body, probe), tall * 1.12)
    scale = tall
    # The sculpt's eyeballs sit 1.4 cm behind its eyelids; MPFB's eye mesh centre is the same idea.
    surface = fig.face_front(0.036, 0.0085, fig.FACE_BUMPS[:-2])
    target = Vector((0.0, surface + 0.0142 + 0.0006, z + 0.0085))
    stretch = Matrix.Diagonal((wide, wide, tall, 1.0))
    place = figure.head @ Matrix.Translation(target) @ stretch @ Matrix.Translation(-center)
    cut = center.z - 0.2  # under the collarbones: armour and cloak hide the edge
    for obj in [body] + parts:
        obj.parent = None
        obj.matrix_world = place @ obj.matrix_world
    bpy.context.view_layer.update()
    world_cut = (place @ Vector((0, 0, cut))).z
    for obj in [body] + parts:
        if obj.type == "MESH":
            _cut_below(obj, world_cut)
    world_scale = scale * figure.head.to_scale().x
    body["_scale"] = world_scale
    body["_eye_z"] = (place @ center).z
    body["_eye_local"] = center.z
    _roughen_skin(body, world_scale)
    _fit_under_helmet([body] + parts, figure, z, body["_eye_z"], world_scale)
    _dye_hair(parts, spec, figure.m)
    _darken_stubble(body, spec, {"": 0.0, "stubble": 0.5}.get(spec.beard, 0.35))
    teeth = next((p for p in parts if "teeth" in p.name), None)
    mouth = (sum(v.co.z for v in teeth.data.vertices) / len(teeth.data.vertices) if teeth else center.z - 0.07) - center.z
    _add_beard(body, spec, figure.m, mouth, chin - center.z)
    for obj in [body] + parts:
        obj.name = f"mpfb_{obj.name}"
    return body

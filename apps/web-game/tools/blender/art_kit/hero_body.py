"""Full-length heroes: a whole MakeHuman body, rigged and posed, baked to a plain mesh so armour
and cloth can be cut from its own surface (see hero_gear.py).

Front is -Y, the hero's left is +X, z is up, feet on z=0.
"""

import math
from importlib import import_module

import bpy
from mathutils import Matrix, Vector

from . import mpfb_heads as mh


def build(spec, *, height=0.75, hair="short02.mhclo"):
    """The posed, baked human. Returns (body, parts, rig_points) where rig_points holds the posed
    joint positions the gear needs (hands, hips, head)."""
    if mh.MODULE not in bpy.context.preferences.addons:
        bpy.ops.preferences.addon_enable(module=mh.MODULE)
    HumanService = import_module(mh.MODULE + ".services.humanservice").HumanService
    info = HumanService._create_default_human_info_dict()
    info["phenotype"].update(gender=1.0, age=spec.age, muscle=0.75 + spec.muscle * 0.25, weight=0.45 + spec.weight * 0.2, height=height)
    asian, caucasian, african = spec.race
    info["phenotype"]["race"] = {"asian": asian, "caucasian": caucasian, "african": african}
    info["rig"] = "default"
    info["eyes"] = "high-poly.mhclo"
    info["eyebrows"] = f"{spec.eyebrows}.mhclo"
    info["eyelashes"] = f"{spec.eyelashes}.mhclo"
    info["teeth"] = "teeth_base.mhclo"
    info["hair"] = hair
    info["eyes_material_type"] = "MAKESKIN"
    info["alternative_materials"] = {mh.EYES_UUID: f"{spec.eyes}.mhmat"}
    info["skin_mhmat"] = f"{spec.skin}.mhmat"
    info["skin_material_type"] = "ENHANCED_SSS"
    info["targets"] = spec.targets
    settings = HumanService.get_default_deserialization_settings()
    settings["load_clothes"] = False
    before = set(bpy.data.objects)
    body = HumanService.deserialize_from_dict(info, settings)
    rig = body.parent
    parts = [o for o in bpy.data.objects if o not in before and o.type == "MESH" and o is not body]
    for obj in [body] + parts:
        freeze(obj)
    # Face landmarks, measured unposed in MakeHuman's own frame (where the beard code works).
    eyes = next((p for p in parts if p.name.endswith("high-poly")), None)
    center = mh._eye_center(eyes) if eyes else Vector((0, -0.07, 1.8))
    chin = mh._chin_z(body, parts, center)
    teeth = next((p for p in parts if "teeth" in p.name), None)
    mouth = sum(v.co.z for v in teeth.data.vertices) / len(teeth.data.vertices) if teeth else center.z - 0.07
    body["_eye_local"] = center.z
    body["_mouth"] = mouth - center.z
    body["_chin"] = chin - center.z
    pose(rig)
    points = joints(rig)
    for obj in [body] + parts:
        apply_pose(obj)
    bpy.data.objects.remove(rig)
    for obj in [body] + parts:
        obj.select_set(False)
    eye_now = mh._eye_center(eyes) if eyes else center
    points["eye"] = eye_now
    return body, parts, points


# --- posing -----------------------------------------------------------------------------------

def _update():
    bpy.context.view_layer.update()


def aim(rig, name, direction):
    """Turn a bone (and so everything below it) so it points along `direction` in world space."""
    _update()
    pb = rig.pose.bones[name]
    world = rig.matrix_world @ pb.matrix
    current = (world.to_3x3() @ Vector((0, 1, 0))).normalized()
    turn = current.rotation_difference(Vector(direction).normalized()).to_matrix().to_4x4()
    head = world.translation.copy()
    pb.matrix = rig.matrix_world.inverted() @ (Matrix.Translation(head) @ turn @ Matrix.Translation(-head) @ world)
    _update()


def turn(rig, name, axis, degrees):
    """Rotate a bone about a world axis through its head."""
    _update()
    pb = rig.pose.bones[name]
    world = rig.matrix_world @ pb.matrix
    head = world.translation.copy()
    rot = Matrix.Rotation(math.radians(degrees), 4, Vector(axis))
    pb.matrix = rig.matrix_world.inverted() @ (Matrix.Translation(head) @ rot @ Matrix.Translation(-head) @ world)
    _update()


def curl(rig, side, amount=1.0):
    """Close a hand round a shaft."""
    for finger in range(2, 6):
        for joint, deg in ((1, 70), (2, 85), (3, 55)):
            name = f"finger{finger}-{joint}.{side}"
            if name in rig.pose.bones:
                pb = rig.pose.bones[name]
                pb.rotation_mode = "XYZ"
                pb.rotation_euler.x += math.radians(deg * amount)
    for joint, deg in ((2, 25), (3, 35)):
        name = f"finger1-{joint}.{side}"
        if name in rig.pose.bones:
            pb = rig.pose.bones[name]
            pb.rotation_mode = "XYZ"
            pb.rotation_euler.x += math.radians(deg * amount)
    _update()


def pose(rig):
    """A commander at ease: weight on the right leg, spear upright in the right fist, left hand
    resting on the sword at the hip, chin up and looking a little past the viewer."""
    # Hips shift onto the right leg; the shoulders counter it.
    turn(rig, "root", (0, 1, 0), 3)
    turn(rig, "spine03", (0, 1, 0), -4)
    turn(rig, "spine01", (0, 0, 1), -6)
    aim(rig, "upperleg02.R", (-0.04, 0.0, -1))
    aim(rig, "lowerleg01.R", (-0.02, 0.02, -1))
    aim(rig, "upperleg02.L", (0.2, -0.08, -1))
    aim(rig, "lowerleg01.L", (0.1, 0.06, -1))
    # Right arm: upper arm down by the side, forearm forward and up to hold the spear.
    aim(rig, "upperarm01.R", (-0.35, 0.05, -1))
    aim(rig, "upperarm02.R", (-0.3, 0.08, -1))
    aim(rig, "lowerarm01.R", (-0.2, -1, 0.35))
    aim(rig, "lowerarm02.R", (-0.2, -1, 0.35))
    turn(rig, "lowerarm02.R", (-0.2, -1, 0.35), 70)
    aim(rig, "wrist.R", (-0.1, -1, 0.1))
    # Left arm: hand on the sword hilt at the left hip.
    aim(rig, "upperarm01.L", (0.3, 0.1, -1))
    aim(rig, "upperarm02.L", (0.3, 0.12, -1))
    aim(rig, "lowerarm01.L", (-0.25, -0.75, -0.6))
    aim(rig, "lowerarm02.L", (-0.25, -0.75, -0.6))
    curl(rig, "R")
    curl(rig, "L", 0.7)
    # Head turned a touch to his right, chin up.
    turn(rig, "neck01", (0, 0, 1), -10)
    turn(rig, "head", (1, 0, 0), 4)


def joints(rig):
    _update()
    get = lambda name, end="head": rig.matrix_world @ getattr(rig.pose.bones[name], end)
    return {
        "hand.R": (get("wrist.R") + get("finger3-1.R")) / 2,
        # Inside the closed fist: among the middle knuckles of the curled fingers.
        "grip.R": sum((get(f"finger{f}-2.R") for f in (2, 3, 4, 5)), Vector()) / 4 * 0.6 + get("finger3-1.R") * 0.4,
        "fist_dir.R": (get("finger3-1.R") - get("wrist.R")).normalized(),
        "hand.L": (get("wrist.L") + get("finger3-1.L")) / 2,
        "hip.L": get("upperleg01.L"),
        "hip.R": get("upperleg01.R"),
        "neck": get("neck01"),
        "head": get("head"),
        "head_top": get("head", "tail"),
        "chest": get("spine01"),
        "pelvis": get("spine05"),
        "knee.L": get("lowerleg01.L"),
        "knee.R": get("lowerleg01.R"),
        "ankle.L": get("foot.L"),
        "ankle.R": get("foot.R"),
        "shoulder.L": get("upperarm01.L"),
        "shoulder.R": get("upperarm01.R"),
        "elbow.L": get("lowerarm01.L"),
        "elbow.R": get("lowerarm01.R"),
    }


def freeze(obj):
    """Freeze shape keys and apply the helper mask, and keep each vertex's unposed position in
    the "rest_co" attribute."""
    bpy.context.view_layer.objects.active = obj
    if obj.data.shape_keys:
        obj.shape_key_add(name="mix", from_mix=True)
        mixed = [v.co.copy() for v in obj.data.shape_keys.key_blocks["mix"].data]
        obj.shape_key_clear()
        for v, co in zip(obj.data.vertices, mixed):
            v.co = co
    for mod in list(obj.modifiers):
        if mod.type == "MASK":
            with bpy.context.temp_override(object=obj, active_object=obj):
                bpy.ops.object.modifier_apply(modifier=mod.name)
    rest = obj.data.attributes.new("rest_co", "FLOAT_VECTOR", "POINT")
    for v in obj.data.vertices:
        rest.data[v.index].vector = v.co


def apply_pose(obj):
    for mod in list(obj.modifiers):
        if mod.type == "ARMATURE":
            with bpy.context.temp_override(object=obj, active_object=obj):
                bpy.ops.object.modifier_apply(modifier=mod.name)
    world = obj.matrix_world.copy()
    obj.parent = None
    obj.matrix_world = world


def ground(body, parts):
    """Stand the figure on z=0."""
    low = min((body.matrix_world @ v.co).z for v in body.data.vertices)
    for obj in [body] + parts:
        obj.location.z -= low
    return -low

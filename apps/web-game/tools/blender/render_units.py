"""Render soldier portraits into public/assets/civilizations/<civ>/units/, with units.json.

    blender -b --python tools/blender/render_units.py -- --civ rome
    blender -b --python tools/blender/render_units.py -- --civ rome --only foot-t4,special-1 --samples 48

Uses the same camera angle, lights and grade as the buildings, but at a closer scale so a
soldier can be read as a character. Omit --civ to render all four.
"""

import argparse
import json
import math
import os
import sys

from mathutils import Matrix

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

from art_kit import rig  # noqa: E402
from art_kit.materials import EraStyle, Materials  # noqa: E402
from civs.unit_stats import TIER_NAMES  # noqa: E402
from civs.units import _canvas, unit_table  # noqa: E402

ROOT = os.path.abspath(os.path.join(HERE, "..", ".."))
CIVS = ("rome", "egypt", "persia", "zhongguo")
# 1 world unit = 1 metre here, so the tile-based density is only a zoom factor.
DENSITY = {"foot": 2.9, "cavalry": 2.3, "chariot": 2.1, "heavy": 1.9}
FRONT_MARGIN = {"foot": 90, "cavalry": 130, "chariot": 190, "heavy": 180}
PAINT_RADIUS = 0  # crisp: the paint filter smudged rivets and mail into a cartoon
# How far each figure is turned from facing -Y. A camera-facing soldier shows the face and
# chest; mounts read best closer to profile.
FACING = {"foot": 26, "cavalry": 2, "chariot": -22, "heavy": -22}


def add_reflection_sky(scene):
    """Sky above and warm ground below, so polished armour has something to mirror: metal
    under a flat colour renders as a dull grey shape."""
    nodes, links = scene.world.node_tree.nodes, scene.world.node_tree.links
    coord = nodes.new("ShaderNodeTexCoord")
    split = nodes.new("ShaderNodeSeparateXYZ")
    links.new(coord.outputs["Generated"], split.inputs["Vector"])
    ramp = nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.42
    ramp.color_ramp.elements[0].color = (0.2, 0.15, 0.09, 1)
    ramp.color_ramp.elements[1].position = 0.56
    ramp.color_ramp.elements[1].color = (*rig.SKY_COLOR, 1)
    mapping = nodes.new("ShaderNodeMapRange")
    mapping.inputs["From Min"].default_value = -1.0
    mapping.inputs["From Max"].default_value = 1.0
    links.new(split.outputs["Z"], mapping.inputs["Value"])
    links.new(mapping.outputs["Result"], ramp.inputs["Fac"])
    links.new(ramp.outputs["Color"], nodes["Background"].inputs["Color"])


def palette_for(civ):
    return __import__(f"civs.{civ}", fromlist=["PALETTE"]).PALETTE


def render_unit(civ, row, out_dir, samples):
    stem, line, tier, kind, builder, stats = row
    scene = rig.reset_scene()
    rig.configure_cycles(scene, samples)
    rig.add_lights(scene)
    width, height = _canvas(kind)
    camera = rig.add_camera(scene, width, height, height - FRONT_MARGIN[kind], DENSITY[kind])
    rig.add_shadow_catcher(60)

    builder(Materials(palette_for(civ), EraStyle()))
    turn = Matrix.Rotation(math.radians(FACING[kind]), 4, "Z")
    for obj in scene.objects:
        if obj.type == "MESH" and obj.name != "shadow_catcher":
            obj.matrix_world = turn @ obj.matrix_world
    add_reflection_sky(scene)

    file_name = f"{stem}.png"
    path = os.path.join(out_dir, file_name)
    rig.render_to(scene, path)
    rig.finish_image(path, paint_radius=PAINT_RADIUS)
    name, hp, attack, defense, range_, speed = stats
    return {
        "id": stem,
        "line": line,
        "tier": tier,
        "tierName": TIER_NAMES[tier - 1] if tier <= 4 else "Special",
        "name": name,
        "file": file_name,
        "size": {"width": width, "height": height},
        "bounds": rig.opaque_bounds(path),
        "stats": {"hp": hp, "attack": attack, "defense": defense, "range": range_, "speed": speed},
    }


def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    parser = argparse.ArgumentParser()
    parser.add_argument("--civ", default="")
    parser.add_argument("--only", default="")
    parser.add_argument("--samples", type=int, default=128)
    args = parser.parse_args(argv)
    only = set(filter(None, args.only.split(",")))

    for civ in ([args.civ] if args.civ else CIVS):
        out_dir = os.path.join(ROOT, "public", "assets", "civilizations", civ, "units")
        os.makedirs(out_dir, exist_ok=True)
        manifest_path = os.path.join(out_dir, "units.json")
        units = {}
        if os.path.exists(manifest_path):
            with open(manifest_path, encoding="utf-8") as handle:
                units = {u["id"]: u for u in json.load(handle)["units"]}
        order = []
        for row in unit_table(civ):
            order.append(row[0])
            if not only or row[0] in only:
                print(f"== rendering {civ} {row[0]}")
                units[row[0]] = render_unit(civ, row, out_dir, args.samples)
                rig.write_manifest(manifest_path, {"civilization": civ, "units": [units[i] for i in order if i in units]})


main()

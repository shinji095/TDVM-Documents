"""Render a civilization's art kit into public/assets/civilizations/<civ>/rendered/.

    blender -b --python tools/blender/render.py -- --civ rome
    blender -b --python tools/blender/render.py -- --civ rome --only town-hall,farm --samples 32
    blender -b --python tools/blender/render.py -- --civ rome --only environment

Partial runs merge into the existing kit.json, so one building can be iterated on
without re-rendering the rest. The game reads kit.json at runtime.
"""

import argparse
import importlib
import hashlib
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

from art_kit import rig  # noqa: E402
from art_kit.materials import Materials  # noqa: E402

ROOT = os.path.abspath(os.path.join(HERE, "..", ".."))

# Sprite canvases at 2x, sized for the Art Bible targets plus shadow overhang.
CANVAS = {1: (448, 480), 2: (896, 760)}
FRONT_MARGIN = 40  # transparent texels kept below the footprint's front corner


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    parser = argparse.ArgumentParser()
    parser.add_argument("--civ", default="rome")
    parser.add_argument("--only", default="")
    parser.add_argument("--eras", default="")
    parser.add_argument("--samples", type=int, default=96)
    parser.add_argument("--resume", action="store_true", help="Reuse completed sprites from the same source revision")
    parser.add_argument("--output-root", help="Preview/release staging root; defaults to public assets")
    return parser.parse_args(argv)


def render_sprite(civ, name, footprint, builder, out_dir, samples, era, folder=""):
    scene = rig.reset_scene()
    rig.configure_cycles(scene, samples)
    rig.add_lights(scene)
    rig.configure_building_style(scene)

    tiles = footprint[0]
    width, height = CANVAS[tiles]
    half_diamond_px = tiles * rig.TILE_WIDTH_GAME * rig.SUPERSAMPLE / 4
    anchor_y = height - FRONT_MARGIN - half_diamond_px
    camera = rig.add_camera(scene, width, height, anchor_y)
    rig.add_shadow_catcher()

    ctx = civ.Ctx(Materials(civ.PALETTE, civ.ERAS[era]), era, civ)
    builder(ctx)

    relative = os.path.join(folder, f"{name}.png")
    path = os.path.join(out_dir, relative)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    rig.render_to(scene, path)
    rig.finish_image(path, paint_radius=1)
    bounds = rig.opaque_bounds(path)

    origin = rig.project_to_pixels(scene, camera, (0, 0, 0))
    entry = {
        "file": relative,
        "footprint": {"width": footprint[0], "height": footprint[1]},
        "size": {"width": width, "height": height},
        "anchor": {"x": round(origin[0], 2), "y": round(origin[1], 2)},
        "scale": 1 / rig.SUPERSAMPLE,
        "bounds": bounds,
        "smoke": [
            {"x": round(px - origin[0], 1), "y": round(py - origin[1], 1)}
            for px, py in (rig.project_to_pixels(scene, camera, p) for p in ctx.smoke)
        ],
    }
    return entry


def render_environment(civ, out_dir, samples, era):
    spec = civ.ENVIRONMENT
    scene = rig.reset_scene()
    rig.configure_cycles(scene, samples)
    scene.render.film_transparent = False
    rig.add_lights(scene)
    density = spec["texture_width"] / spec["game_width"]
    rig.add_camera(scene, spec["texture_width"], spec["texture_height"], spec["texture_height"] / 2, density)

    ctx = civ.Ctx(Materials(civ.PALETTE, civ.ERAS[era]), era, civ)
    spec["builder"](ctx)

    file_name = f"{era}/environment.webp"
    os.makedirs(os.path.join(out_dir, era), exist_ok=True)
    # Rendered losslessly first so grading doesn't sharpen compression artifacts.
    raw_path = os.path.join(out_dir, ".environment-raw.png")
    rig.render_to(scene, raw_path)
    rig.finish_image(raw_path, os.path.join(out_dir, file_name), "WEBP", 88)
    os.remove(raw_path)
    return {
        "file": file_name,
        "size": {"width": spec["texture_width"], "height": spec["texture_height"]},
        "scale": 1 / density,
        "gridCenter": {"x": spec["grid_center"][0], "y": spec["grid_center"][1]},
        "background": spec["background"],
    }


def render_construction(civ, samples):
    """Shared site and scaffold overlays: bare timber and earth, so one set serves every civ."""
    from civs.shared import construction_scaffold, construction_site

    out_dir = os.path.join(ROOT, "public", "assets", "construction")
    os.makedirs(out_dir, exist_ok=True)
    kit = {}
    for tiles, half in ((1, 0.48), (2, 0.97)):
        kit[str(tiles)] = {}
        for layer, build in (("site", construction_site), ("scaffold", construction_scaffold)):
            print(f"== rendering construction {layer} {tiles}x{tiles}")
            kit[str(tiles)][layer] = render_sprite(
                civ, f"{layer}-{tiles}", (tiles, tiles), lambda ctx, b=build, h=half: b(ctx, h), out_dir, samples, "feudal",
            )
    rig.write_manifest(os.path.join(out_dir, "kit.json"), kit)


def main():
    args = parse_args()
    civ = importlib.import_module(f"civs.{args.civ}")
    asset_root = args.output_root or os.path.join(ROOT, "public", "assets")
    out_dir = os.path.join(asset_root, "civilizations", args.civ, "rendered")
    os.makedirs(out_dir, exist_ok=True)
    manifest_path = os.path.join(out_dir, "kit.json")

    manifest = {"civilization": args.civ, "tileWidth": rig.TILE_WIDTH_GAME, "eraOrder": list(civ.ERA_ORDER), "eras": {}, "decorations": {}}
    if os.path.exists(manifest_path):
        with open(manifest_path, encoding="utf-8") as handle:
            manifest.update(json.load(handle))
    for era in civ.ERA_ORDER:
        manifest["eras"].setdefault(era, {"buildings": {}, "environment": None})

    source_hash = hashlib.sha256()
    for parent, dirs, files in os.walk(HERE):
        dirs[:] = sorted(d for d in dirs if d not in ("__pycache__", "vendor"))
        for filename in sorted(files):
            if filename.endswith(".py"):
                path = os.path.join(parent, filename)
                source_hash.update(os.path.relpath(path, HERE).encode())
                with open(path, "rb") as source: source_hash.update(source.read())
    signature = source_hash.hexdigest()
    manifest["renderStyle"] = "illustrated-materials-v2"
    manifest["sourceRevision"] = signature
    only = set(filter(None, args.only.split(",")))
    eras = list(filter(None, args.eras.split(","))) or list(civ.ERA_ORDER)
    wanted = lambda name: not only or name in only  # noqa: E731

    for era in eras:
        for name, (code, footprint, builders) in civ.BUILDINGS.items():
            if wanted(name):
                previous = manifest["eras"][era]["buildings"].get(code)
                if args.resume and previous and previous.get("sourceRevision") == signature and os.path.isfile(os.path.join(out_dir, previous["file"])):
                    print(f"== reusing {era} building {name}", flush=True)
                    continue
                print(f"== rendering {era} building {name}")
                manifest["eras"][era]["buildings"][code] = render_sprite(civ, name, footprint, builders[era], out_dir, args.samples, era, era)
                manifest["eras"][era]["buildings"][code]["sourceRevision"] = signature
                rig.write_manifest(manifest_path, manifest)
        if wanted("environment"):
            print(f"== rendering {era} environment")
            manifest["eras"][era]["environment"] = render_environment(civ, out_dir, max(32, args.samples // 2), era)
            rig.write_manifest(manifest_path, manifest)

    if "construction" in only:
        render_construction(civ, args.samples)

    for name, builder in civ.DECORATIONS.items():
        sprite = f"deco-{name}"
        if wanted(sprite):
            print(f"== rendering decoration {name}")
            manifest["decorations"][name] = render_sprite(civ, sprite, (1, 1), builder, out_dir, args.samples, civ.DECORATION_ERA)
            rig.write_manifest(manifest_path, manifest)


main()

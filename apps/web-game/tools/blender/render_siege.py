"""Portraits of the siege engines for the army panel, into each civ's units/portraits/.

    blender -b --python tools/blender/render_siege.py -- --civ rome --samples 48

Lit and graded like render_portraits.py, framed wide enough for a machine rather than a face.
"""

import argparse
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import render_portraits as base  # noqa: E402
from art_kit import rig  # noqa: E402
from art_kit.materials import EraStyle, Materials  # noqa: E402
from art_kit.siege import giant_crossbow, trebuchet  # noqa: E402

ENGINES = {
    "siege-1": (giant_crossbow, {"focus": (-0.1, -0.2, 1.2), "span": 4.0, "azimuth": -40, "height": 1.9}),
    "siege-2": (trebuchet, {"focus": (0.0, 0.4, 2.7), "span": 6.8, "azimuth": -42, "height": 2.4}),
}


def render(civ, stem, out_dir, samples):
    build, frame = ENGINES[stem]
    scene = rig.reset_scene()
    rig.configure_cycles(scene, samples)
    palette = __import__(f"civs.{civ}", fromlist=["PALETTE"]).PALETTE
    m = Materials(palette, EraStyle())
    build(m, flag=m.cloth_primary)
    base.add_camera(scene, frame)
    base.add_lights(scene, frame["focus"], frame["span"] / 1.18)
    base.add_area_light(scene, (-3.0, -8.0, 4.0), frame["focus"], 160 * (frame["span"] / 3) ** 2, (1.0, 0.93, 0.84), 3.0)
    path = os.path.join(out_dir, f"{stem}.png")
    base.shoot(scene, path)


def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    parser = argparse.ArgumentParser()
    parser.add_argument("--civ", default="")
    parser.add_argument("--samples", type=int, default=96)
    args = parser.parse_args(argv)
    for civ in ([args.civ] if args.civ else base.CIVS):
        out_dir = os.path.join(base.ROOT, "public", "assets", "civilizations", civ, "units", "portraits")
        os.makedirs(out_dir, exist_ok=True)
        for stem in ENGINES:
            print(f"== siege {civ} {stem}")
            render(civ, stem, out_dir, args.samples)


main()

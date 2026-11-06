"""Bust portraits of heroes, merchants and missionaries, into each civ's units/portraits/.

    blender -b --python tools/blender/render_people.py -- --civ rome
    blender -b --python tools/blender/render_people.py -- --civ rome --only hero-1 --samples 32

They share the soldiers' bodies, lighting and paint with render_portraits.py, framed closer:
these are people the player gets to know by name, so the face has to read. Which hero wears
which picture is settled on the client from the hero's name.
"""

import argparse
import copy
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import render_portraits as base  # noqa: E402
from art_kit import figures as fig  # noqa: E402
from art_kit import rig  # noqa: E402
from art_kit.figures import Look  # noqa: E402
from art_kit.materials import EraStyle, Materials  # noqa: E402
from civs import units  # noqa: E402

BUST = {"focus": (0.0, 0.0, 1.46), "span": 1.05, "azimuth": -24, "height": 1.56}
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


def render(civ, stem, look, out_dir, samples):
    scene = rig.reset_scene()
    rig.configure_cycles(scene, samples)
    palette = __import__(f"civs.{civ}", fromlist=["PALETTE"]).PALETTE
    fig.soldier(Materials(palette, EraStyle()), copy.deepcopy(look))
    base.add_camera(scene, BUST)
    base.add_lights(scene, BUST["focus"], BUST["span"] / 1.18)
    # Lit a little more from the front than a soldier, for the face.
    base.add_area_light(scene, (-0.5, -2.6, 1.7), BUST["focus"], 34, (1.0, 0.92, 0.82), 1.2)
    path = os.path.join(out_dir, f"{stem}.png")
    rig.render_to(scene, path)
    base.grade(path)


def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    parser = argparse.ArgumentParser()
    parser.add_argument("--civ", default="")
    parser.add_argument("--only", default="")
    parser.add_argument("--samples", type=int, default=96)
    args = parser.parse_args(argv)
    only = set(filter(None, args.only.split(",")))
    for civ in ([args.civ] if args.civ else base.CIVS):
        out_dir = os.path.join(base.ROOT, "public", "assets", "civilizations", civ, "units", "portraits")
        os.makedirs(out_dir, exist_ok=True)
        for stem, look in people(civ):
            if not only or stem in only:
                print(f"== person {civ} {stem}")
                render(civ, stem, look, out_dir, args.samples)


main()

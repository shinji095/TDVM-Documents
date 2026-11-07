"""Who each soldier is. Tiers climb the same ladder in every civ (Regular, Elite, Guard,
Imperial): cloth, then leather, then full metal, then gilded with a cape and plume. What
differs is the civ's own kit, drawn from its period: Roman lorica and scutum, Egyptian kilt
and khopesh, Persian scale and spara, Chinese lamellar and dao.

A unit sprite is (civ, line, tier). Lines are the wiki's: foot, pike, archer, cavalry in
four tiers, plus two tier-5 specials per civ.
"""

import bpy
from mathutils import Matrix

from art_kit import cavalry
from art_kit import figures as fig
from art_kit.cavalry import Barding
from art_kit.figures import Look
from civs.unit_stats import UNIT_STATS

GOLD = "#a88a4c"
LINES = ("foot", "pike", "archer", "cavalry")


def _rome(line, tier):
    look = Look(skin="#c99a72", tunic=("#8c6a44", "#8c1a17", "#8c1a17", "#a81f1b")[tier], weapon_metal="#9a968c", boots="#4a3019")
    look.shield_color = ("#7a5c36", "#8c1a17", "#8c1a17", "#a81f1b")[tier]
    look.shield_trim = ("#6e685e", "#8a7a5a", GOLD, GOLD)[tier]
    look.helmet, look.helmet_color, look.helmet_metal = (("headband", "#7a5c36", False), ("cap", "#7c7468", True), ("galea", "#9a968c", True), ("galea", GOLD, True))[tier]
    look.crest = ("", "", "#8c1a17", "#c21f1a")[tier]
    look.armor, look.armor_color, look.armor_metal = (("", "", False), ("mail", "#7c7468", True), ("segmented", "#a8a49a", True), ("muscle", GOLD, True))[tier]
    look.pteruges = ("", "#5e3a1f", "#5e3a1f", "#8c1a17")[tier]
    look.greaves = tier >= 2
    look.bracers = tier >= 3
    look.cape = ("", "", "", "#a81f1b")[tier]
    look.gilded = tier == 3
    look.pauldrons = tier == 3
    if line == "foot":
        look.weapon, look.shield = "sword", ("round", "scutum", "scutum", "scutum")[tier]
    elif line == "pike":
        look.weapon, look.shield = "pike", ("", "round", "round", "round")[tier]
    elif line == "archer":
        look.weapon, look.shield = "crossbow", ""
    else:
        look.weapon, look.shield = "spear", "round"
    return look


def _egypt(line, tier):
    look = Look(skin="#a06f47", hair="#120c08", tunic="#ece4d0", garment="kilt", boots="#a06f47", weapon_metal="#b08d4a")
    look.extras["kohl"] = True
    look.trim = ("", "#1f5a94", "#1f5a94", GOLD)[tier]
    look.helmet, look.helmet_color, look.helmet_metal = (("kerchief", "#d8d0ba", False), ("nemes", "#2a5f9c", False), ("khepresh", "#1f5a94", False), ("khepresh", GOLD, True))[tier]
    look.armor, look.armor_color, look.armor_metal = (("", "", False), ("leather", "#8a5f33", False), ("scale", "#b08d4a", True), ("scale", GOLD, True))[tier]
    look.collar = ("", "", "#1f8a9a", GOLD)[tier]
    look.greaves = tier >= 3
    look.bracers = tier >= 2
    look.cape = ("", "", "", "#1f5a94")[tier]
    look.gilded = tier == 3
    look.shield_color = ("#7a5c36", "#9c7a4d", "#1f5a94", "#1f5a94")[tier]
    if line == "foot":
        look.weapon, look.shield = ("axe", "khopesh", "khopesh", "khopesh")[tier], "hide"
    elif line == "pike":
        look.weapon, look.shield = "spear", ("", "hide", "hide", "hide")[tier]
    elif line == "archer":
        look.weapon, look.shield = "bow", ""
    else:
        look.weapon, look.shield = "spear", "hide"
    return look


def _persia(line, tier):
    look = Look(skin="#bd8e63", hair="#16100b", extras={"beard": True}, tunic=("#a1652e", "#1f6f7d", "#1f6f7d", "#8c2a54")[tier], trousers=("#6e4a28", "#7a2d2d", "#7a2d2d", "#a88a4c")[tier], boots="#3c2614", weapon_metal="#a59f92")
    look.trim = ("", GOLD, GOLD, GOLD)[tier]
    look.helmet, look.helmet_color, look.helmet_metal = (("tiara", "#b89b5e", False), ("tiara", "#1f6f7d", False), ("spangen", "#8f8a80", True), ("spangen", GOLD, True))[tier]
    look.crest = ("", "", "", "#1f97a3")[tier]
    look.armor, look.armor_color, look.armor_metal = (("", "", False), ("scale", "#8a5f33", False), ("scale", "#9a968c", True), ("scale", GOLD, True))[tier]
    look.bracers = tier >= 2
    look.pauldrons = tier == 3
    look.greaves = tier == 3
    look.cape = ("", "", "", "#1f97a3")[tier]
    look.gilded = tier == 3
    look.shield_color = ("#8a6a3e", "#1f6f7d", "#1f6f7d", "#1f97a3")[tier]
    if line == "foot":
        look.weapon, look.shield = "sword", "round"
    elif line == "pike":
        look.weapon, look.shield = "spear", ("", "round", "round", "round")[tier]
    elif line == "archer":
        look.weapon, look.shield = "crossbow", ""
    else:
        look.weapon, look.shield = "spear", ""
    return look


def _zhongguo(line, tier):
    look = Look(skin="#d2a877", hair="#0f0b08", tunic=("#6e6a60", "#2f4a5e", "#8c1d18", "#a81f1b")[tier], trousers=("#46423a", "#2b2a26", "#2b2a26", "#2b2a26")[tier], boots="#1b1712", weapon_metal="#a7a59c")
    look.garment = "tunic"
    look.trim = ("", "#2b2a26", GOLD, GOLD)[tier]
    look.helmet, look.helmet_color, look.helmet_metal = (("headband", "#46423a", False), ("cap", "#4a4640", True), ("lamellar_helm", "#6e6a60", True), ("lamellar_helm", GOLD, True))[tier]
    look.crest = ("", "", "#a81f1b", "#c21f1a")[tier]
    look.armor, look.armor_color, look.armor_metal = (("", "", False), ("lamellar", "#3e3a33", False), ("lamellar", "#7c7a70", True), ("lamellar", GOLD, True))[tier]
    look.pauldrons = tier >= 2
    look.bracers = tier >= 2
    look.greaves = tier == 3
    look.cape = ("", "", "", "#a81f1b")[tier]
    look.gilded = tier == 3
    look.shield_color = ("#7a5c36", "#8c1d18", "#8c1d18", "#a81f1b")[tier]
    if line == "foot":
        look.weapon, look.shield = "dao", ("round", "rect", "rect", "rect")[tier]
    elif line == "pike":
        look.weapon, look.shield = "halberd", ""
    elif line == "archer":
        look.weapon, look.shield = "bow", ""
    else:
        look.weapon, look.shield = "spear", ""
    return look


LOOKS = {"rome": _rome, "egypt": _egypt, "persia": _persia, "zhongguo": _zhongguo}
COATS = {"rome": "#6b3f22", "egypt": "#a06a38", "persia": "#b08c5a", "zhongguo": "#2f2219"}
BLANKETS = {
    "rome": ("#7a5c36", "#8c1a17", "#8c1a17", "#a81f1b"),
    "egypt": ("#d8d0ba", "#1f5a94", "#1f5a94", "#1f5a94"),
    "persia": ("#8a6a3e", "#1f6f7d", "#8c2a54", "#1f97a3"),
    "zhongguo": ("#46423a", "#2f4a5e", "#8c1d18", "#a81f1b"),
}


def build_standing(m, civ, line, tier):
    fig.soldier(m, LOOKS[civ](line, tier))


# Each civ's horse furniture, tier by tier: a saddle cloth, then a full caparison, then a
# metal coat with a face plate, then gilded armour under a half caparison with a plume.
CAVALRY = {
    "rome": (
        Barding(coat="#6b3f22", blanket="#7a5c36", blanket_trim="#5e3a1f"),
        Barding(coat="#5a3520", blanket="#8c1a17", blanket_trim=GOLD, caparison="#8c1a17", caparison_trim=GOLD, phalerae=True),
        Barding(coat="#4a2c1a", blanket="#8c1a17", armor="mail", armor_color="#b4b0a6", caparison="#8c1a17", caparison_trim=GOLD, chamfron=True, plume="#8c1a17"),
        Barding(coat="#2a1d14", mane="#120c08", blanket="#a81f1b", armor="scale", armor_color=GOLD, caparison="#a81f1b", caparison_trim=GOLD, chamfron=True, plume="#c21f1a", tassels=GOLD, gilded=True),
    ),
    "egypt": (
        Barding(coat="#a06a38", blanket="#d8d0ba", blanket_trim="#1f5a94"),
        Barding(coat="#c9b08a", mane="#4a3a28", blanket="#1f5a94", blanket_trim=GOLD, caparison="#1f5a94", caparison_stripe="#d8c48a", caparison_trim=GOLD),
        Barding(coat="#8a5a30", blanket="#1f5a94", armor="scale", armor_color="#b08d4a", caparison="#1f5a94", caparison_stripe="#d8c48a", caparison_trim=GOLD, chamfron=True, plume="#e8e0cc"),
        Barding(coat="#e0d6c4", mane="#8a7a62", blanket="#1f5a94", armor="scale", armor_color=GOLD, caparison="#1f5a94", caparison_stripe=GOLD, caparison_trim="#1f8a9a", chamfron=True, plume="#f2ece0", tassels="#1f8a9a", gilded=True),
    ),
    "persia": (
        Barding(coat="#b08c5a", blanket="#8a6a3e", blanket_trim="#5e2a1c"),
        Barding(coat="#a88050", blanket="#1f6f7d", blanket_trim=GOLD, caparison_stripe="#8c2a54", tassels="#c9a24a"),
        Barding(coat="#c9c4b8", mane="#7e796f", blanket="#8c2a54", armor="scale", armor_color="#9a968c", caparison="#1f6f7d", caparison_trim=GOLD, chamfron=True, plume="#1f97a3"),
        Barding(coat="#d8d2c6", mane="#8e887c", blanket="#8c2a54", armor="scale", armor_color=GOLD, caparison="#8c2a54", caparison_trim="#1f97a3", chamfron=True, plume="#1f97a3", tassels="#1f97a3", gilded=True),
    ),
    "zhongguo": (
        Barding(coat="#2f2219", blanket="#46423a", blanket_trim="#2b2a26"),
        Barding(coat="#3a2a1e", blanket="#8c1d18", blanket_trim="#2b2a26", caparison="#8c1d18", caparison_trim="#1b1712", tassels="#a81f1b"),
        Barding(coat="#1e1712", mane="#0d0a08", blanket="#8c1d18", armor="lamellar", armor_color="#6b635a", armor_metal=False, chamfron=True, plume="#a81f1b", tassels="#a81f1b"),
        Barding(coat="#d8d2c6", mane="#3a3630", blanket="#a81f1b", armor="lamellar", armor_color=GOLD, caparison="#a81f1b", caparison_trim="#1b1712", chamfron=True, plume="#c21f1a", tassels="#c21f1a", gilded=True),
    ),
}


def build_cavalry(m, civ, tier):
    look = LOOKS[civ]("cavalry", tier)
    # Every rider carries a round cavalry shield on the bridle arm, painted in the civ's colours.
    if look.shield in ("", "hide") and civ != "egypt":
        look.shield = "round"
    if tier:
        look.shield_motif = {"rome": GOLD, "egypt": "#d8c48a", "persia": "#d8c48a", "zhongguo": "#1b1712"}[civ]
    kit = CAVALRY[civ][tier]
    if civ == "persia" and tier < 2:
        # The light Persian horse is a camel; the armoured lancers above it are clibanarii on barded horses.
        seat = cavalry.camel(m, kit)
        seat_y = 0.1
    else:
        seat = cavalry.horse(m, kit)
        seat_y = 0.03
    fig.rider(m, look, seat, seat_y)


def build_special(m, civ, index):
    if civ == "rome" and index == 0:
        # Armored Knight: full plate on a fully barded horse.
        look = Look(skin="#c99a72", tunic="#a81f1b", armor="muscle", armor_color="#b4b0a6", armor_metal=True, pauldrons=True, greaves=True, bracers=True,
                    helmet="galea", helmet_color="#b4b0a6", crest="#c21f1a", cape="#a81f1b", shield="scutum", shield_color="#a81f1b", shield_trim=GOLD, weapon="spear", weapon_metal="#c0bdb2", pteruges="#8c1a17", boots="#3a2412")
        seat = cavalry.horse(m, Barding(coat="#2f2219", mane="#120c08", blanket="#a81f1b", armor="mail", armor_color="#b4b0a6", caparison="#a81f1b", caparison_trim=GOLD, chamfron=True, plume="#c21f1a"))
        fig.rider(m, look, seat, 0.03)
    elif civ == "rome":
        # Gladiator: bare-chested, broad-brimmed helm, trident. The wiki rates it ranged (1-6).
        look = Look(skin="#c99a72", tunic="#d8d0ba", garment="kilt", trim="#8c1a17", helmet="gladiator", helmet_color="#a59f8a", crest="", greaves=True, bracers=True,
                    armor_color="#a59f8a", weapon="trident", weapon_metal="#b4b0a6", shield="round", shield_color="#8c1a17", boots="#4a3019", pauldrons=True)
        fig.soldier(m, look)
    elif civ == "egypt" and index == 0:
        # Chariot: driver and archer behind a two-horse team.
        axle_y = fig.chariot(m)
        for x in (-0.4, 0.4):
            _shifted(lambda: fig.horse(m, coat="#d8c8a8" if x < 0 else "#a06a38", barding="", blanket="#1f5a94", saddled=False), dx=x, dy=-1.1, sx=0.85)
        driver = Look(skin="#a06f47", hair="#120c08", tunic="#ece4d0", garment="kilt", trim=GOLD, helmet="khepresh", helmet_color="#1f5a94", helmet_metal=False, armor="scale", armor_color=GOLD, armor_metal=True, collar=GOLD, weapon="bow", boots="#a06f47")
        _shifted(lambda: fig.soldier(m, driver), dx=-0.2, dy=axle_y - 0.1, dz=0.6)
        archer = Look(skin="#a06f47", hair="#120c08", tunic="#ece4d0", garment="kilt", trim="#1f5a94", helmet="nemes", helmet_color="#2a5f9c", helmet_metal=False, weapon="spear", shield="", boots="#a06f47")
        _shifted(lambda: fig.soldier(m, archer), dx=0.26, dy=axle_y + 0.05, dz=0.6)
    elif civ == "egypt":
        # Anubis Guard: jackal-helmed heavy pike, gold collar and lapis.
        look = Look(skin="#3d2c20", hair="#16130f", tunic="#ece4d0", garment="kilt", trim=GOLD, helmet="jackal", armor="scale", armor_color=GOLD, armor_metal=True, collar=GOLD, bracers=True, greaves=True, pauldrons=True, gilded=True,
                    cape="#1f5a94", weapon="halberd", weapon_metal="#d0a53c", boots="#16130f")
        fig.soldier(m, look)
    elif civ == "persia" and index == 0:
        fig.elephant(m)
        driver = Look(skin="#bd8e63", tunic="#1f6f7d", trousers="#7a2d2d", helmet="turban", helmet_color="#ece7d4", helmet_metal=False, weapon="spear", extras={"beard": True})
        _shifted(lambda: fig.soldier(m, driver), dy=0.14, dz=2.5)
    elif civ == "persia":
        # Muslim Cavalier: turban over mail, curved sabre and round shield on a grey horse.
        look = Look(skin="#bd8e63", hair="#16100b", extras={"beard": True}, tunic="#8c2a54", trousers="#a88a4c", helmet="turban", helmet_color="#ece7d4", helmet_metal=False, armor="mail", armor_color="#b4b0a6", armor_metal=True, bracers=True,
                    cape="#1f97a3", weapon="dao", shield="round", shield_color="#1f97a3", shield_trim=GOLD, boots="#3c2614")
        seat = cavalry.horse(m, Barding(coat="#c9c4b8", mane="#7e796f", blanket="#8c2a54", armor="mail", armor_color="#b4b0a6", caparison="#8c2a54", caparison_trim=GOLD, chamfron=True, tassels=GOLD))
        fig.rider(m, look, seat, 0.03)
    elif civ == "zhongguo" and index == 0:
        # Chu-Ko-Nu: the repeating crossbow with its box magazine is the whole silhouette.
        look = Look(skin="#d2a877", hair="#0f0b08", tunic="#2f4a5e", trousers="#2b2a26", trim=GOLD, helmet="lamellar_helm", helmet_color="#7c7a70", crest="#a81f1b", armor="lamellar", armor_color="#7c7a70", armor_metal=True,
                    pauldrons=True, bracers=True, weapon="repeater", weapon_metal="#a7a59c", boots="#1b1712")
        fig.soldier(m, look)
    else:
        # Mangudai: fur-hatted steppe horse archer on a stocky pony.
        look = Look(skin="#c79868", hair="#0f0b08", tunic="#7a4a26", trousers="#3a2a1a", trim="#d2a02d", helmet="fur_hat", helmet_color="#8c1d18", helmet_metal=False, armor="lamellar", armor_color="#5e4326", bracers=True,
                    weapon="bow", boots="#1b1712")
        seat = cavalry.horse(m, Barding(coat="#8a6a3e", mane="#2a1d12", blanket="#8c1d18", blanket_trim=GOLD, tassels="#8c1d18"))
        fig.rider(m, look, seat, 0.03)


def _shifted(build, dx=0.0, dy=0.0, dz=0.0, sx=1.0):
    """Runs a builder, then moves what it made: used to seat figures on vehicles."""
    before = set(bpy.data.objects)
    build()
    move = Matrix.Translation((dx, dy, dz)) @ Matrix.Scale(sx, 4, (1, 0, 0))
    for obj in set(bpy.data.objects) - before:
        obj.matrix_world = move @ obj.matrix_world


def _canvas(kind):
    return {"foot": (1000, 820), "cavalry": (1160, 940), "heavy": (1640, 1540), "chariot": (1400, 980)}[kind]


def unit_table(civ):
    """Every sprite for a civ: (file stem, line, tier index, kind, builder, stats row)."""
    stats = UNIT_STATS[civ]
    rows = []
    for line in LINES:
        for tier in range(4):
            if line == "cavalry":
                builder, kind = (lambda m, t=tier: build_cavalry(m, civ, t)), "cavalry"
            else:
                builder, kind = (lambda m, ln=line, t=tier: build_standing(m, civ, ln, t)), "foot"
            rows.append((f"{line}-t{tier + 1}", line, tier + 1, kind, builder, stats[line][tier]))
    special_kinds = {
        "rome": ("cavalry", "foot"), "egypt": ("chariot", "foot"), "persia": ("heavy", "cavalry"), "zhongguo": ("foot", "cavalry"),
    }[civ]
    for index in range(2):
        rows.append((f"special-{index + 1}", "special", 5, special_kinds[index], (lambda m, i=index: build_special(m, civ, i)), stats["special"][index]))
    return rows


"""Siege engines: the wiki's Giant Crossbow and Trebuchet, built from the art kit's primitives.

Sizes are in metres, standing on (x, y, z) and facing -Y; `scale` shrinks them into a building's
yard, where one unit is a tile.
"""

import math

from art_kit.figures import limb
from art_kit.geometry import block, cylinder


def _wheel(m, x, y, z, radius, s):
    cylinder((x - 0.06 * s, y, z + radius), radius, 0.12 * s, m.wood_dark, axis="X", segments=18, name="siege_wheel")
    cylinder((x - 0.08 * s, y, z + radius), radius * 0.25, 0.16 * s, m.metal, axis="X", segments=10, name="siege_hub")
    for k in range(6):
        a = math.pi * k / 3
        limb((x, y, z + radius), (x, y + math.cos(a) * radius * 0.92, z + radius + math.sin(a) * radius * 0.92), 0.025 * s, 0.025 * s, m.wood, segments=5, name="spoke")


def trebuchet(m, x=0.0, y=0.0, z=0.0, scale=1.0, flag=None):
    """Counterweight trebuchet: an A-frame, a long throwing arm, a weighted box and a sling."""
    s = scale
    p = lambda dx, dy, dz: (x + dx * s, y + dy * s, z + dz * s)
    # Base sledge.
    for side in (-1, 1):
        limb(p(side * 0.9, -1.6, 0.18), p(side * 0.9, 1.6, 0.18), 0.12 * s, 0.12 * s, m.wood_dark, segments=6, name="sledge")
    for dy in (-1.4, 0.0, 1.4):
        limb(p(-1.0, dy, 0.25), p(1.0, dy, 0.25), 0.09 * s, 0.09 * s, m.wood_dark, segments=6, name="crossbeam")
    # A-frames holding the axle.
    axle = (0.0, 0.2, 3.1)
    for side in (-1, 1):
        for dy in (-1.3, 1.3):
            limb(p(side * 0.85, dy, 0.25), p(side * 0.75, axle[1], axle[2]), 0.1 * s, 0.08 * s, m.wood, segments=6, name="a_frame")
        limb(p(side * 0.85, -1.3, 1.4), p(side * 0.85, 1.3, 1.4), 0.07 * s, 0.07 * s, m.wood, segments=6, name="brace")
    limb(p(-0.95, axle[1], axle[2]), p(0.95, axle[1], axle[2]), 0.1 * s, 0.1 * s, m.metal, segments=8, name="axle")
    # The arm, raised: short end down to the weight, long end up and back.
    long_end = p(0.0, 2.3, 5.6)
    short_end = p(0.0, -0.9, 1.9)
    limb(short_end, long_end, 0.16 * s, 0.07 * s, m.wood, segments=8, name="throwing_arm")
    block(x - 0.6 * s, y - 1.35 * s, z + 0.75 * s, x + 0.6 * s, y - 0.45 * s, z + 1.75 * s, m.wood_dark, bevel=0.03 * s, name="counterweight")
    for dz in (0.95, 1.45):
        block(x - 0.62 * s, y - 1.37 * s, z + dz * s, x + 0.62 * s, y - 0.43 * s, z + (dz + 0.08) * s, m.metal, name="weight_band")
    # Sling and stone hanging from the long end.
    stone_at = p(0.0, 2.6, 3.9)
    limb(long_end, stone_at, 0.02 * s, 0.02 * s, m.dark, segments=4, name="sling")
    cylinder((stone_at[0], stone_at[1], stone_at[2] - 0.22 * s), 0.22 * s, 0.4 * s, m.rubble, segments=10, name="stone")
    if flag is not None:
        limb(p(0.9, -1.5, 0.25), p(0.9, -1.5, 3.4), 0.035 * s, 0.03 * s, m.wood_dark, segments=5, name="flag_pole")
        block(x + 0.92 * s, y - 1.52 * s, z + 2.5 * s, x + 0.94 * s, y - 0.8 * s, z + 3.3 * s, flag, name="flag")


def giant_crossbow(m, x=0.0, y=0.0, z=0.0, scale=1.0, flag=None):
    """The wiki's Giant Crossbow (scorpion): a great bow on a wheeled carriage, a bolt laid ready."""
    s = scale
    p = lambda dx, dy, dz: (x + dx * s, y + dy * s, z + dz * s)
    block(x - 0.55 * s, y - 1.0 * s, z + 0.45 * s, x + 0.55 * s, y + 1.0 * s, z + 0.65 * s, m.wood_dark, bevel=0.03 * s, name="carriage")
    for side in (-1, 1):
        for dy in (-0.7, 0.7):
            _wheel(m, x + side * 0.68 * s, y + dy * s, z, 0.42 * s, s)
    # Stand and stock, tilted up toward the front.
    limb(p(0.0, 0.2, 0.65), p(0.0, 0.0, 1.35), 0.12 * s, 0.1 * s, m.wood, segments=6, name="stand")
    stock_back, stock_front = p(0.0, 1.1, 1.25), p(0.0, -1.3, 1.55)
    limb(stock_back, stock_front, 0.11 * s, 0.09 * s, m.wood, segments=6, name="stock")
    # The bow: two arms swept back from the front, and the string.
    front = p(0.0, -1.1, 1.52)
    tips = []
    for side in (-1, 1):
        mid = p(side * 0.9, -0.95, 1.5)
        tip = p(side * 1.55, -0.55, 1.48)
        limb(front, mid, 0.08 * s, 0.06 * s, m.wood_dark, segments=6, name="bow_arm")
        limb(mid, tip, 0.06 * s, 0.035 * s, m.wood_dark, segments=6, name="bow_arm")
        tips.append(tip)
    draw = p(0.0, 0.55, 1.36)
    for tip in tips:
        limb(tip, draw, 0.012 * s, 0.012 * s, m.dark, segments=4, name="string")
    limb(p(0.0, 0.5, 1.42), p(0.0, -1.7, 1.62), 0.03 * s, 0.03 * s, m.wood, segments=5, name="bolt")
    limb(p(0.0, -1.7, 1.62), p(0.0, -2.0, 1.64), 0.06 * s, 0.005 * s, m.metal, segments=6, name="bolt_head")
    cylinder((x - 0.25 * s, y + 0.9 * s, z + 1.3 * s), 0.12 * s, 0.5 * s, m.metal, axis="X", segments=10, name="winch")
    if flag is not None:
        limb(p(-0.5, 0.9, 0.65), p(-0.5, 0.9, 2.4), 0.03 * s, 0.025 * s, m.wood_dark, segments=5, name="flag_pole")
        block(x - 0.52 * s, y + 0.9 * s, z + 1.8 * s, x - 0.5 * s, y + 1.5 * s, z + 2.35 * s, flag, name="flag")

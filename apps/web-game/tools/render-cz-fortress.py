"""Render the contested-zone landmark with the world map's 2:1 isometric projection."""

import json
from math import cos, pi, sin, sqrt
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter


OUTPUT = Path(__file__).resolve().parents[1] / "public/assets/world/detail"
WIDTH, HEIGHT = 640, 560
ANCHOR = (320, 396)
DENSITY = 256
AA = 2
STONE = (148, 145, 133)
TRIM = (155, 150, 134)
PLINTH = (114, 111, 101)
PAVING = (125, 117, 99)
IRON = (69, 67, 64)
WOOD = (92, 61, 37)
SLATE = (72, 77, 76)
BRONZE = (172, 117, 58)
CLOTH = (126, 65, 41)
DARK = (43, 36, 29)

pixels = np.zeros((HEIGHT * AA, WIDTH * AA, 4), dtype=np.uint8)
depth = np.full(pixels.shape[:2], -np.inf)
light = np.array([0.72, -0.29, 0.63])
light /= np.linalg.norm(light)
faces = []
SHADOW_RESOLUTION = 420
SHADOW_SIZE = 3.8
shadow_depth = np.full((SHADOW_RESOLUTION, SHADOW_RESOLUTION), -np.inf)


def project(points):
    x, y, z = points.T
    return np.column_stack((
        AA * (ANCHOR[0] + DENSITY * (x + y) / 2),
        AA * (ANCHOR[1] + DENSITY * ((x - y) / 4 - sqrt(3 / 8) * z)),
        (x - y) / sqrt(2) + z * sqrt(2 / 3),
    ))


def face(vertices, color, material="plain"):
    faces.append((np.array(vertices, dtype=float), np.array(color), material))


def shadow_project(points):
    x, y, z = points.T
    # Project along the sun's rays onto the ground, retaining height for the depth test.
    factor = SHADOW_RESOLUTION / SHADOW_SIZE
    return np.column_stack(((x - z * light[0] / light[2]) * factor + SHADOW_RESOLUTION / 2,
                            (y - z * light[1] / light[2]) * factor + SHADOW_RESOLUTION / 2, z))


def noise(x, y):
    ix, iy = np.floor(x), np.floor(y)
    fx, fy = x - ix, y - iy
    fx, fy = fx * fx * (3 - 2 * fx), fy * fy * (3 - 2 * fy)

    def lattice(dx, dy):
        value = np.sin((ix + dx) * 127.1 + (iy + dy) * 311.7) * 43758.5453
        return value % 1 - .5

    low = lattice(0, 0) * (1 - fx) + lattice(1, 0) * fx
    high = lattice(0, 1) * (1 - fx) + lattice(1, 1) * fx
    return low * (1 - fy) + high * fy


def material_color(color, material, normal, world):
    x, y, z = world.T
    horizontal = x if abs(normal[1]) > abs(normal[0]) else y
    texture_x = x + y * .42
    texture_y = z + y * .76 - x * .28
    mottling = noise(texture_x * 12, texture_y * 13)
    grain = noise(texture_x * 230, texture_y * 226)
    wear = noise(texture_x * 56, texture_y * 57)
    value = grain * 18 + wear * 18 + mottling * 37

    if material in ("masonry", "paving", "tiles", "planks"):
        if material == "paving":
            course, along = y * 23, x * 20
        elif material == "tiles":
            course, along = y * 30, x * 23
        elif material == "planks":
            course, along = z * 3, horizontal * 35
        else:
            course, along = z * 23, horizontal * 13

        jitter = noise(texture_x * 87, texture_y * 81)
        course += jitter * .18
        row = np.floor(course)
        along += .5 * (row % 2) + noise(row * .91, along * .32) * .9 + jitter * .20
        tile = np.floor(along)
        joint = np.minimum(along % 1, 1 - along % 1) < .043 + wear * .030
        if material != "planks":
            joint |= course % 1 < .083 + wear * .035
        value += noise(tile + .23, row + .36) * 40 - 24 * joint
        value += 9 * ((course % 1 < .15) & ~joint)

    if material == "earth":
        stones = np.maximum(0, noise(x * 49, y * 49) - .16)
        value += stones * 78 + noise(x * 6, y * 6) * 34
    if material == "masonry":
        damp = np.clip(1 - z / .29 + noise(texture_x * 17, texture_y * 8) * .75, 0, 1)
        streak = np.maximum(0, noise(horizontal * 79, z * 4)) * 29
        value -= 22 * damp + streak
        tint = np.column_stack((damp * -3, damp * 3, damp * -8))
    else:
        tint = 0
    return color + value[:, None] + tint


def rasterize(vertices, color, material, shadow_pass=False):
    normal = np.cross(vertices[1] - vertices[0], vertices[2] - vertices[0])
    normal /= np.linalg.norm(normal)
    direction = light if shadow_pass else [1, -1, sqrt(2 / 3)]
    if normal @ direction <= 0:
        return
    screen = shadow_project(vertices) if shadow_pass else project(vertices)
    buffer = shadow_depth if shadow_pass else depth
    for index in range(1, len(screen) - 1):
        triangle = screen[[0, index, index + 1]]
        a, b, c = triangle
        lo = np.maximum(np.floor(triangle[:, :2].min(axis=0)).astype(int), 0)
        hi = np.minimum(np.ceil(triangle[:, :2].max(axis=0)).astype(int), buffer.shape[::-1])
        if np.any(hi <= lo):
            continue
        yy, xx = np.mgrid[lo[1]:hi[1], lo[0]:hi[0]]
        px, py = xx + .5 - a[0], yy + .5 - a[1]
        u, v = b - a, c - a
        divisor = u[0] * v[1] - u[1] * v[0]
        if abs(divisor) < 1e-8:
            continue
        s = (px * v[1] - py * v[0]) / divisor
        t = (py * u[0] - px * u[1]) / divisor
        z = a[2] + s * u[2] + t * v[2]
        old = buffer[lo[1]:hi[1], lo[0]:hi[0]]
        mask = (s >= 0) & (t >= 0) & (s + t <= 1) & (z > old)
        if not np.any(mask):
            continue
        old[mask] = z[mask]
        if shadow_pass:
            continue

        start, end1, end2 = vertices[[0, index, index + 1]]
        world = start + s[mask, None] * (end1 - start) + t[mask, None] * (end2 - start)
        sx, sy, height = shadow_project(world).T
        shading = np.zeros_like(height)
        for dx, dy in ((0, 0), (-2, 0), (2, 0), (0, -2), (0, 2)):
            col = np.clip(sx.astype(int) + dx, 0, SHADOW_RESOLUTION - 1)
            row = np.clip(sy.astype(int) + dy, 0, SHADOW_RESOLUTION - 1)
            shading += shadow_depth[row, col] <= height + .025
        ambient = np.array([.51, .53, .56]) + .10 * max(0, normal[2])
        sun = np.array([.58, .54, .45]) * max(0, normal @ light)
        raw = material_color(color, material, normal, world) * (ambient + shading[:, None] / 5 * sun)
        region = pixels[lo[1]:hi[1], lo[0]:hi[0]]
        region[mask, :3] = np.clip(raw, 0, 255)
        region[mask, 3] = 255


def prism(lower, upper, z0, z1, color, material="masonry"):
    bottom = [(x, y, z0) for x, y in lower]
    top = [(x, y, z1) for x, y in upper]
    face(top, color, "paving" if material == "masonry" else material)
    for index, _ in enumerate(lower):
        following = (index + 1) % len(lower)
        face([bottom[index], bottom[following], top[following], top[index]], color, material)


def block(x0, y0, z0, x1, y1, z1, color, material="masonry", bevel=0):
    corners = [(x0, y0), (x1, y0), (x1, y1), (x0, y1)]
    inset = [(x0 + bevel, y0 + bevel), (x1 - bevel, y0 + bevel),
             (x1 - bevel, y1 - bevel), (x0 + bevel, y1 - bevel)]
    prism(corners, inset, z0, z1, color, material)


def arch_shape(plane, center, floor, half, spring):
    return [(plane, center - half, floor), (plane, center + half, floor)] + [
        (plane, center + half * cos(i * pi / 14), spring + half * sin(i * pi / 14))
        for i in range(15)
    ]


def curtain(x0, y0, x1, y1, top=.23):
    block(x0, y0, .025, x1, y1, top, STONE, bevel=.007)
    block(x0 - .007, y0 - .007, top - .018, x1 + .007, y1 + .007, top + .019, TRIM)
    along_x = x1 - x0 > y1 - y0
    length = max(x1 - x0, y1 - y0)
    count = max(1, int(length / .133))
    for i in range(count):
        offset = (i + .5) * length / count
        x = x0 + (offset if along_x else (x1 - x0) / 2)
        y = y0 + ((y1 - y0) / 2 if along_x else offset)
        block(x - .039, y - .037, top + .018, x + .039, y + .037,
              top + .074 - .009 * (i % 3), STONE, bevel=.006)


def corner(x, y, top):
    block(x - .122, y - .122, .022, x + .122, y + .122, top, STONE, bevel=.016)
    block(x - .122, y - .122, top - .038, x + .122, y + .122, top, TRIM)
    for dx in (-.077, .077):
        for dy in (-.077, .077):
            block(x + dx - .033, y + dy - .033, top, x + dx + .033, y + dy + .033,
                  top + .07, STONE, bevel=.004)


def roof(x0, y0, x1, y1, eaves, ridge):
    a, b, c, d = [(x0, y0, eaves), (x1, y0, eaves), (x1, y1, eaves), (x0, y1, eaves)]
    front = (x1, (y0 + y1) / 2, ridge)
    rear = (x0, (y0 + y1) / 2, ridge)
    face([a, b, front, rear], SLATE, "tiles")
    face([c, d, rear, front], SLATE, "tiles")
    face([b, c, front], STONE)
    face([d, a, rear], STONE)
    block(x0, rear[1] - .012, ridge - .012, x1, rear[1] + .012, ridge + .01, SLATE)


def standard(x, y, floor, top, half):
    block(x - .01, y - .01, floor, x + .01, y + .01, top + .025, IRON, "plain")
    block(x - .014, y - half, top - .01, x + .014, y + half, top + .005, BRONZE, "plain")
    plane = x + .015
    face([(plane, y - half, top), (plane, y - half, top - .19),
          (plane, y, top - .16), (plane, y + half, top - .19), (plane, y + half, top)], CLOTH)
    face([(plane + .002, y, top - .045), (plane + .002, y - .026, top - .087),
          (plane + .002, y, top - .129), (plane + .002, y + .026, top - .087)], BRONZE)


def build():
    # A compact frontier enclosure with the courtyard visible from the map camera.
    block(-.86, -.83, .005, .88, .84, .026, PAVING, "earth", bevel=.013)
    path = [(-.55, -.11), (-.06, -.19), (.36, -.12), (.83, -.15),
            (.83, .13), (.32, .075), (-.095, .20), (-.55, .12)]
    # The worn lane is pieced together from strips so its outline can curve through the yard.
    for i in range(3):
        strip = [path[i], path[i + 1], path[6 - i], path[7 - i]]
        prism(strip, strip, .026, .031, (145, 134, 113), "earth")
    for x, y, width, height in [(-.19, -.29, .033, .016), (.34, -.28, .026, .023),
                                (.51, .27, .038, .027), (-.37, .54, .045, .028),
                                (.45, .45, .050, .037), (.23, .40, .039, .025)]:
        block(x, y, .026, x + width, y + width * .88, .026 + height, STONE, bevel=.006)
    for x0, y0, x1, y1, top in [
        (-.85, -.72, -.72, .72, .26), (-.74, -.8, .74, -.67, .185),
        (-.74, .68, .74, .81, .26), (.72, -.74, .85, -.25, .24), (.72, .25, .85, .74, .24),
    ]:
        curtain(x0, y0, x1, y1, top)
    for x, y, top in [(-.75, -.73, .37), (-.75, .74, .43), (.75, .74, .37), (.75, -.73, .265)]:
        corner(x, y, top)

    # The gate projects beyond the wall and has two square flanking towers.
    block(.59, -.26, .024, .896, .26, .39, STONE, bevel=.012)
    face(arch_shape(.897, 0, .028, .201, .182), TRIM)
    face(arch_shape(.899, 0, .029, .155, .168), WOOD, "planks")
    for y in (-.255, .255):
        corner(.825, y, .42)
        face(arch_shape(.944, y, .277, .026, .333), DARK)
    curtain(.83, -.144, .902, .144, .391)
    block(.901, -.132, .124, .908, .132, .142, IRON, "plain")
    block(.900, -.01, .028, .909, .01, .251, IRON, "plain")
    block(.89, -.164, .008, 1.00, .164, .032, PAVING, "paving")

    # The highest element is a narrow signal tower behind the barracks.
    block(-.72, .25, .027, -.43, .55, .44, PLINTH, bevel=.02)
    block(-.65, .31, .43, -.474, .49, .705, STONE, bevel=.013)
    block(-.663, .295, .69, -.46, .503, .725, TRIM)
    face(arch_shape(-.476, .40, .51, .031, .616), DARK)
    canopy = [(-.664, .291), (-.458, .291), (-.458, .509), (-.664, .509)]
    peak = [(-.59, .382), (-.55, .382), (-.55, .42), (-.59, .42)]
    prism(canopy, peak, .724, .955, SLATE, "tiles")
    block(-.578, .392, .949, -.566, .405, 1.00, IRON, "plain")
    block(-.59, -.15, .027, -.22, .41, .32, STONE)
    roof(-.619, -.179, -.192, .439, .31, .48)
    face(arch_shape(-.219, .09, .028, .064, .16), WOOD, "planks")
    face(arch_shape(-.219, .295, .14, .032, .22), DARK)

    block(-.33, -.57, .028, .31, -.37, .186, STONE)
    roof(-.36, -.59, .34, -.34, .179, .272)
    block(.22, .33, .032, .38, .53, .105, WOOD, "planks")
    block(.43, .40, .028, .53, .52, .096, WOOD, "planks")
    standard(.62, .48, .026, .57, .055)


def ground_shadow():
    yy, xx = np.mgrid[:HEIGHT, :WIDTH]
    u = (xx + .5 - ANCHOR[0]) / DENSITY
    v = (yy + .5 - ANCHOR[1]) / DENSITY
    ground = np.stack((u + 2 * v, u - 2 * v, np.zeros_like(u)), axis=-1)
    sx, sy, _ = shadow_project(ground.reshape(-1, 3)).T
    sx = np.clip(sx.astype(int), 0, SHADOW_RESOLUTION - 1)
    sy = np.clip(sy.astype(int), 0, SHADOW_RESOLUTION - 1)
    alpha = ((shadow_depth[sy, sx] > .05).reshape(HEIGHT, WIDTH) * 93).astype(np.uint8)
    shadow = Image.new("RGBA", (WIDTH, HEIGHT), (37, 32, 23))
    shadow.putalpha(Image.fromarray(alpha).filter(ImageFilter.GaussianBlur(2.3)))
    return shadow


def main():
    build()
    for vertices, color, material in faces:
        rasterize(vertices, color, material, shadow_pass=True)
    for vertices, color, material in faces:
        rasterize(vertices, color, material)
    image = Image.fromarray(pixels).resize((WIDTH, HEIGHT), Image.Resampling.LANCZOS)
    bounds = image.getchannel("A").point(lambda alpha: 255 if alpha >= 204 else 0).getbbox()
    left, top, right, bottom = bounds
    Image.alpha_composite(ground_shadow(), image).save(OUTPUT / "cz-fortress.webp", lossless=True, method=6)
    metadata = {
        "file": "cz-fortress.webp",
        "footprint": {"width": 2, "height": 2},
        "size": {"width": WIDTH, "height": HEIGHT},
        "anchor": {"x": ANCHOR[0], "y": ANCHOR[1]},
        "scale": 128 / DENSITY,
        "bounds": {"left": left, "top": top, "right": right, "bottom": bottom},
        "smoke": [],
    }
    (OUTPUT / "cz-fortress.json").write_text(json.dumps(metadata, indent=2) + "\n")


if __name__ == "__main__":
    main()

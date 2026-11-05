"""Paint the world map into public/assets/world/ from the data in world/world_data.py.

    blender -b --python tools/blender/render_world_map.py

An antique parchment sheet in the manner of Ministry of War's world map, computed per pixel: stained
paper, pale lands with inked coasts, sepia relief, rivers, a graticule and a dotted equator. Blender is used because it brings numpy and
WebP. Also writes regions.png, an exact-colour id map the UI hit-tests against and tints at runtime
so ownership can change, and world.json with region and city data.
"""

import json
import math
import os
import struct
import sys
import zlib

import bpy
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

from world import world_data as data  # noqa: E402

OUT = os.path.join(HERE, "..", "..", "public", "assets", "world")
W, H = 2400, 1240
ID_W, ID_H = 1600, 826
# One world tile is GRID_CELL id-map pixels square. Coordinates shown to players are in tiles.
GRID_CELL = 4
GRID_W, GRID_H = ID_W // GRID_CELL, ID_H // GRID_CELL
PLOTS_PER_PROVINCE = 220


def to_px(lon, lat, width=W, height=H):
    return (lon - data.WEST) / (data.EAST - data.WEST) * width, (data.NORTH - lat) / (data.NORTH - data.SOUTH) * height


def fractal(seed, power=2.0):
    """Tileable fractal noise in 0-1 from a shaped spectrum."""
    rng = np.random.default_rng(seed)
    fy = np.fft.fftfreq(H)[:, None]
    fx = np.fft.rfftfreq(W)[None, :]
    radius = np.sqrt(fx * fx + fy * fy)
    radius[0, 0] = 1
    spectrum = (rng.normal(size=radius.shape) + 1j * rng.normal(size=radius.shape)) / radius ** (power / 2 + 0.5)
    spectrum[0, 0] = 0
    field = np.fft.irfft2(spectrum, s=(H, W))
    return (field - field.min()) / (field.max() - field.min())


def blur(field, sigma):
    """Gaussian blur. Padded first: an FFT wraps around, which would bleed Africa, cut off at the
    bottom edge, onto the top of the map."""
    pad = int(sigma * 3) + 2
    padded = np.pad(field, pad, mode="edge")
    height, width = padded.shape
    fy = np.fft.fftfreq(height)[:, None]
    fx = np.fft.rfftfreq(width)[None, :]
    kernel = np.exp(-2 * (math.pi * sigma) ** 2 * (fx * fx + fy * fy))
    return np.fft.irfft2(np.fft.rfft2(padded) * kernel, s=(height, width))[pad:-pad, pad:-pad]


def chaikin(points, rounds=3):
    """Corner-cutting, so hand-placed river points flow instead of bending at angles."""
    for _ in range(rounds):
        out = [points[0]]
        for (ax, ay), (bx, by) in zip(points, points[1:]):
            out.append((ax * 0.75 + bx * 0.25, ay * 0.75 + by * 0.25))
            out.append((ax * 0.25 + bx * 0.75, ay * 0.25 + by * 0.75))
        out.append(points[-1])
        points = out
    return points


def fill_polygon(mask, points, value):
    """Even-odd scanline fill, in pixels."""
    pts = np.array([to_px(lon, lat) for lon, lat in points])
    x0, y0 = pts[:, 0], pts[:, 1]
    x1, y1 = np.roll(x0, -1), np.roll(y0, -1)
    top, bottom = max(int(y0.min()), 0), min(int(y0.max()) + 1, H)
    for y in range(top, bottom):
        yc = y + 0.5
        hit = (y0 <= yc) != (y1 <= yc)
        if not hit.any():
            continue
        xs = np.sort(x0[hit] + (yc - y0[hit]) / (y1[hit] - y0[hit]) * (x1[hit] - x0[hit]))
        for a, b in zip(xs[::2], xs[1::2]):
            mask[y, max(int(a), 0):max(min(int(b) + 1, W), 0)] = value


def segment_distance(points, X, Y):
    """Distance in pixels from every pixel to a polyline given in lon/lat."""
    best = np.full(X.shape, 1e9, dtype=np.float32)
    pts = [to_px(lon, lat) for lon, lat in points]
    for (ax, ay), (bx, by) in zip(pts, pts[1:]):
        dx, dy = bx - ax, by - ay
        t = np.clip(((X - ax) * dx + (Y - ay) * dy) / max(dx * dx + dy * dy, 1e-6), 0, 1)
        best = np.minimum(best, np.hypot(X - (ax + t * dx), Y - (ay + t * dy)))
    return best


# The Americas, too, have mountains and rivers worth inking, though nobody fights for them.
EXTRA_RANGES = [
    ([(-150, 62), (-132, 60), (-122, 52), (-114, 44), (-108, 36), (-104, 26), (-97, 18)], 0.5, 2.0),
    ([(-77, 6), (-77, -6), (-72, -16), (-70, -32), (-72, -48)], 0.6, 2.2),
    ([(-80, 35), (-74, 42)], 0.25, 1.4), ([(148, -38), (151, -28), (146, -20)], 0.22, 1.4), ([(20, -32), (30, -26)], 0.22, 1.4),
]
EXTRA_RIVERS = [
    [(-112, 46), (-100, 44), (-92, 38), (-91, 30)], [(-90, 47), (-90, 38), (-90, 30)], [(-73, -8), (-62, -3), (-50, -1)], [(-65, -22), (-58, -32)],
    [(15, -12), (24, -5), (25, 1), (17, 0), (13, -6)], [(24, -14), (30, -17), (36, -18.5)], [(24, -28), (18, -28.6)], [(143, -32), (140, -35)],
]


def smoothstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def mix(a, b, t):
    return a * (1 - t[..., None]) + b * t[..., None]


def color(hex_value):
    value = hex_value.lstrip("#")
    return np.array([(int(value[i:i + 2], 16) / 255) ** 2.2 for i in (0, 2, 4)], dtype=np.float32)


def write_png(path, rgb):
    """PNG by hand: no colour management may touch the ids, and no profile chunk is written."""
    height, width = rgb.shape[:2]
    raw = b"".join(b"\0" + rgb[y].tobytes() for y in range(height))

    def chunk(tag, body):
        return struct.pack(">I", len(body)) + tag + body + struct.pack(">I", zlib.crc32(tag + body) & 0xffffffff)

    with open(path, "wb") as handle:
        handle.write(b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0)) + chunk(b"IDAT", zlib.compress(raw, 9)) + chunk(b"IEND", b""))


def soften_coast(mask, warp_x, warp_y):
    """Rough a hand-drawn outline into a coast."""
    soft = blur(mask, 3.4)
    yy, xx = np.mgrid[0:H, 0:W]
    bend_x = warp_x * 0.6 + (fractal(18, 1.55) - 0.5) * 20
    bend_y = warp_y * 0.6 + (fractal(19, 1.55) - 0.5) * 20
    sx = np.clip(xx + bend_x, 0, W - 1).astype(np.int32)
    sy = np.clip(yy + bend_y, 0, H - 1).astype(np.int32)
    soft = soft[sy, sx]
    return smoothstep(0.47, 0.53, soft + (fractal(11, 1.4) - 0.5) * 0.5 * smoothstep(0.0, 0.5, 1 - np.abs(soft * 2 - 1)))


def land_masks(warp_x, warp_y):
    board = np.zeros((H, W), dtype=np.float32)
    fill_polygon(board, data.EURASIA, 1)
    fill_polygon(board, data.AFRICA, 1)
    for island in data.ISLANDS:
        fill_polygon(board, island, 1)
    for sea in data.INLAND_SEAS:
        fill_polygon(board, sea, 0)
    outer = np.zeros((H, W), dtype=np.float32)
    for land in data.OUTER_LANDS:
        fill_polygon(outer, land, 1)
    return soften_coast(board, warp_x, warp_y), soften_coast(outer, warp_x, warp_y)


def paint():
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    warp_x = (fractal(1, 2.4) - 0.5) * 22
    warp_y = (fractal(2, 2.4) - 0.5) * 22
    board, outer = land_masks(warp_x, warp_y)
    land = np.maximum(board, outer)
    gx, gy = xx + warp_x * 0.8, yy + warp_y * 0.8
    lat = data.NORTH - yy / H * (data.NORTH - data.SOUTH)
    lon = data.WEST + xx / W * (data.EAST - data.WEST)
    px_per_deg = W / (data.EAST - data.WEST)

    # Paper: blotched, foxed, faintly creased, and fibrous up close.
    stain = fractal(30, 2.4)
    foxing = smoothstep(0.62, 0.8, fractal(31, 1.6))
    fibre = (fractal(32, 0.7) - 0.5)[..., None]
    paper = mix(np.broadcast_to(color("#8e7044"), (H, W, 3)), color("#b49a68"), smoothstep(0.25, 0.75, stain))
    paper = mix(paper, color("#6f5330"), foxing * 0.35)
    paper = paper * (1 + fibre * 0.22)
    for k in range(1, 4):
        paper = paper * (1 - 0.05 * np.exp(-((xx - W * k / 4) / 2.2) ** 2))[..., None]
    for k in (1, 2):
        paper = paper * (1 - 0.05 * np.exp(-((yy - H * k / 3) / 2.2) ** 2))[..., None]

    # The sea darkens toward every coast, the way a coast was washed in with a brush.
    wash = blur(land, 16)
    sea = paper * (1 - smoothstep(0.02, 0.5, wash)[..., None] * 0.34)

    # Land: pale at the heart, sinking to tan at the shore.
    heart = blur(land, 24)
    pale = mix(np.broadcast_to(color("#b0925f"), (H, W, 3)), color("#dccba2"), smoothstep(0.5, 1.0, heart))
    pale = pale * (0.94 + stain[..., None] * 0.12) * (1 + fibre * 0.14)

    # Relief in sepia only: mountains as a shaded texture, nothing in natural colour.
    ridged = (1 - np.abs(fractal(4, 1.8) * 2 - 1)) * 0.65 + (1 - np.abs(fractal(16, 1.25) * 2 - 1)) * 0.35
    spread = 0.62 + fractal(17, 2.0) * 1.05
    mountains = np.zeros((H, W), dtype=np.float32)
    for points, peak, width in data.RANGES + EXTRA_RANGES:
        d = segment_distance(points, gx, gy) / (width * px_per_deg * spread)
        mountains = np.maximum(mountains, peak * np.exp(-d * d))
    height = (mountains * (0.15 + ridged ** 2.0 * 1.2) + (fractal(15, 1.6) - 0.5) * 0.05) * land
    gy_h, gx_h = np.gradient(blur(height, 0.8))
    relief = np.clip(1.0 + (gx_h + gy_h) * -16.0, 0.62, 1.16)
    pale = pale * relief[..., None]
    pale = mix(pale, color("#7a5a36"), smoothstep(0.12, 0.7, height) * 0.72)

    # Rivers and veins, inked thin.
    river_mask = np.zeros((H, W), dtype=np.float32)
    meander_x = (fractal(12, 1.45) - 0.5) * 16
    meander_y = (fractal(13, 1.45) - 0.5) * 16
    for points in data.RIVERS + EXTRA_RIVERS:
        river_mask = np.maximum(river_mask, smoothstep(1.2, 0.3, segment_distance(chaikin(points), gx + meander_x, gy + meander_y)))
    pale = mix(pale, color("#6d5233"), river_mask * land * 0.8)

    out = sea * (1 - land[..., None]) + pale * land[..., None]

    # An inked coastline over a soft darker band.
    edge = blur(land, 1.3)
    ink = smoothstep(0.2, 0.5, edge) * smoothstep(0.8, 0.5, edge)
    out = out * (1 - ink[..., None] * 0.62)

    # Graticule every 30 degrees, then the equator, dotted and warmer, with medallions on it.
    for meridian in range(-150, 180, 30):
        mx = (meridian - data.WEST) * px_per_deg
        line = np.exp(-((xx - mx) / 0.7) ** 2) * (np.sin(yy * 0.5) > -0.2)
        out = out * (1 - line[..., None] * 0.12)
    py_deg = H / (data.NORTH - data.SOUTH)
    for parallel in (-30, 30, 60):
        py = (data.NORTH - parallel) * py_deg
        line = np.exp(-((yy - py) / 0.7) ** 2) * (np.sin(xx * 0.5) > -0.2)
        out = out * (1 - line[..., None] * 0.12)
    ey = data.NORTH * py_deg
    dotted = np.exp(-((yy - ey) / 1.0) ** 2) * (np.sin(xx * 0.42) > 0.1)
    out = mix(out, color("#6a2e1a"), dotted * 0.55)
    for medallion in (-135, -30, 70, 150):
        mx, my = to_px(medallion, 0)
        r = np.hypot(xx - mx, yy - my)
        out = out * (1 - (np.exp(-((r - 20) / 1.5) ** 2) * 0.42 + np.exp(-((r - 13) / 1.0) ** 2) * 0.28))[..., None]
        out = mix(out, color("#c8ad78"), smoothstep(13, 10, r) * 0.5)

    # Burned, darkened edges of an old sheet.
    vx, vy = (xx / W - 0.5) * 2, (yy / H - 0.5) * 2
    burn = np.clip((np.maximum(np.abs(vx), np.abs(vy) * 1.02) - 0.74) * 2.4 + (stain - 0.5) * 0.35, 0, 0.8)
    out = out * (1 - burn)[..., None]
    return np.clip(out, 0, 1), board, warp_x, warp_y


def region_ids(board, warp_x, warp_y):
    """Land pixel to province seed, then each province cut into regions by k-means: thirty-odd
    named provinces become the sheet's many small territories. Borders are warped so they wander."""
    seeds = np.array([to_px(lon, lat) for _, _, lon, lat, _, _ in data.REGIONS], dtype=np.float32)
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    bx = xx + warp_x * 0.9 + (fractal(21, 1.9) - 0.5) * 15
    by = yy + warp_y * 0.9 + (fractal(22, 1.9) - 0.5) * 15
    best = np.full((H, W), 1e12, dtype=np.float64)
    province = np.zeros((H, W), dtype=np.int32)
    for index, (sx, sy) in enumerate(seeds):
        d = (bx - sx) ** 2 + (by - sy) ** 2
        closer = d < best
        best[closer] = d[closer]
        province[closer] = index
    water = board < 0.5

    ids = np.zeros((H, W), dtype=np.uint8)
    regions = []
    provinces = []
    rng = np.random.default_rng(7)
    scale = ID_W / W
    code = 0
    for index, (rid, name, _, _, owner, group) in enumerate(data.REGIONS):
        mask = (province == index) & ~water
        pixels = np.argwhere(mask)
        if len(pixels) == 0:
            print("EMPTY", rid)
            continue
        area = len(pixels) * scale * scale
        k = max(1, int(round(area / data.PROVINCE_AREA)))
        sample = pixels[rng.choice(len(pixels), min(4000, len(pixels)), replace=False)].astype(np.float32)
        centres = sample[rng.choice(len(sample), k, replace=False)]
        for _ in range(14):
            nearest = ((sample[:, None, :] - centres[None, :, :]) ** 2).sum(axis=2).argmin(axis=1)
            for c in range(k):
                members = sample[nearest == c]
                if len(members):
                    centres[c] = members.mean(axis=0)
        wy, wx = by[mask], bx[mask]
        dist = (wy[:, None] - centres[:, 0][None, :]) ** 2 + (wx[:, None] - centres[:, 1][None, :]) ** 2
        part = dist.argmin(axis=1)
        mean = pixels.mean(axis=0)
        anchor = pixels[((pixels - mean) ** 2).sum(axis=1).argmin()]
        provinces.append({"id": rid, "name": name, "owner": owner, "group": group, "x": round(anchor[1] / W, 4), "y": round(anchor[0] / H, 4)})
        used = {}
        for c in range(k):
            code += 1
            chosen = pixels[part == c]
            if len(chosen) == 0:
                continue
            ids[chosen[:, 0], chosen[:, 1]] = code
            label = name
            if k > 1:
                cy, cx = centres[c]
                dy, dx = (cy - mean[0]) / max(np.ptp(pixels[:, 0]), 1), (cx - mean[1]) / max(np.ptp(pixels[:, 1]), 1)
                side = ("Bắc " if dy < -0.12 else "Nam " if dy > 0.12 else "") + ("Tây " if dx < -0.12 else "Đông " if dx > 0.12 else "")
                side = side.strip() or "Trung"
                used[side] = used.get(side, 0) + 1
                label = f"{side} {name}" + (f" {used[side]}" if used[side] > 1 else "")
            regions.append({"code": code, "name": label, "province": rid, "owner": owner})
    print(f"{len(provinces)} provinces, {len(regions)} regions")
    assert code < 256
    return ids, regions, provinces


def write_plots(id_map, regions, provinces):
    """The world's tile grid is coarser than the id map. A tile whose whole area lies in one region
    is solid land, somewhere a city or camp can stand. The server reads these, not the image."""
    province_of = {region["code"]: region["province"] for region in regions}
    rng = np.random.default_rng(11)
    plots = {province["id"]: [] for province in provinces}
    for y in range(GRID_H):
        for x in range(GRID_W):
            cell = id_map[y * GRID_CELL:(y + 1) * GRID_CELL, x * GRID_CELL:(x + 1) * GRID_CELL]
            first = int(cell[0, 0])
            if first and (cell == first).all():
                plots[province_of[first]].append((x, y))
    output = {"grid": {"width": GRID_W, "height": GRID_H}, "provinces": {}}
    for province in provinces:
        tiles = plots[province["id"]]
        keep = rng.permutation(len(tiles))[:PLOTS_PER_PROVINCE]
        output["provinces"][province["id"]] = {"owner": province["owner"], "plots": [list(map(int, tiles[i])) for i in sorted(keep)]}
        if not tiles:
            print("NO PLOTS", province["id"])
    path = os.path.join(HERE, "..", "..", "..", "game-api", "src", "modules", "army", "world-plots.json")
    with open(path, "w", encoding="utf-8") as handle:
        json.dump(output, handle, separators=(",", ":"))
    print("plots:", sum(len(v["plots"]) for v in output["provinces"].values()))


def main():
    os.makedirs(OUT, exist_ok=True)
    terrain, board, warp_x, warp_y = paint()

    image = bpy.data.images.new("world", W, H, alpha=False, float_buffer=True)
    pixels = np.ones((H, W, 4), dtype=np.float32)
    pixels[..., :3] = terrain[::-1]
    image.pixels.foreach_set(pixels.ravel())
    image.file_format = "WEBP"
    image.save(filepath=os.path.join(OUT, "terrain.webp"), quality=90)

    ids, regions, provinces = region_ids(board, warp_x, warp_y)
    yi = (np.arange(ID_H) * H / ID_H).astype(np.int32)
    xi = (np.arange(ID_W) * W / ID_W).astype(np.int32)
    rgb = np.zeros((ID_H, ID_W, 3), dtype=np.uint8)
    rgb[..., 0] = ids[np.ix_(yi, xi)]
    write_png(os.path.join(OUT, "regions.png"), rgb)

    write_plots(rgb[..., 0], regions, provinces)

    def norm(lon, lat):
        x, y = to_px(lon, lat, 1, 1)
        return round(x, 4), round(y, 4)

    world = {
        "width": W,
        "height": H,
        "grid": {"width": GRID_W, "height": GRID_H},
        "regions": regions,
        "provinces": provinces,
        "cities": [dict(zip(("x", "y"), norm(lon, lat)), name=name, owner=owner, capital=capital) for name, lon, lat, owner, capital in data.CITIES],
        "labels": [dict(zip(("x", "y"), norm(lon, lat)), name=name, owner=owner, rotate=rotate) for name, lon, lat, owner, rotate in data.COUNTRY_LABELS],
    }
    with open(os.path.join(OUT, "world.json"), "w", encoding="utf-8") as handle:
        json.dump(world, handle, ensure_ascii=False, indent=2)
        handle.write("\n")
    print(f"wrote world map with {len(regions)} regions")


main()

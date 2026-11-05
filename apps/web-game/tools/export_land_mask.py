#!/usr/bin/env python3
"""Writes which world tiles are land, for rules the server decides by the tile (religious territory).

Reads the region id map the client paints from: a pixel's red channel is its region, 0 for sea.
Rerun after `render_world_map.py` changes the map:
    python3 tools/export_land_mask.py
"""
import json
import struct
import zlib
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "public/assets/world/regions.png"
TARGET = ROOT.parent / "game-api/src/modules/army/world-land.json"
GRID_WIDTH = 400


def read_png(path):
    data = path.read_bytes()
    position, idat, width, height = 8, b"", 0, 0
    while position < len(data):
        length, kind = struct.unpack(">I4s", data[position:position + 8])
        chunk = data[position + 8:position + 8 + length]
        if kind == b"IHDR":
            width, height, depth, color = struct.unpack(">IIBB", chunk[:10])
            assert depth == 8 and color == 2, "expected 8-bit RGB"
        elif kind == b"IDAT":
            idat += chunk
        position += length + 12
    raw = zlib.decompress(idat)
    stride = width * 3
    rows, previous, offset = [], bytearray(stride), 0
    for _ in range(height):
        kind = raw[offset]
        row = bytearray(raw[offset + 1:offset + 1 + stride])
        offset += stride + 1
        for i in range(stride):
            left = row[i - 3] if i >= 3 else 0
            up = previous[i]
            corner = previous[i - 3] if i >= 3 else 0
            if kind == 1:
                row[i] = (row[i] + left) & 255
            elif kind == 2:
                row[i] = (row[i] + up) & 255
            elif kind == 3:
                row[i] = (row[i] + (left + up) // 2) & 255
            elif kind == 4:
                estimate = left + up - corner
                a, b, c = abs(estimate - left), abs(estimate - up), abs(estimate - corner)
                row[i] = (row[i] + (left if a <= b and a <= c else up if b <= c else corner)) & 255
        rows.append(row)
        previous = row
    return width, height, rows


def main():
    width, height, rows = read_png(SOURCE)
    cell = width // GRID_WIDTH
    mask = []
    for y in range(height // cell):
        centre = rows[y * cell + cell // 2]
        mask.append("".join("1" if centre[(x * cell + cell // 2) * 3] else "0" for x in range(GRID_WIDTH)))
    TARGET.write_text(json.dumps({"width": GRID_WIDTH, "height": len(mask), "rows": mask}) + "\n")
    print(f"{sum(row.count('1') for row in mask)} land tiles of {GRID_WIDTH * len(mask)}")


if __name__ == "__main__":
    main()

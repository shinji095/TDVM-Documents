"""Pack five illustrated bearings and four stride poses into the field renderer's atlas.

Usage: python3 prepare-field-poses.py cavalry|pike movement.png idle.png output-directory
Source rows face E, SE, S, NE, N. Last two columns are the wind-up and strike.
"""
import statistics
import subprocess
import sys
from pathlib import Path

kind, source, idle_source, destination = sys.argv[1:]
if kind not in ('cavalry', 'pike'):
    raise ValueError(kind)
cell_w, cell_h = 144, 124
bearings = [(0, False), (1, False), (2, False), (1, True),
            (0, True), (3, True), (4, False), (3, False)]

def magick(*args, data=None):
    return subprocess.check_output(['magick', *map(str, args)], input=data)

def read_source(path):
    width, height = map(int, magick('identify', '-format', '%w %h', path).split())
    return width, height, magick(path, '-depth', '8', 'rgb:-')

motion = read_source(source)
idle = read_source(idle_source)
columns = 7
for ally in (False, True):
    atlas = bytearray(cell_w * columns * cell_h * 8 * 4)
    for row in range(5):
        for col in range(columns):
            standing = col == 6
            width, height, rgb = idle if standing else motion
            grid_x, grid_y = (5, 2) if standing else (6, 5)
            tx = row if standing else col
            ty = int(kind == 'pike') if standing else row
            x0, x1 = round(tx * width/grid_x), round((tx+1) * width/grid_x)
            y0, y1 = round(ty * height/grid_y), round((ty+1) * height/grid_y)
            w, h = x1-x0, y1-y0
            cell = bytearray(w*h*4)
            body_x, solids = [], []
            for y in range(h):
                for x in range(w):
                    idx = ((y+y0)*width + x+x0)*3
                    r, g, b = rgb[idx:idx+3]
                    spill = min(r, b) - g
                    if spill > 49 or (b > g+22 and r > g+26 and b > r*.68):
                        continue
                    alpha = max(0, min(255, (49-spill)*10))
                    if alpha < 200:
                        b = min(b, g+6)
                    cloth = kind == 'pike' or (.27*w < x < .66*w and y < .58*h)
                    if ally and cloth and r > g*1.55 and r > b*1.65 and g < 115 and g-b < (r-g)*.18:
                        # Keep the lightness variation in the red cloth when dyeing it blue.
                        mix = min(1, (r-g*1.4)/27)
                        blue = (r*.36, r*.79, min(255, r*1.16+12))
                        r,g,b = [round(v*(1-mix)+n*mix) for v,n in zip((r,g,b),blue)]
                    if standing:
                        r, g, b = round(r*.93), round(g*.93), round(b*.93)
                    off = (y*w+x)*4
                    cell[off:off+4] = bytes((r,g,b,alpha))
                    solids.append(y)
                    if h*.32 < y < h*.66:
                        body_x.append(x)
            foot = int(statistics.quantiles(solids, n=1000)[997])
            pivot = round(statistics.median(body_x))
            scale = .545 if kind == 'cavalry' else .435
            if standing:
                head = statistics.quantiles(solids, n=1000)[1]
                scale = (94 if kind == 'cavalry' else 77) / max(1, foot-head)
            rw, rh = round(w*scale), round(h*scale)
            small = magick('-size', f'{w}x{h}', '-depth', '8', 'rgba:-',
                           '-filter','Lanczos','-resize',f'{rw}x{rh}!', '-depth','8','rgba:-',data=cell)
            lift = [0, 1, 3, 1, 0, 0, 0][col] if kind == 'cavalry' else [0, 1, 0, 1, 0, 0, 0][col]
            for dest_row, (src_row, flip) in enumerate(bearings):
                if row != src_row:
                    continue
                for sy in range(rh):
                    dy = 106-lift-round(foot*scale)+sy
                    if not 0 <= dy < cell_h:
                        continue
                    for sx in range(rw):
                        dx = 72 + (sx-round(pivot*scale))*(-1 if flip else 1)
                        if 0 <= dx < cell_w:
                            start = ((dest_row*cell_h+dy)*cell_w*columns + col*cell_w+dx)*4
                            src = (sy*rw+sx)*4
                            atlas[start:start+4] = small[src:src+4]
    name = kind + ('-ally' if ally else '') + '-bearings.webp'
    magick('-size', f'{cell_w*columns}x{cell_h*8}', '-depth','8','rgba:-',
           '-quality','93','-define','webp:alpha-quality=100', Path(destination)/name,data=atlas)

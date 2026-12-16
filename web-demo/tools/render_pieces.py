"""Build the two rows of seven wood pieces. Requires Pillow, NumPy and Noto Serif SC."""
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

out = Path(__file__).resolve().parents[1] / "public"
faces = ["車馬象士将砲卒", "車馬相仕帅炮兵"]
size = 192
n = size * 3
font = ImageFont.truetype("C:/Windows/Fonts/NotoSerifSC-VF.ttf", 430)
font.set_variation_by_axes([685])
yy, xx = np.mgrid[0:n, 0:n] + 0.5
x, y = (xx / n - .5) / .483, (yy / n - .454) / .435
r = np.hypot(x, y)
light = (-.52*x - .85*y) / np.maximum(r, .001)


def glyph(ch):
    # Keep horizontal strokes level and center the actual printed area.
    mask = Image.new("L", (n, n))
    ImageDraw.Draw(mask).text((n/2, n/2), ch, fill=255, font=font, anchor="mm")
    mark = mask.crop(mask.getbbox())
    # Fit the outermost strokes to the circular inset, including square glyphs.
    rows, cols = np.nonzero(np.asarray(mark) > 100)
    radius = np.hypot((cols-mark.width/2)/.483, (rows-mark.height/2)/.435).max()
    scale = min(.721*n/radius, .606*n/mark.width, .575*n/mark.height)
    mark = mark.resize((round(scale*mark.width), round(scale*mark.height)), Image.Resampling.LANCZOS)
    ink = Image.new("L", (n, n))
    ink.paste(mark, ((n - mark.width)//2, round(.454*n - mark.height/2)))
    return np.asarray(ink, dtype=float) / 255


def piece(ch, side, seed):
    rng = np.random.default_rng(seed)
    # Cut across wavy fibres at a slightly different angle for each piece.
    t = y + rng.uniform(-.16, .16)*x + rng.uniform(-1, 1)
    v = 46*t + 2*np.sin(3*x + 4*t) + 5*np.sin(1.8*x - 3*t)
    grain = 4*np.sin(v) + 3*np.sin(v*.46) - 12*(.5+.5*np.cos(v*1.8))**6
    grain += rng.normal(0, 4, r.shape)
    side_r = np.hypot(x, np.maximum(y-.205, 0))
    wall = (y > 0) & (side_r <= .986)
    rgb = np.array([164, 92, 40]) + (24*np.cos(x*5) - 16*x + grain - 36*side_r**9)[:,:,None]
    # Rim with a polished bevel, engraved circle and recessed maple face.
    depth = np.interp(r, [0,.59,.76,.787,.81,.84,.865,.9,.94,.985,1],
                       [7,0,-8,-27,-7,4,-3,-9,-23,-53,-89])
    bevel = np.interp(r, [0,.75,.798,.84,.862,.89,.933,.985,1],
                       [0,0,-24,0,7,32,72,60,14])
    tone = grain + depth + light*bevel - 7*x - 9*y
    wood = [249, 213, 154] + tone[:,:,None]*[.8, 1, 1.13]
    ink = np.array([153, 22, 12] if side else [33, 25, 20])
    wood[(r > .79) & (r < .826)] = ink + 12
    wood[(r > .847) & (r < .856)] = ink + 38
    rgb = np.where((r <= 1)[:,:,None], wood, rgb)
    mark = glyph(ch)
    edge = np.roll(mark, (4, 2), axis=(0, 1))
    rgb += (42*edge)[:,:,None]
    paint = ink + (12*light*r + 8 - 38*(1-edge))[:,:,None]
    rgb += (paint-rgb)*mark[:,:,None]
    alpha = np.where((r <= 1) | wall, 255, 0)
    pixels = np.dstack((rgb, alpha)).clip(0, 255).astype("uint8")
    return Image.fromarray(pixels).resize((size, size), Image.Resampling.LANCZOS)


sheet = Image.new("RGBA", (7*size, 2*size))
for side, row in enumerate(faces):
    for col, ch in enumerate(row):
        sheet.paste(piece(ch, side, side*7+col), (col*size, side*size))
sheet.save(out / "pieces.png", optimize=True)
# A smaller atlas keeps thin strokes smooth on standard-density displays.
sheet.resize((7*64, 2*64), Image.Resampling.LANCZOS).save(out / "pieces-small.png", optimize=True)

#!/usr/bin/env python3
"""Kitewash - all art drawn in code with PIL. No AI images, no
downloads. Cut-paper collage look: a gray industrial dye-house in
Cairo during kite season, with ONE warm amber spot (the glowing
vats). Garments are drawn in near-white with gray shading so the
GUI can tint them to any of the five dye colors at runtime.
PIL y is down; the game uses GUI coords (y up), so PIL top = GUI top.
PIL ImageDraw on RGBA REPLACES pixels, never blends: every
semi-transparent fill goes through blend() (alpha-composite a
solid layer) so the art has no see-through holes.
"""
import math
import os
import random

from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
ART = os.path.join(os.path.dirname(HERE), "art")
os.makedirs(ART, exist_ok=True)

rng = random.Random(20261210)

WALL = (96, 92, 86, 255)
WALL_D = (66, 62, 56, 255)
WALL_L = (128, 122, 112, 255)
CONCRETE = (110, 104, 94, 255)
CONCRETE_D = (78, 74, 66, 255)
STEEL = (150, 150, 148, 255)
STEEL_D = (104, 104, 102, 255)
AMBER = (255, 176, 66, 255)
AMBER_D = (217, 138, 38, 255)
SAFFRON = (240, 178, 40, 255)
TEAL = (40, 150, 150, 255)
INDIGO = (52, 62, 140, 255)
MADDER = (178, 52, 48, 255)
CREAM = (246, 236, 214, 255)
INK = (32, 26, 20, 255)
WHITE = (250, 246, 236, 255)
SHADE = (198, 190, 176, 255)
SHADE_D = (164, 156, 142, 255)
GOLD = (238, 186, 64, 255)
SKIN = (214, 164, 120, 255)
SKIN_D = (186, 132, 92, 255)
HAIR = (52, 38, 28, 255)
FONT = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"


def save(img, name):
    p = os.path.join(ART, name)
    img.save(p, "PNG")
    print("wrote", p, img.size)


def blend(img, draw_fn):
    """Draw semi-transparent shapes on a layer and composite it,
    so ImageDraw never punches see-through holes in the art."""
    layer = Image.new("RGBA", img.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    draw_fn(d)
    img.alpha_composite(layer)


def circle(d, cx, cy, r, fill, outline=None, width=1):
    d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=fill,
              outline=outline, width=width)


def rrect(d, box, rad, fill, outline=None, width=1):
    d.rounded_rectangle(box, radius=rad, fill=fill, outline=outline, width=width)


def background():
    # Gray industrial dye-house: concrete wall, pipes along the top,
    # a drying line with white cloths on the left, a hanging kite,
    # and ONE warm amber glow over the vat corner on the right.
    # The centre stays plain so text reads.
    W, H = 1136, 640
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(img, 'RGBA')
    for y in range(H):
        t = y / H
        c = tuple(int(WALL_L[i] + (WALL[i] - WALL_L[i]) * t)
                  for i in range(3))
        d.line([(0, y), (W, y)], fill=c + (255,))
    # Concrete seams.
    for x in range(0, W, 190):
        d.line([(x, 0), (x, H)], fill=(52, 48, 42, 255), width=2)
    for y in (150, 330, 510):
        d.line([(0, y), (W, y)], fill=(52, 48, 42, 255), width=2)
    # Pipes along the top.
    for y, w in ((26, 14), (52, 10)):
        d.rectangle([0, y, W, y + w], fill=STEEL_D, outline=INK, width=2)
        for x in range(60, W, 180):
            d.rectangle([x, y, x + 8, y + w], fill=STEEL, outline=INK, width=1)
    # Drying line with white cloths, upper left.
    d.line([(40, 120), (330, 120)], fill=INK, width=3)
    for x0, w, h in ((60, 54, 90), (130, 44, 70), (190, 58, 100), (264, 46, 76)):
        rrect(d, [x0, 120, x0 + w, 120 + h], 4, WHITE, INK, 2)
        d.line([(x0 + w // 2 - 8, 120), (x0 + w // 2 + 8, 120)], fill=INK, width=3)
    # A small diamond kite pinned on the wall, upper centre-left.
    kx, ky = 430, 130
    d.polygon([(kx, ky - 34), (kx + 30, ky), (kx, ky + 34), (kx - 30, ky)],
              fill=SAFFRON, outline=INK)
    d.polygon([(kx, ky - 34), (kx + 30, ky), (kx, ky + 34)],
              fill=MADDER, outline=INK)
    d.line([(kx, ky + 34), (kx - 6, ky + 62)], fill=INK, width=2)
    circle(d, kx - 6, ky + 66, 4, TEAL, INK, 2)
    # Window with Cairo rooftops, upper right (kept gray + amber sun).
    rrect(d, [900, 70, 1100, 190], 6, (180, 178, 170, 255), INK, 3)
    d.rectangle([900, 150, 1100, 190], fill=WALL_D, outline=INK, width=2)
    for x0 in (920, 970, 1020, 1060):
        d.rectangle([x0, 130, x0 + 34, 150], fill=WALL_D, outline=INK, width=2)
    circle(d, 1062, 100, 14, AMBER, INK, 2)
    # THE amber spot: warm glow over the vat corner (right side).
    blend(img, lambda gd: [
        gd.ellipse([950 - r, 420 - r, 950 + r, 420 + r],
                   fill=(255, 176, 66, int(26 * (1 - r / 240))))
        for r in range(240, 0, -1)])
    d = ImageDraw.Draw(img)
    # Floor line + skirting at the bottom.
    d.rectangle([0, 596, W, 640], fill=CONCRETE_D, outline=INK, width=2)
    d.line([(0, 596), (W, 596)], fill=INK, width=3)
    # A drain grate and a puddle of dye bottom right.
    rrect(d, [980, 606, 1080, 626], 4, WALL_D, INK, 2)
    for x in range(990, 1080, 12):
        d.line([(x, 610), (x, 622)], fill=INK, width=2)
    save(img, "background.png")


def _arch_text(img, text, font, cx, cy, radius, fills, outline, a0, a1):
    """Draw text along a circular arc centred at (cx, cy) with the
    given radius, angles a0..a1 (radians, measured from straight up,
    negative = left). Letters stay upright relative to the arc."""
    d = ImageDraw.Draw(img)
    n = len(text)
    for i, ch in enumerate(text):
        t = i / max(1, n - 1)
        a = a0 + (a1 - a0) * t
        x = cx + radius * math.sin(a)
        y = cy - radius * math.cos(a)
        tile = Image.new("RGBA", (90, 90), (0, 0, 0, 0))
        td = ImageDraw.Draw(tile)
        td.text((45, 45), ch, font=font, fill=fills[i % len(fills)],
                stroke_width=6, stroke_fill=outline, anchor="mm")
        tile = tile.rotate(math.degrees(-a), resample=Image.BICUBIC,
                           center=(45, 45))
        img.alpha_composite(tile, (int(x) - 45, int(y) - 45))


def title():
    # KITEWASH arched, amber over saffron, dark outline.
    W, H = 720, 220
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    font = ImageFont.truetype(FONT, 62)
    _arch_text(img, "KITEWASH", font, W // 2, 480, 420,
               [AMBER, SAFFRON], INK, -0.48, 0.48)
    save(img, "title.png")


def model():
    # Paper-doll model, front-facing, in a plain white slip so the
    # bare figure reads as dressed. Head at PIL top. Anchors (GUI
    # offsets from the node centre, node 200x380): hat +175, top +95,
    # bottoms -55, shoes -165, bag (+95, +30).
    W, H = 200, 380
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    blend(img, lambda gd: gd.ellipse([52, 20, 148, 372],
                                     fill=(0, 0, 0, 60)))
    d = ImageDraw.Draw(img)
    # Legs.
    rrect(d, [82, 220, 98, 336], 7, SKIN, INK, 2)
    rrect(d, [102, 220, 118, 336], 7, SKIN, INK, 2)
    # Feet.
    rrect(d, [78, 336, 100, 352], 6, SKIN_D, INK, 2)
    rrect(d, [100, 336, 122, 352], 6, SKIN_D, INK, 2)
    # Arms (slightly out).
    rrect(d, [58, 92, 76, 210], 8, SKIN, INK, 2)
    rrect(d, [124, 92, 142, 210], 8, SKIN, INK, 2)
    # Slip (torso, plain white).
    rrect(d, [74, 84, 126, 232], 12, WHITE, INK, 2)
    d.line([(74, 150), (126, 150)], fill=SHADE, width=2)
    # Neck + head.
    d.rectangle([92, 66, 108, 88], fill=SKIN, outline=INK, width=2)
    circle(d, 100, 46, 30, SKIN, INK, 2)
    # Hair: dark bob.
    d.pieslice([68, 10, 132, 62], 180, 360, fill=HAIR)
    d.rectangle([68, 38, 78, 62], fill=HAIR)
    d.rectangle([122, 38, 132, 62], fill=HAIR)
    # Face: simple closed eyes + smile.
    d.arc([84, 40, 96, 50], 200, 340, fill=INK, width=2)
    d.arc([104, 40, 116, 50], 200, 340, fill=INK, width=2)
    d.arc([90, 56, 110, 66], 20, 160, fill=INK, width=2)
    # Cheeks.
    circle(d, 82, 58, 4, (232, 150, 130, 255))
    circle(d, 118, 58, 4, (232, 150, 130, 255))
    save(img, "model.png")


# ------------------------------------------------------------ garments --
# Every garment is drawn in near-white with gray shading, so the GUI
# tint (gui.set_color) dyes it to any of the five colors. Styles:
# plain = minimal, fancy = gold trim, work = pockets + stitching.

def _garment_canvas(w, h):
    img = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    return img, d


def _gold_trim(d, box):
    x0, y0, x1, y1 = box
    d.rectangle([x0, y0, x1, y1], outline=GOLD, width=3)
    for x in range(x0 + 6, x1 - 4, 10):
        circle(d, x, y0 + 2, 2, GOLD)


def hat_plain():
    img, d = _garment_canvas(120, 80)
    rrect(d, [14, 34, 106, 62], 14, WHITE, INK, 3)
    rrect(d, [38, 10, 82, 40], 8, WHITE, INK, 3)
    d.line([(38, 30), (82, 30)], fill=SHADE, width=3)
    d.rectangle([44, 52, 76, 58], fill=SHADE_D, outline=INK, width=1)
    save(img, "hat_plain.png")


def hat_fancy():
    img, d = _garment_canvas(120, 80)
    # Wide-brim hat with a feather.
    d.polygon([(10, 52), (60, 26), (110, 52), (104, 62), (16, 62)],
              fill=WHITE, outline=INK)
    rrect(d, [36, 8, 84, 42], 10, WHITE, INK, 3)
    _gold_trim(d, (38, 34, 82, 40))
    d.polygon([(84, 14), (104, 2), (96, 22)], fill=TEAL, outline=INK)
    d.polygon([(86, 12), (100, 30), (90, 30)], fill=MADDER, outline=INK)
    save(img, "hat_fancy.png")


def hat_work():
    img, d = _garment_canvas(120, 80)
    # Headscarf tied at the side.
    d.polygon([(22, 62), (28, 16), (92, 16), (98, 62), (60, 70)],
              fill=WHITE, outline=INK)
    d.line([(28, 16), (92, 16)], fill=SHADE_D, width=2)
    d.polygon([(92, 44), (112, 56), (98, 66)], fill=SHADE, outline=INK)
    circle(d, 60, 34, 8, SHADE, INK, 2)
    save(img, "hat_work.png")


def top_plain():
    img, d = _garment_canvas(140, 150)
    # Simple tunic.
    d.polygon([(40, 14), (100, 14), (108, 30), (128, 96), (112, 104),
               (104, 44), (104, 138), (36, 138), (36, 44), (28, 104),
               (12, 96), (32, 30)], fill=WHITE, outline=INK)
    d.arc([56, 10, 84, 34], 0, 180, fill=INK, width=3)
    d.line([(40, 120), (100, 120)], fill=SHADE, width=2)
    save(img, "top_plain.png")


def top_fancy():
    img, d = _garment_canvas(140, 150)
    # Embroidered kaftan top with wide sleeves.
    d.polygon([(40, 14), (100, 14), (110, 28), (132, 110), (108, 122),
               (100, 50), (102, 140), (38, 140), (40, 50), (32, 122),
               (8, 110), (30, 28)], fill=WHITE, outline=INK)
    d.arc([56, 10, 84, 34], 0, 180, fill=INK, width=3)
    _gold_trim(d, (44, 128, 96, 136))
    for x in (58, 70, 82):
        circle(d, x, 70, 4, GOLD, INK, 1)
        circle(d, x, 92, 4, TEAL, INK, 1)
    d.line([(70, 40), (70, 120)], fill=GOLD, width=2)
    save(img, "top_fancy.png")


def top_work():
    img, d = _garment_canvas(140, 150)
    # Apron shirt with chest pocket and stitching.
    d.polygon([(40, 14), (100, 14), (108, 30), (126, 92), (110, 100),
               (102, 44), (102, 138), (38, 138), (38, 44), (30, 100),
               (14, 92), (32, 30)], fill=WHITE, outline=INK)
    d.arc([56, 10, 84, 34], 0, 180, fill=INK, width=3)
    rrect(d, [52, 56, 88, 84], 3, SHADE, INK, 2)
    d.line([(44, 44), (96, 44)], fill=SHADE_D, width=2)
    for y in range(100, 134, 8):
        d.line([(44, y), (96, y)], fill=SHADE, width=1)
    save(img, "top_work.png")


def bottoms_plain():
    img, d = _garment_canvas(140, 150)
    # Straight trousers.
    d.polygon([(36, 10), (104, 10), (104, 142), (74, 142), (70, 60),
               (66, 142), (36, 142)], fill=WHITE, outline=INK)
    d.rectangle([36, 10, 104, 22], fill=SHADE, outline=INK, width=2)
    d.line([(70, 24), (70, 58)], fill=INK, width=2)
    d.line([(40, 128), (66, 128)], fill=SHADE, width=2)
    d.line([(74, 128), (100, 128)], fill=SHADE, width=2)
    save(img, "bottoms_plain.png")


def bottoms_fancy():
    img, d = _garment_canvas(140, 150)
    # Flowing skirt with gold hem.
    d.polygon([(48, 10), (92, 10), (96, 22), (124, 138), (16, 138),
               (44, 22)], fill=WHITE, outline=INK)
    d.rectangle([48, 10, 92, 22], fill=SHADE, outline=INK, width=2)
    for x in (58, 70, 82):
        d.line([(x, 30), (x - 8, 132)], fill=SHADE, width=2)
    _gold_trim(d, (24, 126, 116, 136))
    save(img, "bottoms_fancy.png")


def bottoms_work():
    img, d = _garment_canvas(140, 150)
    # Dungarees with straps and knee patches.
    d.polygon([(36, 10), (104, 10), (104, 142), (74, 142), (70, 60),
               (66, 142), (36, 142)], fill=WHITE, outline=INK)
    d.rectangle([44, 10, 56, 44], fill=WHITE, outline=INK, width=2)
    d.rectangle([84, 10, 96, 44], fill=WHITE, outline=INK, width=2)
    rrect(d, [48, 52, 92, 78], 4, SHADE, INK, 2)
    rrect(d, [42, 96, 62, 118], 3, SHADE_D, INK, 2)
    rrect(d, [78, 96, 98, 118], 3, SHADE_D, INK, 2)
    save(img, "bottoms_work.png")


def shoes_plain():
    img, d = _garment_canvas(120, 70)
    # Sandals, a pair.
    for x0 in (8, 62):
        rrect(d, [x0, 34, x0 + 50, 56], 10, WHITE, INK, 3)
        d.arc([x0 + 12, 30, x0 + 38, 52], 180, 360, fill=INK, width=3)
        d.line([(x0 + 25, 34), (x0 + 25, 50)], fill=INK, width=2)
    save(img, "shoes_plain.png")


def shoes_fancy():
    img, d = _garment_canvas(120, 70)
    # Heeled shoes, a pair.
    for x0 in (8, 62):
        d.polygon([(x0, 52), (x0 + 50, 52), (x0 + 50, 40), (x0 + 34, 30),
                   (x0 + 12, 30), (x0, 40)], fill=WHITE, outline=INK)
        d.polygon([(x0 + 38, 52), (x0 + 46, 52), (x0 + 44, 64), (x0 + 38, 64)],
                  fill=SHADE_D, outline=INK)
        _gold_trim(d, (x0 + 4, 44, x0 + 46, 48))
    save(img, "shoes_fancy.png")


def shoes_work():
    img, d = _garment_canvas(120, 70)
    # Work boots, a pair.
    for x0 in (8, 62):
        rrect(d, [x0, 18, x0 + 50, 56], 8, WHITE, INK, 3)
        rrect(d, [x0, 46, x0 + 50, 58], 4, SHADE_D, INK, 2)
        for y in (28, 38):
            d.line([(x0 + 10, y), (x0 + 40, y)], fill=SHADE, width=2)
    save(img, "shoes_work.png")


def bag_plain():
    img, d = _garment_canvas(100, 120)
    # Simple tote.
    d.arc([24, 4, 76, 56], 180, 360, fill=INK, width=4)
    rrect(d, [14, 34, 86, 108], 8, WHITE, INK, 3)
    d.line([(14, 52), (86, 52)], fill=SHADE, width=2)
    circle(d, 50, 78, 10, SHADE, INK, 2)
    save(img, "bag_plain.png")


def bag_fancy():
    img, d = _garment_canvas(100, 120)
    # Clutch with gold clasp.
    rrect(d, [12, 48, 88, 104], 12, WHITE, INK, 3)
    _gold_trim(d, (16, 56, 84, 64))
    circle(d, 50, 66, 8, GOLD, INK, 2)
    d.arc([30, 20, 70, 56], 180, 360, fill=GOLD, width=4)
    save(img, "bag_fancy.png")


def bag_work():
    img, d = _garment_canvas(100, 120)
    # Satchel with flap and buckle.
    d.arc([26, 6, 74, 52], 180, 360, fill=INK, width=4)
    rrect(d, [16, 36, 84, 110], 6, WHITE, INK, 3)
    d.polygon([(16, 36), (84, 36), (84, 66), (50, 80), (16, 66)],
              fill=SHADE, outline=INK)
    rrect(d, [42, 66, 58, 88], 3, GOLD, INK, 2)
    save(img, "bag_work.png")


def vat():
    # Metal dye vat: riveted tub, empty dark interior (the liquid is
    # a tinted GUI box drawn inside it).
    W, H = 280, 140
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    blend(img, lambda gd: gd.ellipse([16, 8, 264, 132],
                                     fill=(0, 0, 0, 60)))
    d = ImageDraw.Draw(img)
    # Legs.
    d.rectangle([36, 108, 50, 134], fill=STEEL_D, outline=INK, width=2)
    d.rectangle([230, 108, 244, 134], fill=STEEL_D, outline=INK, width=2)
    # Tub body.
    d.polygon([(20, 22), (260, 22), (244, 112), (36, 112)],
              fill=STEEL, outline=INK)
    d.polygon([(20, 22), (260, 22), (252, 66), (28, 66)],
              fill=STEEL_D, outline=INK)
    # Interior (dark, so the tinted liquid box reads).
    d.polygon([(30, 28), (250, 28), (244, 60), (36, 60)],
              fill=(38, 36, 32, 255), outline=INK)
    # Rim + rivets.
    rrect(d, [12, 14, 268, 30], 8, STEEL_D, INK, 3)
    for x in range(30, 260, 28):
        circle(d, x, 22, 4, (220, 220, 216, 255), INK, 1)
    # Steam curls.
    for x0 in (90, 140, 190):
        d.arc([x0, 0, x0 + 24, 14], 180, 360, fill=(230, 226, 218, 255),
              width=3)
    save(img, "vat.png")


def kite():
    # Diamond kite with a ribbon tail (the Kite Master's tail that
    # blocks a vat, and the title diorama).
    W, H = 120, 160
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.polygon([(60, 4), (108, 52), (60, 96), (12, 52)],
              fill=SAFFRON, outline=INK)
    d.polygon([(60, 4), (108, 52), (60, 96)],
              fill=MADDER, outline=INK)
    d.line([(60, 4), (60, 96)], fill=INK, width=2)
    d.line([(12, 52), (108, 52)], fill=INK, width=2)
    # Tail with bows.
    d.line([(60, 96), (56, 148)], fill=INK, width=2)
    for y, col in ((112, TEAL), (126, MADDER), (140, TEAL)):
        d.polygon([(56, y - 6), (70, y), (56, y + 6), (44, y)],
                  fill=col, outline=INK)
    save(img, "kite.png")


def rail():
    # The garment rail: a steel bar with hooks.
    W, H = 480, 30
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.rectangle([0, 8, W, 18], fill=STEEL_D, outline=INK, width=2)
    for x in range(20, W, 40):
        d.arc([x - 6, 16, x + 6, 30], 0, 180, fill=INK, width=3)
    save(img, "rail.png")


def star():
    img = Image.new("RGBA", (72, 72), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    cx, cy, r1, r2 = 36, 36, 32, 13
    pts = []
    for i in range(10):
        r = r1 if i % 2 == 0 else r2
        a = -math.pi / 2 + i * math.pi / 5
        pts.append((cx + r * math.cos(a), cy + r * math.sin(a)))
    d.polygon(pts, fill=GOLD, outline=INK)
    save(img, "star.png")


def lock():
    img = Image.new("RGBA", (40, 52), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.arc([10, 4, 30, 26], 180, 360, fill=CREAM, width=5)
    rrect(d, [6, 22, 34, 48], 5, CREAM, INK, 2)
    circle(d, 20, 33, 4, INK)
    d.rectangle([18, 33, 22, 42], fill=INK)
    save(img, "lock.png")


def particle():
    img = Image.new("RGBA", (20, 20), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    circle(d, 10, 10, 8, CREAM)
    circle(d, 10, 10, 4, GOLD)
    save(img, "particle.png")


def dust():
    img = Image.new("RGBA", (36, 36), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    blend(img, lambda gd: [
        gd.ellipse([18 - r, 18 - r, 18 + r, 18 + r],
                   fill=(200, 190, 170, int(110 * (1 - r / 17))))
        for r in range(17, 0, -1)])
    save(img, "dust.png")


if __name__ == "__main__":
    background()
    title()
    model()
    hat_plain()
    hat_fancy()
    hat_work()
    top_plain()
    top_fancy()
    top_work()
    bottoms_plain()
    bottoms_fancy()
    bottoms_work()
    shoes_plain()
    shoes_fancy()
    shoes_work()
    bag_plain()
    bag_fancy()
    bag_work()
    vat()
    kite()
    rail()
    star()
    lock()
    particle()
    dust()
    print("art done")

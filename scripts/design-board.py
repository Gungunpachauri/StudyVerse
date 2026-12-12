"""Builds the art design board: mockup scenes made from the downloaded packs, for choosing a look.

Output goes to public/art/design-board/ (git-ignored with the rest of public/art: the packs' licences forbid
sharing their files). Open http://localhost:5174/art/design-board/ while the dev server runs.
Run: python scripts/design-board.py
"""
import colorsys
import json
import os
import random

from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
A = os.path.join(ROOT, 'art-source')
OUT = os.path.join(ROOT, 'public', 'art', 'design-board')
os.makedirs(OUT, exist_ok=True)
random.seed(7)


def img(*parts):
    return Image.open(os.path.join(A, *parts)).convert('RGBA')


SZADI = img('szadi-houses', 'Houses_Pack_x', 'houses.png')
CAINOS = os.path.join('cainos-basic', 'Pixel Art Top Down - Basic v1.2.3_x', 'Texture')
C_GRASS = img(CAINOS, 'TX Tileset Grass.png')
C_STONE = img(CAINOS, 'TX Tileset Stone Ground.png')
C_PROPS = img(CAINOS, 'TX Props.png')
C_PLANT = img(CAINOS, 'TX Plant.png')
FEYZA = os.path.join('feyza-cozy-shops')
F_CPROPS = img(FEYZA, 'Coffee_Shop_Tiles_x', 'Coffee_Shop_Tiles', 'PNG', 'coffee_shop_props_32x32.png')
F_CFLOOR = img(FEYZA, 'Coffee_Shop_Tiles_x', 'Coffee_Shop_Tiles', 'PNG', 'coffee_shop_floor_walls_32x32.png')
F_BPROPS = img(FEYZA, 'Book_Shop_Tiles_x', 'Book_Shop_Tiles', 'PNG', 'book_shop_props_32x32.png')
F_BFLOOR = img(FEYZA, 'Book_Shop_Tiles_x', 'Book_Shop_Tiles', 'PNG', 'book_shop_floor_walls_32x32.png')
SPARKS = img('sparks-library', 'sparksandpixelslibrarypack-tiled.png')
BUSY = img('busy-cafe', 'Busy Cafe Asset Pack - Free Sample_x', 'RPG Maker', 'Busy Cafe Sample B.png')
BUSY_FLOOR = img('busy-cafe', 'Busy Cafe Asset Pack - Free Sample_x', 'RPG Maker', 'Busy Cafe Floor A2.png')
STATUES = img('biruk-statues', 'Statues.png')
TREES = os.path.join('devkidd-trees', '220 Tress Pack_x')
BOAT = img('minzinn-boats', 'TopDown Boat_x', 'sailboat', 'sailboat_red_0001-sheet.png')
ROWBOAT = img('minzinn-boats', 'TopDown Boat_x', 'boat', 'boat0001-sheet.png')


def tree(kind, n):
    return img(TREES, kind, kind, f'{kind}{n}.png')


def cut(sheet, x, y, w, h):
    return sheet.crop((x, y, x + w, y + h))


def tile(sheet, tx, ty, w=1, h=1, size=32):
    return cut(sheet, tx * size, ty * size, w * size, h * size)


def put(canvas, sprite, x, y, anchor='topleft', scale=1):
    if scale != 1:
        sprite = sprite.resize((round(sprite.width * scale), round(sprite.height * scale)), Image.NEAREST)
    if anchor == 'bottom':
        x, y = x - sprite.width // 2, y - sprite.height
    canvas.alpha_composite(sprite, (int(x), int(y)))


def fill(canvas, pick, x0, y0, x1, y1, size=32):
    for y in range(y0, y1, size):
        for x in range(x0, x1, size):
            canvas.alpha_composite(pick(), (x, y))


# ---------- town pieces ----------

def grass():
    return tile(C_GRASS, random.choice(range(8)), random.choice(range(4)))


def stone():
    return tile(C_STONE, random.choice([4, 5, 6]), random.choice([0, 1, 2]))


def water(canvas, x0, y0, x1, y1):
    d = ImageDraw.Draw(canvas)
    d.rectangle([x0, y0, x1 - 1, y1 - 1], fill=(56, 124, 158, 255))
    d.rectangle([x0, y0, x1 - 1, y0 + 5], fill=(41, 96, 128, 255))
    for _ in range((x1 - x0) * (y1 - y0) // 900):
        x, y = random.randrange(x0 + 4, x1 - 14), random.randrange(y0 + 10, y1 - 4)
        d.line([x, y, x + random.choice([6, 8, 10]), y], fill=(128, 196, 214, 255))


def stone_edge(canvas, x0, y, x1):
    """The stone embankment along a canal: Cainos wall face."""
    face = cut(img(CAINOS, 'TX Tileset Wall.png'), 32, 192, 128, 64)
    for x in range(x0, x1, 128):
        canvas.alpha_composite(face.crop((0, 0, min(128, x1 - x), 64)), (x, y))


HOUSE_COLS = [0, 320, 672]  # purple, slate, red roofs


def house(col, door=True):
    dx = HOUSE_COLS[col]
    roof = cut(SZADI, 77 + dx, 438, 166, 202)
    wall = cut(SZADI, 83 + dx, 672, 154, 72)
    h = Image.new('RGBA', (166, 202 + 62), (0, 0, 0, 0))
    h.alpha_composite(wall, (6, 192))
    h.alpha_composite(roof, (0, 0))
    if door:
        d = cut(SZADI, 256 + (0 if col == 0 else dx), 705, 32, 42)
        h.alpha_composite(d, (67, 222))
    return h


def big_hall(col):
    """The cross-gabled roof as a big public building (the library)."""
    dx = [0, 320, 672][col]
    roof = cut(SZADI, 32 + dx, 160, 256, 256)
    wall = cut(SZADI, 47 + dx, 704, 290, 110)
    h = Image.new('RGBA', (290, 256 + 90), (0, 0, 0, 0))
    h.alpha_composite(wall, (0, 236))
    h.alpha_composite(roof, (17, 0))
    return h


def bench():
    return cut(C_PROPS, 292, 19, 56, 41)


def lantern():
    return cut(C_PROPS, 387, 2, 27, 61)


def statue():
    return cut(C_PROPS, 445, 20, 37, 73)


def stone_ring():
    return cut(C_PROPS, 353, 269, 94, 72)


def bush():
    return cut(C_PLANT, 0, 0, 64, 64)


# ---------- people ----------

LPC = os.path.join(A, 'lpc')


def tint(layer, rgb):
    """Recolour a greyscale-ish LPC layer: keep its light and dark, take the hue of rgb."""
    h, s, _ = colorsys.rgb_to_hsv(*(c / 255 for c in rgb))
    px = layer.load()
    out = layer.copy()
    po = out.load()
    for y in range(layer.height):
        for x in range(layer.width):
            r, g, b, a = px[x, y]
            if not a:
                continue
            v = max(r, g, b) / 255
            rr, gg, bb = colorsys.hsv_to_rgb(h, s * 0.85, min(1, v * 0.95))
            po[x, y] = (int(rr * 255), int(gg * 255), int(bb * 255), a)
    return out


def person(sex, hair, shirt, pants, hair_rgb, anim='walk', frame=0, row=2):
    m = sex == 'male'
    parts = [
        (f'body/bodies/{sex}', None),
        ('legs/pants/' + ('male' if m else 'thin'), pants),
        ('feet/shoes/basic/' + ('male' if m else 'thin'), None),
        (f'torso/clothes/longsleeve/longsleeve/{sex}', shirt),
        (f'head/heads/human/{sex}', None),
        ('eyes/human/adult/default', None),
        (f'hair/{hair}/adult', hair_rgb),
    ]
    out = None
    for p, col in parts:
        layer = Image.open(os.path.join(LPC, *p.split('/'), f'{anim}.png')).convert('RGBA')
        layer = layer.crop((frame * 64, row * 64, frame * 64 + 64, row * 64 + 64))
        if col:
            layer = tint(layer, col)
        out = layer if out is None else Image.alpha_composite(out, layer)
    return out


PEOPLE = [
    person('male', 'plain', (70, 110, 170), (60, 60, 80), (60, 40, 30)),
    person('female', 'bob', (200, 90, 110), (70, 80, 120), (30, 25, 25)),
    person('male', 'bangsshort', (90, 150, 90), (110, 90, 70), (200, 160, 80)),
    person('female', 'bob', (240, 200, 90), (60, 60, 60), (150, 70, 40), frame=2),
]


def current_person():
    sheet = Image.open(os.path.join(ROOT, 'public', 'art', 'people', 'adam_idle.png')).convert('RGBA')
    return sheet.crop((288, 0, 304, 32))


# ---------- scenes ----------

def save(canvas, name):
    canvas.save(os.path.join(OUT, f'{name}.png'))
    return f'{name}.png'


def town_blossom():
    """Option A: a stone plaza around a giant blossom tree, houses behind, a canal in front."""
    W, H = 960, 576
    c = Image.new('RGBA', (W, H))
    fill(c, grass, 0, 0, W, H)
    fill(c, stone, 192, 288, 768, 448)
    for i, (x, col) in enumerate([(40, 0), (220, 1), (580, 2), (760, 0)]):
        put(c, house(col), x, 20)
    put(c, tree('Sakura', 1), 480, 420, 'bottom', scale=1.6)
    for x in (300, 590):
        put(c, bench(), x, 400)
    for x in (230, 720):
        put(c, lantern(), x, 300)
    put(c, tile(STATUES, 0, 0, 1, 1, 18), 410, 395, scale=2)
    put(c, cut(STATUES, 54, 0, 18, 28), 535, 392, scale=2)
    water(c, 0, 470, W, H)
    stone_edge(c, 0, 440, W)
    put(c, cut(BOAT, 640, 128, 128, 128), 120, 470)
    put(c, cut(ROWBOAT, 320, 64, 64, 64), 700, 500)
    put(c, cut(ROWBOAT, 256, 320, 64, 64), 800, 505)
    for i, p in enumerate(PEOPLE):
        put(c, p, [330, 400, 600, 650][i], [380, 430, 380, 440][i], 'bottom')
    for x in (20, 900):
        put(c, tree('Sakura', 3), x, 300, 'bottom', scale=0.9)
    return save(c, 'town-blossom')


def town_fountain():
    """Option B: a big stone fountain in the square, ringed with blossom trees."""
    W, H = 960, 576
    c = Image.new('RGBA', (W, H))
    fill(c, grass, 0, 0, W, H)
    fill(c, stone, 128, 256, 832, 480)
    put(c, big_hall(1), 335, -40)
    for x, col in [(40, 2), (760, 0)]:
        put(c, house(col), x, 20)
    ring = stone_ring()
    put(c, ring, 480, 430, 'bottom', scale=2.2)
    d = ImageDraw.Draw(c)
    d.ellipse([430, 330, 530, 382], fill=(70, 150, 185, 255))
    d.rectangle([474, 300, 486, 360], fill=(150, 150, 140, 255))
    for i in range(10):
        a = 300 + i * 4
        d.line([480, a - 10, 452 + i * 6, a + 18], fill=(170, 220, 235, 255))
    for x in (190, 770):
        put(c, tree('Sakura', 8), x, 300, 'bottom', scale=1.1)
    for x in (230, 690):
        put(c, tree('Sakura', 10), x, 520, 'bottom', scale=1.0)
    for x in (300, 600):
        put(c, bench(), x, 450)
    for i, p in enumerate(PEOPLE):
        put(c, p, [380, 560, 330, 620][i], [420, 430, 500, 505][i], 'bottom')
    return save(c, 'town-fountain')


def cafe_feyza():
    """Café A: Feyza's coffee shop: counter with espresso machine and pastries, round and square tables."""
    W, H = 640, 416
    c = Image.new('RGBA', (W, H))
    fill(c, lambda: tile(F_CFLOOR, 1, 4), 0, 96, W, H)
    fill(c, lambda: tile(F_CFLOOR, 1, 7), 0, 0, W, 96)
    p = lambda tx, ty, w, h, x, y: put(c, tile(F_CPROPS, tx, ty, w, h), x, y)
    p(5, 4, 2, 2, 40, 16)      # window
    p(5, 4, 2, 2, 520, 16)     # window
    p(8, 8, 1, 1, 300, 40)     # mirror / art
    # counter: worktop, cupboards, machines
    for i in range(6):
        p(i, 0, 1, 1, 160 + i * 32, 96)
    p(0, 1, 6, 1, 160, 128)
    p(1, 6, 2, 1, 192, 80)     # espresso machine
    p(0, 5, 1, 2, 160, 64)     # grinder
    p(5, 6, 2, 1, 288, 84)     # pastries
    p(0, 7, 2, 1, 224, 64)     # jars
    p(7, 4, 1, 3, 368, 64)     # drinks fridge
    p(4, 8, 1, 1, 128, 120)    # menu board
    # seating
    for x, y in [(64, 220), (480, 220)]:
        p(15, 0, 2, 2, x, y)
        p(13, 2, 1, 2, x - 28, y + 8)
        p(16, 2, 1, 2, x + 60, y + 8)
    for x in (224, 352):
        p(11, 0, 2, 2, x, 300)
    p(9, 5, 1, 3, 600, 100)    # floor lamp
    p(12, 6, 1, 2, 16, 330)    # plant
    p(14, 6, 1, 2, 590, 330)
    p(16, 4, 1, 4, 600, 230)   # bookshelf
    put(c, PEOPLE[1], 250, 180, 'bottom')
    put(c, PEOPLE[0], 120, 300, 'bottom')
    return save(c, 'cafe-feyza')


def cafe_busy():
    """Café B: Busy Café's bright counter, booths and awning windows (the free sample only)."""
    W, H = 640, 416
    c = Image.new('RGBA', (W, H), (0, 0, 0, 255))
    d = ImageDraw.Draw(c)
    for y in range(96, H, 32):
        for x in range(0, W, 32):
            d.rectangle([x, y, x + 31, y + 31], fill=(250, 236, 214, 255) if (x + y) // 32 % 2 else (236, 196, 196, 255))
    d.rectangle([0, 0, W, 95], fill=(246, 222, 190, 255))
    d.rectangle([0, 80, W, 95], fill=(200, 140, 110, 255))
    B = lambda x, y, w, h: BUSY.crop((x, y, x + w, y + h))
    for x in (40, 230, 440):
        put(c, B(64, 0, 64, 48), x, 20, scale=1.5)
    put(c, B(64, 44, 64, 52), 250, 110, scale=2)        # counter
    for y in (230, 320):
        put(c, B(0, 32, 64, 64), 40, y, scale=1.3)      # booth
        put(c, B(128, 60, 48, 32), 520, y + 10, scale=1.5)  # table
    put(c, PEOPLE[3], 330, 200, 'bottom')
    put(c, PEOPLE[2], 140, 330, 'bottom')
    return save(c, 'cafe-busy')


def library_sparks():
    """Library A: Sparks & Pixels: red-wood shelves, a big globe, armchairs, rugs and a grandfather clock."""
    W, H = 640, 416
    c = Image.new('RGBA', (W, H), (60, 30, 24, 255))
    wall = cut(SPARKS, 1040, 24, 112, 136)
    for x in range(0, W, 112):
        put(c, wall, x, -20)
    plank = cut(SPARKS, 24, 216, 48, 48)
    fill(c, lambda: plank, 0, 96, W, H, size=48)
    S = lambda x, y, w, h: cut(SPARKS, x, y, w, h)
    put(c, S(456, 24, 168, 72), 236, 250)               # big rug
    for i, x in enumerate([20, 112, 420, 512]):
        put(c, S([148, 268, 388, 148][i], [372, 365, 373, 372][i], 88, 139 if i == 1 else 132), x, 20)
    put(c, S(79, 24, 58, 120), 300, 0)                  # clock
    put(c, S(362, 216, 164, 96), 140, 200)              # reading table
    put(c, S(362, 216, 164, 96), 340, 300)
    put(c, S(146, 228, 92, 108), 520, 260)              # globe
    put(c, S(672, 39, 48, 57), 40, 300)                 # armchairs
    put(c, S(672, 100, 48, 68), 96, 300)
    put(c, S(624, 125, 24, 43), 20, 260)                # lamp
    put(c, S(30, 49, 36, 71), 600, 150)                 # plant
    put(c, S(240, 27, 31, 45), 200, 205)                # books on the table
    put(c, S(296, 75, 33, 21), 410, 305)
    put(c, PEOPLE[0], 120, 250, 'bottom')
    put(c, PEOPLE[1], 300, 400, 'bottom')
    return save(c, 'library-sparks')


def library_feyza():
    """Library B: Feyza's bookshop: tall dark shelves full of glowing books, reading table, armchairs."""
    W, H = 640, 416
    c = Image.new('RGBA', (W, H))
    fill(c, lambda: tile(F_BFLOOR, 1, 4), 0, 96, W, H)
    fill(c, lambda: tile(F_BFLOOR, 1, 1), 0, 0, W, 96)
    p = lambda tx, ty, w, h, x, y: put(c, tile(F_BPROPS, tx, ty, w, h), x, y)
    for x in (32, 128, 448, 544):
        p(1, 3, 3, 2, x - 16, 24)
    p(0, 6, 4, 1, 220, 220)    # long table
    p(0, 6, 4, 1, 220, 320)
    for x in (236, 300, 364):
        p(2, 1, 1, 1, x, 190)
        p(2, 1, 1, 1, x, 290)
    p(5, 0, 1, 2, 40, 250)     # armchair
    p(7, 1, 1, 1, 90, 270)
    p(5, 3, 1, 2, 590, 300)    # plant
    p(2, 2, 1, 1, 20, 350)
    p(6, 3, 1, 1, 300, 210)    # globe
    p(7, 4, 1, 1, 250, 215)    # books
    p(6, 6, 1, 1, 380, 315)
    put(c, PEOPLE[2], 260, 250, 'bottom')
    put(c, PEOPLE[3], 360, 360, 'bottom')
    return save(c, 'library-feyza')


def characters():
    """People: today's characters next to the LPC ones, beside a house door, at the same zoom."""
    W, H = 960, 330
    c = Image.new('RGBA', (W, H))
    fill(c, grass, 0, 0, W, H)
    put(c, house(1), 20, 30)
    put(c, current_person(), 230, 290, 'bottom', scale=2)
    for i, p in enumerate(PEOPLE):
        put(c, p, 300 + i * 56, 290, 'bottom')
    # Close-up, both drawn 4 pixels per art pixel: how much detail each has.
    d = ImageDraw.Draw(c)
    d.rectangle([540, 10, 950, 320], fill=(40, 46, 60, 255))
    put(c, current_person(), 600, 300, 'bottom', scale=4)
    put(c, PEOPLE[1].crop((8, 6, 56, 64)), 780, 300, 'bottom', scale=4)
    d.text((212, 300), 'today', fill=(255, 255, 255, 255))
    d.text((340, 300), 'LPC (new)', fill=(255, 255, 255, 255))
    d.text((560, 20), 'close-up: today (16x32)', fill=(255, 255, 255, 255))
    d.text((730, 20), 'LPC (about 32x48 of art)', fill=(255, 255, 255, 255))
    return save(c, 'characters')



# ---------- round 2: bright packs ----------

PIP = img('pipoya-rpg-32', 'Pipoya RPG Tileset 32x32_x', 'Pipoya RPG Tileset 32x32', '[Base]BaseChip_pipo.png')
PIPMAP = img('pipoya-rpg-32', 'Pipoya RPG Tileset 32x32_x', 'Pipoya RPG Tileset 32x32', 'SampleMap', 'samplemap.png')
LOOMY = img('loomy-environment', 'Environment_assets.png')
SIMPLY = img('simply-cozy', 'Cozy pack_x', 'objects f-6dfa.png')
SIMPLY_T = img('simply-cozy', 'Cozy pack_x', 'tiles f-6e0f.png')
KAWAII = img('kawaii-town', 'kawaii town tileset.png')
DREAMY = img('dreamy-interiors', 'Pixel_Interiors_x', 'Pixel_Interiors', 'Interior.png')
LZ = os.path.join('limezu-modern', 'free', 'Modern tiles_Free', 'Interiors_free', '32x32')
LZ_I = img(LZ, 'Interiors_free_32x32.png')
LZ_R = img(LZ, 'Room_Builder_free_32x32.png')
TOFFEE = img('toffee-cafe', 'CafeItems_x', 'CafeItems', 'free.png')


def P(col, row, w=1, h=1):
    return tile(PIP, col, row, w, h)


def x2(sprite):
    return sprite.resize((sprite.width * 2, sprite.height * 2), Image.NEAREST)


# Pipoya wall rows (two tiles tall) and the door that goes with each.
WALLS = {'timber': 46, 'plaster': 48, 'brick': 50, 'whitebrick': 52, 'wood': 44, 'stone': 56}
ROOFS = {'orange': 1, 'blue': 2, 'red': 3, 'grey': 4, 'thatch': 6}


def phouse(w, roof, wall, roof_rows=3, window=3):
    """A Pipoya house from tiles: roof, eave, two rows of wall, a door and windows."""
    rc, wr = ROOFS[roof], WALLS[wall]
    h = Image.new('RGBA', (w * 32, (roof_rows + 3) * 32))
    for r in range(roof_rows):
        for c in range(w):
            h.alpha_composite(P(rc, 72 + r % 2), (c * 32, r * 32))
    for c in range(w):
        h.alpha_composite(P(rc, 71), (c * 32, roof_rows * 32))
    y = (roof_rows + 1) * 32
    for c in range(w):
        k = 0 if c == 0 else 2 if c == w - 1 else 1
        h.alpha_composite(P(k, wr, 1, 2), (c * 32, y))
    door = w // 2
    h.alpha_composite(P(7, wr, 1, 2), (door * 32, y))
    for c in range(1, w - 1):
        if abs(c - door) >= 2 and c % 2 == door % 2:
            h.alpha_composite(P(window, 74, 1, 2), (c * 32, y - 12))
    return h


def pip_grass():
    return P(0, 0)


def pip_tree():
    return cut(PIP, 0, 32, 64, 96)


def canal(c, y, W, H):
    """A stone embankment (Pipoya stone wall) and Pipoya-blue water below it."""
    for x in range(0, W, 32):
        c.alpha_composite(P(1, 56, 1, 2), (x, y))
    d = ImageDraw.Draw(c)
    d.rectangle([0, y + 64, W, H], fill=(86, 168, 222, 255))
    d.rectangle([0, y + 64, W, y + 72], fill=(62, 130, 190, 255))
    for _ in range(W * (H - y) // 700):
        x, yy = random.randrange(0, W - 12), random.randrange(y + 78, H - 4)
        d.line([x, yy, x + random.choice([6, 8, 12]), yy], fill=(170, 224, 248, 255))
    for x in (90, 610, 880):
        c.alpha_composite(cut(PIP, 96, 226, 32, 29), (x, y + 100 + (x % 40)))   # lily pads


FLOWERS = [(165, 196, 25, 22), (225, 196, 30, 23), (6, 198, 21, 19), (69, 197, 23, 21)]


def scatter_flowers(c, x0, y0, x1, y1, n):
    for _ in range(n):
        put(c, cut(PIP, *random.choice(FLOWERS)), random.randrange(x0, x1), random.randrange(y0, y1))


def town_pipoya():
    """Town A: bright canal plaza: Pipoya houses, a big fountain, a market stall, a canal with a bridge and boats."""
    W, H = 960, 576
    c = Image.new('RGBA', (W, H))
    fill(c, pip_grass, 0, 0, W, H)
    scatter_flowers(c, 0, 0, W, 420, 40)
    for x, w, roof, wall in [(0, 6, 'orange', 'plaster'), (224, 5, 'blue', 'whitebrick'),
                             (576, 5, 'red', 'timber'), (768, 6, 'orange', 'brick')]:
        put(c, phouse(w, roof, wall), x, 0)
    fill(c, lambda: P(2, 36), 160, 192, 800, 448)           # cobbles
    put(c, cut(PIP, 0, 3712, 96, 94), 432, 236)            # fountain
    for x, y in [(400, 230), (530, 230), (400, 330), (530, 330)]:
        put(c, cut(PIP, 225, 3744, 30, 31), x, y)          # flower pots
    put(c, cut(PIP, 131, 3532, 57, 83), 200, 230)           # barrels
    for i, x in enumerate((270, 300, 330)):
        put(c, cut(PIP, [163, 195, 227][i], 3490, 28, 29), x, 300)   # fruit baskets
    put(c, cut(PIP, 2, 3360, 158, 95), 180, 330)            # hay and sacks
    put(c, cut(PIP, 193, 896, 63, 62), 690, 200)            # noticeboard
    for x in (20, 860):
        put(c, pip_tree(), x, 300)
    put(c, cut(LOOMY, 42, 704, 81, 92), 60, 330)            # blossom trees
    put(c, cut(LOOMY, 42, 704, 81, 92), 820, 330)
    canal(c, 448, W, H)
    put(c, cut(PIPMAP, 1664, 1536, 96, 128), 432, 448)      # stone bridge
    put(c, cut(ROWBOAT, 320, 64, 64, 64), 160, 500)
    put(c, cut(BOAT, 640, 128, 128, 128), 640, 450)
    for i, p in enumerate(PEOPLE):
        put(c, p, [400, 600, 330, 490][i], [420, 330, 300, 210][i], 'bottom')
    return save(c, 'town-pipoya')


def town_pastel():
    """Town B: pastel candy town: Simply Cozy's coloured houses (drawn 2x), candy cobbles, blossom trees."""
    W, H = 960, 576
    c = Image.new('RGBA', (W, H))
    g = x2(cut(SIMPLY_T, 18, 18, 12, 12)).resize((32, 32), Image.NEAREST)
    fill(c, lambda: g, 0, 0, W, H)
    cob = x2(cut(KAWAII, 16, 112, 16, 16))
    fill(c, lambda: cob, 96, 220, 864, 470)
    for x, box in [(20, (13, 14, 53, 67)), (210, (191, 13, 50, 68)), (390, (255, 13, 50, 68)),
                   (570, (319, 13, 50, 68)), (760, (77, 29, 70, 52))]:
        put(c, x2(cut(SIMPLY, *box)), x + box[2], 208, 'bottom')
    put(c, cut(PIP, 0, 3712, 96, 94), 432, 290)
    put(c, x2(cut(SIMPLY, 118, 329, 36, 39)), 200, 300)     # well
    for x in (150, 360, 600, 810):
        put(c, x2(cut(SIMPLY, 51, 319, 9, 49)), x, 230)     # lamps
    for x, y, t in [(40, 300, 0), (870, 320, 1), (60, 480, 1), (820, 500, 0)]:
        put(c, cut(LOOMY, *[(42, 704, 81, 92), (371, 700, 60, 92)][t]), x, y)
    put(c, x2(cut(SIMPLY, 48, 421, 48, 75)), 680, 330)
    for i, p in enumerate(PEOPLE):
        put(c, p, [380, 560, 300, 650][i], [300, 300, 430, 420][i], 'bottom')
    return save(c, 'town-pastel')


def town_river():
    """Town C: a riverside lane: Pipoya half-timber houses with mixed roofs, a giant blossom tree, a canal."""
    W, H = 960, 576
    c = Image.new('RGBA', (W, H))
    fill(c, pip_grass, 0, 0, W, H)
    scatter_flowers(c, 0, 200, W, 380, 30)
    for x, w, roof, wall in [(0, 5, 'red', 'timber'), (176, 4, 'thatch', 'wood'), (320, 5, 'blue', 'timber'),
                             (608, 4, 'grey', 'stone'), (752, 7, 'orange', 'timber')]:
        put(c, phouse(w, roof, wall), x, 0)
    fill(c, lambda: P(0, 38), 0, 192, W, 256)               # lane
    put(c, tree('Sakura', 1), 520, 400, 'bottom', scale=1.5)
    for x in (120, 760):
        put(c, bench(), x, 300)
    canal(c, 384, W, H)
    put(c, cut(PIPMAP, 1664, 1536, 96, 128), 200, 384)
    put(c, cut(ROWBOAT, 320, 64, 64, 64), 650, 470)
    put(c, cut(ROWBOAT, 256, 320, 64, 64), 820, 480)
    for i, p in enumerate(PEOPLE):
        put(c, p, [300, 380, 620, 700][i], [250, 330, 260, 340][i], 'bottom')
    return save(c, 'town-river')


def cafe_bakery():
    """Café A: a sunny bakery café: LimeZu's peach walls, honey tiles, red booths, cakes, plants and lamps."""
    W, H = 640, 416
    c = Image.new('RGBA', (W, H))
    wall = cut(LZ_R, 2, 160, 90, 64)
    for x in range(0, W, 90):
        put(c, wall, x, 32)
    d = ImageDraw.Draw(c)
    d.rectangle([0, 0, W, 31], fill=(120, 72, 60, 255))
    fl = cut(LZ_R, 352, 224, 64, 64)
    fill(c, lambda: fl, 0, 96, W, H, size=64)
    Z = lambda x, y, w, h: cut(LZ_I, x, y, w, h)
    put(c, Z(230, 782, 50, 40), 40, 38)                      # windows
    put(c, Z(230, 782, 50, 40), 550, 38)
    put(c, Z(260, 724, 56, 26), 300, 44)                     # painting
    put(c, Z(324, 1516, 54, 20), 130, 34); put(c, Z(324, 1516, 54, 20), 430, 34)   # fairy lights
    put(c, Z(64, 592, 128, 64), 150, 60)                     # bakery shelf
    put(c, Z(204, 594, 42, 62), 290, 60)                     # drinks fridge
    for i in range(3):
        put(c, Z(234, 432, 76, 42), 150 + i * 76, 130)       # counter
    for x, box in [(170, (358, 454, 22, 22)), (210, (392, 454, 18, 20)), (260, (360, 424, 18, 18)),
                   (320, (358, 454, 22, 22)), (360, (0, 1780, 96, 44))]:
        put(c, Z(*box), x, 128 if box[3] < 40 else 118)
    put(c, Z(228, 488, 120, 80), 260, 250)                   # rug
    for x, y in [(40, 220), (40, 320)]:
        put(c, Z(256, 576, 96, 52), x, y)                    # red booths
    for x, y in [(440, 230), (300, 330)]:
        put(c, Z(186, 322, 76, 74), x, y)                    # tables
        put(c, Z(130, 994, 28, 28), x - 26, y + 24)
        put(c, Z(162, 994, 28, 28), x + 76, y + 24)
    put(c, Z(426, 1408, 36, 62), 596, 150); put(c, Z(334, 1426, 36, 62), 10, 140)   # plants
    put(c, Z(386, 1444, 28, 46), 600, 350)
    put(c, Z(416, 1712, 30, 66), 560, 140)                   # lamp
    put(c, PEOPLE[3], 250, 200, 'bottom')
    put(c, PEOPLE[0], 120, 300, 'bottom')
    put(c, PEOPLE[1], 480, 330, 'bottom')
    return save(c, 'cafe-bakery')


def cafe_tearoom():
    """Café B: a country tea room: striped cream walls, gingham tables, oval rugs, plants, a cake counter."""
    W, H = 640, 416
    c = Image.new('RGBA', (W, H))
    for x in range(0, W, 32):
        c.alpha_composite(P(1, 64, 1, 2), (x, 32))
    d = ImageDraw.Draw(c)
    d.rectangle([0, 0, W, 31], fill=(110, 70, 48, 255))
    fill(c, lambda: P(0, 36), 0, 96, W, H)
    D = lambda x, y, w, h: cut(DREAMY, x, y, w, h)
    put(c, D(572, 250, 40, 38), 50, 42); put(c, D(622, 250, 40, 38), 540, 42)       # windows
    put(c, D(501, 377, 36, 25), 300, 50); put(c, D(549, 381, 17, 18), 360, 54)      # painting, clock
    for i in range(5):
        c.alpha_composite(P(5 if i else 4, 88), (140 + i * 32, 110))                  # counter top
    for i in range(5):
        c.alpha_composite(P(0 if i % 2 else 1, 91, 1, 2), (140 + i * 32, 120))        # counter front
    for x, box in [(150, (130, 3904, 29, 20)), (190, (195, 3873, 25, 17)), (230, (226, 3904, 29, 20)),
                   (270, (36, 3841, 26, 18)), (300, (165, 3905, 23, 18))]:
        put(c, cut(PIP, *box), x, 106)
    put(c, D(336, 38, 48, 58), 360, 60)                       # bookshelf
    put(c, D(112, 544, 110, 77), 250, 280)                    # oval rug
    put(c, D(544, 544, 79, 60), 60, 200)
    put(c, D(38, 262, 64, 58), 68, 200)                       # gingham tables
    put(c, D(38, 262, 64, 58), 280, 290)
    put(c, D(195, 329, 45, 39), 470, 220)
    put(c, D(140, 263, 64, 57), 460, 320)
    for x, y, box in [(10, 130, (126, 403, 31, 29)), (600, 130, (166, 403, 29, 29)), (10, 370, (202, 409, 31, 23)),
                      (600, 370, (241, 410, 28, 22)), (430, 120, (432, 424, 19, 24))]:
        put(c, D(*box), x, y)
    put(c, PEOPLE[1], 220, 190, 'bottom')
    put(c, PEOPLE[2], 100, 300, 'bottom')
    put(c, PEOPLE[0], 500, 300, 'bottom')
    return save(c, 'cafe-tearoom')


def cafe_pipoya():
    """Café C: the same Pipoya style as town A: white walls, red curtains, wood counter, round tablecloth tables."""
    W, H = 640, 416
    c = Image.new('RGBA', (W, H))
    for x in range(0, W, 32):
        c.alpha_composite(P(1, 66, 1, 2), (x, 32))
    d = ImageDraw.Draw(c)
    d.rectangle([0, 0, W, 31], fill=(96, 60, 40, 255))
    fill(c, lambda: P(2, 38), 0, 96, W, H)
    for x in (40, 104, 520, 584):
        c.alpha_composite(P(0, 88), (x, 40))                  # curtains
    for x in (72, 552):
        c.alpha_composite(P(3, 74, 1, 2), (x, 36))            # windows
    put(c, P(2, 101), 320, 48)                                 # clock
    for i, col in enumerate([0, 1, 0, 1]):
        c.alpha_composite(P(col, 93, 1, 2), (160 + i * 32, 40))   # shelves
    c.alpha_composite(P(1, 95, 1, 2), (296, 40)); c.alpha_composite(P(3, 95, 1, 2), (328, 40))  # stove, sink
    for i in range(7):
        c.alpha_composite(P(5 if 0 < i < 6 else (4 if i == 0 else 7), 88), (160 + i * 32, 120))
        c.alpha_composite(P(5, 91), (160 + i * 32, 152))
    for x, box in [(170, (130, 3904, 29, 20)), (210, (195, 3873, 25, 17)), (250, (226, 3904, 29, 20)),
                   (290, (4, 3841, 26, 18)), (330, (165, 3905, 23, 18)), (370, (130, 3904, 29, 20))]:
        put(c, cut(PIP, *box), x, 118)
    for x, y, col in [(80, 240, 3), (240, 300, 4), (420, 240, 3), (540, 320, 4), (100, 350, 4)]:
        c.alpha_composite(P(col, 93), (x, y))
        c.alpha_composite(P(3 if col == 3 else 4, 94), (x - 30, y + 6))
        c.alpha_composite(P(3 if col == 3 else 4, 94), (x + 30, y + 6))
        put(c, cut(PIP, 36, 3841, 26, 18), x + 3, y - 4)
    put(c, cut(PIP, 226, 3618, 29, 61), 600, 130); put(c, cut(PIP, 225, 3682, 30, 61), 10, 130)
    put(c, PEOPLE[3], 260, 210, 'bottom')
    put(c, PEOPLE[0], 300, 330, 'bottom')
    put(c, PEOPLE[2], 470, 270, 'bottom')
    return save(c, 'cafe-pipoya')


def toffee_menu():
    """The Toffeecraft café items, which are icon-sized: the drink menu when you order at the counter."""
    W, H = 400, 200
    c = Image.new('RGBA', (W, H), (250, 240, 222, 255))
    for i, box in enumerate([(6, 8, 36, 30), (54, 7, 36, 30), (5, 55, 36, 30), (54, 55, 36, 30), (2, 131, 29, 27), (147, 134, 41, 22)]):
        put(c, x2(cut(TOFFEE, *box)), 20 + (i % 3) * 130, 20 + (i // 3) * 90)
    return save(c, 'cafe-menu')


SECTIONS = [
    ('The town (new, bright)', [
        ('A. Canal plaza (Pipoya)', town_pipoya(), 'Bright greens, white and brick houses with orange, blue and red roofs, a 3-tile fountain on cobbles, a market stall, a noticeboard, a canal with a stone bridge and boats. All one style (Pipoya), the same 32px grid our characters fit.'),
        ('B. Pastel candy town (Simply Cozy + Kawaii)', town_pastel(), 'Pink, mint and sky-blue houses, candy cobbles, a well, lamps and blossom trees. Cutest option, but the houses are drawn 2x and are simpler.'),
        ('C. Riverside lane (Pipoya)', town_river(), 'Half-timber houses with red, thatch, blue, grey and orange roofs along a lane, a giant blossom tree, a canal in front.'),
    ]),
    ('The café (new, bright)', [
        ('A. Sunny bakery café (LimeZu)', cafe_bakery(), 'Peach walls, honey tiles, red booths, a bakery shelf, a drinks fridge, cakes on the counter, fairy lights, plants and a red lamp.'),
        ('B. Country tea room (Dreamy + Pipoya)', cafe_tearoom(), 'Cream striped wallpaper, blue gingham tables, oval rugs, flower planters, cakes and a teapot on the counter.'),
        ('C. Red-and-white café (Pipoya)', cafe_pipoya(), 'White walls, red curtains, a long wood counter with bread, cakes and a teapot, round tablecloth tables with red and purple stools. Matches town A and C exactly.'),
        ('Drink menu icons (Toffeecraft)', toffee_menu(), 'Too small for furniture, but perfect for the drink menu when you order at the counter.'),
    ]),
    ('The library (kept)', [
        ('Sparks & Pixels', library_sparks(), 'The one you liked: red-wood shelves, a grandfather clock, a big globe, reading tables, armchairs and rugs.'),
    ]),
    ('The people (kept)', [
        ('LPC characters', characters(), 'The new characters you liked, next to today\'s for comparison.'),
    ]),
]

with open(os.path.join(OUT, 'board.json'), 'w') as f:
    json.dump(SECTIONS, f)

cards = []
for title, options in SECTIONS:
    cards.append(f'<h2>{title}</h2><div class="row">')
    for name, file, text in options:
        cards.append(f'<figure><img src="{file}" alt="{name}"><figcaption><b>{name}</b><br>{text}</figcaption></figure>')
    cards.append('</div>')
page = f'''<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>Studyverse art options</title>
<style>
body{{background:#1f2430;color:#f3ead8;font:15px/1.45 system-ui,sans-serif;margin:24px}}
h1{{margin:0 0 4px}} h2{{margin:28px 0 10px;border-bottom:2px solid #3a4152;padding-bottom:4px}}
.row{{display:flex;flex-wrap:wrap;gap:18px}}
figure{{margin:0;background:#2a3040;border-radius:10px;padding:10px;max-width:980px}}
img{{image-rendering:pixelated;width:100%;max-width:960px;border-radius:6px;display:block}}
figcaption{{margin-top:8px;color:#d7cdb8}}
</style></head><body><h1>Studyverse: pick a look</h1>
<p>Mockups made from the downloaded packs (not the final layout). Pick one option per area, or mix.</p>
{''.join(cards)}</body></html>'''
with open(os.path.join(OUT, 'index.html'), 'w', encoding='utf-8') as f:
    f.write(page)
print('design board written to', OUT)

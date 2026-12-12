"""Packs the LPC character parts in art-source/lpc into one sheet per base character, for the game.

Output: public/art/lpc/<base>.png (git-ignored: the art is not ours to redistribute).
Each sheet is 896x1024: four bands of 256px, one per layer, top to bottom:
  0 skin  (body, head, eyes, shoes: drawn as is)
  1 legs  (trousers: tinted in the game)
  2 top   (long-sleeved shirt: tinted with the look's top colour)
  3 hair  (tinted with the look's hair colour)
and in each band the idle (128 wide), walk (576) and sit (192) sheets side by side, 64x64 frames,
rows up, left, down, right (the LPC order).
Run: python -I scripts/build-lpc.py
"""
import os

from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'art-source', 'lpc')
OUT = os.path.join(ROOT, 'public', 'art', 'lpc')
ANIMS = [('idle', 0), ('walk', 128), ('sit', 704)]

# Which LPC parts make each of the game's four base characters (same names as src/logic/people.ts).
BASES = {
    'amelia': ('female', 'bob'),
    'alex': ('male', 'plain'),
    'adam': ('male', 'bangsshort'),
    'bob': ('male', 'plain'),
}


def layers(sex, hair):
    m = sex == 'male'
    return [
        [f'body/bodies/{sex}', 'feet/shoes/basic/' + ('male' if m else 'thin'), f'head/heads/human/{sex}', 'eyes/human/adult/default'],
        ['legs/pants/' + ('male' if m else 'thin')],
        [f'torso/clothes/longsleeve/longsleeve/{sex}'],
        [f'hair/{hair}/adult'],
    ]


os.makedirs(OUT, exist_ok=True)
for base, (sex, hair) in BASES.items():
    sheet = Image.new('RGBA', (896, 1024))
    for band, parts in enumerate(layers(sex, hair)):
        for anim, x in ANIMS:
            merged = None
            for part in parts:
                im = Image.open(os.path.join(SRC, *part.split('/'), f'{anim}.png')).convert('RGBA')
                merged = im if merged is None else Image.alpha_composite(merged, im)
            sheet.alpha_composite(merged, (x, band * 256))
    sheet.save(os.path.join(OUT, f'{base}.png'))
    print('wrote', base)

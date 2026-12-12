import { describe, expect, it } from 'vitest';
import { DEFAULT_LOOK, HAIR, isLook, lookName, lpcRamps, PERSON, personFrames, randomLook, recolorLook, tintLayer } from './people';

describe('characters', () => {
  it('accepts real looks and rejects broken or old data', () => {
    expect(isLook(DEFAULT_LOOK.one)).toBe(true);
    expect(isLook(randomLook())).toBe(true);
    expect(isLook(null)).toBe(false);
    expect(isLook({ base: 'amelia', hair: 'pink' })).toBe(false);
    // Looks saved before the switch to modern characters fall back to the default.
    expect(isLook({ style: 'farmer', outfit: 'rose', skin: 'fair' })).toBe(false);
  });

  it('names textures by base and colours', () => {
    expect(lookName({ base: 'bob', hair: 'blonde', top: 'red' })).toBe('bob_blonde_red');
  });

  it('gives the two seats different default looks', () => {
    expect(DEFAULT_LOOK.one.base).not.toBe(DEFAULT_LOOK.two.base);
  });

  it('maps animations onto the sheet rows', () => {
    expect(personFrames('idle', 'right')).toEqual([0, 1, 2, 3, 4, 5]);
    expect(personFrames('idle', 'down')).toEqual([18, 19, 20, 21, 22, 23]);
    expect(personFrames('walk', 'up')).toEqual([30, 31, 32, 33, 34, 35]);
    expect(PERSON.sit).toBe(2 * PERSON.cols);
  });

  it('recolours hair and top only', () => {
    // Bob: a hair pixel, a top pixel, an outline pixel.
    const px = new Uint8ClampedArray([0x5d, 0x58, 0x5f, 255, 0x6c, 0x6e, 0x85, 255, 0x3a, 0x3a, 0x50, 255]);
    recolorLook(px, { base: 'bob', hair: 'blonde', top: 'red' });
    expect([...px.slice(0, 3)]).toEqual([0xe0, 0xb8, 0x66]);
    expect([...px.slice(4, 7)]).toEqual([0xc8, 0x4c, 0x55]);
    expect([...px.slice(8, 11)]).toEqual([0x3a, 0x3a, 0x50]);
  });

  it('keeps the artist colours for "orig"', () => {
    const px = new Uint8ClampedArray([0x5d, 0x58, 0x5f, 255]);
    recolorLook(px, { base: 'bob', hair: 'orig', top: 'orig' });
    expect([...px]).toEqual([0x5d, 0x58, 0x5f, 255]);
  });

  it('tints an LPC layer light to dark and keeps the outline dark', () => {
    // A white, a grey and a near-black outline pixel.
    const px = new Uint8ClampedArray([250, 250, 250, 255, 150, 150, 150, 255, 20, 20, 20, 255]);
    tintLayer(px, HAIR.pink);
    expect([...px.slice(0, 3)]).toEqual([0xf2, 0xa7, 0xc3]);
    expect([...px.slice(4, 7)]).toEqual([0x9e, 0x52, 0x72]);
    expect(px[8]).toBeLessThan(0x9e);
  });

  it('uses the base colours for orig in LPC looks', () => {
    expect(lpcRamps({ base: 'bob', hair: 'orig', top: 'blue' }).hair).toBe(HAIR.black);
  });
});

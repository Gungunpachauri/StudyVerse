import { describe, expect, it } from 'vitest';
import { canBuy, canPlace, CATALOGUE, cleanHome, footprint, MAX_HOME_ITEMS, overlaps, snap, type PlaceArea } from './home';

const area: PlaceArea = { floor: { x: 16, y: 64, w: 368, h: 144 }, wall: { x: 16, y: 2, w: 368, h: 58 } };

describe('buying', () => {
  it('needs enough coins and room in the house', () => {
    expect(canBuy(CATALOGUE.sofa.price, 'sofa', 0)).toBe('ok');
    expect(canBuy(CATALOGUE.sofa.price - 1, 'sofa', 0)).toBe('no-coins');
    expect(canBuy(999, 'stool', MAX_HOME_ITEMS)).toBe('full');
  });

  it('every price is a positive whole number of coins', () => {
    for (const e of Object.values(CATALOGUE)) expect(Number.isInteger(e.price) && e.price > 0).toBe(true);
  });
});

describe('placing', () => {
  it('a standing piece blocks only a band along its base', () => {
    expect(footprint('floor', { x: 100, y: 100, w: 32, h: 32 })).toEqual({ x: 101, y: 121, w: 30, h: 11 });
    expect(footprint('rug', { x: 100, y: 100, w: 64, h: 32 })).toBeNull();
  });

  it('a standing piece needs its base on the floor, clear of other things', () => {
    const chair = { x: 100, y: 100, w: 32, h: 32 };
    expect(canPlace('floor', chair, area, [], [])).toBe(true);
    expect(canPlace('floor', chair, area, [{ x: 110, y: 125, w: 10, h: 10 }], [])).toBe(false);
    // Its top may overlap the wall (tall pieces stand against it), but its base may not.
    expect(canPlace('floor', { x: 100, y: 40, w: 16, h: 40 }, area, [], [])).toBe(true);
    expect(canPlace('floor', { x: 100, y: 20, w: 16, h: 40 }, area, [], [])).toBe(false);
  });

  it('rugs can go under furniture but stay on the floor', () => {
    expect(canPlace('rug', { x: 100, y: 100, w: 64, h: 32 }, area, [{ x: 110, y: 110, w: 20, h: 20 }], [])).toBe(true);
    expect(canPlace('rug', { x: 0, y: 100, w: 64, h: 32 }, area, [], [])).toBe(false);
  });

  it('pictures hang on the wall, not over windows', () => {
    const pic = { x: 40, y: 10, w: 32, h: 16 };
    expect(canPlace('wall', pic, area, [], [])).toBe(true);
    expect(canPlace('wall', pic, area, [], [{ x: 60, y: 8, w: 24, h: 18 }])).toBe(false);
    expect(canPlace('wall', { ...pic, y: 70 }, area, [], [])).toBe(false);
  });

  it('snaps to a 4px grid and detects overlaps', () => {
    expect(snap(13)).toBe(12);
    expect(snap(14)).toBe(16);
    expect(overlaps({ x: 0, y: 0, w: 10, h: 10 }, { x: 10, y: 0, w: 5, h: 5 })).toBe(false);
  });
});

describe('cleanHome', () => {
  it('keeps only valid pieces, from a list or a Firebase object', () => {
    const good = { id: 'abc123', item: 'sofa', x: 10.4, y: 20, placed: true };
    expect(cleanHome([good, { id: 'x', item: 'dragon', x: 0, y: 0, placed: true }, null])).toEqual([{ ...good, x: 10 }]);
    expect(cleanHome({ abc123: good })).toHaveLength(1);
    expect(cleanHome(undefined)).toEqual([]);
  });
});

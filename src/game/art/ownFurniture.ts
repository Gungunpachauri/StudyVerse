import { pen, SL, type Pen } from './draw';

/**
 * Café and library furniture no pack had at our 16px scale, drawn in the Sprout Lands palette. One sheet; the
 * pieces are cut out of it by ROOM_ITEMS like any pack's.
 */
export function drawOwnFurniture(): Pen {
  const p = pen(256, 280);
  const { R, C } = p;
  const o = SL.outline;
  // A wooden counter front: planks over a dark base, a light top edge.
  const counterBody = (x: number, y: number, w: number, h: number) => {
    R(x, y, w, h, o);
    R(x + 1, y + 1, w - 2, 4, SL.woodLight);
    R(x + 1, y + 5, w - 2, h - 9, SL.wood);
    for (let i = x + 8; i < x + w - 2; i += 8) R(i, y + 6, 1, h - 11, SL.woodMid);
    R(x + 1, y + h - 4, w - 2, 3, SL.woodDark);
  };

  // ---- cafeCounter (0,0) 112x44: espresso machine, cups, cash tin and a cake dome on a wooden counter.
  p.at(0, 0, () => {
    counterBody(0, 16, 112, 28);
    // Espresso machine.
    R(6, 0, 26, 17, o);
    R(7, 1, 24, 13, '#c9ccd6');
    R(7, 1, 24, 2, '#eef0f5');
    R(10, 5, 18, 3, '#8a8fa3');
    R(12, 9, 3, 4, o);
    R(23, 9, 3, 4, o);
    R(11, 13, 5, 3, '#f3f2c0');
    R(22, 13, 5, 3, '#f3f2c0');
    R(28, 3, 2, 2, '#d9544f');
    // A stack of cups and a jug.
    for (let i = 0; i < 3; i++) {
      R(37, 11 - i * 3, 8, 4, o);
      R(38, 12 - i * 3, 6, 2, i % 2 ? '#f3e5c2' : '#ffffff');
    }
    R(48, 7, 7, 10, o);
    R(49, 8, 5, 8, '#d9e8ee');
    // Cake under a glass dome.
    R(60, 15, 22, 2, o);
    R(62, 4, 18, 11, o);
    R(63, 5, 16, 10, '#cfe7ef');
    R(65, 9, 12, 6, '#f3e5c2');
    R(65, 9, 12, 2, '#d99a9a');
    R(70, 7, 2, 2, '#d9544f');
    R(64, 5, 3, 2, '#ffffff');
    // Cash tin and a little sign.
    R(88, 6, 18, 11, o);
    R(89, 7, 16, 9, '#7ba6b4');
    R(91, 9, 12, 3, '#d9e8ee');
    R(96, 13, 2, 2, '#eae178');
    // Pastries on a plate at the front.
    R(40, 18, 14, 3, '#ffffff');
    R(42, 16, 4, 3, '#d79e61');
    R(47, 16, 4, 3, '#ba7c54');
  });

  // ---- menuBoard (112,0) 48x30: a chalkboard in a wooden frame.
  p.at(112, 0, () => {
    R(0, 0, 48, 30, o);
    R(1, 1, 46, 28, SL.wood);
    R(3, 3, 42, 24, '#3b4a3f');
    R(6, 6, 18, 2, '#f3f2c0');
    const lines: [number, number, string][] = [[11, 26, '#ffffff'], [15, 20, '#ffffff'], [19, 24, '#ffffff'], [23, 16, '#ffffff']];
    for (const [y, w, c] of lines) {
      R(6, y, w, 1, c);
      R(38, y, 4, 1, '#eae178');
    }
    // A chalk cup.
    R(33, 5, 7, 4, '#d99a9a');
    R(34, 9, 5, 1, '#d99a9a');
  });

  // ---- cafeShelf (160,0) 64x22: a wall shelf of jars and mugs.
  p.at(160, 0, () => {
    R(0, 15, 64, 4, o);
    R(1, 16, 62, 2, SL.woodLight);
    R(6, 19, 2, 3, o);
    R(56, 19, 2, 3, o);
    const jars = ['#d79e61', '#8db15d', '#ba7c54', '#eae178'];
    jars.forEach((c, i) => {
      const x = 3 + i * 9;
      R(x, 4, 8, 11, o);
      R(x + 1, 5, 6, 9, '#d9e8ee');
      R(x + 1, 8, 6, 6, c);
      R(x + 1, 3, 6, 2, SL.woodMid);
    });
    for (let i = 0; i < 3; i++) {
      const x = 40 + i * 8;
      R(x, 9, 7, 6, o);
      R(x + 1, 10, 5, 4, ['#bd757e', '#7ba6b4', '#f3f2c0'][i]);
      R(x + 6, 11, 2, 2, o);
    }
  });

  // ---- bunting (0,48) 96x12: a string of little flags.
  p.at(0, 48, () => {
    const colours = ['#d97f8a', '#eae178', '#7ba6b4', '#8db15d', '#f3f2c0'];
    for (let x = 0; x < 96; x++) R(x, Math.round(1 + Math.sin((x / 95) * Math.PI) * 3), 1, 1, o);
    for (let i = 0; i < 8; i++) {
      const x = 4 + i * 11;
      const y = Math.round(2 + Math.sin(((x + 4) / 95) * Math.PI) * 3);
      for (let r = 0; r < 6; r++) R(x + r / 2, y + r, 8 - r, 1, r === 0 ? o : colours[i % colours.length]);
      R(x + 3, y + 5, 2, 1, o);
    }
  });

  // ---- ladder (160,48) 14x48: a rolling library ladder.
  p.at(160, 48, () => {
    R(1, 0, 3, 48, o);
    R(10, 0, 3, 48, o);
    R(2, 0, 1, 47, SL.woodLight);
    R(11, 0, 1, 47, SL.woodLight);
    for (let y = 4; y < 46; y += 7) {
      R(3, y, 8, 2, o);
      R(3, y, 8, 1, SL.wood);
    }
  });

  // ---- coffeeSacks (176,48) 26x20: two burlap sacks of beans.
  p.at(176, 48, () => {
    for (const [x, h] of [[0, 18], [12, 16]] as const) {
      R(x, 20 - h, 14, h, o);
      R(x + 1, 21 - h, 12, h - 2, '#c9a77c');
      R(x + 2, 21 - h, 10, 2, '#5c3d2e');
      R(x + 4, 26 - h, 6, 3, '#a8845c');
    }
  });

  // ---- bookPile (204,66) 16x14.
  p.at(204, 66, () => {
    ['#7ba6b4', '#d79e61', '#bd757e'].forEach((c, i) => {
      R(1 + (i % 2), 9 - i * 4, 14 - (i % 2) * 2, 5, o);
      R(2 + (i % 2), 10 - i * 4, 12 - (i % 2) * 2, 3, c);
    });
  });

  // ---- pastryCase (0,64) 40x30: a glass case of cakes and buns.
  p.at(0, 64, () => {
    R(0, 0, 40, 30, o);
    R(1, 1, 38, 18, '#d6ecf2');
    R(1, 1, 38, 2, '#ffffff');
    R(1, 10, 38, 1, o);
    const treats = ['#d79e61', '#d99a9a', '#ba7c54', '#eae178'];
    for (let i = 0; i < 4; i++) {
      R(3 + i * 9, 5, 7, 4, treats[i]);
      R(3 + i * 9, 13, 7, 4, treats[(i + 2) % 4]);
      R(4 + i * 9, 5, 2, 1, '#ffffff');
    }
    R(1, 19, 38, 10, SL.wood);
    R(1, 19, 38, 2, SL.woodLight);
    R(1, 26, 38, 3, SL.woodDark);
  });

  // ---- The red-wood library set (row 128 down).
  const RW = { dark: '#5e2426', mid: '#8a3530', light: '#b04f3c', hi: '#cf6e4c', gold: '#e8b84a', goldDark: '#b5832f' };
  const BOOKS = ['#3f5f9c', '#d6a03c', '#4f8a5c', '#c25a3f', '#e8d7a8', '#6d4a8a', '#2f7a7a', '#d97f8a'];
  /** A red bookcase: gold-topped frame, three shelves of books, a drawer base. `odd` varies the shelves. */
  const redCase = (x0: number, odd: boolean) =>
    p.at(x0, 128, () => {
      R(0, 0, 32, 48, o);
      R(1, 1, 30, 46, RW.mid);
      R(1, 1, 30, 3, RW.gold);
      R(1, 4, 30, 1, RW.goldDark);
      R(2, 5, 28, 31, RW.dark);
      for (let shelf = 0; shelf < 3; shelf++) {
        const y = 6 + shelf * 10;
        R(2, y + 9, 28, 1, RW.light);
        let x = 3;
        let k = shelf * 5 + (odd ? 3 : 0);
        while (x < 29) {
          // Every few books: a gap with a lying stack, a scroll or a little pot (on the odd case).
          if (odd && k % 7 === 3 && x < 23) {
            R(x, y + 6, 7, 3, BOOKS[(k + 2) % 8]);
            R(x + 1, y + 4, 5, 2, BOOKS[(k + 5) % 8]);
            x += 8;
            k++;
            continue;
          }
          if (!odd && k % 9 === 4 && x < 24) {
            R(x, y + 5, 6, 3, '#f3e5c2');
            R(x, y + 5, 1, 3, '#d8c08a');
            R(x + 5, y + 5, 1, 3, '#d8c08a');
            x += 7;
            k++;
            continue;
          }
          const w = 2 + ((k * 7) % 2);
          const h = 6 + ((k * 5) % 3);
          if (x + w > 29) break;
          R(x, y + 9 - h, w, h, BOOKS[k % 8]);
          R(x, y + 9 - h + 2, w, 1, 'rgba(255,255,255,0.35)');
          x += w + ((k % 5) === 4 ? 1 : 0);
          k++;
        }
      }
      // Drawer base with gold knobs.
      R(1, 36, 30, 11, RW.light);
      R(1, 36, 30, 1, RW.hi);
      R(2, 38, 13, 8, RW.mid);
      R(17, 38, 13, 8, RW.mid);
      R(8, 41, 2, 2, RW.gold);
      R(23, 41, 2, 2, RW.gold);
    });
  redCase(0, false);
  redCase(32, true);

  // ---- grandClock (64,128) 20x50.
  p.at(64, 128, () => {
    R(3, 0, 14, 4, o);
    R(4, 1, 12, 3, RW.light);
    R(1, 4, 18, 17, o);
    R(2, 5, 16, 15, RW.mid);
    C(10, 12, 6, o);
    C(10, 12, 5, '#f3ead0');
    R(10, 8, 1, 5, o);
    R(10, 12, 4, 1, o);
    R(10, 6, 1, 1, RW.goldDark);
    R(4, 12, 1, 1, RW.goldDark);
    R(16, 12, 1, 1, RW.goldDark);
    R(3, 21, 14, 23, o);
    R(4, 21, 12, 22, RW.mid);
    R(6, 24, 8, 16, '#3a1c1e');
    R(9, 24, 2, 11, RW.goldDark);
    C(10, 36, 3, RW.gold);
    R(6, 24, 1, 16, 'rgba(255,255,255,0.2)');
    R(1, 43, 18, 7, o);
    R(2, 44, 16, 5, RW.light);
    R(2, 44, 16, 1, RW.gold);
  });

  // ---- bigGlobe (88,128) 32x34: a globe on a wooden stand with a gold ring.
  p.at(88, 128, () => {
    R(6, 22, 20, 4, o);
    R(7, 23, 18, 2, RW.light);
    R(8, 26, 3, 7, o);
    R(21, 26, 3, 7, o);
    R(14, 26, 4, 6, o);
    R(5, 31, 22, 3, o);
    R(6, 32, 20, 1, RW.mid);
    C(16, 13, 12, o);
    C(16, 13, 11, '#3f7fb4');
    // Continents.
    R(9, 6, 6, 4, '#7bb35d');
    R(8, 10, 5, 5, '#7bb35d');
    R(18, 9, 7, 5, '#7bb35d');
    R(20, 14, 4, 6, '#7bb35d');
    R(11, 17, 4, 3, '#c9a77c');
    R(9, 4, 4, 2, 'rgba(255,255,255,0.45)');
    // The brass meridian.
    for (let a = -Math.PI * 0.9; a < Math.PI * 0.9; a += 0.08) R(16 + Math.round(Math.sin(a) * 13), 13 - Math.round(Math.cos(a) * 13), 1, 1, RW.gold);
  });

  // ---- blueArmchair (120,128) 24x26: blue velvet in a gold frame, facing front.
  p.at(120, 128, () => {
    const b = { dark: '#25406e', mid: '#355a94', light: '#5a83c0' };
    R(3, 0, 18, 15, o);
    R(4, 1, 16, 13, RW.gold);
    R(5, 2, 14, 11, b.mid);
    R(8, 4, 8, 6, b.light);
    R(11, 6, 2, 2, RW.gold);
    // Arms.
    R(0, 9, 6, 13, o);
    R(18, 9, 6, 13, o);
    R(1, 10, 4, 11, RW.gold);
    R(19, 10, 4, 11, RW.gold);
    R(1, 10, 4, 3, b.light);
    R(19, 10, 4, 3, b.light);
    // Seat and front.
    R(5, 13, 14, 6, o);
    R(6, 14, 12, 4, b.light);
    R(4, 18, 16, 5, o);
    R(5, 19, 14, 3, b.dark);
    R(5, 19, 14, 1, RW.goldDark);
    R(2, 22, 3, 4, o);
    R(19, 22, 3, 4, o);
    R(3, 22, 1, 3, RW.goldDark);
    R(20, 22, 1, 3, RW.goldDark);
  });

  // ---- redRug (144,128) 72x44: a red rug with a gold border and a pattern down the middle.
  p.at(144, 128, () => {
    R(0, 0, 72, 44, '#6b2626');
    R(1, 1, 70, 42, '#a83a30');
    R(3, 3, 66, 38, RW.gold);
    R(5, 5, 62, 34, '#a83a30');
    R(8, 8, 56, 28, '#8a2e2a');
    R(10, 10, 52, 24, '#a83a30');
    for (let i = 0; i < 4; i++) {
      const cx = 18 + i * 12;
      for (let d = 0; d < 5; d++) {
        R(cx - d, 22 - 5 + d, 1, 1, RW.gold);
        R(cx + d, 22 - 5 + d, 1, 1, RW.gold);
        R(cx - d, 22 + 5 - d, 1, 1, RW.gold);
        R(cx + d, 22 + 5 - d, 1, 1, RW.gold);
      }
    }
    for (const [x, y] of [[2, 2], [67, 2], [2, 39], [67, 39]]) R(x, y, 3, 3, '#f3d68a');
    // Fringe.
    for (let x = 2; x < 70; x += 3) {
      R(x, 0, 1, 1, '#f3e5c2');
      R(x, 43, 1, 1, '#f3e5c2');
    }
  });

  // ---- readingLamp (216,128) 16x30: a brass floor lamp with a cream shade.
  p.at(216, 128, () => {
    R(2, 0, 12, 9, o);
    R(3, 1, 10, 7, '#f3e5c2');
    R(3, 6, 10, 2, '#e0c98f');
    R(7, 9, 2, 17, o);
    R(7, 9, 1, 17, RW.gold);
    R(3, 26, 10, 4, o);
    R(4, 27, 8, 2, RW.goldDark);
  });

  // ---- The café set (row 176 down).
  // bistroTable (0,176) 26x28: a round marble top with a cup and a slice of cake, on one iron leg. bistroTableStudy
  // (0,208) is the same table with a laptop and a cup.
  const bistro = (y0: number, study: boolean) =>
  p.at(0, y0, () => {
    C(13, 7, 7, o);
    R(1, 4, 24, 7, o);
    R(2, 3, 22, 8, '#f4efe6');
    R(4, 2, 18, 1, '#f4efe6');
    R(2, 9, 22, 2, '#d9d2c4');
    R(3, 1, 20, 1, o);
    R(1, 3, 1, 1, o);
    R(24, 3, 1, 1, o);
    if (study) {
      // An open laptop and a mug.
      R(4, 0, 12, 6, o);
      R(5, 1, 10, 4, '#9bd4c3');
      R(5, 1, 10, 1, '#d6f1cd');
      R(3, 6, 14, 3, o);
      R(4, 6, 12, 2, '#c9ccd6');
      R(18, 4, 4, 4, o);
      R(19, 5, 2, 2, '#bd757e');
      R(22, 5, 1, 2, o);
    } else {
      // Cup and saucer, cake on a plate.
      R(5, 4, 6, 3, '#ffffff');
      R(6, 3, 4, 2, '#bd757e');
      R(7, 3, 2, 1, '#6b4a3a');
      R(15, 5, 7, 2, '#ffffff');
      R(16, 3, 5, 3, '#f3e5c2');
      R(16, 3, 5, 1, '#d99a9a');
      R(18, 2, 1, 1, '#d9544f');
    }
    R(12, 11, 2, 13, o);
    R(12, 11, 1, 13, '#5b5160');
    R(6, 24, 14, 3, o);
    R(7, 25, 12, 1, '#5b5160');
  });
  bistro(176, false);
  bistro(208, true);
  // laptop (26,208) 14x10.
  p.at(26, 208, () => {
    R(1, 0, 12, 7, o);
    R(2, 1, 10, 5, '#9bd4c3');
    R(2, 1, 10, 1, '#d6f1cd');
    R(4, 3, 5, 1, '#7ba6b4');
    R(0, 7, 14, 3, o);
    R(1, 7, 12, 2, '#c9ccd6');
  });
  // notebooks (40,208) 12x9: two notebooks and a pencil.
  p.at(40, 208, () => {
    R(0, 2, 8, 7, o);
    R(1, 3, 6, 5, '#7ba6b4');
    R(4, 0, 8, 7, o);
    R(5, 1, 6, 5, '#f3e5c2');
    R(6, 2, 4, 1, '#c9b48a');
    R(6, 4, 4, 1, '#c9b48a');
    R(3, 8, 8, 1, '#eae178');
  });
  // hangingPlant (26,176) 14x24: a pot on a cord, with trailing leaves.
  p.at(26, 176, () => {
    R(6, 0, 1, 8, o);
    R(3, 7, 8, 1, o);
    R(2, 8, 10, 6, o);
    R(3, 9, 8, 4, '#c96f5d');
    R(3, 9, 8, 1, '#e08a6e');
    for (const [x, y, h] of [[1, 9, 12], [4, 11, 9], [9, 10, 13], [12, 9, 8]] as const) {
      R(x, y, 1, h, SL.leafDark);
      for (let k = y + 1; k < y + h; k += 3) R(x + (k % 2 ? 1 : -1), k, 2, 2, k % 6 < 3 ? SL.leaf : SL.leafLight);
    }
  });
  // flowerBox (40,176) 28x10: a window box of flowers.
  p.at(40, 176, () => {
    R(0, 4, 28, 6, o);
    R(1, 5, 26, 4, '#8a5a36');
    R(1, 5, 26, 1, '#b07a4a');
    const fl = ['#d97f8a', '#eae178', '#ffffff', '#9a7fd1'];
    for (let i = 0; i < 8; i++) {
      R(2 + i * 3, 2, 2, 3, SL.leaf);
      R(2 + i * 3, i % 2 ? 0 : 1, 2, 2, fl[i % 4]);
    }
  });
  // cafeSign (86,176) 40x14: a painted "CAFE" sign with a little cup.
  p.at(86, 176, () => {
    R(0, 0, 40, 14, o);
    R(1, 1, 38, 12, '#4f8a5c');
    R(2, 2, 36, 10, '#5f9e6b');
    const ink = '#f3f2c0';
    // C
    R(4, 4, 5, 1, ink); R(4, 4, 1, 6, ink); R(4, 9, 5, 1, ink);
    // A
    R(10, 4, 1, 6, ink); R(14, 4, 1, 6, ink); R(10, 4, 5, 1, ink); R(10, 7, 5, 1, ink);
    // F
    R(16, 4, 1, 6, ink); R(16, 4, 5, 1, ink); R(16, 7, 4, 1, ink);
    // E
    R(22, 4, 1, 6, ink); R(22, 4, 5, 1, ink); R(22, 7, 4, 1, ink); R(22, 9, 5, 1, ink);
    // A cup.
    R(29, 6, 6, 4, ink); R(35, 7, 1, 2, ink); R(30, 4, 1, 1, ink); R(32, 3, 1, 1, ink);
  });

  // ---- carrel (0,240) 32x36: a study nook against the wall, a desk between two frosted partitions, a lamp.
  p.at(0, 240, () => {
    const glass = '#d6ecef';
    R(0, 0, 32, 4, o); // the top rail
    R(1, 1, 30, 2, SL.woodLight);
    R(0, 0, 3, 36, o); // the partitions, seen end-on
    R(29, 0, 3, 36, o);
    R(1, 4, 1, 22, glass);
    R(30, 4, 1, 22, glass);
    R(3, 3, 26, 18, '#e9f1ea'); // the back panel
    R(3, 3, 26, 1, '#ffffff');
    R(5, 8, 10, 6, '#f3e5c2'); // a pinned timetable and a note
    R(6, 9, 8, 1, '#90a4c8');
    R(6, 11, 6, 1, '#90a4c8');
    R(18, 9, 6, 6, '#eae178');
    R(3, 21, 26, 11, o); // the desk
    R(3, 21, 26, 7, '#e4cc9e');
    R(3, 21, 26, 1, '#f3e2bd');
    R(3, 28, 26, 3, '#c9ab7c');
    R(22, 13, 1, 9, o); // the lamp
    R(20, 12, 6, 3, o);
    R(21, 13, 4, 1, SL.gold);
    R(6, 22, 9, 5, o); // an open book
    R(7, 23, 3, 3, '#ffffff');
    R(11, 23, 3, 3, '#f6f2e6');
  });
  // ---- boothBench (32,240) 36x24: a café booth's high-backed red bench, facing you.
  p.at(32, 240, () => {
    const red = '#c45c5c';
    const redL = '#d97a72';
    R(0, 0, 36, 24, o);
    R(1, 1, 34, 3, SL.woodMid); // the wooden frame top
    R(1, 4, 34, 9, red); // the back cushion, two buttoned panels
    R(1, 4, 34, 1, redL);
    R(17, 4, 2, 9, '#a84a4e');
    R(9, 8, 1, 1, '#8e3a40');
    R(27, 8, 1, 1, '#8e3a40');
    R(1, 13, 34, 4, redL); // the seat
    R(1, 17, 34, 1, o);
    R(1, 18, 34, 5, SL.woodMid); // the seat front
    R(1, 18, 34, 1, SL.woodLight);
  });
  // ---- boothBenchBack (68,240) 36x16: the bench facing it, seen from behind (seat, then its back towards you).
  p.at(68, 240, () => {
    const red = '#c45c5c';
    R(0, 0, 36, 16, o);
    R(1, 1, 34, 4, '#d97a72'); // the seat
    R(1, 5, 34, 1, o);
    R(1, 6, 34, 6, red); // the back cushion
    R(17, 6, 2, 6, '#a84a4e');
    R(1, 12, 34, 3, SL.woodMid); // the wooden back
    R(1, 12, 34, 1, SL.woodLight);
  });
  // ---- boothTable (104,240) 36x20: the booth's wooden table, with two mugs.
  p.at(104, 240, () => {
    R(2, 0, 32, 14, o);
    R(3, 1, 30, 10, SL.woodLight);
    R(3, 1, 30, 1, '#f0d4a6');
    R(3, 11, 30, 2, SL.woodMid);
    R(16, 14, 4, 6, o);
    R(17, 14, 2, 5, SL.woodMid);
    for (const x of [7, 24]) {
      R(x, 3, 5, 5, o);
      R(x + 1, 4, 3, 3, '#ffffff');
      R(x + 1, 4, 3, 1, '#8a5a36');
    }
  });
  // ---- studyBoard (140,240) 80x28: the Study Hub's big planning board, chalk columns for the week's group sessions.
  p.at(140, 240, () => {
    R(0, 0, 80, 28, o);
    R(1, 1, 78, 26, SL.woodMid);
    R(3, 3, 74, 20, '#3f5a48');
    R(3, 3, 74, 1, '#4f6e58');
    const chalk = '#e8efe0';
    R(6, 6, 18, 1, chalk);
    for (let c = 0; c < 4; c++) {
      R(6 + c * 18, 10, 1, 11, '#6f8a76');
      R(8 + c * 18, 11, 10 - (c % 2) * 3, 1, chalk);
      R(8 + c * 18, 14, 7 + (c % 3), 1, chalk);
      if (c % 2 === 0) R(8 + c * 18, 17, 9, 1, '#eae178');
    }
    R(60, 5, 3, 3, '#d97f8a');
    R(66, 6, 8, 1, chalk);
    R(2, 23, 76, 3, SL.woodLight); // the chalk tray
    R(10, 23, 4, 1, '#ffffff');
    R(18, 23, 3, 1, '#eae178');
  });
  // ---- waterCooler (220,240) 12x30: a water cooler with a blue bottle.
  p.at(220, 240, () => {
    R(2, 0, 8, 11, o);
    R(3, 1, 6, 9, '#9fd0e6');
    R(4, 2, 1, 6, '#d6eef7');
    R(0, 11, 12, 19, o);
    R(1, 12, 10, 17, '#eef0f5');
    R(1, 12, 10, 1, '#ffffff');
    R(3, 15, 2, 2, '#5f9fb3');
    R(7, 15, 2, 2, '#d9544f');
    R(2, 19, 8, 1, '#c9ccd6');
    R(1, 26, 10, 3, '#c9ccd6');
  });
  // ---- nookStool (232,240) 16x12: a round stool with a sage cushion, for the study nooks.
  p.at(232, 240, () => {
    R(1, 0, 14, 7, o);
    R(2, 1, 12, 5, '#9fc49a');
    R(3, 1, 10, 1, '#c6e0bf');
    R(2, 5, 12, 1, '#6f9a5f');
    R(3, 7, 2, 5, o);
    R(11, 7, 2, 5, o);
    R(4, 7, 8, 2, o);
    R(5, 7, 6, 1, SL.woodMid);
  });
  return p;
}

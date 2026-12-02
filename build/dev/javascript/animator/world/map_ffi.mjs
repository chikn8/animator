// Extension (WORLD lane): the Minefinity world, built once at import.
//
// The grid is a Uint8Array of block ids (0 = air), plus a parallel array of floor
// zones and one of named regions. Every wall texture is a precomputed 16 x 16 table
// of [r, g, b] arrays (Gleam tuples), and every floor zone a 32 x 32 table spanning
// 4 x 4 cells, so block_at, texel and floor_color are each a bounds check and an
// array read. Everything is deterministic: noise comes from integer hashing.

import { toList } from "../gleam.mjs";

export const W = 64;
export const H = 64;

// ── Hashing and noise ────────────────────────────────────────────────────────

function hash(a, b, c) {
  let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263) ^ Math.imul(c | 0, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) & 255;
}

// Smooth value noise in 0..255 that tiles with period `size` texels.
function vnoise(seed, x, y, cell, size) {
  const n = size / cell;
  const gx = Math.floor(x / cell), gy = Math.floor(y / cell);
  const fx = (x - gx * cell) / cell, fy = (y - gy * cell) / cell;
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const at = (i, j) => hash(((i % n) + n) % n, ((j % n) + n) % n, seed);
  const a = at(gx, gy), b = at(gx + 1, gy), c = at(gx, gy + 1), d = at(gx + 1, gy + 1);
  return (a + (b - a) * sx) * (1 - sy) + (c + (d - c) * sx) * sy;
}

const clamp = (v) => (v < 0 ? 0 : v > 255 ? 255 : v | 0);
const rgb = (r, g, b) => [clamp(r), clamp(g), clamp(b)];
const mix = (p, q, t) => rgb(p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t);
const shade = (c, d) => rgb(c[0] + d, c[1] + d, c[2] + d);

// ── Wall textures (16 x 16) ──────────────────────────────────────────────────

const T = 16;

function makeTexture(id, f) {
  const out = new Array(T * T);
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) out[y * T + x] = f(x, y, hash(x, y, id * 97 + 13));
  return out;
}

// Mossy cobble and floor cobble: a tiling jittered-Voronoi stone pattern.
function voronoi(seed, x, y, size, count) {
  let d1 = 1e9, d2 = 1e9, best = 0;
  for (let i = 0; i < count; i++) {
    const px = (hash(i, 1, seed) / 256) * size, py = (hash(i, 2, seed) / 256) * size;
    for (let ox = -size; ox <= size; ox += size)
      for (let oy = -size; oy <= size; oy += size) {
        const dx = x + 0.5 - (px + ox), dy = y + 0.5 - (py + oy);
        const d = Math.sqrt(dx * dx + dy * dy);
        if (d < d1) { d2 = d1; d1 = d; best = i; } else if (d < d2) d2 = d;
      }
  }
  return { cell: best, edge: d2 - d1 };
}

// Cracks for lava rock: a few deterministic random walks across the tile.
const lavaCracks = (() => {
  const m = new Uint8Array(T * T);
  for (let w = 0; w < 5; w++) {
    let x = hash(w, 3, 61) & 15, y = hash(w, 4, 61) & 15;
    for (let s = 0; s < 16; s++) {
      m[(y & 15) * T + (x & 15)] = 2;
      const r = hash(w, s, 62) & 3;
      if (r === 0) x++; else if (r === 1) y++; else { x++; y += w & 1 ? 1 : -1; }
    }
  }
  const out = new Uint8Array(m);
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    if (m[y * T + x]) continue;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]])
      if (m[((y + dy) & 15) * T + ((x + dx) & 15)] === 2) out[y * T + x] = 1;
  }
  return out;
})();

const BOOKS = [[150, 40, 42], [44, 78, 150], [52, 118, 62], [176, 140, 52], [112, 52, 124], [190, 110, 40], [70, 64, 60], [30, 110, 120]];

const TEX = [];
TEX[0] = makeTexture(0, () => [0, 0, 0]);

// 1 stone bricks: 4 courses of 8-wide bricks, staggered, with mortar.
TEX[1] = makeTexture(1, (x, y, n) => {
  const course = y >> 2;
  const bx = (x + (course & 1) * 4) & 15;
  if ((y & 3) === 3 || (bx & 7) === 7) return rgb(72 + (n & 7), 70 + (n & 7), 70 + (n & 7));
  const brick = hash(course, bx >> 3, 5);
  let v = 112 + (brick % 28) + ((n & 15) - 8);
  if ((y & 3) === 0) v += 14;
  if ((bx & 7) === 6) v -= 10;
  return rgb(v - 4, v - 2, v + 4);
});

// 2 mossy cobble: rounded stones with dark seams and moss creeping from the top.
TEX[2] = makeTexture(2, (x, y, n) => {
  const { cell, edge } = voronoi(21, x, y, T, 8);
  if (edge < 0.9) return rgb(48, 50, 46);
  const g = 96 + (hash(cell, 9, 22) % 40) + ((n & 15) - 8);
  let c = rgb(g, g, g - 4);
  if (edge < 1.6) c = shade(c, -14);
  const moss = vnoise(23, x, y, 4, T) + (16 - y) * 5;
  if (moss > 205) c = mix(c, rgb(64 + (n & 15), 112 + (n & 31), 44), 0.85);
  return c;
});

// 3 wood planks: 4 planks, grain stripes, dark seams and staggered joints.
TEX[3] = makeTexture(3, (x, y, n) => {
  const plank = y >> 2;
  if ((y & 3) === 3) return rgb(74, 46, 26);
  if (x === (hash(plank, 1, 31) & 15)) return rgb(88, 56, 32);
  const base = 150 + (hash(plank, 2, 32) % 30);
  const grain = (hash(x >> 1, y, 33) & 31) - 16 + (((x + plank * 3) % 5 === 0) ? -14 : 0);
  return rgb(base + grain, base * 0.68 + grain * 0.7, base * 0.38 + grain * 0.4);
});

// 4 hedge leaves: dense noisy green with dark holes and sunlit tips.
TEX[4] = makeTexture(4, (x, y, n) => {
  const clump = vnoise(41, x, y, 4, T);
  if (n < 34) return rgb(22, 54, 22);
  if (n > 228) return rgb(118, 176, 72);
  const t = clump / 255;
  return rgb(38 + t * 34 + (n & 7), 86 + t * 48 + (n & 15), 32 + t * 18);
});

// 5 glowing crystal: deep violet facets shading into bright cyan, with sparkles.
TEX[5] = makeTexture(5, (x, y, n) => {
  const f = vnoise(51, x, y, 4, T) / 255;
  const facet = ((x + 2 * y + (hash(x >> 2, y >> 2, 52) & 3)) % 9 === 0);
  let c = mix(rgb(58, 26, 120), rgb(96, 232, 255), f * f);
  if (facet) c = mix(c, rgb(235, 250, 255), 0.6);
  if (n > 249) c = rgb(255, 255, 255);
  if (((x - y + 32) % 13) === 0) c = mix(c, rgb(255, 120, 240), 0.5);
  return c;
});

// 6 lava rock: dark basalt split by glowing cracks.
TEX[6] = makeTexture(6, (x, y, n) => {
  const k = lavaCracks[y * T + x];
  if (k === 2) return n & 1 ? rgb(255, 214, 90) : rgb(255, 160, 40);
  if (k === 1) return rgb(170 + (n & 31), 58, 18);
  const v = 34 + (vnoise(63, x, y, 4, T) >> 4) + (n & 7);
  return rgb(v + 8, v, v - 2);
});

// 7 bookshelf: plank frame, two shelves of varied book spines.
TEX[7] = makeTexture(7, (x, y, n) => {
  if (y === 0 || y === 15 || y === 7 || y === 8) {
    const v = y === 8 || y === 15 ? -22 : 0;
    return rgb(150 + v + (n & 15), 102 + v, 58 + v);
  }
  if (x === 0 || x === 15) return rgb(118, 78, 42);
  const shelf = y < 7 ? 0 : 1;
  const top = shelf === 0 ? 1 : 9;
  // Walk books left to right: widths 1 or 2, each with its own color and height.
  let bx = 1, book = 0;
  while (bx <= 14) {
    const w = 1 + (hash(book, shelf, 71) & 1);
    if (x < bx + w) break;
    bx += w;
    book++;
  }
  const h = hash(book, shelf, 72);
  const gap = h % 3; // empty rows above a short book
  if (y < top + gap) return rgb(38, 24, 14);
  const col = BOOKS[h % BOOKS.length];
  let c = rgb(col[0], col[1], col[2]);
  if (x === bx) c = shade(c, 22);
  if (y === top + gap + 1 && (h & 8)) c = rgb(220, 190, 90); // a gilt band
  return shade(c, (n & 15) - 8);
});

// 8 gold block: beveled, with a diagonal shine.
TEX[8] = makeTexture(8, (x, y, n) => {
  if (x === 0 || y === 0) return rgb(255, 240, 150);
  if (x === 15 || y === 15) return rgb(168, 116, 24);
  let c = rgb(232 + (n & 15) - 8, 182 + (n & 15) - 8, 50);
  const d = (x + y) & 15;
  if (d === 5 || d === 6) c = mix(c, rgb(255, 252, 210), 0.65);
  if ((x === 3 || x === 12 || y === 3 || y === 12) && x > 2 && x < 13 && y > 2 && y < 13) c = shade(c, -26);
  return c;
});

// 9 obsidian glass: near-black purple with specks and a glassy glint.
TEX[9] = makeTexture(9, (x, y, n) => {
  let c = rgb(18 + (n & 7), 10 + (n & 3), 30 + (n & 15));
  const swirl = vnoise(91, x, y, 8, T);
  if (swirl > 170) c = mix(c, rgb(70, 36, 110), (swirl - 170) / 120);
  if (n > 238) c = rgb(150, 100, 220);
  if (Math.abs(x - y) <= 1 && x > 2 && x < 9) c = mix(c, rgb(200, 180, 255), 0.55);
  if (Math.abs(x - y + 3) === 0 && x > 9 && x < 14) c = mix(c, rgb(200, 180, 255), 0.35);
  return c;
});

// 10 tree bark: vertical ridges and crevices.
TEX[10] = makeTexture(10, (x, y, n) => {
  const ridge = hash(x, 0, 101);
  const crevice = hash(x, (y + (ridge & 7)) >> 2, 102) < 70;
  const v = (ridge & 31) - 16 + (n & 7);
  if (crevice) return rgb(52 + v / 3, 36 + v / 4, 22);
  return rgb(104 + v, 72 + v * 0.7, 44 + v * 0.4);
});

// 11 marble pillar: fluted white shaft with veins, capital and base bands.
TEX[11] = makeTexture(11, (x, y, n) => {
  if (y <= 1 || y >= 14) return rgb(238 - (n & 7), 234 - (n & 7), 222);
  if (y === 2 || y === 13) return rgb(160, 156, 150);
  let c = (x & 3) === 0 ? rgb(184, 182, 180) : (x & 3) === 1 ? rgb(244, 242, 236) : rgb(226, 224, 218);
  const vein = vnoise(111, x, y, 4, T);
  if (Math.abs(vein - 128) < 9) c = mix(c, rgb(150, 150, 168), 0.6);
  return shade(c, (n & 7) - 4);
});

// 12 sandstone: warm layered stone with a carved top band.
TEX[12] = makeTexture(12, (x, y, n) => {
  if (y <= 2) {
    const carved = ((x + 1) & 3) === 0 || y === 1 && (x & 3) === 2;
    return carved ? rgb(170, 136, 82) : rgb(206, 176, 116);
  }
  if (y === 3 || y === 15) return rgb(162, 128, 78);
  const layer = (hash(y, 0, 121) & 15) - 8;
  return rgb(216 + layer + (n & 7), 190 + layer + (n & 7), 132 + layer);
});

// 13 lantern block: glowing panes in a dark iron frame.
TEX[13] = makeTexture(13, (x, y, n) => {
  if (x === 0 || x === 15 || y === 0 || y === 15 || x === 7 || x === 8 || y === 7 || y === 8)
    return rgb(56 + (n & 7), 42, 30);
  const dx = (x < 8 ? x - 3.5 : x - 11.5), dy = (y < 8 ? y - 3.5 : y - 11.5);
  const t = Math.min(1, Math.sqrt(dx * dx + dy * dy) / 4);
  return mix(rgb(255, 246, 200), rgb(250, 168, 60), t);
});

// 14 cherry leaves: pink blossom canopy.
TEX[14] = makeTexture(14, (x, y, n) => {
  const clump = vnoise(141, x, y, 4, T) / 255;
  if (n < 40) return rgb(168, 82, 124);
  if (n > 230) return rgb(255, 222, 236);
  return rgb(222 + clump * 30, 132 + clump * 50, 172 + clump * 30);
});

// 15 rune stone: dark slate carved with a glowing infinity sign (Minefinity).
TEX[15] = makeTexture(15, (x, y, n) => {
  const X = (x + 0.5 - 8) / 7, Y = (y + 0.5 - 8) / 7;
  const r2 = X * X + Y * Y;
  const f = Math.abs(r2 * r2 - (X * X - Y * Y));
  if (f < 0.07) return rgb(150, 248, 255);
  if (f < 0.16) return rgb(46, 150, 180);
  if (y === 1 || y === 14) return (x + y) % 3 === 0 ? rgb(90, 210, 230) : rgb(30, 34, 44);
  const v = 38 + (n & 15);
  return rgb(v, v + 4, v + 14);
});

export function texel(id, u, v) {
  const t = TEX[id] || TEX[1];
  let x = (u * T) | 0, y = (v * T) | 0;
  if (x < 0) x = 0; else if (x > 15) x = 15;
  if (y < 0) y = 0; else if (y > 15) y = 15;
  return t[(y << 4) | x];
}

// ── Floor zones (32 x 32 texels spanning 4 x 4 cells) ────────────────────────

const Z = {
  grass: 0, plaza: 1, mazeGrass: 2, forest: 3, woodFloor: 4, cave: 5, basalt: 6, lava: 7,
  water: 8, marble: 9, cobble: 10, sand: 11, bridge: 12, gravel: 13, gold: 14, hall: 15, carpet: 16,
};
const F = 32;

function makeFloor(seed, f) {
  const out = new Array(F * F);
  for (let y = 0; y < F; y++) for (let x = 0; x < F; x++) out[y * F + x] = f(x, y, hash(x, y, seed * 131 + 7));
  return out;
}

const FLOOR = [];
FLOOR[Z.grass] = makeFloor(1, (x, y, n) => {
  if (n > 252) return [[250, 220, 70], [240, 240, 250], [220, 70, 80]][hash(x, y, 2) % 3];
  const t = vnoise(3, x, y, 8, F) / 255;
  const blade = (n & 31) - 16;
  return rgb(62 + t * 26 + blade / 2, 116 + t * 34 + blade, 44 + t * 10);
});
FLOOR[Z.plaza] = makeFloor(2, (x, y, n) => {
  if ((x & 7) === 0 || (y & 7) === 0) return rgb(104, 100, 96);
  const light = ((x >> 3) + (y >> 3)) & 1;
  const v = (light ? 162 : 118) + (n & 7);
  return rgb(v, v - 4, v - 12);
});
FLOOR[Z.mazeGrass] = makeFloor(3, (x, y, n) => {
  const t = vnoise(4, x, y, 8, F) / 255;
  return rgb(44 + t * 18 + (n & 7), 90 + t * 24 + (n & 15), 36);
});
FLOOR[Z.forest] = makeFloor(4, (x, y, n) => {
  const t = vnoise(5, x, y, 8, F) / 255;
  let c = mix(rgb(88, 68, 42), rgb(58, 98, 44), t);
  if (n > 244) c = rgb(150, 92, 40); // fallen leaf
  return shade(c, (n & 15) - 8);
});
FLOOR[Z.woodFloor] = makeFloor(5, (x, y, n) => {
  const board = y >> 2;
  if ((y & 3) === 3) return rgb(70, 44, 26);
  if (((x + board * 11) & 15) === 0) return rgb(80, 52, 30);
  const b = (hash(board, (x + board * 11) >> 4, 6) & 31) - 16;
  return rgb(136 + b + (n & 7), 90 + b * 0.7, 52 + b * 0.4);
});
FLOOR[Z.cave] = makeFloor(6, (x, y, n) => {
  if (n > 250) return rgb(170, 130, 255);
  const t = vnoise(7, x, y, 8, F) / 255;
  const v = 44 + t * 26 + (n & 7);
  return rgb(v, v, v + 12);
});
FLOOR[Z.basalt] = makeFloor(7, (x, y, n) => {
  if (n > 247) return rgb(240, 100, 30);
  const v = 40 + (vnoise(8, x, y, 8, F) >> 4) + (n & 7);
  return rgb(v + 10, v, v - 2);
});
FLOOR[Z.lava] = makeFloor(8, (x, y, n) => {
  const t = vnoise(9, x, y, 8, F) / 255;
  if (t < 0.28) return rgb(96 + (n & 15), 30, 12);
  return mix(rgb(240, 90, 16), rgb(255, 222, 90), (t - 0.28) / 0.72);
});
FLOOR[Z.water] = makeFloor(9, (x, y, n) => {
  const t = vnoise(10, x, y, 8, F) / 255;
  const ripple = Math.abs(Math.sin((x + t * 12) * 0.55 + y * 0.2));
  let c = mix(rgb(30, 76, 160), rgb(56, 124, 206), t);
  if (ripple > 0.94) c = mix(c, rgb(170, 220, 255), 0.6);
  return c;
});
FLOOR[Z.marble] = makeFloor(11, (x, y, n) => {
  if ((x & 15) === 0 || (y & 15) === 0) return rgb(110, 102, 94);
  const alt = ((x >> 4) + (y >> 4)) & 1;
  let c = alt ? rgb(206, 200, 190) : rgb(160, 150, 140);
  const vein = vnoise(12, x, y, 8, F);
  if (Math.abs(vein - 128) < 7) c = mix(c, rgb(150, 150, 170), 0.55);
  return shade(c, (n & 7) - 4);
});
FLOOR[Z.cobble] = makeFloor(12, (x, y, n) => {
  const { cell, edge } = voronoi(13, x, y, F, 22);
  if (edge < 1.1) return rgb(62, 60, 56);
  const g = 110 + (hash(cell, 0, 14) % 36) + (n & 7);
  return rgb(g, g - 4, g - 10);
});
FLOOR[Z.sand] = makeFloor(14, (x, y, n) => rgb(218 + (n & 15) - 8, 198 + (n & 15) - 8, 142 + (n & 7)));
FLOOR[Z.bridge] = makeFloor(15, (x, y, n) => {
  if ((x & 3) === 3) return rgb(64, 40, 22);
  const b = (hash(x >> 2, 0, 16) & 31) - 16;
  return rgb(152 + b + (n & 7), 100 + b * 0.7, 56);
});
FLOOR[Z.gravel] = makeFloor(16, (x, y, n) => {
  const v = 116 + (n % 50) - 10;
  return rgb(v + 6, v + 2, v - 6);
});
FLOOR[Z.gold] = makeFloor(17, (x, y, n) => {
  if ((x & 7) === 0 || (y & 7) === 0) return rgb(130, 92, 24);
  if (n > 246) return rgb(255, 250, 210);
  return rgb(214 + (n & 15), 166 + (n & 15), 48);
});
FLOOR[Z.hall] = makeFloor(18, (x, y, n) => {
  if ((x & 7) === 0 || (y & 7) === 0) return rgb(52, 50, 56);
  const alt = ((x >> 3) + (y >> 3)) & 1;
  const v = (alt ? 104 : 78) + (n & 7);
  return rgb(v, v - 2, v + 6);
});
FLOOR[Z.carpet] = makeFloor(19, (x, y, n) => {
  const cx = x & 7;
  if (cx === 0 || cx === 7) return rgb(214, 170, 60);
  if (cx === 1 || cx === 6) return rgb(110, 20, 28);
  return rgb(162 + (n & 15), 30, 40);
});

// ── The map ──────────────────────────────────────────────────────────────────

const grid = new Uint8Array(W * H);
const zones = new Uint8Array(W * H);
const regions = new Uint8Array(W * H);

export const REGION_NAMES = [
  "The Wilds", "Spawn Plaza", "Hedge Maze", "Whispering Forest", "Grand Library", "Crystal Cave",
  "Lava Forge", "Sunken Temple", "Castle Minefinity", "The Canal", "Cherry Pond", "Secret Room",
];

const inb = (x, y) => x >= 0 && y >= 0 && x < W && y < H;
const set = (x, y, id) => { if (inb(x, y)) grid[y * W + x] = id; };
const get = (x, y) => (inb(x, y) ? grid[y * W + x] : 1);
function fill(x0, y0, x1, y1, id) {
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) set(x, y, id);
}
function rect(x0, y0, x1, y1, id) {
  for (let x = x0; x <= x1; x++) { set(x, y0, id); set(x, y1, id); }
  for (let y = y0; y <= y1; y++) { set(x0, y, id); set(x1, y, id); }
}
function zfill(x0, y0, x1, y1, z) {
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (inb(x, y)) zones[y * W + x] = z;
}
function rfill(x0, y0, x1, y1, r) {
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (inb(x, y)) regions[y * W + x] = r;
}

// A small deterministic PRNG for the maze and cave.
function prng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const extraLights = [];

function build() {
  // Paths between the districts.
  zfill(1, 22, 62, 23, Z.gravel);
  zfill(1, 40, 62, 40, Z.gravel);
  zfill(1, 43, 62, 43, Z.gravel);
  zfill(22, 1, 23, 62, Z.gravel);
  zfill(40, 1, 41, 62, Z.gravel);

  // ── Spawn Plaza (24..39, 24..39) ──
  rfill(24, 24, 39, 39, 1);
  zfill(24, 24, 39, 39, Z.plaza);
  zfill(29, 29, 34, 34, Z.water); // fountain pool
  fill(31, 31, 32, 32, 15); // the Minefinity rune monument
  for (const [x, y] of [[27, 27], [36, 27], [27, 36], [36, 36]]) set(x, y, 13);
  for (const [x, y] of [[24, 24], [39, 24], [24, 39], [39, 39], [24, 28], [24, 35], [39, 28], [39, 35],
    [28, 24], [35, 24], [28, 39], [35, 39]]) set(x, y, 12);

  // ── Cherry Pond (24..39, 1..21) ──
  rfill(24, 1, 39, 21, 10);
  zfill(24, 1, 39, 21, Z.grass);
  zfill(28, 5, 35, 12, Z.water);
  zfill(27, 6, 36, 11, Z.water);
  zfill(31, 13, 32, 21, Z.water); // channel to the plaza
  zfill(31, 22, 32, 23, Z.bridge);
  zfill(29, 8, 30, 9, Z.sand); // an island
  set(32, 9, 13);
  for (const [x, y] of [[26, 4], [37, 4], [26, 15], [37, 15], [25, 9], [38, 9], [28, 18], [35, 18], [30, 2], [34, 2], [25, 19], [38, 19]])
    set(x, y, 14);
  for (const [x, y] of [[27, 17], [36, 17], [24, 12], [39, 6]]) set(x, y, 10);

  // ── Hedge Maze (1..21, 1..21) ──
  rfill(1, 1, 21, 21, 2);
  zfill(1, 1, 21, 21, Z.mazeGrass);
  fill(1, 1, 21, 21, 4);
  {
    const rnd = prng(61);
    const N = 10;
    const seen = new Uint8Array(N * N);
    const stack = [[0, 0]];
    seen[0] = 1;
    set(2, 2, 0);
    while (stack.length) {
      const [cx, cy] = stack[stack.length - 1];
      const opts = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([dx, dy]) => {
        const nx = cx + dx, ny = cy + dy;
        return nx >= 0 && ny >= 0 && nx < N && ny < N && !seen[ny * N + nx];
      });
      if (!opts.length) { stack.pop(); continue; }
      const [dx, dy] = opts[Math.floor(rnd() * opts.length)];
      const nx = cx + dx, ny = cy + dy;
      seen[ny * N + nx] = 1;
      set(2 + cx * 2 + dx, 2 + cy * 2 + dy, 0);
      set(2 + nx * 2, 2 + ny * 2, 0);
      stack.push([nx, ny]);
    }
    // A few extra openings so the maze has loops.
    for (let i = 0; i < 10; i++) {
      const x = 3 + 2 * Math.floor(rnd() * 9), y = 2 + 2 * Math.floor(rnd() * 10);
      if (i & 1) set(y, x, 0); else set(x, y, 0);
    }
  }
  fill(9, 9, 13, 13, 0); // treasure court at the center
  zfill(9, 9, 13, 13, Z.gold);
  set(11, 11, 8);
  set(21, 18, 0); // east gate
  set(21, 6, 0);
  set(4, 21, 0); // south gate
  set(16, 21, 0);

  // ── Castle Minefinity (42..62, 1..21) ──
  rfill(42, 1, 62, 21, 8);
  zfill(43, 2, 61, 20, Z.cobble);
  rect(42, 1, 62, 21, 1);
  for (const [x, y] of [[42, 1], [60, 1], [42, 19], [60, 19]]) fill(x, y, x + 2, y + 2, 1);
  fill(49, 19, 50, 21, 1); // gatehouse
  fill(54, 19, 55, 21, 1);
  fill(51, 21, 53, 21, 0); // the gate
  set(42, 11, 0); // postern to the west road
  set(42, 12, 0);
  zfill(42, 11, 42, 12, Z.cobble);
  rect(47, 5, 57, 13, 1); // the keep
  zfill(48, 6, 56, 12, Z.hall);
  set(52, 13, 0);
  zfill(52, 7, 52, 21, Z.carpet);
  set(52, 6, 8); // throne
  for (const [x, y] of [[49, 8], [55, 8], [49, 11], [55, 11]]) set(x, y, 11);
  set(48, 6, 13);
  set(56, 6, 13);
  // Secret room east of the keep, entered from the courtyard's far corner.
  rect(57, 5, 61, 10, 1);
  zfill(58, 6, 60, 9, Z.gold);
  rfill(58, 6, 60, 9, 11);
  set(60, 10, 0);
  set(58, 6, 15);
  set(60, 6, 9);
  zfill(45, 6, 46, 7, Z.water); // courtyard well
  for (const [x, y] of [[45, 16], [59, 16], [45, 10], [59, 13]]) set(x, y, 10);
  for (const [x, y] of [[44, 4], [58, 18]]) set(x, y, 14);

  // ── Whispering Forest (1..21, 24..39) ──
  rfill(1, 24, 21, 39, 3);
  zfill(1, 24, 21, 39, Z.forest);
  for (let y = 24; y <= 39; y += 2)
    for (let x = 2; x <= 20; x += 2) {
      const dx = x - 11, dy = y - 31;
      if (dx * dx + dy * dy < 12) continue; // the firefly clearing
      const h = hash(x, y, 300);
      if (h < 26) set(x, y, 14);
      else if (h < 130) set(x, y, 10);
    }
  zfill(9, 29, 13, 33, Z.grass);
  set(11, 31, 13);

  // ── Grand Library (42..62, 24..39) ──
  rfill(42, 24, 62, 39, 4);
  zfill(43, 25, 61, 38, Z.woodFloor);
  rect(42, 24, 62, 39, 3);
  fill(42, 31, 42, 32, 0); // west doors
  zfill(42, 31, 42, 32, Z.woodFloor);
  set(52, 39, 0); // south door to the canal
  for (const y of [26, 28, 35, 37]) {
    fill(44, y, 50, y, 7);
    fill(54, y, 60, y, 7);
  }
  set(60, 35, 0); // a missing book row: the way into the reading vault
  for (const [x, y] of [[48, 30], [48, 33], [52, 30], [52, 33]]) set(x, y, 13);
  rect(57, 29, 61, 34, 7);
  set(60, 34, 0);
  zfill(58, 30, 60, 33, Z.gold);
  rfill(58, 30, 60, 33, 11);
  set(58, 30, 8);
  set(58, 33, 15);

  // ── The Canal (y 41..42) ──
  rfill(1, 40, 62, 43, 9);
  zfill(1, 41, 62, 42, Z.water);
  for (const x of [10, 31, 52]) zfill(x, 41, x + 1, 42, Z.bridge);
  for (const x of [3, 18, 26, 37, 46, 58]) { set(x, 40, 12); set(x, 43, 12); } // canal posts

  // ── Crystal Cave (1..21, 44..62) ──
  rfill(1, 44, 21, 62, 5);
  zfill(1, 44, 21, 62, Z.cave);
  fill(1, 44, 21, 62, 2);
  {
    const rnd = prng(77);
    const carve = (x, y) => { if (x >= 2 && y >= 44 && x <= 20 && y <= 61) set(x, y, 0); };
    for (let y = 44; y <= 54; y++) { carve(10, y); carve(11, y); }
    for (let x = 11; x <= 21; x++) { carve(x, 54); set(21, 57, 0); }
    for (let y = 54; y <= 57; y++) carve(20, y);
    set(21, 57, 0);
    set(21, 56, 0);
    // the geode
    for (let y = 50; y <= 58; y++) for (let x = 7; x <= 15; x++) {
      const d = (x - 11) ** 2 + (y - 54) ** 2;
      if (d <= 11) carve(x, y);
    }
    // wandering passages
    for (let w = 0; w < 4; w++) {
      let x = 11, y = 54;
      for (let s = 0; s < 170; s++) {
        carve(x, y);
        if (rnd() < 0.3) carve(x + 1, y);
        const r = rnd();
        if (r < 0.25) x++; else if (r < 0.5) x--; else if (r < 0.75) y++; else y--;
        x = Math.max(2, Math.min(20, x));
        y = Math.max(45, Math.min(61, y));
      }
    }
    // Crystals grow on walls that face open cave, and as a few free columns.
    for (let y = 44; y <= 62; y++) for (let x = 1; x <= 21; x++) {
      if (get(x, y) !== 2 || x === 1 || y === 62) continue;
      const open = get(x + 1, y) === 0 || get(x - 1, y) === 0 || get(x, y + 1) === 0 || get(x, y - 1) === 0;
      if (open && hash(x, y, 400) < 80) set(x, y, 5);
    }
    for (const [x, y] of [[9, 53], [13, 55], [11, 57]]) set(x, y, 5);
    // Lights: beside crystals, spread across the cave.
    const picks = [];
    for (let y = 45; y <= 61; y++) for (let x = 2; x <= 20; x++) {
      if (get(x, y) !== 0) continue;
      let near = 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (get(x + dx, y + dy) === 5) near++;
      if (near >= 2 && picks.every(([px, py]) => Math.abs(px - x) + Math.abs(py - y) > 6)) picks.push([x, y]);
    }
    picks.slice(0, 5).forEach(([x, y], i) =>
      extraLights.push(i & 1 ? [x + 0.5, y + 0.5, 230, 90, 255, 4.0] : [x + 0.5, y + 0.5, 90, 225, 255, 4.0]));
  }
  set(10, 43, 0);
  set(11, 43, 0);

  // ── Sunken Temple (25..39, 45..62) ──
  rfill(25, 45, 39, 62, 7);
  zfill(26, 46, 38, 61, Z.marble);
  rect(25, 45, 39, 62, 12);
  fill(31, 45, 33, 45, 0);
  zfill(31, 44, 33, 45, Z.marble);
  for (const y of [47, 50, 53, 56, 59]) { set(27, y, 11); set(37, y, 11); }
  for (const y of [48, 51]) { set(30, y, 11); set(34, y, 11); }
  rect(29, 55, 35, 61, 12);
  set(32, 55, 0);
  zfill(30, 56, 34, 60, Z.gold);
  rfill(30, 56, 34, 60, 11);
  set(32, 59, 15);
  set(30, 60, 8);
  set(34, 60, 8);
  fill(25, 53, 25, 54, 0); // side door toward the cave road
  zfill(24, 53, 25, 54, Z.marble);

  // ── Lava Forge (42..62, 44..62) ──
  rfill(42, 44, 62, 62, 6);
  zfill(43, 45, 61, 61, Z.basalt);
  rect(42, 44, 62, 62, 6);
  fill(51, 44, 53, 44, 0);
  fill(42, 52, 42, 53, 0);
  zfill(42, 52, 42, 53, Z.basalt);
  zfill(45, 47, 49, 50, Z.lava);
  zfill(46, 54, 50, 59, Z.lava);
  zfill(51, 56, 52, 57, Z.lava);
  fill(54, 47, 58, 49, 9); // the furnace
  set(56, 49, 6);
  set(56, 50, 0);
  set(55, 51, 8); // anvil
  for (const [x, y] of [[44, 46], [50, 46], [44, 51], [50, 51], [45, 53], [51, 53], [45, 60], [51, 60]]) set(x, y, 9);
  rect(56, 56, 61, 61, 9); // the obsidian vault
  zfill(57, 57, 60, 60, Z.gold);
  rfill(57, 57, 60, 60, 11);
  set(56, 60, 0);
  set(60, 57, 8);
  set(57, 57, 15);

  // Map border: stone bricks with patches of mossy cobble.
  for (let i = 0; i < W; i++)
    for (const [x, y] of [[i, 0], [i, H - 1], [0, i], [W - 1, i]]) set(x, y, hash(x, y, 9) < 70 ? 2 : 1);
}
build();

// ── Lookups ──────────────────────────────────────────────────────────────────

export function block_at(x, y) {
  return x >= 0 && y >= 0 && x < W && y < H ? grid[y * W + x] : 1;
}

export function floor_color(x, y) {
  const fx = Math.floor(x * 8), fy = Math.floor(y * 8);
  const cx = fx >> 3, cy = fy >> 3;
  const z = cx >= 0 && cy >= 0 && cx < W && cy < H ? zones[cy * W + cx] : Z.gravel;
  return FLOOR[z][((fy & 31) << 5) | (fx & 31)];
}

export function is_water_at(x, y) {
  const cx = Math.floor(x), cy = Math.floor(y);
  return cx >= 0 && cy >= 0 && cx < W && cy < H && zones[cy * W + cx] === Z.water;
}

export function is_lava_at(x, y) {
  const cx = Math.floor(x), cy = Math.floor(y);
  return cx >= 0 && cy >= 0 && cx < W && cy < H && zones[cy * W + cx] === Z.lava;
}

export function region_name(x, y) {
  const cx = Math.floor(x), cy = Math.floor(y);
  return cx >= 0 && cy >= 0 && cx < W && cy < H ? REGION_NAMES[regions[cy * W + cx]] : "The Void";
}

// The average color of a cell, for minimaps: its block's texture or its floor.
const AVG = TEX.map((t) => {
  let r = 0, g = 0, b = 0;
  for (const c of t) { r += c[0]; g += c[1]; b += c[2]; }
  return [Math.round(r / t.length), Math.round(g / t.length), Math.round(b / t.length)];
});
const FAVG = FLOOR.map((t) => {
  let r = 0, g = 0, b = 0;
  for (const c of t) { r += c[0]; g += c[1]; b += c[2]; }
  return [Math.round(r / t.length), Math.round(g / t.length), Math.round(b / t.length)];
});
export function cell_color(x, y) {
  if (!(x >= 0 && y >= 0 && x < W && y < H)) return AVG[1];
  const id = grid[y * W + x];
  return id ? AVG[id] : FAVG[zones[y * W + x]];
}

const BASE_LIGHTS = [
  // Spawn Plaza lanterns and the rune monument
  [27.5, 27.5, 255, 190, 110, 5.0], [36.5, 27.5, 255, 190, 110, 5.0],
  [27.5, 36.5, 255, 190, 110, 5.0], [36.5, 36.5, 255, 190, 110, 5.0],
  [32.0, 32.0, 90, 220, 255, 6.0],
  // Cherry Pond lantern
  [32.5, 9.5, 255, 170, 210, 5.0],
  // Hedge Maze: treasure and torches
  [11.5, 11.5, 255, 210, 90, 4.0], [4.5, 4.5, 255, 150, 60, 3.5], [18.5, 6.5, 255, 150, 60, 3.5],
  [4.5, 16.5, 255, 150, 60, 3.5], [16.5, 18.5, 255, 150, 60, 3.5],
  // Castle: gate, courtyard, keep, secret room
  [51.5, 18.5, 255, 140, 50, 4.0], [53.5, 18.5, 255, 140, 50, 4.0], [46.5, 12.5, 255, 150, 60, 4.0],
  [48.5, 6.5, 255, 200, 120, 4.0], [56.5, 6.5, 255, 200, 120, 4.0], [52.5, 7.5, 255, 215, 100, 3.5],
  [59.5, 8.0, 190, 90, 255, 3.5],
  // Whispering Forest fireflies
  [11.5, 31.5, 190, 255, 120, 5.0], [5.5, 37.5, 140, 255, 170, 3.0],
  // Grand Library lamps and reading vault
  [48.5, 30.5, 255, 200, 130, 4.0], [48.5, 33.5, 255, 200, 130, 4.0],
  [52.5, 30.5, 255, 200, 130, 4.0], [52.5, 33.5, 255, 200, 130, 4.0], [59.5, 31.5, 255, 120, 220, 3.0],
  // Canal
  [16.5, 41.5, 80, 150, 255, 4.0], [46.5, 41.5, 80, 150, 255, 4.0],
  // Sunken Temple
  [32.5, 49.5, 255, 235, 180, 5.0], [32.5, 58.0, 120, 230, 255, 3.5], [26.5, 52.5, 255, 210, 140, 3.0],
  [38.5, 52.5, 255, 210, 140, 3.0],
  // Lava Forge: pools, furnace, vault
  [47.5, 49.0, 255, 90, 20, 5.0], [48.5, 57.0, 255, 90, 20, 5.0], [56.5, 50.5, 255, 140, 40, 4.0],
  [58.5, 58.5, 200, 120, 255, 3.0],
];
const LIGHTS = toList(BASE_LIGHTS.concat(extraLights).slice(0, 40));
export function light_specs() {
  return LIGHTS;
}

const ASCII_CHARS = ".#%=h*LBGOTISocR";
export function ascii_rows() {
  const rows = [];
  for (let y = 0; y < H; y++) {
    let s = "";
    for (let x = 0; x < W; x++) {
      const id = grid[y * W + x];
      if (id) s += ASCII_CHARS[id] || "?";
      else {
        const z = zones[y * W + x];
        s += z === Z.water ? "~" : z === Z.lava ? "^" : z === Z.bridge ? "-" : z === Z.gold ? "$" : ".";
      }
    }
    rows.push(s);
  }
  return toList(rows);
}

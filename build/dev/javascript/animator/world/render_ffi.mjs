// Extension (RENDER lane): math helpers for the first-person renderer.
export const sin = Math.sin;
export const cos = Math.cos;
export const tan = Math.tan;
export const sqrt = (x) => (x > 0 ? Math.sqrt(x) : 0);
export const floor = Math.floor;
export const exp = Math.exp;
export const atan2 = Math.atan2;
export const pow = (x, y) => (x > 0 ? Math.pow(x, y) : 0);
export const round = (x) => Math.round(x);
// A deterministic pseudo-random number in [0, 1) from an integer seed.
export function hash(n) {
  let h = (n | 0) * 374761393 + 668265263;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h = h ^ (h >>> 16);
  return (h >>> 0) / 4294967296;
}

// Draw-language values are immutable, so the renderer reuses one object per
// distinct int, point and color instead of allocating ~30 objects per polygon
// every frame (allocation and GC were most of the render time). `make` builds
// the value the first time a key is seen.
const memo = new Map();
export function cached(key, arg, make) {
  let v = memo.get(key);
  if (v === undefined) {
    if (memo.size > 400000) memo.clear();
    v = make(arg);
    memo.set(key, v);
  }
  return v;
}

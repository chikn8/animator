//# sourceMappingURL=render3d.mjs.map
import * as $float from "../../gleam_stdlib/gleam/float.mjs";
import * as $int from "../../gleam_stdlib/gleam/int.mjs";
import * as $list from "../../gleam_stdlib/gleam/list.mjs";
import * as $evaluator from "../evaluator.mjs";
import { VData, VInt, VList } from "../evaluator.mjs";
import {
  Ok,
  Error,
  Empty as $Empty,
  List$Empty$const as $List$Empty$const,
  prepend as listPrepend,
  CustomType as $CustomType,
  divideFloat,
} from "../gleam.mjs";
import * as $map from "../world/map.mjs";
import { sin, cos, tan, sqrt, floor as ffloor, exp, atan2, pow, hash, cached } from "./render_ffi.mjs";

class Col extends $CustomType {
  constructor(r, g, b) {
    super();
    this.r = r;
    this.g = g;
    this.b = b;
  }
}

class Lamp extends $CustomType {
  constructor(x, y, cx, cy, col, radius) {
    super();
    this.x = x;
    this.y = y;
    this.cx = cx;
    this.cy = cy;
    this.col = col;
    this.radius = radius;
  }
}

class Env extends $CustomType {
  constructor(px, py, cam, dirx, diry, tf, kx, ky, kz, khx, khy, ktan, key_on, key, clouds, amb, zenith, horizon, glow, sun_az, glow_amt, night, day, fog, lamps, sunx, suny, sunz) {
    super();
    this.px = px;
    this.py = py;
    this.cam = cam;
    this.dirx = dirx;
    this.diry = diry;
    this.tf = tf;
    this.kx = kx;
    this.ky = ky;
    this.kz = kz;
    this.khx = khx;
    this.khy = khy;
    this.ktan = ktan;
    this.key_on = key_on;
    this.key = key;
    this.clouds = clouds;
    this.amb = amb;
    this.zenith = zenith;
    this.horizon = horizon;
    this.glow = glow;
    this.sun_az = sun_az;
    this.glow_amt = glow_amt;
    this.night = night;
    this.day = day;
    this.fog = fog;
    this.lamps = lamps;
    this.sunx = sunx;
    this.suny = suny;
    this.sunz = sunz;
  }
}

class Hit extends $CustomType {
  constructor(perp, side, mx, my, id, sx, sy) {
    super();
    this.perp = perp;
    this.side = side;
    this.mx = mx;
    this.my = my;
    this.id = id;
    this.sx = sx;
    this.sy = sy;
  }
}

class WallLamp extends $CustomType {
  constructor(col, dh2, ndot, radius) {
    super();
    this.col = col;
    this.dh2 = dh2;
    this.ndot = ndot;
    this.radius = radius;
  }
}

class Wall extends $CustomType {
  constructor(id, h, u, perp, dist, x0, x1, key, shadow_h, face, lamps, glows, pulse, segs) {
    super();
    this.id = id;
    this.h = h;
    this.u = u;
    this.perp = perp;
    this.dist = dist;
    this.x0 = x0;
    this.x1 = x1;
    this.key = key;
    this.shadow_h = shadow_h;
    this.face = face;
    this.lamps = lamps;
    this.glows = glows;
    this.pulse = pulse;
    this.segs = segs;
  }
}

class Sprite extends $CustomType {
  constructor(depth, sx, sy, col, radius, seed) {
    super();
    this.depth = depth;
    this.sx = sx;
    this.sy = sy;
    this.col = col;
    this.radius = radius;
    this.seed = seed;
  }
}

const pi = 3.141592653589793;

/**
 * Farthest a ray travels, in cell steps.
 * 
 * @ignore
 */
const max_steps = 96;

/**
 * Height of a point light above the floor.
 * 
 * @ignore
 */
const light_z = 0.62;

/**
 * Camera eye height in blocks (walls are one block tall).
 * 
 * @ignore
 */
const eye = 0.5;

/**
 * Projection scale: world units per (lateral / depth), 500 / pl.
 * 
 * @ignore
 */
const proj = 714.2857;

/**
 * Half-width of the view plane: tan(fov / 2), a 70 degree field of view.
 * 
 * @ignore
 */
const pl = 0.7;

const sky_bands = 30;

const sky_cols = 16;

/**
 * Screen columns cast per frame.
 * 
 * @ignore
 */
const cols = 150;

function fl(x) {
  return $float.truncate(ffloor(x));
}

function clampf(x, lo, hi) {
  let $ = x < lo;
  if ($) {
    return lo;
  } else {
    let $1 = x > hi;
    if ($1) {
      return hi;
    } else {
      return x;
    }
  }
}

function mix(a, b, t) {
  return a + ((b - a) * t);
}

function smooth(e0, e1, x) {
  let t = clampf(divideFloat((x - e0), (e1 - e0)), 0.0, 1.0);
  return (t * t) * (3.0 - (2.0 * t));
}

function absf(x) {
  let $ = x < 0.0;
  if ($) {
    return 0.0 - x;
  } else {
    return x;
  }
}

/**
 * An angle wrapped into [-pi, pi].
 * 
 * @ignore
 */
function wrap(a) {
  let t = a + pi;
  return (t - ((2.0 * pi) * ffloor(divideFloat(t, (2.0 * pi))))) - pi;
}

function cmix(a, b, t) {
  return new Col(mix(a.r, b.r, t), mix(a.g, b.g, t), mix(a.b, b.b, t));
}

function cscale(a, k) {
  return new Col(a.r * k, a.g * k, a.b * k);
}

function cadd(a, b) {
  return new Col(a.r + b.r, a.g + b.g, a.b + b.b);
}

/**
 * ACES filmic curve: linear light to display 0..1.
 * 
 * @ignore
 */
function aces(x) {
  let _block;
  let $ = x < 0.0;
  if ($) {
    _block = 0.0;
  } else {
    _block = x;
  }
  let x$1 = _block;
  return clampf(
    divideFloat(
      (x$1 * ((2.51 * x$1) + 0.03)),
      ((x$1 * ((2.43 * x$1) + 0.59)) + 0.14)
    ),
    0.0,
    1.0,
  );
}

function vint(n) {
  return cached($int.to_float(n), n, (var0) => { return new VInt(var0); });
}

function pt(x, y) {
  let xi = $float.round(x);
  let yi = $float.round(y);
  return cached(
    1000000.0 + $int.to_float(((xi + 2048) * 8192 + yi) + 2048),
    [xi, yi],
    (p) => {
      return new VData(
        "Point",
        listPrepend(vint(p[0]), listPrepend(vint(p[1]), $List$Empty$const)),
      );
    },
  );
}

function chan(x) {
  return $int.clamp($float.round(x), 0, 255);
}

function rgb(c) {
  let r = chan(c.r);
  let g = chan(c.g);
  let b = chan(c.b);
  return cached(
    10000000000.0 + $int.to_float((r * 256 + g) * 256 + b),
    [r, g, b],
    (c) => {
      return new VData(
        "Rgb",
        listPrepend(
          vint(c[0]),
          listPrepend(vint(c[1]), listPrepend(vint(c[2]), $List$Empty$const)),
        ),
      );
    },
  );
}

function rgba(c, a) {
  let r = chan(c.r);
  let g = chan(c.g);
  let b = chan(c.b);
  let a$1 = chan(a);
  return cached(
    (20000000000.0 + ($int.to_float((r * 256 + g) * 256 + b) * 256.0)) + $int.to_float(
      a$1,
    ),
    [r, g, b, a$1],
    (c) => {
      return new VData(
        "Rgba",
        listPrepend(
          vint(c[0]),
          listPrepend(
            vint(c[1]),
            listPrepend(vint(c[2]), listPrepend(vint(c[3]), $List$Empty$const)),
          ),
        ),
      );
    },
  );
}

function poly(points, color) {
  return new VData(
    "Colored",
    listPrepend(
      new VData(
        "Path",
        listPrepend(
          new VData("Poly", listPrepend(new VList(points), $List$Empty$const)),
          listPrepend(
            vint(0),
            listPrepend(vint(0), listPrepend(vint(0), $List$Empty$const)),
          ),
        ),
      ),
      listPrepend(color, $List$Empty$const),
    ),
  );
}

function rect(x0, y0, x1, y1, color) {
  return poly(
    listPrepend(
      pt(x0, y0),
      listPrepend(
        pt(x1, y0),
        listPrepend(pt(x1, y1), listPrepend(pt(x0, y1), $List$Empty$const)),
      ),
    ),
    color,
  );
}

function ngon_points(
  loop$cx,
  loop$cy,
  loop$rx,
  loop$ry,
  loop$n,
  loop$k,
  loop$acc
) {
  while (true) {
    let cx = loop$cx;
    let cy = loop$cy;
    let rx = loop$rx;
    let ry = loop$ry;
    let n = loop$n;
    let k = loop$k;
    let acc = loop$acc;
    let $ = k >= n;
    if ($) {
      return acc;
    } else {
      let a = divideFloat(((2.0 * pi) * $int.to_float(k)), $int.to_float(n));
      loop$cx = cx;
      loop$cy = cy;
      loop$rx = rx;
      loop$ry = ry;
      loop$n = n;
      loop$k = k + 1;
      loop$acc = listPrepend(pt(cx + (rx * cos(a)), cy + (ry * sin(a))), acc);
    }
  }
}

/**
 * A regular n-gon (a cheap circle) of radius r around (cx, cy).
 * 
 * @ignore
 */
function ngon(cx, cy, r, n, color) {
  return poly(ngon_points(cx, cy, r, r, n, 0, $List$Empty$const), color);
}

function setup(px, py, angle, time) {
  let _block;
  let $ = time % 100;
  {
    let m = $;
    if (m < 0) {
      _block = m + 100;
    } else {
      _block = $;
    }
  }
  let tm = _block;
  let tf = $int.to_float(tm);
  let cam = ((angle * pi)) / 180.0;
  let phi = ((tf - 25.0) / 50.0) * pi;
  let tilt = 0.96;
  let ce = cos(phi);
  let se = sin(phi);
  let ex = cos(0.52);
  let ey = sin(0.52);
  let sunx = (ex * ce) - ((ey * se) * cos(tilt));
  let suny = (ey * ce) + ((ex * se) * cos(tilt));
  let sunz = se * sin(tilt);
  let moon_up = sunz < -0.02;
  let _block$1;
  if (moon_up) {
    _block$1 = [0.0 - sunx, 0.0 - suny, 0.0 - sunz];
  } else {
    _block$1 = [sunx, suny, sunz];
  }
  let $1 = _block$1;
  let kx = $1[0];
  let ky = $1[1];
  let kz = $1[2];
  let kh = sqrt((kx * kx) + (ky * ky));
  let _block$2;
  let $2 = kh < 0.0001;
  if ($2) {
    _block$2 = 0.0001;
  } else {
    _block$2 = kh;
  }
  let kh$1 = _block$2;
  let day = smooth(-0.12, 0.22, sunz);
  let night = 1.0 - smooth(-0.25, 0.02, sunz);
  let twi = 1.0 - smooth(0.0, 0.38, absf(sunz + 0.03));
  let _block$3;
  if (moon_up) {
    _block$3 = cscale(new Col(0.38, 0.5, 0.85), smooth(0.0, 0.2, kz));
  } else {
    _block$3 = cscale(
      cmix(
        new Col(2.4, 0.95, 0.42),
        new Col(2.35, 2.2, 1.9),
        smooth(0.04, 0.5, sunz),
      ),
      smooth(-0.01, 0.12, sunz),
    );
  }
  let key = _block$3;
  let _block$4;
  let _pipe = new Col(0.06, 0.075, 0.16);
  let _pipe$1 = cmix(_pipe, new Col(0.27, 0.32, 0.44), day);
  _block$4 = cadd(_pipe$1, cscale(new Col(0.16, 0.07, 0.1), twi));
  let amb = _block$4;
  let _block$5;
  let _pipe$2 = new Col(3.0, 5.0, 18.0);
  let _pipe$3 = cmix(_pipe$2, new Col(45.0, 105.0, 215.0), day);
  _block$5 = cmix(_pipe$3, new Col(64.0, 52.0, 128.0), twi * 0.65);
  let zenith = _block$5;
  let _block$6;
  let _pipe$4 = new Col(16.0, 24.0, 52.0);
  let _pipe$5 = cmix(_pipe$4, new Col(170.0, 210.0, 244.0), day);
  _block$6 = cmix(_pipe$5, new Col(250.0, 128.0, 82.0), twi * 0.7);
  let horizon = _block$6;
  let _block$7;
  let $3 = sunz > -0.2;
  if ($3) {
    _block$7 = cmix(
      new Col(255.0, 150.0, 70.0),
      new Col(255.0, 246.0, 220.0),
      day,
    );
  } else {
    _block$7 = new Col(90.0, 110.0, 160.0);
  }
  let glow = _block$7;
  let _block$8;
  let $4 = sunz > -0.2;
  if ($4) {
    _block$8 = (twi * 0.95) + (day * 0.35);
  } else {
    _block$8 = 0.25;
  }
  let glow_amt = _block$8;
  let _block$9;
  let $5 = sunz > -0.2;
  if ($5) {
    _block$9 = atan2(suny, sunx);
  } else {
    _block$9 = atan2(0.0 - suny, 0.0 - sunx);
  }
  let sun_az = _block$9;
  let _block$10;
  let _pipe$6 = $map.lights();
  let _pipe$7 = $list.filter(
    _pipe$6,
    (l) => {
      let dx = l.x - px;
      let dy = l.y - py;
      return ((dx * dx) + (dy * dy)) < ((l.radius + 24.0) * (l.radius + 24.0));
    },
  );
  _block$10 = $list.map(
    _pipe$7,
    (l) => {
      let k = 2.4 / 255.0;
      return new Lamp(
        l.x,
        l.y,
        fl(l.x),
        fl(l.y),
        new Col(
          $int.to_float(l.r) * k,
          $int.to_float(l.g) * k,
          $int.to_float(l.b) * k,
        ),
        l.radius,
      );
    },
  );
  let lamps = _block$10;
  return new Env(
    px,
    py,
    cam,
    cos(cam),
    sin(cam),
    tf,
    kx,
    ky,
    kz,
    divideFloat(kx, kh$1),
    divideFloat(ky, kh$1),
    divideFloat(kz, kh$1),
    kz > 0.015,
    key,
    (() => {
      if (moon_up) {
        return 0.0;
      } else {
        return 1.0;
      }
    })(),
    amb,
    zenith,
    horizon,
    glow,
    sun_az,
    glow_amt,
    night,
    day,
    mix(0.085, 0.05, day),
    lamps,
    sunx,
    suny,
    sunz,
  );
}

/**
 * The horizon color looking along world azimuth `az`, warmed toward the sun.
 * 
 * @ignore
 */
function horizon_at(env, az) {
  let c = (1.0 + cos(az - env.sun_az)) / 2.0;
  let g = ((((c * c) * c) * c) * c) * env.glow_amt;
  return cmix(env.horizon, env.glow, clampf(g, 0.0, 1.0));
}

function delta(d) {
  let $ = d === 0.0;
  if ($) {
    return 1e30;
  } else {
    return absf(divideFloat(1.0, d));
  }
}

function dda(
  loop$mx,
  loop$my,
  loop$sdx,
  loop$sdy,
  loop$ddx,
  loop$ddy,
  loop$sx,
  loop$sy,
  loop$n
) {
  while (true) {
    let mx = loop$mx;
    let my = loop$my;
    let sdx = loop$sdx;
    let sdy = loop$sdy;
    let ddx = loop$ddx;
    let ddy = loop$ddy;
    let sx = loop$sx;
    let sy = loop$sy;
    let n = loop$n;
    let $ = sdx < sdy;
    if ($) {
      let mx$1 = mx + sx;
      let id = $map.block_at(mx$1, my);
      let $1 = $map.is_solid(id) || (n > max_steps);
      if ($1) {
        return new Hit(sdx, 0, mx$1, my, id, sx, sy);
      } else {
        loop$mx = mx$1;
        loop$my = my;
        loop$sdx = sdx + ddx;
        loop$sdy = sdy;
        loop$ddx = ddx;
        loop$ddy = ddy;
        loop$sx = sx;
        loop$sy = sy;
        loop$n = n + 1;
      }
    } else {
      let my$1 = my + sy;
      let id = $map.block_at(mx, my$1);
      let $1 = $map.is_solid(id) || (n > max_steps);
      if ($1) {
        return new Hit(sdy, 1, mx, my$1, id, sx, sy);
      } else {
        loop$mx = mx;
        loop$my = my$1;
        loop$sdx = sdx;
        loop$sdy = sdy + ddy;
        loop$ddx = ddx;
        loop$ddy = ddy;
        loop$sx = sx;
        loop$sy = sy;
        loop$n = n + 1;
      }
    }
  }
}

/**
 * DDA from (px, py) along (rdx, rdy) to the first solid cell. `perp` is in
 * units of the ray vector, which makes it the perpendicular wall distance for
 * camera rays.
 * 
 * @ignore
 */
function cast(px, py, rdx, rdy) {
  let mx = fl(px);
  let my = fl(py);
  let ddx = delta(rdx);
  let ddy = delta(rdy);
  let _block;
  let $1 = rdx < 0.0;
  if ($1) {
    _block = [-1, (px - $int.to_float(mx)) * ddx];
  } else {
    _block = [1, (($int.to_float(mx) + 1.0) - px) * ddx];
  }
  let $ = _block;
  let sx = $[0];
  let sdx = $[1];
  let _block$1;
  let $3 = rdy < 0.0;
  if ($3) {
    _block$1 = [-1, (py - $int.to_float(my)) * ddy];
  } else {
    _block$1 = [1, (($int.to_float(my) + 1.0) - py) * ddy];
  }
  let $2 = _block$1;
  let sy = $2[0];
  let sdy = $2[1];
  return dda(mx, my, sdx, sdy, ddx, ddy, sx, sy, 0);
}

function first_loop(
  loop$mx,
  loop$my,
  loop$sdx,
  loop$sdy,
  loop$ddx,
  loop$ddy,
  loop$sx,
  loop$sy,
  loop$maxt
) {
  while (true) {
    let mx = loop$mx;
    let my = loop$my;
    let sdx = loop$sdx;
    let sdy = loop$sdy;
    let ddx = loop$ddx;
    let ddy = loop$ddy;
    let sx = loop$sx;
    let sy = loop$sy;
    let maxt = loop$maxt;
    let $ = sdx < sdy;
    if ($) {
      let $1 = sdx > maxt;
      if ($1) {
        return -1.0;
      } else {
        let mx$1 = mx + sx;
        let $2 = $map.is_solid($map.block_at(mx$1, my));
        if ($2) {
          return sdx;
        } else {
          loop$mx = mx$1;
          loop$my = my;
          loop$sdx = sdx + ddx;
          loop$sdy = sdy;
          loop$ddx = ddx;
          loop$ddy = ddy;
          loop$sx = sx;
          loop$sy = sy;
          loop$maxt = maxt;
        }
      }
    } else {
      let $1 = sdy > maxt;
      if ($1) {
        return -1.0;
      } else {
        let my$1 = my + sy;
        let $2 = $map.is_solid($map.block_at(mx, my$1));
        if ($2) {
          return sdy;
        } else {
          loop$mx = mx;
          loop$my = my$1;
          loop$sdx = sdx;
          loop$sdy = sdy + ddy;
          loop$ddx = ddx;
          loop$ddy = ddy;
          loop$sx = sx;
          loop$sy = sy;
          loop$maxt = maxt;
        }
      }
    }
  }
}

/**
 * Distance along unit (hx, hy) from (x0, y0) to the first solid cell, or -1
 * if there is none within `maxt`.
 * 
 * @ignore
 */
function first_block(x0, y0, hx, hy, maxt) {
  let mx = fl(x0);
  let my = fl(y0);
  let ddx = delta(hx);
  let ddy = delta(hy);
  let _block;
  let $1 = hx < 0.0;
  if ($1) {
    _block = [-1, (x0 - $int.to_float(mx)) * ddx];
  } else {
    _block = [1, (($int.to_float(mx) + 1.0) - x0) * ddx];
  }
  let $ = _block;
  let sx = $[0];
  let sdx = $[1];
  let _block$1;
  let $3 = hy < 0.0;
  if ($3) {
    _block$1 = [-1, (y0 - $int.to_float(my)) * ddy];
  } else {
    _block$1 = [1, (($int.to_float(my) + 1.0) - y0) * ddy];
  }
  let $2 = _block$1;
  let sy = $2[0];
  let sdy = $2[1];
  return first_loop(mx, my, sdx, sdy, ddx, ddy, sx, sy, maxt);
}

function shadow_loop(
  loop$mx,
  loop$my,
  loop$sdx,
  loop$sdy,
  loop$ddx,
  loop$ddy,
  loop$sx,
  loop$sy,
  loop$maxt,
  loop$tn,
  loop$best
) {
  while (true) {
    let mx = loop$mx;
    let my = loop$my;
    let sdx = loop$sdx;
    let sdy = loop$sdy;
    let ddx = loop$ddx;
    let ddy = loop$ddy;
    let sx = loop$sx;
    let sy = loop$sy;
    let maxt = loop$maxt;
    let tn = loop$tn;
    let best = loop$best;
    let _block;
    let $1 = sdx < sdy;
    if ($1) {
      _block = [sdx, mx + sx, my, sdx + ddx, sdy];
    } else {
      _block = [sdy, mx, my + sy, sdx, sdy + ddy];
    }
    let $ = _block;
    let t = $[0];
    let mx$1 = $[1];
    let my$1 = $[2];
    let sdx$1 = $[3];
    let sdy$1 = $[4];
    let $2 = t > maxt;
    if ($2) {
      return best;
    } else {
      let id = $map.block_at(mx$1, my$1);
      let _block$1;
      let $3 = $map.is_solid(id);
      if ($3) {
        _block$1 = $float.max(best, $map.block_height(id) - (t * tn));
      } else {
        _block$1 = best;
      }
      let best$1 = _block$1;
      loop$mx = mx$1;
      loop$my = my$1;
      loop$sdx = sdx$1;
      loop$sdy = sdy$1;
      loop$ddx = ddx;
      loop$ddy = ddy;
      loop$sx = sx;
      loop$sy = sy;
      loop$maxt = maxt;
      loop$tn = tn;
      loop$best = best$1;
    }
  }
}

/**
 * The height below which the vertical line at (x0, y0) is in the key light's
 * shadow: the tallest blocker toward the light, minus how far the light ray
 * has climbed by then. Negative when nothing casts a shadow there.
 * 
 * @ignore
 */
function shadow_top(env, x0, y0) {
  let hx = env.khx;
  let hy = env.khy;
  let mx = fl(x0);
  let my = fl(y0);
  let ddx = delta(hx);
  let ddy = delta(hy);
  let _block;
  let $1 = hx < 0.0;
  if ($1) {
    _block = [-1, (x0 - $int.to_float(mx)) * ddx];
  } else {
    _block = [1, (($int.to_float(mx) + 1.0) - x0) * ddx];
  }
  let $ = _block;
  let sx = $[0];
  let sdx = $[1];
  let _block$1;
  let $3 = hy < 0.0;
  if ($3) {
    _block$1 = [-1, (y0 - $int.to_float(my)) * ddy];
  } else {
    _block$1 = [1, (($int.to_float(my) + 1.0) - y0) * ddy];
  }
  let $2 = _block$1;
  let sy = $2[0];
  let sdy = $2[1];
  let maxt = clampf(divideFloat(1.6, env.ktan), 0.0, 18.0);
  return shadow_loop(mx, my, sdx, sdy, ddx, ddy, sx, sy, maxt, env.ktan, -1.0);
}

function los_loop(
  loop$mx,
  loop$my,
  loop$sdx,
  loop$sdy,
  loop$ddx,
  loop$ddy,
  loop$sx,
  loop$sy,
  loop$tx,
  loop$ty,
  loop$n
) {
  while (true) {
    let mx = loop$mx;
    let my = loop$my;
    let sdx = loop$sdx;
    let sdy = loop$sdy;
    let ddx = loop$ddx;
    let ddy = loop$ddy;
    let sx = loop$sx;
    let sy = loop$sy;
    let tx = loop$tx;
    let ty = loop$ty;
    let n = loop$n;
    let $ = (mx === tx) && (my === ty);
    if ($) {
      return $;
    } else {
      let $1 = sdx < sdy;
      if ($1) {
        let $2 = (sdx >= 1.0) || (n > 40);
        if ($2) {
          return $2;
        } else {
          let mx$1 = mx + sx;
          let $3 = ((mx$1 !== tx) || (my !== ty)) && $map.is_solid(
            $map.block_at(mx$1, my),
          );
          if ($3) {
            return false;
          } else {
            loop$mx = mx$1;
            loop$my = my;
            loop$sdx = sdx + ddx;
            loop$sdy = sdy;
            loop$ddx = ddx;
            loop$ddy = ddy;
            loop$sx = sx;
            loop$sy = sy;
            loop$tx = tx;
            loop$ty = ty;
            loop$n = n + 1;
          }
        }
      } else {
        let $2 = (sdy >= 1.0) || (n > 40);
        if ($2) {
          return $2;
        } else {
          let my$1 = my + sy;
          let $3 = ((mx !== tx) || (my$1 !== ty)) && $map.is_solid(
            $map.block_at(mx, my$1),
          );
          if ($3) {
            return false;
          } else {
            loop$mx = mx;
            loop$my = my$1;
            loop$sdx = sdx;
            loop$sdy = sdy + ddy;
            loop$ddx = ddx;
            loop$ddy = ddy;
            loop$sx = sx;
            loop$sy = sy;
            loop$tx = tx;
            loop$ty = ty;
            loop$n = n + 1;
          }
        }
      }
    }
  }
}

/**
 * Whether the straight line from (ax, ay) reaches the cell (tx, ty) without
 * crossing a solid cell (the target cell itself may be solid, e.g. glowstone).
 * 
 * @ignore
 */
function los(ax, ay, bx, by, tx, ty) {
  let dx = bx - ax;
  let dy = by - ay;
  let mx = fl(ax);
  let my = fl(ay);
  let ddx = delta(dx);
  let ddy = delta(dy);
  let _block;
  let $1 = dx < 0.0;
  if ($1) {
    _block = [-1, (ax - $int.to_float(mx)) * ddx];
  } else {
    _block = [1, (($int.to_float(mx) + 1.0) - ax) * ddx];
  }
  let $ = _block;
  let sx = $[0];
  let sdx = $[1];
  let _block$1;
  let $3 = dy < 0.0;
  if ($3) {
    _block$1 = [-1, (ay - $int.to_float(my)) * ddy];
  } else {
    _block$1 = [1, (($int.to_float(my) + 1.0) - ay) * ddy];
  }
  let $2 = _block$1;
  let sy = $2[0];
  let sdy = $2[1];
  return los_loop(mx, my, sdx, sdy, ddx, ddy, sx, sy, tx, ty, 0);
}

/**
 * Drifting cloud shadows on the ground (1 = clear sky above).
 * 
 * @ignore
 */
function cloud_shade(env, x, y) {
  let n = (0.5 + (0.25 * sin(
    ((x * 0.23) + (env.tf * 0.09)) + (1.3 * sin(y * 0.17)),
  ))) + (0.25 * sin(((y * 0.29) - (env.tf * 0.06)) + (1.1 * sin(x * 0.11))));
  return 1.0 - ((0.5 * env.clouds) * smooth(0.6, 0.85, n));
}

function edge_ao(cx, cy, dist) {
  let $ = $map.is_solid($map.block_at(cx, cy));
  if ($) {
    return 0.5 + (0.5 * smooth(0.0, 0.5, dist));
  } else {
    return 1.0;
  }
}

/**
 * Light reaching the floor at (x, y): ambient, sun/moon with shadows, lamps.
 * 
 * @ignore
 */
function floor_light(env, x, y) {
  let cx = fl(x);
  let cy = fl(y);
  let fx = x - $int.to_float(cx);
  let fy = y - $int.to_float(cy);
  let ao = ((edge_ao(cx - 1, cy, fx) * edge_ao(cx + 1, cy, 1.0 - fx)) * edge_ao(
    cx,
    cy - 1,
    fy,
  )) * edge_ao(cx, cy + 1, 1.0 - fy);
  let amb = cscale(env.amb, ao);
  let _block;
  let $ = env.key_on;
  if ($) {
    let lit = 1.0 - clampf(shadow_top(env, x, y) / 0.16, 0.0, 1.0);
    let k = (env.kz * lit) * cloud_shade(env, x, y);
    _block = cadd(amb, cscale(env.key, k));
  } else {
    _block = amb;
  }
  let sun = _block;
  return $list.fold(
    env.lamps,
    sun,
    (acc, l) => {
      let dx = l.x - x;
      let dy = l.y - y;
      let d2 = ((dx * dx) + (dy * dy)) + (light_z * light_z);
      let $1 = d2 < (l.radius * l.radius);
      if ($1) {
        let $2 = los(x, y, l.x, l.y, l.cx, l.cy);
        if ($2) {
          let d = sqrt(d2);
          let f = 1.0 - (divideFloat(d, l.radius));
          return cadd(
            acc,
            cscale(l.col, (f * f) * (0.35 + (divideFloat((0.65 * light_z), d)))),
          );
        } else {
          return acc;
        }
      } else {
        return acc;
      }
    },
  );
}

/**
 * Final display color (0..255) of a lit surface, fogged toward `hor`.
 * 
 * @ignore
 */
function finish(albedo, light, dist, env, hor) {
  let f = 1.0 - exp(0.0 - (clampf(dist - 1.5, 0.0, 200.0) * env.fog));
  let c = new Col(
    aces(albedo.r * light.r) * 255.0,
    aces(albedo.g * light.g) * 255.0,
    aces(albedo.b * light.b) * 255.0,
  );
  return cmix(c, hor, f);
}

function albedo(c) {
  let k = 1.0 / 255.0;
  return new Col(
    ($int.to_float(c[0]) * k) * 1.15,
    ($int.to_float(c[1]) * k) * 1.15,
    ($int.to_float(c[2]) * k) * 1.15,
  );
}

/**
 * Screen position of a world direction (azimuth, elevation in radians), if it
 * is in front of the camera.
 * 
 * @ignore
 */
function sky_point(env, az, elev) {
  let rel = wrap(az - env.cam);
  let $ = absf(rel) < 0.75;
  if ($) {
    let sx = (divideFloat(tan(rel), pl)) * 500.0;
    let sy = 0.0 - (divideFloat((tan(elev) * proj), cos(rel)));
    return new Ok([sx, sy]);
  } else {
    return new Error(undefined);
  }
}

/**
 * Lens flare streaking from the sun through the screen centre when the sun is
 * in view and not behind a wall.
 * 
 * @ignore
 */
function flare(env) {
  let horiz = sqrt((env.sunx * env.sunx) + (env.suny * env.suny));
  let elev = atan2(env.sunz, horiz);
  let $ = elev > 0.0;
  if ($) {
    let $1 = sky_point(env, atan2(env.suny, env.sunx), elev);
    if ($1 instanceof Ok) {
      let sx = $1[0][0];
      let sy = $1[0][1];
      let hx = divideFloat(env.sunx, horiz);
      let hy = divideFloat(env.suny, horiz);
      let _block;
      let $2 = first_block(env.px, env.py, hx, hy, 40.0);
      {
        let t = $2;
        if (t < 0.0) {
          _block = false;
        } else {
          let t$1 = $2;
          _block = elev < atan2(1.0 - eye, t$1);
        }
      }
      let blocked = _block;
      let $3 = (blocked || (absf(sx) > 520.0)) || (sy < -520.0);
      if ($3) {
        return $List$Empty$const;
      } else {
        let k = 1.0 - smooth(200.0, 520.0, sqrt((sx * sx) + (sy * sy)));
        let tint = cmix(
          new Col(255.0, 180.0, 90.0),
          new Col(200.0, 230.0, 255.0),
          env.day,
        );
        let at = (t) => { return [sx * (1.0 - t), sy * (1.0 - t)]; };
        let discs = listPrepend(
          [0.35, 22.0, 40.0, new Col(255.0, 210.0, 140.0)],
          listPrepend(
            [0.7, 12.0, 55.0, new Col(160.0, 255.0, 200.0)],
            listPrepend(
              [1.15, 40.0, 30.0, new Col(180.0, 160.0, 255.0)],
              listPrepend(
                [1.45, 18.0, 45.0, new Col(255.0, 150.0, 210.0)],
                listPrepend(
                  [1.9, 70.0, 22.0, new Col(140.0, 200.0, 255.0)],
                  $List$Empty$const,
                ),
              ),
            ),
          ),
        );
        return listPrepend(
          rect(-500.0, -500.0, 500.0, 500.0, rgba(tint, 26.0 * k)),
          $list.map(
            discs,
            (d) => {
              let $4 = at(d[0]);
              let px = $4[0];
              let py = $4[1];
              return ngon(px, py, d[1], 6, rgba(d[3], d[2] * (0.4 + (0.6 * k))));
            },
          ),
        );
      }
    } else {
      return $List$Empty$const;
    }
  } else {
    return $List$Empty$const;
  }
}

/**
 * Each visible lamp blooms: a hot core and stacked translucent halos.
 * 
 * @ignore
 */
function lamp_sprites(env) {
  let rx = 0.0 - env.diry;
  let ry = env.dirx;
  let _pipe = $map.lights();
  let _pipe$1 = $list.index_map(_pipe, (l, k) => { return [l, k]; });
  let _pipe$2 = $list.filter_map(
    _pipe$1,
    (pair) => {
      let l = pair[0];
      let k = pair[1];
      let dx = l.x - env.px;
      let dy = l.y - env.py;
      let depth = (dx * env.dirx) + (dy * env.diry);
      let lat = (dx * rx) + (dy * ry);
      let sx = (divideFloat(lat, (depth * pl))) * 500.0;
      let $ = (((depth > 0.25) && (depth < 30.0)) && (absf(sx) < 650.0)) && los(
        env.px,
        env.py,
        l.x,
        l.y,
        fl(l.x),
        fl(l.y),
      );
      if ($) {
        let c = new Col(
          $int.to_float(l.r),
          $int.to_float(l.g),
          $int.to_float(l.b),
        );
        return new Ok(
          new Sprite(
            depth,
            sx,
            divideFloat(((eye - light_z) * proj), depth),
            c,
            l.radius,
            k,
          ),
        );
      } else {
        return new Error(undefined);
      }
    },
  );
  let _pipe$3 = $list.sort(
    _pipe$2,
    (a, b) => { return $float.compare(b.depth, a.depth); },
  );
  return $list.flat_map(
    _pipe$3,
    (s) => {
      let flick = 0.85 + (0.15 * sin(
        ((env.tf * 3.7) + ($int.to_float(s.seed) * 1.9)) + (env.px * 2.0),
      ));
      let r = (divideFloat(260.0, s.depth)) * flick;
      let night = 0.45 + (0.55 * env.night);
      let hot = cmix(s.col, new Col(255.0, 250.0, 235.0), 0.6);
      return listPrepend(
        ngon(
          s.sx,
          s.sy,
          (((r * 2.6) * s.radius)) / 5.0,
          20,
          rgba(s.col, 10.0 * night),
        ),
        listPrepend(
          ngon(
            s.sx,
            s.sy,
            (((r * 1.5) * s.radius)) / 5.0,
            20,
            rgba(s.col, 16.0 * night),
          ),
          listPrepend(
            ngon(s.sx, s.sy, r * 0.8, 18, rgba(s.col, 30.0 * night)),
            listPrepend(
              ngon(s.sx, s.sy, r * 0.42, 16, rgba(s.col, 60.0)),
              listPrepend(
                poly(
                  listPrepend(
                    pt(s.sx, s.sy - (r * 0.34)),
                    listPrepend(
                      pt(s.sx + (r * 0.12), s.sy - (r * 0.02)),
                      listPrepend(
                        pt(s.sx + (r * 0.09), s.sy + (r * 0.1)),
                        listPrepend(
                          pt(s.sx, s.sy + (r * 0.14)),
                          listPrepend(
                            pt(s.sx - (r * 0.09), s.sy + (r * 0.1)),
                            listPrepend(
                              pt(s.sx - (r * 0.12), s.sy - (r * 0.02)),
                              $List$Empty$const,
                            ),
                          ),
                        ),
                      ),
                    ),
                  ),
                  rgba(hot, 230.0),
                ),
                listPrepend(
                  ngon(
                    s.sx,
                    s.sy + (r * 0.02),
                    r * 0.06,
                    10,
                    rgb(new Col(255.0, 255.0, 245.0)),
                  ),
                  $List$Empty$const,
                ),
              ),
            ),
          ),
        ),
      );
    },
  );
}

function cloud_loop(loop$env, loop$k, loop$acc) {
  while (true) {
    let env = loop$env;
    let k = loop$k;
    let acc = loop$acc;
    let $ = k >= 9;
    if ($) {
      return acc;
    } else {
      let az = ((hash(k + 500) * 2.0) * pi) + (env.tf * 0.025);
      let elev = 0.1 + (hash(k + 900) * 0.28);
      let _block;
      let $1 = sky_point(env, az, elev);
      if ($1 instanceof Ok) {
        let cx = $1[0][0];
        let cy = $1[0][1];
        let scale = 0.7 + (hash(k + 1300) * 0.8);
        let _block$1;
        let _pipe = new Col(255.0, 255.0, 255.0);
        let _pipe$1 = cmix(
          _pipe,
          new Col(255.0, 160.0, 130.0),
          (1.0 - env.day) + (env.night * 0.0),
        );
        _block$1 = cmix(_pipe$1, new Col(55.0, 62.0, 88.0), env.night);
        let lit = _block$1;
        let shadow = cscale(lit, 0.78);
        let a = 150.0 * (1.0 - (env.night * 0.7));
        let puffs = listPrepend(
          [-60.0, 8.0, 34.0],
          listPrepend(
            [-25.0, -6.0, 42.0],
            listPrepend(
              [18.0, -14.0, 48.0],
              listPrepend(
                [58.0, 0.0, 36.0],
                listPrepend(
                  [90.0, 10.0, 26.0],
                  listPrepend([0.0, 12.0, 40.0], $List$Empty$const),
                ),
              ),
            ),
          ),
        );
        let under = $list.map(
          puffs,
          (p) => {
            return ngon(
              cx + (p[0] * scale),
              cy + ((p[1] + 9.0) * scale),
              p[2] * scale,
              12,
              rgba(shadow, a * 0.7),
            );
          },
        );
        let top = $list.map(
          puffs,
          (p) => {
            return ngon(
              cx + (p[0] * scale),
              cy + (p[1] * scale),
              (p[2] * scale) * 0.82,
              12,
              rgba(lit, a),
            );
          },
        );
        _block = $list.flatten(
          listPrepend(
            top,
            listPrepend(under, listPrepend(acc, $List$Empty$const)),
          ),
        );
      } else {
        _block = acc;
      }
      let acc$1 = _block;
      loop$env = env;
      loop$k = k + 1;
      loop$acc = acc$1;
    }
  }
}

function clouds(env) {
  return cloud_loop(env, 0, $List$Empty$const);
}

/**
 * Sun and moon discs with halos (drawn behind the world; walls hide them).
 * 
 * @ignore
 */
function bodies(env) {
  let sun_elev = atan2(
    env.sunz,
    sqrt((env.sunx * env.sunx) + (env.suny * env.suny)),
  );
  let sun_az = atan2(env.suny, env.sunx);
  let _block;
  let $ = sun_elev > -0.08;
  if ($) {
    let $1 = sky_point(env, sun_az, sun_elev);
    if ($1 instanceof Ok) {
      let sx = $1[0][0];
      let sy = $1[0][1];
      let warm = 1.0 - smooth(0.0, 0.5, sun_elev);
      let core = cmix(
        new Col(255.0, 250.0, 225.0),
        new Col(255.0, 200.0, 120.0),
        warm,
      );
      let halo = cmix(
        new Col(255.0, 240.0, 200.0),
        new Col(255.0, 140.0, 60.0),
        warm,
      );
      _block = listPrepend(
        ngon(sx, sy, 230.0, 24, rgba(halo, 14.0)),
        listPrepend(
          ngon(sx, sy, 150.0, 24, rgba(halo, 22.0)),
          listPrepend(
            ngon(sx, sy, 95.0, 24, rgba(halo, 34.0)),
            listPrepend(
              ngon(sx, sy, 60.0, 24, rgba(halo, 55.0)),
              listPrepend(
                ngon(sx, sy, 40.0, 24, rgba(core, 120.0)),
                listPrepend(
                  ngon(sx, sy, 30.0, 24, rgb(core)),
                  $List$Empty$const,
                ),
              ),
            ),
          ),
        ),
      );
    } else {
      _block = $List$Empty$const;
    }
  } else {
    _block = $List$Empty$const;
  }
  let sun = _block;
  let moon_elev = 0.0 - sun_elev;
  let _block$1;
  let $1 = moon_elev > -0.08;
  if ($1) {
    let $2 = sky_point(env, sun_az + pi, moon_elev);
    if ($2 instanceof Ok) {
      let mx = $2[0][0];
      let my = $2[0][1];
      let sky_here = cmix(
        env.horizon,
        env.zenith,
        clampf(0.0 - (my / 500.0), 0.0, 1.0),
      );
      _block$1 = listPrepend(
        ngon(mx, my, 120.0, 24, rgba(new Col(150.0, 170.0, 230.0), 12.0)),
        listPrepend(
          ngon(mx, my, 70.0, 24, rgba(new Col(170.0, 190.0, 240.0), 20.0)),
          listPrepend(
            ngon(mx, my, 26.0, 24, rgb(new Col(236.0, 236.0, 222.0))),
            listPrepend(
              ngon(
                mx - 7.0,
                my - 5.0,
                6.0,
                10,
                rgb(new Col(205.0, 205.0, 192.0)),
              ),
              listPrepend(
                ngon(
                  mx + 6.0,
                  my + 8.0,
                  4.0,
                  10,
                  rgb(new Col(212.0, 212.0, 198.0)),
                ),
                listPrepend(
                  ngon(
                    mx + 3.0,
                    my - 10.0,
                    3.0,
                    8,
                    rgb(new Col(212.0, 212.0, 198.0)),
                  ),
                  listPrepend(
                    ngon(mx + 13.0, my - 6.0, 24.0, 24, rgba(sky_here, 235.0)),
                    $List$Empty$const,
                  ),
                ),
              ),
            ),
          ),
        ),
      );
    } else {
      _block$1 = $List$Empty$const;
    }
  } else {
    _block$1 = $List$Empty$const;
  }
  let moon = _block$1;
  return $list.append(sun, moon);
}

function aurora_loop(loop$env, loop$i, loop$acc) {
  while (true) {
    let env = loop$env;
    let i = loop$i;
    let acc = loop$acc;
    let n = 64;
    let $ = i >= n;
    if ($) {
      return acc;
    } else {
      let w = divideFloat(1000.0, $int.to_float(n));
      let x0 = -500.0 + ($int.to_float(i) * w);
      let camx = ((divideFloat(($int.to_float(i) + 0.5), $int.to_float(n))) * 2.0) - 1.0;
      let az = env.cam + atan2(camx * pl, 1.0);
      let tf = env.tf;
      let base = (0.2 + (0.07 * sin((az * 3.0) + (tf * 0.21)))) + (0.03 * sin(
        (az * 11.0) - (tf * 0.4),
      ));
      let tall = 0.16 + (0.1 * sin(((az * 5.0) + (tf * 0.33)) + 1.0));
      let y0 = 0.0 - (tan(base) * proj);
      let y1 = 0.0 - (tan(base + tall) * proj);
      let ribbon = smooth(-0.2, 0.8, sin((az * 4.0) + (tf * 0.15))) * (0.55 + (0.45 * sin(
        (az * 17.0) + (tf * 0.9),
      )));
      let a = (env.night * ribbon) * 70.0;
      let mid = mix(y0, y1, 0.45);
      loop$env = env;
      loop$i = i + 1;
      loop$acc = listPrepend(
        rect(
          x0,
          y1,
          (x0 + w) + 1.0,
          mid,
          rgba(new Col(170.0, 70.0, 255.0), a * 0.45),
        ),
        listPrepend(
          rect(
            x0,
            mid,
            (x0 + w) + 1.0,
            y0,
            rgba(new Col(60.0, 255.0, 160.0), a),
          ),
          listPrepend(
            rect(
              x0,
              y0 - 6.0,
              (x0 + w) + 1.0,
              y0 + 2.0,
              rgba(new Col(190.0, 255.0, 220.0), a * 0.9),
            ),
            acc,
          ),
        ),
      );
    }
  }
}

/**
 * Aurora curtains rippling across the night sky.
 * 
 * @ignore
 */
function aurora(env) {
  let $ = env.night < 0.3;
  if ($) {
    return $List$Empty$const;
  } else {
    return aurora_loop(env, 0, $List$Empty$const);
  }
}

function star_loop(loop$env, loop$k, loop$acc) {
  while (true) {
    let env = loop$env;
    let k = loop$k;
    let acc = loop$acc;
    let $ = k >= 420;
    if ($) {
      return acc;
    } else {
      let az = ((hash(k) * 2.0) * pi) + (env.tf * 0.012);
      let elev = 0.02 + (pow(hash(k + 7777), 1.3) * 0.62);
      let _block;
      let $1 = sky_point(env, az, elev);
      if ($1 instanceof Ok) {
        let sx = $1[0][0];
        let sy = $1[0][1];
        let b = hash(k + 3131);
        let tw = 0.55 + (0.45 * sin((env.tf * 1.9) + ($int.to_float(k) * 2.3)));
        let a = ((env.night * tw) * (90.0 + (165.0 * b))) * smooth(
          0.0,
          0.12,
          elev,
        );
        let _block$1;
        let $2 = k % 7;
        if ($2 === 0) {
          _block$1 = new Col(255.0, 200.0, 170.0);
        } else if ($2 === 1) {
          _block$1 = new Col(180.0, 205.0, 255.0);
        } else {
          _block$1 = new Col(240.0, 240.0, 255.0);
        }
        let tint = _block$1;
        let r = 0.9 + ((b * b) * 2.6);
        let star = poly(
          listPrepend(
            pt(sx, sy - r),
            listPrepend(
              pt(sx + r, sy),
              listPrepend(
                pt(sx, sy + r),
                listPrepend(pt(sx - r, sy), $List$Empty$const),
              ),
            ),
          ),
          rgba(tint, a),
        );
        let $3 = b > 0.93;
        if ($3) {
          _block = listPrepend(
            star,
            listPrepend(
              poly(
                listPrepend(
                  pt(sx - 7.0, sy),
                  listPrepend(
                    pt(sx, sy - 0.8),
                    listPrepend(
                      pt(sx + 7.0, sy),
                      listPrepend(pt(sx, sy + 0.8), $List$Empty$const),
                    ),
                  ),
                ),
                rgba(tint, a * 0.5),
              ),
              listPrepend(
                poly(
                  listPrepend(
                    pt(sx, sy - 7.0),
                    listPrepend(
                      pt(sx + 0.8, sy),
                      listPrepend(
                        pt(sx, sy + 7.0),
                        listPrepend(pt(sx - 0.8, sy), $List$Empty$const),
                      ),
                    ),
                  ),
                  rgba(tint, a * 0.5),
                ),
                acc,
              ),
            ),
          );
        } else {
          _block = listPrepend(star, acc);
        }
      } else {
        _block = acc;
      }
      let acc$1 = _block;
      loop$env = env;
      loop$k = k + 1;
      loop$acc = acc$1;
    }
  }
}

function stars(env) {
  let $ = env.night < 0.02;
  if ($) {
    return $List$Empty$const;
  } else {
    return star_loop(env, 0, $List$Empty$const);
  }
}

function sky_column(loop$env, loop$hor, loop$x0, loop$x1, loop$j, loop$acc) {
  while (true) {
    let env = loop$env;
    let hor = loop$hor;
    let x0 = loop$x0;
    let x1 = loop$x1;
    let j = loop$j;
    let acc = loop$acc;
    let $ = j >= sky_bands;
    if ($) {
      return acc;
    } else {
      let f0 = divideFloat($int.to_float(j), $int.to_float(sky_bands));
      let f1 = divideFloat($int.to_float(j + 1), $int.to_float(sky_bands));
      let y0 = 0.0 - ((500.0 * f0) * f0);
      let y1 = 0.0 - ((500.0 * f1) * f1);
      let fm = (f0 + f1) / 2.0;
      let c = cmix(hor, env.zenith, pow(fm, 0.7));
      loop$env = env;
      loop$hor = hor;
      loop$x0 = x0;
      loop$x1 = x1;
      loop$j = j + 1;
      loop$acc = listPrepend(
        rect(x0, y1 - 1.0, x1, $float.min(y0 + 8.0, 0.0), rgb(c)),
        acc,
      );
    }
  }
}

function sky(loop$env, loop$i, loop$acc) {
  while (true) {
    let env = loop$env;
    let i = loop$i;
    let acc = loop$acc;
    let $ = i >= sky_cols;
    if ($) {
      return acc;
    } else {
      let w = divideFloat(1000.0, $int.to_float(sky_cols));
      let x0 = -500.0 + ($int.to_float(i) * w);
      let camx = ((divideFloat(
        ($int.to_float(i) + 0.5),
        $int.to_float(sky_cols)
      )) * 2.0) - 1.0;
      let az = env.cam + atan2(camx * pl, 1.0);
      let hor = horizon_at(env, az);
      loop$env = env;
      loop$i = i + 1;
      loop$acc = sky_column(env, hor, x0, (x0 + w) + 2.0, 0, acc);
    }
  }
}

/**
 * The display color of wall `w` at height z (texture row v).
 * 
 * @ignore
 */
function wall_color(env, hor, w, zm, v) {
  let alb = albedo($map.texel(w.id, w.u, v));
  let $ = w.glows;
  if ($) {
    let k = ((w.pulse * 255.0)) / 1.15;
    let c = new Col(alb.r * k, alb.g * k, alb.b * k);
    let f = 1.0 - exp(
      0.0 - ((clampf(w.dist - 1.5, 0.0, 200.0) * env.fog) * 0.4),
    );
    return cmix(c, hor, f);
  } else {
    let ao = 0.55 + (0.45 * smooth(0.0, 0.35, zm));
    let lit = smooth(-0.04, 0.04, zm - w.shadow_h);
    let light = cadd(cscale(env.amb, w.face * ao), cscale(w.key, lit));
    let light$1 = $list.fold(
      w.lamps,
      light,
      (acc, l) => {
        let dz = light_z - zm;
        let d = sqrt(l.dh2 + (dz * dz));
        let $1 = d < l.radius;
        if ($1) {
          let f = 1.0 - (divideFloat(d, l.radius));
          return cadd(
            acc,
            cscale(l.col, (f * f) * (0.3 + (divideFloat((0.7 * l.ndot), d)))),
          );
        } else {
          return acc;
        }
      },
    );
    return finish(alb, light$1, w.dist, env, hor);
  }
}

function wall_segments(loop$env, loop$hor, loop$w, loop$segs, loop$j, loop$acc) {
  while (true) {
    let env = loop$env;
    let hor = loop$hor;
    let w = loop$w;
    let segs = loop$segs;
    let j = loop$j;
    let acc = loop$acc;
    let $ = j >= segs;
    if ($) {
      return acc;
    } else {
      let sf = $int.to_float(segs);
      let zt = w.h * (1.0 - (divideFloat($int.to_float(j), sf)));
      let zb = w.h * (1.0 - (divideFloat($int.to_float(j + 1), sf)));
      let yt = divideFloat(((eye - zt) * proj), w.perp);
      let yb = divideFloat(((eye - zb) * proj), w.perp);
      let _block;
      let $1 = (yb < -500.0) || (yt > 500.0);
      if ($1) {
        _block = acc;
      } else {
        let zm = (zt + zb) / 2.0;
        let v = w.h - zm;
        let v$1 = v - ffloor(v);
        let c = wall_color(env, hor, w, zm, v$1);
        _block = listPrepend(
          rect(
            w.x0,
            clampf(yt, -501.0, 501.0) - 0.6,
            w.x1,
            clampf(yb, -501.0, 501.0) + 0.6,
            rgb(c),
          ),
          acc,
        );
      }
      let acc$1 = _block;
      loop$env = env;
      loop$hor = hor;
      loop$w = w;
      loop$segs = segs;
      loop$j = j + 1;
      loop$acc = acc$1;
    }
  }
}

/**
 * One floor sample: lit ground, a mirror-like rippling water surface that
 * reflects the sky and the very wall this column looks at, or glowing lava.
 * 
 * @ignore
 */
function floor_sample(env, hor, wall, az, ym, d, wx, wy, rlen) {
  let dist = d * rlen;
  let $ = $map.is_water_at(wx, wy);
  if ($) {
    let tf = env.tf;
    let rip = sin(
      ((wx * 5.1) + (sin((wy * 2.3) + (tf * 0.4)) * 1.7)) + (tf * 1.3),
    ) * sin(((wy * 4.3) - (tf * 0.9)) + (sin(wx * 1.9) * 1.2));
    let z = (eye * ((divideFloat(wall.perp, d)) - 1.0)) + (rip * 0.07);
    let _block;
    let $1 = z < wall.h;
    if ($1) {
      let v = wall.h - z;
      _block = cscale(
        wall_color(env, hor, wall, clampf(z, 0.0, wall.h), v - ffloor(v)),
        0.92,
      );
    } else {
      let f = clampf((ym / 500.0) + (rip * 0.03), 0.0, 1.0);
      _block = cmix(hor, env.zenith, pow(f, 0.7));
    }
    let mirror = _block;
    let body = finish(
      albedo($map.floor_color(wx, wy)),
      floor_light(env, wx, wy),
      dist,
      env,
      hor,
    );
    let fres = 0.62 + (0.33 * smooth(0.6, 7.0, d));
    let c = cmix(body, mirror, fres);
    let face = (1.0 + cos(az - atan2(env.ky, env.kx))) / 2.0;
    let _block$1;
    let $2 = env.key_on;
    if ($2) {
      _block$1 = (smooth(0.55, 0.95, rip) * pow(face, 6.0)) * smooth(
        0.0,
        0.2,
        env.kz,
      );
    } else {
      _block$1 = 0.0;
    }
    let glint = _block$1;
    let gc = cscale(env.key, 150.0 * glint);
    let c$1 = cadd(c, gc);
    let c$2 = cadd(
      c$1,
      cscale(
        cmix(hor, new Col(255.0, 255.0, 255.0), 0.5),
        0.22 * smooth(0.35, 1.0, rip),
      ),
    );
    let k = 1.0 + (rip * 0.14);
    return new Col(c$2.r * k, c$2.g * k, c$2.b * k);
  } else {
    let $1 = $map.is_lava_at(wx, wy);
    if ($1) {
      let tf = env.tf;
      let n = sin(((wx * 3.1) + (tf * 0.5)) + sin(wy * 2.0)) * sin(
        (wy * 2.7) - (tf * 0.4),
      );
      let alb = albedo($map.floor_color(wx, wy));
      let hot = 0.9 + (0.6 * smooth(-0.3, 0.9, n));
      let c = new Col(
        aces((alb.r * hot) * 1.6) * 255.0,
        aces((alb.g * hot) * 1.2) * 255.0,
        aces(alb.b * hot) * 255.0,
      );
      let c$1 = cadd(
        c,
        cscale(new Col(255.0, 220.0, 120.0), smooth(0.75, 1.0, n) * 0.5),
      );
      let f = 1.0 - exp(
        0.0 - ((clampf(dist - 1.5, 0.0, 200.0) * env.fog) * 0.4),
      );
      return cmix(c$1, hor, f);
    } else {
      return finish(
        albedo($map.floor_color(wx, wy)),
        floor_light(env, wx, wy),
        dist,
        env,
        hor,
      );
    }
  }
}

function floor_column(
  loop$env,
  loop$hor,
  loop$wall,
  loop$az,
  loop$rows,
  loop$x0,
  loop$x1,
  loop$bottom,
  loop$rdx,
  loop$rdy,
  loop$rlen,
  loop$acc
) {
  while (true) {
    let env = loop$env;
    let hor = loop$hor;
    let wall = loop$wall;
    let az = loop$az;
    let rows = loop$rows;
    let x0 = loop$x0;
    let x1 = loop$x1;
    let bottom = loop$bottom;
    let rdx = loop$rdx;
    let rdy = loop$rdy;
    let rlen = loop$rlen;
    let acc = loop$acc;
    if (rows instanceof $Empty) {
      return acc;
    } else {
      let rest = rows.tail;
      let a = rows.head[0];
      let b = rows.head[1];
      let $ = b <= bottom;
      if ($) {
        loop$env = env;
        loop$hor = hor;
        loop$wall = wall;
        loop$az = az;
        loop$rows = rest;
        loop$x0 = x0;
        loop$x1 = x1;
        loop$bottom = bottom;
        loop$rdx = rdx;
        loop$rdy = rdy;
        loop$rlen = rlen;
        loop$acc = acc;
      } else {
        let _block;
        let $1 = a < bottom;
        if ($1) {
          _block = bottom;
        } else {
          _block = a;
        }
        let top = _block;
        let ym = (top + b) / 2.0;
        let d = divideFloat((eye * proj), ym);
        let wx = env.px + (rdx * d);
        let wy = env.py + (rdy * d);
        let c = floor_sample(env, hor, wall, az, ym, d, wx, wy, rlen);
        let v = rect(x0, top - 0.6, x1, b + 0.6, rgb(c));
        loop$env = env;
        loop$hor = hor;
        loop$wall = wall;
        loop$az = az;
        loop$rows = rest;
        loop$x0 = x0;
        loop$x1 = x1;
        loop$bottom = bottom;
        loop$rdx = rdx;
        loop$rdy = rdy;
        loop$rlen = rlen;
        loop$acc = listPrepend(v, acc);
      }
    }
  }
}

/**
 * Bloom around a glowing block: a translucent tint above and below it.
 * 
 * @ignore
 */
function wall_glow(env, hit, perp, x0, x1) {
  let $ = $map.emissive(hit.id);
  if ($) {
    let h = $map.block_height(hit.id);
    let $1 = $map.texel(hit.id, 0.5, 0.5);
    let r = $1[0];
    let g = $1[1];
    let b = $1[2];
    let c = new Col($int.to_float(r), $int.to_float(g), $int.to_float(b));
    let yt = divideFloat(((eye - h) * proj), perp);
    let yb = divideFloat((eye * proj), perp);
    let pad = (yb - yt) * 0.22;
    let a = 40.0 * (0.5 + (0.5 * env.night));
    return listPrepend(
      rect(x0, yt - pad, x1, yt, rgba(c, a)),
      listPrepend(rect(x0, yb, x1, yb + pad, rgba(c, a)), $List$Empty$const),
    );
  } else {
    return $List$Empty$const;
  }
}

function make_wall(env, hit, perp, x0, x1, rdx, rdy, rlen) {
  let hx = env.px + (rdx * perp);
  let hy = env.py + (rdy * perp);
  let _block;
  let $1 = hit.side;
  if ($1 === 0) {
    let u = hy - ffloor(hy);
    _block = [
      $int.to_float(0 - hit.sx),
      0.0,
      (() => {
        let $2 = hit.sx > 0;
        if ($2) {
          return 1.0 - u;
        } else {
          return u;
        }
      })(),
    ];
  } else {
    let u = hx - ffloor(hx);
    _block = [
      0.0,
      $int.to_float(0 - hit.sy),
      (() => {
        let $2 = hit.sy < 0;
        if ($2) {
          return 1.0 - u;
        } else {
          return u;
        }
      })(),
    ];
  }
  let $ = _block;
  let nx = $[0];
  let ny = $[1];
  let u = $[2];
  let ox = hx + (nx * 0.003);
  let oy = hy + (ny * 0.003);
  let dist = perp * rlen;
  let _block$1;
  let $2 = env.key_on;
  if ($2) {
    _block$1 = clampf((nx * env.kx) + (ny * env.ky), 0.0, 1.0);
  } else {
    _block$1 = 0.0;
  }
  let lam = _block$1;
  let _block$2;
  let $3 = lam > 0.0;
  if ($3) {
    _block$2 = shadow_top(env, ox, oy);
  } else {
    _block$2 = 2.0;
  }
  let shadow_h = _block$2;
  let key = cscale(env.key, lam * cloud_shade(env, ox, oy));
  let _block$3;
  let $4 = hit.side;
  if ($4 === 0) {
    _block$3 = 1.0;
  } else {
    _block$3 = 0.82;
  }
  let face = _block$3;
  let lamps = $list.fold(
    env.lamps,
    $List$Empty$const,
    (ls, l) => {
      let dx = l.x - ox;
      let dy = l.y - oy;
      let dh2 = (dx * dx) + (dy * dy);
      let ndot = (dx * nx) + (dy * ny);
      let $5 = ((dh2 < (l.radius * l.radius)) && (ndot > 0.0)) && los(
        ox,
        oy,
        l.x,
        l.y,
        l.cx,
        l.cy,
      );
      if ($5) {
        return listPrepend(new WallLamp(l.col, dh2, ndot, l.radius), ls);
      } else {
        return ls;
      }
    },
  );
  let h = $map.block_height(hit.id);
  let lineh = (divideFloat(proj, perp)) * h;
  let _block$4;
  let $5 = $float.round(lineh / 11.0);
  {
    let s = $5;
    if (s < 2) {
      _block$4 = 2;
    } else {
      let s$1 = $5;
      if (s$1 > 24) {
        _block$4 = 24;
      } else {
        _block$4 = $5;
      }
    }
  }
  let segs = _block$4;
  let glows = $map.emissive(hit.id);
  let pulse = 0.85 + (0.15 * sin(
    (env.tf * 2.3) + $int.to_float(hit.mx * 7 + hit.my * 3),
  ));
  return new Wall(
    hit.id,
    h,
    u,
    perp,
    dist,
    x0,
    x1,
    key,
    shadow_h,
    face,
    lamps,
    glows,
    pulse,
    segs,
  );
}

function column(env, rows, i, acc) {
  let w = divideFloat(1000.0, $int.to_float(cols));
  let x0 = -500.0 + ($int.to_float(i) * w);
  let x1 = (x0 + w) + 1.6;
  let camx = ((divideFloat(($int.to_float(i) + 0.5), $int.to_float(cols))) * 2.0) - 1.0;
  let rdx = env.dirx - ((env.diry * pl) * camx);
  let rdy = env.diry + ((env.dirx * pl) * camx);
  let rlen = sqrt((rdx * rdx) + (rdy * rdy));
  let hor = horizon_at(env, atan2(rdy, rdx));
  let hit = cast(env.px, env.py, rdx, rdy);
  let _block;
  let $ = hit.perp < 0.02;
  if ($) {
    _block = 0.02;
  } else {
    _block = hit.perp;
  }
  let perp = _block;
  let bottom = divideFloat((eye * proj), perp);
  let wall = make_wall(env, hit, perp, x0, x1, rdx, rdy, rlen);
  let acc$1 = $list.append(wall_glow(env, hit, perp, x0, x1), acc);
  let az = atan2(rdy, rdx);
  let acc$2 = floor_column(
    env,
    hor,
    wall,
    az,
    rows,
    x0,
    x1,
    bottom,
    rdx,
    rdy,
    rlen,
    acc$1,
  );
  return wall_segments(env, hor, wall, wall.segs, 0, acc$2);
}

function columns(loop$env, loop$rows, loop$i, loop$acc) {
  while (true) {
    let env = loop$env;
    let rows = loop$rows;
    let i = loop$i;
    let acc = loop$acc;
    let $ = i >= cols;
    if ($) {
      return acc;
    } else {
      loop$env = env;
      loop$rows = rows;
      loop$i = i + 1;
      loop$acc = column(env, rows, i, acc);
    }
  }
}

/**
 * Screen y edges of the floor rows, from the horizon to the bottom; rows get
 * taller toward the viewer.
 * 
 * @ignore
 */
function floor_rows(loop$k, loop$n, loop$acc) {
  while (true) {
    let k = loop$k;
    let n = loop$n;
    let acc = loop$acc;
    let $ = k >= n;
    if ($) {
      return $list.reverse(acc);
    } else {
      let a = 500.0 * pow(divideFloat($int.to_float(k), $int.to_float(n)), 1.45);
      let b = 500.0 * pow(
        divideFloat($int.to_float(k + 1), $int.to_float(n)),
        1.45,
      );
      loop$k = k + 1;
      loop$n = n;
      loop$acc = listPrepend([a, b], acc);
    }
  }
}

/**
 * The view from camera (x, y in blocks, angle in degrees) at time of day
 * `time` (0..100, 50 = noon), as a list of draw-language Path values
 * (plain Paths or Colored(Path, Rgb/Rgba)). The canvas is a 1000 x 1000 world
 * centred on the origin, y pointing down.
 */
export function view(x, y, angle, time) {
  let env = setup(x, y, angle, time);
  let rows = floor_rows(0, 44, $List$Empty$const);
  let world = columns(env, rows, 0, $List$Empty$const);
  return $list.flatten(
    listPrepend(
      sky(env, 0, $List$Empty$const),
      listPrepend(
        stars(env),
        listPrepend(
          aurora(env),
          listPrepend(
            bodies(env),
            listPrepend(
              clouds(env),
              listPrepend(
                world,
                listPrepend(
                  lamp_sprites(env),
                  listPrepend(flare(env), $List$Empty$const),
                ),
              ),
            ),
          ),
        ),
      ),
    ),
  );
}

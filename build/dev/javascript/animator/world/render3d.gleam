//// Extension (RENDER lane): the first-person renderer for the Minefinity world.
////
//// A Wolfenstein-style DDA raycaster that paints the view as ordinary
//// draw-language values: one textured, lit column per screen strip, a
//// perspective floor cast per column, and a sky dome with a sun, moon, stars,
//// aurora and clouds that follow the time of day. Every surface sample is lit by
//// the sun (or moon) with real grid shadows, by each point light with its own
//// shadow ray, then tone-mapped and fogged toward the horizon color.

import evaluator.{type Value, VData, VInt, VList}
import gleam/float
import gleam/int
import gleam/list
import world/map

// ---------------------------------------------------------------- constants

const pi = 3.141592653589793

/// Screen columns cast per frame.
const cols = 150

/// Camera eye height in blocks (walls are one block tall).
const eye = 0.5

/// Half-width of the view plane: tan(fov / 2), a 70 degree field of view.
const pl = 0.7

/// Projection scale: world units per (lateral / depth), 500 / pl.
const proj = 714.2857

/// Height of a point light above the floor.
const light_z = 0.62

/// Farthest a ray travels, in cell steps.
const max_steps = 96

// ---------------------------------------------------------------- math ffi

@external(javascript, "./render_ffi.mjs", "sin")
fn sin(x: Float) -> Float

@external(javascript, "./render_ffi.mjs", "cos")
fn cos(x: Float) -> Float

@external(javascript, "./render_ffi.mjs", "tan")
fn tan(x: Float) -> Float

@external(javascript, "./render_ffi.mjs", "sqrt")
fn sqrt(x: Float) -> Float

@external(javascript, "./render_ffi.mjs", "floor")
fn ffloor(x: Float) -> Float

@external(javascript, "./render_ffi.mjs", "exp")
fn exp(x: Float) -> Float

@external(javascript, "./render_ffi.mjs", "atan2")
fn atan2(y: Float, x: Float) -> Float

@external(javascript, "./render_ffi.mjs", "pow")
fn pow(x: Float, y: Float) -> Float

@external(javascript, "./render_ffi.mjs", "hash")
fn hash(n: Int) -> Float

fn fl(x: Float) -> Int {
  float.truncate(ffloor(x))
}

fn clampf(x: Float, lo: Float, hi: Float) -> Float {
  case x <. lo {
    True -> lo
    False ->
      case x >. hi {
        True -> hi
        False -> x
      }
  }
}

fn mix(a: Float, b: Float, t: Float) -> Float {
  a +. { b -. a } *. t
}

fn smooth(e0: Float, e1: Float, x: Float) -> Float {
  let t = clampf({ x -. e0 } /. { e1 -. e0 }, 0.0, 1.0)
  t *. t *. { 3.0 -. 2.0 *. t }
}

fn absf(x: Float) -> Float {
  case x <. 0.0 {
    True -> 0.0 -. x
    False -> x
  }
}

/// An angle wrapped into [-pi, pi].
fn wrap(a: Float) -> Float {
  let t = a +. pi
  t -. 2.0 *. pi *. ffloor(t /. { 2.0 *. pi }) -. pi
}

// ---------------------------------------------------------------- colors

type Col {
  Col(r: Float, g: Float, b: Float)
}

fn cmix(a: Col, b: Col, t: Float) -> Col {
  Col(mix(a.r, b.r, t), mix(a.g, b.g, t), mix(a.b, b.b, t))
}

fn cscale(a: Col, k: Float) -> Col {
  Col(a.r *. k, a.g *. k, a.b *. k)
}

fn cadd(a: Col, b: Col) -> Col {
  Col(a.r +. b.r, a.g +. b.g, a.b +. b.b)
}

/// ACES filmic curve: linear light to display 0..1.
fn aces(x: Float) -> Float {
  let x = case x <. 0.0 {
    True -> 0.0
    False -> x
  }
  clampf(
    { x *. { 2.51 *. x +. 0.03 } } /. { x *. { 2.43 *. x +. 0.59 } +. 0.14 },
    0.0,
    1.0,
  )
}

// ---------------------------------------------------------------- values

@external(javascript, "./render_ffi.mjs", "cached")
fn cached(key: Float, arg: a, make: fn(a) -> Value) -> Value

fn vint(n: Int) -> Value {
  cached(int.to_float(n), n, VInt)
}

fn pt(x: Float, y: Float) -> Value {
  let xi = float.round(x)
  let yi = float.round(y)
  // keys 1e6.. for points, 1e10.. for colors; plain ints below 1e6
  cached(
    1.0e6 +. int.to_float({ xi + 2048 } * 8192 + yi + 2048),
    #(xi, yi),
    fn(p) { VData("Point", [vint(p.0), vint(p.1)]) },
  )
}

fn chan(x: Float) -> Int {
  int.clamp(float.round(x), 0, 255)
}

fn rgb(c: Col) -> Value {
  let r = chan(c.r)
  let g = chan(c.g)
  let b = chan(c.b)
  cached(1.0e10 +. int.to_float({ r * 256 + g } * 256 + b), #(r, g, b), fn(c) {
    VData("Rgb", [vint(c.0), vint(c.1), vint(c.2)])
  })
}

fn rgba(c: Col, a: Float) -> Value {
  let r = chan(c.r)
  let g = chan(c.g)
  let b = chan(c.b)
  let a = chan(a)
  cached(
    2.0e10
      +. int.to_float({ r * 256 + g } * 256 + b)
      *. 256.0
      +. int.to_float(a),
    #(r, g, b, a),
    fn(c) { VData("Rgba", [vint(c.0), vint(c.1), vint(c.2), vint(c.3)]) },
  )
}

fn poly(points: List(Value), color: Value) -> Value {
  VData("Colored", [
    VData("Path", [VData("Poly", [VList(points)]), vint(0), vint(0), vint(0)]),
    color,
  ])
}

fn rect(x0: Float, y0: Float, x1: Float, y1: Float, color: Value) -> Value {
  poly([pt(x0, y0), pt(x1, y0), pt(x1, y1), pt(x0, y1)], color)
}

/// A regular n-gon (a cheap circle) of radius r around (cx, cy).
fn ngon(cx: Float, cy: Float, r: Float, n: Int, color: Value) -> Value {
  poly(ngon_points(cx, cy, r, r, n, 0, []), color)
}

fn ngon_points(
  cx: Float,
  cy: Float,
  rx: Float,
  ry: Float,
  n: Int,
  k: Int,
  acc: List(Value),
) -> List(Value) {
  case k >= n {
    True -> acc
    False -> {
      let a = 2.0 *. pi *. int.to_float(k) /. int.to_float(n)
      ngon_points(cx, cy, rx, ry, n, k + 1, [
        pt(cx +. rx *. cos(a), cy +. ry *. sin(a)),
        ..acc
      ])
    }
  }
}

// ---------------------------------------------------------------- scene setup

/// A point light prepared for shading: color premultiplied by intensity.
type Lamp {
  Lamp(x: Float, y: Float, cx: Int, cy: Int, col: Col, radius: Float)
}

type Env {
  Env(
    px: Float,
    py: Float,
    cam: Float,
    dirx: Float,
    diry: Float,
    tf: Float,
    // key light (sun by day, moon by night): unit 3D direction toward it
    kx: Float,
    ky: Float,
    kz: Float,
    khx: Float,
    khy: Float,
    ktan: Float,
    key_on: Bool,
    key: Col,
    clouds: Float,
    amb: Col,
    zenith: Col,
    horizon: Col,
    glow: Col,
    sun_az: Float,
    glow_amt: Float,
    night: Float,
    day: Float,
    fog: Float,
    lamps: List(Lamp),
    sunx: Float,
    suny: Float,
    sunz: Float,
  )
}

fn setup(px: Float, py: Float, angle: Float, time: Int) -> Env {
  let tm = case time % 100 {
    m if m < 0 -> m + 100
    m -> m
  }
  let tf = int.to_float(tm)
  let cam = angle *. pi /. 180.0
  // The sun rises at 25, peaks at 50 (55 degrees up), sets at 75.
  let phi = { tf -. 25.0 } /. 50.0 *. pi
  let tilt = 0.96
  let ce = cos(phi)
  let se = sin(phi)
  // east axis turned 30 degrees so shadows never line up with the grid
  let ex = cos(0.52)
  let ey = sin(0.52)
  let sunx = ex *. ce -. ey *. se *. cos(tilt)
  let suny = ey *. ce +. ex *. se *. cos(tilt)
  let sunz = se *. sin(tilt)
  let moon_up = sunz <. -0.02
  let #(kx, ky, kz) = case moon_up {
    True -> #(0.0 -. sunx, 0.0 -. suny, 0.0 -. sunz)
    False -> #(sunx, suny, sunz)
  }
  let kh = sqrt(kx *. kx +. ky *. ky)
  let kh = case kh <. 0.0001 {
    True -> 0.0001
    False -> kh
  }
  let day = smooth(-0.12, 0.22, sunz)
  let night = 1.0 -. smooth(-0.25, 0.02, sunz)
  let twi = 1.0 -. smooth(0.0, 0.38, absf(sunz +. 0.03))
  let key = case moon_up {
    True -> cscale(Col(0.38, 0.5, 0.85), smooth(0.0, 0.2, kz))
    False ->
      cscale(
        cmix(Col(2.4, 0.95, 0.42), Col(2.35, 2.2, 1.9), smooth(0.04, 0.5, sunz)),
        smooth(-0.01, 0.12, sunz),
      )
  }
  let amb =
    Col(0.06, 0.075, 0.16)
    |> cmix(Col(0.27, 0.32, 0.44), day)
    |> cadd(cscale(Col(0.16, 0.07, 0.1), twi))
  let zenith =
    Col(3.0, 5.0, 18.0)
    |> cmix(Col(45.0, 105.0, 215.0), day)
    |> cmix(Col(64.0, 52.0, 128.0), twi *. 0.65)
  let horizon =
    Col(16.0, 24.0, 52.0)
    |> cmix(Col(170.0, 210.0, 244.0), day)
    |> cmix(Col(250.0, 128.0, 82.0), twi *. 0.7)
  let glow = case sunz >. -0.2 {
    True -> cmix(Col(255.0, 150.0, 70.0), Col(255.0, 246.0, 220.0), day)
    False -> Col(90.0, 110.0, 160.0)
  }
  let glow_amt = case sunz >. -0.2 {
    True -> twi *. 0.95 +. day *. 0.35
    False -> 0.25
  }
  let sun_az = case sunz >. -0.2 {
    True -> atan2(suny, sunx)
    False -> atan2(0.0 -. suny, 0.0 -. sunx)
  }
  let lamps =
    map.lights()
    |> list.filter(fn(l) {
      let dx = l.x -. px
      let dy = l.y -. py
      dx *. dx +. dy *. dy <. { l.radius +. 24.0 } *. { l.radius +. 24.0 }
    })
    |> list.map(fn(l) {
      let k = 2.4 /. 255.0
      Lamp(
        l.x,
        l.y,
        fl(l.x),
        fl(l.y),
        Col(
          int.to_float(l.r) *. k,
          int.to_float(l.g) *. k,
          int.to_float(l.b) *. k,
        ),
        l.radius,
      )
    })
  Env(
    px:,
    py:,
    cam:,
    dirx: cos(cam),
    diry: sin(cam),
    tf:,
    kx:,
    ky:,
    kz:,
    khx: kx /. kh,
    khy: ky /. kh,
    ktan: kz /. kh,
    key_on: kz >. 0.015,
    key:,
    clouds: case moon_up {
      True -> 0.0
      False -> 1.0
    },
    amb:,
    zenith:,
    horizon:,
    glow:,
    sun_az:,
    glow_amt:,
    night:,
    day:,
    fog: mix(0.085, 0.05, day),
    lamps:,
    sunx:,
    suny:,
    sunz:,
  )
}

/// The horizon color looking along world azimuth `az`, warmed toward the sun.
fn horizon_at(env: Env, az: Float) -> Col {
  let c = { 1.0 +. cos(az -. env.sun_az) } /. 2.0
  let g = c *. c *. c *. c *. c *. env.glow_amt
  cmix(env.horizon, env.glow, clampf(g, 0.0, 1.0))
}

// ---------------------------------------------------------------- grid rays

type Hit {
  Hit(perp: Float, side: Int, mx: Int, my: Int, id: Int, sx: Int, sy: Int)
}

fn delta(d: Float) -> Float {
  case d == 0.0 {
    True -> 1.0e30
    False -> absf(1.0 /. d)
  }
}

/// DDA from (px, py) along (rdx, rdy) to the first solid cell. `perp` is in
/// units of the ray vector, which makes it the perpendicular wall distance for
/// camera rays.
fn cast(px: Float, py: Float, rdx: Float, rdy: Float) -> Hit {
  let mx = fl(px)
  let my = fl(py)
  let ddx = delta(rdx)
  let ddy = delta(rdy)
  let #(sx, sdx) = case rdx <. 0.0 {
    True -> #(-1, { px -. int.to_float(mx) } *. ddx)
    False -> #(1, { int.to_float(mx) +. 1.0 -. px } *. ddx)
  }
  let #(sy, sdy) = case rdy <. 0.0 {
    True -> #(-1, { py -. int.to_float(my) } *. ddy)
    False -> #(1, { int.to_float(my) +. 1.0 -. py } *. ddy)
  }
  dda(mx, my, sdx, sdy, ddx, ddy, sx, sy, 0)
}

fn dda(
  mx: Int,
  my: Int,
  sdx: Float,
  sdy: Float,
  ddx: Float,
  ddy: Float,
  sx: Int,
  sy: Int,
  n: Int,
) -> Hit {
  case sdx <. sdy {
    True -> {
      let mx = mx + sx
      let id = map.block_at(mx, my)
      case map.is_solid(id) || n > max_steps {
        True -> Hit(sdx, 0, mx, my, id, sx, sy)
        False -> dda(mx, my, sdx +. ddx, sdy, ddx, ddy, sx, sy, n + 1)
      }
    }
    False -> {
      let my = my + sy
      let id = map.block_at(mx, my)
      case map.is_solid(id) || n > max_steps {
        True -> Hit(sdy, 1, mx, my, id, sx, sy)
        False -> dda(mx, my, sdx, sdy +. ddy, ddx, ddy, sx, sy, n + 1)
      }
    }
  }
}

/// Distance along unit (hx, hy) from (x0, y0) to the first solid cell, or -1
/// if there is none within `maxt`.
fn first_block(
  x0: Float,
  y0: Float,
  hx: Float,
  hy: Float,
  maxt: Float,
) -> Float {
  let mx = fl(x0)
  let my = fl(y0)
  let ddx = delta(hx)
  let ddy = delta(hy)
  let #(sx, sdx) = case hx <. 0.0 {
    True -> #(-1, { x0 -. int.to_float(mx) } *. ddx)
    False -> #(1, { int.to_float(mx) +. 1.0 -. x0 } *. ddx)
  }
  let #(sy, sdy) = case hy <. 0.0 {
    True -> #(-1, { y0 -. int.to_float(my) } *. ddy)
    False -> #(1, { int.to_float(my) +. 1.0 -. y0 } *. ddy)
  }
  first_loop(mx, my, sdx, sdy, ddx, ddy, sx, sy, maxt)
}

fn first_loop(
  mx: Int,
  my: Int,
  sdx: Float,
  sdy: Float,
  ddx: Float,
  ddy: Float,
  sx: Int,
  sy: Int,
  maxt: Float,
) -> Float {
  case sdx <. sdy {
    True ->
      case sdx >. maxt {
        True -> -1.0
        False -> {
          let mx = mx + sx
          case map.is_solid(map.block_at(mx, my)) {
            True -> sdx
            False -> first_loop(mx, my, sdx +. ddx, sdy, ddx, ddy, sx, sy, maxt)
          }
        }
      }
    False ->
      case sdy >. maxt {
        True -> -1.0
        False -> {
          let my = my + sy
          case map.is_solid(map.block_at(mx, my)) {
            True -> sdy
            False -> first_loop(mx, my, sdx, sdy +. ddy, ddx, ddy, sx, sy, maxt)
          }
        }
      }
  }
}

/// The height below which the vertical line at (x0, y0) is in the key light's
/// shadow: the tallest blocker toward the light, minus how far the light ray
/// has climbed by then. Negative when nothing casts a shadow there.
fn shadow_top(env: Env, x0: Float, y0: Float) -> Float {
  let hx = env.khx
  let hy = env.khy
  let mx = fl(x0)
  let my = fl(y0)
  let ddx = delta(hx)
  let ddy = delta(hy)
  let #(sx, sdx) = case hx <. 0.0 {
    True -> #(-1, { x0 -. int.to_float(mx) } *. ddx)
    False -> #(1, { int.to_float(mx) +. 1.0 -. x0 } *. ddx)
  }
  let #(sy, sdy) = case hy <. 0.0 {
    True -> #(-1, { y0 -. int.to_float(my) } *. ddy)
    False -> #(1, { int.to_float(my) +. 1.0 -. y0 } *. ddy)
  }
  let maxt = clampf(1.6 /. env.ktan, 0.0, 18.0)
  shadow_loop(mx, my, sdx, sdy, ddx, ddy, sx, sy, maxt, env.ktan, -1.0)
}

fn shadow_loop(
  mx: Int,
  my: Int,
  sdx: Float,
  sdy: Float,
  ddx: Float,
  ddy: Float,
  sx: Int,
  sy: Int,
  maxt: Float,
  tn: Float,
  best: Float,
) -> Float {
  let #(t, mx, my, sdx, sdy) = case sdx <. sdy {
    True -> #(sdx, mx + sx, my, sdx +. ddx, sdy)
    False -> #(sdy, mx, my + sy, sdx, sdy +. ddy)
  }
  case t >. maxt {
    True -> best
    False -> {
      let id = map.block_at(mx, my)
      let best = case map.is_solid(id) {
        True -> float.max(best, map.block_height(id) -. t *. tn)
        False -> best
      }
      shadow_loop(mx, my, sdx, sdy, ddx, ddy, sx, sy, maxt, tn, best)
    }
  }
}

/// Whether the straight line from (ax, ay) reaches the cell (tx, ty) without
/// crossing a solid cell (the target cell itself may be solid, e.g. glowstone).
fn los(ax: Float, ay: Float, bx: Float, by: Float, tx: Int, ty: Int) -> Bool {
  let dx = bx -. ax
  let dy = by -. ay
  let mx = fl(ax)
  let my = fl(ay)
  let ddx = delta(dx)
  let ddy = delta(dy)
  let #(sx, sdx) = case dx <. 0.0 {
    True -> #(-1, { ax -. int.to_float(mx) } *. ddx)
    False -> #(1, { int.to_float(mx) +. 1.0 -. ax } *. ddx)
  }
  let #(sy, sdy) = case dy <. 0.0 {
    True -> #(-1, { ay -. int.to_float(my) } *. ddy)
    False -> #(1, { int.to_float(my) +. 1.0 -. ay } *. ddy)
  }
  los_loop(mx, my, sdx, sdy, ddx, ddy, sx, sy, tx, ty, 0)
}

fn los_loop(
  mx: Int,
  my: Int,
  sdx: Float,
  sdy: Float,
  ddx: Float,
  ddy: Float,
  sx: Int,
  sy: Int,
  tx: Int,
  ty: Int,
  n: Int,
) -> Bool {
  case mx == tx && my == ty {
    True -> True
    False ->
      case sdx <. sdy {
        True ->
          case sdx >=. 1.0 || n > 40 {
            True -> True
            False -> {
              let mx = mx + sx
              case
                { mx != tx || my != ty } && map.is_solid(map.block_at(mx, my))
              {
                True -> False
                False ->
                  los_loop(
                    mx,
                    my,
                    sdx +. ddx,
                    sdy,
                    ddx,
                    ddy,
                    sx,
                    sy,
                    tx,
                    ty,
                    n + 1,
                  )
              }
            }
          }
        False ->
          case sdy >=. 1.0 || n > 40 {
            True -> True
            False -> {
              let my = my + sy
              case
                { mx != tx || my != ty } && map.is_solid(map.block_at(mx, my))
              {
                True -> False
                False ->
                  los_loop(
                    mx,
                    my,
                    sdx,
                    sdy +. ddy,
                    ddx,
                    ddy,
                    sx,
                    sy,
                    tx,
                    ty,
                    n + 1,
                  )
              }
            }
          }
      }
  }
}

// ---------------------------------------------------------------- shading

/// Drifting cloud shadows on the ground (1 = clear sky above).
fn cloud_shade(env: Env, x: Float, y: Float) -> Float {
  let n =
    0.5
    +. 0.25
    *. sin(x *. 0.23 +. env.tf *. 0.09 +. 1.3 *. sin(y *. 0.17))
    +. 0.25
    *. sin(y *. 0.29 -. env.tf *. 0.06 +. 1.1 *. sin(x *. 0.11))
  1.0 -. 0.5 *. env.clouds *. smooth(0.6, 0.85, n)
}

/// Light reaching the floor at (x, y): ambient, sun/moon with shadows, lamps.
fn floor_light(env: Env, x: Float, y: Float) -> Col {
  // ambient occlusion where the floor meets a wall
  let cx = fl(x)
  let cy = fl(y)
  let fx = x -. int.to_float(cx)
  let fy = y -. int.to_float(cy)
  let ao =
    edge_ao(cx - 1, cy, fx)
    *. edge_ao(cx + 1, cy, 1.0 -. fx)
    *. edge_ao(cx, cy - 1, fy)
    *. edge_ao(cx, cy + 1, 1.0 -. fy)
  let amb = cscale(env.amb, ao)
  let sun = case env.key_on {
    False -> amb
    True -> {
      let lit = 1.0 -. clampf(shadow_top(env, x, y) /. 0.16, 0.0, 1.0)
      let k = env.kz *. lit *. cloud_shade(env, x, y)
      cadd(amb, cscale(env.key, k))
    }
  }
  list.fold(env.lamps, sun, fn(acc, l) {
    let dx = l.x -. x
    let dy = l.y -. y
    let d2 = dx *. dx +. dy *. dy +. light_z *. light_z
    case d2 <. l.radius *. l.radius {
      False -> acc
      True ->
        case los(x, y, l.x, l.y, l.cx, l.cy) {
          False -> acc
          True -> {
            let d = sqrt(d2)
            let f = 1.0 -. d /. l.radius
            cadd(acc, cscale(l.col, f *. f *. { 0.35 +. 0.65 *. light_z /. d }))
          }
        }
    }
  })
}

fn edge_ao(cx: Int, cy: Int, dist: Float) -> Float {
  case map.is_solid(map.block_at(cx, cy)) {
    True -> 0.5 +. 0.5 *. smooth(0.0, 0.5, dist)
    False -> 1.0
  }
}

/// Final display color (0..255) of a lit surface, fogged toward `hor`.
fn finish(albedo: Col, light: Col, dist: Float, env: Env, hor: Col) -> Col {
  let f = 1.0 -. exp(0.0 -. clampf(dist -. 1.5, 0.0, 200.0) *. env.fog)
  let c =
    Col(
      aces(albedo.r *. light.r) *. 255.0,
      aces(albedo.g *. light.g) *. 255.0,
      aces(albedo.b *. light.b) *. 255.0,
    )
  cmix(c, hor, f)
}

fn albedo(c: #(Int, Int, Int)) -> Col {
  // texture colors are display colors; roughly linearize them
  let k = 1.0 /. 255.0
  Col(
    int.to_float(c.0) *. k *. 1.15,
    int.to_float(c.1) *. k *. 1.15,
    int.to_float(c.2) *. k *. 1.15,
  )
}

// ---------------------------------------------------------------- the view

/// The view from camera (x, y in blocks, angle in degrees) at time of day
/// `time` (0..100, 50 = noon), as a list of draw-language Path values
/// (plain Paths or Colored(Path, Rgb/Rgba)). The canvas is a 1000 x 1000 world
/// centred on the origin, y pointing down.
pub fn view(x: Float, y: Float, angle: Float, time: Int) -> List(Value) {
  let env = setup(x, y, angle, time)
  let rows = floor_rows(0, 44, [])
  let world = columns(env, rows, 0, [])
  list.flatten([
    sky(env, 0, []),
    stars(env),
    aurora(env),
    bodies(env),
    clouds(env),
    world,
    lamp_sprites(env),
    flare(env),
  ])
}

// ---------------------------------------------------------------- sky

const sky_cols = 16

const sky_bands = 30

fn sky(env: Env, i: Int, acc: List(Value)) -> List(Value) {
  case i >= sky_cols {
    True -> acc
    False -> {
      let w = 1000.0 /. int.to_float(sky_cols)
      let x0 = -500.0 +. int.to_float(i) *. w
      let camx =
        { int.to_float(i) +. 0.5 } /. int.to_float(sky_cols) *. 2.0 -. 1.0
      let az = env.cam +. atan2(camx *. pl, 1.0)
      let hor = horizon_at(env, az)
      sky(env, i + 1, sky_column(env, hor, x0, x0 +. w +. 2.0, 0, acc))
    }
  }
}

fn sky_column(
  env: Env,
  hor: Col,
  x0: Float,
  x1: Float,
  j: Int,
  acc: List(Value),
) -> List(Value) {
  case j >= sky_bands {
    True -> acc
    False -> {
      let f0 = int.to_float(j) /. int.to_float(sky_bands)
      let f1 = int.to_float(j + 1) /. int.to_float(sky_bands)
      // bands are thinner near the horizon where the gradient is steepest; each
      // overlaps the next a little so no seam shows between them
      let y0 = 0.0 -. 500.0 *. f0 *. f0
      let y1 = 0.0 -. 500.0 *. f1 *. f1
      let fm = { f0 +. f1 } /. 2.0
      let c = cmix(hor, env.zenith, pow(fm, 0.7))
      sky_column(env, hor, x0, x1, j + 1, [
        rect(x0, y1 -. 1.0, x1, float.min(y0 +. 8.0, 0.0), rgb(c)),
        ..acc
      ])
    }
  }
}

/// Screen position of a world direction (azimuth, elevation in radians), if it
/// is in front of the camera.
fn sky_point(env: Env, az: Float, elev: Float) -> Result(#(Float, Float), Nil) {
  let rel = wrap(az -. env.cam)
  case absf(rel) <. 0.75 {
    False -> Error(Nil)
    True -> {
      let sx = tan(rel) /. pl *. 500.0
      let sy = 0.0 -. tan(elev) *. proj /. cos(rel)
      Ok(#(sx, sy))
    }
  }
}

fn stars(env: Env) -> List(Value) {
  case env.night <. 0.02 {
    True -> []
    False -> star_loop(env, 0, [])
  }
}

fn star_loop(env: Env, k: Int, acc: List(Value)) -> List(Value) {
  case k >= 420 {
    True -> acc
    False -> {
      let az = hash(k) *. 2.0 *. pi +. env.tf *. 0.012
      let elev = 0.02 +. pow(hash(k + 7777), 1.3) *. 0.62
      let acc = case sky_point(env, az, elev) {
        Error(_) -> acc
        Ok(#(sx, sy)) -> {
          let b = hash(k + 3131)
          let tw = 0.55 +. 0.45 *. sin(env.tf *. 1.9 +. int.to_float(k) *. 2.3)
          let a =
            env.night *. tw *. { 90.0 +. 165.0 *. b } *. smooth(0.0, 0.12, elev)
          let tint = case k % 7 {
            0 -> Col(255.0, 200.0, 170.0)
            1 -> Col(180.0, 205.0, 255.0)
            _ -> Col(240.0, 240.0, 255.0)
          }
          let r = 0.9 +. b *. b *. 2.6
          let star =
            poly(
              [
                pt(sx, sy -. r),
                pt(sx +. r, sy),
                pt(sx, sy +. r),
                pt(sx -. r, sy),
              ],
              rgba(tint, a),
            )
          case b >. 0.93 {
            // a few bright ones get a sparkle cross
            True -> [
              star,
              poly(
                [
                  pt(sx -. 7.0, sy),
                  pt(sx, sy -. 0.8),
                  pt(sx +. 7.0, sy),
                  pt(sx, sy +. 0.8),
                ],
                rgba(tint, a *. 0.5),
              ),
              poly(
                [
                  pt(sx, sy -. 7.0),
                  pt(sx +. 0.8, sy),
                  pt(sx, sy +. 7.0),
                  pt(sx -. 0.8, sy),
                ],
                rgba(tint, a *. 0.5),
              ),
              ..acc
            ]
            False -> [star, ..acc]
          }
        }
      }
      star_loop(env, k + 1, acc)
    }
  }
}

/// Aurora curtains rippling across the night sky.
fn aurora(env: Env) -> List(Value) {
  case env.night <. 0.3 {
    True -> []
    False -> aurora_loop(env, 0, [])
  }
}

fn aurora_loop(env: Env, i: Int, acc: List(Value)) -> List(Value) {
  let n = 64
  case i >= n {
    True -> acc
    False -> {
      let w = 1000.0 /. int.to_float(n)
      let x0 = -500.0 +. int.to_float(i) *. w
      let camx = { int.to_float(i) +. 0.5 } /. int.to_float(n) *. 2.0 -. 1.0
      let az = env.cam +. atan2(camx *. pl, 1.0)
      let tf = env.tf
      let base =
        0.2
        +. 0.07
        *. sin(az *. 3.0 +. tf *. 0.21)
        +. 0.03
        *. sin(az *. 11.0 -. tf *. 0.4)
      let tall = 0.16 +. 0.1 *. sin(az *. 5.0 +. tf *. 0.33 +. 1.0)
      let y0 = 0.0 -. tan(base) *. proj
      let y1 = 0.0 -. tan(base +. tall) *. proj
      let ribbon =
        smooth(-0.2, 0.8, sin(az *. 4.0 +. tf *. 0.15))
        *. { 0.55 +. 0.45 *. sin(az *. 17.0 +. tf *. 0.9) }
      let a = env.night *. ribbon *. 70.0
      let mid = mix(y0, y1, 0.45)
      aurora_loop(env, i + 1, [
        rect(
          x0,
          y1,
          x0 +. w +. 1.0,
          mid,
          rgba(Col(170.0, 70.0, 255.0), a *. 0.45),
        ),
        rect(x0, mid, x0 +. w +. 1.0, y0, rgba(Col(60.0, 255.0, 160.0), a)),
        rect(
          x0,
          y0 -. 6.0,
          x0 +. w +. 1.0,
          y0 +. 2.0,
          rgba(Col(190.0, 255.0, 220.0), a *. 0.9),
        ),
        ..acc
      ])
    }
  }
}

/// Sun and moon discs with halos (drawn behind the world; walls hide them).
fn bodies(env: Env) -> List(Value) {
  let sun_elev =
    atan2(env.sunz, sqrt(env.sunx *. env.sunx +. env.suny *. env.suny))
  let sun_az = atan2(env.suny, env.sunx)
  let sun = case sun_elev >. -0.08 {
    False -> []
    True ->
      case sky_point(env, sun_az, sun_elev) {
        Error(_) -> []
        Ok(#(sx, sy)) -> {
          let warm = 1.0 -. smooth(0.0, 0.5, sun_elev)
          let core =
            cmix(Col(255.0, 250.0, 225.0), Col(255.0, 200.0, 120.0), warm)
          let halo =
            cmix(Col(255.0, 240.0, 200.0), Col(255.0, 140.0, 60.0), warm)
          [
            ngon(sx, sy, 230.0, 24, rgba(halo, 14.0)),
            ngon(sx, sy, 150.0, 24, rgba(halo, 22.0)),
            ngon(sx, sy, 95.0, 24, rgba(halo, 34.0)),
            ngon(sx, sy, 60.0, 24, rgba(halo, 55.0)),
            ngon(sx, sy, 40.0, 24, rgba(core, 120.0)),
            ngon(sx, sy, 30.0, 24, rgb(core)),
          ]
        }
      }
  }
  let moon_elev = 0.0 -. sun_elev
  let moon = case moon_elev >. -0.08 {
    False -> []
    True ->
      case sky_point(env, sun_az +. pi, moon_elev) {
        Error(_) -> []
        Ok(#(mx, my)) -> {
          let sky_here =
            cmix(env.horizon, env.zenith, clampf(0.0 -. my /. 500.0, 0.0, 1.0))
          [
            ngon(mx, my, 120.0, 24, rgba(Col(150.0, 170.0, 230.0), 12.0)),
            ngon(mx, my, 70.0, 24, rgba(Col(170.0, 190.0, 240.0), 20.0)),
            ngon(mx, my, 26.0, 24, rgb(Col(236.0, 236.0, 222.0))),
            ngon(mx -. 7.0, my -. 5.0, 6.0, 10, rgb(Col(205.0, 205.0, 192.0))),
            ngon(mx +. 6.0, my +. 8.0, 4.0, 10, rgb(Col(212.0, 212.0, 198.0))),
            ngon(mx +. 3.0, my -. 10.0, 3.0, 8, rgb(Col(212.0, 212.0, 198.0))),
            // the dark side of the crescent
            ngon(mx +. 13.0, my -. 6.0, 24.0, 24, rgba(sky_here, 235.0)),
          ]
        }
      }
  }
  list.append(sun, moon)
}

fn clouds(env: Env) -> List(Value) {
  cloud_loop(env, 0, [])
}

fn cloud_loop(env: Env, k: Int, acc: List(Value)) -> List(Value) {
  case k >= 9 {
    True -> acc
    False -> {
      let az = hash(k + 500) *. 2.0 *. pi +. env.tf *. 0.025
      let elev = 0.1 +. hash(k + 900) *. 0.28
      let acc = case sky_point(env, az, elev) {
        Error(_) -> acc
        Ok(#(cx, cy)) -> {
          let scale = 0.7 +. hash(k + 1300) *. 0.8
          let lit =
            Col(255.0, 255.0, 255.0)
            |> cmix(
              Col(255.0, 160.0, 130.0),
              1.0 -. env.day +. env.night *. 0.0,
            )
            |> cmix(Col(55.0, 62.0, 88.0), env.night)
          let shadow = cscale(lit, 0.78)
          let a = 150.0 *. { 1.0 -. env.night *. 0.7 }
          let puffs = [
            #(-60.0, 8.0, 34.0),
            #(-25.0, -6.0, 42.0),
            #(18.0, -14.0, 48.0),
            #(58.0, 0.0, 36.0),
            #(90.0, 10.0, 26.0),
            #(0.0, 12.0, 40.0),
          ]
          let under =
            list.map(puffs, fn(p) {
              ngon(
                cx +. p.0 *. scale,
                cy +. { p.1 +. 9.0 } *. scale,
                p.2 *. scale,
                12,
                rgba(shadow, a *. 0.7),
              )
            })
          let top =
            list.map(puffs, fn(p) {
              ngon(
                cx +. p.0 *. scale,
                cy +. p.1 *. scale,
                p.2 *. scale *. 0.82,
                12,
                rgba(lit, a),
              )
            })
          list.flatten([top, under, acc])
        }
      }
      cloud_loop(env, k + 1, acc)
    }
  }
}

// ---------------------------------------------------------------- walls and floor

/// Screen y edges of the floor rows, from the horizon to the bottom; rows get
/// taller toward the viewer.
fn floor_rows(
  k: Int,
  n: Int,
  acc: List(#(Float, Float)),
) -> List(#(Float, Float)) {
  case k >= n {
    True -> list.reverse(acc)
    False -> {
      let a = 500.0 *. pow(int.to_float(k) /. int.to_float(n), 1.45)
      let b = 500.0 *. pow(int.to_float(k + 1) /. int.to_float(n), 1.45)
      floor_rows(k + 1, n, [#(a, b), ..acc])
    }
  }
}

fn columns(
  env: Env,
  rows: List(#(Float, Float)),
  i: Int,
  acc: List(Value),
) -> List(Value) {
  case i >= cols {
    True -> acc
    False -> columns(env, rows, i + 1, column(env, rows, i, acc))
  }
}

fn column(
  env: Env,
  rows: List(#(Float, Float)),
  i: Int,
  acc: List(Value),
) -> List(Value) {
  let w = 1000.0 /. int.to_float(cols)
  let x0 = -500.0 +. int.to_float(i) *. w
  let x1 = x0 +. w +. 1.6
  let camx = { int.to_float(i) +. 0.5 } /. int.to_float(cols) *. 2.0 -. 1.0
  let rdx = env.dirx -. env.diry *. pl *. camx
  let rdy = env.diry +. env.dirx *. pl *. camx
  let rlen = sqrt(rdx *. rdx +. rdy *. rdy)
  let hor = horizon_at(env, atan2(rdy, rdx))
  let hit = cast(env.px, env.py, rdx, rdy)
  let perp = case hit.perp <. 0.02 {
    True -> 0.02
    False -> hit.perp
  }
  let bottom = eye *. proj /. perp
  let wall = make_wall(env, hit, perp, x0, x1, rdx, rdy, rlen)
  let acc = list.append(wall_glow(env, hit, perp, x0, x1), acc)
  let az = atan2(rdy, rdx)
  let acc =
    floor_column(env, hor, wall, az, rows, x0, x1, bottom, rdx, rdy, rlen, acc)
  wall_segments(env, hor, wall, wall.segs, 0, acc)
}

fn floor_column(
  env: Env,
  hor: Col,
  wall: Wall,
  az: Float,
  rows: List(#(Float, Float)),
  x0: Float,
  x1: Float,
  bottom: Float,
  rdx: Float,
  rdy: Float,
  rlen: Float,
  acc: List(Value),
) -> List(Value) {
  case rows {
    [] -> acc
    [#(a, b), ..rest] ->
      case b <=. bottom {
        True ->
          floor_column(
            env,
            hor,
            wall,
            az,
            rest,
            x0,
            x1,
            bottom,
            rdx,
            rdy,
            rlen,
            acc,
          )
        False -> {
          let top = case a <. bottom {
            True -> bottom
            False -> a
          }
          let ym = { top +. b } /. 2.0
          let d = eye *. proj /. ym
          let wx = env.px +. rdx *. d
          let wy = env.py +. rdy *. d
          let c = floor_sample(env, hor, wall, az, ym, d, wx, wy, rlen)
          let v = rect(x0, top -. 0.6, x1, b +. 0.6, rgb(c))
          floor_column(
            env,
            hor,
            wall,
            az,
            rest,
            x0,
            x1,
            bottom,
            rdx,
            rdy,
            rlen,
            [v, ..acc],
          )
        }
      }
  }
}

/// One floor sample: lit ground, a mirror-like rippling water surface that
/// reflects the sky and the very wall this column looks at, or glowing lava.
fn floor_sample(
  env: Env,
  hor: Col,
  wall: Wall,
  az: Float,
  ym: Float,
  d: Float,
  wx: Float,
  wy: Float,
  rlen: Float,
) -> Col {
  let dist = d *. rlen
  case map.is_water_at(wx, wy) {
    True -> {
      let tf = env.tf
      let rip =
        sin(wx *. 5.1 +. sin(wy *. 2.3 +. tf *. 0.4) *. 1.7 +. tf *. 1.3)
        *. sin(wy *. 4.3 -. tf *. 0.9 +. sin(wx *. 1.9) *. 1.2)
      // the reflected ray climbs as it travels on to this column's wall
      let z = eye *. { wall.perp /. d -. 1.0 } +. rip *. 0.07
      let mirror = case z <. wall.h {
        True -> {
          let v = wall.h -. z
          cscale(
            wall_color(env, hor, wall, clampf(z, 0.0, wall.h), v -. ffloor(v)),
            0.92,
          )
        }
        False -> {
          let f = clampf(ym /. 500.0 +. rip *. 0.03, 0.0, 1.0)
          cmix(hor, env.zenith, pow(f, 0.7))
        }
      }
      let body =
        finish(
          albedo(map.floor_color(wx, wy)),
          floor_light(env, wx, wy),
          dist,
          env,
          hor,
        )
      let fres = 0.62 +. 0.33 *. smooth(0.6, 7.0, d)
      let c = cmix(body, mirror, fres)
      // glints where the ripples face the sun or moon
      let face = { 1.0 +. cos(az -. atan2(env.ky, env.kx)) } /. 2.0
      let glint = case env.key_on {
        True ->
          smooth(0.55, 0.95, rip) *. pow(face, 6.0) *. smooth(0.0, 0.2, env.kz)
        False -> 0.0
      }
      let gc = cscale(env.key, 150.0 *. glint)
      let c = cadd(c, gc)
      let c =
        cadd(
          c,
          cscale(
            cmix(hor, Col(255.0, 255.0, 255.0), 0.5),
            0.22 *. smooth(0.35, 1.0, rip),
          ),
        )
      let k = 1.0 +. rip *. 0.14
      Col(c.r *. k, c.g *. k, c.b *. k)
    }
    False ->
      case map.is_lava_at(wx, wy) {
        True -> {
          let tf = env.tf
          let n =
            sin(wx *. 3.1 +. tf *. 0.5 +. sin(wy *. 2.0))
            *. sin(wy *. 2.7 -. tf *. 0.4)
          let alb = albedo(map.floor_color(wx, wy))
          let hot = 0.9 +. 0.6 *. smooth(-0.3, 0.9, n)
          let c =
            Col(
              aces(alb.r *. hot *. 1.6) *. 255.0,
              aces(alb.g *. hot *. 1.2) *. 255.0,
              aces(alb.b *. hot) *. 255.0,
            )
          let c =
            cadd(
              c,
              cscale(Col(255.0, 220.0, 120.0), smooth(0.75, 1.0, n) *. 0.5),
            )
          let f =
            1.0 -. exp(0.0 -. clampf(dist -. 1.5, 0.0, 200.0) *. env.fog *. 0.4)
          cmix(c, hor, f)
        }
        False ->
          finish(
            albedo(map.floor_color(wx, wy)),
            floor_light(env, wx, wy),
            dist,
            env,
            hor,
          )
      }
  }
}

/// A lamp as seen from one wall column: horizontal offset and facing.
type WallLamp {
  WallLamp(col: Col, dh2: Float, ndot: Float, radius: Float)
}

fn make_wall(
  env: Env,
  hit: Hit,
  perp: Float,
  x0: Float,
  x1: Float,
  rdx: Float,
  rdy: Float,
  rlen: Float,
) -> Wall {
  let hx = env.px +. rdx *. perp
  let hy = env.py +. rdy *. perp
  let #(nx, ny, u) = case hit.side {
    0 -> {
      let u = hy -. ffloor(hy)
      #(int.to_float(0 - hit.sx), 0.0, case hit.sx > 0 {
        True -> 1.0 -. u
        False -> u
      })
    }
    _ -> {
      let u = hx -. ffloor(hx)
      #(0.0, int.to_float(0 - hit.sy), case hit.sy < 0 {
        True -> 1.0 -. u
        False -> u
      })
    }
  }
  // a point just in front of the face, in the air cell the ray came from
  let ox = hx +. nx *. 0.003
  let oy = hy +. ny *. 0.003
  let dist = perp *. rlen
  // sun / moon: facing term and the height below which the face is in shadow
  let lam = case env.key_on {
    True -> clampf(nx *. env.kx +. ny *. env.ky, 0.0, 1.0)
    False -> 0.0
  }
  let shadow_h = case lam >. 0.0 {
    False -> 2.0
    True -> shadow_top(env, ox, oy)
  }
  let key = cscale(env.key, lam *. cloud_shade(env, ox, oy))
  let face = case hit.side {
    0 -> 1.0
    _ -> 0.82
  }
  let lamps =
    list.fold(env.lamps, [], fn(ls, l) {
      let dx = l.x -. ox
      let dy = l.y -. oy
      let dh2 = dx *. dx +. dy *. dy
      let ndot = dx *. nx +. dy *. ny
      case
        dh2 <. l.radius *. l.radius
        && ndot >. 0.0
        && los(ox, oy, l.x, l.y, l.cx, l.cy)
      {
        True -> [WallLamp(l.col, dh2, ndot, l.radius), ..ls]
        False -> ls
      }
    })
  let h = map.block_height(hit.id)
  let lineh = proj /. perp *. h
  let segs = case float.round(lineh /. 11.0) {
    s if s < 2 -> 2
    s if s > 24 -> 24
    s -> s
  }
  let glows = map.emissive(hit.id)
  let pulse =
    0.85 +. 0.15 *. sin(env.tf *. 2.3 +. int.to_float(hit.mx * 7 + hit.my * 3))
  Wall(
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
  )
}

/// Everything a wall column's segments share.
type Wall {
  Wall(
    id: Int,
    h: Float,
    u: Float,
    perp: Float,
    dist: Float,
    x0: Float,
    x1: Float,
    key: Col,
    shadow_h: Float,
    face: Float,
    lamps: List(WallLamp),
    glows: Bool,
    pulse: Float,
    segs: Int,
  )
}

/// Bloom around a glowing block: a translucent tint above and below it.
fn wall_glow(
  env: Env,
  hit: Hit,
  perp: Float,
  x0: Float,
  x1: Float,
) -> List(Value) {
  case map.emissive(hit.id) {
    False -> []
    True -> {
      let h = map.block_height(hit.id)
      let #(r, g, b) = map.texel(hit.id, 0.5, 0.5)
      let c = Col(int.to_float(r), int.to_float(g), int.to_float(b))
      let yt = { eye -. h } *. proj /. perp
      let yb = eye *. proj /. perp
      let pad = { yb -. yt } *. 0.22
      let a = 40.0 *. { 0.5 +. 0.5 *. env.night }
      [
        rect(x0, yt -. pad, x1, yt, rgba(c, a)),
        rect(x0, yb, x1, yb +. pad, rgba(c, a)),
      ]
    }
  }
}

/// The display color of wall `w` at height z (texture row v).
fn wall_color(env: Env, hor: Col, w: Wall, zm: Float, v: Float) -> Col {
  let alb = albedo(map.texel(w.id, w.u, v))
  case w.glows {
    True -> {
      let k = w.pulse *. 255.0 /. 1.15
      let c = Col(alb.r *. k, alb.g *. k, alb.b *. k)
      // glowing blocks punch through fog
      let f =
        1.0 -. exp(0.0 -. clampf(w.dist -. 1.5, 0.0, 200.0) *. env.fog *. 0.4)
      cmix(c, hor, f)
    }
    False -> {
      let ao = 0.55 +. 0.45 *. smooth(0.0, 0.35, zm)
      let lit = smooth(-0.04, 0.04, zm -. w.shadow_h)
      let light = cadd(cscale(env.amb, w.face *. ao), cscale(w.key, lit))
      let light =
        list.fold(w.lamps, light, fn(acc, l) {
          let dz = light_z -. zm
          let d = sqrt(l.dh2 +. dz *. dz)
          case d <. l.radius {
            False -> acc
            True -> {
              let f = 1.0 -. d /. l.radius
              cadd(acc, cscale(l.col, f *. f *. { 0.3 +. 0.7 *. l.ndot /. d }))
            }
          }
        })
      finish(alb, light, w.dist, env, hor)
    }
  }
}

fn wall_segments(
  env: Env,
  hor: Col,
  w: Wall,
  segs: Int,
  j: Int,
  acc: List(Value),
) -> List(Value) {
  case j >= segs {
    True -> acc
    False -> {
      let sf = int.to_float(segs)
      let zt = w.h *. { 1.0 -. int.to_float(j) /. sf }
      let zb = w.h *. { 1.0 -. int.to_float(j + 1) /. sf }
      let yt = { eye -. zt } *. proj /. w.perp
      let yb = { eye -. zb } *. proj /. w.perp
      let acc = case yb <. -500.0 || yt >. 500.0 {
        True -> acc
        False -> {
          let zm = { zt +. zb } /. 2.0
          let v = w.h -. zm
          let v = v -. ffloor(v)
          let c = wall_color(env, hor, w, zm, v)
          [
            rect(
              w.x0,
              clampf(yt, -501.0, 501.0) -. 0.6,
              w.x1,
              clampf(yb, -501.0, 501.0) +. 0.6,
              rgb(c),
            ),
            ..acc
          ]
        }
      }
      wall_segments(env, hor, w, segs, j + 1, acc)
    }
  }
}

// ---------------------------------------------------------------- glow and post

type Sprite {
  Sprite(depth: Float, sx: Float, sy: Float, col: Col, radius: Float, seed: Int)
}

/// Each visible lamp blooms: a hot core and stacked translucent halos.
fn lamp_sprites(env: Env) -> List(Value) {
  let rx = 0.0 -. env.diry
  let ry = env.dirx
  map.lights()
  |> list.index_map(fn(l, k) { #(l, k) })
  |> list.filter_map(fn(pair) {
    let #(l, k) = pair
    let dx = l.x -. env.px
    let dy = l.y -. env.py
    let depth = dx *. env.dirx +. dy *. env.diry
    let lat = dx *. rx +. dy *. ry
    let sx = lat /. { depth *. pl } *. 500.0
    case
      depth >. 0.25
      && depth <. 30.0
      && absf(sx) <. 650.0
      && los(env.px, env.py, l.x, l.y, fl(l.x), fl(l.y))
    {
      False -> Error(Nil)
      True -> {
        let c = Col(int.to_float(l.r), int.to_float(l.g), int.to_float(l.b))
        Ok(Sprite(
          depth,
          sx,
          { eye -. light_z } *. proj /. depth,
          c,
          l.radius,
          k,
        ))
      }
    }
  })
  |> list.sort(fn(a, b) { float.compare(b.depth, a.depth) })
  |> list.flat_map(fn(s) {
    let flick =
      0.85
      +. 0.15
      *. sin(env.tf *. 3.7 +. int.to_float(s.seed) *. 1.9 +. env.px *. 2.0)
    let r = 260.0 /. s.depth *. flick
    let night = 0.45 +. 0.55 *. env.night
    let hot = cmix(s.col, Col(255.0, 250.0, 235.0), 0.6)
    [
      ngon(
        s.sx,
        s.sy,
        r *. 2.6 *. s.radius /. 5.0,
        20,
        rgba(s.col, 10.0 *. night),
      ),
      ngon(
        s.sx,
        s.sy,
        r *. 1.5 *. s.radius /. 5.0,
        20,
        rgba(s.col, 16.0 *. night),
      ),
      ngon(s.sx, s.sy, r *. 0.8, 18, rgba(s.col, 30.0 *. night)),
      ngon(s.sx, s.sy, r *. 0.42, 16, rgba(s.col, 60.0)),
      // a flame-shaped core
      poly(
        [
          pt(s.sx, s.sy -. r *. 0.34),
          pt(s.sx +. r *. 0.12, s.sy -. r *. 0.02),
          pt(s.sx +. r *. 0.09, s.sy +. r *. 0.1),
          pt(s.sx, s.sy +. r *. 0.14),
          pt(s.sx -. r *. 0.09, s.sy +. r *. 0.1),
          pt(s.sx -. r *. 0.12, s.sy -. r *. 0.02),
        ],
        rgba(hot, 230.0),
      ),
      ngon(
        s.sx,
        s.sy +. r *. 0.02,
        r *. 0.06,
        10,
        rgb(Col(255.0, 255.0, 245.0)),
      ),
    ]
  })
}

/// Lens flare streaking from the sun through the screen centre when the sun is
/// in view and not behind a wall.
fn flare(env: Env) -> List(Value) {
  let horiz = sqrt(env.sunx *. env.sunx +. env.suny *. env.suny)
  let elev = atan2(env.sunz, horiz)
  case elev >. 0.0 {
    False -> []
    True ->
      case sky_point(env, atan2(env.suny, env.sunx), elev) {
        Error(_) -> []
        Ok(#(sx, sy)) -> {
          let hx = env.sunx /. horiz
          let hy = env.suny /. horiz
          let blocked = case first_block(env.px, env.py, hx, hy, 40.0) {
            t if t <. 0.0 -> False
            t -> elev <. atan2(1.0 -. eye, t)
          }
          case blocked || absf(sx) >. 520.0 || sy <. -520.0 {
            True -> []
            False -> {
              let k = 1.0 -. smooth(200.0, 520.0, sqrt(sx *. sx +. sy *. sy))
              let tint =
                cmix(Col(255.0, 180.0, 90.0), Col(200.0, 230.0, 255.0), env.day)
              let at = fn(t) { #(sx *. { 1.0 -. t }, sy *. { 1.0 -. t }) }
              let discs = [
                #(0.35, 22.0, 40.0, Col(255.0, 210.0, 140.0)),
                #(0.7, 12.0, 55.0, Col(160.0, 255.0, 200.0)),
                #(1.15, 40.0, 30.0, Col(180.0, 160.0, 255.0)),
                #(1.45, 18.0, 45.0, Col(255.0, 150.0, 210.0)),
                #(1.9, 70.0, 22.0, Col(140.0, 200.0, 255.0)),
              ]
              [
                rect(-500.0, -500.0, 500.0, 500.0, rgba(tint, 26.0 *. k)),
                ..list.map(discs, fn(d) {
                  let #(px, py) = at(d.0)
                  ngon(px, py, d.1, 6, rgba(d.3, d.2 *. { 0.4 +. 0.6 *. k }))
                })
              ]
            }
          }
        }
      }
  }
}

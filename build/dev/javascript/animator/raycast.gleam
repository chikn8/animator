//// Extension: a first-person raycasting renderer (Wolfenstein-style DDA) for the
//// draw language. raycast(x, y, angle, columns) and minimap(x, y, angle) are
//// built-ins that turn a camera in a block maze into ordinary Lines, so the parser,
//// evaluator, and canvas need no changes. Positions are in tenths of a block.

import evaluator.{type Value, VData, VInt, VList}
import gleam/float
import gleam/int
import gleam/list
import gleam/string

const world = [
  "################", "#..............#", "#.##.####.###..#", "#.#.......#....#",
  "#.#.##.##.#.##.#", "#......#.......#", "###.##.#.####..#", "#..............#",
  "#.####.##.##.#.#", "#.#..........#.#", "#.#.##.###.#.#.#", "#......#...#...#",
  "#.####.#.###.#.#", "#..............#", "#..............#", "################",
]

const size = 16

@external(javascript, "./raycast_ffi.mjs", "sin")
fn sin(x: Float) -> Float

@external(javascript, "./raycast_ffi.mjs", "cos")
fn cos(x: Float) -> Float

@external(javascript, "./raycast_ffi.mjs", "floor")
fn floor(x: Float) -> Float

fn solid(mx: Int, my: Int) -> Bool {
  case mx < 0 || my < 0 || mx >= size || my >= size {
    True -> True
    False ->
      case list.drop(world, my) {
        [row, ..] -> string.slice(row, mx, 1) == "#"
        [] -> True
      }
  }
}

fn path(
  x1: Float,
  y1: Float,
  x2: Float,
  y2: Float,
  s: Int,
  e: Int,
  t: Int,
) -> Value {
  let pt = fn(x, y) {
    VData("Point", [VInt(float.round(x)), VInt(float.round(y))])
  }
  VData("Path", [
    VData("Line", [pt(x1, y1), pt(x2, y2)]),
    VInt(s),
    VInt(e),
    VInt(int.max(t, 1)),
  ])
}

fn delta(d: Float) -> Float {
  case d == 0.0 {
    True -> 1.0e30
    False -> float.absolute_value(1.0 /. d)
  }
}

// Step through grid cells along the ray until it hits a wall: the perpendicular
// distance and whether the wall face was a y-side (shaded darker).
fn dda(mx, my, sx, sy, ddx, ddy, stx, sty, n) -> #(Float, Bool) {
  case n > 64 {
    True -> #(30.0, False)
    False ->
      case sx <. sy {
        True -> {
          let nx = mx + stx
          case solid(nx, my) {
            True -> #(sx, False)
            False -> dda(nx, my, sx +. ddx, sy, ddx, ddy, stx, sty, n + 1)
          }
        }
        False -> {
          let ny = my + sty
          case solid(mx, ny) {
            True -> #(sy, True)
            False -> dda(mx, ny, sx, sy +. ddy, ddx, ddy, stx, sty, n + 1)
          }
        }
      }
  }
}

fn cast(px: Float, py: Float, dx: Float, dy: Float) -> #(Float, Bool) {
  let mx = float.truncate(floor(px))
  let my = float.truncate(floor(py))
  let ddx = delta(dx)
  let ddy = delta(dy)
  let #(stx, sx) = case dx <. 0.0 {
    True -> #(-1, { px -. int.to_float(mx) } *. ddx)
    False -> #(1, { int.to_float(mx) +. 1.0 -. px } *. ddx)
  }
  let #(sty, sy) = case dy <. 0.0 {
    True -> #(-1, { py -. int.to_float(my) } *. ddy)
    False -> #(1, { int.to_float(my) +. 1.0 -. py } *. ddy)
  }
  dda(mx, my, sx, sy, ddx, ddy, stx, sty, 0)
}

/// The first-person view from (x, y) facing angle degrees, as `columns` vertical
/// wall slices plus perspective floor lines. Slices sweep in left to right.
pub fn raycast(x: Int, y: Int, angle: Int, columns: Int) -> Value {
  let n = int.clamp(columns, 8, 400)
  let px = int.to_float(x) /. 10.0
  let py = int.to_float(y) /. 10.0
  let a = int.to_float(angle) *. 3.14159265 /. 180.0
  let dx = cos(a)
  let dy = sin(a)
  let w = 1000.0 /. int.to_float(n)
  let floor_lines =
    list.map([1.0, 1.4, 2.0, 3.0, 4.5, 7.0, 12.0], fn(d) {
      let fy = 450.0 /. d
      path(-500.0, fy, 500.0, fy, 0, 10, 1)
    })
  let slices =
    list.map(upto(0, n - 1), fn(i) {
      let cam = 2.0 *. int.to_float(i) /. int.to_float(n) -. 1.0
      let rx = dx -. dy *. 0.66 *. cam
      let ry = dy +. dx *. 0.66 *. cam
      let #(dist, yside) = cast(px, py, rx, ry)
      let d = float.max(dist, 0.05)
      let h = float.min(900.0 /. d, 1000.0) /. 2.0
      let fog = float.max(0.2, 1.0 -. d /. 10.0)
      let shade = case yside {
        True -> 0.55
        False -> 1.0
      }
      let sx = -500.0 +. { int.to_float(i) +. 0.5 } *. w
      let start = i * 30 / n
      path(
        sx,
        0.0 -. h,
        sx,
        h,
        start,
        start + 4,
        float.round(w *. fog *. shade),
      )
    })
  VList(list.append(floor_lines, slices))
}

/// A top-down map of the maze in the top-left corner, with the camera and its
/// facing direction, drawn after the 3D view.
pub fn minimap(x: Int, y: Int, angle: Int) -> Value {
  let cell = 12.0
  let ox = -490.0
  let oy = -490.0
  let walls =
    list.flat_map(upto(0, size - 1), fn(my) {
      list.filter_map(upto(0, size - 1), fn(mx) {
        case solid(mx, my) {
          True -> {
            let cx = ox +. int.to_float(mx) *. cell
            let cy = oy +. int.to_float(my) *. cell +. cell /. 2.0
            Ok(path(cx, cy, cx +. cell, cy, 34, 34, 11))
          }
          False -> Error(Nil)
        }
      })
    })
  let px = ox +. int.to_float(x) /. 10.0 *. cell
  let py = oy +. int.to_float(y) /. 10.0 *. cell
  let a = int.to_float(angle) *. 3.14159265 /. 180.0
  let me = path(px, py, px +. cos(a) *. 22.0, py +. sin(a) *. 22.0, 34, 38, 4)
  VList(list.append(walls, [me]))
}

fn upto(a: Int, b: Int) -> List(Int) {
  case a > b {
    True -> []
    False -> [a, ..upto(a + 1, b)]
  }
}

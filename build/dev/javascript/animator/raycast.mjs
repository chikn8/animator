//# sourceMappingURL=raycast.mjs.map
import * as $float from "../gleam_stdlib/gleam/float.mjs";
import * as $int from "../gleam_stdlib/gleam/int.mjs";
import * as $list from "../gleam_stdlib/gleam/list.mjs";
import * as $string from "../gleam_stdlib/gleam/string.mjs";
import * as $evaluator from "./evaluator.mjs";
import { VData, VInt, VList } from "./evaluator.mjs";
import {
  Ok,
  Error,
  toList,
  Empty as $Empty,
  List$Empty$const as $List$Empty$const,
  prepend as listPrepend,
  divideFloat,
  divideInt,
} from "./gleam.mjs";
import { sin, cos, floor } from "./raycast_ffi.mjs";

const world = /* @__PURE__ */ toList([
  "################",
  "#..............#",
  "#.##.####.###..#",
  "#.#.......#....#",
  "#.#.##.##.#.##.#",
  "#......#.......#",
  "###.##.#.####..#",
  "#..............#",
  "#.####.##.##.#.#",
  "#.#..........#.#",
  "#.#.##.###.#.#.#",
  "#......#...#...#",
  "#.####.#.###.#.#",
  "#..............#",
  "#..............#",
  "################",
]);

const size = 16;

function solid(mx, my) {
  let $ = (((mx < 0) || (my < 0)) || (mx >= size)) || (my >= size);
  if ($) {
    return $;
  } else {
    let $1 = $list.drop(world, my);
    if ($1 instanceof $Empty) {
      return true;
    } else {
      let row = $1.head;
      return $string.slice(row, mx, 1) === "#";
    }
  }
}

function path(x1, y1, x2, y2, s, e, t) {
  let pt = (x, y) => {
    return new VData(
      "Point",
      listPrepend(
        new VInt($float.round(x)),
        listPrepend(new VInt($float.round(y)), $List$Empty$const),
      ),
    );
  };
  return new VData(
    "Path",
    listPrepend(
      new VData(
        "Line",
        listPrepend(pt(x1, y1), listPrepend(pt(x2, y2), $List$Empty$const)),
      ),
      listPrepend(
        new VInt(s),
        listPrepend(
          new VInt(e),
          listPrepend(new VInt($int.max(t, 1)), $List$Empty$const),
        ),
      ),
    ),
  );
}

function delta(d) {
  let $ = d === 0.0;
  if ($) {
    return 1e30;
  } else {
    return $float.absolute_value(divideFloat(1.0, d));
  }
}

function dda(
  loop$mx,
  loop$my,
  loop$sx,
  loop$sy,
  loop$ddx,
  loop$ddy,
  loop$stx,
  loop$sty,
  loop$n
) {
  while (true) {
    let mx = loop$mx;
    let my = loop$my;
    let sx = loop$sx;
    let sy = loop$sy;
    let ddx = loop$ddx;
    let ddy = loop$ddy;
    let stx = loop$stx;
    let sty = loop$sty;
    let n = loop$n;
    let $ = n > 64;
    if ($) {
      return [30.0, false];
    } else {
      let $1 = sx < sy;
      if ($1) {
        let nx = mx + stx;
        let $2 = solid(nx, my);
        if ($2) {
          return [sx, false];
        } else {
          loop$mx = nx;
          loop$my = my;
          loop$sx = sx + ddx;
          loop$sy = sy;
          loop$ddx = ddx;
          loop$ddy = ddy;
          loop$stx = stx;
          loop$sty = sty;
          loop$n = n + 1;
        }
      } else {
        let ny = my + sty;
        let $2 = solid(mx, ny);
        if ($2) {
          return [sy, true];
        } else {
          loop$mx = mx;
          loop$my = ny;
          loop$sx = sx;
          loop$sy = sy + ddy;
          loop$ddx = ddx;
          loop$ddy = ddy;
          loop$stx = stx;
          loop$sty = sty;
          loop$n = n + 1;
        }
      }
    }
  }
}

function cast(px, py, dx, dy) {
  let mx = $float.truncate(floor(px));
  let my = $float.truncate(floor(py));
  let ddx = delta(dx);
  let ddy = delta(dy);
  let _block;
  let $1 = dx < 0.0;
  if ($1) {
    _block = [-1, (px - $int.to_float(mx)) * ddx];
  } else {
    _block = [1, (($int.to_float(mx) + 1.0) - px) * ddx];
  }
  let $ = _block;
  let stx = $[0];
  let sx = $[1];
  let _block$1;
  let $3 = dy < 0.0;
  if ($3) {
    _block$1 = [-1, (py - $int.to_float(my)) * ddy];
  } else {
    _block$1 = [1, (($int.to_float(my) + 1.0) - py) * ddy];
  }
  let $2 = _block$1;
  let sty = $2[0];
  let sy = $2[1];
  return dda(mx, my, sx, sy, ddx, ddy, stx, sty, 0);
}

function upto(a, b) {
  let $ = a > b;
  if ($) {
    return $List$Empty$const;
  } else {
    return listPrepend(a, upto(a + 1, b));
  }
}

/**
 * The first-person view from (x, y) facing angle degrees, as `columns` vertical
 * wall slices plus perspective floor lines. Slices sweep in left to right.
 */
export function raycast(x, y, angle, columns) {
  let n = $int.clamp(columns, 8, 400);
  let px = $int.to_float(x) / 10.0;
  let py = $int.to_float(y) / 10.0;
  let a = (($int.to_float(angle) * 3.14159265)) / 180.0;
  let dx = cos(a);
  let dy = sin(a);
  let w = divideFloat(1000.0, $int.to_float(n));
  let floor_lines = $list.map(
    listPrepend(
      1.0,
      listPrepend(
        1.4,
        listPrepend(
          2.0,
          listPrepend(
            3.0,
            listPrepend(
              4.5,
              listPrepend(7.0, listPrepend(12.0, $List$Empty$const)),
            ),
          ),
        ),
      ),
    ),
    (d) => {
      let fy = divideFloat(450.0, d);
      return path(-500.0, fy, 500.0, fy, 0, 10, 1);
    },
  );
  let slices = $list.map(
    upto(0, n - 1),
    (i) => {
      let cam = (divideFloat((2.0 * $int.to_float(i)), $int.to_float(n))) - 1.0;
      let rx = dx - ((dy * 0.66) * cam);
      let ry = dy + ((dx * 0.66) * cam);
      let $ = cast(px, py, rx, ry);
      let dist = $[0];
      let yside = $[1];
      let d = $float.max(dist, 0.05);
      let h = $float.min(divideFloat(900.0, d), 1000.0) / 2.0;
      let fog = $float.max(0.2, 1.0 - (d / 10.0));
      let _block;
      if (yside) {
        _block = 0.55;
      } else {
        _block = 1.0;
      }
      let shade = _block;
      let sx = -500.0 + (($int.to_float(i) + 0.5) * w);
      let start = divideInt(i * 30, n);
      return path(
        sx,
        0.0 - h,
        sx,
        h,
        start,
        start + 4,
        $float.round((w * fog) * shade),
      );
    },
  );
  return new VList($list.append(floor_lines, slices));
}

/**
 * A top-down map of the maze in the top-left corner, with the camera and its
 * facing direction, drawn after the 3D view.
 */
export function minimap(x, y, angle) {
  let cell = 12.0;
  let ox = -490.0;
  let oy = -490.0;
  let walls = $list.flat_map(
    upto(0, size - 1),
    (my) => {
      return $list.filter_map(
        upto(0, size - 1),
        (mx) => {
          let $ = solid(mx, my);
          if ($) {
            let cx = ox + ($int.to_float(mx) * cell);
            let cy = (oy + ($int.to_float(my) * cell)) + (cell / 2.0);
            return new Ok(path(cx, cy, cx + cell, cy, 34, 34, 11));
          } else {
            return new Error(undefined);
          }
        },
      );
    },
  );
  let px = ox + (($int.to_float(x) / 10.0) * cell);
  let py = oy + (($int.to_float(y) / 10.0) * cell);
  let a = (($int.to_float(angle) * 3.14159265)) / 180.0;
  let me = path(px, py, px + (cos(a) * 22.0), py + (sin(a) * 22.0), 34, 38, 4);
  return new VList($list.append(walls, listPrepend(me, $List$Empty$const)));
}

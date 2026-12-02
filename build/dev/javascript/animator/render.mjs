//# sourceMappingURL=render.mjs.map
import {
  setDrawing as set_drawing,
  setSpeed as set_speed,
  resetClock as reset_clock,
} from "./canvas.mjs";
import {
  List$Empty$const as $List$Empty$const,
  prepend as listPrepend,
  CustomType as $CustomType,
} from "./gleam.mjs";
import * as $shape from "./shape.mjs";
import { Line, Poly } from "./shape.mjs";

export { reset_clock, set_drawing, set_speed };

export class RenderPath extends $CustomType {
  constructor(points, thickness, color, fill, start, end) {
    super();
    this.points = points;
    this.thickness = thickness;
    this.color = color;
    this.fill = fill;
    this.start = start;
    this.end = end;
  }
}
export const RenderPath$RenderPath = (points, thickness, color, fill, start, end) =>
  new RenderPath(points, thickness, color, fill, start, end);
export const RenderPath$isRenderPath = (value) => value instanceof RenderPath;
export const RenderPath$RenderPath$points = (value) => value.points;
export const RenderPath$RenderPath$0 = (value) => value.points;
export const RenderPath$RenderPath$thickness = (value) => value.thickness;
export const RenderPath$RenderPath$1 = (value) => value.thickness;
export const RenderPath$RenderPath$color = (value) => value.color;
export const RenderPath$RenderPath$2 = (value) => value.color;
export const RenderPath$RenderPath$fill = (value) => value.fill;
export const RenderPath$RenderPath$3 = (value) => value.fill;
export const RenderPath$RenderPath$start = (value) => value.start;
export const RenderPath$RenderPath$4 = (value) => value.start;
export const RenderPath$RenderPath$end = (value) => value.end;
export const RenderPath$RenderPath$5 = (value) => value.end;

export function render_path(path, default_color) {
  let _block;
  let $ = path.color;
  if ($ === "") {
    _block = default_color;
  } else {
    _block = $;
  }
  let color = _block;
  let $1 = path.shape;
  if ($1 instanceof Line) {
    let a = $1.start;
    let b = $1.end;
    return new RenderPath(
      listPrepend(a, listPrepend(b, $List$Empty$const)),
      path.thickness,
      color,
      false,
      path.start,
      path.end,
    );
  } else {
    let points = $1.points;
    return new RenderPath(
      points,
      path.thickness,
      color,
      true,
      path.start,
      path.end,
    );
  }
}

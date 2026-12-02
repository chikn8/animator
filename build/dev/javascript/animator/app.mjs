//# sourceMappingURL=app.mjs.map
import * as $json from "../gleam_json/gleam/json.mjs";
import * as $decode from "../gleam_stdlib/gleam/dynamic/decode.mjs";
import * as $float from "../gleam_stdlib/gleam/float.mjs";
import * as $int from "../gleam_stdlib/gleam/int.mjs";
import * as $list from "../gleam_stdlib/gleam/list.mjs";
import * as $result from "../gleam_stdlib/gleam/result.mjs";
import * as $string from "../gleam_stdlib/gleam/string.mjs";
import * as $lustre from "../lustre/lustre.mjs";
import * as $attr from "../lustre/lustre/attribute.mjs";
import * as $effect from "../lustre/lustre/effect.mjs";
import * as $element from "../lustre/lustre/element.mjs";
import * as $html from "../lustre/lustre/element/html.mjs";
import * as $keyed from "../lustre/lustre/element/keyed.mjs";
import * as $event from "../lustre/lustre/event.mjs";
import * as $builtins from "./builtins.mjs";
import * as $data from "./data.mjs";
import * as $drawing from "./drawing.mjs";
import * as $editor from "./editor.mjs";
import * as $errors from "./errors.mjs";
import * as $examples from "./examples.mjs";
import {
  Ok,
  Empty as $Empty,
  List$Empty$const as $List$Empty$const,
  prepend as listPrepend,
  CustomType as $CustomType,
  makeError,
} from "./gleam.mjs";
import * as $parser from "./parser.mjs";
import * as $render from "./render.mjs";
import * as $shape from "./shape.mjs";
import * as $player from "./world/player.mjs";

const FILEPATH = "src/app.gleam";

export class Model extends $CustomType {
  constructor(source, code_open, error, shape, speed, drawings, current, menu_version) {
    super();
    this.source = source;
    this.code_open = code_open;
    this.error = error;
    this.shape = shape;
    this.speed = speed;
    this.drawings = drawings;
    this.current = current;
    this.menu_version = menu_version;
  }
}
export const Model$Model = (source, code_open, error, shape, speed, drawings, current, menu_version) =>
  new Model(source,
  code_open,
  error,
  shape,
  speed,
  drawings,
  current,
  menu_version);
export const Model$isModel = (value) => value instanceof Model;
export const Model$Model$source = (value) => value.source;
export const Model$Model$0 = (value) => value.source;
export const Model$Model$code_open = (value) => value.code_open;
export const Model$Model$1 = (value) => value.code_open;
export const Model$Model$error = (value) => value.error;
export const Model$Model$2 = (value) => value.error;
export const Model$Model$shape = (value) => value.shape;
export const Model$Model$3 = (value) => value.shape;
export const Model$Model$speed = (value) => value.speed;
export const Model$Model$4 = (value) => value.speed;
export const Model$Model$drawings = (value) => value.drawings;
export const Model$Model$5 = (value) => value.drawings;
export const Model$Model$current = (value) => value.current;
export const Model$Model$6 = (value) => value.current;
export const Model$Model$menu_version = (value) => value.menu_version;
export const Model$Model$7 = (value) => value.menu_version;

export class SetCode extends $CustomType {
  constructor($0) {
    super();
    this[0] = $0;
  }
}
export const Msg$SetCode = ($0) => new SetCode($0);
export const Msg$isSetCode = (value) => value instanceof SetCode;
export const Msg$SetCode$0 = (value) => value[0];

export class SetShape extends $CustomType {
  constructor($0) {
    super();
    this[0] = $0;
  }
}
export const Msg$SetShape = ($0) => new SetShape($0);
export const Msg$isSetShape = (value) => value instanceof SetShape;
export const Msg$SetShape$0 = (value) => value[0];

export class SetSpeed extends $CustomType {
  constructor($0) {
    super();
    this[0] = $0;
  }
}
export const Msg$SetSpeed = ($0) => new SetSpeed($0);
export const Msg$isSetSpeed = (value) => value instanceof SetSpeed;
export const Msg$SetSpeed$0 = (value) => value[0];

export class PickDrawing extends $CustomType {
  constructor($0) {
    super();
    this[0] = $0;
  }
}
export const Msg$PickDrawing = ($0) => new PickDrawing($0);
export const Msg$isPickDrawing = (value) => value instanceof PickDrawing;
export const Msg$PickDrawing$0 = (value) => value[0];

export class NewDrawing extends $CustomType {
  constructor($0) {
    super();
    this[0] = $0;
  }
}
export const Msg$NewDrawing = ($0) => new NewDrawing($0);
export const Msg$isNewDrawing = (value) => value instanceof NewDrawing;
export const Msg$NewDrawing$0 = (value) => value[0];

export class ToggleCode extends $CustomType {}
export const Msg$ToggleCode$const = new ToggleCode();
export const Msg$ToggleCode = () => Msg$ToggleCode$const;
export const Msg$isToggleCode = (value) => value instanceof ToggleCode;

export class PlayerMoved extends $CustomType {}
export const Msg$PlayerMoved$const = new PlayerMoved();
export const Msg$PlayerMoved = () => Msg$PlayerMoved$const;
export const Msg$isPlayerMoved = (value) => value instanceof PlayerMoved;

const path_color = "#cfe3ff";

const default_shape = 10;

const default_code = "fn draw(shape_slider: Int) -> List(Path) {\n  [Path(Line(Point(0, 0), Point(100, 100)), 0, 10, 2)]\n}\n";

/**
 * The one localStorage key that holds the whole library.
 * 
 * @ignore
 */
const storage_key = "animator-library";

/**
 * The value of the menu's "New drawing..." option, which no drawing name can be
 * confused with because names come from the prompt and this one has brackets.
 * 
 * @ignore
 */
const new_option = "[new drawing]";

const speed_max = 3.0;

const speed_min = -3.0;

const shape_max = 100;

const shape_min = 0;

/**
 * Your app's public address, once you've deployed it in Problem 13, such as
 * "https://your-username.github.io/animator/".
 */
export const public_url = "https://chikn8.github.io/animator/";

/**
 * Set to True if you would like your app's URL included in the course gallery.
 */
export const include_app_in_gallery = false;

/**
 * A link to your video from Problem 14, which anyone with the link can watch.
 */
export const video_url = "";

/**
 * Set to True if you would like your video included in the course gallery.
 */
export const include_video_in_gallery = false;

function run_source(shape_slider, source) {
  let $ = $parser.parse_program(source, $builtins.global_frame());
  if ($ instanceof Ok) {
    let program = $[0];
    let _pipe = $drawing.try_draw(shape_slider, program);
    return $result.map_error(_pipe, $errors.error_message);
  } else {
    return $;
  }
}

function run_and_draw(model, restart, clear_on_error) {
  let $ = run_source(model.shape, model.source);
  if ($ instanceof Ok) {
    let paths = $[0];
    return [
      new Model(
        model.source,
        model.code_open,
        "",
        model.shape,
        model.speed,
        model.drawings,
        model.current,
        model.menu_version,
      ),
      $effect.from(
        (_) => {
          $render.set_drawing(
            $list.map(
              paths,
              (_capture) => { return $render.render_path(_capture, path_color); },
            ),
          );
          if (restart) {
            return $render.reset_clock();
          } else {
            return undefined;
          }
        },
      ),
    ];
  } else {
    let msg = $[0];
    return [
      new Model(
        model.source,
        model.code_open,
        msg,
        model.shape,
        model.speed,
        model.drawings,
        model.current,
        model.menu_version,
      ),
      (() => {
        if (clear_on_error) {
          return $effect.from(
            (_) => { return $render.set_drawing($List$Empty$const); },
          );
        } else {
          return $effect.none();
        }
      })(),
    ];
  }
}

/**
 * Extension: whether the code reads the player, which makes the controls live.
 * 
 * @ignore
 */
function uses_player(source) {
  return $string.contains(source, "player_");
}

/**
 * Run the code at the current shape value. On success, replace the canvas drawing
 * (on every successful run, even when it's empty or unchanged), restarting the
 * animation if `restart`. On failure, show the error, and either clear the canvas
 * (`clear_on_error`, when opening a drawing) or keep the last drawing (while
 * editing, so a half-typed line doesn't blank the canvas).
 * 
 * @ignore
 */
function redraw(model, restart, clear_on_error) {
  let active = uses_player(model.source);
  let $ = run_and_draw(model, restart, clear_on_error);
  let model$1 = $[0];
  let draw = $[1];
  return [
    model$1,
    $effect.batch(
      listPrepend(
        draw,
        listPrepend(
          $effect.from((_) => { return $player.set_active(active); }),
          $List$Empty$const,
        ),
      ),
    ),
  ];
}

function source_of(drawings, name) {
  let _pipe = $list.key_find(drawings, name);
  return $result.unwrap(_pipe, default_code);
}

function library_decoder() {
  let drawing = $decode.field(
    "name",
    $decode.string,
    (name) => {
      return $decode.field(
        "source",
        $decode.string,
        (source) => { return $decode.success([name, source]); },
      );
    },
  );
  return $decode.field(
    "current",
    $decode.string,
    (current) => {
      return $decode.field(
        "drawings",
        $decode.list(drawing),
        (drawings) => { return $decode.success([current, drawings]); },
      );
    },
  );
}

/**
 * The saved library's open drawing and its drawings, or the examples (with the
 * first one open) if nothing usable is saved.
 * 
 * @ignore
 */
function load_library() {
  let _block;
  let _pipe = $data.storage_get(storage_key);
  _block = $result.try$(
    _pipe,
    (text) => {
      let _pipe$1 = $json.parse(text, library_decoder());
      return $result.replace_error(_pipe$1, undefined);
    },
  );
  let saved = _block;
  if (saved instanceof Ok) {
    let $ = saved[0][1];
    if ($ instanceof $Empty) {
      let $1 = $examples.all;
      let first;
      if ($1 instanceof $Empty) {
        throw makeError(
          "let_assert",
          FILEPATH,
          "app",
          133,
          "load_library",
          "Pattern match failed, no pattern matched the value.",
          {
            value: $1,
            start: 4171,
            end: 4208,
            pattern_start: 4182,
            pattern_end: 4193
          }
        )
      } else {
        first = $1.head;
      }
      return [first[0], $examples.all];
    } else {
      let current = saved[0][0];
      let drawings = $;
      let first = $.head;
      let $1 = $list.key_find(drawings, current);
      if ($1 instanceof Ok) {
        return [current, drawings];
      } else {
        return [first[0], drawings];
      }
    }
  } else {
    let $ = $examples.all;
    let first;
    if ($ instanceof $Empty) {
      throw makeError(
        "let_assert",
        FILEPATH,
        "app",
        133,
        "load_library",
        "Pattern match failed, no pattern matched the value.",
        {
          value: $,
          start: 4171,
          end: 4208,
          pattern_start: 4182,
          pattern_end: 4193
        }
      )
    } else {
      first = $.head;
    }
    return [first[0], $examples.all];
  }
}

export function init(_) {
  let $ = load_library();
  let current = $[0];
  let drawings = $[1];
  let source = source_of(drawings, current);
  let model = new Model(
    source,
    true,
    "",
    default_shape,
    1.0,
    drawings,
    current,
    0,
  );
  let $1 = redraw(model, true, true);
  let model$1 = $1[0];
  let draw = $1[1];
  return [
    model$1,
    $effect.batch(
      listPrepend(
        $editor.mount(source, (var0) => { return new SetCode(var0); }),
        listPrepend(
          draw,
          listPrepend(
            $effect.from(
              (dispatch) => {
                return $player.start(
                  () => { return dispatch(Msg$PlayerMoved$const); },
                );
              },
            ),
            $List$Empty$const,
          ),
        ),
      ),
    ),
  ];
}

/**
 * Save the whole library and which drawing is open.
 * 
 * @ignore
 */
function save_library(model) {
  let _block;
  let _pipe = $json.object(
    listPrepend(
      ["current", $json.string(model.current)],
      listPrepend(
        [
          "drawings",
          $json.array(
            model.drawings,
            (d) => {
              return $json.object(
                listPrepend(
                  ["name", $json.string(d[0])],
                  listPrepend(["source", $json.string(d[1])], $List$Empty$const),
                ),
              );
            },
          ),
        ],
        $List$Empty$const,
      ),
    ),
  );
  _block = $json.to_string(_pipe);
  let text = _block;
  return $effect.from((_) => { return $data.storage_set(storage_key, text); });
}

/**
 * Open the drawing called name: show its code in the editor, animate it from the
 * start (or show its error and draw nothing), and remember it as open.
 * 
 * @ignore
 */
function open_drawing(model, name) {
  let source = source_of(model.drawings, name);
  let $ = redraw(
    new Model(
      source,
      model.code_open,
      model.error,
      model.shape,
      model.speed,
      model.drawings,
      name,
      model.menu_version,
    ),
    true,
    true,
  );
  let model$1 = $[0];
  let draw = $[1];
  return [
    model$1,
    $effect.batch(
      listPrepend(
        $editor.mount(source, (var0) => { return new SetCode(var0); }),
        listPrepend(draw, listPrepend(save_library(model$1), $List$Empty$const)),
      ),
    ),
  ];
}

function parse_number(value) {
  let $ = $float.parse(value);
  if ($ instanceof Ok) {
    return $;
  } else {
    let _pipe = $int.parse(value);
    return $result.map(_pipe, $int.to_float);
  }
}

export function update(model, msg) {
  if (msg instanceof SetCode) {
    let text = msg[0];
    let drawings = $list.key_set(model.drawings, model.current, text);
    let $ = redraw(
      new Model(
        text,
        model.code_open,
        model.error,
        model.shape,
        model.speed,
        drawings,
        model.current,
        model.menu_version,
      ),
      true,
      false,
    );
    let model$1 = $[0];
    let draw = $[1];
    return [
      model$1,
      $effect.batch(
        listPrepend(draw, listPrepend(save_library(model$1), $List$Empty$const)),
      ),
    ];
  } else if (msg instanceof SetShape) {
    let value = msg[0];
    let $ = $int.parse(value);
    if ($ instanceof Ok) {
      let n = $[0];
      return redraw(
        new Model(
          model.source,
          model.code_open,
          model.error,
          n,
          model.speed,
          model.drawings,
          model.current,
          model.menu_version,
        ),
        false,
        false,
      );
    } else {
      return [model, $effect.none()];
    }
  } else if (msg instanceof SetSpeed) {
    let value = msg[0];
    let $ = parse_number(value);
    if ($ instanceof Ok) {
      let rate = $[0];
      return [
        new Model(
          model.source,
          model.code_open,
          model.error,
          model.shape,
          rate,
          model.drawings,
          model.current,
          model.menu_version,
        ),
        $effect.from((_) => { return $render.set_speed(rate); }),
      ];
    } else {
      return [model, $effect.none()];
    }
  } else if (msg instanceof PickDrawing) {
    let name = msg[0];
    if (name === "[new drawing]") {
      return [
        model,
        $effect.from(
          (dispatch) => {
            return dispatch(new NewDrawing($data.prompt_drawing_name()));
          },
        ),
      ];
    } else {
      let name$1 = msg[0];
      return open_drawing(model, name$1);
    }
  } else if (msg instanceof NewDrawing) {
    let $ = msg[0];
    if ($ === "") {
      return [
        new Model(
          model.source,
          model.code_open,
          model.error,
          model.shape,
          model.speed,
          model.drawings,
          model.current,
          model.menu_version + 1,
        ),
        $effect.none(),
      ];
    } else {
      let name = $;
      let $1 = $list.key_find(model.drawings, name);
      if ($1 instanceof Ok) {
        return open_drawing(model, name);
      } else {
        return open_drawing(
          new Model(
            model.source,
            model.code_open,
            model.error,
            model.shape,
            model.speed,
            $list.append(
              model.drawings,
              listPrepend([name, default_code], $List$Empty$const),
            ),
            model.current,
            model.menu_version,
          ),
          name,
        );
      }
    }
  } else if (msg instanceof ToggleCode) {
    return [
      new Model(
        model.source,
        !model.code_open,
        model.error,
        model.shape,
        model.speed,
        model.drawings,
        model.current,
        model.menu_version,
      ),
      $effect.none(),
    ];
  } else {
    let _block;
    let $1 = uses_player(model.source);
    if ($1) {
      _block = redraw(model, false, false);
    } else {
      _block = [model, $effect.none()];
    }
    let $ = _block;
    let model$1 = $[0];
    let draw = $[1];
    return [
      model$1,
      $effect.batch(
        listPrepend(
          draw,
          listPrepend(
            $effect.from((_) => { return $player.frame_done(); }),
            $List$Empty$const,
          ),
        ),
      ),
    ];
  }
}

function view_error(model) {
  let $ = model.error;
  if ($ === "") {
    return $element.none();
  } else {
    let msg = $;
    return $html.pre(
      listPrepend($attr.class$("error-msg"), $List$Empty$const),
      listPrepend($html.text(msg), $List$Empty$const),
    );
  }
}

function view_hud(model) {
  let $ = uses_player(model.source);
  if ($) {
    return $html.div(
      listPrepend(
        $attr.id("world-hud"),
        listPrepend($attr.class$("world-hud"), $List$Empty$const),
      ),
      $List$Empty$const,
    );
  } else {
    return $element.none();
  }
}

function view_slider(label, value, shown, test_id, min, max, step, on_input) {
  return $html.label(
    listPrepend($attr.class$("slider"), $List$Empty$const),
    listPrepend(
      $html.span(
        listPrepend($attr.class$("slider-label"), $List$Empty$const),
        listPrepend($html.text(label), $List$Empty$const),
      ),
      listPrepend(
        $html.input(
          listPrepend(
            $attr.type_("range"),
            listPrepend(
              $attr.attribute("data-test-id", test_id),
              listPrepend(
                $attr.min(min),
                listPrepend(
                  $attr.max(max),
                  listPrepend(
                    $attr.step(step),
                    listPrepend(
                      $attr.value(value),
                      listPrepend($event.on_input(on_input), $List$Empty$const),
                    ),
                  ),
                ),
              ),
            ),
          ),
        ),
        listPrepend(
          $html.span(
            listPrepend($attr.class$("slider-value"), $List$Empty$const),
            listPrepend($html.text(shown), $List$Empty$const),
          ),
          $List$Empty$const,
        ),
      ),
    ),
  );
}

function view_controls(model) {
  return $html.div(
    listPrepend($attr.class$("controls"), $List$Empty$const),
    listPrepend(
      view_slider(
        "Shape",
        $int.to_string(model.shape),
        $int.to_string(model.shape),
        "shape-slider",
        $int.to_string(shape_min),
        $int.to_string(shape_max),
        "1",
        (var0) => { return new SetShape(var0); },
      ),
      listPrepend(
        view_slider(
          "Speed",
          $float.to_string(model.speed),
          $float.to_string(model.speed) + "x",
          "speed-slider",
          $float.to_string(speed_min),
          $float.to_string(speed_max),
          "0.1",
          (var0) => { return new SetSpeed(var0); },
        ),
        $List$Empty$const,
      ),
    ),
  );
}

function view_reveal_code(model) {
  let $ = model.code_open;
  if ($) {
    return $element.none();
  } else {
    return $html.button(
      listPrepend(
        $attr.class$("icon-btn reveal-code"),
        listPrepend(
          $attr.attribute("title", "Show code"),
          listPrepend($event.on_click(Msg$ToggleCode$const), $List$Empty$const),
        ),
      ),
      listPrepend($html.text("⟩"), $List$Empty$const),
    );
  }
}

function view_anim(model) {
  return $html.div(
    listPrepend($attr.class$("canvas-area"), $List$Empty$const),
    listPrepend(
      view_reveal_code(model),
      listPrepend(
        view_controls(model),
        listPrepend(
          $html.canvas(
            listPrepend(
              $attr.id("animation-canvas"),
              listPrepend($attr.class$("canvas"), $List$Empty$const),
            ),
          ),
          listPrepend(
            view_hud(model),
            listPrepend(view_error(model), $List$Empty$const),
          ),
        ),
      ),
    ),
  );
}

function view_library(model) {
  let options = $list.map(
    model.drawings,
    (d) => {
      return $html.option(
        listPrepend(
          $attr.value(d[0]),
          listPrepend($attr.selected(d[0] === model.current), $List$Empty$const),
        ),
        d[0],
      );
    },
  );
  let menu = $html.select(
    listPrepend(
      $attr.class$("drawing-select"),
      listPrepend(
        $attr.attribute("data-test-id", "drawing-select"),
        listPrepend(
          $attr.value(model.current),
          listPrepend(
            $event.on_change((var0) => { return new PickDrawing(var0); }),
            $List$Empty$const,
          ),
        ),
      ),
    ),
    $list.append(
      options,
      listPrepend(
        $html.option(
          listPrepend($attr.value(new_option), $List$Empty$const),
          "New drawing...",
        ),
        $List$Empty$const,
      ),
    ),
  );
  return $keyed.div(
    listPrepend($attr.class$("library-bar"), $List$Empty$const),
    listPrepend(
      ["menu-" + $int.to_string(model.menu_version), menu],
      $List$Empty$const,
    ),
  );
}

export function view(model) {
  let _block;
  let $ = model.code_open;
  if ($) {
    _block = "app";
  } else {
    _block = "app code-hidden";
  }
  let app_class = _block;
  return $html.div(
    listPrepend($attr.class$(app_class), $List$Empty$const),
    listPrepend(
      $html.div(
        listPrepend($attr.class$("code-col"), $List$Empty$const),
        listPrepend(
          view_library(model),
          listPrepend(
            $editor.view_panel(Msg$ToggleCode$const),
            $List$Empty$const,
          ),
        ),
      ),
      listPrepend(view_anim(model), $List$Empty$const),
    ),
  );
}

export function main() {
  let app = $lustre.application(init, update, view);
  let $ = $lustre.start(app, "#app", undefined);
  if (!($ instanceof Ok)) {
    throw makeError(
      "let_assert",
      FILEPATH,
      "app",
      483,
      "main",
      "Pattern match failed, no pattern matched the value.",
      {
        value: $,
        start: 15395,
        end: 15444,
        pattern_start: 15406,
        pattern_end: 15411
      }
    )
  }
  return undefined;
}

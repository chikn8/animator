//// Animator -- an application for program-generated drawings.

import builtins
import data
import drawing
import editor
import errors
import examples
import gleam/dynamic/decode
import gleam/float
import gleam/int
import gleam/json
import gleam/list
import gleam/result
import gleam/string
import lustre
import lustre/attribute as attr
import lustre/effect.{type Effect}
import lustre/element.{type Element}
import lustre/element/html
import lustre/element/keyed
import lustre/event
import parser
import render
import shape.{type Path}
import world/player

/// Your app's public address, once you've deployed it in Problem 13, such as
/// "https://your-username.github.io/animator/".
pub const public_url = "https://chikn8.github.io/animator/"

/// Set to True if you would like your app's URL included in the course gallery.
pub const include_app_in_gallery = False

/// A link to your video from Problem 14, which anyone with the link can watch.
pub const video_url = ""

/// Set to True if you would like your video included in the course gallery.
pub const include_video_in_gallery = False

const default_code =
  "fn draw(shape_slider: Int) -> List(Path) {\n  [Path(Line(Point(0, 0), Point(100, 100)), 0, 10, 2)]\n}\n"

// ── Model ──────────────────────────────────────────────────────────────────────

pub type Model {
  Model(
    // The code in the editor.
    source: String,
    // Whether the code editor is shown.
    code_open: Bool,
    // The parse or evaluation error for the current code, or "" if it runs.
    error: String,
    // The value passed to draw, set by the shape slider.
    shape: Int,
    // The animation's speed, a multiple of normal speed (negative plays backward).
    speed: Float,
    // The drawing library, in menu order: each drawing's name and source.
    drawings: List(#(String, String)),
    // The name of the drawing open in the editor.
    current: String,
    // Bumped to rebuild the drawing menu, so it shows `current` again after the
    // user picks "New drawing..." and then cancels.
    menu_version: Int,
  )
}

pub type Msg {
  SetCode(String)
  SetShape(String)
  SetSpeed(String)

  // Drawing library
  PickDrawing(String)
  NewDrawing(String)

  // Layout controls
  ToggleCode

  // Extension: the Minefinity player moved (keyboard, mouse or touch), so the
  // view should be redrawn.
  PlayerMoved
}

// ── Init ───────────────────────────────────────────────────────────────────────

pub fn init(_flags: Nil) -> #(Model, Effect(Msg)) {
  // Restore the saved library, or start with the examples.
  let #(current, drawings) = load_library()
  let source = source_of(drawings, current)
  let model =
    Model(
      source:,
      code_open: True,
      error: "",
      shape: default_shape,
      speed: 1.0,
      drawings:,
      current:,
      menu_version: 0,
    )
  let #(model, draw) = redraw(model, True, True)
  #(
    model,
    effect.batch([
      editor.mount(source, SetCode),
      draw,
      effect.from(fn(dispatch) { player.start(fn() { dispatch(PlayerMoved) }) }),
    ]),
  )
}

// ── Drawing library (stored in localStorage) ──────────────────────────────────

/// The one localStorage key that holds the whole library.
const storage_key = "animator-library"

/// The saved library's open drawing and its drawings, or the examples (with the
/// first one open) if nothing usable is saved.
fn load_library() -> #(String, List(#(String, String))) {
  let saved =
    data.storage_get(storage_key)
    |> result.try(fn(text) {
      json.parse(text, library_decoder()) |> result.replace_error(Nil)
    })
  case saved {
    Ok(#(current, [first, ..] as drawings)) ->
      case list.key_find(drawings, current) {
        Ok(_) -> #(current, drawings)
        Error(Nil) -> #(first.0, drawings)
      }
    _ -> {
      let assert [first, ..] = examples.all
      #(first.0, examples.all)
    }
  }
}

fn library_decoder() -> decode.Decoder(#(String, List(#(String, String)))) {
  let drawing = {
    use name <- decode.field("name", decode.string)
    use source <- decode.field("source", decode.string)
    decode.success(#(name, source))
  }
  use current <- decode.field("current", decode.string)
  use drawings <- decode.field("drawings", decode.list(drawing))
  decode.success(#(current, drawings))
}

/// Save the whole library and which drawing is open.
fn save_library(model: Model) -> Effect(Msg) {
  let text =
    json.object([
      #("current", json.string(model.current)),
      #(
        "drawings",
        json.array(model.drawings, fn(d) {
          json.object([
            #("name", json.string(d.0)),
            #("source", json.string(d.1)),
          ])
        }),
      ),
    ])
    |> json.to_string
  effect.from(fn(_dispatch) { data.storage_set(storage_key, text) })
}

fn source_of(drawings: List(#(String, String)), name: String) -> String {
  list.key_find(drawings, name) |> result.unwrap(default_code)
}

/// Open the drawing called name: show its code in the editor, animate it from the
/// start (or show its error and draw nothing), and remember it as open.
fn open_drawing(model: Model, name: String) -> #(Model, Effect(Msg)) {
  let source = source_of(model.drawings, name)
  let #(model, draw) =
    redraw(Model(..model, current: name, source:), True, True)
  #(
    model,
    effect.batch([editor.mount(source, SetCode), draw, save_library(model)]),
  )
}

/// The value of the menu's "New drawing..." option, which no drawing name can be
/// confused with because names come from the prompt and this one has brackets.
const new_option = "[new drawing]"

// Parse and evaluate a draw function at the given shape-slider value, returning
// the rendered paths on success, or a human-readable message on failure.
fn run_source(shape_slider: Int, source: String) -> Result(List(Path), String) {
  case parser.parse_program(source, builtins.global_frame()) {
    Error(msg) -> Error(msg)
    Ok(program) ->
      drawing.try_draw(shape_slider, program)
      // Convert Error(EvalError) to Error(String) with a useful error message.
      |> result.map_error(errors.error_message)
  }
}

// ── Update ─────────────────────────────────────────────────────────────────────

pub fn update(model: Model, msg: Msg) -> #(Model, Effect(Msg)) {
  case msg {
    ToggleCode -> #(Model(..model, code_open: !model.code_open), effect.none())

    // After each keystroke in the editor, evaluate user code: animate its paths
    // from the start, or show its error.
    SetCode(text) -> {
      // Keep the open drawing's saved source in step with the editor.
      let drawings = list.key_set(model.drawings, model.current, text)
      let #(model, draw) =
        redraw(Model(..model, source: text, drawings:), True, False)
      #(model, effect.batch([draw, save_library(model)]))
    }

    PickDrawing(name) if name == new_option -> #(
      model,
      effect.from(fn(dispatch) {
        dispatch(NewDrawing(data.prompt_drawing_name()))
      }),
    )
    PickDrawing(name) -> open_drawing(model, name)

    // Cancelled (or left blank): put the menu back on the open drawing.
    NewDrawing("") -> #(
      Model(..model, menu_version: model.menu_version + 1),
      effect.none(),
    )
    NewDrawing(name) ->
      case list.key_find(model.drawings, name) {
        // A drawing with that name already exists: open it.
        Ok(_) -> open_drawing(model, name)
        Error(Nil) ->
          open_drawing(
            Model(
              ..model,
              drawings: list.append(model.drawings, [#(name, default_code)]),
            ),
            name,
          )
      }

    // Moving the shape slider redraws at the new value without restarting the
    // animation, so a finished drawing stays complete while you drag.
    SetShape(value) ->
      case int.parse(value) {
        Ok(n) -> redraw(Model(..model, shape: n), False, False)
        Error(Nil) -> #(model, effect.none())
      }

    // Redraw at the player's new position without restarting the animation, so
    // instant paths stay shown. Drawings that don't read the player ignore it.
    PlayerMoved -> {
      let #(model, draw) = case uses_player(model.source) {
        True -> redraw(model, False, False)
        False -> #(model, effect.none())
      }
      #(model, effect.batch([draw, effect.from(fn(_) { player.frame_done() })]))
    }

    SetSpeed(value) ->
      case parse_number(value) {
        Ok(rate) -> #(
          Model(..model, speed: rate),
          effect.from(fn(_dispatch) { render.set_speed(rate) }),
        )
        Error(Nil) -> #(model, effect.none())
      }
  }
}

/// Run the code at the current shape value. On success, replace the canvas drawing
/// (on every successful run, even when it's empty or unchanged), restarting the
/// animation if `restart`. On failure, show the error, and either clear the canvas
/// (`clear_on_error`, when opening a drawing) or keep the last drawing (while
/// editing, so a half-typed line doesn't blank the canvas).
fn redraw(
  model: Model,
  restart: Bool,
  clear_on_error: Bool,
) -> #(Model, Effect(Msg)) {
  let active = uses_player(model.source)
  let #(model, draw) = run_and_draw(model, restart, clear_on_error)
  #(
    model,
    effect.batch([draw, effect.from(fn(_) { player.set_active(active) })]),
  )
}

/// Extension: whether the code reads the player, which makes the controls live.
fn uses_player(source: String) -> Bool {
  string.contains(source, "player_")
}

fn run_and_draw(
  model: Model,
  restart: Bool,
  clear_on_error: Bool,
) -> #(Model, Effect(Msg)) {
  case run_source(model.shape, model.source) {
    Ok(paths) -> #(
      Model(..model, error: ""),
      effect.from(fn(_dispatch) {
        render.set_drawing(list.map(paths, render.render_path(_, path_color)))
        case restart {
          True -> render.reset_clock()
          False -> Nil
        }
      }),
    )
    Error(msg) -> #(Model(..model, error: msg), case clear_on_error {
      True -> effect.from(fn(_dispatch) { render.set_drawing([]) })
      False -> effect.none()
    })
  }
}

// A slider's value as a Float: "1" and "-0.5" both parse.
fn parse_number(value: String) -> Result(Float, Nil) {
  case float.parse(value) {
    Ok(x) -> Ok(x)
    Error(Nil) -> int.parse(value) |> result.map(int.to_float)
  }
}

const default_shape = 10

const shape_min = 0

const shape_max = 100

const speed_min = -3.0

const speed_max = 3.0

const path_color = "#cfe3ff"

// ── View ──────────────────────────────────────────────────────────────────
//
// Two side-by-side panes: the code editor on the left and its rendered output on
// the right. The code column can be hidden to expand the right pane.

pub fn view(model: Model) -> Element(Msg) {
  let app_class = case model.code_open {
    True -> "app"
    False -> "app code-hidden"
  }
  // The code column still exists even when hidden (CSS collapses it) so the
  // mounted CodeMirror editor keeps its state across show/hide.
  html.div([attr.class(app_class)], [
    html.div([attr.class("code-col")], [
      view_library(model),
      editor.view_panel(ToggleCode),
    ]),
    view_anim(model),
  ])
}

// The drawing menu: every saved drawing, then an option to create a new one.
fn view_library(model: Model) -> Element(Msg) {
  let options =
    list.map(model.drawings, fn(d) {
      html.option([attr.value(d.0), attr.selected(d.0 == model.current)], d.0)
    })
  let menu =
    html.select(
      [
        attr.class("drawing-select"),
        attr.attribute("data-test-id", "drawing-select"),
        attr.value(model.current),
        event.on_change(PickDrawing),
      ],
      list.append(options, [
        html.option([attr.value(new_option)], "New drawing..."),
      ]),
    )
  keyed.div([attr.class("library-bar")], [
    #("menu-" <> int.to_string(model.menu_version), menu),
  ])
}

fn view_anim(model: Model) -> Element(Msg) {
  html.div([attr.class("canvas-area")], [
    view_reveal_code(model),
    view_controls(model),
    html.canvas([attr.id("animation-canvas"), attr.class("canvas")]),
    view_hud(model),
    view_error(model),
  ])
}

// The shape and speed sliders, overlaid on the top-right of the animation pane.
fn view_controls(model: Model) -> Element(Msg) {
  html.div([attr.class("controls")], [
    view_slider(
      "Shape",
      int.to_string(model.shape),
      int.to_string(model.shape),
      "shape-slider",
      int.to_string(shape_min),
      int.to_string(shape_max),
      "1",
      SetShape,
    ),
    view_slider(
      "Speed",
      float.to_string(model.speed),
      float.to_string(model.speed) <> "x",
      "speed-slider",
      float.to_string(speed_min),
      float.to_string(speed_max),
      "0.1",
      SetSpeed,
    ),
  ])
}

fn view_slider(
  label: String,
  value: String,
  shown: String,
  test_id: String,
  min: String,
  max: String,
  step: String,
  on_input: fn(String) -> Msg,
) -> Element(Msg) {
  html.label([attr.class("slider")], [
    html.span([attr.class("slider-label")], [html.text(label)]),
    html.input([
      attr.type_("range"),
      attr.attribute("data-test-id", test_id),
      attr.min(min),
      attr.max(max),
      attr.step(step),
      attr.value(value),
      event.on_input(on_input),
    ]),
    html.span([attr.class("slider-value")], [html.text(shown)]),
  ])
}

// Extension: the Minefinity HUD (position, facing, FPS, controls). Its text is
// written by input_ffi.mjs each frame, so Lustre renders only the empty box.
fn view_hud(model: Model) -> Element(Msg) {
  case uses_player(model.source) {
    True -> html.div([attr.id("world-hud"), attr.class("world-hud")], [])
    False -> element.none()
  }
}

// The current code's error, overlaid on the bottom of the animation pane.
fn view_error(model: Model) -> Element(Msg) {
  case model.error {
    "" -> element.none()
    msg -> html.pre([attr.class("error-msg")], [html.text(msg)])
  }
}

// The button that brings the code column back, overlaid on the top-left of the
// right pane. Nothing is rendered while the column is already showing (its own
// header holds the button that hides it).
fn view_reveal_code(model: Model) -> Element(Msg) {
  case model.code_open {
    True -> element.none()
    False ->
      html.button(
        [
          attr.class("icon-btn reveal-code"),
          attr.attribute("title", "Show code"),
          event.on_click(ToggleCode),
        ],
        [html.text("⟩")],
      )
  }
}

// ── Main ───────────────────────────────────────────────────────────────────────

pub fn main() -> Nil {
  let app = lustre.application(init, update, view)
  let assert Ok(_) = lustre.start(app, "#app", Nil)
  Nil
}

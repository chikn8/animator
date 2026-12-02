//// Extension (CONTROLS lane): where the player is. Keyboard, mouse and touch
//// input and per-frame movement with collision live in input_ffi.mjs.

import world/map

@external(javascript, "./input_ffi.mjs", "player_state")
fn player_state(x: Float, y: Float, angle: Float) -> #(Float, Float, Float)

/// The player's current x, y (blocks) and angle (degrees).
pub fn position() -> #(Float, Float, Float) {
  let #(x, y, a) = map.spawn()
  player_state(x, y, a)
}

/// Start listening for input and moving the player each animation frame;
/// `on_move` runs whenever the view should be redrawn.
@external(javascript, "./input_ffi.mjs", "start")
pub fn start(on_move: fn() -> Nil) -> Nil

/// Tell the input loop the redraw it asked for has finished.
@external(javascript, "./input_ffi.mjs", "frame_done")
pub fn frame_done() -> Nil

/// Whether the open drawing reads the player, so the controls are live.
@external(javascript, "./input_ffi.mjs", "set_active")
pub fn set_active(on: Bool) -> Nil

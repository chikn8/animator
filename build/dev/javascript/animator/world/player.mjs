//# sourceMappingURL=player.mjs.map
import * as $map from "../world/map.mjs";
import { player_state, start, frame_done, set_active } from "./input_ffi.mjs";

export { frame_done, set_active, start };

/**
 * The player's current x, y (blocks) and angle (degrees).
 */
export function position() {
  let $ = $map.spawn();
  let x = $[0];
  let y = $[1];
  let a = $[2];
  return player_state(x, y, a);
}

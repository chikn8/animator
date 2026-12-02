//# sourceMappingURL=map.mjs.map
import * as $list from "../../gleam_stdlib/gleam/list.mjs";
import { CustomType as $CustomType } from "../gleam.mjs";
import {
  block_at,
  texel,
  floor_color,
  light_specs,
  is_water_at,
  is_lava_at,
  region_name,
  cell_color,
  ascii_rows as ascii,
} from "./map_ffi.mjs";

export {
  ascii,
  block_at,
  cell_color,
  floor_color,
  is_lava_at,
  is_water_at,
  region_name,
  texel,
};

export class Light extends $CustomType {
  constructor(x, y, r, g, b, radius) {
    super();
    this.x = x;
    this.y = y;
    this.r = r;
    this.g = g;
    this.b = b;
    this.radius = radius;
  }
}
export const Light$Light = (x, y, r, g, b, radius) =>
  new Light(x, y, r, g, b, radius);
export const Light$isLight = (value) => value instanceof Light;
export const Light$Light$x = (value) => value.x;
export const Light$Light$0 = (value) => value.x;
export const Light$Light$y = (value) => value.y;
export const Light$Light$1 = (value) => value.y;
export const Light$Light$r = (value) => value.r;
export const Light$Light$2 = (value) => value.r;
export const Light$Light$g = (value) => value.g;
export const Light$Light$3 = (value) => value.g;
export const Light$Light$b = (value) => value.b;
export const Light$Light$4 = (value) => value.b;
export const Light$Light$radius = (value) => value.radius;
export const Light$Light$5 = (value) => value.radius;

export const width = 64;

export const height = 64;

/**
 * Whether a block stops the player and rays.
 */
export function is_solid(id) {
  return id !== 0;
}

/**
 * The world's colored lights (torches, lanterns, crystals, lava), 35 to 40 of them.
 */
export function lights() {
  return $list.map(
    light_specs(),
    (s) => {
      let x = s[0];
      let y = s[1];
      let r = s[2];
      let g = s[3];
      let b = s[4];
      let radius = s[5];
      return new Light(x, y, r, g, b, radius);
    },
  );
}

/**
 * Starting camera: x, y (blocks) and angle (degrees; 0 faces +x, 270 faces
 * north). Spawn stands in the plaza looking at the rune fountain.
 */
export function spawn() {
  return [32.0, 37.5, 270.0];
}

/**
 * How tall a block is drawn, in wall heights (1.0 is a normal wall).
 */
export function block_height(id) {
  if (id === 10) {
    return 1.6;
  } else if (id === 11) {
    return 1.4;
  } else if (id === 9) {
    return 1.3;
  } else if (id === 0) {
    return 0.0;
  } else {
    return 1.0;
  }
}

/**
 * Whether a block is the water block. Water is a floor zone, not a block, so this
 * is always False; use `is_water_at` for positions.
 */
export function is_water(id) {
  
  return false;
}

/**
 * Whether a block glows by itself (draw it unlit / full bright).
 */
export function emissive(id) {
  return (((id === 5) || (id === 6)) || (id === 13)) || (id === 15);
}

export function block_name(id) {
  if (id === 0) {
    return "Air";
  } else if (id === 1) {
    return "Stone Bricks";
  } else if (id === 2) {
    return "Mossy Cobble";
  } else if (id === 3) {
    return "Wood Planks";
  } else if (id === 4) {
    return "Hedge";
  } else if (id === 5) {
    return "Glow Crystal";
  } else if (id === 6) {
    return "Lava Rock";
  } else if (id === 7) {
    return "Bookshelf";
  } else if (id === 8) {
    return "Gold Block";
  } else if (id === 9) {
    return "Obsidian Glass";
  } else if (id === 10) {
    return "Tree Bark";
  } else if (id === 11) {
    return "Marble Pillar";
  } else if (id === 12) {
    return "Sandstone";
  } else if (id === 13) {
    return "Lantern";
  } else if (id === 14) {
    return "Cherry Leaves";
  } else if (id === 15) {
    return "Minefinity Rune";
  } else {
    return "Unknown";
  }
}

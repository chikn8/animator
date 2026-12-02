//// Extension (WORLD lane): the Minefinity world grid, its blocks, textures and lights.
////
//// The map is 64 x 64 cells, generated once (deterministically) in map_ffi.mjs
//// into a Uint8Array, so block_at, texel and floor_color are O(1) array reads.
////
//// Districts: Spawn Plaza (centre), Cherry Pond (north), Hedge Maze (north-west),
//// Castle Minefinity (north-east), Whispering Forest (west), Grand Library (east),
//// The Canal (y 41-42), Crystal Cave (south-west), Sunken Temple (south),
//// Lava Forge (south-east), and secret rooms in the castle, library, temple and forge.
////
//// Block ids:
////   0 air            1 stone bricks    2 mossy cobble   3 wood planks
////   4 hedge          5 crystal (glows) 6 lava rock      7 bookshelf
////   8 gold           9 obsidian glass 10 tree bark     11 marble pillar
////  12 sandstone     13 lantern        14 cherry leaves 15 Minefinity rune stone

import gleam/list

pub const width = 64

pub const height = 64

/// A colored point light in world coordinates (blocks).
pub type Light {
  Light(x: Float, y: Float, r: Int, g: Int, b: Int, radius: Float)
}

/// The block id at a cell; 0 is empty air. Outside the map is solid stone (1).
@external(javascript, "./map_ffi.mjs", "block_at")
pub fn block_at(x: Int, y: Int) -> Int

/// Whether a block stops the player and rays.
pub fn is_solid(id: Int) -> Bool {
  id != 0
}

/// The texture color of block `id` at texture coordinates u, v in [0, 1)
/// (v = 0 is the top of the wall). Textures are 16 x 16 texels.
@external(javascript, "./map_ffi.mjs", "texel")
pub fn texel(id: Int, u: Float, v: Float) -> #(Int, Int, Int)

/// The floor color at world position (x, y): 8 x 8 texels per cell, by district.
@external(javascript, "./map_ffi.mjs", "floor_color")
pub fn floor_color(x: Float, y: Float) -> #(Int, Int, Int)

@external(javascript, "./map_ffi.mjs", "light_specs")
fn light_specs() -> List(#(Float, Float, Int, Int, Int, Float))

/// The world's colored lights (torches, lanterns, crystals, lava), 35 to 40 of them.
pub fn lights() -> List(Light) {
  list.map(light_specs(), fn(s) {
    let #(x, y, r, g, b, radius) = s
    Light(x, y, r, g, b, radius)
  })
}

/// Starting camera: x, y (blocks) and angle (degrees; 0 faces +x, 270 faces
/// north). Spawn stands in the plaza looking at the rune fountain.
pub fn spawn() -> #(Float, Float, Float) {
  #(32.0, 37.5, 270.0)
}

/// How tall a block is drawn, in wall heights (1.0 is a normal wall).
pub fn block_height(id: Int) -> Float {
  case id {
    10 -> 1.6
    11 -> 1.4
    9 -> 1.3
    0 -> 0.0
    _ -> 1.0
  }
}

/// Whether a block is the water block. Water is a floor zone, not a block, so this
/// is always False; use `is_water_at` for positions.
pub fn is_water(id: Int) -> Bool {
  let _ = id
  False
}

/// Whether the floor at (x, y) is water (the canal, fountain, pond and well).
@external(javascript, "./map_ffi.mjs", "is_water_at")
pub fn is_water_at(x: Float, y: Float) -> Bool

/// Whether the floor at (x, y) is a lava pool.
@external(javascript, "./map_ffi.mjs", "is_lava_at")
pub fn is_lava_at(x: Float, y: Float) -> Bool

/// Whether a block glows by itself (draw it unlit / full bright).
pub fn emissive(id: Int) -> Bool {
  id == 5 || id == 6 || id == 13 || id == 15
}

pub fn block_name(id: Int) -> String {
  case id {
    0 -> "Air"
    1 -> "Stone Bricks"
    2 -> "Mossy Cobble"
    3 -> "Wood Planks"
    4 -> "Hedge"
    5 -> "Glow Crystal"
    6 -> "Lava Rock"
    7 -> "Bookshelf"
    8 -> "Gold Block"
    9 -> "Obsidian Glass"
    10 -> "Tree Bark"
    11 -> "Marble Pillar"
    12 -> "Sandstone"
    13 -> "Lantern"
    14 -> "Cherry Leaves"
    15 -> "Minefinity Rune"
    _ -> "Unknown"
  }
}

/// The district name at (x, y), e.g. "Hedge Maze" or "Secret Room".
@external(javascript, "./map_ffi.mjs", "region_name")
pub fn region_name(x: Float, y: Float) -> String

/// A single representative color for a cell (its block, or its floor), for minimaps.
@external(javascript, "./map_ffi.mjs", "cell_color")
pub fn cell_color(x: Int, y: Int) -> #(Int, Int, Int)

/// The map as text rows, for debugging. `.` floor, `~` water, `^` lava, `-` bridge,
/// `$` gold floor; blocks `#%=h*LBGOTISocR` are ids 1 to 15.
@external(javascript, "./map_ffi.mjs", "ascii_rows")
pub fn ascii() -> List(String)

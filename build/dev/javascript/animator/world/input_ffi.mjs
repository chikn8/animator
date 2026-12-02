// Extension (CONTROLS lane): the Minefinity player, driven by keyboard, mouse and
// touch. Movement is integrated here once per animation frame (with collision
// against the compiled Gleam map), and the app is told to re-run the draw program
// through a callback it registers on init (see app.gleam's PlayerMoved).
//
// Units: x, y in blocks (floats), angle in degrees. Angle 0 faces +x and angles
// grow clockwise on screen (+y points down), matching cos/sin in the renderers.

import { block_at, is_solid, spawn } from "./map.mjs";

const WALK = 3.0; // blocks per second
const RUN = 6.0;
const TURN = 140; // degrees per second for arrow / Q / E turning
const MOUSE_TURN = 0.25; // degrees per pixel of drag
const RADIUS = 0.22; // the player's collision radius, in blocks
const MIN_REDRAW_MS = 1000 / 30; // re-run the draw program at most ~30 times a second
const STALL_MS = 1000; // treat a lost frame_done as done after this long

let player = null;
let keys = new Set();
let onMove = null; // the app's callback: dispatches PlayerMoved
let active = false; // whether the open drawing reads player_*
let started = false;
let lastTs = 0;
let lastKey = ""; // the rounded state last sent to the app
let pending = false; // a redraw was requested and hasn't finished
let pendingSince = 0;
let lastRedrawAt = 0;
let renderMs = 0;
let redrawStamps = []; // completion times of recent redraws, for the FPS meter
let hudVisible = true;
let drag = null; // { id, x, y, touch } while a pointer drags on the canvas pane

function ensurePlayer() {
  if (player === null) {
    const [x, y, a] = spawn();
    player = { x, y, angle: a };
  }
}

/// Read by the draw language's player_x/player_y/player_angle built-ins.
export function player_state(spawn_x, spawn_y, spawn_angle) {
  if (player === null) player = { x: spawn_x, y: spawn_y, angle: spawn_angle };
  return [player.x, player.y, player.angle];
}

/// Whether the open drawing uses the player (so keys and redraws are live).
export function set_active(on) {
  active = on;
  if (!on) keys.clear();
  updateHud();
}

/// Called by the app after it has redrawn for a PlayerMoved message.
export function frame_done() {
  const now = performance.now();
  if (pending) renderMs = now - pendingSince;
  pending = false;
  redrawStamps.push(now);
  while (redrawStamps.length && now - redrawStamps[0] > 1000) redrawStamps.shift();
}

/// Install the input listeners and the movement loop, once.
export function start(callback) {
  onMove = callback;
  ensurePlayer();
  if (started || typeof window === "undefined") return;
  started = true;
  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", (e) => keys.delete(keyName(e)));
  window.addEventListener("blur", () => keys.clear());
  document.addEventListener("pointerdown", onPointerDown);
  document.addEventListener("pointermove", onPointerMove);
  document.addEventListener("pointerup", onPointerUp);
  document.addEventListener("pointercancel", onPointerUp);
  document.addEventListener("dblclick", (e) => {
    const c = canvasOf(e.target);
    if (active && c && c.requestPointerLock) c.requestPointerLock();
  });
  document.addEventListener("mousemove", (e) => {
    if (active && document.pointerLockElement && canvasOf(document.pointerLockElement)) {
      turnBy(e.movementX * MOUSE_TURN);
    }
  });
  lastTs = performance.now();
  requestAnimationFrame(tick);
}

// ── Input ─────────────────────────────────────────────────────────────────────

function keyName(e) {
  return e.key.length === 1 ? e.key.toLowerCase() : e.key;
}

// Keys typed into the code editor (CodeMirror), the drawing menu, a slider or a
// prompt never move the player.
function isTyping(target) {
  if (!target || !target.closest) return false;
  return !!target.closest(".cm-editor, input, select, textarea, [contenteditable]");
}

const GAME_KEYS = new Set([
  "w", "a", "s", "d", "q", "e",
  "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Shift",
]);

function onKeyDown(e) {
  if (!active || isTyping(e.target) || e.metaKey || e.ctrlKey || e.altKey) return;
  const k = keyName(e);
  if (k === "h") {
    hudVisible = !hudVisible;
    updateHud();
    return;
  }
  if (GAME_KEYS.has(k)) {
    keys.add(k);
    if (k.startsWith("Arrow")) e.preventDefault(); // don't scroll the page
  }
}

// The canvas pane element containing target, or null.
function canvasOf(target) {
  if (!target || !target.closest) return null;
  if (target.closest(".controls, .error-msg, .reveal-code")) return null;
  const pane = target.closest(".canvas-area");
  return pane ? pane.querySelector("#animation-canvas") : null;
}

function onPointerDown(e) {
  if (!active || !canvasOf(e.target)) return;
  drag = { id: e.pointerId, x: e.clientX, y: e.clientY, touch: e.pointerType === "touch" };
  // Clicking the world takes focus away from the editor, so WASD works next.
  if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  e.preventDefault();
}

function onPointerMove(e) {
  if (!drag || e.pointerId !== drag.id) return;
  const dx = e.clientX - drag.x;
  const dy = e.clientY - drag.y;
  drag.x = e.clientX;
  drag.y = e.clientY;
  turnBy(dx * MOUSE_TURN * (drag.touch ? 1.5 : 1));
  // On touch, dragging up and down walks forward and back.
  if (drag.touch) drag.walk = -dy;
}

function onPointerUp(e) {
  if (drag && e.pointerId === drag.id) drag = null;
}

function turnBy(deg) {
  ensurePlayer();
  player.angle = (((player.angle + deg) % 360) + 360) % 360;
}

// ── Movement ──────────────────────────────────────────────────────────────────

function solidAt(x, y) {
  return is_solid(block_at(Math.floor(x), Math.floor(y)));
}

// Whether a circle-ish box of RADIUS around (x, y) touches a solid block.
function blocked(x, y) {
  return (
    solidAt(x - RADIUS, y - RADIUS) ||
    solidAt(x + RADIUS, y - RADIUS) ||
    solidAt(x - RADIUS, y + RADIUS) ||
    solidAt(x + RADIUS, y + RADIUS)
  );
}

// Move by (dx, dy), one axis at a time so the player slides along walls. A
// player already stuck inside a block may move freely until it's out.
function moveBy(dx, dy) {
  const stuck = blocked(player.x, player.y);
  // Sub-step so a fast frame can't tunnel through a thin wall.
  const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / 0.1));
  for (let i = 0; i < steps; i++) {
    const nx = player.x + dx / steps;
    if (stuck || !blocked(nx, player.y)) player.x = nx;
    const ny = player.y + dy / steps;
    if (stuck || !blocked(player.x, ny)) player.y = ny;
  }
}

function tick(ts) {
  const dt = Math.min((ts - lastTs) / 1000, 0.1);
  lastTs = ts;
  ensurePlayer();
  if (active) {
    const k = (name) => keys.has(name);
    let turn = 0;
    if (k("ArrowLeft") || k("q")) turn -= 1;
    if (k("ArrowRight") || k("e")) turn += 1;
    if (turn) turnBy(turn * TURN * dt);

    let fwd = 0;
    let side = 0;
    if (k("w") || k("ArrowUp")) fwd += 1;
    if (k("s") || k("ArrowDown")) fwd -= 1;
    if (k("d")) side += 1;
    if (k("a")) side -= 1;
    if (drag && drag.touch && drag.walk) {
      fwd += Math.max(-1, Math.min(1, drag.walk / 4));
      drag.walk = 0;
    }
    if (fwd || side) {
      const len = Math.hypot(fwd, side) || 1;
      const speed = (k("Shift") ? RUN : WALK) * dt / Math.max(len, 1);
      const a = (player.angle * Math.PI) / 180;
      const cos = Math.cos(a);
      const sin = Math.sin(a);
      // Forward is (cos, sin); right (clockwise on screen) is (-sin, cos).
      moveBy((fwd * cos - side * sin) * speed, (fwd * sin + side * cos) * speed);
    }
    maybeRedraw(ts);
  }
  updateHud();
  requestAnimationFrame(tick);
}

// Ask the app to redraw when the player's rounded position or facing changed,
// at most ~30 times a second, and never while the previous redraw is unfinished.
function maybeRedraw(now) {
  const key = `${Math.round(player.x * 10)},${Math.round(player.y * 10)},${Math.round(player.angle)}`;
  if (key === lastKey || !onMove) return;
  if (pending && now - pendingSince < STALL_MS) return;
  if (now - lastRedrawAt < MIN_REDRAW_MS) return;
  lastKey = key;
  lastRedrawAt = now;
  pending = true;
  pendingSince = performance.now();
  onMove();
}

// ── HUD ───────────────────────────────────────────────────────────────────────

const COMPASS = ["E", "SE", "S", "SW", "W", "NW", "N", "NE"];

let hudText = "";
function updateHud() {
  const el = typeof document !== "undefined" && document.getElementById("world-hud");
  if (!el) return;
  const show = active && hudVisible;
  el.style.display = show ? "" : "none";
  if (!show || !player) return;
  const a = Math.round(player.angle) % 360;
  const dir = COMPASS[Math.round(a / 45) % 8];
  const fps = redrawStamps.length;
  const text =
    `x ${player.x.toFixed(1)}  y ${player.y.toFixed(1)}  facing ${dir} ${a}°\n` +
    `${fps} fps  (draw ${renderMs.toFixed(0)} ms)\n` +
    `WASD move · ←/→ Q/E turn · drag look · Shift run\n` +
    `double-click: mouse look (Esc frees) · H hides`;
  if (text !== hudText) {
    hudText = text;
    el.textContent = text;
  }
}

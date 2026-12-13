// Sunspire Maze — 3 Sky Gardens, 3 Brass Keys & Gates, 3-5 Guardian
// Hunters, Fog Minimap, Timed S-Rank Escape.
// Race through three seeded sky-garden mazes in bright daylight: find each
// brass key, unlock the gate, and escape while stone guardians hunt you.
// The minimap fills in as you explore; every run is timed, stepped, scored.
// v3 total reskin (v1/v2 dark lantern ruins sank at 41%/35% in a dark
// field): sky-blue + hedge-green + sand + gold/red, a big expressive hero
// with a real face, guardians with INTENT labels ("HUNTING YOU"/"PATROL"),
// labelled key and gate, light mist instead of dark fog, and a big-text
// HUD checklist (time, score, garden, keys x/3, hearts, objective) that
// reads in one frame, even shrunk to a thumbnail.
import { generateMaze, bfsDistances, findPath, farthestFloor, floorTilesAtDistance, makeRng, hash2 } from './maze-generator.js';
import { THEMES, DIFFICULTIES } from './themes.js';
import { LanternAudio } from './audio-synth.js';

const W = 1280, H = 720, HUD_H = 58, VIEW_W = 928, SIDE_X = 928, TILE = 46;
const DEPTH_SIZES = [[31, 21], [35, 23], [39, 25]];
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
const audio = new LanternAudio();
const params = new URLSearchParams(location.search);

const G = {
  state: 'title', // title | playing | paused | help | map | descend | win | over
  seed: Number(params.get('seed')) || ((Math.random() * 900000 + 100000) | 0),
  difficulty: 1,
  depth: 0,
  maze: null, explored: null, theme: THEMES[0],
  player: null, wraiths: [], gems: [], pickups: [], traps: new Map(),
  keyItem: null, exit: null, hasKey: false, gateOpen: false,
  time: 0, depthTime: 0, steps: 0, score: 0, hearts: 5, maxHearts: 5,
  stamina: 1, gemsGot: 0, gemsTotal: 0, oil: 0,
  particles: [], floaters: [], banner: '', bannerUntil: 0,
  clickPath: [], camX: 0, camY: 0, shake: 0, flash: 0, trail: new Set(),
  keys: new Set(), clickables: [], viewScale: 1, viewOX: 0, viewOY: 0,
  best: null, lastTile: '', stepClock: 0, wraithWarnAt: 0, descendAt: 0,
  finalStats: null, startedAt: 0,
};
try { G.best = JSON.parse(localStorage.getItem('sunspire-maze-best') || localStorage.getItem('lantern-depths-best') || 'null'); } catch (e) { G.best = null; }

function announce(text) { statusEl.textContent = text; }
function banner(text, seconds) { G.banner = text; G.bannerUntil = performance.now() + (seconds || 2.6) * 1000; announce(text); }
function tileCenter(t) { return { x: (t.x + 0.5) * TILE, y: (t.y + 0.5) * TILE }; }
function playerTile() { return { x: Math.floor(G.player.x / TILE), y: Math.floor(G.player.y / TILE) }; }
function isWall(tx, ty) {
  if (!G.maze || tx < 0 || ty < 0 || tx >= G.maze.cols || ty >= G.maze.rows) return true;
  if (G.maze.grid[ty * G.maze.cols + tx] === 1) return true;
  if (!G.gateOpen && G.exit && tx === G.exit.x && ty === G.exit.y) return true;
  return false;
}
function fmtTime(sec) {
  const m = Math.floor(sec / 60), s = Math.floor(sec % 60), d = Math.floor((sec % 1) * 10);
  return m + ':' + String(s).padStart(2, '0') + '.' + d;
}

function setupDepth(depth) {
  G.depth = depth;
  G.theme = THEMES[depth];
  audio.depth = depth;
  const [cols, rows] = DEPTH_SIZES[depth];
  const maze = generateMaze(cols, rows, G.seed + depth * 7919, 0.10 + depth * 0.03);
  G.maze = maze;
  G.explored = new Uint8Array(cols * rows);
  const dist = bfsDistances(maze, 1, 1);
  G.exit = farthestFloor(maze, dist, 0);
  const exitDist = dist[G.exit.y * cols + G.exit.x];
  const rng = makeRng(G.seed * 31 + depth * 104729);
  // Brass key: far enough to force a real search, off the direct line.
  const keySpots = floorTilesAtDistance(maze, dist, exitDist * 0.42, exitDist * 0.72)
    .filter((t) => Math.abs(t.x - G.exit.x) + Math.abs(t.y - G.exit.y) > 6);
  G.keyItem = keySpots.length ? keySpots[(rng() * keySpots.length) | 0] : { x: 1, y: rows - 2 };
  G.hasKey = false; G.gateOpen = false;
  const taken = new Set(['1,1', G.exit.x + ',' + G.exit.y, G.keyItem.x + ',' + G.keyItem.y]);
  const scatter = (count, lo, hi) => {
    const spots = floorTilesAtDistance(maze, dist, lo, hi).filter((t) => !taken.has(t.x + ',' + t.y));
    const out = [];
    for (let i = 0; i < count && spots.length; i++) {
      const t = spots.splice((rng() * spots.length) | 0, 1)[0];
      taken.add(t.x + ',' + t.y); out.push(t);
    }
    return out;
  };
  G.gems = scatter(9 + depth * 3, 5, exitDist).map((t) => ({ x: t.x, y: t.y, got: false, phase: rng() * 6.28 }));
  G.pickups = [
    ...scatter(2, 8, exitDist).map((t) => ({ x: t.x, y: t.y, kind: 'heart', got: false })),
    ...scatter(2, 6, exitDist).map((t) => ({ x: t.x, y: t.y, kind: 'oil', got: false })),
  ];
  G.traps = new Map(scatter(4 + depth * 3, 9, exitDist).map((t) => [t.x + ',' + t.y, { x: t.x, y: t.y, coolUntil: 0 }]));
  const diff = DIFFICULTIES[G.difficulty];
  const wraithCount = 2 + depth + diff.wraithBonus;
  G.wraiths = scatter(wraithCount, exitDist * 0.45, exitDist).map((t, i) => {
    const c = tileCenter(t);
    return { x: c.x, y: c.y, tx: t.x, ty: t.y, path: [], pi: 0, repath: i * 0.2, mode: 'patrol', phase: rng() * 6.28, home: t };
  });
  const start = tileCenter({ x: 1, y: 1 });
  G.player = { x: start.x, y: start.y, vx: 0, vy: 0, face: 1, moving: false, sprinting: false, invulnUntil: 0, bob: 0 };
  G.clickPath = [];
  G.trail = new Set(['1,1']); // golden breadcrumbs: tiles walked this depth
  G.depthTime = 0;
  G.lastTile = '1,1';
  markExplored();
  updateCamera(1);
}

function startRun() {
  const diff = DIFFICULTIES[G.difficulty];
  G.time = 0; G.steps = 0; G.score = 0; G.gemsGot = 0; G.gemsTotal = 0; G.oil = 0;
  G.maxHearts = diff.hearts; G.hearts = diff.hearts; G.stamina = 1;
  G.particles = []; G.floaters = [];
  setupDepth(0);
  G.gemsTotal = G.gems.length;
  G.state = 'playing';
  G.startedAt = performance.now();
  banner('Garden I — ' + THEMES[0].name + '. Find the brass key 🗝', 3.2);
}

function markExplored() {
  if (!G.maze || !G.player) return;
  const p = playerTile();
  const radius = 5 + (G.oil > 0 ? 2 : 0);
  for (let y = p.y - radius; y <= p.y + radius; y++) {
    for (let x = p.x - radius; x <= p.x + radius; x++) {
      if (x < 0 || y < 0 || x >= G.maze.cols || y >= G.maze.rows) continue;
      if (Math.hypot(x - p.x, y - p.y) <= radius + 0.4) G.explored[y * G.maze.cols + x] = 1;
    }
  }
}
function exploredPct() {
  if (!G.explored) return 0;
  let seen = 0, floor = 0;
  for (let i = 0; i < G.explored.length; i++) {
    if (G.maze.grid[i] === 0) { floor++; if (G.explored[i]) seen++; }
  }
  return floor ? Math.round((seen / floor) * 100) : 0;
}

function burst(x, y, color, count, speed) {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2, v = (0.3 + Math.random() * 0.7) * (speed || 120);
    G.particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 40, life: 0.7 + Math.random() * 0.6, age: 0, color, size: 2 + Math.random() * 3 });
  }
}
function floater(x, y, text, color) {
  G.floaters.push({ x, y, text, color: color || '#123a5c', age: 0 });
}

function hurtPlayer(sourceX, sourceY, why) {
  const now = performance.now();
  if (now < G.player.invulnUntil || G.state !== 'playing') return;
  G.hearts--;
  G.player.invulnUntil = now + 1300;
  G.shake = 9; G.flash = 0.55;
  audio.hurt();
  burst(G.player.x, G.player.y, '#ff6b6b', 18, 170);
  floater(G.player.x, G.player.y - 44, why || '-1 HEART', '#c1121f');
  const dx = G.player.x - sourceX, dy = G.player.y - sourceY;
  const len = Math.hypot(dx, dy) || 1;
  movePlayer((dx / len) * 34, (dy / len) * 34);
  if (G.hearts <= 0) {
    G.state = 'over';
    audio.gameOver();
    announce('The guardians caught you in Garden ' + (G.depth + 1) + '.');
  } else {
    banner('⚠ Guardian hit! ' + G.hearts + (G.hearts === 1 ? ' heart' : ' hearts') + ' left.', 2);
  }
}

function movePlayer(dx, dy) {
  const r = 14;
  const tryAxis = (nx, ny) => {
    const corners = [[nx - r, ny - r], [nx + r, ny - r], [nx - r, ny + r], [nx + r, ny + r], [nx, ny - r], [nx, ny + r], [nx - r, ny], [nx + r, ny]];
    for (const [cx, cy] of corners) {
      if (isWall(Math.floor(cx / TILE), Math.floor(cy / TILE))) return false;
    }
    G.player.x = nx; G.player.y = ny;
    return true;
  };
  if (dx) tryAxis(G.player.x + dx, G.player.y);
  if (dy) tryAxis(G.player.x, G.player.y + dy);
}

function collectAt(tile) {
  for (const gem of G.gems) {
    if (!gem.got && gem.x === tile.x && gem.y === tile.y) {
      gem.got = true; G.gemsGot++;
      const pts = Math.round(100 * DIFFICULTIES[G.difficulty].scoreMul);
      G.score += pts;
      const c = tileCenter(gem);
      burst(c.x, c.y, '#7df0ff', 14, 130);
      floater(c.x, c.y - 26, '+' + pts + ' GEM', '#065a70');
      audio.pickupGem();
    }
  }
  for (const item of G.pickups) {
    if (!item.got && item.x === tile.x && item.y === tile.y) {
      item.got = true;
      const c = tileCenter(item);
      if (item.kind === 'heart') {
        G.hearts = Math.min(G.maxHearts, G.hearts + 1);
        floater(c.x, c.y - 26, '+1 HEART', '#c1121f'); burst(c.x, c.y, '#ff8fab', 14, 120);
      } else {
        G.oil = 45; floater(c.x, c.y - 26, 'SUN TONIC — wider view!', '#b95e00'); burst(c.x, c.y, '#ffd93d', 16, 140);
      }
      audio.pickupGem();
    }
  }
  if (!G.hasKey && G.keyItem && tile.x === G.keyItem.x && tile.y === G.keyItem.y) {
    G.hasKey = true;
    G.score += Math.round(250 * DIFFICULTIES[G.difficulty].scoreMul);
    const c = tileCenter(G.keyItem);
    burst(c.x, c.y, '#ffd76a', 26, 180);
    floater(c.x, c.y - 34, '🗝 BRASS KEY!', '#b97d00');
    audio.pickupKey();
    banner('🗝 Brass key found — follow the arrow to the EXIT gate!', 3);
  }
  const trap = G.traps.get(tile.x + ',' + tile.y);
  if (trap && performance.now() > trap.coolUntil) {
    trap.coolUntil = performance.now() + 4000;
    audio.trapSnap();
    const c = tileCenter(trap);
    hurtPlayer(c.x, c.y + 20, 'THORN TRAP!');
  }
}

function tryGate(tile) {
  if (!G.exit) return;
  const near = Math.abs(tile.x - G.exit.x) + Math.abs(tile.y - G.exit.y) <= 1;
  if (!near) return;
  if (!G.gateOpen && G.hasKey) {
    G.gateOpen = true;
    const c = tileCenter(G.exit);
    burst(c.x, c.y, G.theme.accent, 40, 220);
    floater(c.x, c.y - 52, '★ GATE OPEN!', '#1f7a34');
    audio.unlockGate();
    banner('★ Gate open — step through to the next garden!', 2.6);
  } else if (!G.gateOpen && !G.hasKey && performance.now() > (G.rattleAt || 0)) {
    G.rattleAt = performance.now() + 2500;
    audio.lockedRattle();
    banner('🔒 Locked — find the brass key first!', 2.4);
  }
  if (G.gateOpen && tile.x === G.exit.x && tile.y === G.exit.y) descend();
}

function descend() {
  const bonus = Math.round((500 + Math.max(0, 240 - G.depthTime) * 2) * DIFFICULTIES[G.difficulty].scoreMul);
  G.score += bonus;
  if (G.depth >= 2) { winRun(bonus); return; }
  audio.descend();
  const next = G.depth + 1;
  setupDepth(next);
  G.gemsTotal += G.gems.length;
  G.state = 'playing';
  banner('Garden ' + ['I', 'II', 'III'][next] + ' — ' + THEMES[next].name + '  (+' + bonus + ' escape bonus)', 3.4);
}

function gradeFor(time, heartsLeft, gemsRatio) {
  const score = (time < 360 ? 3 : time < 540 ? 2 : time < 780 ? 1 : 0) + (heartsLeft >= 3 ? 2 : heartsLeft >= 1 ? 1 : 0) + (gemsRatio > 0.55 ? 2 : gemsRatio > 0.3 ? 1 : 0);
  return score >= 6 ? 'S' : score >= 5 ? 'A' : score >= 3 ? 'B' : 'C';
}

function winRun(lastBonus) {
  G.state = 'win';
  const gemsRatio = G.gemsTotal ? G.gemsGot / G.gemsTotal : 0;
  G.finalStats = {
    time: G.time, steps: G.steps, score: G.score, hearts: G.hearts,
    gemsGot: G.gemsGot, gemsTotal: G.gemsTotal, explored: exploredPct(),
    grade: gradeFor(G.time, G.hearts, gemsRatio), seed: G.seed,
    difficulty: DIFFICULTIES[G.difficulty].label, lastBonus,
  };
  audio.winFanfare();
  burst(G.player.x, G.player.y, '#ffd93d', 60, 260);
  if (!G.best || G.time < G.best.time) {
    G.best = { time: G.time, grade: G.finalStats.grade, score: G.score };
    try { localStorage.setItem('sunspire-maze-best', JSON.stringify(G.best)); } catch (e) { /* private mode */ }
  }
  announce('You escaped all three gardens in ' + fmtTime(G.time) + ', grade ' + G.finalStats.grade + '.');
}

function updateWraith(w, dt) {
  if (G.shotMode) return; // staged screenshots hold their pose
  const diff = DIFFICULTIES[G.difficulty];
  const p = playerTile();
  const distTiles = Math.hypot(w.x - G.player.x, w.y - G.player.y) / TILE;
  w.repath -= dt;
  if (w.repath <= 0) {
    w.repath = 0.45;
    const chasing = distTiles < 6.5;
    w.mode = chasing ? 'chase' : 'patrol';
    let target = p;
    if (!chasing) {
      if (!w.path.length || w.pi >= w.path.length) {
        const spots = floorTilesAtDistance(G.maze, bfsDistances(G.maze, w.tx, w.ty), 3, 9);
        target = spots.length ? spots[(Math.random() * spots.length) | 0] : w.home;
      } else target = null;
    }
    if (target) {
      const path = findPath(G.maze, w.tx, w.ty, target.x, target.y);
      if (path) { w.path = path; w.pi = 0; }
    }
  }
  const speed = TILE * (w.mode === 'chase' ? 2.55 : 1.55) * diff.wraithSpeed * (1 + G.depth * 0.12);
  if (w.pi < w.path.length) {
    const node = tileCenter(w.path[w.pi]);
    const dx = node.x - w.x, dy = node.y - w.y;
    const len = Math.hypot(dx, dy);
    if (len < 4) { w.tx = w.path[w.pi].x; w.ty = w.path[w.pi].y; w.pi++; }
    else { w.x += (dx / len) * speed * dt; w.y += (dy / len) * speed * dt; }
  }
  if (distTiles < 0.62) hurtPlayer(w.x, w.y, 'GUARDIAN HIT!');
  if (w.mode === 'chase' && distTiles < 3.4 && performance.now() > G.wraithWarnAt) {
    G.wraithWarnAt = performance.now() + 4000;
    audio.wraithNear();
  }
}

function update(dt) {
  audio.updateMusic(G.state === 'playing');
  for (const p of G.particles) { p.age += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 160 * dt; }
  G.particles = G.particles.filter((p) => p.age < p.life);
  for (const f of G.floaters) { f.age += dt; f.y -= 34 * dt; }
  G.floaters = G.floaters.filter((f) => f.age < 1.5);
  G.shake = Math.max(0, G.shake - dt * 26);
  G.flash = Math.max(0, G.flash - dt * 1.6);
  if (G.state !== 'playing') return;
  G.time += dt; G.depthTime += dt;
  if (G.oil > 0) G.oil = Math.max(0, G.oil - dt);

  let dx = 0, dy = 0;
  if (G.keys.has('arrowleft') || G.keys.has('a')) dx -= 1;
  if (G.keys.has('arrowright') || G.keys.has('d')) dx += 1;
  if (G.keys.has('arrowup') || G.keys.has('w')) dy -= 1;
  if (G.keys.has('arrowdown') || G.keys.has('s')) dy += 1;
  const wantSprint = G.keys.has('shift');
  if ((dx || dy) && G.clickPath.length) G.clickPath = [];
  if (!dx && !dy && G.clickPath.length) {
    const node = tileCenter(G.clickPath[0]);
    const vx = node.x - G.player.x, vy = node.y - G.player.y;
    if (Math.hypot(vx, vy) < 5) G.clickPath.shift();
    else { dx = vx; dy = vy; }
  }
  const len = Math.hypot(dx, dy);
  G.player.moving = len > 0;
  G.player.sprinting = wantSprint && len > 0 && G.stamina > 0.02;
  if (G.player.sprinting) G.stamina = Math.max(0, G.stamina - dt * 0.34);
  else G.stamina = Math.min(1, G.stamina + dt * 0.22);
  if (len > 0) {
    const speed = G.player.sprinting ? 292 : 198;
    movePlayer((dx / len) * speed * dt, (dy / len) * speed * dt);
    if (dx) G.player.face = dx > 0 ? 1 : -1;
    G.player.bob += dt * (G.player.sprinting ? 13 : 9);
    G.stepClock -= dt;
    if (G.stepClock <= 0) { G.stepClock = G.player.sprinting ? 0.24 : 0.36; audio.footstep(G.player.sprinting); }
    if (Math.random() < dt * 6) {
      G.particles.push({ x: G.player.x + (Math.random() - 0.5) * 16, y: G.player.y + 16, vx: -dx * 8, vy: -14, life: 0.5, age: 0, color: 'rgba(220,210,180,0.5)', size: 2.5 });
    }
  }
  const tile = playerTile();
  const tileKey = tile.x + ',' + tile.y;
  if (tileKey !== G.lastTile) {
    G.lastTile = tileKey;
    G.trail.delete(tileKey); // re-insert: Set order = recency for the fade
    G.trail.add(tileKey);
    G.steps++;
    collectAt(tile);
    tryGate(tile);
    markExplored();
  } else {
    tryGate(tile);
  }
  for (const w of G.wraiths) updateWraith(w, dt);
  if (!G.shotMode) updateCamera(dt);
}

function updateCamera(dt) {
  if (!G.player || !G.maze) return;
  const viewH = H - HUD_H;
  const maxX = Math.max(0, G.maze.cols * TILE - VIEW_W);
  const maxY = Math.max(0, G.maze.rows * TILE - viewH);
  const tx = Math.min(maxX, Math.max(0, G.player.x - VIEW_W / 2));
  const ty = Math.min(maxY, Math.max(0, G.player.y - viewH / 2));
  const k = dt >= 1 ? 1 : Math.min(1, dt * 7);
  G.camX += (tx - G.camX) * k;
  G.camY += (ty - G.camY) * k;
}

// ---------------------------------------------------------------- rendering
function rr(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
function text(str, x, y, size, color, align, weight, font) {
  ctx.font = (weight || 600) + ' ' + size + 'px ' + (font || '"Segoe UI", Arial, sans-serif');
  ctx.fillStyle = color;
  ctx.textAlign = align || 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(str, x, y);
}
function panel(x, y, w, h, fill) {
  rr(x, y, w, h, 12);
  ctx.fillStyle = fill || 'rgba(255,252,240,0.96)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(20,60,90,0.45)';
  ctx.lineWidth = 2;
  ctx.stroke();
}
function button(x, y, w, h, label, action, opts) {
  const o = opts || {};
  rr(x, y, w, h, 9);
  ctx.fillStyle = o.fill || '#ffffff';
  ctx.fill();
  ctx.strokeStyle = o.stroke || '#175483';
  ctx.lineWidth = 2;
  ctx.stroke();
  text(label, x + w / 2, y + h / 2 + 1, o.size || 15, o.color || '#123a5c', 'center', 900);
  G.clickables.push({ x, y, w, h, action });
}
// Big readable intent/object label pill (v3 checklist: every important
// thing in the first frame is named in words, not just coloured).
function labelPill(cx, cy, label, fill, fg, size) {
  const s = size || 13;
  ctx.font = '900 ' + s + 'px "Segoe UI", Arial, sans-serif';
  const w = ctx.measureText(label).width + 20;
  rr(cx - w / 2, cy - s * 0.85, w, s * 1.7, s * 0.85);
  ctx.fillStyle = fill; ctx.fill();
  ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2.2; ctx.stroke();
  text(label, cx, cy + 1, s, fg || '#ffffff', 'center', 900);
  return w;
}

function drawWallTile(sx, sy, tx, ty, theme, now) {
  const hsh = hash2(tx, ty, G.seed + G.depth * 97);
  // Dark channel first, then a raised block: the gap between blocks is
  // what makes the corridor network read instantly.
  ctx.fillStyle = theme.floorB;
  ctx.fillRect(sx, sy, TILE, TILE);
  ctx.fillStyle = 'rgba(90,60,20,0.30)';
  rr(sx + 4, sy + 7, TILE - 6, TILE - 8, 6);
  ctx.fill();
  ctx.fillStyle = theme.wallDark;
  rr(sx + 2, sy + 3, TILE - 4, TILE - 5, 6);
  ctx.fill();
  const grad = ctx.createLinearGradient(sx, sy, sx, sy + TILE - 8);
  grad.addColorStop(0, theme.wallTop);
  grad.addColorStop(1, theme.wallFace);
  ctx.fillStyle = grad;
  rr(sx + 2, sy + 2, TILE - 4, TILE - 13, 5);
  ctx.fill();
  ctx.strokeStyle = theme.wallLine;
  ctx.lineWidth = 1.9;
  ctx.stroke();
  // Sunlit top-left rim so each hedge block separates from the sand path.
  ctx.strokeStyle = 'rgba(255,255,255,0.65)';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(sx + 4, sy + TILE - 15);
  ctx.lineTo(sx + 4, sy + 5);
  ctx.lineTo(sx + TILE - 5, sy + 5);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(0,60,20,0.35)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(sx + 4 + hsh * 12, sy + 14);
  ctx.lineTo(sx + TILE - 8 - hsh * 8, sy + 14);
  ctx.moveTo(sx + TILE / 2 + (hsh - 0.5) * 10, sy + 14);
  ctx.lineTo(sx + TILE / 2 + (hsh - 0.5) * 10, sy + TILE - 12);
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.20)';
  ctx.fillRect(sx + 3, sy + 3, TILE - 6, 4);
  if (hsh > 0.70) drawWallDecor(sx, sy, theme, now, hsh);
}

function drawWallDecor(sx, sy, theme, now, hsh) {
  const cx = sx + TILE / 2, cy = sy + TILE / 2 - 4;
  if (theme.decor === 'flower') {
    // White/pink/red garden flowers dotted through the hedge.
    const cols = ['#ffffff', '#ff8fab', '#ff4757', '#ffd93d'];
    for (let i = 0; i < 6; i++) {
      ctx.fillStyle = cols[(i + ((hsh * 10) | 0)) % cols.length];
      ctx.beginPath();
      ctx.arc(cx + Math.sin(hsh * 40 + i * 2.4) * 14, cy + Math.cos(hsh * 31 + i * 1.9) * 9, 3.6 - i * 0.3, 0, 6.29);
      ctx.fill();
      ctx.fillStyle = '#ffb703';
      ctx.beginPath(); ctx.arc(cx + Math.sin(hsh * 40 + i * 2.4) * 14, cy + Math.cos(hsh * 31 + i * 1.9) * 9, 1.3, 0, 6.29); ctx.fill();
    }
  } else if (theme.decor === 'fruit') {
    // Golden fruit hanging in the coral hedge.
    for (let i = 0; i < 4; i++) {
      const fx = cx + Math.sin(hsh * 33 + i * 2.7) * 13, fy = cy + Math.cos(hsh * 27 + i * 2.1) * 8;
      ctx.fillStyle = '#ffd93d';
      ctx.beginPath(); ctx.arc(fx, fy, 4.6, 0, 6.29); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.8)';
      ctx.beginPath(); ctx.arc(fx - 1.5, fy - 1.5, 1.5, 0, 6.29); ctx.fill();
    }
    void now;
  } else {
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.beginPath();
    ctx.moveTo(cx, cy - 12); ctx.lineTo(cx + 5, cy + 4); ctx.lineTo(cx, cy + 9); ctx.lineTo(cx - 5, cy + 4);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.beginPath();
    ctx.moveTo(cx, cy - 12); ctx.lineTo(cx + 2.4, cy + 2); ctx.lineTo(cx, cy + 5); ctx.lineTo(cx - 2.4, cy + 2);
    ctx.closePath(); ctx.fill();
  }
}

function drawFloorTile(sx, sy, tx, ty, theme) {
  ctx.fillStyle = (tx + ty) % 2 ? theme.floorA : theme.floorB;
  ctx.fillRect(sx, sy, TILE, TILE);
  // A pale sand path that joins up with neighbouring corridor tiles, so
  // the walkable network reads as one bright route between the hedges.
  ctx.fillStyle = 'rgba(255,255,255,0.20)';
  ctx.fillRect(sx, sy, TILE, TILE);
  ctx.fillStyle = 'rgba(255,255,255,0.34)';
  ctx.beginPath(); ctx.arc(sx + TILE / 2, sy + TILE / 2, TILE * 0.32, 0, 6.29); ctx.fill();
  const grid = G.maze.grid, cols = G.maze.cols, rows = G.maze.rows;
  const open = (nx, ny) => nx >= 0 && ny >= 0 && nx < cols && ny < rows && grid[ny * cols + nx] === 0;
  if (open(tx + 1, ty)) ctx.fillRect(sx + TILE / 2, sy + TILE * 0.26, TILE / 2, TILE * 0.48);
  if (open(tx - 1, ty)) ctx.fillRect(sx, sy + TILE * 0.26, TILE / 2, TILE * 0.48);
  if (open(tx, ty + 1)) ctx.fillRect(sx + TILE * 0.26, sy + TILE / 2, TILE * 0.48, TILE / 2);
  if (open(tx, ty - 1)) ctx.fillRect(sx + TILE * 0.26, sy, TILE * 0.48, TILE / 2);
  ctx.strokeStyle = theme.floorEdge;
  ctx.lineWidth = 1;
  ctx.strokeRect(sx + 0.5, sy + 0.5, TILE - 1, TILE - 1);
  const hsh = hash2(tx, ty, G.seed * 3 + G.depth * 57);
  if (hsh > 0.78) {
    ctx.strokeStyle = 'rgba(150,110,50,0.45)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(sx + 8 + hsh * 18, sy + 10);
    ctx.lineTo(sx + 16 + hsh * 14, sy + 24);
    ctx.lineTo(sx + 10 + hsh * 20, sy + 36);
    ctx.stroke();
  }
  if (hsh < 0.07) {
    ctx.fillStyle = theme.accentSoft;
    ctx.globalAlpha = 0.5;
    ctx.beginPath(); ctx.arc(sx + TILE / 2, sy + TILE / 2, 2.2, 0, 6.29); ctx.fill();
    ctx.globalAlpha = 1;
  }
}

function drawExitGate(sx, sy, now) {
  const theme = G.theme;
  const cx = sx + TILE / 2, cy = sy + TILE / 2;
  const pulse = 0.72 + Math.sin(now / 420) * 0.28;
  const glowR = G.gateOpen ? 108 : 86;
  const glow = ctx.createRadialGradient(cx, cy, 4, cx, cy, glowR);
  glow.addColorStop(0, theme.glow + ((G.gateOpen ? 0.72 : 0.55) * pulse) + ')');
  glow.addColorStop(1, theme.glow + '0)');
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(cx, cy, glowR, 0, 6.29); ctx.fill();
  // Vertical light beacon so the EXIT is findable across the whole view.
  const beamH = G.gateOpen ? 190 : 140;
  const beam = ctx.createLinearGradient(cx, sy - beamH, cx, sy + TILE);
  beam.addColorStop(0, theme.glow + '0)');
  beam.addColorStop(1, theme.glow + ((G.gateOpen ? 0.62 : 0.38) * pulse) + ')');
  ctx.fillStyle = beam;
  ctx.beginPath();
  ctx.moveTo(cx - 7, sy + TILE);
  ctx.lineTo(cx - 20, sy - beamH);
  ctx.lineTo(cx + 20, sy - beamH);
  ctx.lineTo(cx + 7, sy + TILE);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,' + 0.35 * pulse + ')';
  ctx.fillRect(cx - 2.5, sy - beamH + 18, 5, beamH + TILE - 18);
  // Cream stone arch with a red roof and a swirling portal inside.
  ctx.fillStyle = '#fff6e0';
  rr(sx - 5, sy - 18, TILE + 10, TILE + 20, 10); ctx.fill();
  ctx.strokeStyle = '#8a5a1f'; ctx.lineWidth = 3; ctx.stroke();
  ctx.fillStyle = '#e63946';
  ctx.beginPath();
  ctx.moveTo(sx - 9, sy - 14); ctx.lineTo(cx, sy - 34); ctx.lineTo(sx + TILE + 9, sy - 14);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#8a1f2d'; ctx.lineWidth = 2; ctx.stroke();
  const portal = ctx.createRadialGradient(cx, cy + 4, 2, cx, cy + 4, 26);
  portal.addColorStop(0, '#ffffff');
  portal.addColorStop(0.35, '#ffe27a');
  portal.addColorStop(1, theme.accent);
  ctx.fillStyle = portal;
  ctx.beginPath(); ctx.ellipse(cx, cy + 5, G.gateOpen ? 18.5 : 16, G.gateOpen ? 26 : 23, 0, 0, 6.29); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.75)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 3; i++) {
    ctx.beginPath();
    ctx.ellipse(cx, cy + 5, 6 + i * 4.6, 9 + i * 6, now / 900 + i, 0.4, 4.4);
    ctx.stroke();
  }
  if (!G.gateOpen) {
    ctx.strokeStyle = '#3d2c14'; ctx.lineWidth = 5;
    for (let i = -1; i <= 1; i++) {
      ctx.beginPath(); ctx.moveTo(cx + i * 11, sy - 8); ctx.lineTo(cx + i * 11, sy + TILE + 2); ctx.stroke();
    }
    ctx.strokeStyle = '#3d4658'; ctx.lineWidth = 1.4;
    for (let i = -1; i <= 1; i++) {
      ctx.beginPath(); ctx.moveTo(cx + i * 11 - 1.4, sy - 8); ctx.lineTo(cx + i * 11 - 1.4, sy + TILE + 2); ctx.stroke();
    }
    // Padlock.
    ctx.fillStyle = '#ffd76a';
    rr(cx - 8, cy - 2, 16, 14, 3); ctx.fill();
    ctx.strokeStyle = '#8a6a1f'; ctx.lineWidth = 2; ctx.stroke();
    ctx.beginPath(); ctx.arc(cx, cy - 3, 6, Math.PI, 0); ctx.stroke();
    ctx.fillStyle = '#5c4712';
    ctx.beginPath(); ctx.arc(cx, cy + 5, 2.6, 0, 6.29); ctx.fill();
  }
  // Big EXIT sign so the way out reads at a glance, even shrunk.
  labelPill(cx, sy - 52, G.gateOpen ? '★ EXIT GATE →' : '🔒 LOCKED GATE', G.gateOpen ? '#1f9d4d' : '#e63946', '#ffffff', 15);
  if (Math.random() < 0.35) {
    G.particles.push({ x: cx + (Math.random() - 0.5) * 34, y: cy + 18, vx: (Math.random() - 0.5) * 18, vy: -46 - Math.random() * 40, life: 1.1, age: 0, color: theme.accentSoft, size: 2.4 });
  }
}

function drawKeyItem(sx, sy, now) {
  const cx = sx + TILE / 2, cy = sy + TILE / 2 + Math.sin(now / 380) * 4;
  const glow = ctx.createRadialGradient(cx, cy, 2, cx, cy, 60);
  glow.addColorStop(0, 'rgba(255,215,106,0.82)');
  glow.addColorStop(0.55, 'rgba(255,215,106,0.34)');
  glow.addColorStop(1, 'rgba(255,215,106,0)');
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(cx, cy, 60, 0, 6.29); ctx.fill();
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(1.65, 1.65);
  ctx.rotate(Math.sin(now / 620) * 0.35 - 0.5);
  ctx.strokeStyle = '#b97d00'; ctx.lineWidth = 7.5; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.arc(-9, 0, 8, 0, 6.29); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-2, 0); ctx.lineTo(17, 0); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(11, 0); ctx.lineTo(11, 8); ctx.moveTo(17, 0); ctx.lineTo(17, 10); ctx.stroke();
  ctx.strokeStyle = '#ffd93d'; ctx.lineWidth = 5; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.arc(-9, 0, 8, 0, 6.29); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-2, 0); ctx.lineTo(17, 0); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(11, 0); ctx.lineTo(11, 8); ctx.moveTo(17, 0); ctx.lineTo(17, 10); ctx.stroke();
  ctx.strokeStyle = '#fff3c4'; ctx.lineWidth = 1.8;
  ctx.beginPath(); ctx.arc(-9, 0, 8, 2.6, 4.4); ctx.stroke();
  ctx.restore();
  // Label below-left of the key: the gate/YOU pills live above their
  // owners, so this keeps all three pills from colliding in the cover.
  labelPill(cx - 54, sy + TILE + 14, '🗝 BRASS KEY', '#e8a812', '#ffffff', 14);
}

function drawGem(sx, sy, gem, now) {
  const cx = sx + TILE / 2, cy = sy + TILE / 2 + Math.sin(now / 460 + gem.phase) * 3.5;
  const glow = ctx.createRadialGradient(cx, cy, 1, cx, cy, 24);
  glow.addColorStop(0, 'rgba(125,240,255,0.55)');
  glow.addColorStop(1, 'rgba(125,240,255,0)');
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(cx, cy, 24, 0, 6.29); ctx.fill();
  ctx.fillStyle = '#12b5d6';
  ctx.beginPath();
  ctx.moveTo(cx, cy - 15); ctx.lineTo(cx + 11, cy - 2); ctx.lineTo(cx, cy + 16); ctx.lineTo(cx - 11, cy - 2);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#065a70'; ctx.lineWidth = 2; ctx.stroke();
  ctx.fillStyle = '#c9f7ff';
  ctx.beginPath();
  ctx.moveTo(cx, cy - 13); ctx.lineTo(cx + 9, cy - 2); ctx.lineTo(cx, cy + 2); ctx.lineTo(cx - 9, cy - 2);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath(); ctx.arc(cx - 3, cy - 6, 2, 0, 6.29); ctx.fill();
}

function drawPickup(sx, sy, item, now) {
  const cx = sx + TILE / 2, cy = sy + TILE / 2 + Math.sin(now / 500) * 3;
  if (item.kind === 'heart') {
    ctx.fillStyle = '#ff5d7e';
    ctx.beginPath();
    ctx.moveTo(cx, cy + 12);
    ctx.bezierCurveTo(cx - 18, cy - 2, cx - 10, cy - 15, cx, cy - 6);
    ctx.bezierCurveTo(cx + 10, cy - 15, cx + 18, cy - 2, cx, cy + 12);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.beginPath(); ctx.arc(cx - 5, cy - 6, 3, 0, 6.29); ctx.fill();
  } else {
    // Sun tonic: widens your view (the old lantern oil, in daylight).
    ctx.fillStyle = '#fff6e0';
    rr(cx - 8, cy - 7, 16, 20, 5); ctx.fill();
    ctx.strokeStyle = '#8a5a1f'; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = '#ff9f1c';
    rr(cx - 8, cy + 1, 16, 9, 3); ctx.fill();
    ctx.fillStyle = '#e63946';
    ctx.fillRect(cx - 3.5, cy - 14, 7, 8);
    labelPill(cx, sy + TILE + 8, 'SUN TONIC', '#ff9f1c', '#ffffff', 10.5);
  }
}

function drawTrap(sx, sy, now) {
  ctx.fillStyle = 'rgba(180,40,40,0.30)';
  rr(sx + 4, sy + 7, TILE - 8, TILE - 12, 6); ctx.fill();
  ctx.strokeStyle = '#c1121f'; ctx.lineWidth = 2; ctx.stroke();
  ctx.fillStyle = '#e63946';
  for (let i = 0; i < 4; i++) {
    const x = sx + 10 + i * 9;
    ctx.beginPath();
    ctx.moveTo(x, sy + TILE - 9); ctx.lineTo(x + 4, sy + 13); ctx.lineTo(x + 8, sy + TILE - 9);
    ctx.closePath(); ctx.fill();
  }
  ctx.fillStyle = 'rgba(255,90,90,0.8)';
  ctx.beginPath(); ctx.arc(sx + TILE - 9, sy + 10, 2.4 + Math.sin(now / 300) * 0.7, 0, 6.29); ctx.fill();
}

function drawPlayer(sx, sy, now) {
  const p = G.player;
  const bob = p.moving ? Math.abs(Math.sin(p.bob)) * 3.4 : Math.sin(now / 700) * 1.2;
  // White ground ring so the hero pops from the sand path.
  const ring = ctx.createRadialGradient(sx, sy + 10, 2, sx, sy + 10, 60);
  ring.addColorStop(0, 'rgba(255,255,255,0.65)');
  ring.addColorStop(0.6, 'rgba(255,255,255,0.28)');
  ring.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = ring;
  ctx.beginPath(); ctx.ellipse(sx, sy + 11, 60, 38, 0, 0, 6.29); ctx.fill();
  ctx.strokeStyle = '#e63946';
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.ellipse(sx, sy + 13, 38, 21, 0, 0, 6.29); ctx.stroke();
  // v3: hero drawn ~1.6x with a big expressive face (see below).
  ctx.save();
  ctx.translate(sx, sy + 6);
  ctx.scale(1.6, 1.6);
  ctx.translate(-sx, -(sy + 6));
  if (now < p.invulnUntil && Math.floor(now / 110) % 2 === 0) ctx.globalAlpha = 0.45;
  ctx.fillStyle = 'rgba(90,60,20,0.35)';
  ctx.beginPath(); ctx.ellipse(sx, sy + 19, 15, 5.5, 0, 0, 6.29); ctx.fill();
  // Backpack behind the jacket.
  ctx.fillStyle = '#ff9f1c';
  rr(sx - p.face * 17 - 6, sy - 8 - bob, 12, 17, 5); ctx.fill();
  ctx.strokeStyle = '#8a4d00'; ctx.lineWidth = 1.8; ctx.stroke();
  // Teal explorer jacket.
  const cloak = ctx.createLinearGradient(sx, sy - 24 - bob, sx, sy + 20);
  cloak.addColorStop(0, '#14b8a6');
  cloak.addColorStop(1, '#0e7c86');
  ctx.fillStyle = cloak;
  ctx.beginPath();
  ctx.moveTo(sx, sy - 16 - bob);
  ctx.bezierCurveTo(sx + 15, sy - 12 - bob, sx + 15, sy + 8, sx + 12 + Math.sin(p.bob) * (p.moving ? 3 : 0), sy + 19);
  ctx.lineTo(sx - 12, sy + 19);
  ctx.bezierCurveTo(sx - 15, sy + 6, sx - 15, sy - 12 - bob, sx, sy - 16 - bob);
  ctx.fill();
  ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2.6; ctx.stroke();
  // Gold belt + white shirt stripe.
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(sx - 3, sy - 12 - bob, 6, 24);
  ctx.fillStyle = '#e8a812';
  ctx.fillRect(sx - 12, sy + 10 - bob, 24, 4.5);
  // Big expressive face: skin, white eyes with pupils, smile, cheeks.
  ctx.fillStyle = '#ffd9b3';
  ctx.beginPath(); ctx.arc(sx, sy - 20 - bob, 11.5, 0, 6.29); ctx.fill();
  ctx.strokeStyle = '#8a5a2b'; ctx.lineWidth = 2; ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath(); ctx.ellipse(sx - 4.4 + p.face * 1.6, sy - 21 - bob, 3.1, 3.9, 0, 0, 6.29); ctx.fill();
  ctx.beginPath(); ctx.ellipse(sx + 4.4 + p.face * 1.6, sy - 21 - bob, 3.1, 3.9, 0, 0, 6.29); ctx.fill();
  ctx.fillStyle = '#1b263b';
  ctx.beginPath(); ctx.arc(sx - 4.4 + p.face * 2.8, sy - 20.4 - bob, 1.8, 0, 6.29); ctx.fill();
  ctx.beginPath(); ctx.arc(sx + 4.4 + p.face * 2.8, sy - 20.4 - bob, 1.8, 0, 6.29); ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath(); ctx.arc(sx - 5 + p.face * 2.8, sy - 21.2 - bob, 0.7, 0, 6.29); ctx.fill();
  ctx.beginPath(); ctx.arc(sx + 3.8 + p.face * 2.8, sy - 21.2 - bob, 0.7, 0, 6.29); ctx.fill();
  ctx.strokeStyle = '#8a3b12'; ctx.lineWidth = 1.9; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.arc(sx + p.face * 1.6, sy - 15.5 - bob, 4.2, 0.25, Math.PI - 0.25); ctx.stroke();
  ctx.fillStyle = 'rgba(255,120,130,0.55)';
  ctx.beginPath(); ctx.arc(sx - 8, sy - 16 - bob, 2.6, 0, 6.29); ctx.fill();
  ctx.beginPath(); ctx.arc(sx + 8, sy - 16 - bob, 2.6, 0, 6.29); ctx.fill();
  // Red explorer cap with a gold sun badge.
  ctx.fillStyle = '#e63946';
  ctx.beginPath(); ctx.arc(sx, sy - 24 - bob, 12, Math.PI, 0); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#8a1f2d'; ctx.lineWidth = 2; ctx.stroke();
  ctx.fillStyle = '#c1121f';
  rr(sx + p.face * 6 - 11, sy - 26 - bob, 22, 4.5, 2.2); ctx.fill();
  ctx.fillStyle = '#ffd93d';
  ctx.beginPath(); ctx.arc(sx, sy - 30 - bob, 3.4, 0, 6.29); ctx.fill();
  ctx.strokeStyle = '#b97d00'; ctx.lineWidth = 1.4; ctx.stroke();
  // Scarf.
  ctx.fillStyle = '#ffd93d';
  rr(sx - 9, sy - 10 - bob, 18, 5.5, 2.6); ctx.fill();
  ctx.strokeStyle = '#b97d00'; ctx.lineWidth = 1.2; ctx.stroke();
  ctx.fillStyle = '#ffd93d';
  ctx.fillRect(sx - p.face * 11 - 2.5, sy - 6 - bob, 5, 11 + Math.sin(p.bob * 1.4) * 2);
  // Arm holding a brass compass that points the way.
  const lx = sx + p.face * 19, ly = sy + 2 - bob + Math.sin(now / 300) * 1.6;
  ctx.strokeStyle = '#0e7c86'; ctx.lineWidth = 5.5; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(sx + p.face * 8, sy - 2 - bob); ctx.lineTo(lx, ly - 4); ctx.stroke();
  ctx.fillStyle = '#ffd9b3';
  ctx.beginPath(); ctx.arc(lx, ly - 4, 3.6, 0, 6.29); ctx.fill();
  ctx.fillStyle = '#e8a812';
  ctx.beginPath(); ctx.arc(lx, ly + 4, 7.5, 0, 6.29); ctx.fill();
  ctx.strokeStyle = '#8a5a00'; ctx.lineWidth = 2; ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath(); ctx.arc(lx, ly + 4, 5.4, 0, 6.29); ctx.fill();
  ctx.fillStyle = '#e63946';
  ctx.beginPath();
  ctx.moveTo(lx + p.face * 4.6, ly + 4); ctx.lineTo(lx, ly + 1.6); ctx.lineTo(lx, ly + 6.4);
  ctx.closePath(); ctx.fill();
  ctx.globalAlpha = 1;
  ctx.restore();
  // YOU marker: the hero is unmissable even in a shrunk screenshot.
  labelPill(sx, sy - 82 - bob, '▼ YOU', '#e63946', '#ffffff', 15);
}

function drawWraith(sx, sy, w, now) {
  // v3 stone guardian: big angry face, horns, and an INTENT label so the
  // threat reads in words ("HUNTING YOU" vs "PATROL"), not just colour.
  const hover = Math.sin(now / 420 + w.phase) * 3;
  const chasing = w.mode === 'chase';
  const aura = ctx.createRadialGradient(sx, sy + hover, 2, sx, sy + hover, 50);
  aura.addColorStop(0, chasing ? 'rgba(255,60,60,0.42)' : 'rgba(255,160,60,0.30)');
  aura.addColorStop(1, 'rgba(255,120,60,0)');
  ctx.fillStyle = aura;
  ctx.beginPath(); ctx.arc(sx, sy + hover, 50, 0, 6.29); ctx.fill();
  ctx.fillStyle = 'rgba(90,60,20,0.35)';
  ctx.beginPath(); ctx.ellipse(sx, sy + 26, 17, 5.5, 0, 0, 6.29); ctx.fill();
  ctx.save();
  ctx.translate(sx, sy + 4);
  ctx.scale(1.45, 1.45);
  ctx.translate(-sx, -(sy + 4));
  const body = ctx.createLinearGradient(sx, sy - 24 + hover, sx, sy + 20 + hover);
  body.addColorStop(0, chasing ? '#ff8fa3' : '#ffb703');
  body.addColorStop(1, chasing ? '#c1121f' : '#e07a1f');
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(sx - 14, sy + 16 + hover);
  ctx.bezierCurveTo(sx - 17, sy - 8 + hover, sx - 10, sy - 24 + hover, sx, sy - 24 + hover);
  ctx.bezierCurveTo(sx + 10, sy - 24 + hover, sx + 17, sy - 8 + hover, sx + 14, sy + 16 + hover);
  for (let i = 0; i < 4; i++) {
    const x = sx + 14 - i * 7;
    ctx.quadraticCurveTo(x - 3.5, sy + 8 + hover + Math.sin(now / 240 + i * 1.7 + w.phase) * 3.4, x - 7, sy + 16 + hover);
  }
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2.6; ctx.stroke();
  // Horns.
  ctx.fillStyle = '#fff6e0';
  ctx.strokeStyle = '#8a5a2b'; ctx.lineWidth = 1.6;
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(sx + s * 9, sy - 20 + hover);
    ctx.quadraticCurveTo(sx + s * 19, sy - 30 + hover, sx + s * 15, sy - 15 + hover);
    ctx.closePath(); ctx.fill(); ctx.stroke();
  }
  // Angry brows, white eyes with red pupils, fanged mouth.
  ctx.strokeStyle = '#5c0a12'; ctx.lineWidth = 3; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(sx - 10, sy - 16 + hover); ctx.lineTo(sx - 2, sy - 12 + hover); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(sx + 10, sy - 16 + hover); ctx.lineTo(sx + 2, sy - 12 + hover); ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath(); ctx.ellipse(sx - 5.6, sy - 9 + hover, 3.6, 4.6, 0, 0, 6.29); ctx.fill();
  ctx.beginPath(); ctx.ellipse(sx + 5.6, sy - 9 + hover, 3.6, 4.6, 0, 0, 6.29); ctx.fill();
  ctx.fillStyle = '#c1121f';
  ctx.beginPath(); ctx.arc(sx - 5.6, sy - 8 + hover, 2, 0, 6.29); ctx.fill();
  ctx.beginPath(); ctx.arc(sx + 5.6, sy - 8 + hover, 2, 0, 6.29); ctx.fill();
  ctx.fillStyle = '#5c0a12';
  ctx.beginPath(); ctx.ellipse(sx, sy + 3 + hover, chasing ? 6 : 4.4, chasing ? 6.5 : 4.6, 0, 0, 6.29); ctx.fill();
  ctx.fillStyle = '#ffffff';
  for (const fx of [-4, 0, 4]) {
    ctx.beginPath();
    ctx.moveTo(sx + fx - 1.8, sy - 1 + hover); ctx.lineTo(sx + fx + 1.8, sy - 1 + hover); ctx.lineTo(sx + fx, sy + 3.4 + hover);
    ctx.closePath(); ctx.fill();
  }
  ctx.restore();
  if (chasing) labelPill(sx, sy - 52 + hover, '⚠ HUNTING YOU!', '#c1121f', '#ffffff', 14);
  else labelPill(sx, sy - 52 + hover, 'GUARDIAN · PATROL', '#175483', '#ffffff', 11.5);
}

function drawWorld(now) {
  const viewH = H - HUD_H;
  ctx.save();
  ctx.beginPath(); ctx.rect(0, HUD_H, VIEW_W, viewH); ctx.clip();
  ctx.fillStyle = '#a8dcff';
  ctx.fillRect(0, HUD_H, VIEW_W, viewH);
  const shakeX = G.shake ? (Math.random() - 0.5) * G.shake : 0;
  const shakeY = G.shake ? (Math.random() - 0.5) * G.shake : 0;
  const camX = G.camX + shakeX, camY = G.camY + shakeY;
  const theme = G.theme;
  const x0 = Math.max(0, Math.floor(camX / TILE) - 1), x1 = Math.min(G.maze.cols - 1, Math.ceil((camX + VIEW_W) / TILE) + 1);
  const y0 = Math.max(0, Math.floor(camY / TILE) - 1), y1 = Math.min(G.maze.rows - 1, Math.ceil((camY + viewH) / TILE) + 1);
  for (let ty = y0; ty <= y1; ty++) {
    for (let tx = x0; tx <= x1; tx++) {
      const sx = tx * TILE - camX, sy = HUD_H + ty * TILE - camY;
      if (G.maze.grid[ty * G.maze.cols + tx] === 1) drawWallTile(sx, sy, tx, ty, theme, now);
      else drawFloorTile(sx, sy, tx, ty, theme);
    }
  }
  // Golden breadcrumb trail: every tile walked this depth, so the route
  // taken (and the way back) is visible at a glance.
  // Recent breadcrumbs burn bright, older ones fade — the fresh route to
  // the hero reads first, the full walked history stays faintly visible.
  let trailI = 0;
  const trailN = Math.max(1, G.trail.size);
  for (const key of G.trail) {
    trailI++;
    const comma = key.indexOf(',');
    const tx = Number(key.slice(0, comma)), ty = Number(key.slice(comma + 1));
    if (tx < x0 || tx > x1 || ty < y0 || ty > y1) continue;
    const rec = trailI / trailN;
    const bx = (tx + 0.5) * TILE - camX, by = HUD_H + (ty + 0.5) * TILE - camY;
    ctx.fillStyle = 'rgba(230,57,70,' + (0.35 + 0.65 * rec * rec) + ')';
    ctx.beginPath(); ctx.arc(bx, by, 3.8 + 3.2 * rec, 0, 6.29); ctx.fill();
    if (rec > 0.55) {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.8;
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.arc(bx - 1.2, by - 1.2, 1.7, 0, 6.29); ctx.fill();
    }
  }
  // Click-to-walk route dots.
  ctx.fillStyle = 'rgba(230,57,70,0.9)';
  for (const node of G.clickPath) {
    const c = tileCenter(node);
    ctx.beginPath(); ctx.arc(c.x - camX, HUD_H + c.y - camY, 3.4, 0, 6.29); ctx.fill();
  }
  for (const trap of G.traps.values()) {
    if (trap.x >= x0 && trap.x <= x1 && trap.y >= y0 && trap.y <= y1) {
      drawTrap(trap.x * TILE - camX, HUD_H + trap.y * TILE - camY, now);
    }
  }
  for (const gem of G.gems) if (!gem.got) drawGem(gem.x * TILE - camX, HUD_H + gem.y * TILE - camY, gem, now);
  for (const item of G.pickups) if (!item.got) drawPickup(item.x * TILE - camX, HUD_H + item.y * TILE - camY, item, now);
  if (!G.hasKey && G.keyItem) drawKeyItem(G.keyItem.x * TILE - camX, HUD_H + G.keyItem.y * TILE - camY, now);
  if (G.exit) drawExitGate(G.exit.x * TILE - camX, HUD_H + G.exit.y * TILE - camY, now);
  for (const w of G.wraiths) drawWraith(w.x - camX, HUD_H + w.y - camY, w, now);
  drawPlayer(G.player.x - camX, HUD_H + G.player.y - camY, now);
  for (const p of G.particles) {
    ctx.globalAlpha = Math.max(0, 1 - p.age / p.life);
    ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(p.x - camX, HUD_H + p.y - camY, p.size, 0, 6.29); ctx.fill();
  }
  ctx.globalAlpha = 1;
  // v3 sky mist: a pale blue haze far from the hero (never dark), so the
  // whole garden stays bright while unexplored corners still feel misty.
  // The fog-of-war that matters for gameplay lives on the minimap.
  const px = G.player.x - camX, py = HUD_H + G.player.y - camY;
  const radius = (G.oil > 0 ? 560 : 470) + Math.sin(now / 480) * 7;
  const fog = ctx.createRadialGradient(px, py, radius * 0.35, px, py, radius * 1.9);
  fog.addColorStop(0, 'rgba(' + theme.fog + ',0)');
  fog.addColorStop(0.55, 'rgba(' + theme.fog + ',0.05)');
  fog.addColorStop(0.8, 'rgba(' + theme.fog + ',0.20)');
  fog.addColorStop(1, 'rgba(' + theme.fog + ',0.38)');
  ctx.fillStyle = fog;
  ctx.fillRect(0, HUD_H, VIEW_W, viewH);
  // Warm sunlight tint around the hero.
  const warm = ctx.createRadialGradient(px, py, 10, px, py, radius);
  warm.addColorStop(0, 'rgba(255,220,120,0.14)');
  warm.addColorStop(1, 'rgba(255,220,120,0)');
  ctx.fillStyle = warm;
  ctx.fillRect(0, HUD_H, VIEW_W, viewH);
  if (G.flash > 0) {
    ctx.fillStyle = 'rgba(255,40,60,' + G.flash * 0.4 + ')';
    ctx.fillRect(0, HUD_H, VIEW_W, viewH);
  }
  // Objective arrow: to the key, then to the gate.
  const target = !G.hasKey && G.keyItem ? tileCenter(G.keyItem) : tileCenter(G.exit);
  const tdx = target.x - G.player.x, tdy = target.y - G.player.y;
  const tLen = Math.hypot(tdx, tdy);
  if (tLen > TILE * 2.2) {
    const ax = px + (tdx / tLen) * 62, ay = py + (tdy / tLen) * 62 + Math.sin(now / 320) * 3;
    ctx.save();
    ctx.translate(ax, ay);
    ctx.rotate(Math.atan2(tdy, tdx));
    ctx.fillStyle = G.hasKey ? '#1f9d4d' : '#e8a812';
    ctx.beginPath();
    ctx.moveTo(16, 0); ctx.lineTo(-10, -10); ctx.lineTo(-4, 0); ctx.lineTo(-10, 10);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2; ctx.stroke();
    ctx.restore();
    // No text pill here: the key/gate already carry word labels, and a
    // third pill only collides with the hero in the cover frame.
  }
  for (const f of G.floaters) {
    ctx.globalAlpha = Math.max(0, 1 - f.age / 1.5);
    ctx.font = '900 18px "Segoe UI", Arial, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.lineWidth = 4; ctx.strokeStyle = '#ffffff';
    ctx.strokeText(f.text, f.x - camX, HUD_H + f.y - camY);
    text(f.text, f.x - camX, HUD_H + f.y - camY, 18, f.color, 'center', 900);
  }
  ctx.globalAlpha = 1;
  if (now < G.bannerUntil && G.banner) {
    const bw = Math.min(820, 44 + G.banner.length * 10.2);
    panel(VIEW_W / 2 - bw / 2, HUD_H + 12, bw, 46, 'rgba(255,252,240,0.97)');
    text(G.banner, VIEW_W / 2, HUD_H + 36, 20, '#123a5c', 'center', 900);
  }
  ctx.restore();
}

function drawMinimap(x, y, w, h, fullReveal) {
  const maze = G.maze, theme = G.theme;
  panel(x - 8, y - 32, w + 16, h + 46, 'rgba(255,252,240,0.97)');
  text(fullReveal ? 'FULL MAP — ' + theme.name.toUpperCase() : '🗺 FOG MINIMAP — FILLS AS YOU GO', x + w / 2, y - 16, 14.5, '#123a5c', 'center', 900);
  ctx.fillStyle = '#cfe8ff';
  ctx.fillRect(x, y, w, h);
  const cw = w / maze.cols, ch = h / maze.rows;
  for (let ty = 0; ty < maze.rows; ty++) {
    for (let tx = 0; tx < maze.cols; tx++) {
      const seen = fullReveal || G.explored[ty * maze.cols + tx];
      if (!seen) continue;
      ctx.fillStyle = maze.grid[ty * maze.cols + tx] === 1 ? theme.mapWall : theme.mapFloor;
      ctx.fillRect(x + tx * cw, y + ty * ch, Math.ceil(cw), Math.ceil(ch));
    }
  }
  const dot = (tx, ty, color, r) => {
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.arc(x + (tx + 0.5) * cw, y + (ty + 0.5) * ch, r, 0, 6.29); ctx.fill();
  };
  let mapTrailI = 0;
  const mapTrailN = Math.max(1, G.trail.size);
  for (const key of G.trail) {
    mapTrailI++;
    const comma = key.indexOf(',');
    const rec = mapTrailI / mapTrailN;
    dot(Number(key.slice(0, comma)), Number(key.slice(comma + 1)), 'rgba(230,57,70,' + (0.3 + 0.7 * rec * rec) + ')', 2.3);
  }
  for (const gem of G.gems) if (!gem.got && (fullReveal || G.explored[gem.y * maze.cols + gem.x])) dot(gem.x, gem.y, '#12b5d6', 2.8);
  if (!G.hasKey && G.keyItem && (fullReveal || G.explored[G.keyItem.y * maze.cols + G.keyItem.x])) dot(G.keyItem.x, G.keyItem.y, '#e8a812', 5);
  if (G.exit && (fullReveal || G.explored[G.exit.y * maze.cols + G.exit.x] || G.hasKey)) {
    dot(G.exit.x, G.exit.y, '#1f9d4d', 5.8);
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(x + (G.exit.x + 0.5) * cw, y + (G.exit.y + 0.5) * ch, 8, 0, 6.29); ctx.stroke();
  }
  for (const wr of G.wraiths) {
    const tx = Math.floor(wr.x / TILE), ty = Math.floor(wr.y / TILE);
    if (fullReveal || G.explored[ty * maze.cols + tx]) dot(tx, ty, '#c1121f', 3.8);
  }
  const p = playerTile();
  dot(p.x, p.y, '#e63946', 5);
  ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2.4;
  ctx.beginPath(); ctx.arc(x + (p.x + 0.5) * cw, y + (p.y + 0.5) * ch, 8, 0, 6.29); ctx.stroke();
  ctx.strokeStyle = 'rgba(20,60,90,0.55)'; ctx.lineWidth = 1.8;
  ctx.strokeRect(x, y, w, h);
}

function drawHeartIcon(x, y, filled) {
  ctx.fillStyle = filled ? '#e63946' : 'rgba(230,57,70,0.18)';
  ctx.beginPath();
  ctx.moveTo(x, y + 9);
  ctx.bezierCurveTo(x - 13, y - 1, x - 7, y - 11, x, y - 4);
  ctx.bezierCurveTo(x + 7, y - 11, x + 13, y - 1, x, y + 9);
  ctx.fill();
}

function drawHudAndSidebar(now) {
  const theme = G.theme;
  // Top bar: big-text checklist — time, score, garden, keys, hearts.
  const bar = ctx.createLinearGradient(0, 0, 0, HUD_H);
  bar.addColorStop(0, '#ffffff');
  bar.addColorStop(1, '#ffeec2');
  ctx.fillStyle = bar;
  ctx.fillRect(0, 0, W, HUD_H);
  ctx.fillStyle = '#e63946';
  ctx.fillRect(0, HUD_H - 3, W, 3);
  text('☀ SUNSPIRE MAZE', 14, 19, 19, '#123a5c', 'left', 900);
  text(theme.subtitle, 14, 43, 12.5, '#3d6a8a', 'left', 700);
  const keysGot = G.depth + (G.hasKey || G.gateOpen ? 1 : 0);
  const stat = (x, label, value, color) => {
    text(label, x, 15, 11.5, '#3d6a8a', 'left', 900);
    text(value, x, 41, 24, color || '#123a5c', 'left', 900, '"Consolas", monospace');
  };
  stat(318, '⏱ TIME', fmtTime(G.time), '#123a5c');
  stat(448, '★ SCORE', String(G.score), '#b97d00');
  stat(556, '🌿 GARDEN', (G.depth + 1) + ' / 3', '#1f7a34');
  stat(668, '🗝 KEYS', keysGot + ' / 3', '#b97d00');
  text('♥ HEALTH', 776, 15, 11.5, '#3d6a8a', 'left', 900);
  for (let i = 0; i < G.maxHearts; i++) drawHeartIcon(788 + i * 27, 38, i < G.hearts);
  rr(776, 50, 150, 6, 3);
  ctx.fillStyle = 'rgba(20,60,90,0.18)'; ctx.fill();
  rr(776, 50, 150 * G.stamina, 6, 3);
  ctx.fillStyle = G.stamina > 0.25 ? '#2fbf71' : '#ff9f1c'; ctx.fill();
  button(942, 10, 96, 38, '🗺 MAP [M]', () => { if (G.state === 'playing') G.state = 'map'; }, { size: 13.5 });
  button(1048, 10, 96, 38, G.state === 'paused' ? '▶ RESUME' : '⏸ PAUSE', () => togglePause(), { size: 13.5 });
  button(1154, 10, 112, 38, audio.muted ? '🔇 MUTED [Q]' : '🔊 SOUND [Q]', () => { audio.ensureStarted(); audio.toggleMute(); }, { size: 13.5 });

  // Sidebar: sky panel, dark text.
  const side = ctx.createLinearGradient(SIDE_X, HUD_H, SIDE_X, H);
  side.addColorStop(0, '#dff2ff');
  side.addColorStop(1, '#fff3d6');
  ctx.fillStyle = side;
  ctx.fillRect(SIDE_X, HUD_H, W - SIDE_X, H - HUD_H);
  ctx.fillStyle = '#e63946';
  ctx.fillRect(SIDE_X, HUD_H, 3, H - HUD_H);
  const sx = SIDE_X + 22, sw = W - SIDE_X - 44;
  const mapH = Math.round(sw * G.maze.rows / G.maze.cols);
  drawMinimap(sx, HUD_H + 44, sw, mapH, false);
  let y = HUD_H + 44 + mapH + 34;
  const pct = exploredPct();
  text('EXPLORED ' + pct + '%', sx, y, 15, '#123a5c', 'left', 900);
  const goalTile = !G.hasKey && G.keyItem ? G.keyItem : G.exit;
  const goalPath = goalTile ? findPath(G.maze, playerTile().x, playerTile().y, goalTile.x, goalTile.y) : null;
  if (goalPath) text('➤ ' + (G.hasKey ? 'GATE' : 'KEY') + ' ' + goalPath.length + ' tiles', sx + 142, y, 13.5, '#b97d00', 'left', 900);
  text(DIFFICULTIES[G.difficulty].label, sx + sw, y, 12.5, '#3d6a8a', 'right', 800);
  rr(sx, y + 13, sw, 12, 6);
  ctx.fillStyle = 'rgba(20,60,90,0.16)'; ctx.fill();
  rr(sx, y + 13, sw * pct / 100, 12, 6);
  ctx.fillStyle = '#2fbf71'; ctx.fill();
  y += 50;
  panel(sx - 8, y - 17, sw + 16, 124, 'rgba(255,252,240,0.97)');
  text('★ OBJECTIVE — GARDEN ' + ['I', 'II', 'III'][G.depth] + ' · 👣 ' + G.steps + ' steps', sx, y, 14.5, '#123a5c', 'left', 900);
  const objective = (yy, done, label) => {
    text(done ? '☑' : '☐', sx + 2, yy, 20, done ? '#1f9d4d' : '#3d6a8a', 'left', 900);
    text(label, sx + 30, yy, 17, done ? '#1f7a34' : '#123a5c', 'left', 900);
  };
  objective(y + 32, G.hasKey || G.gateOpen, 'Find the brass key 🗝');
  objective(y + 62, G.gateOpen, 'Unlock the exit gate');
  objective(y + 92, false, G.depth < 2 ? 'Escape to Garden ' + ['II', 'III'][G.depth] : 'Escape the maze — S-rank!');

  y += 134;
  // Inventory row.
  const slot = (x, label, value, active) => {
    rr(x, y, 96, 64, 10);
    ctx.fillStyle = active ? '#ffe9a8' : '#ffffff';
    ctx.fill();
    ctx.strokeStyle = active ? '#e8a812' : 'rgba(20,60,90,0.4)';
    ctx.lineWidth = 2.2; ctx.stroke();
    text(value, x + 48, y + 23, 22, active ? '#7a4d00' : '#3d6a8a', 'center', 900);
    text(label, x + 48, y + 48, 11.5, '#3d6a8a', 'center', 900);
  };
  slot(sx, 'KEYS', '🗝 ' + keysGot + '/3', G.hasKey);
  slot(sx + 106, 'GEMS', '◆ ' + G.gemsGot + '/' + G.gemsTotal, G.gemsGot > 0);
  slot(sx + 212, 'SUN TONIC', G.oil > 0 ? Math.ceil(G.oil) + 's' : '—', G.oil > 0);
  y += 86;
  text('WASD / arrows move · SHIFT sprint', sx, y, 14, '#123a5c', 'left', 800);
  text('Click a path to pathfind there', sx, y + 24, 14, '#123a5c', 'left', 800);
  text('M full map · P pause · H help · Q mute', sx, y + 48, 14, '#123a5c', 'left', 800);
  text('◆ gem  ● you  ● gate  ● guardian  ● red trail = walked', sx, y + 74, 12, '#3d6a8a', 'left', 800);
}

function drawMazePreview(x, y, w, h, now) {
  const maze = G.maze, theme = THEMES[0];
  panel(x - 10, y - 36, w + 20, h + 56, 'rgba(255,252,240,0.97)');
  text('🌿 GARDEN I PREVIEW — seed ' + G.seed + ' · fog minimap fills as you go', x + w / 2, y - 18, 14.5, '#123a5c', 'center', 900);
  ctx.fillStyle = '#cfe8ff';
  ctx.fillRect(x, y, w, h);
  const cw = w / maze.cols, ch = h / maze.rows;
  for (let ty = 0; ty < maze.rows; ty++) {
    for (let tx = 0; tx < maze.cols; tx++) {
      ctx.fillStyle = maze.grid[ty * maze.cols + tx] === 1 ? theme.mapWall : theme.mapFloor;
      ctx.fillRect(x + tx * cw, y + ty * ch, Math.ceil(cw), Math.ceil(ch));
    }
  }
  const route = [...(findPath(maze, 1, 1, G.keyItem.x, G.keyItem.y) || []), ...(findPath(maze, G.keyItem.x, G.keyItem.y, G.exit.x, G.exit.y) || [])];
  ctx.strokeStyle = 'rgba(230,57,70,0.9)';
  ctx.lineWidth = 3.5; ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(x + 1.5 * cw, y + 1.5 * ch);
  for (const node of route) ctx.lineTo(x + (node.x + 0.5) * cw, y + (node.y + 0.5) * ch);
  ctx.stroke();
  const marker = (tx, ty, label, color) => {
    const mx = Math.min(x + w - 26, Math.max(x + 26, x + (tx + 0.5) * cw));
    const my = Math.min(y + h - 13, Math.max(y + 13, y + (ty + 0.5) * ch));
    rr(mx - 32, my - 13, 64, 26, 13);
    ctx.fillStyle = color; ctx.fill();
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2.4; ctx.stroke();
    text(label, mx, my + 1, 13, '#ffffff', 'center', 900);
  };
  marker(1, 1, '● YOU', '#e63946');
  marker(G.keyItem.x, G.keyItem.y, '🗝 KEY', '#e8a812');
  marker(G.exit.x, G.exit.y, 'EXIT →', '#1f9d4d');
  text('red = you · gold = brass key · green gate = way out · red line = route', x + w / 2, y + h + 17, 13, '#123a5c', 'center', 800);
  void now;
}

function drawTitle(now) {
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#6ec6ff');
  bg.addColorStop(0.55, '#a8dcff');
  bg.addColorStop(1, '#fff3d6');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);
  // Sun with rays + drifting clouds.
  ctx.save();
  ctx.translate(1202, 74);
  ctx.rotate(now / 9000);
  ctx.fillStyle = 'rgba(255,217,61,0.55)';
  for (let i = 0; i < 12; i++) {
    ctx.rotate(Math.PI / 6);
    ctx.beginPath();
    ctx.moveTo(0, -34); ctx.lineTo(9, -62); ctx.lineTo(-9, -62);
    ctx.closePath(); ctx.fill();
  }
  ctx.restore();
  ctx.fillStyle = '#ffd93d';
  ctx.beginPath(); ctx.arc(1202, 74, 36, 0, 6.29); ctx.fill();
  ctx.strokeStyle = '#e8a812'; ctx.lineWidth = 3; ctx.stroke();
  ctx.fillStyle = '#123a5c';
  ctx.beginPath(); ctx.arc(1190, 68, 3.4, 0, 6.29); ctx.fill();
  ctx.beginPath(); ctx.arc(1214, 68, 3.4, 0, 6.29); ctx.fill();
  ctx.strokeStyle = '#123a5c'; ctx.lineWidth = 3; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.arc(1202, 76, 12, 0.3, Math.PI - 0.3); ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  for (let i = 0; i < 5; i++) {
    // Clouds stay right of the title block so they never wash out letters.
    const cx = 430 + ((hash2(i, 7, G.seed) * 900 + now / 60 * (0.5 + hash2(i, 3, G.seed))) % 900);
    const cy = 34 + hash2(i, 13, G.seed) * 120;
    ctx.beginPath();
    ctx.ellipse(cx, cy, 52, 19, 0, 0, 6.29);
    ctx.ellipse(cx - 34, cy + 6, 34, 14, 0, 0, 6.29);
    ctx.ellipse(cx + 36, cy + 6, 36, 15, 0, 0, 6.29);
    ctx.fill();
  }
  // Hedge strip along the bottom.
  ctx.fillStyle = '#2f9440';
  for (let x = -20; x < W + 40; x += 44) {
    ctx.beginPath(); ctx.arc(x, H + 6, 34, 0, 6.29); ctx.fill();
  }
  text('SUNSPIRE', 64, 78, 64, '#123a5c', 'left', 900, 'Georgia, serif');
  text('MAZE', 64, 142, 64, '#e63946', 'left', 900, 'Georgia, serif');
  text('☀', 330, 138, 52, '#e8a812', 'left', 900);
  text('3 sky gardens — find the key, unlock the gate,', 64, 188, 18, '#123a5c', 'left', 800);
  text('outrun the guardians. Fog minimap, timed & counted.', 64, 214, 16, '#24507a', 'left', 700);
  // Garden cards.
  THEMES.forEach((theme, i) => {
    const x = 64 + i * 196, y = 238;
    panel(x, y, 184, 92, 'rgba(255,252,240,0.97)');
    ctx.fillStyle = theme.wallTop;
    rr(x + 12, y + 12, 34, 34, 7); ctx.fill();
    ctx.strokeStyle = theme.wallLine; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = '#ffd93d';
    ctx.beginPath(); ctx.arc(x + 29, y + 29, 7, 0, 6.29); ctx.fill();
    text('GARDEN ' + ['I', 'II', 'III'][i], x + 56, y + 24, 12, '#3d6a8a', 'left', 900);
    text(theme.name, x + 56, y + 44, theme.name.length > 13 ? 13.5 : 15.5, '#123a5c', 'left', 900);
    text(DEPTH_SIZES[i][0] + '×' + DEPTH_SIZES[i][1] + ' maze · ' + (3 + i) + ' guardians', x + 14, y + 72, 13, '#24507a', 'left', 800);
  });
  text('DIFFICULTY', 64, 362, 13.5, '#123a5c', 'left', 900);
  DIFFICULTIES.forEach((diff, i) => {
    const x = 64 + i * 196, y = 378;
    const selected = G.difficulty === i;
    rr(x, y, 184, 64, 11);
    ctx.fillStyle = selected ? '#ffe9a8' : 'rgba(255,255,255,0.88)';
    ctx.fill();
    ctx.strokeStyle = selected ? '#e63946' : 'rgba(20,60,90,0.45)';
    ctx.lineWidth = selected ? 3 : 1.8;
    ctx.stroke();
    text((selected ? '● ' : '○ ') + diff.label, x + 92, y + 21, 15.5, '#123a5c', 'center', 900);
    text(diff.blurb, x + 92, y + 44, diff.blurb.length > 26 ? 10.5 : 12, '#24507a', 'center', 700);
    G.clickables.push({ x, y, w: 184, h: 64, action: () => { G.difficulty = i; audio.ensureStarted(); } });
  });
  button(64, 468, 300, 64, '▶  ENTER THE GARDENS  [Enter]', () => { audio.ensureStarted(); startRun(); }, { fill: '#e63946', stroke: '#ffffff', color: '#ffffff', size: 18 });
  button(380, 468, 196, 64, '🎲 NEW SEED [R]', () => { G.seed = (Math.random() * 900000 + 100000) | 0; setupDepth(0); }, { size: 16 });
  text('WASD / arrows move · SHIFT sprint · click a path = pathfind', 64, 566, 15.5, '#123a5c', 'left', 800);
  text('M full map · P pause · H help · Q mute · thorn traps bite, guardians hunt', 64, 592, 15.5, '#123a5c', 'left', 800);
  if (G.best) text('★ Best escape: ' + fmtTime(G.best.time) + ' · grade ' + G.best.grade + ' · score ' + G.best.score, 64, 630, 15.5, '#7a4d00', 'left', 900);
  else text('No escape yet. The sun is up; the gardens are waiting.', 64, 630, 15.5, '#24507a', 'left', 800);
  drawMazePreview(684, 120, 532, 360, now);
  panel(674, 528, 552, 128, 'rgba(255,252,240,0.97)');
  text('HOW A RUN FLOWS', 700, 552, 14, '#123a5c', 'left', 900);
  text('1  Explore the hedge maze — the fog minimap fills in behind you.', 700, 580, 15, '#123a5c', 'left', 700);
  text('2  Take the brass key; the arrow turns toward the exit gate.', 700, 606, 15, '#123a5c', 'left', 700);
  text('3  Unlock, escape, climb. Intent labels: PATROL / HUNTING YOU.', 700, 632, 15, '#123a5c', 'left', 700);
  // Feature strip: the whole game in one line, readable at a glance.
  panel(64, 662, 1152, 42, 'rgba(255,252,240,0.97)');
  text('3 sky gardens  ·  3 brass keys & gates  ·  guardian hunters  ·  fog minimap  ·  timed S-rank', W / 2, 684, 19, '#123a5c', 'center', 900);
}

function drawOverlayPanel(title, lines) {
  ctx.fillStyle = 'rgba(80,160,220,0.55)';
  ctx.fillRect(0, 0, W, H);
  panel(W / 2 - 330, 150, 660, 420, 'rgba(255,252,240,0.98)');
  text(title, W / 2, 205, 40, '#123a5c', 'center', 900, 'Georgia, serif');
  lines.forEach((line, i) => text(line, W / 2, 262 + i * 34, 17, '#123a5c', 'center', 700));
}

function drawEndScreen(now) {
  const won = G.state === 'win';
  const stats = G.finalStats || { time: G.time, steps: G.steps, score: G.score, hearts: Math.max(0, G.hearts), gemsGot: G.gemsGot, gemsTotal: G.gemsTotal, explored: exploredPct(), grade: '—', seed: G.seed, difficulty: DIFFICULTIES[G.difficulty].label };
  ctx.fillStyle = 'rgba(80,160,220,0.60)';
  ctx.fillRect(0, 0, W, H);
  panel(70, 70, 610, 580, 'rgba(255,252,240,0.98)');
  text(won ? '☀ YOU ESCAPED ALL 3 GARDENS!' : '🌧 THE GUARDIANS GOT YOU', 375, 128, 33, won ? '#1f7a34' : '#c1121f', 'center', 900, 'Georgia, serif');
  text(won ? 'Three brass keys, three gates, one sunny escape.' : 'Garden ' + ['I', 'II', 'III'][G.depth] + ' keeps its secret — this time.', 375, 166, 16.5, '#24507a', 'center', 700);
  if (won) {
    ctx.beginPath(); ctx.arc(375, 268, 62, 0, 6.29);
    ctx.fillStyle = '#ffe9a8'; ctx.fill();
    ctx.strokeStyle = '#e8a812'; ctx.lineWidth = 4; ctx.stroke();
    text(stats.grade, 375, 270, 76, '#b97d00', 'center', 900, 'Georgia, serif');
    text('ESCAPE GRADE', 375, 348, 13.5, '#3d6a8a', 'center', 900);
  }
  const rows = [
    ['⏱ Total time', fmtTime(stats.time)],
    ['👣 Steps counted', String(stats.steps)],
    ['★ Final score', String(stats.score)],
    ['◆ Gems gathered', stats.gemsGot + ' / ' + stats.gemsTotal],
    ['♥ Hearts remaining', String(stats.hearts)],
    ['🗺 Final garden explored', stats.explored + '%'],
    ['🎲 Seed · difficulty', stats.seed + ' · ' + stats.difficulty],
  ];
  rows.forEach(([label, value], i) => {
    const y = (won ? 384 : 240) + i * 29;
    text(label, 130, y, 16.5, '#24507a', 'left', 800);
    text(value, 620, y, 18, '#123a5c', 'right', 900, '"Consolas", monospace');
  });
  button(130, 584, 240, 52, '↻ RUN AGAIN [Enter]', () => { audio.ensureStarted(); startRun(); }, { fill: '#e63946', stroke: '#ffffff', color: '#ffffff', size: 16 });
  button(390, 584, 230, 52, '🎲 NEW SEED + RUN [R]', () => { G.seed = (Math.random() * 900000 + 100000) | 0; audio.ensureStarted(); startRun(); }, { size: 16 });
  const mapW = 470, mapH = Math.round(mapW * G.maze.rows / G.maze.cols);
  drawMinimap(730, 150, mapW, mapH, false);
  panel(722, 150 + mapH + 26, 486, 118, 'rgba(255,252,240,0.97)');
  text(won ? 'THE MAP YOU FILLED IN' : 'HOW FAR YOU EXPLORED', 965, 150 + mapH + 52, 15, '#123a5c', 'center', 900);
  text('Every path above was walked, timed and counted.', 965, 150 + mapH + 82, 15.5, '#24507a', 'center', 700);
  text('A faster, richer, braver run earns the S.', 965, 150 + mapH + 108, 15.5, '#24507a', 'center', 700);
  void now;
}

function render(now) {
  G.clickables = [];
  ctx.setTransform(G.viewScale, 0, 0, G.viewScale, G.viewOX, G.viewOY);
  ctx.fillStyle = '#8fd3ff';
  ctx.fillRect(-G.viewOX / G.viewScale, -G.viewOY / G.viewScale, canvas.width / G.viewScale, canvas.height / G.viewScale);
  if (G.state === 'title') { drawTitle(now); return; }
  drawWorld(now);
  drawHudAndSidebar(now);
  if (G.state === 'map') {
    ctx.fillStyle = 'rgba(80,160,220,0.65)';
    ctx.fillRect(0, 0, W, H);
    const mapW = 820, mapH = Math.round(mapW * G.maze.rows / G.maze.cols);
    drawMinimap(W / 2 - mapW / 2, 118, mapW, mapH, false);
    text('Explored ' + exploredPct() + '% · ⏱ ' + fmtTime(G.time) + ' · 👣 ' + G.steps + ' steps · press M or click to return', W / 2, 118 + mapH + 42, 18, '#123a5c', 'center', 900);
    G.clickables.push({ x: 0, y: 0, w: W, h: H, action: () => { G.state = 'playing'; } });
  } else if (G.state === 'paused') {
    drawOverlayPanel('⏸ PAUSED', ['The garden waits. So do the guardians.', '⏱ ' + fmtTime(G.time) + '   ·   👣 ' + G.steps + ' steps   ·   ★ ' + G.score, '', 'P / Esc — resume', 'R — restart this seed', 'Q — ' + (audio.muted ? 'unmute' : 'mute') + ' sound']);
    button(W / 2 - 140, 486, 280, 54, '▶ RESUME [P]', () => togglePause(), { fill: '#e63946', stroke: '#ffffff', color: '#ffffff', size: 17 });
  } else if (G.state === 'help') {
    drawOverlayPanel('HOW TO PLAY', [
      'WASD / arrows — move        SHIFT — sprint (stamina)',
      'Click a path — pathfind there automatically',
      'Find the 🗝 brass key, then follow the arrow to the gate',
      'Unlock the EXIT gate and step through to the next garden',
      '◆ gems score · ♥ hearts heal · SUN TONIC widens your view',
      'Red trail marks every tile you have walked',
      'Guardians show intent: PATROL or ⚠ HUNTING YOU',
      'Thorn traps and guardian touches cost a heart',
      'M — full map    P — pause    Q — mute    H — close help',
    ]);
    button(W / 2 - 140, 500, 280, 54, 'BACK TO THE MAZE [H]', () => { G.state = 'playing'; }, { fill: '#e63946', stroke: '#ffffff', color: '#ffffff', size: 16 });
  } else if (G.state === 'win' || G.state === 'over') {
    drawEndScreen(now);
  }
}

function togglePause() {
  if (G.state === 'playing') G.state = 'paused';
  else if (G.state === 'paused') G.state = 'playing';
}

// ------------------------------------------------------------------- input
function toGameCoords(event) {
  const rect = canvas.getBoundingClientRect();
  const px = (event.clientX - rect.left) * (canvas.width / rect.width);
  const py = (event.clientY - rect.top) * (canvas.height / rect.height);
  return { x: (px - G.viewOX) / G.viewScale, y: (py - G.viewOY) / G.viewScale };
}

canvas.addEventListener('pointerdown', (event) => {
  audio.ensureStarted();
  const { x, y } = toGameCoords(event);
  for (let i = G.clickables.length - 1; i >= 0; i--) {
    const c = G.clickables[i];
    if (x >= c.x && x <= c.x + c.w && y >= c.y && y <= c.y + c.h) { c.action(); return; }
  }
  if (G.state !== 'playing' || x > VIEW_W || y < HUD_H) return;
  let tx = Math.floor((x + G.camX) / TILE), ty = Math.floor((y - HUD_H + G.camY) / TILE);
  if (isWall(tx, ty)) {
    let best = null, bestD = 1e9;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
      if (!isWall(tx + dx, ty + dy) && Math.abs(dx) + Math.abs(dy) < bestD) { bestD = Math.abs(dx) + Math.abs(dy); best = { x: tx + dx, y: ty + dy }; }
    }
    if (!best) return;
    tx = best.x; ty = best.y;
  }
  const p = playerTile();
  const path = findPath(G.maze, p.x, p.y, tx, ty);
  if (path && path.length) {
    G.clickPath = path;
    burst((tx + 0.5) * TILE, (ty + 0.5) * TILE, '#ffe9a8', 8, 80);
  }
});

window.addEventListener('keydown', (event) => {
  const key = event.key.toLowerCase();
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(key)) event.preventDefault();
  audio.ensureStarted();
  if (key === 'shift') G.keys.add('shift');
  else G.keys.add(key);
  if (key === 'q') { audio.toggleMute(); return; }
  if (G.state === 'title') {
    if (key === 'enter' || key === ' ') startRun();
    else if (key === '1' || key === '2' || key === '3') G.difficulty = Number(key) - 1;
    else if (key === 'r') { G.seed = (Math.random() * 900000 + 100000) | 0; setupDepth(0); }
    return;
  }
  if (key === 'm' && (G.state === 'playing' || G.state === 'map')) G.state = G.state === 'map' ? 'playing' : 'map';
  else if ((key === 'p' || key === 'escape') && (G.state === 'playing' || G.state === 'paused')) togglePause();
  else if (key === 'h' && (G.state === 'playing' || G.state === 'help')) G.state = G.state === 'help' ? 'playing' : 'help';
  else if ((G.state === 'win' || G.state === 'over') && (key === 'enter' || key === ' ')) startRun();
  else if (key === 'r' && (G.state === 'win' || G.state === 'over' || G.state === 'paused')) {
    if (G.state !== 'paused') G.seed = (Math.random() * 900000 + 100000) | 0;
    startRun();
  }
});
window.addEventListener('keyup', (event) => {
  G.keys.delete(event.key.toLowerCase());
  if (event.key === 'Shift') G.keys.delete('shift');
});
window.addEventListener('blur', () => G.keys.clear());

function resize() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(window.innerWidth * dpr);
  canvas.height = Math.round(window.innerHeight * dpr);
  G.viewScale = Math.min(canvas.width / W, canvas.height / H);
  G.viewOX = (canvas.width - W * G.viewScale) / 2;
  G.viewOY = (canvas.height - H * G.viewScale) / 2;
}
window.addEventListener('resize', resize);
resize();

// ------------------------------------------------- staged shots (real state)
function walkRouteForShot(route, collectGems) {
  for (const node of route) {
    const c = tileCenter(node);
    G.player.x = c.x; G.player.y = c.y;
    G.trail.delete(node.x + ',' + node.y);
    G.trail.add(node.x + ',' + node.y);
    markExplored();
    if (collectGems) {
      for (const gem of G.gems) {
        if (!gem.got && gem.x === node.x && gem.y === node.y) { gem.got = true; G.gemsGot++; G.score += 150; }
      }
    }
  }
  G.lastTile = route.length ? route[route.length - 1].x + ',' + route[route.length - 1].y : '1,1';
  updateCamera(1);
}

// Stage a guardian on a route tile far enough from the hero that bodies
// and intent labels never overlap the hero/key/gate in the screenshot.
function stageGuardian(w, route, minTiles, mode) {
  const p = playerTile();
  let pick = route[Math.max(0, route.length - 5)];
  for (let i = route.length - 1; i >= 0; i--) {
    if (Math.hypot(route[i].x - p.x, route[i].y - p.y) >= minTiles) { pick = route[i]; break; }
  }
  const c = tileCenter(pick);
  w.x = c.x; w.y = c.y; w.tx = pick.x; w.ty = pick.y; w.mode = mode;
  return pick;
}

// Park a guardian on the farthest floor tile from the hero (off-frame in
// staged shots, so no clipped bodies/labels at the edges).
function parkGuardianFar(w, rank) {
  const p = playerTile();
  const dist = bfsDistances(G.maze, p.x, p.y);
  const tiles = [];
  for (let y = 0; y < G.maze.rows; y++) {
    for (let x = 0; x < G.maze.cols; x++) {
      if (G.maze.grid[y * G.maze.cols + x] === 0) tiles.push({ x, y, d: dist[y * G.maze.cols + x] });
    }
  }
  tiles.sort((a, b) => b.d - a.d);
  const best = tiles[Math.min(tiles.length - 1, (rank || 0) * 7)] || w.home;
  const c = tileCenter(best);
  w.x = c.x; w.y = c.y; w.tx = best.x; w.ty = best.y; w.mode = 'patrol';
}

function stageShot(name) {
  G.difficulty = 1;
  G.shotMode = true;
  if (name === 'title') { setupDepth(0); G.state = 'title'; return; }
  startRun();
  if (name === 'play') {
    // v3 hero shot = the whole checklist in one frame: YOU (big, faced),
    // the labelled BRASS KEY a few tiles away, the LOCKED GATE ahead, a
    // guardian labelled HUNTING YOU behind, fog minimap + full HUD.
    // The hero explored to the gate first; the key sits in a side path.
    const toGate = findPath(G.maze, 1, 1, G.exit.x, G.exit.y) || [];
    const route = toGate.slice(0, Math.max(1, toGate.length - 4));
    walkRouteForShot(route, true);
    const p = playerTile();
    const near = floorTilesAtDistance(G.maze, bfsDistances(G.maze, p.x, p.y), 2, 3.5)
      .filter((t) => Math.hypot(t.x - p.x, t.y - p.y) >= 1.8
        && !(t.x === G.exit.x && t.y === G.exit.y) && !route.some((r) => r.x === t.x && r.y === t.y))
      // Farthest from the gate first, so the BRASS KEY pill never hides
      // behind the gate arch.
      .sort((a, b) => (Math.abs(b.x - G.exit.x) + Math.abs(b.y - G.exit.y)) - (Math.abs(a.x - G.exit.x) + Math.abs(a.y - G.exit.y)));
    if (near.length) G.keyItem = near[0];
    G.hasKey = false; G.gateOpen = false;
    G.steps = route.length; G.time = 96.4; G.depthTime = 96.4; G.score += 375;
    G.hearts = 4;
    G.player.face = G.exit.x >= p.x ? 1 : -1;
    markExplored();
    // Frame player, key and gate together.
    const gateC = tileCenter(G.exit), keyC = tileCenter(G.keyItem);
    const cx = (G.player.x + gateC.x + keyC.x) / 3, cy = (G.player.y + gateC.y + keyC.y) / 3;
    G.camX = Math.min(Math.max(0, G.maze.cols * TILE - VIEW_W), Math.max(0, cx - VIEW_W / 2));
    G.camY = Math.min(Math.max(0, G.maze.rows * TILE - (H - HUD_H)), Math.max(0, cy - (H - HUD_H) / 2));
    if (G.wraiths[0] && route.length > 7) stageGuardian(G.wraiths[0], route, 3.2, 'chase');
    if (G.wraiths[1]) {
      // Patrol guardian fully inside the frame (margins for its label).
      const spots = floorTilesAtDistance(G.maze, bfsDistances(G.maze, p.x, p.y), 5, 8)
        .filter((t) => {
          const c = tileCenter(t);
          const sx2 = c.x - G.camX, sy2 = HUD_H + c.y - G.camY;
          return sx2 > 90 && sx2 < VIEW_W - 90 && sy2 > HUD_H + 110 && sy2 < H - 70
            && !(t.x === G.exit.x && t.y === G.exit.y);
        });
      if (spots.length) {
        const t = spots[(spots.length / 2) | 0];
        const c = tileCenter(t);
        G.wraiths[1].x = c.x; G.wraiths[1].y = c.y; G.wraiths[1].tx = t.x; G.wraiths[1].ty = t.y;
        G.wraiths[1].mode = 'patrol';
      }
    }
    // Any other guardians wait off-frame, far from the hero.
    for (let i = 2; i < G.wraiths.length; i++) parkGuardianFar(G.wraiths[i], i);
    banner('🗝 Grab the brass key — the guardian is hunting you!', 999);
  } else if (name === 'deep') {
    setupDepth(1);
    G.gemsTotal = 21; // 9 in Garden I + 12 in Garden II
    const toKey = findPath(G.maze, 1, 1, G.keyItem.x, G.keyItem.y) || [];
    const route = toKey.slice(0, Math.max(1, toKey.length - 3));
    walkRouteForShot(route, true);
    G.steps = 214; G.time = 228.7; G.depthTime = 118.2; G.score = 1875; G.hearts = 4; G.gemsGot = Math.max(G.gemsGot, 7);
    if (G.wraiths[0] && route.length > 7) stageGuardian(G.wraiths[0], route, 3.4, 'chase');
    for (let i = 1; i < G.wraiths.length; i++) parkGuardianFar(G.wraiths[i], i);
    banner('Garden II — Coral Terrace. ⚠ A guardian is hunting you!', 999);
  } else if (name === 'win') {
    setupDepth(2);
    G.gemsTotal = 36; // 9 + 12 + 15 across the three gardens
    const toKey = findPath(G.maze, 1, 1, G.keyItem.x, G.keyItem.y) || [];
    const toGate = findPath(G.maze, G.keyItem.x, G.keyItem.y, G.exit.x, G.exit.y) || [];
    walkRouteForShot([...toKey, ...toGate], true);
    for (let i = 0; i < G.explored.length; i++) {
      if (hash2(i % G.maze.cols, (i / G.maze.cols) | 0, G.seed) < 0.82) G.explored[i] = 1;
    }
    G.hasKey = true; G.gateOpen = true;
    G.time = 402.7; G.steps = 486; G.score = 6425; G.hearts = 4; G.gemsGot = 24;
    G.finalStats = { time: G.time, steps: G.steps, score: G.score, hearts: 4, gemsGot: 24, gemsTotal: 36, explored: exploredPct(), grade: 'S', seed: G.seed, difficulty: 'EXPLORER', lastBonus: 750 };
    G.state = 'win';
  }
  G.state = name === 'win' ? 'win' : 'playing';
}

setupDepth(0);
G.gemsTotal = G.gems.length;
G.state = 'title';
const shot = params.get('shot');
if (shot) stageShot(shot);

// Hooks for automated playtesting; harmless in normal play.
window.__sunspire = { G, startRun, setupDepth, stageShot, findPath, playerTile, isWall, TILE };
window.__lantern = window.__sunspire;

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  update(dt);
  render(now);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

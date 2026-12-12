// Seeded maze generation and grid pathfinding for Lantern Depths.
// A recursive-backtracker maze, braided with a few loops so a wrong turn
// is a detour rather than a dead end every time, plus BFS helpers the
// game uses for exit placement, wraith hunting and click-to-walk.

export function makeRng(seed) {
  let s = (seed >>> 0) || 1;
  return function rng() {
    s |= 0; s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hash2(x, y, seed) {
  let h = (x * 374761393 + y * 668265263 + seed * 974634211) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

export function generateMaze(cols, rows, seed, braidChance) {
  const rng = makeRng(seed);
  const grid = new Uint8Array(cols * rows).fill(1); // 1 = wall, 0 = floor
  const at = (x, y) => y * cols + x;
  const stack = [[1, 1]];
  grid[at(1, 1)] = 0;
  while (stack.length) {
    const [cx, cy] = stack[stack.length - 1];
    const options = [];
    for (const [dx, dy] of DIRS) {
      const nx = cx + dx * 2, ny = cy + dy * 2;
      if (nx > 0 && ny > 0 && nx < cols - 1 && ny < rows - 1 && grid[at(nx, ny)] === 1) {
        options.push([nx, ny, dx, dy]);
      }
    }
    if (!options.length) { stack.pop(); continue; }
    const [nx, ny, dx, dy] = options[(rng() * options.length) | 0];
    grid[at(cx + dx, cy + dy)] = 0;
    grid[at(nx, ny)] = 0;
    stack.push([nx, ny]);
  }
  // Braid: knock through some interior walls to create loops and shortcuts.
  for (let y = 1; y < rows - 1; y++) {
    for (let x = 1; x < cols - 1; x++) {
      if (grid[at(x, y)] !== 1) continue;
      const horiz = grid[at(x - 1, y)] === 0 && grid[at(x + 1, y)] === 0;
      const vert = grid[at(x, y - 1)] === 0 && grid[at(x, y + 1)] === 0;
      if ((horiz !== vert) && rng() < braidChance) grid[at(x, y)] = 0;
    }
  }
  return { grid, cols, rows, rng };
}

export function bfsDistances(maze, sx, sy) {
  const { grid, cols, rows } = maze;
  const dist = new Int32Array(cols * rows).fill(-1);
  const queue = [sy * cols + sx];
  dist[sy * cols + sx] = 0;
  for (let head = 0; head < queue.length; head++) {
    const cur = queue[head];
    const cx = cur % cols, cy = (cur / cols) | 0;
    for (const [dx, dy] of DIRS) {
      const nx = cx + dx, ny = cy + dy;
      if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
      const ni = ny * cols + nx;
      if (grid[ni] === 1 || dist[ni] !== -1) continue;
      dist[ni] = dist[cur] + 1;
      queue.push(ni);
    }
  }
  return dist;
}

export function findPath(maze, sx, sy, tx, ty) {
  const { grid, cols, rows } = maze;
  if (sx === tx && sy === ty) return [];
  const prev = new Int32Array(cols * rows).fill(-2);
  const queue = [sy * cols + sx];
  prev[sy * cols + sx] = -1;
  for (let head = 0; head < queue.length; head++) {
    const cur = queue[head];
    const cx = cur % cols, cy = (cur / cols) | 0;
    if (cx === tx && cy === ty) break;
    for (const [dx, dy] of DIRS) {
      const nx = cx + dx, ny = cy + dy;
      if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
      const ni = ny * cols + nx;
      if (grid[ni] === 1 || prev[ni] !== -2) continue;
      prev[ni] = cur;
      queue.push(ni);
    }
  }
  const target = ty * cols + tx;
  if (prev[target] === -2) return null;
  const path = [];
  for (let cur = target; cur !== -1; cur = prev[cur]) {
    path.push({ x: cur % cols, y: (cur / cols) | 0 });
  }
  path.reverse();
  path.shift();
  return path;
}

export function farthestFloor(maze, dist, minDist) {
  const { cols, rows } = maze;
  let best = { x: 1, y: 1 }, bestD = -1;
  for (let y = 1; y < rows - 1; y++) {
    for (let x = 1; x < cols - 1; x++) {
      const d = dist[y * cols + x];
      if (d > bestD && d >= (minDist || 0)) { bestD = d; best = { x, y }; }
    }
  }
  return best;
}

export function floorTilesAtDistance(maze, dist, lo, hi) {
  const { cols, rows } = maze;
  const out = [];
  for (let y = 1; y < rows - 1; y++) {
    for (let x = 1; x < cols - 1; x++) {
      const d = dist[y * cols + x];
      if (d >= lo && d <= hi) out.push({ x, y, d });
    }
  }
  return out;
}

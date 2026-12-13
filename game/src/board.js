// board.js — maps, terrain rules, movement ranges and pathfinding for Cinder Banner.
// One job: everything about the grid itself. No drawing, no combat math here.

export const COLS = 11;
export const ROWS = 8;

// Terrain table. cost = movement points to enter; def = flat damage reduction for
// a defender standing here; evade = hit-chance penalty for attackers shooting in;
// atk = bonus attack granted to a unit standing here; range = bonus max range
// granted to ranged units standing here. passable=false blocks movement entirely.
export const TERRAIN = {
  '.': { name: 'Embergrass Plain', cost: 1, def: 0, evade: 0, atk: 0, range: 0, passable: true,
         desc: 'Open ground. No bonuses — speed is your only cover.' },
  'F': { name: 'Cinderwood Forest', cost: 2, def: 1, evade: 20, atk: 0, range: 0, passable: true,
         desc: 'Cover: attackers suffer -20% hit, +1 defense. Slow to cross.' },
  'H': { name: 'Banner Hill', cost: 2, def: 1, evade: 10, atk: 2, range: 1, passable: true,
         desc: 'High ground: +2 attack, +1 range for ranged, +1 defense.' },
  '~': { name: 'Ashwater River', cost: 99, def: 0, evade: 0, atk: 0, range: 0, passable: false,
         desc: 'Deep ashwater. Impassable — find a bridge or ford.' },
  '=': { name: 'Old Stone Bridge', cost: 1, def: 0, evade: 0, atk: 0, range: 0, passable: true,
         desc: 'A narrow crossing. Whoever holds it holds the river.' },
  's': { name: 'Shallow Ford', cost: 2, def: 0, evade: -10, atk: 0, range: 0, passable: true,
         desc: 'Knee-deep ford: slow, and exposed (+10% to be hit).' },
  '#': { name: 'Ruined Wall', cost: 99, def: 0, evade: 0, atk: 0, range: 0, passable: false,
         desc: 'Collapsed masonry. Blocks movement; shapes every flank.' },
  'T': { name: 'Watch Fort', cost: 2, def: 3, evade: 15, atk: 1, range: 0, passable: true,
         desc: 'Fortified post: +3 defense, -15% to be hit, +1 attack.' },
  '*': { name: 'Ember Vent', cost: 1, def: 0, evade: 0, atk: 1, range: 0, passable: true, hazard: 4,
         desc: 'Glowing vent: +1 attack, but burns for 4 HP at activation end.' },
  'B': { name: 'Cinder Banner', cost: 1, def: 2, evade: 10, atk: 1, range: 0, passable: true,
         desc: 'The banner itself: +2 defense. Seize and hold it to win.' },
};

// Three chapters. rows[y][x] is a terrain char. spawns list class keys in order.
export const MAPS = [
  {
    id: 'ford', name: 'Chapter I — The Ashwater Ford',
    objective: 'Rout the raiders: defeat every enemy',
    objectiveKind: 'rout',
    intro: 'Raiders hold the far bank. Cross the bridge, use the woods, break them.',
    rows: [
      '..F..~..F..',
      '.F...~.H...',
      '....F~..F#.',
      '..H..=...T.',
      '.....=..F..',
      '.F...s....*',
      '...F.~.H...',
      '..*..~..F..',
    ],
    players: [ ['knight',1,3], ['archer',0,2], ['mage',0,5], ['cleric',1,4], ['rogue',2,6] ],
    enemies: [ ['brute',8,3], ['skirmisher',7,2], ['hexer',9,1], ['marauder',9,5],
               ['skirmisher',7,6], ['brute',10,4], ['hexer',10,7] ],
  },
  {
    id: 'warlord', name: 'Chapter II — The Warlord’s Yard',
    objective: 'Defeat Warlord Vex — his guard need not fall',
    objectiveKind: 'boss',
    intro: 'Vex the Ashen holds the ruined yard. Cut through his guard and end him.',
    rows: [
      '.F..#...F..',
      '...H#..T...',
      '..F....#F..',
      '....**.....',
      '.T..**..H..',
      '....#......',
      '.F..#.F..F.',
      '...H...#...',
    ],
    players: [ ['knight',1,4], ['archer',0,3], ['mage',0,6], ['cleric',1,5], ['rogue',2,2] ],
    enemies: [ ['brute',7,3], ['skirmisher',6,1], ['hexer',9,2], ['marauder',6,5],
               ['skirmisher',8,6], ['boss',9,4], ['hexer',10,6], ['brute',8,2] ],
  },
  {
    id: 'banner', name: 'Chapter III — Hold the Banner',
    objective: 'Seize the Cinder Banner (gold tile) and end a turn on it',
    objectiveKind: 'seize',
    intro: 'Plant a hero on the banner and survive their answer. The fort is your friend.',
    rows: [
      '..F...F..*.',
      '.H..#....F.',
      '....#..T...',
      '.F.....B...',
      '...~~..#...',
      '.F.~~..F.H.',
      '....=......',
      '..*...F..F.',
    ],
    players: [ ['knight',1,3], ['archer',0,2], ['mage',0,5], ['cleric',1,4], ['rogue',2,6] ],
    enemies: [ ['brute',8,3], ['skirmisher',7,1], ['hexer',10,2], ['marauder',9,5],
               ['skirmisher',6,6], ['brute',10,4], ['boss',10,3] ],
  },
];

export function inBounds(x, y) { return x >= 0 && y >= 0 && x < COLS && y < ROWS; }
export function tileKey(x, y) { return x + ',' + y; }
export function manhattan(ax, ay, bx, by) { return Math.abs(ax - bx) + Math.abs(ay - by); }

export function terrainCharAt(map, x, y) {
  if (!inBounds(x, y)) return '#';
  return map.rows[y][x];
}
export function terrainAt(map, x, y) { return TERRAIN[terrainCharAt(map, x, y)]; }

export function unitAt(units, x, y) {
  return units.find(u => u.hp > 0 && u.x === x && u.y === y) || null;
}

// Dijkstra over terrain costs. Enemies block passage; allies may be passed
// through but not stopped on. Returns a Map key -> {x, y, cost, path:[{x,y}...]}
// including the start tile at cost 0. `budget` overrides the unit's move stat
// (used by the rogue's dash).
export function reachableTiles(map, unit, units, budget) {
  const limit = budget === undefined ? unit.move : budget;
  const best = new Map();
  const start = { x: unit.x, y: unit.y, cost: 0, path: [{ x: unit.x, y: unit.y }] };
  best.set(tileKey(unit.x, unit.y), start);
  const queue = [start];
  while (queue.length) {
    queue.sort((a, b) => a.cost - b.cost);
    const cur = queue.shift();
    if (best.get(tileKey(cur.x, cur.y)).cost < cur.cost) continue;
    for (const [dx, dy] of [[1,0],[-1,0],[0,1],[0,-1]]) {
      const nx = cur.x + dx, ny = cur.y + dy;
      if (!inBounds(nx, ny)) continue;
      const terr = terrainAt(map, nx, ny);
      if (!terr.passable) continue;
      const occupant = unitAt(units, nx, ny);
      if (occupant && occupant.team !== unit.team) continue; // cannot pass enemies
      const cost = cur.cost + terr.cost;
      if (cost > limit) continue;
      const prev = best.get(tileKey(nx, ny));
      if (prev && prev.cost <= cost) continue;
      const node = { x: nx, y: ny, cost, path: [...cur.path, { x: nx, y: ny }] };
      best.set(tileKey(nx, ny), node);
      queue.push(node);
    }
  }
  // Strip tiles occupied by allies (pass-through only), keep own tile.
  for (const [k, node] of [...best]) {
    const occupant = unitAt(units, node.x, node.y);
    if (occupant && occupant !== unit) best.delete(k);
  }
  return best;
}

// All tiles whose Manhattan distance from (cx,cy) is within [minR, maxR].
export function tilesInRange(cx, cy, minR, maxR) {
  const out = [];
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
    const d = manhattan(cx, cy, x, y);
    if (d >= minR && d <= maxR) out.push({ x, y, dist: d });
  }
  return out;
}

// Fireball-style blast: centre plus orthogonal neighbours.
export function blastTiles(cx, cy) {
  return [{x:cx,y:cy},{x:cx+1,y:cy},{x:cx-1,y:cy},{x:cx,y:cy+1},{x:cx,y:cy-1}]
    .filter(t => inBounds(t.x, t.y));
}

// Deterministic per-tile hash so procedural tile detail never flickers.
export function tileHash(x, y, salt) {
  let h = (x * 374761393 + y * 668265263 + (salt || 0) * 2246822519) >>> 0;
  h = (h ^ (h >> 13)) >>> 0;
  h = Math.imul(h, 1274126177) >>> 0;
  return ((h ^ (h >> 16)) >>> 0) / 4294967295;
}

// main.js — boot, state machine and turn flow for Cinder Banner.
// One job: own the battle state and drive it. Drawing lives in render.js,
// grid rules in board.js, combat math in units.js, enemy brains in ai.js.

import { MAPS, COLS, ROWS, reachableTiles, tilesInRange, blastTiles,
         terrainAt, terrainCharAt, manhattan, tileKey, unitAt } from './board.js';
import { buildRoster, forecastAttack, rollStrike, effectiveMaxRange } from './units.js';
import { chooseEnemyAction } from './ai.js';
import { drawGame, tileCenter, pixelToTile, PANEL_X, PANEL_W, W, H } from './render.js';
import { playSfx, startMusic, toggleMute, isMuted } from './audio.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');

// Seeded RNG so staged screenshot scenes and replays are deterministic.
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
let rng = mulberry32((Date.now() % 2147483647) || 1);

const state = {
  screen: 'title', help: false, muted: false,
  mapIndex: 0, map: MAPS[0], units: [], round: 1,
  turnOrder: [], turnIndex: 0, current: null,
  phase: 'move', reachable: new Map(), overlays: {},
  hover: null, cursor: { x: 1, y: 3 }, cardUnit: null,
  pathPreview: null, forecast: null, phaseHint: '', hintLine: '',
  log: [], buttons: [], titleButtons: [],
  floaters: [], particles: [], projectiles: [], timers: [],
  banner: '', bannerT: 0, anim: null, busy: false,
  stats: null, shotMode: null,
};

function log(str, color) {
  state.log.push({ str, color: color || '#c9bda6' });
  if (state.log.length > 30) state.log.shift();
}
function showBanner(str) { state.banner = str; state.bannerT = 1.6; }
function schedule(seconds, fn) { state.timers.push({ at: performance.now() / 1000 + seconds, fn }); }
function floater(x, y, str, color, size) {
  const c = tileCenter(x, y);
  state.floaters.push({ x: c.px, y: c.py - 34, str, color, size: size || 26, life: 1.4 });
}
function burst(x, y, color, count, speed) {
  const c = tileCenter(x, y);
  for (let i = 0; i < (count || 14); i++) {
    const ang = rng() * Math.PI * 2, v = (speed || 90) * (0.3 + rng());
    state.particles.push({ x: c.px, y: c.py, vx: Math.cos(ang) * v, vy: Math.sin(ang) * v - 50,
      r: 2 + rng() * 3.5, color, life: 0.7 + rng() * 0.5 });
  }
}

// ------------------------------------------------------------ battle setup ---
function sortTurnOrder(units) {
  return [...units].sort((a, b) =>
    b.spd - a.spd || (a.team === b.team ? a.id - b.id : a.team === 'player' ? -1 : 1));
}

function newBattle(mapIndex) {
  state.mapIndex = mapIndex;
  state.map = MAPS[mapIndex];
  state.units = buildRoster(state.map);
  state.round = 1;
  state.turnOrder = sortTurnOrder(state.units);
  state.turnIndex = 0;
  state.log = [];
  state.floaters = []; state.particles = []; state.projectiles = []; state.timers = [];
  state.anim = null; state.busy = false; state.forecast = null; state.pathPreview = null;
  state.stats = { kills: 0, damageDealt: 0, damageTaken: 0,
    enemyTotal: state.units.filter(u => u.team === 'enemy').length, mvp: null };
  log(state.map.name, '#ffb35c');
  log(state.map.intro, '#f4ead8');
  state.screen = 'battle';
  beginActivation(state.turnOrder[0]);
}

function alive(team) { return state.units.filter(u => u.hp > 0 && (!team || u.team === team)); }

function checkBattleEnd() {
  if (state.screen !== 'battle') return true;
  const players = alive('player'), enemies = alive('enemy');
  const boss = state.units.find(u => u.classKey === 'boss');
  let won = false;
  if (enemies.length === 0) won = true;
  if (state.map.objectiveKind === 'boss' && boss && boss.hp <= 0) won = true;
  if (won) { endBattle(true); return true; }
  if (players.length === 0) { endBattle(false); return true; }
  return false;
}

function endBattle(won) {
  state.screen = won ? 'victory' : 'defeat';
  state.phase = 'over'; state.busy = false; state.overlays = {}; state.forecast = null;
  const heroes = state.units.filter(u => u.team === 'player');
  state.stats.mvp = [...heroes].sort((a, b) =>
    (b.damageDealt + b.kills * 12) - (a.damageDealt + a.kills * 12))[0];
  playSfx(won ? 'victory' : 'defeat');
  log(won ? 'Victory! The banner still flies.' : 'The banner has fallen…',
      won ? '#8fe3a8' : '#ff9d8a');
}

// ------------------------------------------------------------- turn flow -----
function beginActivation(unit) {
  state.current = unit;
  state.cardUnit = unit;
  state.turnIndex = state.turnOrder.indexOf(unit);
  unit.cooldown = Math.max(0, unit.cooldown - 1);
  unit.guarding = false;
  if (unit.withered > 0) unit.withered--;
  state.forecast = null; state.pathPreview = null;
  state.abilityUsed = false; state.usingAbility = false;
  state.cursor = { x: unit.x, y: unit.y };
  if (unit.team === 'player') {
    state.phase = 'move';
    state.reachable = reachableTiles(state.map, unit, state.units);
    state.phaseHint = unit.name + ' (' + unit.label + ') — blue tiles are her move range. ' +
      'Click a tile to move, or click her own tile to stay. Red outlines show weapon range.';
    log('▶ ' + unit.name + ' activates (SPD ' + unit.spd + ')', '#9fd0ff');
    playSfx('turn');
  } else {
    state.phase = 'enemy';
    state.reachable = new Map();
    state.phaseHint = unit.name + ' (' + unit.label + ') is moving… watch the red rings.';
    log('▶ ' + unit.name + ' activates', '#ff9d8a');
    state.busy = true;
    schedule(0.55, () => runEnemyTurn(unit));
  }
  refreshOverlays();
}

function endActivation(unit) {
  // Ember vents burn whoever ends their activation standing in one.
  const terr = terrainAt(state.map, unit.x, unit.y);
  if (terr.hazard && unit.hp > 0) {
    unit.hp = Math.max(0, unit.hp - terr.hazard);
    floater(unit.x, unit.y, '-' + terr.hazard + ' EMBER', '#ffb35c', 22);
    burst(unit.x, unit.y, '#ff8a3c', 12, 70);
    log(unit.name + ' is scorched by the ember vent (-' + terr.hazard + ')', '#ffb35c');
    if (unit.hp <= 0) onUnitDeath(unit, null);
  }
  unit.acted = true;
  state.busy = false;
  if (checkBattleEnd()) return;
  // Seize objective: a hero ending her activation on the banner wins.
  if (state.map.objectiveKind === 'seize' && unit.team === 'player' && unit.hp > 0 &&
      terrainCharAt(state.map, unit.x, unit.y) === 'B') {
    log(unit.name + ' plants the Cinder Banner!', '#8fe3a8');
    endBattle(true); return;
  }
  advanceTurn();
}

function advanceTurn() {
  const order = state.turnOrder;
  for (let step = 1; step <= order.length; step++) {
    const idx = (state.turnIndex + step) % order.length;
    const next = order[idx];
    if (next.hp > 0 && !next.acted) { beginActivation(next); return; }
  }
  // Everyone has acted: new round.
  state.round++;
  for (const u of state.units) u.acted = false;
  state.turnOrder = sortTurnOrder(alive());
  showBanner('ROUND ' + state.round);
  log('— Round ' + state.round + ' —', '#ffb35c');
  beginActivation(state.turnOrder[0]);
}

function onUnitDeath(unit, killer) {
  unit.hp = 0; unit.deathT = 1;
  burst(unit.x, unit.y, unit.team === 'player' ? '#57b6ff' : '#ff5a47', 26, 130);
  floater(unit.x, unit.y, 'FALLEN', '#ffffff', 24);
  playSfx('death');
  log('☠ ' + unit.name + ' has fallen!', unit.team === 'player' ? '#ff9d8a' : '#8fe3a8');
  if (killer && killer.team === 'player') { killer.kills++; state.stats.kills++; }
}

// ------------------------------------------------------- overlays/forecast ---
function weaponTiles(unit, ability) {
  let minR = unit.minR, maxR = effectiveMaxRange(state.map, unit);
  if (ability) {
    if (unit.ability.name === 'Deadeye') { minR = 2; maxR = 5; }
    if (unit.ability.name === 'Fireball') { minR = 2; maxR = 4; }
    if (unit.ability.name === 'Mend') { minR = 0; maxR = 3; }
  }
  return new Set(tilesInRange(unit.x, unit.y, minR, maxR).map(t => tileKey(t.x, t.y)));
}

function refreshOverlays() {
  const u = state.current;
  state.overlays = {};
  if (!u || state.screen !== 'battle' || u.team !== 'player') { updateForecast(); return; }
  if (state.phase === 'move' || state.phase === 'dash') {
    state.overlays.move = new Set(state.reachable.keys());
    state.overlays.attack = weaponTiles(u, false);
  } else if (state.phase === 'action') {
    state.overlays.attack = weaponTiles(u, false);
  } else if (state.phase === 'target') {
    state.overlays.attack = weaponTiles(u, state.usingAbility);
  } else if (state.phase === 'ability') {
    if (u.ability.kind === 'aoe') {
      state.overlays.attack = weaponTiles(u, true);
      const cur = state.hover || state.cursor;
      if (cur) state.overlays.blast = new Set(blastTiles(cur.x, cur.y).map(t => tileKey(t.x, t.y)));
    } else if (u.ability.kind === 'heal') {
      state.overlays.heal = weaponTiles(u, true);
    } else {
      state.overlays.attack = weaponTiles(u, true);
    }
  }
  updateForecast();
}

function updateForecast() {
  state.forecast = null;
  const u = state.current;
  const cur = state.hover || state.cursor;
  if (!u || !cur || state.screen !== 'battle' || u.team !== 'player') return;
  const target = unitAt(state.units, cur.x, cur.y);
  if (state.phase === 'ability' && u.ability.kind === 'aoe') {
    const blast = blastTiles(cur.x, cur.y);
    const victims = state.units
      .filter(v => v.hp > 0 && blast.some(t => t.x === v.x && t.y === v.y))
      .map(v => ({ unit: v, data: forecastAttack(state.map, state.units, u, v,
        { ability: true, noCounter: true }) }));
    state.forecast = { kind: 'aoe', tile: cur, victims };
    return;
  }
  if (state.phase === 'ability' && u.ability.kind === 'heal') {
    if (target && target.team === 'player') {
      state.forecast = { kind: 'heal', attacker: u, defender: target };
    }
    return;
  }
  const ability = (state.phase === 'target' && state.usingAbility) ||
                  (state.phase === 'ability');
  if (target && target.team === 'enemy' &&
      (state.phase === 'move' || state.phase === 'action' ||
       state.phase === 'target' || state.phase === 'ability')) {
    const d = manhattan(u.x, u.y, target.x, target.y);
    const maxR = ability && u.ability.name === 'Deadeye' ? 5 : effectiveMaxRange(state.map, u);
    if (d >= u.minR && d <= maxR) {
      state.forecast = { kind: 'attack', attacker: u, defender: target, ability,
        data: forecastAttack(state.map, state.units, u, target, { ability }) };
    }
  }
  // Path preview while choosing a move.
  state.pathPreview = null;
  if ((state.phase === 'move' || state.phase === 'dash') && state.reachable.has(tileKey(cur.x, cur.y))) {
    const node = state.reachable.get(tileKey(cur.x, cur.y));
    if (node.path.length > 1) state.pathPreview = node;
  }
}

// ------------------------------------------------------------------ buttons --
function refreshButtons() {
  state.buttons = []; state.titleButtons = [];
  if (state.screen === 'title') {
    MAPS.forEach((m, i) => {
      state.titleButtons.push({ id: 'map' + i, x: W / 2 - 480 + i * 330, y: 398,
        w: 310, h: 96, label: m.name, sub: m.objective, selected: state.mapIndex === i });
    });
    state.titleButtons.push({ id: 'play', x: W / 2 - 190, y: 522, w: 380, h: 72,
      label: '⚑  TO BATTLE', big: true, selected: true });
    state.titleButtons.push({ id: 'help', x: W / 2 - 110, y: 610, w: 220, h: 48,
      label: 'HOW TO PLAY' });
    return;
  }
  if (state.screen === 'victory' || state.screen === 'defeat') {
    const y = 486;
    if (state.screen === 'victory' && state.mapIndex < MAPS.length - 1) {
      state.buttons.push({ id: 'next', x: W / 2 - 320, y, w: 200, h: 56, label: 'NEXT CHAPTER →', hot: true });
    }
    state.buttons.push({ id: 'retry', x: W / 2 - 100, y, w: 200, h: 56,
      label: state.screen === 'victory' ? 'REPLAY MAP' : 'TRY AGAIN', hot: state.mapIndex >= MAPS.length - 1 });
    state.buttons.push({ id: 'title', x: W / 2 + 120, y, w: 200, h: 56, label: 'TITLE' });
    return;
  }
  // Battle action buttons.
  const u = state.current;
  const bw = (PANEL_W - 16) / 3, y = 486, h = 52;
  const playerTurn = u && u.team === 'player' && !state.busy;
  const inTarget = state.phase === 'target' || state.phase === 'ability';
  state.buttons.push({ id: 'attack', x: PANEL_X, y, w: bw, h,
    label: '⚔ ATTACK', sub: u ? 'range ' + u.minR + '-' + effectiveMaxRange(state.map, u) : '',
    disabled: !playerTurn || state.phase === 'dash' || state.phase === 'ability',
    hot: state.phase === 'target' && !state.usingAbility });
  state.buttons.push({ id: 'ability', x: PANEL_X + bw + 8, y, w: bw, h,
    label: '★ ' + (u ? u.ability.name.split(' ')[0].toUpperCase() : 'ABILITY'),
    sub: u ? (u.cooldown > 0 ? 'cooldown ' + u.cooldown : u.ability.name) : '',
    disabled: !playerTurn || !u || u.cooldown > 0 || state.phase === 'dash' ||
      state.phase === 'target' || state.abilityUsed,
    hot: state.phase === 'ability' || (state.phase === 'target' && state.usingAbility) });
  state.buttons.push({ id: inTarget ? 'cancel' : 'wait', x: PANEL_X + (bw + 8) * 2, y, w: bw, h,
    label: inTarget ? '✕ CANCEL' : '⏳ WAIT',
    sub: inTarget ? 'Esc' : 'end activation',
    disabled: !playerTurn });
  state.hintLine = 'Click blue tile to move · hover foe for forecast · Tab cycle · Esc cancel · H help · M mute';
}

// ------------------------------------------------------------- animation -----
function animateMove(unit, path, onDone) {
  if (!path || path.length <= 1) { unit.drawX = unit.x; unit.drawY = unit.y; onDone(); return; }
  state.busy = true;
  state.anim = { kind: 'move', unit, path, seg: 0, t: 0, onDone };
  playSfx('move');
}

function updateAnim(dt) {
  const a = state.anim;
  if (!a) return;
  if (a.kind === 'move') {
    a.t += dt * 4.2; // tiles per second
    while (a.t >= 1 && a.seg < a.path.length - 1) { a.t -= 1; a.seg++; playSfx('step'); }
    const from = a.path[a.seg], to = a.path[Math.min(a.seg + 1, a.path.length - 1)];
    a.unit.drawX = from.x + (to.x - from.x) * Math.min(1, a.t);
    a.unit.drawY = from.y + (to.y - from.y) * Math.min(1, a.t);
    if (to.x !== from.x) a.unit.facing = to.x > from.x ? 1 : -1;
    if (a.seg >= a.path.length - 1) {
      a.unit.x = to.x; a.unit.y = to.y; a.unit.drawX = to.x; a.unit.drawY = to.y;
      state.anim = null; state.busy = false;
      a.onDone();
    }
  }
}

function fireProjectile(fromUnit, tx, ty, color, radius, onImpact) {
  const a = tileCenter(fromUnit.drawX, fromUnit.drawY);
  const b = tileCenter(tx, ty);
  const dist = manhattan(fromUnit.x, fromUnit.y, tx, ty);
  state.projectiles.push({ x1: a.px, y1: a.py - 14, x2: b.px, y2: b.py - 10,
    t: 0, dur: 0.28 + dist * 0.07, arc: 26 + dist * 9, color, r: radius || 4, onImpact });
}

// ---------------------------------------------------------------- combat -----
function applyDamage(attacker, defender, amount) {
  defender.hp = Math.max(0, defender.hp - amount);
  defender.flash = 1;
  if (attacker) {
    attacker.damageDealt += amount;
    if (attacker.team === 'player') state.stats.damageDealt += amount;
  }
  if (defender.team === 'player') state.stats.damageTaken += amount;
  if (defender.hp <= 0) onUnitDeath(defender, attacker);
}

// One strike with full feedback. Calls onDone after any counterattack.
function performStrike(attacker, defender, ability, onDone) {
  state.busy = true;
  attacker.facing = defender.x >= attacker.x ? 1 : -1;
  const dist = manhattan(attacker.x, attacker.y, defender.x, defender.y);
  const ranged = dist > 1;
  const impact = () => {
    const result = rollStrike(state.map, state.units, attacker, defender, { ability }, rng);
    if (!result.hit) {
      floater(defender.x, defender.y, result.reason, '#c9d6e8', 21);
      log(attacker.name + ' attacks ' + defender.name + ' — ' + result.reason, '#c9d6e8');
      playSfx('miss');
    } else {
      applyDamage(attacker, defender, result.damage);
      floater(defender.x, defender.y,
        (result.crit ? 'CRIT ' : '') + '-' + result.damage,
        result.crit ? '#ffd23c' : '#ffffff', result.crit ? 34 : 28);
      burst(defender.x, defender.y, result.crit ? '#ffd23c' : '#ff8a75', result.crit ? 24 : 14, 120);
      log(attacker.name + (ability ? ' uses ' + attacker.ability.name + ' on ' : ' hits ') +
        defender.name + ' for ' + result.damage + (result.crit ? ' (CRITICAL!)' : ''),
        attacker.team === 'player' ? '#f4ead8' : '#ffb3a3');
      playSfx(result.crit ? 'crit' : 'hit');
      if (ability && attacker.ability.name === 'Wither Hex' && defender.hp > 0) {
        defender.withered = 2;
        floater(defender.x, defender.y, 'WITHERED -3 DEF', '#e5a6f5', 19);
      }
    }
    // Counterattack if the defender survived and can reach back.
    const f = result.forecast;
    if (defender.hp > 0 && f.counter && !checkBattleEnd()) {
      schedule(0.6, () => {
        log('↩ ' + defender.name + ' counterattacks!', '#ffb35c');
        performStrikeNoCounter(defender, attacker, () => { state.busy = false; onDone(); });
      });
    } else {
      schedule(0.45, () => { state.busy = false; onDone(); });
    }
  };
  if (ranged) {
    playSfx(attacker.classKey === 'archer' || attacker.classKey === 'skirmisher' ? 'bow' : 'swing');
    fireProjectile(attacker, defender.x, defender.y,
      attacker.classKey === 'mage' || attacker.classKey === 'hexer' ? '#c86fd9' : '#ffe9a8',
      4, impact);
  } else {
    playSfx('swing');
    attacker.lungeT = 1;
    schedule(0.22, impact);
  }
}

function performStrikeNoCounter(attacker, defender, onDone) {
  attacker.facing = defender.x >= attacker.x ? 1 : -1;
  const dist = manhattan(attacker.x, attacker.y, defender.x, defender.y);
  const impact = () => {
    const result = rollStrike(state.map, state.units, attacker, defender,
      { noCounter: true }, rng);
    if (!result.hit) {
      floater(defender.x, defender.y, result.reason, '#c9d6e8', 20);
      log(attacker.name + ' counter — ' + result.reason, '#c9d6e8');
      playSfx('miss');
    } else {
      applyDamage(attacker, defender, result.damage);
      floater(defender.x, defender.y, '-' + result.damage, '#ffb35c', 26);
      burst(defender.x, defender.y, '#ffb35c', 12, 110);
      log(attacker.name + ' counters ' + defender.name + ' for ' + result.damage, '#ffb35c');
      playSfx('hit');
    }
    schedule(0.45, onDone);
  };
  if (dist > 1) fireProjectile(attacker, defender.x, defender.y, '#ffe9a8', 4, impact);
  else { attacker.lungeT = 1; playSfx('swing'); schedule(0.22, impact); }
}

function performFireball(mage, tx, ty, onDone) {
  state.busy = true;
  mage.facing = tx >= mage.x ? 1 : -1;
  playSfx('fire');
  fireProjectile(mage, tx, ty, '#ff8a3c', 9, () => {
    const blast = blastTiles(tx, ty);
    for (const t of blast) burst(t.x, t.y, '#ff8a3c', 16, 140);
    burst(tx, ty, '#ffd23c', 30, 180);
    log('★ ' + mage.name + ' unleashes Fireball!', '#ffb35c');
    const victims = state.units.filter(v => v.hp > 0 &&
      blast.some(t => t.x === v.x && t.y === v.y));
    for (const v of victims) {
      const result = rollStrike(state.map, state.units, mage, v,
        { ability: true, noCounter: true }, rng);
      if (result.hit) {
        applyDamage(mage, v, result.damage);
        floater(v.x, v.y, '-' + result.damage, v.team === 'player' ? '#ff8a75' : '#ffd23c', 27);
        log('  ' + v.name + ' burns for ' + result.damage, '#ffb3a3');
      } else {
        floater(v.x, v.y, result.reason, '#c9d6e8', 19);
      }
    }
    if (!victims.length) log('  The fireball scorches empty ground.', DIMISH);
    schedule(0.65, () => { state.busy = false; onDone(); });
  });
}
const DIMISH = '#c9bda6';

function performHeal(cleric, target, onDone) {
  state.busy = true;
  const amount = Math.min(15, target.maxHp - target.hp);
  target.hp += amount;
  floater(target.x, target.y, '+' + amount + ' HP', '#8fe3a8', 28);
  burst(target.x, target.y, '#8fe3a8', 18, 60);
  log('★ ' + cleric.name + ' mends ' + target.name + ' (+' + amount + ' HP)', '#8fe3a8');
  playSfx('heal');
  schedule(0.6, () => { state.busy = false; onDone(); });
}

function performRoar(boss, onDone) {
  state.busy = true;
  playSfx('roar');
  showBanner('VEX ROARS!');
  burst(boss.x, boss.y, '#ff8a3c', 34, 170);
  log('★ Vex the Ashen roars — cinders everywhere!', '#ffb35c');
  for (const v of alive('player').filter(u => manhattan(u.x, u.y, boss.x, boss.y) === 1)) {
    const dmg = 6 + Math.floor(rng() * 5);
    applyDamage(boss, v, dmg);
    floater(v.x, v.y, '-' + dmg, '#ffb35c', 26);
    log('  ' + v.name + ' is scorched for ' + dmg, '#ffb3a3');
  }
  schedule(0.7, () => { state.busy = false; onDone(); });
}

// ----------------------------------------------------------- player input ----
function enterActionPhase(unit) {
  state.phase = 'action';
  state.usingAbility = false;
  state.phaseHint = unit.name + ' is in position. Attack (red range), unleash ★ ' +
    unit.ability.name + ', or Wait to end her activation.';
  refreshOverlays();
}

function playerMoveTo(node) {
  const unit = state.current;
  const wasDash = state.phase === 'dash';
  state.phase = 'anim'; state.overlays = {}; state.pathPreview = null;
  animateMove(unit, node.path, () => {
    if (wasDash) {
      log(unit.name + ' shadow-dashes into position!', '#ffd9c4');
      enterActionPhase(unit);
    } else enterActionPhase(unit);
  });
}

function useAbilityOnTile(tile) {
  const unit = state.current;
  const kind = unit.ability.kind;
  if (kind === 'aoe') {
    const d = manhattan(unit.x, unit.y, tile.x, tile.y);
    if (d < 2 || d > 4) { playSfx('error'); return; }
    unit.cooldown = unit.ability.cd + 1;
    state.phase = 'anim'; state.overlays = {}; state.forecast = null;
    performFireball(unit, tile.x, tile.y, () => endActivation(unit));
  } else if (kind === 'heal') {
    const target = unitAt(state.units, tile.x, tile.y);
    if (!target || target.team !== 'player' ||
        manhattan(unit.x, unit.y, tile.x, tile.y) > 3) { playSfx('error'); return; }
    unit.cooldown = unit.ability.cd + 1;
    state.phase = 'anim'; state.overlays = {}; state.forecast = null;
    performHeal(unit, target, () => endActivation(unit));
  } else if (kind === 'shot') {
    const target = unitAt(state.units, tile.x, tile.y);
    if (!target || target.team !== 'enemy') { playSfx('error'); return; }
    unit.cooldown = unit.ability.cd + 1;
    state.phase = 'anim'; state.overlays = {}; state.forecast = null;
    performStrike(unit, target, true, () => endActivation(unit));
  }
}

function startAbility() {
  const unit = state.current;
  if (unit.cooldown > 0 || state.abilityUsed) { playSfx('error'); return; }
  playSfx('select');
  if (unit.ability.kind === 'self') {           // Knight Guard Stance
    unit.cooldown = unit.ability.cd + 1;
    unit.guarding = true;
    floater(unit.x, unit.y, 'GUARD STANCE +4 DEF', '#9fd0ff', 21);
    burst(unit.x, unit.y, '#57b6ff', 16, 70);
    log('★ ' + unit.name + ' takes Guard Stance (+4 DEF)', '#9fd0ff');
    playSfx('guard');
    state.busy = true;
    schedule(0.55, () => { state.busy = false; endActivation(unit); });
    state.phase = 'anim'; state.overlays = {};
    return;
  }
  if (unit.ability.kind === 'dash') {           // Rogue Shadow Dash
    unit.cooldown = unit.ability.cd + 1;
    state.abilityUsed = true;
    state.phase = 'dash';
    state.reachable = reachableTiles(state.map, unit, state.units, 3);
    state.phaseHint = 'Shadow Dash! Click a blue tile to slip up to 3 more tiles — ' +
      'then Pip can still attack. Backstab needs an ally beside his target.';
    refreshOverlays();
    return;
  }
  state.phase = 'ability';
  state.usingAbility = true;
  state.phaseHint = '★ ' + unit.ability.name + ': ' + unit.ability.desc +
    ' Hover to preview, click to unleash, Esc to cancel.';
  refreshOverlays();
}

function handleBoardClick(tile) {
  const unit = state.current;
  if (!unit || unit.team !== 'player' || state.busy) return;
  state.cursor = tile;
  if (state.phase === 'move' || state.phase === 'dash') {
    const node = state.reachable.get(tileKey(tile.x, tile.y));
    if (node) { playSfx('select'); playerMoveTo(node); }
    else playSfx('error');
  } else if (state.phase === 'action') {
    const target = unitAt(state.units, tile.x, tile.y);
    if (target && target.team === 'enemy' &&
        manhattan(unit.x, unit.y, tile.x, tile.y) >= unit.minR &&
        manhattan(unit.x, unit.y, tile.x, tile.y) <= effectiveMaxRange(state.map, unit)) {
      state.phase = 'anim'; state.overlays = {}; state.forecast = null;
      performStrike(unit, target, false, () => endActivation(unit));
    } else playSfx('error');
  } else if (state.phase === 'target') {
    const target = unitAt(state.units, tile.x, tile.y);
    if (target && target.team === 'enemy') {
      state.phase = 'anim'; state.overlays = {}; state.forecast = null;
      performStrike(unit, target, state.usingAbility, () => endActivation(unit));
    } else playSfx('error');
  } else if (state.phase === 'ability') {
    useAbilityOnTile(tile);
  }
  refreshButtons();
}

function handleButton(id) {
  startMusic();
  if (id.startsWith('map')) {
    state.mapIndex = Number(id.slice(3));
    state.map = MAPS[state.mapIndex];
    state.units = buildRoster(state.map);
    state.turnOrder = sortTurnOrder(state.units);
    playSfx('select');
    return;
  }
  if (id === 'play') { playSfx('turn'); newBattle(state.mapIndex); return; }
  if (id === 'help') { state.help = true; return; }
  if (id === 'next') { newBattle(state.mapIndex + 1); return; }
  if (id === 'retry') { newBattle(state.mapIndex); return; }
  if (id === 'title') {
    state.screen = 'title';
    state.units = buildRoster(state.map);
    state.turnOrder = sortTurnOrder(state.units);
    return;
  }
  const unit = state.current;
  if (!unit || unit.team !== 'player' || state.busy) return;
  if ((id === 'attack' || id === 'ability') && state.phase === 'move') {
    enterActionPhase(unit); // attacking without moving first is allowed
  }
  if (id === 'attack' && state.phase === 'action') {
    state.phase = 'target'; state.usingAbility = false;
    state.phaseHint = 'Choose a target in the red range. Hover shows the full forecast.';
    playSfx('select'); refreshOverlays();
  } else if (id === 'ability' && state.phase === 'action') {
    startAbility();
  } else if (id === 'cancel') {
    enterActionPhase(unit); playSfx('select');
  } else if (id === 'wait' && (state.phase === 'action' || state.phase === 'move')) {
    log(unit.name + ' waits, watching the field.', DIMISH);
    endActivation(unit);
  }
  refreshButtons();
}

// -------------------------------------------------------------- enemy turn ---
function runEnemyTurn(unit) {
  if (unit.hp <= 0 || state.screen !== 'battle') { state.busy = false; return; }
  const plan = chooseEnemyAction(state, unit);
  const finish = () => endActivation(unit);
  const act = () => {
    if (checkBattleEnd()) return;
    if (plan.ability && unit.classKey === 'boss') {
      unit.cooldown = unit.ability.cd + 1;
      performRoar(unit, finish);
    } else if (plan.ability && unit.ability.kind === 'aoe' && plan.aoeTile) {
      unit.cooldown = unit.ability.cd + 1;
      performFireball(unit, plan.aoeTile.x, plan.aoeTile.y, finish);
    } else if (plan.target && plan.target.hp > 0) {
      if (plan.ability) unit.cooldown = unit.ability.cd + 1;
      performStrike(unit, plan.target, plan.ability, finish);
    } else {
      log(unit.name + ' repositions, hunting for an opening.', DIMISH);
      schedule(0.35, finish);
    }
  };
  if (plan.path && plan.path.length > 1) {
    animateMove(unit, plan.path, () => schedule(0.25, act));
  } else schedule(0.3, act);
}

// -------------------------------------------------------- staged screenshots -
function placeUnit(unit, x, y, hp) {
  unit.x = x; unit.y = y; unit.drawX = x; unit.drawY = y;
  if (hp !== undefined) unit.hp = hp;
}
function byClass(cls, team) {
  return state.units.find(u => u.classKey === cls && (!team || u.team === team));
}
function setupShot(name) {
  rng = mulberry32(20261213);
  state.shotMode = name;
  newBattle(0);
  state.timers = []; state.busy = false;
  const knight = byClass('knight'), archer = byClass('archer'), mage = byClass('mage');
  const cleric = byClass('cleric'), rogue = byClass('rogue');
  const enemies = state.units.filter(u => u.team === 'enemy');
  const [brute, skirm, hexer, marauder, skirm2, brute2, hexer2] = enemies;

  if (name === 'title') {
    state.screen = 'title'; state.mapIndex = 0;
    state.units = buildRoster(state.map);
    state.turnOrder = sortTurnOrder(state.units);
    return;
  }
  if (name === 'cover') {
    state.round = 3;
    placeUnit(knight, 5, 3, 27);            // holding the bridge
    placeUnit(archer, 2, 3, 22);            // on Banner Hill
    placeUnit(mage, 4, 5, 15);
    placeUnit(cleric, 3, 4, 24);
    placeUnit(rogue, 6, 5, 19);
    placeUnit(brute, 7, 3, 29);
    placeUnit(skirm, 7, 4, 20);
    placeUnit(hexer, 8, 2, 19);
    placeUnit(marauder, 8, 5, 21);
    placeUnit(skirm2, 9, 6, 14);
    placeUnit(brute2, 10, 4, 36);
    placeUnit(hexer2, 10, 7, 19);
    state.turnOrder = [archer, skirm, rogue, hexer, mage, marauder, cleric,
                       brute, knight, skirm2, brute2, hexer2];
    state.log = [];
    log('— Round 3 —', '#ffb35c');
    log('Ser Branna holds the bridge (+Guard Aura)', '#9fd0ff');
    log('Pip backstabs the skirmisher for 14!', '#f4ead8');
    log('▶ Wren activates (SPD 8)', '#9fd0ff');
    state.current = archer; state.cardUnit = archer; state.turnIndex = 0;
    state.phase = 'move'; state.abilityUsed = false;
    state.reachable = reachableTiles(state.map, archer, state.units);
    state.hover = { x: 7, y: 3 }; state.cursor = { x: 7, y: 3 };
    state.phaseHint = 'Wren on Banner Hill: blue = move range, red = bow range 2-5. ' +
      'Forecast vs the Brute is open — hill ATK, no cover, no counter.';
    refreshOverlays();
    return;
  }
  if (name === 'ability') {
    state.round = 4;
    placeUnit(knight, 4, 3, 24);
    placeUnit(archer, 2, 2, 18);
    placeUnit(mage, 4, 4, 15);
    placeUnit(cleric, 3, 5, 24);
    placeUnit(rogue, 5, 6, 19);
    placeUnit(brute, 7, 3, 18);
    placeUnit(skirm, 7, 4, 12);
    placeUnit(hexer, 9, 2, 19);
    placeUnit(marauder, 8, 4, 16);
    placeUnit(skirm2, 7, 5, 20);
    placeUnit(brute2, 10, 4, 36);
    placeUnit(hexer2, 10, 7, 19);
    state.turnOrder = [mage, skirm, rogue, hexer, archer, marauder, cleric,
                       brute, knight, skirm2, brute2, hexer2];
    state.log = [];
    log('— Round 4 —', '#ffb35c');
    log('Raiders bunch up beyond the bridge…', '#f4ead8');
    log('▶ Cindrel activates — Fireball ready!', '#9fd0ff');
    state.current = mage; state.cardUnit = mage; state.turnIndex = 0;
    state.phase = 'ability'; state.usingAbility = true; state.abilityUsed = false;
    state.hover = { x: 7, y: 4 }; state.cursor = { x: 7, y: 4 };
    state.phaseHint = '★ Fireball: the blast cross catches four raiders. ' +
      'Check the forecast — allies in the fire burn too.';
    refreshOverlays();
    return;
  }
  if (name === 'victory') {
    state.round = 6;
    placeUnit(knight, 7, 3, 19); placeUnit(archer, 6, 2, 14);
    placeUnit(mage, 6, 5, 9); placeUnit(cleric, 7, 4, 21);
    placeUnit(rogue, 8, 5, 16);
    for (const e of enemies) { e.hp = 0; e.deathT = 0; }
    mage.damageDealt = 58; mage.kills = 3;
    rogue.damageDealt = 44; rogue.kills = 2;
    archer.damageDealt = 39; archer.kills = 1;
    knight.damageDealt = 31; knight.kills = 1;
    state.stats = { kills: 7, damageDealt: 186, damageTaken: 63, enemyTotal: 7, mvp: mage };
    state.screen = 'victory'; state.phase = 'over';
    state.current = mage; state.cardUnit = mage;
    state.overlays = {}; state.forecast = null;
    state.log = [{ str: '☠ The last raider has fallen!', color: '#8fe3a8' },
                 { str: 'Victory! The banner still flies.', color: '#8fe3a8' }];
    return;
  }
}

// ------------------------------------------------------------------- input ---
function canvasPos(event) {
  const rect = canvas.getBoundingClientRect();
  return { x: (event.clientX - rect.left) * (W / rect.width),
           y: (event.clientY - rect.top) * (H / rect.height) };
}
canvas.addEventListener('mousemove', (event) => {
  const p = canvasPos(event);
  const tile = pixelToTile(p.x, p.y);
  state.hover = tile;
  if (tile) {
    state.cursor = tile;
    const u = unitAt(state.units, tile.x, tile.y);
    state.cardUnit = u || state.current;
  }
  refreshOverlays();
});
canvas.addEventListener('click', (event) => {
  startMusic();
  const p = canvasPos(event);
  if (state.help) { state.help = false; return; }
  refreshButtons();
  for (const b of [...state.titleButtons, ...state.buttons]) {
    if (!b.disabled && p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h) {
      handleButton(b.id); return;
    }
  }
  const tile = pixelToTile(p.x, p.y);
  if (tile && state.screen === 'battle') handleBoardClick(tile);
});

window.addEventListener('keydown', (event) => {
  const key = event.key.toLowerCase();
  if (key === 'm') { state.muted = toggleMute(); return; }
  if (key === 'h') { state.help = !state.help; return; }
  if (state.help && (key === 'escape' || key === 'enter')) { state.help = false; return; }
  startMusic();
  if (state.screen === 'title') {
    if (key === 'enter' || key === ' ') newBattle(state.mapIndex);
    if (key === 'arrowleft' || key === 'a') handleButton('map' + Math.max(0, state.mapIndex - 1));
    if (key === 'arrowright' || key === 'd') handleButton('map' + Math.min(MAPS.length - 1, state.mapIndex + 1));
    return;
  }
  if (state.screen === 'victory' || state.screen === 'defeat') {
    if (key === 'enter') handleButton(state.screen === 'victory' && state.mapIndex < 2 ? 'next' : 'retry');
    if (key === 'escape') handleButton('title');
    return;
  }
  const moves = { arrowup: [0,-1], w: [0,-1], arrowdown: [0,1], s: [0,1],
                  arrowleft: [-1,0], a: [-1,0], arrowright: [1,0], d: [1,0] };
  if (moves[key]) {
    event.preventDefault();
    const [dx, dy] = moves[key];
    state.cursor = { x: Math.max(0, Math.min(COLS - 1, state.cursor.x + dx)),
                     y: Math.max(0, Math.min(ROWS - 1, state.cursor.y + dy)) };
    state.hover = state.cursor;
    const u = unitAt(state.units, state.cursor.x, state.cursor.y);
    state.cardUnit = u || state.current;
    refreshOverlays();
  } else if (key === 'enter' || key === ' ') {
    event.preventDefault();
    if (state.phase === 'action') {
      const target = unitAt(state.units, state.cursor.x, state.cursor.y);
      if (!target || target.team !== 'enemy') {
        // Enter on empty ground in action phase = Wait is too easy to fat-finger;
        // instead cycle focus to the nearest foe.
        cycleTargets(); return;
      }
    }
    handleBoardClick({ ...state.cursor });
  } else if (key === 'escape') {
    if (state.phase === 'target' || state.phase === 'ability') enterActionPhase(state.current);
  } else if (key === 'tab') {
    event.preventDefault(); cycleTargets();
  } else if (key === '1') handleButton('attack');
  else if (key === '2') handleButton('ability');
  else if (key === '3') handleButton(state.phase === 'target' || state.phase === 'ability' ? 'cancel' : 'wait');
});

function cycleTargets() {
  const u = state.current;
  if (!u || u.team !== 'player') return;
  const foes = alive('enemy').sort((a, b) =>
    manhattan(u.x, u.y, a.x, a.y) - manhattan(u.x, u.y, b.x, b.y));
  if (!foes.length) return;
  const idx = foes.findIndex(f => f.x === state.cursor.x && f.y === state.cursor.y);
  const next = foes[(idx + 1) % foes.length];
  state.cursor = { x: next.x, y: next.y };
  state.hover = state.cursor;
  state.cardUnit = next;
  playSfx('select');
  refreshOverlays();
}

// -------------------------------------------------------------------- loop ---
let lastTime = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;
  const nowSec = now / 1000;
  const due = state.timers.filter(t => t.at <= nowSec);
  state.timers = state.timers.filter(t => t.at > nowSec);
  for (const t of due) t.fn();
  updateAnim(dt);
  for (const p of state.projectiles) {
    p.t += dt / p.dur;
    if (p.t >= 1 && !p.done) { p.done = true; p.onImpact(); }
  }
  state.projectiles = state.projectiles.filter(p => !p.done);
  for (const f of state.floaters) { f.y -= dt * 34; f.life -= dt; }
  state.floaters = state.floaters.filter(f => f.life > 0);
  for (const p of state.particles) {
    p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 190 * dt; p.life -= dt;
  }
  state.particles = state.particles.filter(p => p.life > 0);
  for (const u of state.units) {
    if (u.flash > 0) u.flash = Math.max(0, u.flash - dt * 3.2);
    if (u.lungeT > 0) u.lungeT = Math.max(0, u.lungeT - dt * 3.4);
    if (u.hp <= 0 && u.deathT > 0) u.deathT = Math.max(0, u.deathT - dt * 0.9);
  }
  if (state.bannerT > 0) state.bannerT -= dt;
  state.muted = isMuted();
  refreshButtons();
  drawGame(ctx, state, now);
  requestAnimationFrame(frame);
}

// -------------------------------------------------------------------- boot ---
const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
state.units = buildRoster(state.map);
state.turnOrder = sortTurnOrder(state.units);
state.stats = { kills: 0, damageDealt: 0, damageTaken: 0, enemyTotal: 7, mvp: null };
if (shot && ['cover', 'title', 'ability', 'victory'].includes(shot)) {
  setupShot(shot);
} else {
  state.screen = 'title';
}
refreshButtons();
requestAnimationFrame(frame);

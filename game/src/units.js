// units.js — class definitions, roster creation and combat math for Cinder Banner.
// One job: who the units are and what happens when they hit each other.

import { terrainAt, manhattan } from './board.js';

// Player classes first, then the enemy kinds. `glyph` is the badge letter drawn
// on the sprite; `silhouette` tells render.js which body shape to draw.
export const CLASSES = {
  knight: { label: 'Knight', name: 'Ser Branna', glyph: 'K', silhouette: 'knight',
    hp: 34, move: 4, minR: 1, maxR: 1, atk: 11, def: 6, spd: 5, hit: 90, crit: 5,
    color: '#4f83cc', accent: '#d9e6f7', skin: '#e8b48c',
    blurb: 'Shield of the banner. Adjacent allies take -2 damage (Guard Aura).',
    ability: { name: 'Guard Stance', cd: 3, kind: 'self',
      desc: '+4 defense until her next activation. Hold the bridge alone.' } },
  archer: { label: 'Archer', name: 'Wren', glyph: 'A', silhouette: 'archer',
    hp: 22, move: 5, minR: 2, maxR: 4, atk: 10, def: 2, spd: 8, hit: 88, crit: 15,
    color: '#3f9e63', accent: '#cdeeda', skin: '#c98a5e',
    blurb: 'Range 2-4, cannot shoot adjacent. Hills extend her reach.',
    ability: { name: 'Deadeye', cd: 3, kind: 'shot',
      desc: 'Range 2-5, +25% hit, +5 damage, ignores forest/fort cover.' } },
  mage: { label: 'Mage', name: 'Cindrel', glyph: 'M', silhouette: 'mage',
    hp: 18, move: 4, minR: 2, maxR: 3, atk: 12, def: 1, spd: 6, hit: 85, crit: 10,
    color: '#8a5fc0', accent: '#e7dbff', skin: '#f0c8a0',
    blurb: 'Fragile artillery. Her fireball reshapes crowded fights.',
    ability: { name: 'Fireball', cd: 3, kind: 'aoe',
      desc: 'Range 2-4 blast (cross shape). Hits everyone in the fire — even allies.' } },
  cleric: { label: 'Cleric', name: 'Brother Ansel', glyph: 'C', silhouette: 'cleric',
    hp: 24, move: 4, minR: 1, maxR: 2, atk: 8, def: 3, spd: 6, hit: 90, crit: 5,
    color: '#e0b64c', accent: '#fff3cf', skin: '#8a5a3b',
    blurb: 'Smite at range 1-2, and the only hands that can mend.',
    ability: { name: 'Mend', cd: 2, kind: 'heal',
      desc: 'Heal an ally in range 0-3 for 15 HP.' } },
  rogue: { label: 'Rogue', name: 'Pip', glyph: 'R', silhouette: 'rogue',
    hp: 23, move: 6, minR: 1, maxR: 1, atk: 10, def: 2, spd: 10, hit: 92, crit: 20,
    color: '#d1603d', accent: '#ffd9c4', skin: '#e8b48c',
    blurb: 'Fastest blade. +5 damage when an ally also threatens his target.',
    ability: { name: 'Shadow Dash', cd: 2, kind: 'dash',
      desc: 'Move up to 3 extra tiles, then still attack.' } },
  brute: { label: 'Brute', name: 'Brute', glyph: 'B', silhouette: 'brute',
    hp: 36, move: 4, minR: 1, maxR: 1, atk: 12, def: 4, spd: 4, hit: 82, crit: 5,
    color: '#9c4a3c', accent: '#e8b09a', skin: '#b07a52',
    blurb: 'A wall of muscle with a maul.',
    ability: { name: 'Maul Slam', cd: 3, kind: 'shot',
      desc: 'Adjacent slam: +6 damage, shaky aim.' } },
  skirmisher: { label: 'Skirmisher', name: 'Skirmisher', glyph: 'S', silhouette: 'skirmisher',
    hp: 20, move: 6, minR: 1, maxR: 2, atk: 8, def: 2, spd: 9, hit: 88, crit: 12,
    color: '#b0512f', accent: '#f2c49b', skin: '#c98a5e',
    blurb: 'Darts in, throws, darts away.',
    ability: { name: 'Knife Fan', cd: 3, kind: 'shot',
      desc: 'Range 1-2, +4 damage.' } },
  hexer: { label: 'Hexer', name: 'Hexer', glyph: 'H', silhouette: 'hexer',
    hp: 19, move: 4, minR: 2, maxR: 3, atk: 11, def: 1, spd: 6, hit: 86, crit: 8,
    color: '#7a3b5e', accent: '#e5b8d4', skin: '#d9a37e',
    blurb: 'Curses from the back line.',
    ability: { name: 'Wither Hex', cd: 3, kind: 'shot',
      desc: 'Range 2-4, -3 damage but strips 3 defense for a round.' } },
  marauder: { label: 'Marauder', name: 'Marauder', glyph: 'X', silhouette: 'marauder',
    hp: 27, move: 5, minR: 1, maxR: 1, atk: 11, def: 3, spd: 7, hit: 87, crit: 10,
    color: '#a33b3b', accent: '#eec2b0', skin: '#8a5a3b',
    blurb: 'Raider captain material: quick and cruel.',
    ability: { name: 'Reckless Cut', cd: 3, kind: 'shot',
      desc: 'Adjacent, +5 damage, -10% hit.' } },
  boss: { label: 'Warlord', name: 'Vex the Ashen', glyph: 'V', silhouette: 'boss',
    hp: 52, move: 5, minR: 1, maxR: 2, atk: 14, def: 5, spd: 7, hit: 88, crit: 12,
    color: '#5e2b3a', accent: '#ffb35c', skin: '#c98a5e',
    blurb: 'The Ashen Warlord. His roar scorches everyone nearby.',
    ability: { name: 'War Roar', cd: 3, kind: 'roar',
      desc: 'Burns all adjacent enemies and steels his guard.' } },
};

let nextId = 1;
export function createUnit(classKey, team, x, y) {
  const c = CLASSES[classKey];
  return {
    id: nextId++, classKey, team, x, y,
    name: c.name, label: c.label, glyph: c.glyph, silhouette: c.silhouette,
    color: c.color, accent: c.accent, skin: c.skin, blurb: c.blurb,
    maxHp: c.hp, hp: c.hp, move: c.move, minR: c.minR, maxR: c.maxR,
    atk: c.atk, def: c.def, spd: c.spd, hit: c.hit, crit: c.crit,
    ability: c.ability, cooldown: 0,
    acted: false, guarding: false, withered: 0,
    kills: 0, damageDealt: 0, facing: team === 'player' ? 1 : -1,
    drawX: x, drawY: y, flash: 0, deathT: 0,
  };
}

export function buildRoster(map) {
  nextId = 1;
  const units = [];
  for (const [cls, x, y] of map.players) units.push(createUnit(cls, 'player', x, y));
  for (const [cls, x, y] of map.enemies) units.push(createUnit(cls, 'enemy', x, y));
  return units;
}

// Effective max range, including the hill bonus for ranged units.
export function effectiveMaxRange(map, unit) {
  const bonus = unit.maxR > 1 ? terrainAt(map, unit.x, unit.y).range : 0;
  return unit.maxR + bonus;
}
export function inWeaponRange(map, attacker, tx, ty) {
  const d = manhattan(attacker.x, attacker.y, tx, ty);
  return d >= attacker.minR && d <= effectiveMaxRange(map, attacker);
}

// Is a friendly knight standing next to this unit (Guard Aura)?
export function guardAuraFrom(units, unit) {
  if (unit.classKey === 'knight') return null;
  return units.find(u => u.hp > 0 && u.team === unit.team && u.classKey === 'knight' &&
    manhattan(u.x, u.y, unit.x, unit.y) === 1) || null;
}

// Rogue flank: an ally (not the rogue) adjacent to the target.
export function isFlanking(units, attacker, defender) {
  return units.some(u => u.hp > 0 && u !== attacker && u.team === attacker.team &&
    manhattan(u.x, u.y, defender.x, defender.y) === 1);
}

// The full damage forecast shown before committing to an attack. `opts` may set
// { ability: true } for the attacker's special, or { fromX, fromY } to preview
// from a hypothetical tile. Returns numbers plus human-readable reasons, so the
// player always learns *why* a shot is good or bad.
export function forecastAttack(map, units, attacker, defender, opts) {
  const o = opts || {};
  const fromX = o.fromX === undefined ? attacker.x : o.fromX;
  const fromY = o.fromY === undefined ? attacker.y : o.fromY;
  const atkTerr = terrainAt(map, fromX, fromY);
  const defTerr = terrainAt(map, defender.x, defender.y);
  const notes = [];
  let hit = attacker.hit;
  let power = attacker.atk + atkTerr.atk;
  if (atkTerr.atk) notes.push(atkTerr.name + ' +' + atkTerr.atk + ' ATK');
  let ignoreCover = false;
  if (o.ability) {
    const kind = attacker.ability.name;
    if (kind === 'Deadeye') { hit += 25; power += 5; ignoreCover = true; notes.push('Deadeye: ignores cover'); }
    if (kind === 'Fireball') { power += 2; notes.push('Fireball blast'); }
    if (kind === 'Maul Slam') { power += 6; hit -= 8; notes.push('Maul Slam +6 DMG'); }
    if (kind === 'Knife Fan') { power += 4; notes.push('Knife Fan +4 DMG'); }
    if (kind === 'Wither Hex') { power -= 3; notes.push('Wither: -3 DEF after'); }
    if (kind === 'Reckless Cut') { power += 5; hit -= 10; notes.push('Reckless Cut +5 DMG'); }
  }
  if (!ignoreCover && defTerr.evade) {
    hit -= defTerr.evade;
    notes.push(defTerr.name + ' cover ' + (defTerr.evade > 0 ? '-' : '+') +
      Math.abs(defTerr.evade) + '% hit');
  }
  if (attacker.classKey === 'rogue' && isFlanking(units, attacker, defender)) {
    power += 5; notes.push('Flanked target: +5 DMG (backstab)');
  }
  let defense = defender.def + defTerr.def - (defender.withered > 0 ? 3 : 0);
  if (defTerr.def) notes.push(defTerr.name + ' +' + defTerr.def + ' DEF');
  if (defender.guarding) { defense += 4; notes.push('Guard Stance +4 DEF'); }
  const aura = guardAuraFrom(units, defender);
  if (aura) { defense += 2; notes.push('Guard Aura (' + aura.name + ') -2 DMG'); }
  if (defender.withered > 0) notes.push('Withered -3 DEF');
  const base = Math.max(1, power - defense);
  const dmgMin = Math.max(1, base - 2), dmgMax = base + 2;
  hit = Math.max(5, Math.min(100, hit));
  // Counterattack: defender strikes back if the attacker is inside its range
  // and the defender survives. AoE and deadeye-from-far often avoid it.
  let counter = null;
  const dist = manhattan(fromX, fromY, defender.x, defender.y);
  const defMax = effectiveMaxRange(map, defender);
  if (!o.noCounter && dist >= defender.minR && dist <= defMax) {
    const cPower = defender.atk + defTerr.atk;
    let cDef = attacker.def + atkTerr.def + (attacker.guarding ? 4 : 0);
    if (guardAuraFrom(units, attacker)) cDef += 2;
    const cBase = Math.max(1, cPower - cDef);
    counter = {
      hit: Math.max(5, Math.min(100, defender.hit - atkTerr.evade)),
      dmgMin: Math.max(1, cBase - 2), dmgMax: cBase + 2,
    };
  }
  return { hit, dmgMin, dmgMax, crit: attacker.crit, notes, counter,
           lethal: dmgMin >= defender.hp, maybeLethal: dmgMax >= defender.hp };
}

// Roll one strike. rng is a function returning [0,1). Returns the outcome with
// a reason string for misses, so feedback can explain the cover that saved them.
export function rollStrike(map, units, attacker, defender, opts, rng) {
  const f = forecastAttack(map, units, attacker, defender, opts);
  const roll = rng() * 100;
  if (roll >= f.hit) {
    const coverNote = f.notes.find(n => n.includes('cover'));
    return { hit: false, damage: 0, crit: false, forecast: f,
             reason: coverNote ? 'Missed — ' + coverNote.split(' cover')[0].toLowerCase() + ' cover!'
                               : 'Missed!' };
  }
  const crit = rng() * 100 < f.crit;
  let damage = f.dmgMin + Math.floor(rng() * (f.dmgMax - f.dmgMin + 1));
  if (crit) damage = Math.round(damage * 1.6);
  return { hit: true, damage, crit, forecast: f, reason: crit ? 'CRITICAL!' : '' };
}

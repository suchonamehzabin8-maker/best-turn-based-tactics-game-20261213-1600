// ai.js — enemy decision-making for Cinder Banner.
// One job: given the battle state and one enemy unit, choose where it moves
// and what it does there. It scores every reachable tile against every target
// it could hit from that tile, so positioning, cover and finishing blows all
// fall out of one honest evaluation instead of a pile of special cases.

import { reachableTiles, terrainAt, manhattan, blastTiles, tileKey } from './board.js';
import { forecastAttack, effectiveMaxRange } from './units.js';

// How dangerous is it to stand on (x,y)? Sums the expected damage every living
// player could deal to this unit from where they currently stand (a rough but
// effective threat map), plus hazard damage for ember vents.
function dangerAt(state, unit, x, y) {
  const ghost = { ...unit, x, y };
  let danger = 0;
  for (const foe of state.units) {
    if (foe.hp <= 0 || foe.team === unit.team) continue;
    const d = manhattan(foe.x, foe.y, x, y);
    const reach = foe.move + effectiveMaxRange(state.map, foe);
    if (d <= reach) {
      const f = forecastAttack(state.map, state.units, foe, ghost, { noCounter: true });
      const expected = (f.hit / 100) * (f.dmgMin + f.dmgMax) / 2;
      danger += expected * (d <= effectiveMaxRange(state.map, foe) ? 1 : 0.55);
    }
  }
  const terr = terrainAt(state.map, x, y);
  if (terr.hazard) danger += terr.hazard * 1.6; // don't cook yourself for fun
  return danger;
}

// Score one candidate: move to `dest`, optionally strike `target`
// (ability=true uses the special). Higher is better.
function scoreCandidate(state, unit, dest, target, ability) {
  const terr = terrainAt(state.map, dest.x, dest.y);
  let score = terr.def * 1.4 + terr.evade * 0.06 + terr.atk * 1.2;
  score -= dangerAt(state, unit, dest.x, dest.y) * (unit.hp < unit.maxHp * 0.35 ? 0.85 : 0.45);
  if (target) {
    const f = forecastAttack(state.map, state.units, unit, target,
      { ability, fromX: dest.x, fromY: dest.y });
    const expected = (f.hit / 100) * (f.dmgMin + f.dmgMax) / 2;
    score += expected * 2.1;
    if (f.lethal) score += 26;                       // secure the kill
    else if (f.maybeLethal) score += 11;
    score += (1 - target.hp / target.maxHp) * 7;     // focus the wounded
    if (target.classKey === 'cleric') score += 4;    // kill the healer
    if (target.classKey === 'mage') score += 3;
    if (f.counter) {
      const counterExpected = (f.counter.hit / 100) * (f.counter.dmgMin + f.counter.dmgMax) / 2;
      score -= counterExpected * 1.1;
      if (counterExpected >= unit.hp) score -= 18;   // not suicidal
    }
    if (ability) score += 2;                          // specials are for using
  } else {
    // No target in reach: advance toward the nearest foe, preferring to end
    // just outside their comfortable strike range when hurt.
    let nearest = 99;
    for (const foe of state.units) {
      if (foe.hp <= 0 || foe.team === unit.team) continue;
      nearest = Math.min(nearest, manhattan(dest.x, dest.y, foe.x, foe.y));
    }
    score -= nearest * 2.4;
    if (unit.classKey === 'boss') score -= nearest * 1.6; // Vex does not wait
  }
  return score;
}

function weaponRangeFor(unit, ability) {
  if (ability) {
    switch (unit.ability.name) {
      case 'Deadeye': return [2, 5];
      case 'Fireball': return [2, 4];
      case 'Wither Hex': return [2, 4];
      case 'Knife Fan': return [1, 2];
      case 'Maul Slam': case 'Reckless Cut': return [1, 1];
      default: return [unit.minR, unit.maxR];
    }
  }
  return [unit.minR, unit.maxR];
}

// Main entry: returns { dest:{x,y}, path, target|null, ability:bool, aoeTile? }.
export function chooseEnemyAction(state, unit) {
  const reach = reachableTiles(state.map, unit, state.units);
  const foes = state.units.filter(u => u.hp > 0 && u.team !== unit.team);
  const canAbility = unit.cooldown <= 0;
  let best = null;

  const consider = (dest, target, ability, aoeTile) => {
    const score = scoreCandidate(state, unit, dest, target, ability) +
      (aoeTile ? aoeTile.bonus : 0);
    if (!best || score > best.score) {
      best = { dest: { x: dest.x, y: dest.y }, path: dest.path, target, ability,
               aoeTile: aoeTile ? { x: aoeTile.x, y: aoeTile.y } : null, score };
    }
  };

  for (const dest of reach.values()) {
    // Boss roar: worth it when two or more heroes crowd him.
    if (unit.classKey === 'boss' && canAbility) {
      const adjacent = foes.filter(f => manhattan(dest.x, dest.y, f.x, f.y) === 1);
      if (adjacent.length >= 2) {
        consider(dest, adjacent[0], true, { x: dest.x, y: dest.y, bonus: adjacent.length * 9 });
      }
    }
    for (const foe of foes) {
      const d = manhattan(dest.x, dest.y, foe.x, foe.y);
      const [minR, maxR] = weaponRangeFor(unit, false);
      const hillBonus = unit.maxR > 1 ? terrainAt(state.map, dest.x, dest.y).range : 0;
      if (d >= minR && d <= maxR + hillBonus) consider(dest, foe, false, null);
      if (canAbility && unit.ability.kind === 'shot') {
        const [aMin, aMax] = weaponRangeFor(unit, true);
        if (d >= aMin && d <= aMax + hillBonus) consider(dest, foe, true, null);
      }
      // Mage-style blast (enemy hexers don't have it, but the code stays general).
      if (canAbility && unit.ability.kind === 'aoe' && d >= 2 && d <= 4) {
        const blast = blastTiles(foe.x, foe.y);
        const caught = foes.filter(f => blast.some(t => t.x === f.x && t.y === f.y)).length;
        const friendly = state.units.filter(u => u.hp > 0 && u.team === unit.team &&
          blast.some(t => t.x === u.x && t.y === u.y)).length;
        if (caught >= 1 && friendly === 0) {
          consider(dest, foe, true, { x: foe.x, y: foe.y, bonus: (caught - 1) * 14 });
        }
      }
    }
    consider(dest, null, false, null); // pure repositioning is always an option
  }

  if (!best) {
    const here = reach.get(tileKey(unit.x, unit.y));
    best = { dest: { x: unit.x, y: unit.y }, path: here ? here.path : [{ x: unit.x, y: unit.y }],
             target: null, ability: false, aoeTile: null, score: 0 };
  }
  return best;
}

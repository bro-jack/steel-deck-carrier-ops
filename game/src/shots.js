// STEEL DECK — Carrier Ops. Screenshot scenes behind ?shot=cover|ring|landing|win.
// Each one plays the real rules forward from a fresh sortie with the autopilot,
// so the frame is what a real sortie looks like and the same seed always gives
// the same frame. The caller freezes the sim after this and renders one frame.
import { STEP } from './config.js';
import { stepJet, PHASE, startCatapult } from './jet.js';
import { makePilot } from './pilot.js';
import { carrierAt } from './sea.js';

const MAX_STEPS = 60 * 600; // 10 simulated minutes at most

function runUntil(game, cond) {
  const pilot = makePilot();
  let steps = 0;
  while (steps < MAX_STEPS) {
    const ctl = pilot(game.jet, game.rings, game.jet.time);
    const ev = stepJet(game.jet, ctl, game.rings, STEP);
    steps += 1;
    if (cond(game.jet, ev)) return { steps, event: ev };
    if (game.jet.phase === PHASE.CRASHED || game.jet.phase === PHASE.TRAPPED || game.jet.phase === PHASE.TIMEOUT) {
      return { steps, event: ev };
    }
  }
  return { steps, event: 'timeout' };
}

// Stage `game` (jet + rings) to the named scene and return which screen to show.
export function stageShot(name, game) {
  startCatapult(game.jet);
  if (name === 'ring') {
    // Fly until the jet is about to cross ring 3 over the open sea — the frame
    // catches the jet inside the glow with the dawn glittering on the water.
    const target = game.rings[2] || game.rings[game.rings.length - 1];
    runUntil(game, (j) => {
      const d = Math.hypot(target.x - j.x, target.y - j.y, target.z - j.z);
      return d < 70;
    });
    return { screen: 'play', note: `ring ${target.index + 1}` };
  }
  if (name === 'landing') {
    // Fly the whole course, freeze on final approach: the carrier fills the
    // frame, wires and island ahead, the wake astern, meatball on the HUD.
    runUntil(game, (j) => {
      if (j.phase !== PHASE.APPROACH) return false;
      const c = carrierAt(j.time);
      const d = Math.hypot(j.x - c.x, j.z - (c.z + 16));
      return d < 170 && d > 120 && j.y < 34;
    });
    return { screen: 'play', note: 'final approach' };
  }
  if (name === 'win') {
    // Fly the whole sortie to the trap.
    const res = runUntil(game, (j) => j.phase === PHASE.TRAPPED);
    return { screen: game.jet.phase === PHASE.TRAPPED ? 'win' : 'play', note: res.event || 'touchdown' };
  }
  // cover: on final approach with the carrier 220–380 m ahead and the jet
  // roughly on the centreline and near-level, so the deck, the island, the
  // sea and the dawn all read in one frame. The window is deliberately a
  // little wide: the jet is still converging onto the centreline through
  // this whole leg, so a strict |x| < 60 never fires before the deck is near.
  runUntil(game, (j) => {
    if (j.phase !== PHASE.APPROACH) return false;
    const c = carrierAt(j.time);
    const d = Math.hypot(j.x - c.x, j.z - (c.z + 16));
    return d < 380 && d > 220 && Math.abs(j.bank) < 0.4 && Math.abs(j.x) < 110 && Math.abs(j.heading) < 0.35 && j.y > 35;
  });
  return { screen: 'play', note: 'cover' };
}

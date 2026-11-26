// STEEL DECK — Carrier Ops. The jet: flight model, sortie state machine and
// scoring. Pure logic, no rendering, so the headless sim runs exactly this code.
import { DECK_HEIGHT, DECK_LENGTH, JET, MODES, RING_POINTS, DEAD_CENTER_BONUS, DEAD_CENTER_FRAC, SCORE, SEA_LEVEL, WIRES } from './config.js';
import { carrierAt, deckFrameAt, seaHeightAt, wireUnder } from './sea.js';

export const PHASE = {
  TITLE: 'title',
  CATAPULT: 'catapult',
  FLYING: 'flying',
  APPROACH: 'approach',
  TRAPPED: 'trapped',
  BOLTER: 'bolter',
  CRASHED: 'crashed',
  TIMEOUT: 'timeout',
};

// Fresh sortie state. The jet starts chained on the catapult shuttle.
export function freshJet(mode) {
  const c = carrierAt(0);
  return {
    mode: mode.key,
    phase: PHASE.TITLE,
    x: 0,
    y: DECK_HEIGHT + 1.2,
    z: c.z + 120, // catapult shuttle, near the stern
    heading: 0, // 0 = -z, into the wind
    bank: 0,
    pitch: 0,
    speed: 0,
    throttle: 0,
    fuel: mode.fuel,
    damage: 0,
    time: 0,
    score: 0,
    ringsPassed: 0,
    deadCenters: 0,
    bolters: 0,
    trapWire: 0,
    sinkAtTrap: 0,
    wireOffset: 0,
    catapultT: 0,
    rotateT: 0, // seconds of rotate assist left after the catapult
    airborne: false, // set once the jet has actually left the deck
    graceT: 0,
    crashReason: '',
    message: '',
    messageT: 0,
    lastRingAt: 0,
  };
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

// One physics tick. `ctl` is { throttle, bank, pitch } in [-1, 1] (throttle is
// 0..1). `rings` is the course; `t` is absolute sortie time for the carrier.
// Returns an event string: '' | 'ring' | 'dead-center' | 'trapped' | 'bolter' |
// 'bounce' | 'crashed' | 'timeout'.
export function stepJet(j, ctl, rings, dt) {
  j.time += dt;
  if (j.graceT > 0) j.graceT -= dt;
  if (j.messageT > 0) j.messageT -= dt;

  // Fuel: full throttle drinks, idle sips. Empty tank = dead stick.
  const drain = JET.fuelIdle + (JET.fuelDrain - JET.fuelIdle) * j.throttle;
  j.fuel = Math.max(0, j.fuel - drain * dt);
  if (j.fuel <= 0 && j.throttle > 0) {
    j.throttle = 0;
    j.message = 'FUEL EMPTY — DEAD STICK';
    j.messageT = 2.5;
  }

  if (j.phase === PHASE.CATAPULT) {
    // The shuttle drags the jet down the deck: 0 to launch speed in one push.
    j.catapultT += dt;
    const k = clamp(j.catapultT / JET.catapultTime, 0, 1);
    j.speed = JET.launchSpeed * k * k;
    j.z -= j.speed * dt;
    j.throttle = 1;
    if (j.catapultT >= JET.catapultTime) {
      j.phase = PHASE.FLYING;
      // Rotate: lift the nose so the jet actually leaves the deck. Without
      // this a player who never touches the pitch keys rolls along the deck
      // and "traps" on a wire without ever flying — a free wire score.
      j.pitch = 0.18;
      j.rotateT = 2.5;
      j.message = 'AIRBORNE — FLY THE COURSE';
      j.messageT = 2.5;
    }
    return '';
  }

  if (j.phase !== PHASE.FLYING && j.phase !== PHASE.APPROACH && j.phase !== PHASE.BOLTER) {
    return '';
  }

  // Airborne once the jet has climbed clear of the deck.
  if (j.y > DECK_HEIGHT + 5) j.airborne = true;
  if (j.rotateT > 0) j.rotateT -= dt;

  // --- flight model -------------------------------------------------------
  // Speed chases the throttle's target speed: full throttle spools up toward
  // max speed, closed throttle bleeds down toward min speed. The rate limit
  // keeps it smooth instead of teleporting between speeds.
  const targetSpeed = JET.minSpeed + ctl.throttle * (JET.maxSpeed - JET.minSpeed);
  const speedDelta = clamp(targetSpeed - j.speed, -11 * dt, 8 * dt);
  j.speed = clamp(j.speed + speedDelta, 0, JET.maxSpeed);
  // A slow jet cannot hold altitude: it mushes down.
  const liftFactor = clamp(j.speed / 55, 0.35, 1);
  j.throttle = ctl.throttle;

  // Bank rolls toward the commanded bank; heading follows the bank. The turn
  // tightens at lower speed (a slow jet can swing around a gate; a fast one
  // sweeps wide), which is what makes the small precision rings flyable.
  const wantBank = clamp(ctl.bank, -1, 1) * JET.maxBank;
  j.bank += clamp(wantBank - j.bank, -JET.rollRate * dt, JET.rollRate * dt);
  const turnFactor = clamp(j.speed / 45, 0.55, 1.35);
  j.heading = wrapAngle(j.heading + j.bank * JET.turnAuthority * turnFactor * dt);

  // Pitch chases the commanded pitch; a fast jet climbs, a slow one sinks.
  // For the first seconds after the catapult, no pitch input means "rotate":
  // hold the nose up so the jet lifts off instead of rolling along the deck.
  const wantPitch = j.rotateT > 0 && ctl.pitch === 0
    ? 0.18
    : clamp(ctl.pitch, -1, 1) * (ctl.pitch >= 0 ? JET.maxPitch : -JET.minPitch);
  j.pitch += clamp(wantPitch - j.pitch, -JET.pitchRate * dt, JET.pitchRate * dt);
  const climbRate = Math.sin(j.pitch) * j.speed * liftFactor;
  const sinkRate = (1 - liftFactor) * 6; // mush when slow
  const vy = climbRate - sinkRate;

  const fx = Math.sin(j.heading);
  const fz = -Math.cos(j.heading);
  const hSpeed = Math.cos(j.pitch) * j.speed;
  j.x += fx * hSpeed * dt;
  j.z += fz * hSpeed * dt;
  j.y += vy * dt;

  // --- rings ---------------------------------------------------------------
  const next = rings[j.ringsPassed];
  if (next && !next.passed) {
    // Did the jet cross the ring's plane this tick? Check the segment from the
    // previous position (approximated by backing up one step along velocity).
    const prevZ = j.z - fz * hSpeed * dt;
    const prevX = j.x - fx * hSpeed * dt;
    const prevY = j.y - vy * dt;
    const crossed = (prevZ - next.z) * (j.z - next.z) <= 0 && Math.abs(j.z - next.z) < 40;
    if (crossed) {
      const dx = j.x - next.x;
      const dy = j.y - next.y;
      const dist = Math.hypot(dx, dy);
      if (dist <= next.radius) {
        next.passed = true;
        j.ringsPassed += 1;
        j.lastRingAt = j.time;
        const deadCenter = dist <= next.radius * DEAD_CENTER_FRAC;
        const gain = RING_POINTS + (deadCenter ? DEAD_CENTER_BONUS : 0);
        j.score += gain;
        if (deadCenter) j.deadCenters += 1;
        j.message = deadCenter ? `DEAD CENTER +${gain}` : `RING ${j.ringsPassed} +${RING_POINTS}`;
        j.messageT = 1.8;
        if (j.ringsPassed >= rings.length && j.phase === PHASE.FLYING) {
          j.phase = PHASE.APPROACH;
          j.message = 'COURSE COMPLETE — CALL THE BALL';
          j.messageT = 3;
        }
        return deadCenter ? 'dead-center' : 'ring';
      }
    }
    void prevX;
    void prevY;
  }

  // --- the sea ---------------------------------------------------------------
  const seaY = seaHeightAt(j.x, j.z, j.time) + 0.6;
  if (j.y <= seaY) {
    j.phase = PHASE.CRASHED;
    j.crashReason = 'ditched in the sea';
    return 'crashed';
  }

  // --- the carrier -----------------------------------------------------------
  const carrier = carrierAt(j.time);
  const frame = deckFrameAt(j.x, j.z, j.time);
  if (frame) {
    const deckY = DECK_HEIGHT;
    // The hook is below the fuselage, so the jet traps while its wheels are
    // still a couple of metres over the deck — the trap band is wider than
    // the wheels-touching band below it.
    if (j.y <= deckY + 2.5 && j.y > deckY - 2.5) {
      // Wheels on the deck: trap, bounce or hard landing. A trap only counts
      // once the jet has actually been airborne — otherwise the catapult roll
      // itself would "trap" before the sortie ever started.
      const wire = j.airborne ? wireUnder(frame.dz) : null;
      const sink = -vy;
      const onStrip = Math.abs(frame.dx) <= 26;
      if (wire && onStrip && sink <= JET.maxSinkTrap && j.speed <= JET.maxSpeedTrap) {
        j.phase = PHASE.TRAPPED;
        j.trapWire = wire.wire.id;
        j.sinkAtTrap = sink;
        j.wireOffset = Math.abs(frame.dz - wire.wire.z);
        j.score += wire.wire.points;
        return 'trapped';
      }
      if (j.y <= deckY + 0.4 && j.graceT <= 0) {
        // A hard touch: damage, bounce back into the air, one grace window.
        j.damage += JET.damagePerHit;
        j.graceT = JET.bounceGrace;
        j.y = deckY + 2.5;
        j.pitch = 0.12;
        j.speed = Math.max(j.speed, 55);
        j.message = 'HARD TOUCH — DAMAGE';
        j.messageT = 2;
        if (j.damage >= 100) {
          j.phase = PHASE.CRASHED;
          j.crashReason = 'broke up on the deck';
          return 'crashed';
        }
        return 'bounce';
      }
    } else if (j.y < deckY - 2.5) {
      // Below deck level inside the ship's footprint: flew into the hull.
      j.phase = PHASE.CRASHED;
      j.crashReason = 'hit the carrier hull';
      return 'crashed';
    }
  }
  // Past the bow, still airborne and low, on final: a bolter, not a crash.
  // This check lives outside the deck-rectangle test on purpose: the jet is
  // already past the deck edge when it bolts, so the frame test is null.
  if (
    j.phase === PHASE.APPROACH &&
    j.z < carrier.z - DECK_LENGTH / 2 - 10 &&
    j.y < DECK_HEIGHT + 15
  ) {
    j.phase = PHASE.BOLTER;
    j.bolters += 1;
    j.message = 'BOLTER — GO AROUND';
    j.messageT = 2.5;
    return 'bolter';
  }

  // Island superstructure: a box on the starboard side of the deck.
  const c = carrierAt(j.time);
  if (
    j.y > DECK_HEIGHT && j.y < DECK_HEIGHT + 30 &&
    j.x > 20 && j.x < 36 &&
    j.z > c.z - 50 && j.z < c.z + 70
  ) {
    j.phase = PHASE.CRASHED;
    j.crashReason = 'hit the island';
    return 'crashed';
  }

  // Time limit (Time Trial mode).
  const mode = MODES[j.mode];
  if (mode.timeLimit > 0 && j.time > mode.timeLimit && j.phase !== PHASE.TRAPPED) {
    j.phase = PHASE.TIMEOUT;
    j.crashReason = 'out of time';
    return 'timeout';
  }
  return '';
}

// Score breakdown at the trap, for the win screen.
export function trapBreakdown(j) {
  const mode = MODES[j.mode];
  const lines = [];
  let total = j.score;
  lines.push(['Rings', `${j.ringsPassed} × ${RING_POINTS}`, j.ringsPassed * RING_POINTS]);
  if (j.deadCenters > 0) {
    lines.push(['Dead center', `${j.deadCenters} × ${DEAD_CENTER_BONUS}`, j.deadCenters * DEAD_CENTER_BONUS]);
  }
  const wire = WIRES.find((w) => w.id === j.trapWire);
  if (wire) lines.push([`Wire ${wire.id} trap`, `+${wire.points}`, wire.points]);
  const timeBonus = Math.max(0, Math.round((SCORE.parTime - j.time) * SCORE.timeBonusRate));
  if (timeBonus > 0) lines.push(['Time bonus', `+${timeBonus}`, timeBonus]);
  const fuelBonus = Math.round(j.fuel * SCORE.fuelBonusRate);
  if (fuelBonus > 0) lines.push(['Fuel left', `${Math.round(j.fuel)}%`, fuelBonus]);
  const dmgPenalty = Math.round(j.damage * SCORE.damagePenalty);
  if (dmgPenalty > 0) lines.push(['Damage', `-${dmgPenalty}`, -dmgPenalty]);
  total = lines.reduce((s, l) => s + l[2], 0);
  void mode;
  return { lines, total };
}

export function startCatapult(j) {
  if (j.phase !== PHASE.TITLE) return;
  j.phase = PHASE.CATAPULT;
  j.catapultT = 0;
  j.message = 'CATAPULT — HOLD ON';
  j.messageT = 2;
}

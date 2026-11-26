// STEEL DECK — Carrier Ops. The autopilot: flies the whole sortie hands-off so
// the play-test and the headless sim prove the game can be finished. It is a
// waypoint follower with a proper carrier final: it aims at the moving wires
// with a lead for the ship's motion and rides the glide slope down to the deck.
import { DECK_HEIGHT, JET } from './config.js';
import { PHASE } from './jet.js';
import { approachGate, carrierAt } from './sea.js';

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

// Heading (radians, 0 = -z) from the jet's position toward a target point.
function headingTo(j, tx, tz) {
  return Math.atan2(tx - j.x, -(tz - j.z));
}

export function makePilot() {
  let bolterRecovery = false; // true while re-positioning after a bolter
  let recoveryGate = null;
  let recovering = false; // true while flying back to a ring that was missed

  function steerTo(j, tx, ty, tz, speedTarget, dt) {
    const hd = headingTo(j, tx, tz);
    const herr = wrapAngle(hd - j.heading);
    const bank = clamp(herr * 1.6, -1, 1);
    const altErr = ty - j.y;
    const pitch = clamp(altErr * 0.03, -1, 1);
    // Throttle now maps straight onto the jet's target speed, so the pilot
    // can actually slow down for a tight ring instead of pinning max speed.
    const throttle = clamp((speedTarget - JET.minSpeed) / (JET.maxSpeed - JET.minSpeed), 0.08, 1);
    void dt;
    return { throttle, bank, pitch };
  }

  return function autopilotControl(j, rings, t) {
    if (j.phase === PHASE.TITLE) return { throttle: 0, bank: 0, pitch: 0 };
    if (j.phase === PHASE.CATAPULT) return { throttle: 1, bank: 0, pitch: 0 };
    if (j.phase === PHASE.TRAPPED || j.phase === PHASE.CRASHED || j.phase === PHASE.TIMEOUT) {
      return { throttle: 0, bank: 0, pitch: 0 };
    }

    if (j.phase === PHASE.BOLTER) {
      // Climb out, swing wide to starboard, then re-enter the approach.
      if (!bolterRecovery) {
        const c = carrierAt(t);
        recoveryGate = { x: 320, y: 95, z: c.z + 700 };
        bolterRecovery = true;
      }
      const d = Math.hypot(recoveryGate.x - j.x, recoveryGate.z - j.z);
      if (d < 120) {
        bolterRecovery = false;
        j.phase = PHASE.APPROACH;
      }
      return steerTo(j, recoveryGate.x, recoveryGate.y, recoveryGate.z, 85, 0);
    }

    if (j.phase === PHASE.APPROACH) {
      const c = carrierAt(t);
      const distToShip = Math.hypot(j.x - c.x, j.z - c.z);
      // Fly to the gate astern of the ship first when far away OR when the
      // jet is still pointing the wrong way: going straight to final while
      // heading +z sweeps a wide 180-degree arc that can cross the island.
      const headingErr = Math.abs(wrapAngle(0 - j.heading));
      if (distToShip > 520 || headingErr > 1.0) {
        const gate = approachGate(t);
        return steerTo(j, gate.x, gate.y, gate.z, 78, 0);
      }
      // Final: on the centreline, heading -z, riding the glide slope.
      // Desired height over the wires: deck + distance * slope, anchored so
      // the jet arrives at the wires at deck + 1 m, inside the trap band.
      const distWire = Math.max(0, j.z - (c.z + 16));
      const wantY = DECK_HEIGHT + 1.0 + distWire * 0.08;
      const herr = wrapAngle(0 - j.heading);
      // Nudge the heading toward the centreline when off to one side.
      const lineCorrection = clamp(-j.x * 0.012, -0.3, 0.3);
      const bank = clamp((herr + lineCorrection) * 1.8, -1, 1);
      const altErr = wantY - j.y;
      const pitch = clamp(altErr * 0.08, -1, 1);
      const speedTarget = 62;
      const throttle = clamp((speedTarget - JET.minSpeed) / (JET.maxSpeed - JET.minSpeed), 0.12, 0.75);
      return { throttle, bank, pitch };
    }

    // FLYING: chase the next ring by following the LINE from the previous
    // ring to this one. A carrot point rides the line a lookahead ahead of the
    // jet's closest point on it: that pulls the jet onto the course line
    // early, so it crosses the ring on the line instead of orbiting it (pure
    // pursuit of the ring centre orbits a small ring at full bank; aiming far
    // beyond the ring gives almost no lateral correction). If the jet ever
    // flies past the ring without passing it, it recovers by flying back to
    // the ring directly and re-joining the line.
    const next = rings[j.ringsPassed];
    if (!next) return { throttle: 0.5, bank: 0, pitch: 0 };
    const prev = rings[j.ringsPassed - 1] || { x: 0, y: 60, z: 0 };
    const abx = next.x - prev.x;
    const aby = next.y - prev.y;
    const abz = next.z - prev.z;
    const abLen = Math.hypot(abx, aby, abz) || 1;
    const dxn = abx / abLen;
    const dyn = aby / abLen;
    const dzn = abz / abLen;
    const tt = clamp(
      ((j.x - prev.x) * abx + (j.y - prev.y) * aby + (j.z - prev.z) * abz) / (abLen * abLen),
      0,
      1,
    );
    const distToRing = Math.hypot(next.x - j.x, next.y - j.y, next.z - j.z);
    if (tt >= 0.98 && distToRing > 130) recovering = true;
    if (recovering && distToRing < 180) recovering = false;
    let aimX;
    let aimY;
    let aimZ;
    if (recovering) {
      aimX = next.x;
      aimY = next.y;
      aimZ = next.z;
    } else {
      const look = 130;
      aimX = prev.x + abx * tt + dxn * look;
      aimY = prev.y + aby * tt + dyn * look;
      aimZ = prev.z + abz * tt + dzn * look;
    }
    // Slow down for the small precision rings: a tight turn at full speed
    // orbits the ring instead of flying through it.
    const speedTarget = next.radius < 20 ? 62 : JET.cruiseSpeed;
    return steerTo(j, aimX, aimY, aimZ, speedTarget, 0);
  };
}

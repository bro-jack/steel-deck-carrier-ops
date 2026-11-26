// STEEL DECK — Carrier Ops. The world: one carrier sailing into the dawn wind and
// one ring course over open sea. Everything here is pure data (positions, sizes,
// heights) so the headless sim and the 3-D render build the same world from it.
import {
  CARRIER_SPEED,
  CARRIER_START_Z,
  DECK_HEIGHT,
  DECK_LENGTH,
  DECK_WIDTH,
  WIRES,
} from './config.js';
import { makeNoise1D, makeRng, range } from './random.js';

// Where the carrier's deck centre is at time t (seconds). It sails straight into
// the wind, heading -z, at a constant speed: fully deterministic, so the sim and
// the browser always agree on where the deck is.
export function carrierAt(t) {
  return { x: 0, y: DECK_HEIGHT, z: CARRIER_START_Z - CARRIER_SPEED * t };
}

// The swell height at world (x, z) and time t: three layered sine swells plus a
// slow noise roll, so the sea reads as moving water rather than a flat blue sheet.
// The renderer's shader uses the same formula; the sim only needs it for the
// ditch check (the sea surface is ~0 with small swells, so y <= 0.6 is a ditch).
export function seaHeightAt(x, z, t) {
  const s1 = Math.sin(x * 0.021 + t * 0.55 + z * 0.013) * 0.9;
  const s2 = Math.sin(x * 0.043 - t * 0.8 + z * 0.031) * 0.45;
  const s3 = Math.sin((x + z) * 0.011 + t * 0.32) * 0.6;
  return s1 + s2 + s3;
}

// Is (x, z) over the deck rectangle, in the carrier's own frame at time t?
// Returns the carrier-relative z (for the wire check) or null when off the deck.
export function deckFrameAt(x, z, t) {
  const c = carrierAt(t);
  const dx = x - c.x;
  const dz = z - c.z;
  if (Math.abs(dx) > DECK_WIDTH / 2 || Math.abs(dz) > DECK_LENGTH / 2) return null;
  return { dx, dz };
}

// The arrestor wire under the jet, if any: the nearest wire whose z band the jet
// is inside, measured in the carrier's frame.
export function wireUnder(dz) {
  let best = null;
  for (const w of WIRES) {
    const d = Math.abs(dz - w.z);
    if (d <= 7 && (!best || d < best.d)) best = { wire: w, d };
  }
  return best;
}

// The ring course: an out leg downwind, a turn, a return leg, then the break
// into the final approach. Rings are fixed in the world; the carrier sails on
// beneath them, so the last leg is always flown to where the ship actually is.
export function makeRings(seed, count, radius) {
  const rng = makeRng(seed * 31 + 5);
  const meander = makeNoise1D(seed * 17 + 3, 16);
  const rings = [];
  // Out leg: z from -450 out to about -2400, gentle lateral meander.
  const outStops = [450, 950, 1450, 1950, 2400];
  // Return leg: offset east (+x), coming back toward the ship.
  const backStops = [2050, 1550, 1050, 600];
  const legs = [];
  for (let i = 0; i < outStops.length && legs.length < count; i += 1) {
    legs.push({ x: meander(i / 5) * 170, z: -outStops[i], y: 62 + range(rng, -8, 26) });
  }
  // The turn: one ring wide to starboard to swing the course around. It is
  // always a wide gate (at least 28 m): the turn into it is the sharpest on
  // the course, and a gate as tight as the precision rings there would be a
  // lottery instead of a test of flying.
  if (legs.length < count) legs.push({ x: 330, y: 88, z: -2560 });
  for (let i = 0; i < backStops.length && legs.length < count; i += 1) {
    legs.push({ x: 330 + meander(0.5 + i / 6) * 90, z: -backStops[i], y: 78 - i * 9 + range(rng, -6, 6) });
  }
  // Final gate: low and on the centreline, the break into the approach.
  if (legs.length < count) legs.push({ x: 120, y: 52, z: -260 });
  for (let i = 0; i < legs.length; i += 1) {
    // The turn gate is wider than the rest (see above); the others use the
    // mode's radius.
    const r = legs[i].x === 330 && legs[i].z === -2560 ? Math.max(radius, 28) : radius;
    rings.push({ index: i, x: legs[i].x, y: legs[i].y, z: legs[i].z, radius: r, passed: false });
  }
  return rings;
}

// Where the jet should be to start a trap approach: 420 m astern of the carrier
// (the +z side, since the ship sails -z), 55 m up, on the centreline. The
// autopilot flies to this gate, then down the glide slope to the wires.
export function approachGate(t) {
  const c = carrierAt(t);
  return { x: 0, y: 55, z: c.z + 420 };
}

// The trap point right now: the middle wire. (The pilot flies its own lead
// via approachGate, so no lead term belongs here.)
export function trapPoint(t, closingSpeed) {
  void closingSpeed;
  const c = carrierAt(t);
  return { x: 0, y: DECK_HEIGHT + 1.5, z: c.z + 16 };
}

// Cloud puffs for the dawn sky: deterministic positions, sizes and warm tints.
export function makeClouds(seed) {
  const rng = makeRng(seed * 101 + 11);
  const clouds = [];
  for (let i = 0; i < 16; i += 1) {
    const angle = range(rng, 0, Math.PI * 2);
    const dist = range(rng, 1400, 3200);
    clouds.push({
      x: Math.cos(angle) * dist,
      y: range(rng, 150, 420),
      z: Math.sin(angle) * dist - 900,
      scale: range(rng, 180, 420),
      warm: rng(),
    });
  }
  return clouds;
}

// Gulls circling the ship: a little life over the wake.
export function makeGulls(seed) {
  const rng = makeRng(seed * 57 + 2);
  const gulls = [];
  for (let i = 0; i < 7; i += 1) {
    gulls.push({
      cx: range(rng, -120, 120),
      cy: range(rng, 26, 60),
      cz: range(rng, -300, 200),
      r: range(rng, 18, 46),
      speed: range(rng, 0.25, 0.6),
      phase: range(rng, 0, Math.PI * 2),
    });
  }
  return gulls;
}

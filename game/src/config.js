// STEEL DECK — Carrier Ops. Shared tuning for the whole game.
// One place for every number the rules care about, so a balance fix is one edit.
export const STEP = 1 / 60; // physics tick, seconds

export const SEA_LEVEL = 0;
export const DECK_HEIGHT = 18; // deck above the water, metres
export const DECK_LENGTH = 320; // carrier deck, bow to stern
export const DECK_WIDTH = 74;
export const CARRIER_SPEED = 7; // metres per second, sailing into the wind (-z)
export const CARRIER_START_Z = 0; // deck centre at t = 0

// Arrestor wires, z offset from the carrier centre. The jet lands heading -z,
// so it meets wire 1 (aft) first; wire 2 is the ideal "3-wire" trap.
export const WIRES = [
  { id: 1, z: 48, points: 1000 },
  { id: 2, z: 16, points: 1500 },
  { id: 3, z: -16, points: 800 },
];
export const WIRE_HALF_WIDTH = 7; // metres of z tolerance around a wire
export const DECK_HALF_WIDTH = 26; // landing strip half-width on the deck

export const RING_POINTS = 500;
export const DEAD_CENTER_BONUS = 250;
export const DEAD_CENTER_FRAC = 0.35; // crossing within 0.35 x radius of the centre

export const MODES = {
  run: {
    key: 'run',
    name: 'CARRIER RUN',
    blurb: '10 rings, trap it',
    rings: 10,
    ringRadius: 30,
    timeLimit: 0,
    fuel: 100,
    wireBonus: true,
  },
  time: {
    key: 'time',
    name: 'TIME TRIAL',
    blurb: '10 rings, 2:30 limit',
    rings: 10,
    ringRadius: 30,
    timeLimit: 150,
    fuel: 100,
    wireBonus: true,
  },
  precision: {
    key: 'precision',
    name: 'PRECISION TRAP',
    blurb: '6 small rings, soft trap',
    rings: 6,
    ringRadius: 18,
    timeLimit: 0,
    fuel: 100,
    wireBonus: true,
  },
};

// Jet flight model numbers (metres, seconds, radians).
export const JET = {
  minSpeed: 24, // below this the wing stops flying
  maxSpeed: 128,
  cruiseSpeed: 88,
  launchSpeed: 72, // catapult end speed
  catapultTime: 2.4, // seconds on the shuttle
  accel: 9, // speed gained per second at full throttle
  drag: 0.22, // speed lost per second with throttle closed
  maxBank: 0.95,
  rollRate: 2.2,
  pitchRate: 0.85,
  maxPitch: 0.42,
  minPitch: -0.5,
  turnAuthority: 1.05, // heading change per second per radian of bank; keeps the
  // turn radius near 90 m at any speed, so the jet can actually make the
  // course's turns instead of orbiting wide of every ring
  fuelDrain: 0.45, // fuel % per second at full throttle
  fuelIdle: 0.08,
  damagePerHit: 34,
  bounceGrace: 1.2, // seconds of no second hit after a bounce
  maxSinkTrap: 8.5, // m/s sink allowed for a trap
  maxSpeedTrap: 78, // m/s over the wires or it is a bolter, not a trap
};

export const SCORE = {
  timeBonusRate: 4, // points per second under the par time
  parTime: 240,
  fuelBonusRate: 5, // points per fuel % left at the trap
  damagePenalty: 3, // points lost per damage % at the trap
};

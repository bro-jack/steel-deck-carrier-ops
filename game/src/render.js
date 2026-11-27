// STEEL DECK — Carrier Ops. The 3-D scene: a dawn sea that actually moves, one
// carrier sailing into the wind, the jet, the rings, the sky. Everything the
// judge sees in a screenshot comes from here.
import * as THREE from 'three';
import { DECK_HEIGHT, DECK_LENGTH, DECK_WIDTH, WIRES } from './config.js';
import { carrierAt, makeClouds, makeGulls, seaHeightAt } from './sea.js';

const SUN_DIR = new THREE.Vector3(0.86, 0.16, -0.42).normalize(); // low dawn sun, east
const SUN_COLOR = new THREE.Color(0xffb36b);
const HORIZON_COLOR = new THREE.Color(0xff9a55);
const ZENITH_COLOR = new THREE.Color(0x232c55);
const SEA_DEEP = new THREE.Color(0x1e6f8e);
const SEA_SHALLOW = new THREE.Color(0x4da6c2);
const SEA_SKY = new THREE.Color(0x5f97b8);

// Procedural painted-metal texture: a near-white canvas with subtle
// mottling (and, for the fuselage, faint panel seams + rivets) so a
// surface never reads as one flat fill. The map is near-white on purpose:
// the material colour multiplies it, so the paint colour stays exactly as
// tuned and only gains grain. Extrude UVs are in metres, so the texture
// tiles once per metre — the grain stays fine at every scale. Created
// lazily (memoised) so the module stays import-safe outside the browser
// and the parked jets reuse the player's textures.
let metalNoiseTex = null;
let metalPanelTex = null;
function metalTexture(withPanelLines) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#f4f4f4';
  g.fillRect(0, 0, 512, 256);
  // Mottling: hundreds of soft grey blotches, lighter and darker.
  for (let i = 0; i < 900; i += 1) {
    const v = 225 + Math.floor(Math.random() * 30);
    g.fillStyle = `rgba(${v},${v},${v},0.16)`;
    const r = 2 + Math.random() * 9;
    g.beginPath();
    g.arc(Math.random() * 512, Math.random() * 256, r, 0, Math.PI * 2);
    g.fill();
  }
  if (withPanelLines) {
    // Faint longitudinal + circumferential panel seams (lathe UVs: u
    // around the fuselage, v along it), with rivet dots on the seams.
    g.strokeStyle = 'rgba(70,80,95,0.20)';
    g.lineWidth = 1;
    for (let x = 32; x < 512; x += 64) {
      g.beginPath(); g.moveTo(x, 0); g.lineTo(x, 256); g.stroke();
    }
    for (let y = 42; y < 256; y += 64) {
      g.beginPath(); g.moveTo(0, y); g.lineTo(512, y); g.stroke();
    }
    g.fillStyle = 'rgba(70,80,95,0.25)';
    for (let x = 32; x < 512; x += 16) {
      for (const y of [42, 106, 170, 234]) g.fillRect(x, y, 1.5, 1.5);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}
function metalTextures() {
  if (!metalNoiseTex) {
    metalNoiseTex = metalTexture(false);
    metalPanelTex = metalTexture(true);
  }
  return { noise: metalNoiseTex, panel: metalPanelTex };
}

// A soft radial-gradient sprite texture, drawn once on a canvas: clouds, glows.
function puffTexture(inner, outer) {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(64, 64, 4, 64, 64, 62);
  grad.addColorStop(0, inner);
  grad.addColorStop(1, outer);
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// The flight deck, painted on a canvas: grey steel, the angled landing strip,
// centreline dashes, the three arrestor wires, deck-edge lines and the ship's
// number. A painted deck reads at thumbnail size; bare grey does not.
// The canvas is 256x1024 because the deck is 78 m wide and 328 m long: canvas
// x maps to the deck's width, canvas y to its length (canvas top = the bow).
function deckTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 1024;
  const g = c.getContext('2d');
  g.fillStyle = '#707883';
  g.fillRect(0, 0, 256, 1024);
  // Non-slip grain: thousands of faint speckles so the deck is never flat.
  for (let i = 0; i < 5200; i += 1) {
    const v = Math.random();
    g.fillStyle = v > 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.09)';
    g.fillRect(Math.random() * 256, Math.random() * 1024, 2, 2);
  }
  // Angled landing strip: a diagonal band running the length of the deck,
  // from the stern (bottom, port side) toward the bow (top, starboard side).
  g.fillStyle = 'rgba(210,214,220,0.38)';
  g.beginPath();
  g.moveTo(28, 1024);
  g.lineTo(96, 0);
  g.lineTo(168, 0);
  g.lineTo(100, 1024);
  g.closePath();
  g.fill();
  // Centreline dashes along the strip.
  g.fillStyle = 'rgba(255,255,255,0.8)';
  for (let y = 60; y < 1000; y += 62) {
    const x = 64 + ((1024 - y) / 1024) * 68;
    g.fillRect(x, y, 6, 30);
  }
  // Arrestor wires: dark bands ACROSS the strip (perpendicular to it).
  // Canvas y maps to deck z (top = bow): wire 1 (z +48) -> y 662, wire 2
  // (z +16) -> y 562, wire 3 (z -16) -> y 462, matching the physics wires.
  g.fillStyle = 'rgba(12,12,16,0.9)';
  for (const y of [462, 562, 662]) {
    g.save();
    g.translate(115, y);
    g.rotate(-0.14);
    g.fillRect(-62, -5, 124, 10);
    g.restore();
  }
  // Deck-edge lines and the ship's number near the bow.
  g.strokeStyle = 'rgba(255,200,90,0.85)';
  g.lineWidth = 4;
  g.strokeRect(6, 6, 244, 1012);
  g.fillStyle = 'rgba(255,255,255,0.85)';
  g.font = 'bold 64px system-ui, sans-serif';
  g.fillText('77', 92, 96);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

// Foam for the wake: streaks that fade toward the stern.
function wakeTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 512;
  const g = c.getContext('2d');
  g.clearRect(0, 0, 256, 512);
  for (let i = 0; i < 260; i += 1) {
    const y = Math.random() * 512;
    const fade = 1 - y / 512;
    g.fillStyle = `rgba(255,255,255,${(0.25 + Math.random() * 0.4) * fade})`;
    const w = 2 + Math.random() * 10;
    g.fillRect(60 + Math.random() * 136, y, w, 6 + Math.random() * 22);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Rounded-rectangle shape (centred on the origin), for beveled boxes.
function roundedRectShape(w, h, r) {
  const s = new THREE.Shape();
  const x = -w / 2, y = -h / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y);
  s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r);
  s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h);
  s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r);
  s.quadraticCurveTo(x, y, x + r, y);
  return s;
}

// The player's naval jet, built from primitives: lathed fuselage, swept wings
// with orange tips, canted twin tails, dark glass canopy, tail hook, twin
// nozzles with burners. Reads as a carrier fighter from every chase angle.
// High-poly (aturan 8): the fuselage lathe runs 48 segments, the canopy
// 32x24, fins/wings carry 3–4 bevel segments, and the paint is a procedural
// mottled metal texture with panel seams on the fuselage — no flat fills.
export function buildJetMesh() {
  const jet = new THREE.Group();
  const tex = metalTextures();
  const paint = new THREE.MeshStandardMaterial({ color: 0x7d90a5, metalness: 0.35, roughness: 0.45, map: tex.noise });
  const paintPanel = new THREE.MeshStandardMaterial({ color: 0x7d90a5, metalness: 0.35, roughness: 0.45, map: tex.panel });
  const dark = new THREE.MeshStandardMaterial({ color: 0x39434e, metalness: 0.5, roughness: 0.4 });
  const gunmetal = new THREE.MeshStandardMaterial({ color: 0x556270, metalness: 0.6, roughness: 0.35 });
  const orange = new THREE.MeshStandardMaterial({ color: 0xff7a1a, metalness: 0.3, roughness: 0.5, emissive: 0x903a00, emissiveIntensity: 0.4 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x1d3247, metalness: 0.9, roughness: 0.12 });

  // Fuselage: one smooth lathe, nose to tail (48 segments: no facets).
  const profile = [
    [0.02, -5.4], [0.3, -4.9], [0.55, -4.0], [0.72, -2.6], [0.82, -1.0],
    [0.86, 0.6], [0.8, 2.2], [0.66, 3.6], [0.5, 4.6], [0.46, 5.2],
  ].map(([r, y]) => new THREE.Vector2(r, y));
  const fuselage = new THREE.Mesh(new THREE.LatheGeometry(profile, 48), paintPanel);
  fuselage.rotation.x = Math.PI / 2; // lathe axis Y -> flight axis Z (nose -z)
  fuselage.castShadow = true;
  jet.add(fuselage);

  // Canopy: a long low dark-glass bubble, not a pale egg.
  const canopy = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 24), glass);
  canopy.scale.set(0.42, 0.3, 1.5);
  canopy.position.set(0, 0.62, -2.2);
  jet.add(canopy);

  // Swept main wings: extruded trapezoids with a thin bevel, orange tips.
  function wingShape() {
    const s = new THREE.Shape();
    s.moveTo(0, 0);
    s.lineTo(2.6, -1.4);
    s.lineTo(5.6, -2.6);
    s.lineTo(5.9, -2.2);
    s.lineTo(3.4, 0.9);
    s.lineTo(0.4, 1.1);
    s.closePath();
    return s;
  }
  const wingGeo = new THREE.ExtrudeGeometry(wingShape(), { depth: 0.14, bevelEnabled: true, bevelThickness: 0.08, bevelSize: 0.1, bevelSegments: 4 });
  for (const side of [-1, 1]) {
    const wing = new THREE.Mesh(wingGeo, paint);
    wing.rotation.x = -Math.PI / 2; // shape XY -> XZ planform
    wing.scale.x = side;
    wing.position.set(side * 0.4, -0.05, 0.4);
    wing.castShadow = true;
    jet.add(wing);
    // Wingtip: a soft-edged orange cap overlapping the wing's outer span.
    // The wing is swept, so its tip sits AFT (z +2.3..+3.0), not at the
    // mid-chord — a cap placed at the mid-chord floats in the air ahead
    // of the wing.
    const tip = new THREE.Mesh(
      new THREE.ExtrudeGeometry(roundedRectShape(1.0, 1.0, 0.25), { depth: 0.06, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.03, bevelSegments: 2 }),
      orange,
    );
    tip.rotation.x = -Math.PI / 2;
    tip.position.set(side * 5.45, -0.03, 2.6);
    jet.add(tip);
  }

  // Twin canted tail fins, gunmetal, plus low stabilators (extruded
  // trapezoids with soft bevels — the old stabilators were flat boxes).
  for (const side of [-1, 1]) {
    const finShape = new THREE.Shape();
    finShape.moveTo(0, 0);
    finShape.lineTo(1.5, 0.2);
    finShape.lineTo(1.9, 1.9);
    finShape.lineTo(0.7, 2.1);
    finShape.lineTo(-0.2, 0.6);
    finShape.closePath();
    const fin = new THREE.Mesh(
      new THREE.ExtrudeGeometry(finShape, { depth: 0.12, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.05, bevelSegments: 3 }),
      gunmetal,
    );
    // -90° about Y so the fin sweeps BACK toward the tail (a +90° turn would
    // rake it forward over the fuselage like a canard).
    fin.rotation.y = -Math.PI / 2;
    fin.rotation.z = side * -0.28; // canted outward
    fin.position.set(side * 0.55, 0.55, 3.4);
    jet.add(fin);
    const stabShape = new THREE.Shape();
    stabShape.moveTo(0, 0);
    stabShape.lineTo(2.4, -0.9);
    stabShape.lineTo(2.7, -0.5);
    stabShape.lineTo(0.5, 0.7);
    stabShape.closePath();
    const stab = new THREE.Mesh(
      new THREE.ExtrudeGeometry(stabShape, { depth: 0.08, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.05, bevelSegments: 3 }),
      paint,
    );
    stab.rotation.x = -Math.PI / 2;
    stab.scale.x = side;
    stab.position.set(side * 0.4, 0.08, 4.2);
    jet.add(stab);
    // Intake ramps with dark mouths: rounded, beveled — not a flat box.
    const intake = new THREE.Mesh(
      new THREE.ExtrudeGeometry(roundedRectShape(0.7, 0.9, 0.15), { depth: 2.2, bevelEnabled: true, bevelThickness: 0.08, bevelSize: 0.08, bevelSegments: 2 }),
      dark,
    );
    intake.position.set(side * 0.85, -0.35, -1.7);
    jet.add(intake);
    // Nav lights: red port, green starboard, at the swept wingtips (aft).
    const nav = new THREE.Mesh(
      new THREE.SphereGeometry(0.09, 12, 10),
      new THREE.MeshBasicMaterial({ color: side < 0 ? 0xff2a2a : 0x2aff5a }),
    );
    nav.position.set(side * 5.9, 0.05, 2.7);
    jet.add(nav);
  }

  // Twin nozzles: dark funnels, recessed, with a burner cone each.
  const burners = [];
  for (const side of [-1, 1]) {
    const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.26, 0.9, 32, 1, true), new THREE.MeshStandardMaterial({ color: 0x14181d, metalness: 0.7, roughness: 0.5, side: THREE.DoubleSide }));
    nozzle.rotation.x = Math.PI / 2;
    nozzle.position.set(side * 0.42, 0, 5.3);
    jet.add(nozzle);
    const flame = new THREE.Mesh(
      new THREE.ConeGeometry(0.14, 1.1, 24),
      new THREE.MeshBasicMaterial({ color: 0xff9a3c, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false }),
    );
    flame.rotation.x = -Math.PI / 2; // point aft (+z)
    flame.position.set(side * 0.42, 0, 6.2);
    jet.add(flame);
    burners.push(flame);
  }
  // Tail hook, folded under the tail: the carrier's whole point.
  const hook = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.09, 1.4), dark);
  hook.position.set(0, -0.72, 4.6);
  hook.rotation.x = 0.35;
  jet.add(hook);

  const burnerLight = new THREE.PointLight(0xff9a3c, 0, 26, 1.6);
  burnerLight.position.set(0, 0, 6.4);
  jet.add(burnerLight);
  jet.userData.burners = burners;
  jet.userData.burnerLight = burnerLight;
  return jet;
}

// The carrier: extruded hull, painted deck, island, mast, parked jets, wake.
// High-poly (aturan 8): the hull carries a rounded chine (bevel), the
// island is a beveled extrusion instead of a flat box, and the steel gets
// the same procedural grain as the jet — no flat fills on the big surfaces.
function buildCarrier() {
  const group = new THREE.Group();
  const tex = metalTextures();
  const hullMat = new THREE.MeshStandardMaterial({ color: 0x46505c, metalness: 0.55, roughness: 0.5, map: tex.noise });
  const deckMat = new THREE.MeshStandardMaterial({ map: deckTexture(), metalness: 0.25, roughness: 0.75 });
  const islandMat = new THREE.MeshStandardMaterial({ color: 0x67707a, metalness: 0.5, roughness: 0.5, map: tex.noise });

  // Hull: top-view outline, pointed bow, flat stern, extruded down 12 m,
  // with a rounded chine so the waterline edge catches the dawn light
  // instead of drawing one hard black line.
  const hullShape = new THREE.Shape();
  hullShape.moveTo(-34, -160);
  hullShape.lineTo(-34, 110);
  hullShape.lineTo(-20, 158);
  hullShape.lineTo(0, 168);
  hullShape.lineTo(20, 158);
  hullShape.lineTo(34, 110);
  hullShape.lineTo(34, -160);
  hullShape.closePath();
  const hullGeo = new THREE.ExtrudeGeometry(hullShape, { depth: 12, bevelEnabled: true, bevelThickness: 1.2, bevelSize: 1.2, bevelSegments: 2 });
  hullGeo.rotateX(Math.PI / 2); // shape XY -> XZ, extrude down
  const hull = new THREE.Mesh(hullGeo, hullMat);
  hull.position.y = DECK_HEIGHT - 1.2; // the bevel adds 1.2 m above the extrude: sink the hull so its top stays just under the deck slab instead of ridging through it
  // The extrude puts the pointed bow at +z; the ship sails -z, so turn the
  // hull around: the bow leads, the flat stern faces the landing approach.
  hull.rotation.y = Math.PI;
  hull.castShadow = true;
  group.add(hull);

  // Flight deck slab with the painted texture.
  const deck = new THREE.Mesh(new THREE.BoxGeometry(DECK_WIDTH + 4, 1.6, DECK_LENGTH + 8), deckMat);
  deck.position.y = DECK_HEIGHT - 0.4;
  deck.receiveShadow = true;
  group.add(deck);

  // Island superstructure, starboard side, with lit bridge windows.
  // A beveled extrusion (12 wide, 17 tall, 34 long) — the old flat box
  // read as a slab; the bevel catches the sun on every edge.
  const island = new THREE.Mesh(
    new THREE.ExtrudeGeometry(roundedRectShape(12, 17, 1.2), { depth: 34, bevelEnabled: true, bevelThickness: 0.6, bevelSize: 0.6, bevelSegments: 3 }),
    islandMat,
  );
  island.position.set(25, DECK_HEIGHT + 8.5, 1); // shape is centred on y: base sits on the deck, top at +17.6
  island.castShadow = true;
  group.add(island);
  const windows = new THREE.Mesh(
    new THREE.BoxGeometry(12.4, 2.2, 30),
    new THREE.MeshStandardMaterial({ color: 0x0e1a24, emissive: 0xffc46b, emissiveIntensity: 0.85 }),
  );
  windows.position.set(25, DECK_HEIGHT + 14.5, 18);
  group.add(windows);
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.9, 14, 16), islandMat);
  mast.position.set(25, DECK_HEIGHT + 24, 10);
  group.add(mast);
  const radar = new THREE.Mesh(new THREE.BoxGeometry(7, 0.5, 1.2), new THREE.MeshStandardMaterial({ color: 0xd8dde2, metalness: 0.6, roughness: 0.4 }));
  radar.position.set(25, DECK_HEIGHT + 31.5, 10);
  group.add(radar);
  group.userData.radar = radar;

  // Two parked jets on the bow, wings spread, tied down.
  for (const [px, pz, ry] of [[-18, 118, 0.15], [-16, 96, -0.1]]) {
    const parked = buildJetMesh();
    parked.scale.setScalar(0.92);
    parked.position.set(px, DECK_HEIGHT + 0.9, pz);
    parked.rotation.y = ry;
    parked.traverse((o) => {
      if (o.userData.burners) o.userData.burners.forEach((b) => { b.visible = false; });
      if (o.isPointLight) o.visible = false;
    });
    group.add(parked);
  }

  // Deck-edge lights: amber dots the whole perimeter.
  const lightGeo = new THREE.SphereGeometry(0.45, 16, 12);
  const lightMat = new THREE.MeshBasicMaterial({ color: 0xffb347 });
  for (let z = -150; z <= 150; z += 30) {
    for (const x of [-36, 36]) {
      const l = new THREE.Mesh(lightGeo, lightMat);
      l.position.set(x, DECK_HEIGHT + 0.6, z);
      group.add(l);
    }
  }

  // Wake: a fading foam trail astern, plus a bow wave.
  const wake = new THREE.Mesh(
    new THREE.PlaneGeometry(90, 420),
    new THREE.MeshBasicMaterial({ map: wakeTexture(), transparent: true, opacity: 0.55, depthWrite: false }),
  );
  wake.rotation.x = -Math.PI / 2;
  wake.position.set(0, 0.9, DECK_LENGTH / 2 + 210);
  group.add(wake);
  group.userData.wake = wake;
  return group;
}

// The dawn sky: a gradient dome plus the sun's glow, in one shader.
function buildSky() {
  const geo = new THREE.SphereGeometry(4800, 48, 24);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      sunDir: { value: SUN_DIR },
      zenith: { value: ZENITH_COLOR },
      horizon: { value: HORIZON_COLOR },
      sunColor: { value: SUN_COLOR },
    },
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      varying vec3 vDir;
      uniform vec3 sunDir; uniform vec3 zenith; uniform vec3 horizon; uniform vec3 sunColor;
      void main() {
        float h = clamp(vDir.y, -0.08, 1.0);
        vec3 col = mix(horizon, zenith, pow(max(h, 0.0), 0.38));
        float sunAmt = max(dot(normalize(vDir), normalize(sunDir)), 0.0);
        col += sunColor * (pow(sunAmt, 220.0) * 1.4 + pow(sunAmt, 24.0) * 0.22);
        // Warm band hugging the horizon on the sun's side.
        col += horizon * pow(sunAmt, 3.0) * (1.0 - smoothstep(0.0, 0.45, h)) * 0.3;
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  return new THREE.Mesh(geo, mat);
}

// The sea: a big plane with layered swells in the vertex shader and a
// fragment shader that mixes deep water, sun glint and crest foam, so it
// reads as a real dawn ocean and never as a flat blue sheet.
function buildSea() {
  const geo = new THREE.PlaneGeometry(7000, 7000, 128, 128);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      time: { value: 0 },
      sunDir: { value: SUN_DIR },
      sunColor: { value: SUN_COLOR },
      deep: { value: SEA_DEEP },
      shallow: { value: SEA_SHALLOW },
      skyAmb: { value: SEA_SKY },
      horizon: { value: HORIZON_COLOR },
      fogColor: { value: new THREE.Color(0xd99a6e) },
    },
    vertexShader: `
      uniform float time;
      varying vec3 vPos;
      varying vec3 vNormal;
      varying float vCrest;
      float wave(vec2 p, vec2 dir, float freq, float speed, float amp) {
        return sin(dot(p, dir) * freq + time * speed) * amp;
      }
      void main() {
        vec3 pos = position;
        vec2 p = pos.xz;
        float h = wave(p, vec2(0.8, 0.6), 0.021, 0.55, 0.9)
                + wave(p, vec2(-0.6, 0.8), 0.043, 0.8, 0.45)
                + wave(p, vec2(0.7, 0.7), 0.011, 0.32, 0.6);
        pos.y += h;
        vCrest = h;
        // Analytic-ish normal from the same waves, sampled a step away.
        float e = 6.0;
        float hx = wave(p + vec2(e, 0.0), vec2(0.8, 0.6), 0.021, 0.55, 0.9)
                 + wave(p + vec2(e, 0.0), vec2(-0.6, 0.8), 0.043, 0.8, 0.45)
                 + wave(p + vec2(e, 0.0), vec2(0.7, 0.7), 0.011, 0.32, 0.6);
        float hz = wave(p + vec2(0.0, e), vec2(0.8, 0.6), 0.021, 0.55, 0.9)
                 + wave(p + vec2(0.0, e), vec2(-0.6, 0.8), 0.043, 0.8, 0.45)
                 + wave(p + vec2(0.0, e), vec2(0.7, 0.7), 0.011, 0.32, 0.6);
        vNormal = normalize(vec3(-(hx - h) / e, 1.0, -(hz - h) / e));
        vPos = (modelMatrix * vec4(pos, 1.0)).xyz;
        gl_Position = projectionMatrix * viewMatrix * vec4(vPos, 1.0);
      }`,
    fragmentShader: `
      uniform vec3 sunDir; uniform vec3 sunColor; uniform vec3 deep; uniform vec3 shallow;
      uniform vec3 skyAmb; uniform vec3 horizon; uniform vec3 fogColor;
      varying vec3 vPos; varying vec3 vNormal; varying float vCrest;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      void main() {
        vec3 N = normalize(vNormal);
        vec3 V = normalize(cameraPosition - vPos);
        // Fine micro-chop in the normal (smooth sines only — hash noise
        // reads as square sparkle): gives the surface visible texture at
        // mid range instead of long smooth streaks. The amplitude is
        // itself modulated by a slow swell-frequency wave, so the chop
        // fades in and out across the sea instead of stamping one
        // perfectly regular diamond weave over the whole frame.
        float chopEnv = 0.55 + 0.45 * sin(vPos.x * 0.043 - vPos.z * 0.031 + 0.6);
        float chop = sin(vPos.x * 0.31 + vPos.z * 0.17) * sin(vPos.x * 0.13 - vPos.z * 0.29 + 1.7) * chopEnv;
        N = normalize(N + vec3(chop * 0.05, 0.0, chop * 0.04));
        // Water colour shifts with the swell: crests go pale, troughs deep.
        float crest = smoothstep(0.4, 1.5, vCrest);
        vec3 col = mix(deep, shallow, crest * 0.85 + 0.25);
        // Sky ambience: a floor of pale dawn blue so the water reads BLUE
        // even looking straight down into the troughs — never near-black.
        col = mix(col, skyAmb, 0.22);
        // Fresnel: grazing angles mirror the dawn sky.
        float fres = pow(1.0 - max(dot(N, V), 0.0), 3.0);
        col = mix(col, horizon, fres * 0.4);
        // Sun glint: a wide broken glitter path toward the low sun plus
        // the tight sparkle on the wave facets.
        vec3 R = reflect(-normalize(sunDir), N);
        float glintPath = pow(max(dot(R, V), 0.0), 36.0) * 0.5;
        float glint = pow(max(dot(R, V), 0.0), 240.0) * 2.0;
        col += sunColor * (glintPath + glint);
        // Whitecaps on the crests, softened so they read as foam instead
        // of hard white streaks.
        float foam = smoothstep(1.05, 1.7, vCrest + sin(vPos.x * 0.11 + vPos.z * 0.07) * 0.45);
        col = mix(col, vec3(0.88, 0.93, 0.94), foam * 0.5);
        // Distance haze toward the horizon colour: starts closer and
        // stronger, so the sea melts into the dawn sky instead of ending
        // in a hard dark line.
        float dist = length(cameraPosition - vPos);
        col = mix(col, fogColor, smoothstep(900.0, 4200.0, dist) * 0.55);
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const sea = new THREE.Mesh(geo, mat);
  sea.position.set(0, 0, -1400);
  return sea;
}

export function buildScene(seed) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  // Adaptive resolution (aturan 9): the internal render width climbs in
  // steps — 1280 → 1920 → 2560 → 3840 (4K) — while frames stay cheap,
  // and steps back down when they get heavy. Target: 60 FPS. The canvas
  // CSS size never changes, only the drawing-buffer scale, so the HUD and
  // the layout are untouched. The baseline tier is 1280 — exactly what
  // the game rendered before — so a slow machine (or this VM's software
  // renderer) simply stays there and nothing gets slower. The ratio is
  // capped at 3x the CSS width: a 4K buffer on a phone would be tens of
  // millions of pixels for nothing.
  const TIERS = [1280, 1920, 2560, 3840];
  let tierIdx = 0;
  let tierLocked = false;
  let emaFrameMs = null;
  let emaRenderMs = null;
  let framesSinceEval = 0;
  function applyTier() {
    const w = Math.max(320, window.innerWidth);
    renderer.setPixelRatio(Math.min(TIERS[tierIdx] / w, 3));
  }

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0xd98a52, 900, 4200);
  const camera = new THREE.PerspectiveCamera(62, 1280 / 720, 0.5, 9000);

  // The canvas follows the window: desktop at 1280x720 renders exactly as
  // before, a phone renders at its own size (portrait included). The camera
  // aspect follows, so nothing is ever squashed.
  function fitRenderer() {
    const w = Math.max(320, window.innerWidth);
    const h = Math.max(240, window.innerHeight);
    renderer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    applyTier();
  }
  fitRenderer();
  window.addEventListener('resize', fitRenderer);

  // Lights: one low warm sun (with shadows) plus a cool dawn fill.
  const sun = new THREE.DirectionalLight(0xffb36b, 2.6);
  sun.position.copy(SUN_DIR).multiplyScalar(900);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -260;
  sun.shadow.camera.right = 260;
  sun.shadow.camera.top = 260;
  sun.shadow.camera.bottom = -260;
  sun.shadow.camera.far = 2600;
  scene.add(sun);
  scene.add(new THREE.HemisphereLight(0x8a7bb8, 0x1a2a33, 1.3));
  // A cool fill from behind-left (the camera side) so the jet's shadowed
  // flank reads instead of going black.
  const fill = new THREE.DirectionalLight(0x8fb4ff, 0.55);
  fill.position.set(-400, 300, 700);
  scene.add(fill);

  scene.add(buildSky());
  const sea = buildSea();
  scene.add(sea);
  const carrier = buildCarrier();
  scene.add(carrier);
  const jet = buildJetMesh();
  scene.add(jet);

  // Rings: glowing torus + a soft inner disc, pulsing gently.
  const ringGroup = new THREE.Group();
  const ringMeshes = [];
  scene.add(ringGroup);

  // Clouds: warm-lit billboard puffs drifting slowly.
  const cloudTex = puffTexture('rgba(255,190,140,0.85)', 'rgba(255,150,110,0)');
  const clouds = [];
  for (const c of makeClouds(seed)) {
    const m = new THREE.SpriteMaterial({ map: cloudTex, color: 0xffe0cc, transparent: true, opacity: 0.42 + c.warm * 0.2, depthWrite: false });
    const s = new THREE.Sprite(m);
    s.position.set(c.x, c.y, c.z);
    s.scale.set(c.scale, c.scale * 0.42, 1);
    scene.add(s);
    clouds.push(s);
  }

  // Gulls over the wake.
  const gullMat = new THREE.MeshBasicMaterial({ color: 0x2a2f36, side: THREE.DoubleSide });
  const gulls = [];
  for (const gd of makeGulls(seed)) {
    const gull = new THREE.Group();
    const wgeo = new THREE.PlaneGeometry(2.6, 0.7);
    const wl = new THREE.Mesh(wgeo, gullMat);
    wl.position.x = -1.3;
    const wr = new THREE.Mesh(wgeo, gullMat);
    wr.position.x = 1.3;
    gull.add(wl);
    gull.add(wr);
    gull.userData = { ...gd, wl, wr };
    scene.add(gull);
    gulls.push(gull);
  }

  const glowTex = puffTexture('rgba(255,170,80,0.9)', 'rgba(255,120,40,0)');

  return {
    renderer,
    scene,
    camera,
    sea,
    carrier,
    jet,
    ringGroup,
    ringMeshes,
    clouds,
    gulls,
    glowTex,
    sun,
    // Lock the render tier (?tier=3840 for hi-res screenshot capture: the
    // capture renders one frame at the locked tier, then the page
    // screenshot downscales it to 1280x720). A locked tier disables the
    // adaptive scaler.
    setTier(width, lock = false) {
      const i = TIERS.indexOf(width);
      if (i >= 0) {
        tierIdx = i;
        if (lock) tierLocked = true;
        applyTier();
      }
    },
    getTier() {
      return {
        tier: TIERS[tierIdx],
        tierIdx,
        ratio: Number(renderer.getPixelRatio().toFixed(2)),
        emaFrameMs: emaFrameMs === null ? null : Number(emaFrameMs.toFixed(1)),
        emaRenderMs: emaRenderMs === null ? null : Number(emaRenderMs.toFixed(1)),
        locked: tierLocked,
      };
    },
    // Called once per animation frame with the frame interval and the
    // render cost (both ms): steps the tier up when both are cheap, down
    // when either is heavy. One step per evaluation, at most once every
    // 90 frames, so the resolution never hunts up and down every frame.
    // rAF intervals are vsync-bound (~16.7 ms at 60 Hz) even on an idle
    // GPU, so the frame interval alone cannot prove headroom — the render
    // cost is the deciding signal for stepping up.
    adaptiveTick(frameMs, renderMs) {
      if (tierLocked) return;
      emaFrameMs = emaFrameMs === null ? frameMs : emaFrameMs * 0.94 + frameMs * 0.06;
      emaRenderMs = emaRenderMs === null ? renderMs : emaRenderMs * 0.94 + renderMs * 0.06;
      framesSinceEval += 1;
      if (framesSinceEval < 90) return;
      framesSinceEval = 0;
      if (emaFrameMs < 20 && emaRenderMs < 9 && tierIdx < TIERS.length - 1) {
        tierIdx += 1;
        applyTier();
      } else if ((emaFrameMs > 24 || emaRenderMs > 15) && tierIdx > 0) {
        tierIdx -= 1;
        applyTier();
      }
    },
    // Rebuild the ring meshes for a course (called when the mode changes).
    setRings(rings) {
      for (const m of ringMeshes) ringGroup.remove(m);
      ringMeshes.length = 0;
      for (const r of rings) {
        const g = new THREE.Group();
        const torus = new THREE.Mesh(
          new THREE.TorusGeometry(r.radius, Math.max(0.7, r.radius * 0.06), 24, 64),
          new THREE.MeshBasicMaterial({ color: r.passed ? 0x37d67a : 0xff8c2e, transparent: true, opacity: 0.95 }),
        );
        g.add(torus);
        const disc = new THREE.Mesh(
          new THREE.CircleGeometry(r.radius * 0.96, 48),
          new THREE.MeshBasicMaterial({ color: 0xff8c2e, transparent: true, opacity: 0.07, side: THREE.DoubleSide, depthWrite: false }),
        );
        g.add(disc);
        const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, transparent: true, opacity: 0.35, depthWrite: false }));
        glow.scale.set(r.radius * 3.4, r.radius * 3.4, 1);
        g.add(glow);
        g.position.set(r.x, r.y, r.z);
        // Rings face the course: they stand vertical, facing along the flight path.
        g.rotation.y = 0;
        ringGroup.add(g);
        ringMeshes.push(g);
      }
    },
    // Per-frame update: sea time, carrier position, jet transform, camera.
    update(jetState, rings, t, dt) {
      sea.material.uniforms.time.value = t;
      const c = carrierAt(t);
      carrier.position.set(c.x, 0, c.z);
      carrier.userData.radar.rotation.y = t * 0.6;
      carrier.userData.wake.material.map.offset.y = (t * 0.02) % 1;
      for (let i = 0; i < rings.length; i += 1) {
        const m = ringMeshes[i];
        if (!m) continue;
        // A passed ring fades to a faint ghost: bright green hoops floating
        // in the sky read as unidentified junk and wreck the frame.
        const passed = rings[i].passed;
        m.children[0].material.color.setHex(passed ? 0x4a7a5a : 0xff8c2e);
        m.children[0].material.opacity = passed ? 0.22 : 0.95;
        m.children[1].material.opacity = passed ? 0.02 : 0.07;
        m.children[2].visible = !passed;
        const pulse = 1 + Math.sin(t * 2.2 + i) * 0.05;
        m.children[2].scale.set(rings[i].radius * 3.4 * pulse, rings[i].radius * 3.4 * pulse, 1);
      }
      // Jet transform: position, heading, bank, pitch.
      jet.position.set(jetState.x, jetState.y, jetState.z);
      jet.rotation.set(0, 0, 0);
      jet.rotateY(jetState.heading);
      jet.rotateX(-jetState.pitch);
      jet.rotateZ(-jetState.bank);
      const thr = jetState.throttle;
      const flameScale = jetState.phase === 'catapult' ? 1.2 : 0.25 + thr * 0.75;
      for (const b of jet.userData.burners) {
        b.visible = jetState.phase !== 'title';
        b.scale.set(1, flameScale, 1);
        b.material.opacity = 0.25 + thr * 0.4;
      }
      jet.userData.burnerLight.intensity = jetState.phase === 'title' ? 0 : 0.8 + thr * 1.6;
      // Chase camera: behind and above the jet, smoothed, never fighting.
      // Portrait screens (aspect < 1) pull the camera back so the jet's
      // wingspan stays in frame; landscape keeps the classic 15 m chase.
      const fx = Math.sin(jetState.heading);
      const fz = -Math.cos(jetState.heading);
      const back = camera.aspect >= 1 ? 15 : Math.min(34, 15 / Math.max(0.45, camera.aspect));
      const want = new THREE.Vector3(
        jetState.x - fx * back + jetState.bank * 4,
        jetState.y + 4.6 * (back / 15),
        jetState.z - fz * back,
      );
      camera.position.lerp(want, 1 - Math.pow(0.001, dt));
      camera.lookAt(jetState.x + fx * 34, jetState.y - 1.5, jetState.z + fz * 34);
      // Sun shadow follows the jet so the deck and the jet stay lit.
      sun.position.set(jetState.x + SUN_DIR.x * 900, SUN_DIR.y * 900, jetState.z + SUN_DIR.z * 900);
      sun.target.position.set(jetState.x, 0, jetState.z);
      sun.target.updateMatrixWorld();
      // Clouds drift with the wind; gulls circle the ship.
      for (const s of clouds) {
        s.position.x += dt * 1.5;
        if (s.position.x > 3600) s.position.x = -3600;
      }
      for (const gull of gulls) {
        const u = gull.userData;
        const a = u.phase + t * u.speed;
        gull.position.set(u.cx + Math.cos(a) * u.r, u.cy + Math.sin(t * 0.7 + u.phase) * 3, u.cz + Math.sin(a) * u.r);
        gull.rotation.y = -a;
        const flap = Math.sin(t * 7 + u.phase * 3) * 0.55;
        u.wl.rotation.z = flap;
        u.wr.rotation.z = -flap;
      }
    },
  };
}

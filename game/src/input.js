// STEEL DECK — Carrier Ops. Input: keyboard + mouse steering, pause, mute,
// and the touch controls (virtual stick + throttle slider, phones/tablets).
// Mouse and touch are kept apart on purpose: the mouse steer only answers
// pointerType mouse, the stick/slider only answer touch/pen — a touch drag
// can never leak into the mouse steer, and a mouse can never drive the stick.
export function makeInput(onPause, onMute) {
  const keys = new Set();
  let mouseX = 0; // -1 (left edge) .. 1 (right edge)
  let mouseActive = false;
  let lastMouseT = 0;
  let lastThrottle = 0;

  // --- Touch state (only alive on coarse-pointer devices; the touch UI is
  // display:none on desktop, so these stay at their defaults there).
  let joyActive = false;
  let joyBank = 0;
  let joyPitch = 0;
  let joyPointerId = null;
  let touchThrottle = null; // absolute 0..1 from the slider/buttons; null = keyboard owns it
  let touchThrottleActive = false;
  const joyZone = document.getElementById('joy-zone');
  const joyKnob = document.getElementById('joy-knob');
  const thrTrack = document.getElementById('thr-track');
  const thrThumb = document.getElementById('thr-thumb');
  const thrFillTouch = document.getElementById('thr-fill-touch');

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function key(e) {
    // Lowercase every key: 'Escape' -> 'escape', 'ArrowUp' -> 'arrowup',
    // so the comparisons below never miss on capitalisation.
    return e.key.toLowerCase();
  }

  window.addEventListener('keydown', (e) => {
    const k = key(e);
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) e.preventDefault();
    if (k === 'escape') onPause();
    else if (k === 'm') onMute();
    else {
      // W/S take the throttle back from the touch slider (hybrid devices).
      if (k === 'w' || k === 's') { touchThrottleActive = false; touchThrottle = null; }
      keys.add(k);
    }
  });
  window.addEventListener('keyup', (e) => keys.delete(key(e)));
  window.addEventListener('blur', () => keys.clear());
  // Mouse steer: pointermove, mouse pointers only — touch drags never reach here.
  window.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse') return;
    mouseX = (e.clientX / window.innerWidth) * 2 - 1;
    mouseActive = true;
    lastMouseT = performance.now();
  });

  // --- Virtual stick: drag = bank + pitch, small dead zone, springs back.
  function joyUpdate(e) {
    const rect = joyZone.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const r = rect.width / 2;
    let dx = (e.clientX - cx) / r;
    let dy = (e.clientY - cy) / r;
    const len = Math.hypot(dx, dy);
    if (len > 1) { dx /= len; dy /= len; }
    const dead = 0.12;
    if (len < dead) { dx = 0; dy = 0; }
    else {
      const s = (len - dead) / (1 - dead);
      dx = (dx / len) * s;
      dy = (dy / len) * s;
    }
    joyBank = dx;
    joyPitch = -dy; // push up = climb, pull back = descend
    if (joyKnob) joyKnob.style.transform = `translate(${dx * 36}px, ${dy * 36}px)`;
  }
  function joyEnd(e) {
    if (e.pointerId !== joyPointerId) return;
    joyActive = false;
    joyPointerId = null;
    joyBank = 0;
    joyPitch = 0;
    if (joyKnob) joyKnob.style.transform = '';
  }
  if (joyZone) {
    joyZone.addEventListener('pointerdown', (e) => {
      if (e.pointerType !== 'touch' && e.pointerType !== 'pen') return;
      e.preventDefault();
      joyActive = true;
      joyPointerId = e.pointerId;
      try { joyZone.setPointerCapture(e.pointerId); } catch { /* synthetic events */ }
      joyUpdate(e);
    });
    joyZone.addEventListener('pointermove', (e) => {
      if (!joyActive || e.pointerId !== joyPointerId) return;
      joyUpdate(e);
    });
    joyZone.addEventListener('pointerup', joyEnd);
    joyZone.addEventListener('pointercancel', joyEnd);
  }

  // --- Throttle slider: drag up = more throttle. +/- buttons step 10%.
  function thrSetFromEvent(e) {
    const rect = thrTrack.getBoundingClientRect();
    touchThrottle = clamp(1 - (e.clientY - rect.top) / rect.height, 0, 1);
    touchThrottleActive = true;
    syncThrUI(touchThrottle);
  }
  function syncThrUI(v) {
    if (!thrThumb || !thrFillTouch) return;
    thrThumb.style.bottom = `${v * 100}%`;
    thrFillTouch.style.height = `${v * 100}%`;
  }
  if (thrTrack) {
    thrTrack.addEventListener('pointerdown', (e) => {
      if (e.pointerType !== 'touch' && e.pointerType !== 'pen') return;
      e.preventDefault();
      try { thrTrack.setPointerCapture(e.pointerId); } catch { /* synthetic events */ }
      thrSetFromEvent(e);
    });
    thrTrack.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'touch' && e.pointerType !== 'pen') return;
      if (e.buttons === 0) return;
      thrSetFromEvent(e);
    });
  }
  const thrPlus = document.getElementById('thr-plus');
  const thrMinus = document.getElementById('thr-minus');
  if (thrPlus) thrPlus.addEventListener('click', () => { touchThrottle = clamp(lastThrottle + 0.1, 0, 1); touchThrottleActive = true; syncThrUI(touchThrottle); });
  if (thrMinus) thrMinus.addEventListener('click', () => { touchThrottle = clamp(lastThrottle - 0.1, 0, 1); touchThrottleActive = true; syncThrUI(touchThrottle); });

  return {
    // Returns { throttle, bank, pitch } in the jet's control ranges.
    // `throttle` here is the target throttle 0..1 (W/S adjust it smoothly).
    read(dt, throttle) {
      lastThrottle = throttle;
      let nextThrottle = throttle;
      if (touchThrottleActive && touchThrottle !== null) {
        nextThrottle = touchThrottle; // slider/buttons own the throttle
      } else {
        if (keys.has('w')) nextThrottle = Math.min(1, throttle + dt * 0.9);
        if (keys.has('s')) nextThrottle = Math.max(0, throttle - dt * 0.9);
      }
      let bank = 0;
      if (keys.has('a') || keys.has('arrowleft')) bank -= 1;
      if (keys.has('d') || keys.has('arrowright')) bank += 1;
      if (bank === 0 && mouseActive && performance.now() - lastMouseT < 2500) {
        bank = Math.max(-1, Math.min(1, mouseX * 1.4));
      }
      let pitch = 0;
      if (keys.has('arrowup')) pitch += 1;
      if (keys.has('arrowdown')) pitch -= 1;
      // Virtual stick adds on top of keys/mouse, clamped to the same range.
      bank = clamp(bank + joyBank, -1, 1);
      pitch = clamp(pitch + joyPitch, -1, 1);
      // Keep the touch slider thumb showing the live throttle (touch only).
      if (document.body.classList.contains('touch')) syncThrUI(nextThrottle);
      return { throttle: nextThrottle, bank, pitch };
    },
    clear() {
      keys.clear();
    },
    // Read-only touch state for the automated checks (window.__steelDeck).
    touchState() {
      return { joyActive, joyBank: Number(joyBank.toFixed(2)), joyPitch: Number(joyPitch.toFixed(2)), touchThrottle: touchThrottle === null ? null : Number(touchThrottle.toFixed(2)), touchThrottleActive };
    },
  };
}

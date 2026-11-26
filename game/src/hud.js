// STEEL DECK — Carrier Ops. The HUD: glossy naval panels, the meatball
// (optical landing aid) on final, and the title / pause / win / crash screens.
import { carrierAt } from './sea.js';
import { DECK_HEIGHT } from './config.js';

function $(id) {
  return document.getElementById(id);
}

function fmtTime(t) {
  const m = Math.floor(t / 60);
  const s = Math.floor(t % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

function fmtHdg(h) {
  let d = Math.round(((h * 180) / Math.PI) % 360);
  if (d <= 0) d += 360;
  return String(d).padStart(3, '0');
}

export function makeHud(modeName) {
  const els = {
    alt: $('hud-alt'),
    spd: $('hud-spd'),
    hdg: $('hud-hdg'),
    rings: $('hud-rings'),
    time: $('hud-time'),
    score: $('hud-score'),
    thrPct: $('thr-pct'),
    thrFill: $('throttle-fill'),
    fuelPct: $('fuel-pct'),
    fuelFill: $('fuel-fill'),
    dmgPct: $('dmg-pct'),
    dmgFill: $('damage-fill'),
    mode: $('hud-mode'),
    compass: $('compass-strip'),
    ringArrow: $('ring-arrow'),
    ringText: $('ring-text'),
    message: $('message'),
    hint: $('hint'),
    ball: $('meatball'),
    ballDot: $('ball-dot'),
    wire: $('wire-call'),
    title: $('screen-title'),
    pause: $('screen-pause'),
    win: $('screen-win'),
    crash: $('screen-crash'),
    winLines: $('win-lines'),
    winSub: $('win-sub'),
    crashHead: $('crash-head'),
    crashSub: $('crash-sub'),
    status: $('status'),
  };
  els.mode.textContent = modeName;

  let lastAlarm = 0;
  return {
    update(j, rings, t, onAlarm) {
      els.alt.textContent = Math.max(0, Math.round(j.y * 3.28));
      els.spd.textContent = Math.round(j.speed * 1.94);
      els.hdg.textContent = fmtHdg(j.heading);
      els.rings.textContent = `${j.ringsPassed}/${rings.length}`;
      els.time.textContent = fmtTime(j.time);
      els.score.textContent = j.score.toLocaleString('en-US');
      els.thrPct.textContent = `${Math.round(j.throttle * 100)}%`;
      els.thrFill.style.width = `${j.throttle * 100}%`;
      els.fuelPct.textContent = `${Math.round(j.fuel)}%`;
      els.fuelFill.style.width = `${j.fuel}%`;
      els.fuelFill.style.background = j.fuel < 20 ? 'linear-gradient(90deg,#ff3b30,#ff7847)' : 'linear-gradient(90deg,#37d67a,#a5e34d)';
      els.dmgPct.textContent = `${Math.round(j.damage)}%`;
      els.dmgFill.style.width = `${j.damage}%`;
      // Compass strip: the cardinal points slide with the heading.
      const deg = ((j.heading * 180) / Math.PI + 360) % 360;
      const pts = ['N', '030', '060', 'E', '120', '150', 'S', '210', '240', 'W', '300', '330'];
      const idx = Math.round(deg / 30) % 12;
      els.compass.textContent = `${pts[(idx + 11) % 12]}  ·  ${pts[idx]}  ·  ${pts[(idx + 1) % 12]}`;
      // Next-ring callout with a direction arrow.
      const next = rings[j.ringsPassed];
      if (next) {
        const d = Math.hypot(next.x - j.x, next.y - j.y, next.z - j.z);
        const bearing = Math.atan2(next.x - j.x, -(next.z - j.z));
        let rel = ((bearing - j.heading) * 180) / Math.PI;
        while (rel > 180) rel -= 360;
        while (rel < -180) rel += 360;
        els.ringArrow.textContent = rel < -45 ? '◀' : rel > 45 ? '▶' : '▲';
        els.ringText.textContent = `RING ${j.ringsPassed + 1} · ${Math.round(d)}m`;
      } else {
        els.ringArrow.textContent = '▼';
        els.ringText.textContent = 'CALL THE BALL — LAND IT';
      }
      // Centre message (ring calls, catapult, bolter) fades on its own timer.
      if (j.messageT > 0 && j.message) {
        els.message.textContent = j.message;
        els.message.style.opacity = '1';
      } else {
        els.message.style.opacity = '0';
      }
      // The meatball: on final it shows the glide slope — high, on, or low.
      // Off final it hides, so the HUD stays clean mid-course.
      if (j.phase === 'approach') {
        const c = carrierAt(t);
        const distWire = Math.max(0, j.z - (c.z + 16));
        const wantY = DECK_HEIGHT + 1.0 + distWire * 0.08;
        const err = j.y - wantY;
        els.ball.classList.remove('hidden');
        const dotY = err > 6 ? -26 : err < -6 ? 26 : 0;
        els.ballDot.style.transform = `translate(-50%, ${dotY}px)`;
        els.ballDot.style.background = err > 6 || err < -6 ? '#ff5a3c' : '#ffd23f';
        els.wire.textContent = j.bolters > 0 ? `BOLTER ×${j.bolters} — FLY IT BACK` : 'BALL · ON GLIDE SLOPE';
      } else {
        els.ball.classList.add('hidden');
        els.wire.textContent = '';
      }
      if (j.fuel < 20 && j.fuel > 0 && t - lastAlarm > 5) {
        lastAlarm = t;
        if (onAlarm) onAlarm();
      }
    },
    show(screen) {
      for (const [name, el] of [['title', els.title], ['pause', els.pause], ['win', els.win], ['crash', els.crash]]) {
        el.classList.toggle('hidden', name !== screen);
      }
    },
    setMode(name) {
      els.mode.textContent = name;
    },
    hideAll() {
      for (const el of [els.title, els.pause, els.win, els.crash]) el.classList.add('hidden');
    },
    winScreen(lines, total, sub) {
      els.winSub.textContent = sub;
      els.winLines.innerHTML = lines.map(([label, note, val]) =>
        `<div class="score-line"><span>${label} <span style="color:#9fc3e8">${note}</span></span><b>${val > 0 ? '+' : ''}${val.toLocaleString('en-US')}</b></div>`,
      ).join('') +
        `<div class="score-line" style="border-top:1px solid rgba(255,255,255,.25);margin-top:6px;padding-top:6px"><span>TOTAL</span><b>${total.toLocaleString('en-US')}</b></div>`;
      this.show('win');
    },
    crashScreen(head, sub) {
      els.crashHead.textContent = head;
      els.crashSub.textContent = sub;
      this.show('crash');
    },
    setStatus(text) {
      els.status.textContent = text;
    },
  };
}

// STEEL DECK — Carrier Ops. WebAudio sounds, all synthesized: no audio files.
// Engine hum follows the throttle, the catapult is a steam rush, the wire is
// a thunk, rings chime, low fuel nags, and a trap earns a short fanfare.
export function makeAudio() {
  let ctx = null;
  let engineOsc = null;
  let engineGain = null;
  let engineFilter = null;
  let roarGain = null;
  let roarFilter = null;
  let windGain = null;
  let windFilter = null;
  let ambGain = null;
  let noiseBuf = null;
  let muted = false;
  let lastStall = 0;
  let lastTargets = { engine: 0, engineFreq: 55, wind: 0, ambient: 0, music: 0 };

  // Background music: a slow cinematic loop for dawn carrier ops — pad
  // chords, one sparse melody note per bar, a soft low pulse. All
  // synthesized, no files. 8 bars x 2 s = a 16 s loop that wraps cleanly:
  // every voice fades in slow and releases into the next bar, so there is
  // no seam and no click. The whole loop rides one musicGain whose target
  // stays at 0.012–0.035 — roughly a fifth of the engine's peak — so the
  // engine, wind and effects always sit on top of the music.
  const BAR = 2.0;
  const CHORDS = [
    { name: 'Am9', freqs: [110.0, 130.81, 164.81, 246.94] },
    { name: 'Fmaj7', freqs: [87.31, 110.0, 130.81, 164.81] },
    { name: 'Cmaj7', freqs: [130.81, 164.81, 196.0, 246.94] },
    { name: 'G', freqs: [98.0, 123.47, 146.83, 196.0] },
    { name: 'Am9', freqs: [110.0, 130.81, 164.81, 246.94] },
    { name: 'Fmaj7', freqs: [87.31, 110.0, 130.81, 164.81] },
    { name: 'Dm7', freqs: [146.83, 174.61, 220.0, 261.63] },
    { name: 'E', freqs: [82.41, 103.83, 123.47, 164.81] },
  ];
  // One melody note per bar, A-minor pentatonic, played halfway through
  // the bar so it answers the chord instead of crowding it.
  const MELODY = [440.0, 523.25, 659.25, 783.99, 880.0, 659.25, 587.33, 523.25];
  let musicOn = true;
  let musicGain = null;
  let musicNextBar = null;
  let musicBar = 0;
  let musicNotes = 0;
  // Intensity: the music follows the sortie — calm on the menu, a touch
  // louder once airborne, TENSE when the sortie is in danger (fuel under
  // 25%, any damage, the last two rings, or the final approach), then
  // resolving calm on the trap and fading out on a crash. `tension` is
  // smoothed in JS (tau ~0.7 s) so the danger layer crossfades in and out
  // instead of snapping — and so the automated check can watch it move
  // even on this VM's frozen audio clock.
  let tensionGain = null;
  let tension = 0;
  let tensionTarget = 0;
  let intensity = 'title';
  let lastFrameNow = 0;

  // Schedule one bar of the loop starting at `t0` (audio-clock time).
  function scheduleBar(bar, t0) {
    const chord = CHORDS[bar];
    for (const freq of chord.freqs) {
      const o = ctx.createOscillator();
      o.type = 'triangle';
      o.frequency.value = freq;
      const g = ctx.createGain();
      // Slow swell in, then a long release that overlaps the next bar —
      // the crossfade is what makes the loop seamless.
      g.gain.setValueAtTime(0, t0);
      g.gain.linearRampToValueAtTime(0.5, t0 + 1.2);
      g.gain.setValueAtTime(0.5, t0 + BAR);
      g.gain.linearRampToValueAtTime(0, t0 + BAR + 1.2);
      o.connect(g);
      g.connect(musicGain);
      o.start(t0);
      o.stop(t0 + BAR + 1.3);
      musicNotes += 1;
    }
    // Sparse melody: one soft sine, halfway through the bar. In danger
    // it jumps an octave — the same tune, suddenly urgent.
    const m = ctx.createOscillator();
    m.type = 'sine';
    m.frequency.value = MELODY[bar] * (tension > 0.5 ? 2 : 1);
    const mg = ctx.createGain();
    const mt = t0 + 1.0;
    mg.gain.setValueAtTime(0, mt);
    mg.gain.linearRampToValueAtTime(0.35, mt + 0.4);
    mg.gain.exponentialRampToValueAtTime(0.001, mt + 1.6);
    m.connect(mg);
    mg.connect(musicGain);
    m.start(mt);
    m.stop(mt + 1.7);
    musicNotes += 1;
    // Soft low pulse on the downbeat: a 55 Hz sine that blooms and dies.
    const p = ctx.createOscillator();
    p.type = 'sine';
    p.frequency.value = 55;
    const pg = ctx.createGain();
    pg.gain.setValueAtTime(0.001, t0);
    pg.gain.linearRampToValueAtTime(0.5, t0 + 0.08);
    pg.gain.exponentialRampToValueAtTime(0.001, t0 + 1.2);
    p.connect(pg);
    pg.connect(musicGain);
    p.start(t0);
    p.stop(t0 + 1.3);
    musicNotes += 1;
    // Danger layer, booked only while the tension is up: a second pulse
    // on the half-bar (the heartbeat doubles), plus a dissonant shimmer
    // a tritone above the chord root. Both ride the tension bus, so when
    // the danger passes the layer crossfades out instead of cutting off
    // mid-note — and when the music is switched off or muted, the bus
    // drops to silence with it.
    if (tension > 0.3) {
      const p2 = ctx.createOscillator();
      p2.type = 'sine';
      p2.frequency.value = 110;
      const p2g = ctx.createGain();
      p2g.gain.setValueAtTime(0.001, t0 + 1.0);
      p2g.gain.linearRampToValueAtTime(0.35 * tension, t0 + 1.08);
      p2g.gain.exponentialRampToValueAtTime(0.001, t0 + 2.2);
      p2.connect(p2g);
      p2g.connect(tensionGain);
      p2.start(t0 + 1.0);
      p2.stop(t0 + 2.3);
      musicNotes += 1;
      const s = ctx.createOscillator();
      s.type = 'sine';
      s.frequency.value = chord.freqs[0] * 1.4142; // tritone above the root
      const sg = ctx.createGain();
      sg.gain.setValueAtTime(0, t0);
      sg.gain.linearRampToValueAtTime(0.1 * tension, t0 + 0.9);
      sg.gain.setValueAtTime(0.1 * tension, t0 + BAR);
      sg.gain.linearRampToValueAtTime(0, t0 + BAR + 1.0);
      s.connect(sg);
      sg.connect(tensionGain);
      s.start(t0);
      s.stop(t0 + BAR + 1.1);
      musicNotes += 1;
    }
  }

  function ensure() {
    if (ctx) return ctx;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 1.2, ctx.sampleRate);
    const data = noiseBuf.getChannelData(0);
    for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
    // Engine: a detuned sawtooth pair through a low-pass — the jet's roar.
    engineOsc = ctx.createOscillator();
    engineOsc.type = 'sawtooth';
    engineOsc.frequency.value = 55;
    const osc2 = ctx.createOscillator();
    osc2.type = 'sawtooth';
    osc2.frequency.value = 55.7;
    engineFilter = ctx.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.value = 320;
    engineGain = ctx.createGain();
    engineGain.gain.value = 0;
    engineOsc.connect(engineFilter);
    osc2.connect(engineFilter);
    engineFilter.connect(engineGain);
    engineGain.connect(ctx.destination);
    engineOsc.start();
    osc2.start();
    // Roar body: looped noise through a band-pass that opens with throttle.
    const roarSrc = ctx.createBufferSource();
    roarSrc.buffer = noiseBuf;
    roarSrc.loop = true;
    roarFilter = ctx.createBiquadFilter();
    roarFilter.type = 'bandpass';
    roarFilter.frequency.value = 420;
    roarFilter.Q.value = 0.7;
    roarGain = ctx.createGain();
    roarGain.gain.value = 0;
    roarSrc.connect(roarFilter);
    roarFilter.connect(roarGain);
    roarGain.connect(ctx.destination);
    roarSrc.start();
    // Wind: looped noise, high band-pass — the hiss follows airspeed.
    const windSrc = ctx.createBufferSource();
    windSrc.buffer = noiseBuf;
    windSrc.loop = true;
    windSrc.playbackRate.value = 1.7;
    windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 700;
    windFilter.Q.value = 0.5;
    windGain = ctx.createGain();
    windGain.gain.value = 0;
    windSrc.connect(windFilter);
    windFilter.connect(windGain);
    windGain.connect(ctx.destination);
    windSrc.start();
    // Menu ambient: distant surf — the same noise slowed down, low-passed,
    // its level breathing slowly like waves on a hull.
    const ambSrc = ctx.createBufferSource();
    ambSrc.buffer = noiseBuf;
    ambSrc.loop = true;
    ambSrc.playbackRate.value = 0.35;
    const ambFilter = ctx.createBiquadFilter();
    ambFilter.type = 'lowpass';
    ambFilter.frequency.value = 300;
    ambGain = ctx.createGain();
    ambGain.gain.value = 0;
    ambSrc.connect(ambFilter);
    ambFilter.connect(ambGain);
    ambGain.connect(ctx.destination);
    ambSrc.start();
    // Music bus: every music voice lands here, so one target sets the
    // whole loop's level (and the master mute can silence it instantly).
    musicGain = ctx.createGain();
    musicGain.gain.value = 0;
    musicGain.connect(ctx.destination);
    // Tension bus: the danger layer (half-bar pulse, dissonant shimmer)
    // rides here, so it can fade in and out independently of the calm
    // loop underneath it.
    tensionGain = ctx.createGain();
    tensionGain.gain.value = 0;
    tensionGain.connect(ctx.destination);
    return ctx;
  }

  function blip(freq, dur, type, vol, when = 0) {
    if (!ctx || muted) return;
    const t0 = ctx.currentTime + when;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(vol, t0 + 0.02);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    o.connect(g);
    g.connect(ctx.destination);
    o.start(t0);
    o.stop(t0 + dur + 0.05);
  }

  function noiseBurst(dur, vol, filterFreq) {
    if (!ctx || muted) return;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = filterFreq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
    src.connect(f);
    f.connect(g);
    g.connect(ctx.destination);
    src.start();
    src.stop(ctx.currentTime + dur);
  }

  // A low thud: a sine that falls from `from` Hz to `to` Hz.
  function thud(from, to, dur, vol) {
    if (!ctx || muted) return;
    const t0 = ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(from, t0);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t0 + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    o.connect(g);
    g.connect(ctx.destination);
    o.start(t0);
    o.stop(t0 + dur + 0.05);
  }

  // Wire screech: a metallic sawtooth sliding down, like a hook on steel.
  function screech() {
    if (!ctx || muted) return;
    const t0 = ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(2100, t0);
    o.frequency.exponentialRampToValueAtTime(750, t0 + 0.28);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.11, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.3);
    o.connect(g);
    g.connect(ctx.destination);
    o.start(t0);
    o.stop(t0 + 0.35);
  }

  // A descending two-note sting for a lost sortie.
  function sting() {
    blip(392, 0.35, 'triangle', 0.2);
    blip(311, 0.5, 'triangle', 0.2, 0.22);
    blip(233, 0.9, 'triangle', 0.18, 0.44);
  }

  // A noise whoosh whose band-pass sweeps from `from` Hz to `to` Hz.
  function whoosh(dur, vol, from, to) {
    if (!ctx || muted) return;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.Q.value = 1.1;
    f.frequency.setValueAtTime(from, ctx.currentTime);
    f.frequency.exponentialRampToValueAtTime(to, ctx.currentTime + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, ctx.currentTime);
    g.gain.linearRampToValueAtTime(vol, ctx.currentTime + dur * 0.25);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
    src.connect(f);
    f.connect(g);
    g.connect(ctx.destination);
    src.start();
    src.stop(ctx.currentTime + dur + 0.05);
  }

  return {
    unlock() {
      ensure();
      if (ctx && ctx.state === 'suspended') {
        // resume() rejects if the page navigates away mid-call; swallow it —
        // a rejected resume is not an error the player should ever see.
        ctx.resume().catch(() => {});
      }
    },
    setMuted(m) {
      muted = m;
      if (engineGain) engineGain.gain.value = m ? 0 : engineGain.gain.value;
      if (roarGain) roarGain.gain.value = 0;
      if (windGain) windGain.gain.value = 0;
      if (ambGain) ambGain.gain.value = 0;
      if (musicGain) musicGain.gain.value = m ? 0 : musicGain.gain.value;
      if (tensionGain) tensionGain.gain.value = m ? 0 : tensionGain.gain.value;
      if (m) musicNextBar = null; // stop scheduling while muted; restarts clean on unmute
    },
    isMuted() {
      return muted;
    },
    // Background music on/off (the MUSIC button). Turning it off also
    // drops the bus to silence and stops the scheduler.
    setMusicOn(on) {
      musicOn = on;
      if (!on) {
        if (musicGain) musicGain.gain.value = 0;
        if (tensionGain) tensionGain.gain.value = 0;
        musicNextBar = null;
      }
    },
    isMusicOn() {
      return musicOn;
    },
    // One call per animation frame from the game loop: drives every continuous
    // sound from the jet's live state. `j` is the jet, `paused` the pause flag.
    // Title screen: surf only. Flying: engine + wind follow throttle and
    // airspeed; slow and airborne means a stall warning. Paused / finished:
    // everything spins down.
    frame(j, paused, ringsTotal = 10) {
      if (!ctx) return;
      const t = ctx.currentTime;
      const flying = !paused && (j.phase === 'catapult' || j.phase === 'flying' || j.phase === 'approach' || j.phase === 'bolter');
      const speedN = Math.max(0, Math.min(1, j.speed / 128));
      const onTitle = j.phase === 'title';
      // Engine roar: idle rumble on deck, full-throated at catapult + full
      // throttle. Pitch and filter open with throttle and speed together.
      const engTarget = muted || !flying ? 0 : 0.03 + j.throttle * 0.05 + speedN * 0.06;
      const engFreq = 48 + j.throttle * 80 + speedN * 55;
      engineGain.gain.setTargetAtTime(engTarget, t, 0.15);
      engineOsc.frequency.setTargetAtTime(engFreq, t, 0.12);
      engineFilter.frequency.setTargetAtTime(280 + j.throttle * 520 + speedN * 420, t, 0.15);
      roarGain.gain.setTargetAtTime(muted || !flying ? 0 : 0.015 + j.throttle * 0.05 + speedN * 0.055, t, 0.15);
      roarFilter.frequency.setTargetAtTime(380 + j.throttle * 620 + speedN * 380, t, 0.15);
      // Wind hiss: nothing on deck, rising hard with airspeed.
      const windTarget = muted || !flying ? 0 : Math.max(0, speedN - 0.22) * 0.17;
      windGain.gain.setTargetAtTime(windTarget, t, 0.2);
      windFilter.frequency.setTargetAtTime(550 + speedN * 950, t, 0.2);
      // Surf on the menu: a slow swell, 0.03–0.07, breathing like waves.
      const ambTarget = muted || !onTitle ? 0 : 0.05 + 0.02 * Math.sin(performance.now() * 0.00045);
      if (ambGain) {
        ambGain.gain.setTargetAtTime(ambTarget, t, 0.4);
      }
      // Background music follows the sortie's intensity. Calm on the menu,
      // a touch louder once airborne, TENSE when the sortie is in danger —
      // fuel under 25%, any damage, the last two rings, or the final
      // approach to the carrier — then resolving calm on the trap and
      // fading out on a crash. The tension layer crossfades on its own
      // bus (smoothed in JS, tau ~0.7 s), never a hard cut, and the whole
      // loop stays well under the engine at every step (danger peaks at
      // 0.05 against the engine's ~0.14). The scheduler books bars ~1.2 s
      // ahead of the audio clock; if the clock fell behind (tab suspended,
      // or this VM's frozen clock) it re-anchors instead of piling up
      // bars, so the loop never stutters or floods the graph.
      const danger = flying && (j.fuel < 25 || j.damage > 0 || j.phase === 'approach' || j.ringsPassed >= Math.max(1, ringsTotal - 2));
      intensity = paused ? 'paused' : j.phase === 'title' ? 'title' : j.phase === 'trapped' ? 'win' : (j.phase === 'crashed' || j.phase === 'timeout') ? 'crash' : danger ? 'danger' : flying ? 'flying' : 'title';
      const musicActive = !muted && musicOn;
      tensionTarget = musicActive && intensity === 'danger' ? 1 : 0;
      const nowMs = performance.now();
      const dtMs = lastFrameNow ? Math.min(200, nowMs - lastFrameNow) : 16;
      lastFrameNow = nowMs;
      tension += (tensionTarget - tension) * (1 - Math.exp(-dtMs / 700));
      if (Math.abs(tensionTarget - tension) < 0.002) tension = tensionTarget;
      const MUSIC_TARGETS = { title: 0.025, flying: 0.035, danger: 0.05, win: 0.02, crash: 0.012, paused: 0.012 };
      const musicTarget = musicActive ? MUSIC_TARGETS[intensity] : 0;
      if (musicGain) musicGain.gain.setTargetAtTime(musicTarget, t, 0.3);
      if (tensionGain) tensionGain.gain.setTargetAtTime(tension, t, 0.3);
      if (musicActive) {
        if (musicNextBar === null || musicNextBar < t - 0.1) musicNextBar = t + 0.1;
        const horizon = t + 1.2;
        while (musicNextBar < horizon) {
          scheduleBar(musicBar, musicNextBar);
          musicNextBar += BAR;
          musicBar = (musicBar + 1) % CHORDS.length;
        }
      } else {
        musicNextBar = null;
      }
      lastTargets = { engine: engTarget, engineFreq: Math.round(engFreq), wind: windTarget, ambient: Number(ambTarget.toFixed(3)), music: musicTarget, intensity, tension: Number(tension.toFixed(2)) };
      // Stall warning: slow, airborne, still flying — two beeps, at most one
      // pair every 0.8 s, so it nags without drowning the engine.
      if (flying && j.airborne && j.speed < 30 && t - lastStall > 0.8) {
        lastStall = t;
        blip(1175, 0.12, 'square', 0.09);
        blip(1175, 0.12, 'square', 0.09, 0.18);
      }
    },
    // Distant surf on the menu. Safe to call before any gesture: the context
    // just stays suspended (and silent) until the player clicks or presses a key.
    ambient(on) {
      ensure();
      if (!ctx || muted) return;
      if (on) ambGain.gain.setTargetAtTime(0.05, ctx.currentTime, 0.5);
      else ambGain.gain.setTargetAtTime(0, ctx.currentTime, 0.3);
    },
    uiClick() {
      blip(660, 0.07, 'sine', 0.1);
      blip(880, 0.06, 'sine', 0.07, 0.03);
    },
    uiHover() {
      blip(1200, 0.03, 'sine', 0.035);
    },
    catapult() {
      whoosh(1.5, 0.5, 300, 2400);
      noiseBurst(1.4, 0.5, 900);
      blip(70, 0.9, 'sawtooth', 0.22);
      thud(130, 38, 0.4, 0.5);
    },
    ring(deadCenter) {
      blip(deadCenter ? 1320 : 880, 0.28, 'sine', 0.2);
      if (deadCenter) {
        blip(1760, 0.3, 'sine', 0.16, 0.09);
        blip(2217, 0.34, 'sine', 0.1, 0.18);
      }
    },
    trap() {
      screech();
      noiseBurst(0.25, 0.55, 300);
      thud(110, 40, 0.3, 0.5);
      blip(140, 0.4, 'square', 0.25);
      blip(523, 0.25, 'sine', 0.18, 0.12);
      blip(659, 0.25, 'sine', 0.18, 0.24);
      blip(784, 0.5, 'sine', 0.2, 0.36);
    },
    bolter() {
      blip(330, 0.3, 'square', 0.18);
      blip(247, 0.45, 'square', 0.18, 0.15);
      blip(196, 0.5, 'square', 0.16, 0.3);
      noiseBurst(0.4, 0.2, 1400);
    },
    alarm() {
      blip(980, 0.16, 'square', 0.12);
    },
    impact() {
      thud(150, 45, 0.25, 0.45);
      noiseBurst(0.3, 0.35, 500);
    },
    crash() {
      noiseBurst(0.9, 0.6, 240);
      blip(55, 0.9, 'sawtooth', 0.3);
      thud(120, 30, 0.8, 0.5);
      sting();
    },
    // Read-only levels for the automated sound check (window.__steelDeck).
    // `*Target` are the values frame() last computed — the live gains only
    // move when the context is actually running, and this VM's Firefox has
    // no audio device, so its context stays suspended and the live values
    // freeze; the targets prove the mapping all the same.
    levels() {
      if (!ctx) return { ctxState: 'none', engineGain: 0, engineFreq: 0, windGain: 0, ambientGain: 0, muted, musicOn, musicTarget: 0, musicGain: 0, musicBar: 0, musicNotes: 0, musicChord: CHORDS[0].name, musicIntensity: 'title', musicTension: 0, musicTensionTarget: 0, ...lastTargets };
      return {
        ctxState: ctx.state,
        engineGain: Number(engineGain.gain.value.toFixed(3)),
        engineFreq: Math.round(engineOsc.frequency.value),
        windGain: Number(windGain.gain.value.toFixed(3)),
        ambientGain: Number(ambGain.gain.value.toFixed(3)),
        muted,
        musicOn,
        musicTarget: lastTargets.music,
        musicGain: Number(musicGain.gain.value.toFixed(3)),
        musicBar,
        musicNotes,
        musicChord: CHORDS[musicBar].name,
        musicLoopBars: CHORDS.length,
        musicIntensity: intensity,
        musicTension: Number(tension.toFixed(2)),
        musicTensionTarget: tensionTarget,
        musicTensionGain: Number(tensionGain.gain.value.toFixed(3)),
        engineTarget: lastTargets.engine,
        engineFreqTarget: lastTargets.engineFreq,
        windTarget: lastTargets.wind,
        ambientTarget: lastTargets.ambient,
      };
    },
  };
}

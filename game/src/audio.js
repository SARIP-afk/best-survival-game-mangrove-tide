// All sound is synthesized with WebAudio: no audio files, no network, nothing
// to load. The context starts on the first gesture, as browsers require.
export function createSfx() {
  let ctx = null;
  let muted = false;
  let crackle = null;

  function ensure() {
    if (ctx) return ctx;
    try {
      const AC = window.AudioContext ?? window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      return ctx;
    } catch {
      return null;
    }
  }

  function tone(freq, dur, type, vol, slide) {
    if (muted) return;
    const c = ensure();
    if (!c) return;
    try {
      const o = c.createOscillator();
      const g = c.createGain();
      o.type = type ?? 'sine';
      o.frequency.setValueAtTime(freq, c.currentTime);
      if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, slide), c.currentTime + dur);
      g.gain.setValueAtTime(vol ?? 0.12, c.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + dur);
      o.connect(g);
      g.connect(c.destination);
      o.start();
      o.stop(c.currentTime + dur);
    } catch {
      // Sound is garnish: a failure here must never break the game.
    }
  }

  function noiseBurst(dur, vol, filterFreq) {
    if (muted) return;
    const c = ensure();
    if (!c) return;
    try {
      const len = Math.floor(c.sampleRate * dur);
      const buf = c.createBuffer(1, len, c.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
      const src = c.createBufferSource();
      src.buffer = buf;
      const f = c.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = filterFreq ?? 800;
      const g = c.createGain();
      g.gain.value = vol ?? 0.15;
      src.connect(f);
      f.connect(g);
      g.connect(c.destination);
      src.start();
    } catch {
      // As above: never break the game for a sound.
    }
  }

  return {
    unlock() {
      const c = ensure();
      if (c && c.state === 'suspended') c.resume().catch(() => {});
    },
    setMuted(value) {
      muted = value;
    },
    chop() {
      noiseBurst(0.09, 0.2, 500);
      tone(140, 0.08, 'triangle', 0.14, 70);
    },
    pickup() {
      tone(660, 0.09, 'sine', 0.1, 990);
    },
    hurt() {
      tone(220, 0.25, 'sawtooth', 0.12, 60);
    },
    craft() {
      tone(520, 0.08, 'sine', 0.1);
      setTimeout(() => tone(780, 0.1, 'sine', 0.1), 70);
    },
    eat() {
      tone(440, 0.07, 'sine', 0.09, 660);
    },
    kill() {
      tone(330, 0.16, 'square', 0.08, 90);
      noiseBurst(0.12, 0.12, 1200);
    },
    nightfall() {
      tone(196, 0.5, 'sine', 0.1, 98);
      tone(147, 0.6, 'sine', 0.07, 73);
    },
    dawn() {
      tone(262, 0.2, 'sine', 0.09, 392);
      tone(392, 0.3, 'sine', 0.09, 523);
    },
    startCrackle() {
      if (muted || crackle) return;
      const c = ensure();
      if (!c) return;
      try {
        const len = c.sampleRate * 2;
        const buf = c.createBuffer(1, len, c.sampleRate);
        const data = buf.getChannelData(0);
        for (let i = 0; i < len; i += 1) data[i] = Math.random() * 2 - 1;
        const src = c.createBufferSource();
        src.buffer = buf;
        src.loop = true;
        const f = c.createBiquadFilter();
        f.type = 'bandpass';
        f.frequency.value = 400;
        f.Q.value = 0.6;
        const g = c.createGain();
        g.gain.value = 0.02;
        src.connect(f);
        f.connect(g);
        g.connect(c.destination);
        src.start();
        crackle = { src, gain: g };
      } catch {
        crackle = null;
      }
    },
    setCrackle(on) {
      if (on) this.startCrackle();
      else if (crackle) {
        try {
          crackle.src.stop();
        } catch {
          // Already stopped.
        }
        crackle = null;
      }
    },
  };
}

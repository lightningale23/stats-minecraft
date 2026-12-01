/*
 * Tiny chiptune sound effects with the Web Audio API (no audio files).
 */
(function (root) {
  'use strict';

  const KEY = 'anyodds.muted';
  let ctx = null;
  let master = null;
  let muted = false;
  try { muted = localStorage.getItem(KEY) === '1'; } catch (e) { /* ignore */ }

  function ensure() {
    if (ctx) return ctx;
    const AC = root.AudioContext || root.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0.5;
    master.connect(ctx.destination);
    return ctx;
  }

  function tone(freq, dur, { type = 'square', vol = 0.08, slide = 0, delay = 0 } = {}) {
    if (muted || !ensure()) return;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slide) osc.frequency.linearRampToValueAtTime(Math.max(30, freq + slide), t0 + dur);
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(vol, t0 + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g).connect(master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  function noise(dur, { vol = 0.08, delay = 0, freq = 1200 } = {}) {
    if (muted || !ensure()) return;
    const t0 = ctx.currentTime + delay;
    const len = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const filt = ctx.createBiquadFilter();
    filt.type = 'lowpass';
    filt.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.value = vol;
    src.connect(filt).connect(g).connect(master);
    src.start(t0);
  }

  const notes = (seq, step, opts) => seq.forEach((f, i) => tone(f, step * 1.4, { ...opts, delay: i * step }));

  const Sound = {
    unlock() { if (ensure() && ctx.state === 'suspended') ctx.resume(); },
    get muted() { return muted; },
    toggle() {
      muted = !muted;
      try { localStorage.setItem(KEY, muted ? '1' : '0'); } catch (e) { /* ignore */ }
      if (!muted) this.click();
      return muted;
    },
    click: () => tone(620, 0.05, { vol: 0.05 }),
    tick: () => tone(1100, 0.02, { vol: 0.03 }),
    roll: () => tone(300 + Math.random() * 500, 0.02, { vol: 0.025 }),
    hit: () => noise(0.08, { vol: 0.12, freq: 2200 }),
    rod: () => notes([784, 1175], 0.06, { vol: 0.06 }),
    miss: () => tone(160, 0.14, { type: 'triangle', vol: 0.12, slide: -60 }),
    good: () => notes([523, 659, 784, 1047], 0.07, { vol: 0.06 }),
    bad: () => notes([392, 311, 262], 0.1, { vol: 0.06, type: 'triangle' }),
    death: () => { tone(420, 0.7, { type: 'sawtooth', vol: 0.05, slide: -330 }); noise(0.3, { vol: 0.06, freq: 600 }); },
    whoosh: () => noise(0.25, { vol: 0.07, freq: 900 }),
    ping: () => notes([1319, 1760], 0.05, { vol: 0.05 }),
    coin: () => notes([988, 1319], 0.055, { vol: 0.05 }),
    fanfare: () => notes([523, 659, 784, 1047, 784, 1047], 0.09, { vol: 0.06 }),
  };

  root.Sound = Sound;
})(globalThis);

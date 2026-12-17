/* audio.js — صوت تجريبي اصطناعي، موسيقى خلفية، مؤثرات خفيفة، وتحويلات PCM */
(function (global) {
  'use strict';
  const TAU = Math.PI * 2;

  /* صوت اصطناعي للتجربة بدون مفتاح: همهمة بمقاطع صوتية تتبع طول الكلمات */
  function demoVoice(text, voiceIdx) {
    const rate = 24000, base = [185, 125, 100][voiceIdx || 0] || 150;
    const words = String(text).trim().split(/\s+/).filter(Boolean);
    const segs = words.map((w) => { const L = Math.max(2, w.replace(/[^؀-ۿa-zA-Z0-9]/g, '').length); return { w, d: 0.065 * L + 0.07, pause: /[،,.؟?!]$/.test(w) ? 0.24 : 0.05 }; });
    const total = segs.reduce((a, s) => a + s.d + s.pause, 0) + 0.5;
    const pcm = new Float32Array(Math.round(total * rate));
    let t = 0.18, phase = 0;
    const FORM = [[700, 1200], [450, 1800], [320, 2300], [520, 900], [400, 1000]];
    segs.forEach((sg, wi) => {
      const syl = Math.max(1, Math.round(sg.d / 0.11)), sd = sg.d / syl;
      for (let k = 0; k < syl; k++) {
        const code = sg.w.charCodeAt(k % sg.w.length) || 1600, F = FORM[code % FORM.length];
        const f0 = base * (1 + 0.12 * Math.sin(wi * 0.9 + k) + (/[؟?]$/.test(sg.w) && k === syl - 1 ? 0.18 : 0));
        const i0 = Math.round(t * rate), n = Math.round(sd * rate);
        for (let i = 0; i < n && i0 + i < pcm.length; i++) {
          phase += TAU * f0 / rate; let v = 0;
          for (let h = 1; h <= 16; h++) { const f = h * f0; v += Math.sin(h * phase) / h * (Math.exp(-Math.pow((f - F[0]) / 160, 2)) + 0.6 * Math.exp(-Math.pow((f - F[1]) / 260, 2)) + 0.05); }
          const env = Math.sin(Math.PI * i / n); pcm[i0 + i] += v * 0.32 * Math.pow(env, 0.7);
        }
        t += sd;
      }
      t += sg.pause;
    });
    return { pcm, rate };
  }

  const f32ToI16 = (f) => { const o = new Int16Array(f.length); for (let i = 0; i < f.length; i++) o[i] = Math.max(-1, Math.min(1, f[i])) * 32767; return o.buffer; };
  const i16ToF32 = (buf) => { const i = new Int16Array(buf), o = new Float32Array(i.length); for (let k = 0; k < i.length; k++) o[k] = i[k] / 32768; return o; };

  /* موسيقى هادئة مولَّدة: أربعة أوتار متكرّرة بنعومة */
  function scheduleMusic(ac, out, start, total, mood) {
    const prog = [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62]];
    const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1300; lp.connect(out);
    const bus = ac.createGain(); bus.gain.value = 0.05; bus.connect(lp);
    const chordLen = 4, n = Math.ceil(total / chordLen) + 1, mf = (m) => 440 * Math.pow(2, (m - 69) / 12);
    for (let i = 0; i < n; i++) {
      const t = start + i * chordLen, ch = prog[i % prog.length];
      ch.concat([ch[0] - 12]).forEach((m, k) => {
        const o = ac.createOscillator(), g = ac.createGain();
        o.type = k === 3 ? 'sine' : 'triangle'; o.frequency.value = mf(m);
        g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(k === 3 ? 0.9 : 0.5, t + 0.9); g.gain.linearRampToValueAtTime(0.0001, t + chordLen + 0.6);
        o.connect(g); g.connect(bus); o.start(t); o.stop(t + chordLen + 0.7);
      });
    }
    const fade = start + total;
    bus.gain.setValueAtTime(0.05, Math.max(start, fade - 1.2)); bus.gain.linearRampToValueAtTime(0.0001, fade);
  }
  function blip(ac, out, t, hi) {
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(hi ? 1100 : 760, t); o.frequency.exponentialRampToValueAtTime(hi ? 1700 : 1150, t + 0.09);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.05, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.13);
    o.connect(g); g.connect(out); o.start(t); o.stop(t + 0.15);
  }

  /* يوحّد علوّ الصوت بين اللقطات (RMS على مقاطع الكلام فقط) مع محدّد ناعم، فلا تبدو لقطة أعلى أو أخفت من غيرها */
  function levelAudios(audios, target) {
    target = target || 0.1;
    return audios.map((au) => {
      if (!au || !au.pcm || !au.pcm.length) return au;
      const x = au.pcm; let s = 0, n = 0;
      for (let i = 0; i < x.length; i++) { const v = Math.abs(x[i]); if (v > 0.015) { s += v * v; n++; } }
      if (n < 200) return au;
      const rms = Math.sqrt(s / n), g = Math.max(0.4, Math.min(4, target / rms)), out = new Float32Array(x.length);
      for (let i = 0; i < x.length; i++) { let y = x[i] * g; const m = Math.abs(y); if (m > 0.85) y = Math.sign(y) * (0.85 + 0.14 * Math.tanh((m - 0.85) / 0.14)); out[i] = y; }
      return { pcm: out, rate: au.rate };
    });
  }

  global.Sound = { demoVoice, f32ToI16, i16ToF32, scheduleMusic, blip, levelAudios };
})(typeof window !== 'undefined' ? window : globalThis);

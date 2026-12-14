/* recorder.js — تشغيل خط الزمن (معاينة) أو تسجيله إلى ملف فيديو عبر MediaRecorder */
(function (global) {
  'use strict';
  const MIMES = ['video/mp4;codecs=avc1.640028,mp4a.40.2', 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
  function pickMime() { if (typeof MediaRecorder === 'undefined') return null; return MIMES.find((m) => { try { return MediaRecorder.isTypeSupported(m); } catch (_) { return false; } }) || null; }
  const SIZES = { 480: 480, 720: 720, 1080: 1080 };
  function dims(quality, orient) { const s = SIZES[quality] || 720, l = Math.round(s * 16 / 9 / 2) * 2; return orient === 'land' ? { W: l, H: s } : { W: s, H: l }; }
  const BITRATE = { 480: 1800000, 720: 3800000, 1080: 7000000 };

  class Runner {
    constructor(project, audios, opts) { this.p = project; this.audios = audios || []; this.o = Object.assign({ music: true, sfx: true }, opts); this._stop = false; }
    stop() { this._stop = true; }

    /* canvas: عنصر الرسم؛ opt: {record, quality, onTime(t,total), signal} */
    async run(canvas, opt) {
      opt = opt || {};
      const P = this.p, c2 = canvas.getContext('2d');
      const AC = global.AudioContext || global.webkitAudioContext;
      const ac = new AC(); try { await ac.resume(); } catch (_) {}
      const master = ac.createGain(); master.gain.value = this.o.mute ? 0 : 1; master.connect(ac.destination);
      let dest = null, rec = null, mime = null; const chunks = [];
      if (opt.record) { dest = ac.createMediaStreamDestination(); master.connect(dest); }
      const t0 = ac.currentTime + 0.35, nodes = [];
      P.shots.forEach((sh, i) => {
        const au = this.audios[i]; if (!au) return;
        const buf = ac.createBuffer(1, au.pcm.length, au.rate); buf.getChannelData(0).set(au.pcm);
        const src = ac.createBufferSource(); src.buffer = buf; src.connect(master); src.start(t0 + sh.start + sh.lead); nodes.push(src);
        if (this.o.sfx) (sh.headline || []).forEach((ln, k) => global.Sound.blip(ac, master, t0 + sh.start + (ln.atSec || 0.1), k > 0));
      });
      if (this.o.music) global.Sound.scheduleMusic(ac, master, t0, P.total + 0.5);
      let wake = null; try { if (navigator.wakeLock) wake = await navigator.wakeLock.request('screen'); } catch (_) {}
      if (opt.record) {
        mime = pickMime(); if (!mime) throw new Error('هذا المتصفح لا يدعم تسجيل الفيديو (MediaRecorder).');
        const vs = canvas.captureStream(30), stream = new MediaStream([...vs.getVideoTracks(), ...dest.stream.getAudioTracks()]);
        rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: BITRATE[opt.quality] || 3800000, audioBitsPerSecond: 128000 });
        rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
        rec.start(1000);
      }
      const cleanup = async () => {
        nodes.forEach((n) => { try { n.stop(); } catch (_) {} });
        try { await ac.close(); } catch (_) {} try { if (wake) wake.release(); } catch (_) {}
      };
      const W = canvas.width, H = canvas.height;
      let last = 0;
      const end = P.total + 0.25;
      return new Promise((resolve, reject) => {
        const finish = async (aborted) => {
          let blob = null;
          if (rec && rec.state !== 'inactive') { await new Promise((r) => { rec.onstop = r; rec.stop(); }); }
          if (rec && !aborted) blob = new Blob(chunks, { type: mime.split(';')[0] });
          await cleanup(); resolve({ blob, mime: mime && mime.split(';')[0], aborted: !!aborted });
        };
        const loop = () => {
          if (this._stop || (opt.signal && opt.signal.aborted)) return finish(true);
          const t = ac.currentTime - t0;
          if (t >= end) { global.Stage.renderFrame(c2, W, H, P, P.total - 0.001); if (opt.onTime) opt.onTime(P.total, P.total); return finish(false); }
          const now = performance.now();
          if (now - last >= 30) { last = now; global.Stage.renderFrame(c2, W, H, P, Math.max(0, Math.min(t, P.total - 0.001))); if (opt.onTime) opt.onTime(Math.max(0, t), P.total); }
          requestAnimationFrame(loop);
        };
        try { requestAnimationFrame(loop); } catch (e) { reject(e); }
      });
    }
  }

  global.Recorder = { Runner, pickMime, dims };
})(typeof window !== 'undefined' ? window : globalThis);

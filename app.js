/* app.js — الواجهة وتنسيق خط الإنتاج: (بحث) ← سيناريو ← صوت ← رسم وتسجيل ← حفظ */
(function () {
  'use strict';
  const VERSION = '1.4.0';
  const $ = (id) => document.getElementById(id);
  const S = Settings.load();
  const save = () => Settings.save(S);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  $('ver').textContent = 'v' + VERSION;

  /* ---------- أدوات ---------- */
  let toastT;
  function toast(msg) { const t = $('toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 3200); }
  function log(msg) { const p = $('log'); p.textContent += '[' + new Date().toLocaleTimeString('ar-DZ-u-nu-latn') + '] ' + msg + '\n'; p.scrollTop = p.scrollHeight; }
  function fontStack() { return '"' + S.font + '", Cairo, Tajawal, "Noto Sans Arabic", "Noto Naskh Arabic", "DejaVu Sans", sans-serif'; }
  function safeName(t) { return (String(t).replace(/[^\p{L}\p{N} ._-]/gu, '').trim().replace(/\s+/g, ' ').slice(0, 60) || 'فيديو'); }
  async function ensureFont() {
    try { await Promise.race([Promise.all([document.fonts.load('900 40px "' + S.font + '"', 'نص عربي'), document.fonts.load('800 30px "' + S.font + '"', 'نص عربي')]), sleep(2500)]); } catch (_) {}
  }

  /* ---------- التبويبات ---------- */
  document.querySelectorAll('.nav button').forEach((b) => b.addEventListener('click', () => {
    document.querySelectorAll('.nav button').forEach((x) => x.classList.toggle('on', x === b));
    document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t.id === 'tab-' + b.dataset.tab));
    if (b.dataset.tab === 'lib') renderLibrary();
    window.scrollTo({ top: 0 });
  }));

  /* ---------- نموذج الإنشاء ---------- */
  function fillSelect(id, opts, cur) { const el = $(id); el.innerHTML = opts.map(([v, l]) => `<option value="${esc(v)}">${esc(l)}</option>`).join(''); el.value = String(cur); el.addEventListener('change', () => { const v = el.value; S[id] = /^\d+$/.test(v) ? +v : v; save(); }); }
  fillSelect('duration', [[20, '20 ثانية'], [30, '30 ثانية'], [45, '45 ثانية'], [60, 'دقيقة']], S.duration);
  fillSelect('dialect', Object.entries(Gemini.DIALECTS).map(([k, v]) => [k, v.label]), S.dialect);
  fillSelect('orient', [['port', 'عمودي 9:16'], ['land', 'أفقي 16:9']], S.orient);
  fillSelect('quality', [[480, '480p (أسرع)'], [720, '720p'], [1080, '1080p (أثقل)']], S.quality);
  ['review', 'search', 'music', 'sfx'].forEach((id) => { $(id).checked = !!S[id]; $(id).addEventListener('change', () => { S[id] = $(id).checked; save(); }); });
  const kinds = $('kinds');
  kinds.innerHTML = Object.entries(Gemini.KINDS).map(([k, v]) => `<button type="button" class="chip" role="radio" data-k="${k}" aria-checked="${S.kind === k}">${esc(v.label)}</button>`).join('');
  kinds.addEventListener('click', (e) => { const b = e.target.closest('.chip'); if (!b) return; S.kind = b.dataset.k; save(); kinds.querySelectorAll('.chip').forEach((x) => x.setAttribute('aria-checked', x === b)); });
  $('dice').addEventListener('click', () => { $('idea').value = Gemini.SEEDS[Math.floor(Math.random() * Gemini.SEEDS.length)]; });
  function updateHint() {
    const has = new Gemini.KeyPool(S.keys).size > 0;
    $('startHint').textContent = has ? 'التسجيل يجري بزمن الفيديو الحقيقي: فيديو 30 ثانية يستغرق نحو 30 ثانية بعد التوليد.' : 'لإنتاج حقيقي أضف مفتاح Gemini من تبويب الإعدادات. أو اضغط «جرّب بلا مفتاح» لمعاينة الشكل بصوت اصطناعي.';
  }
  updateHint();

  /* ---------- الخطوات ---------- */
  const STEPS = [['research', 'بحث'], ['script', 'سيناريو'], ['assets', 'أصول'], ['dialect', 'لهجة'], ['tashkeel', 'تشكيل'], ['voice', 'صوت'], ['render', 'رسم'], ['save', 'حفظ']];
  function initSteps(useSearch, useTash, useAssets, useDialect) {
    $('steps').innerHTML = STEPS.map(([k, l]) => `<li data-s="${k}" class="${(k === 'research' && !useSearch) || (k === 'tashkeel' && !useTash) || (k === 'assets' && !useAssets) || (k === 'dialect' && !useDialect) ? 'hidden' : ''}">${l}</li>`).join('');
  }
  function step(k, state) {
    const li = $('steps').querySelector(`[data-s="${k}"]`); if (!li) return;
    li.classList.remove('on', 'done'); if (state) li.classList.add(state);
  }
  const progress = (f) => { $('barFill').style.width = Math.round(Math.max(0, Math.min(1, f)) * 100) + '%'; };
  const status = (t) => { $('status').textContent = t; log(t); };

  /* ---------- مراجعة السيناريو ---------- */
  function reviewScript(script, dialect) {
    return new Promise((resolve, reject) => {
      const card = $('review-card'); card.classList.remove('hidden');
      const colorOpts = Object.keys(Stage.COLORS).map((c) => `<option value="${c}">${{ white: 'أبيض', yellow: 'أصفر', orange: 'برتقالي', red: 'أحمر', green: 'أخضر', blue: 'أزرق', pink: 'وردي' }[c]}</option>`).join('');
      card.innerHTML = `<h2>راجع السيناريو</h2><p class="hint">عدّل النص المنطوق والعناوين كما تريد، فهذا هو ما سيُقرأ ويُكتب على الشاشة.</p><div id="shots"></div>
        <div class="row"><button id="rvGo" class="primary" type="button">إنتاج الفيديو ←</button><button id="rvCancel" class="ghost" type="button">إلغاء</button></div>`;
      const box = card.querySelector('#shots');
      script.shots.forEach((sh, i) => {
        const d = document.createElement('div'); d.className = 'shot';
        d.innerHTML = `<div class="hd"><span>لقطة ${i + 1}</span><button type="button" class="danger sm" data-del="${i}">حذف</button></div>
          <textarea rows="2" data-t="${i}" aria-label="التعليق الصوتي">${esc(sh.text)}</textarea><div class="warn hidden" data-w="${i}"></div>
          ${(sh.headline || []).map((h, k) => `<div class="hl"><input type="text" data-h="${i}.${k}" value="${esc(h.t)}" aria-label="سطر عنوان"><select data-c="${i}.${k}">${colorOpts}</select></div>`).join('')}`;
        box.appendChild(d);
        (sh.headline || []).forEach((h, k) => { d.querySelector(`[data-c="${i}.${k}"]`).value = h.c; });
      });
      const warn = () => {
        const bad = new Map(Dialect.lint(script, dialect).map((f) => [f.i, f.bad]));
        box.querySelectorAll('[data-w]').forEach((el) => { const b = bad.get(+el.dataset.w); el.classList.toggle('hidden', !b); el.textContent = b ? '⚠ كلمات من غير اللهجة المختارة: ' + b.join('، ') + ' (سأوحّدها تلقائياً)' : ''; });
      };
      warn();
      box.addEventListener('input', (e) => {
        const t = e.target;
        if (t.dataset.t !== undefined) { script.shots[+t.dataset.t].text = t.value; }
        if (t.dataset.h) { const [i, k] = t.dataset.h.split('.').map(Number); script.shots[i].headline[k].t = t.value; }
        if (t.dataset.c) { const [i, k] = t.dataset.c.split('.').map(Number); script.shots[i].headline[k].c = t.value; }
        warn();
      });
      box.addEventListener('click', (e) => {
        const b = e.target.closest('[data-del]'); if (!b) return;
        if (script.shots.length <= 3) return toast('يلزم 3 لقطات على الأقل');
        script.shots.splice(+b.dataset.del, 1); card.classList.add('hidden'); reviewScript(script, dialect).then(resolve, reject);
      });
      card.querySelector('#rvGo').onclick = () => { script.shots.forEach((s) => { s.text = s.text.trim(); s.headline = (s.headline || []).filter((h) => h.t.trim()); }); card.classList.add('hidden'); resolve(script); };
      card.querySelector('#rvCancel').onclick = () => { card.classList.add('hidden'); reject(new DOMException('أُلغي', 'AbortError')); };
      card.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }

  /* ---------- الصوت ---------- */
  /* عدة شخصيات: لكل شخصية مفتاحها وتعمل الشخصيات بالتوازي (يُتجاوز إعداد الطلبات المتوازية).
     شخصية واحدة: يُطبَّق إعداد عدد الطلبات المتوازية مع تدوير المفاتيح. */
  /* قاعدة الاتساق: نموذج صوت واحد وصيغة طلب واحدة ونمط واحد للفيديو كله.
     أول لقطة تُحدِّد الصيغة الصالحة، وإن تعذّر النموذج أثناء العمل تُرمى كل الأصوات وتُعاد كلها بالنموذج التالي (لا خلط). */
  async function makeVoices(script, demo, signal, poolA) {
    const SPK = Stage.SPEAKERS, total = script.shots.length;
    if (demo) {
      const out = [];
      for (let i = 0; i < total; i++) { const sh = script.shots[i]; out[i] = Sound.demoVoice(sh.text, Math.max(0, SPK.indexOf(sh.speaker))); progress((i + 1) / total); await sleep(30); }
      return out;
    }
    const cands = Array.from(new Set([S.ttsModel].concat((S.modelsTts || []).filter((m) => /flash/.test(m)), ['gemini-3.8-flash-tts', 'gemini-3.8-flash-lite-tts', 'gemini-2.5-flash-preview-tts']).filter(Boolean))).slice(0, 4);
    const style = S.ttsStyle || 'lively, friendly, natural pace';
    let lastErr;
    for (let c = 0; c < cands.length; c++) {
      const model = cands[c], ac = new AbortController(), onAbort = () => ac.abort();
      signal.addEventListener('abort', onAbort, { once: true });
      const audios = new Array(total); let done = 0;
      const onDone = () => { done++; progress(done / total); status('الصوت ' + done + ' / ' + total + ' — ' + model); };
      try {
        status('أحدّد صيغة النموذج ' + model + '…');
        const mk = (sh, shape) => ({ text: sh.tts || sh.text, voice: S.voices[sh.speaker] || 'Kore', style, model, shape });
        const lock = await Gemini.ttsLock(mk(script.shots[0]), poolA, { signal: ac.signal, onWait: (s) => status('انتظار الحصة… ' + s + ' ثانية'), onLog: log });
        const shape = lock.shape; audios[0] = lock.audio; onDone();
        log('نموذج الصوت المقفل لهذا الفيديو: ' + model + ' (صيغة ' + shape + ') — لن يُبدَّل أثناء الإنتاج.');
        const one = async (i, pool) => { audios[i] = await Gemini.tts(mk(script.shots[i], shape), pool, { signal: ac.signal, onWait: (s) => status('انتظار الحصة… ' + s + ' ثانية'), onLog: log }); onDone(); };
        const speakers = Array.from(new Set(script.shots.map((s) => s.speaker)));
        if (speakers.length > 1) {
          const keys = poolA.keys.map((k) => k.k);
          log('عدة شخصيات (' + speakers.length + '): لكل شخصية مفتاح ويعملون بالتوازي، ويُتجاهل إعداد الطلبات المتوازية.');
          await Promise.all(speakers.map((sp, n) => {
            const mine = keys[n % keys.length], pool = new Gemini.KeyPool([mine].concat(keys.filter((k) => k !== mine)).join('\n'), true);
            log('الشخصية «' + sp + '» ← المفتاح ' + (n % keys.length + 1) + ' من ' + keys.length);
            const idx = script.shots.map((s, i) => (s.speaker === sp && i > 0 ? i : -1)).filter((i) => i >= 0);
            return (async () => { for (const i of idx) await one(i, pool); })();
          }));
        } else {
          let next = 1;
          const worker = async () => { while (next < total) await one(next++, poolA); };
          await Promise.all(Array.from({ length: Math.max(1, Math.min(4, +S.workers || 2)) }, worker));
        }
        script.ttsModel = model;
        return audios;
      } catch (e) {
        ac.abort();
        if (e instanceof Gemini.TtsUnavailable && c < cands.length - 1) {
          lastErr = e; log(e.message + ' — أُهمل ما وُلِّد وأعيد كل الصوت بنموذج واحد آخر: ' + cands[c + 1]); toast('تعذّر نموذج الصوت، أعيد كل الأصوات بنموذج واحد آخر');
          continue;
        }
        throw e;
      } finally { signal.removeEventListener('abort', onAbort); }
    }
    throw lastErr || new Error('تعذّر توليد الصوت.');
  }

  /* ---------- الرسم والتسجيل ---------- */
  function styleObj() { return { fontFamily: fontStack(), badge: S.badge, indic: !!S.indic, karaoke: S.subStyle === 'karaoke', barColor: S.barColor, subScale: +S.subScale || 1, subY: +S.subY || 0.826 }; }
  function sizeCanvas(cv) { const d = Recorder.dims(S.quality, S.orient); cv.width = d.W; cv.height = d.H; cv.style.aspectRatio = d.W + ' / ' + d.H; cv.style.maxWidth = S.orient === 'land' ? '100%' : 'min(100%, ' + Math.round(62 * d.W / d.H) + 'vh)'; }
  function thumbOf(project, cv) {
    const t = document.createElement('canvas'), w = 240; t.width = w; t.height = Math.round(w * cv.height / cv.width);
    const c = document.createElement('canvas'); c.width = cv.width; c.height = cv.height;
    Stage.renderFrame(c.getContext('2d'), c.width, c.height, project, Math.min(project.total * 0.3, project.shots[0].dur * 0.8 + project.shots[0].start));
    t.getContext('2d').drawImage(c, 0, 0, t.width, t.height); return t.toDataURL('image/jpeg', 0.7);
  }

  let current = null; // {abort, runner}
  function setBusy(b) { $('go').disabled = b; $('demo').disabled = b; $('cancel').classList.toggle('hidden', !b); }

  /* توحيد اللهجة: كشف محلي ثم إعادة صياغة اللقطات المخلوطة فقط */
  async function unify(script, dialect, pool, sig) {
    const flagged = Dialect.lint(script, dialect); if (!flagged.length) { step('dialect', 'done'); return; }
    step('dialect', 'on'); status('أوحّد اللهجة في ' + flagged.length + ' لقطة…');
    log('كلمات دخيلة: ' + flagged.map((f) => 'ل' + (f.i + 1) + ': ' + f.bad.join('،')).join(' | '));
    try {
      const r = await Gemini.unifyDialect(script, dialect, S.textModel, pool, { signal: sig, onWait: (s) => status('انتظار الحصة… ' + s + ' ثانية') });
      log('وُحِّدت ' + r.fixed + ' لقطة' + (r.left.length ? '، وبقيت ' + r.left.length + ' فيها كلمات مشكوك فيها (قد تكون سليمة)' : ''));
    } catch (e) { if (e.name === 'AbortError') throw e; log('تعذّر توحيد اللهجة: ' + e.message); toast('تعذّر توحيد اللهجة، راجع النص يدوياً'); }
    step('dialect', 'done');
  }

  async function produce(opt) {
    // opt: {demo, params, script?, audios?}
    if (current) return;
    const abort = new AbortController(); current = { abort, runner: null };
    $('result').classList.add('hidden'); $('review-card').classList.add('hidden'); $('work').classList.remove('hidden'); $('log').textContent = '';
    setBusy(true); progress(0); $('recNote').classList.add('hidden'); $('stageWrap').classList.add('hidden');
    const demo = !!opt.demo, useSearch = !demo && S.search && !opt.script;
    const useTash = !demo && !!S.tashkeel && !opt.audios;
    const useAssets = !!(S.stickers || S.photos);
    const useDialect = !demo && !opt.audios;
    initSteps(useSearch, useTash, useAssets, useDialect);
    $('work').scrollIntoView({ behavior: 'smooth', block: 'start' });
    try {
      const poolT = new Gemini.KeyPool(S.keys), poolA = new Gemini.KeyPool(S.audioKeys || S.keys), sig = abort.signal;
      let script = opt.script, params = opt.params;
      if (!script) {
        if (demo) { script = Gemini.normalize(JSON.parse(JSON.stringify(Gemini.DEMO)), { theme: S.theme }); }
        else {
          let research = '';
          if (useSearch) { step('research', 'on'); status('أبحث في الويب عن الموضوع…'); try { research = await Gemini.research(params.idea, poolT, { signal: sig, model: S.textModel, onWait: (s) => status('انتظار الحصة… ' + s + ' ثانية') }); step('research', 'done'); } catch (e) { if (e.name === 'AbortError') throw e; log('تخطّيت البحث: ' + e.message); step('research', 'done'); } }
          step('script', 'on'); status('أكتب السيناريو…'); progress(0.15);
          const recent = (await DB.all('projects').catch(() => [])).sort((a, b) => b.created - a.created).slice(0, 10).map((p) => p.title);
          script = await Gemini.generateScript(Object.assign({}, params, { research, recent, textModel: S.textModel, stickers: !!S.stickers, photos: !!S.photos }), poolT, { signal: sig, onWait: (s) => status('انتظار الحصة… ' + s + ' ثانية'), onLog: log });
        }
        step('script', 'done'); log('العنوان: ' + script.title);
        const dia = (params && params.dialect) || S.dialect;
        if (useDialect) await unify(script, dia, poolT, sig);
        if (S.review && !demo) { status('بانتظار مراجعتك للسيناريو…'); script = await reviewScript(script, dia); if (useDialect) await unify(script, dia, poolT, sig); }
      }
      if (useTash) {
        step('tashkeel', 'on'); status('أشكّل النص لنطق سليم (' + Gemini.DIALECTS[(params && params.dialect) || S.dialect].label + ')…'); progress(0.3);
        try {
          const r = await Gemini.diacritize(script.shots.map((s) => s.text), (params && params.dialect) || S.dialect, S.tashkeelModel || S.textModel, poolT, { signal: sig, onWait: (s) => status('انتظار الحصة… ' + s + ' ثانية') });
          r.texts.forEach((t, i) => { script.shots[i].tts = t; });
          log('تم التشكيل' + (r.bad ? ' (تُرك ' + r.bad + ' نص بلا تشكيل لعدم مطابقته الأصل)' : ''));
        } catch (e) { if (e.name === 'AbortError') throw e; log('تعذّر التشكيل، سيُنطق النص كما هو: ' + e.message); toast('تعذّر تشكيل النص، سيُنطق كما هو'); }
        step('tashkeel', 'done'); progress(1);
      }
      let assetsP = null;
      if (useAssets) {
        step('assets', 'on'); log('أجلب الأيقونات والصور المطلوبة بالتوازي مع الصوت…');
        assetsP = Assets.load(script, { stickers: !!S.stickers, photos: !!S.photos, allowAttr: !!S.stickerAttr, photoAttr: !!S.photoAttr, orient: S.orient, cacheOnly: !!opt.audios, signal: sig, onLog: log })
          .then((r) => { step('assets', 'done'); return r; })
          .catch((e) => { if (e.name === 'AbortError') throw e; log('تعذّر جلب الأصول: ' + e.message); step('assets', 'done'); return null; });
        assetsP.catch(() => {});
      }
      let audios = opt.audios;
      if (!audios) {
        step('voice', 'on'); status('أولّد الأصوات…'); progress(0);
        audios = await makeVoices(script, demo, sig, poolA); step('voice', 'done');
      } else step('voice', 'done');
      audios = Sound.levelAudios(audios);
      // الرسم والتسجيل
      const assets = assetsP ? await assetsP : null;
      step('render', 'on'); await ensureFont();
      const project = Stage.buildTimeline(script, audios, styleObj());
      if (assets) { project.shots.forEach((sh, i) => { if (assets.stickers[i]) sh.stickerImg = assets.stickers[i]; if (assets.photos[i]) sh.photoImg = assets.photos[i]; }); script.credits = assets.credits; }
      const cv = $('cv'); sizeCanvas(cv); $('stageWrap').classList.remove('hidden');
      status('أسجّل الفيديو… (' + Math.round(project.total) + ' ثانية)'); $('recNote').classList.remove('hidden'); progress(0);
      const runner = new Recorder.Runner(project, audios, { music: !!S.music, sfx: !!S.sfx }); current.runner = runner;
      const res = await runner.run(cv, { record: true, quality: S.quality, signal: sig, onTime: (t, tot) => { progress(t / tot); } });
      $('recNote').classList.add('hidden');
      if (res.aborted || !res.blob) throw new DOMException('أُلغي', 'AbortError');
      step('render', 'done'); step('save', 'on'); status('أحفظ النتيجة…');
      const id = DB.id(), thumb = thumbOf(project, cv);
      try {
        await DB.put('projects', { id, title: script.title, created: Date.now(), script, params: params || {}, audio: audios.map((a) => ({ rate: a.rate, buf: Sound.f32ToI16(a.pcm) })), orient: S.orient });
        await DB.put('videos', { id, projectId: id, title: script.title, created: Date.now(), mime: res.mime, blob: res.blob, dur: project.total, thumb, orient: S.orient });
      } catch (e) { log('تعذّر الحفظ في المكتبة: ' + e.message); toast('تعذّر الحفظ في المكتبة، لكن يمكنك تنزيل الفيديو الآن'); }
      step('save', 'done'); progress(1); status('تم ✅');
      showResult({ id, title: script.title, blob: res.blob, mime: res.mime, dur: project.total, credits: script.credits || [] });
    } catch (e) {
      $('recNote').classList.add('hidden');
      if (e.name === 'AbortError') { status('أُلغي.'); toast('أُلغي الإنتاج'); }
      else { status('تعذّر الإكمال: ' + e.message); toast(e.message.slice(0, 120)); console.error(e); }
    } finally { current = null; setBusy(false); }
  }

  function extFor(mime) { return /mp4/.test(mime) ? 'mp4' : 'webm'; }
  function showResult(v) {
    const url = URL.createObjectURL(v.blob), card = $('result'); card.classList.remove('hidden'); card.classList.add('result');
    const fname = safeName(v.title) + '.' + extFor(v.mime), mb = (v.blob.size / 1048576).toFixed(1);
    card.innerHTML = `<h2>${esc(v.title)}</h2><video src="${url}" controls playsinline></video>
      <div class="meta">${Math.round(v.dur)} ثانية · ${mb} ميغابايت · ${v.mime}</div>
      <div class="row"><a class="btn primary" href="${url}" download="${esc(fname)}">⬇ تنزيل</a><button class="ghost" id="shareBtn" type="button">مشاركة</button></div>
      ${v.credits && v.credits.length ? `<details class="credits"><summary>المصادر والتراخيص (${v.credits.length})</summary><pre>${esc(Assets.creditsText(v.credits))}</pre><button class="ghost sm" id="copyCred" type="button">نسخ القائمة</button></details>` : ''}
      ${/webm/.test(v.mime) ? '<p class="hint">متصفحك يسجّل بصيغة WebM. يعمل في أغلب المشغّلات، وللنشر على بعض التطبيقات قد تحتاج تحويله إلى MP4.</p>' : ''}`;
    if ($('copyCred')) $('copyCred').onclick = async () => { try { await navigator.clipboard.writeText(Assets.creditsText(v.credits)); toast('نُسخت قائمة المصادر'); } catch (_) { toast('تعذّر النسخ'); } };
    $('shareBtn').onclick = async () => { const f = new File([v.blob], fname, { type: v.mime }); try { if (navigator.canShare && navigator.canShare({ files: [f] })) await navigator.share({ files: [f], title: v.title }); else toast('المشاركة غير مدعومة هنا، استعمل التنزيل'); } catch (_) {} };
    card.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  $('go').addEventListener('click', () => {
    const idea = $('idea').value.trim();
    if (!new Gemini.KeyPool(S.keys).size) { toast('أضف مفتاح Gemini من الإعدادات، أو جرّب الوضع التجريبي'); return; }
    if (idea.length < 4) { toast('اكتب فكرة الفيديو أولاً'); $('idea').focus(); return; }
    produce({ params: { idea, kind: S.kind, dialect: S.dialect, duration: S.duration, theme: S.theme } });
  });
  $('demo').addEventListener('click', () => produce({ demo: true, params: { idea: 'تجريبي' } }));
  $('cancel').addEventListener('click', () => { if (current) { current.abort.abort(); if (current.runner) current.runner.stop(); } });

  /* ---------- المكتبة ---------- */
  const fmtDate = (ts) => new Date(ts).toLocaleDateString('ar-DZ-u-nu-latn', { day: 'numeric', month: 'short' });
  async function renderLibrary() {
    const list = $('libList'); let vids = [];
    try { vids = (await DB.all('videos')).sort((a, b) => b.created - a.created); } catch (_) {}
    $('libEmpty').classList.toggle('hidden', vids.length > 0);
    list.innerHTML = vids.map((v) => `<div class="item" data-id="${v.id}"><img class="${v.orient === 'land' ? 'land' : ''}" src="${v.thumb || ''}" alt="" data-play="${v.id}"><div class="t">${esc(v.title)}</div><div class="d">${fmtDate(v.created)} · ${Math.round(v.dur)} ث · ${(v.blob.size / 1048576).toFixed(1)} م.ب</div>
      <div class="b"><button class="ghost" data-play="${v.id}" type="button">▶</button><button class="ghost" data-dl="${v.id}" type="button">⬇</button><button class="ghost" data-re="${v.id}" type="button" title="إعادة التصيير">↻</button><button class="danger" data-rm="${v.id}" type="button">🗑</button></div></div>`).join('');
    list._vids = new Map(vids.map((v) => [v.id, v]));
  }
  $('libList').addEventListener('click', async (e) => {
    const t = e.target.closest('[data-play],[data-dl],[data-re],[data-rm]'); if (!t) return;
    const list = $('libList'), id = t.dataset.play || t.dataset.dl || t.dataset.re || t.dataset.rm, v = list._vids.get(id); if (!v) return;
    if (t.dataset.play) { const url = URL.createObjectURL(v.blob); $('pv').src = url; $('pdl').href = url; $('pdl').download = safeName(v.title) + '.' + extFor(v.mime); $('player').showModal(); $('pv').play().catch(() => {}); }
    else if (t.dataset.dl) { const a = document.createElement('a'); a.href = URL.createObjectURL(v.blob); a.download = safeName(v.title) + '.' + extFor(v.mime); a.click(); }
    else if (t.dataset.rm) { if (confirm('حذف «' + v.title + '» نهائياً؟')) { await DB.del('videos', id); await DB.del('projects', id); renderLibrary(); } }
    else if (t.dataset.re) {
      const p = await DB.get('projects', id); if (!p) return toast('المشروع غير محفوظ');
      document.querySelector('.nav [data-tab=create]').click();
      produce({ script: p.script, audios: p.audio.map((a) => ({ rate: a.rate, pcm: Sound.i16ToF32(a.buf) })), params: p.params });
    }
  });
  $('pclose').addEventListener('click', () => { $('pv').pause(); $('player').close(); });
  $('player').addEventListener('close', () => { $('pv').pause(); });

  /* ---------- الإعدادات ---------- */
  function renderSettings() {
    const f = $('setForm'), vopts = (cur) => Gemini.VOICES.map((v) => `<option ${v === cur ? 'selected' : ''}>${v}</option>`).join('');
    f.innerHTML = `
      <div class="set-sec"><h2>مفاتيح Gemini</h2>
        <div class="kv"><label class="lbl" for="s_keys">مفاتيح النص والبحث (مفتاح في كل سطر)</label><textarea id="s_keys" rows="3" class="txt" dir="ltr" placeholder="AIza..." autocomplete="off" spellcheck="false"></textarea><div class="h">من aistudio.google.com/apikey. عدة مفاتيح تتناوب تلقائياً عند امتلاء الحصة.</div></div>
        <div class="kv"><label class="lbl" for="s_akeys">مفاتيح الصوت (اختياري، وإلا استُعملت السابقة)</label><textarea id="s_akeys" rows="2" class="txt" dir="ltr" placeholder="AIza..." autocomplete="off" spellcheck="false"></textarea></div>
        <div class="row"><button class="ghost sm" id="s_test" type="button">اختبار المفتاح</button><span class="hint" id="s_testOut"></span></div>
        <p class="hint">المفاتيح تُخزَّن في هذا المتصفح فقط وتُرسل إلى Google مباشرة، ولا تمرّ بأي خادم آخر.</p></div>
      <div class="set-sec"><h2>الأصوات</h2>
        <div class="grid2">
          <label class="field"><span>الراوية</span><select id="v_narrator">${vopts(S.voices.narrator)}</select></label>
          <label class="field"><span>الطفل</span><select id="v_kid">${vopts(S.voices.kid)}</select></label>
          <label class="field"><span>الجدّ</span><select id="v_elder">${vopts(S.voices.elder)}</select></label>
        </div>
        <div class="kv"><label class="lbl" for="s_style">أسلوب الإلقاء (اختياري، بالإنجليزية يعمل أفضل)</label><input type="text" id="s_style" placeholder="lively, friendly, natural pace"></div></div>
      <div class="set-sec"><h2>الترجمة والعناوين</h2>
        <div class="kv"><label class="lbl" for="s_badge">الوسم أعلى اليمين (فارغ لإخفائه)</label><input type="text" id="s_badge"></div>
        <div class="grid2">
          <label class="field"><span>نمط الترجمة</span><select id="s_sub"><option value="plain">كما في الفيديو (عبارات بيضاء)</option><option value="karaoke">كاريوكي (تلوين الكلمة الحالية)</option></select></label>
          <label class="field"><span>الخط</span><select id="s_font"><option>Cairo</option><option>Tajawal</option><option>Almarai</option><option>Noto Kufi Arabic</option></select></label>
        </div>
        <div class="kv"><label class="lbl" for="s_scale">حجم الترجمة</label><div class="range"><input type="range" id="s_scale" min="0.7" max="1.4" step="0.05"><b id="s_scaleV"></b></div></div>
        <div class="kv"><label class="lbl" for="s_y">موضع الترجمة السفلية</label><div class="range"><input type="range" id="s_y" min="0.62" max="0.94" step="0.01"><b id="s_yV"></b></div></div>
        <label class="sw"><input type="checkbox" id="s_indic"><i></i><span>أرقام هندية (٢٠) في العناوين</span></label></div>
      <div class="set-sec"><h2>أيقونات وصور من الإنترنت</h2>
        <label class="sw"><input type="checkbox" id="s_stk"><i></i><span>أيقونات جاهزة من Iconify (تُخزَّن بعد أول جلب)</span></label>
        <label class="sw"><input type="checkbox" id="s_stkA"><i></i><span>السماح بمجموعات تتطلب ذكر المصدر (CC-BY)</span></label>
        <label class="sw"><input type="checkbox" id="s_ph"><i></i><span>صور خلفية من Openverse (اختياري)</span></label>
        <label class="sw"><input type="checkbox" id="s_phA"><i></i><span>السماح بصور CC-BY (تتطلب ذكر المصدر)</span></label>
        <div class="row" style="margin-top:8px"><button class="ghost sm" id="s_atest" type="button">اختبار المصادر</button><button class="danger sm" id="s_aclear" type="button">مسح الذاكرة المؤقتة</button></div>
        <ul class="tests" id="s_aout"></ul><p class="hint" id="s_acount"></p>
        <p class="hint">يختار Gemini كلمة بحث لكل لقطة. لا تُستعمل إلا الأصول ذات التراخيص المسموحة (MIT وApache وCC0 وغيرها)، وتظهر قائمة المصادر مع كل فيديو. إن لم يوجد شيء مناسب تبقى الرسوم المدمجة.</p></div>
      <div class="set-sec"><h2>النماذج</h2>
        <div class="row"><button class="ghost sm" id="s_fetch" type="button">⟳ جلب النماذج المتاحة</button><span class="hint" id="s_fetchOut"></span></div>
        <div class="kv"><label class="lbl" for="s_tm">نموذج التحليل (السيناريو والبحث)</label><select id="s_tm" dir="ltr"></select><div class="h">نماذج Gemini النصية فقط.</div></div>
        <div class="kv"><label class="lbl" for="s_vm">نموذج الصوت</label><select id="s_vm" dir="ltr"></select><div class="h">نماذج تحويل النص إلى صوت (TTS) فقط.</div></div>
        <label class="sw" style="margin-top:10px"><input type="checkbox" id="s_tash"><i></i><span>تشكيل النص قبل الصوت (نطق أسلم)</span></label>
        <div class="kv"><label class="lbl" for="s_km">نموذج التشكيل</label><select id="s_km" dir="ltr"></select><div class="h">مهمة بسيطة: يكتب التعليق أو الحوار مشكولاً بحسب اللهجة قبل إرساله للصوت. يُستعمل للنطق فقط، أما الترجمة المعروضة فتبقى بلا تشكيل.</div></div></div>
      <div class="set-sec"><h2>متقدّم</h2>
        <div class="grid2">
          <label class="field"><span>طلبات صوت متوازية (لشخصية واحدة)</span><select id="s_w"><option>1</option><option>2</option><option>3</option><option>4</option></select></label>
          <label class="field"><span>لون شريط التقدّم</span><input type="text" id="s_bar" dir="ltr"></label>
        </div>
        <div class="row" style="margin-top:12px"><button class="danger sm" id="s_reset" type="button">إعادة الإعدادات الافتراضية</button></div></div>`;
    const bind = (id, get, set) => { const el = $(id); set(el); el.addEventListener('input', () => { get(el); save(); updateHint(); }); el.addEventListener('change', () => { get(el); save(); }); };
    bind('s_keys', (e) => { S.keys = e.value; }, (e) => { e.value = S.keys; });
    bind('s_akeys', (e) => { S.audioKeys = e.value; }, (e) => { e.value = S.audioKeys; });
    ['narrator', 'kid', 'elder'].forEach((r) => bind('v_' + r, (e) => { S.voices[r] = e.value; }, () => {}));
    bind('s_style', (e) => { S.ttsStyle = e.value; }, (e) => { e.value = S.ttsStyle; });
    bind('s_badge', (e) => { S.badge = e.value; }, (e) => { e.value = S.badge; });
    bind('s_sub', (e) => { S.subStyle = e.value; }, (e) => { e.value = S.subStyle; });
    bind('s_font', (e) => { S.font = e.value; }, (e) => { e.value = S.font; });
    bind('s_scale', (e) => { S.subScale = +e.value; $('s_scaleV').textContent = '×' + e.value; }, (e) => { e.value = S.subScale; $('s_scaleV').textContent = '×' + S.subScale; });
    bind('s_y', (e) => { S.subY = +e.value; $('s_yV').textContent = Math.round(e.value * 100) + '%'; }, (e) => { e.value = S.subY; $('s_yV').textContent = Math.round(S.subY * 100) + '%'; });
    bind('s_indic', (e) => { S.indic = e.checked; }, (e) => { e.checked = !!S.indic; });
    const fillModels = (id, list, cur) => {
      const el = $(id), items = list.slice(); if (cur && !items.includes(cur)) items.unshift(cur);
      el.innerHTML = items.map((m) => `<option value="${esc(m)}"${m === cur ? ' selected' : ''}>${esc(m)}${list.includes(m) ? '' : ' (الحالي، غير مجلوب)'}</option>`).join('');
      el.value = cur;
    };
    fillModels('s_tm', S.modelsText || [], S.textModel); fillModels('s_vm', S.modelsTts || [], S.ttsModel);
    fillModels('s_km', S.modelsText || [], S.tashkeelModel);
    $('s_km').addEventListener('change', () => { S.tashkeelModel = $('s_km').value; save(); });
    $('s_tash').checked = !!S.tashkeel; $('s_tash').addEventListener('change', () => { S.tashkeel = $('s_tash').checked; save(); });
    $('s_tm').addEventListener('change', () => { S.textModel = $('s_tm').value; save(); });
    $('s_vm').addEventListener('change', () => { S.ttsModel = $('s_vm').value; save(); });
    if (S.modelsAt) $('s_fetchOut').textContent = (S.modelsText || []).length + ' نموذج تحليل، ' + (S.modelsTts || []).length + ' نموذج صوت (آخر جلب: ' + new Date(S.modelsAt).toLocaleDateString('ar-DZ-u-nu-latn') + ')';
    $('s_fetch').addEventListener('click', async () => {
      const out = $('s_fetchOut'), keys = new Gemini.KeyPool(S.keys + '\n' + S.audioKeys).keys.map((k) => k.k);
      if (!keys.length) { out.textContent = 'أدخل مفتاحاً أولاً'; return; }
      out.textContent = 'أجلب القائمة…'; $('s_fetch').disabled = true;
      try {
        let res = null, err = null;
        for (const k of keys) { try { res = await Gemini.listModels(k); break; } catch (e) { err = e; } }
        if (!res) throw err || new Error('تعذّر الجلب');
        S.modelsText = res.text; S.modelsTts = res.tts; S.modelsAt = Date.now();
        if (res.text.length && !res.text.includes(S.textModel)) S.textModel = res.text.find((m) => /flash/.test(m) && !/lite/.test(m)) || res.text[0];
        if (res.tts.length && !res.tts.includes(S.ttsModel)) S.ttsModel = res.tts.find((m) => /flash/.test(m) && !/lite/.test(m)) || res.tts[0];
        if (res.text.length && !res.text.includes(S.tashkeelModel)) S.tashkeelModel = res.text.find((m) => /lite/.test(m)) || S.textModel;
        save(); fillModels('s_tm', S.modelsText, S.textModel); fillModels('s_vm', S.modelsTts, S.ttsModel); fillModels('s_km', S.modelsText, S.tashkeelModel);
        out.textContent = '✅ ' + res.text.length + ' نموذج تحليل، ' + res.tts.length + ' نموذج صوت';
        if (!res.tts.length) out.textContent += ' (لا نماذج صوت متاحة لهذا المفتاح)';
      } catch (e) { out.textContent = '❌ ' + e.message; }
      $('s_fetch').disabled = false;
    });
    bind('s_w', (e) => { S.workers = +e.value; }, (e) => { e.value = String(S.workers); });
    bind('s_bar', (e) => { S.barColor = /^#[0-9a-f]{3,8}$/i.test(e.value.trim()) ? e.value.trim() : Settings.DEFAULTS.barColor; }, (e) => { e.value = S.barColor; });
    [['s_stk', 'stickers'], ['s_stkA', 'stickerAttr'], ['s_ph', 'photos'], ['s_phA', 'photoAttr']].forEach(([id, k]) => { $(id).checked = !!S[k]; $(id).addEventListener('change', () => { S[k] = $(id).checked; save(); }); });
    const showCount = async () => { $('s_acount').textContent = 'عناصر محفوظة في الذاكرة المؤقتة: ' + (await Assets.cacheCount()); }; showCount();
    $('s_atest').addEventListener('click', async () => {
      const ul = $('s_aout'); ul.innerHTML = '<li>أختبر المصادر…</li>'; $('s_atest').disabled = true;
      const r = await Assets.selfTest(!!S.stickerAttr);
      ul.innerHTML = r.map((x) => `<li>${x.ok ? '✅' : '❌'} ${esc(x.name)} — ${esc(x.msg)}</li>`).join(''); $('s_atest').disabled = false; showCount();
    });
    $('s_aclear').addEventListener('click', async () => { if (confirm('مسح كل الأيقونات والصور المخزّنة؟')) { await Assets.clearCache(); showCount(); toast('مُسحت الذاكرة المؤقتة'); } });
    $('s_test').addEventListener('click', async () => {
      const pool = new Gemini.KeyPool(S.keys), out = $('s_testOut'); if (!pool.size) { out.textContent = 'أدخل مفتاحاً أولاً'; return; }
      out.textContent = 'أختبر…'; const r = await Gemini.testKey(pool.keys[0].k, S.textModel); out.textContent = r.ok ? '✅ ' + (r.msg || 'المفتاح يعمل') : '❌ ' + r.msg;
    });
    $('s_reset').addEventListener('click', () => { if (confirm('إعادة كل الإعدادات (بما فيها المفاتيح)؟')) { localStorage.removeItem('hakawi.settings.v1'); location.reload(); } });
  }
  renderSettings();

  /* ---------- PWA ---------- */
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});
  window.__hakawi = { S, produce, Stage };
})();

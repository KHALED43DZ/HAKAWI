/* gemini.js — سيناريو JSON + بحث ويب اختياري + TTS، مع مجمّع مفاتيح ومعالجة الحصة */
(function (global) {
  'use strict';
  const API = 'https://generativelanguage.googleapis.com/v1beta/';
  const sleep = (ms, signal) => new Promise((res, rej) => {
    const t = setTimeout(res, ms);
    if (signal) signal.addEventListener('abort', () => { clearTimeout(t); rej(new DOMException('أُلغي', 'AbortError')); }, { once: true });
  });

  class QuotaError extends Error { constructor(msg, retryMs, zero) { super(msg); this.name = 'QuotaError'; this.retryMs = retryMs || 60000; this.zero = !!zero; } }

  class KeyPool {
    constructor(text, sticky) {
      this.sticky = !!sticky;
      const keys = String(text || '').split(/[\s,;]+/).map((s) => s.trim()).filter((s) => s.length > 15);
      this.keys = Array.from(new Set(keys)).map((k) => ({ k, cool: 0, dead: false, zero: new Set() }));
      this.i = 0;
    }
    get size() { return this.keys.length; }
    /* يشغّل fn(key) مع تدوير المفاتيح؛ model يُستعمل لتتبع «الحد صفر» لكل نموذج */
    async run(model, fn, opt) {
      opt = opt || {};
      for (let round = 0; round < 6; round++) {
        const now = Date.now();
        const alive = this.keys.filter((x) => !x.dead && !x.zero.has(model));
        if (!alive.length) { const e = new Error('لا يوجد مفتاح صالح لهذا النموذج (قد تكون الحصة المجانية للنموذج صفراً أو المفاتيح غير صالحة).'); e.allZero = true; throw e; }
        const ready = alive.filter((x) => x.cool <= now);
        if (!ready.length) {
          const wait = Math.min(...alive.map((x) => x.cool)) - now;
          if (wait > 75000) throw new QuotaError('استُنفدت الحصة مؤقتاً. حاول بعد ' + Math.ceil(wait / 1000) + ' ثانية.', wait);
          if (opt.onWait) opt.onWait(Math.ceil(wait / 1000));
          await sleep(wait + 300, opt.signal); continue;
        }
        const key = this.sticky ? ready[0] : ready[this.i++ % ready.length];
        try { return await fn(key.k); }
        catch (e) {
          if (e.name === 'AbortError') throw e;
          if (e instanceof QuotaError) { if (e.zero) key.zero.add(model); else key.cool = Date.now() + e.retryMs; continue; }
          if (e.invalidKey) { key.dead = true; continue; }
          if (e.transient) { await sleep(1200 * (round + 1), opt.signal); continue; }
          throw e;
        }
      }
      throw new Error('تعذّر الإكمال بعد عدة محاولات.');
    }
  }

  async function post(model, body, key, signal) {
    let r;
    try {
      r = await fetch(API + 'models/' + model + ':generateContent?key=' + encodeURIComponent(key), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal });
    } catch (e) { if (e.name === 'AbortError') throw e; const er = new Error('تعذّر الاتصال بالشبكة.'); er.transient = true; throw er; }
    if (r.ok) return r.json();
    let j = {}; try { j = await r.json(); } catch (_) {}
    const msg = (j.error && j.error.message) || r.statusText || ('HTTP ' + r.status), all = msg + JSON.stringify(j);
    if (r.status === 429) {
      const m = /retry in ([\d.]+)s/i.exec(msg) || /"retryDelay":\s*"(\d+)/.exec(all);
      throw new QuotaError(msg, m ? parseFloat(m[1]) * 1000 + 500 : 60000, /limit:\s*0/.test(all));
    }
    if (r.status === 400 && /API key not valid|API_KEY_INVALID|API key expired/i.test(all)) { const e = new Error('مفتاح API غير صالح.'); e.invalidKey = true; throw e; }
    if (r.status === 403 && /PERMISSION_DENIED|API_KEY|leaked|disabled/i.test(all)) { const e = new Error('المفتاح مرفوض: ' + msg); e.invalidKey = true; throw e; }
    if (r.status >= 500) { const e = new Error('خطأ مؤقت في الخادم (' + r.status + ').'); e.transient = true; throw e; }
    const e = new Error(msg); e.status = r.status; e.notFound = r.status === 404; throw e;
  }

  /* ---------- مفردات اللهجة والنوع ---------- */
  const DIALECTS = {
    egy: { label: 'مصرية', guide: 'اللهجة المصرية العامية (مثل: بيشتغل، عشان، دلوقتي، كمان، ده/دي، ليه، أوي، يعني)' },
    alg: { label: 'جزائرية', guide: 'الدارجة الجزائرية (مثل: واش، علاش، كيفاش، بزاف، تاع، راهو/راها، كاين، دروك، برك) دون إكثار من الكلمات الفرنسية' },
    gulf: { label: 'خليجية', guide: 'اللهجة الخليجية البيضاء (مثل: وايد، شلون، ليش، الحين، أبا، يعني)' },
    msa: { label: 'فصحى مبسّطة', guide: 'العربية الفصحى المبسّطة بجمل قصيرة وواضحة' }
  };
  const KINDS = {
    didyouknow: { label: 'هل تعلم؟ (معلومة وتفسيرها)', guide: 'افتتح بسؤال أو مفارقة تشدّ الانتباه، ثم فسّر الجواب علمياً خطوة خطوة بأمثلة بسيطة، ثم اختم بخلاصة قصيرة تبقى في الذاكرة.' },
    story: { label: 'قصة قصيرة', guide: 'قصة قصيرة ذات بداية وعقدة وحلّ ومغزى، بحوار قصير بين الشخصيات عند الحاجة.' },
    tips: { label: 'نصائح سريعة', guide: 'نصائح عملية مرقّمة قصيرة، كل نصيحة مع سبب مقنع في جملة واحدة.' },
    myths: { label: 'خرافة وحقيقة', guide: 'اعرض خرافة شائعة ثم صحّحها بالدليل البسيط، ويمكن تكرار النمط مع خرافة ثانية.' }
  };
  const SEEDS = [
    'لماذا ننام وأجسامنا تحتاج الظلام؟', 'لماذا يتثاءب الناس عندما يرون غيرهم يتثاءبون؟', 'كيف يعرف الجسم أننا عطشانون؟', 'لماذا تبدو السماء زرقاء؟', 'ماذا يحدث لجسمك عند الصيام؟',
    'لماذا نشعر بالدوار على الأرجوحة؟', 'كيف تعمل الذاكرة ولماذا ننسى؟', 'لماذا يحمرّ الوجه عند الخجل؟', 'لماذا تُصاب أصابعنا بالتجعّد في الماء؟', 'لماذا نحلم أثناء النوم؟',
    'كيف يعرف النحل طريق الخلية؟', 'لماذا يرتفع صوتنا عندما نتحمّس؟', 'لماذا الموز أصفر والتفاح أحمر؟', 'ما سرّ رائحة المطر؟', 'لماذا نبكي عندما نقطّع البصل؟',
    'كيف يعمل الهاتف الذكي بلمسة؟', 'لماذا لا نشعر بدوران الأرض؟', 'لماذا يصبح الشاي أبرد عندما نحرّكه؟', 'ما فائدة المضغ البطيء للطعام؟', 'لماذا يقشعرّ الجلد عند البرد؟'
  ];

  const THEME_VOCAB = 'night (غرفة ليلية)، day (نهار)، sunset (غروب)، space (فضاء)، nature (طبيعة)، lab (مختبر)';
  const SYSTEM_PROMPT = [
    'أنت كاتب سيناريو لفيديوهات عمودية قصيرة بأسلوب الرسوم المسطحة على وسائل التواصل. تكتب JSON فقط بلا أي شرح ولا Markdown.',
    'قواعد الكتابة:',
    '- حقل text هو التعليق الصوتي حرفياً، يُقرأ بصوت بشري: جمل قصيرة (من 8 إلى 14 كلمة)، أرقام مكتوبة بالحروف (عشرين لا 20)، بلا رموز ولا إيموجي ولا أقواس.',
    '- حقل headline هو العنوان المكتوب على الشاشة: من سطر إلى 3 أسطر، كل سطر من كلمتين إلى أربع كلمات مفتاحية (لا الجملة كاملة)، ويمكن استعمال الأرقام (20).',
    '- c لون السطر من: white, yellow, orange, red, green, blue, pink. الأبيض للجمل العادية، والملوّن للكلمة المفتاحية المهمة فقط (لا تلوّن كل الأسطر).',
    '- at رقم الكلمة (يبدأ من 0) في التعليق التي يظهر عندها هذا السطر؛ السطر الأول at=0 ويمكن حذفه.',
    '- icon داخل سطر العنوان اختياري ومن: x (خطأ ❌)، check (صح)، q (سؤال).',
    '- icon على مستوى اللقطة (الدعامة الرئيسية) من القائمة بالحرف: ' + global.Stage.ICONS.join(', ') + ' — أو احذفه. لا تكرر نفس الأيقونة في لقطتين متتاليتين.',
    '- emoji اختياري: إيموجي واحد يعبّر عن موضوع اللقطة.',
    '- mood من: ' + global.Stage.MOODS.join(', ') + '.',
    '- fx من: ' + global.Stage.FX.join(', ') + ' (heat حرارة، snow ثلج، sparkle بريق، hearts قلوب، rain مطر، zzz نوم، confetti احتفال).',
    '- char موضع الشخصية من: left, center, right, none (بدّل بين left وright، واستعمل none للقطات الأيقونة الكبيرة).',
    '- speaker من: narrator (الراوية، الغالب)، kid (طفل)، elder (جدّ). لا تستعمل kid أو elder إلا لحوار أو قصة.',
    '- theme/bg من: ' + THEME_VOCAB + '. اختر theme واحداً مناسباً للموضوع، ويمكن تغيير bg للقطة بعينها.',
    '- الدقة العلمية مهمة: لا تخترع أرقاماً أو ادعاءات. إن كنت غير متأكد فاستعمل صياغة عامة.',
    'مثال لشكل الإخراج بقيم محايدة (لا تنسخ محتواه):',
    '{"title":"عنوان قصير","theme":"night","shots":[{"speaker":"narrator","text":"جملة التعليق الصوتي هنا","headline":[{"t":"كلمتان مفتاحيتان","c":"white"},{"t":"كلمة مهمة","c":"orange","at":4}],"icon":"clock","emoji":"⏰","mood":"happy","fx":"sparkle","char":"right","bg":"night"}]}'
  ].join('\n');

  function dialectRules(d) {
    const G = global.Dialect && global.Dialect.GLOSS[d];
    if (d === 'msa') return 'اكتب بالفصحى المبسّطة وحدها في التعليق والعناوين، ولا تُدخل أي كلمة عامية من أي لهجة.';
    return 'اكتب التعليق والعناوين كلها بهذه اللهجة وحدها من أول كلمة إلى آخر كلمة، ولا تخلطها بلهجة أخرى ولا بالفصحى الرسمية، حتى لو كانت المعلومات المرجعية بالفصحى (أعد صياغتها بلهجتك ولا تنسخ عباراتها). ' + (G ? 'مقابلات للمساعدة: ' + G : '');
  }
  function promptFor(p) {
    const n = Math.max(4, Math.round((p.duration || 30) / 4.4));
    const lines = [
      'الفكرة: ' + p.idea,
      'نوع المحتوى: ' + KINDS[p.kind || 'didyouknow'].label + ' — ' + KINDS[p.kind || 'didyouknow'].guide,
      'اللهجة (إلزامية وواحدة): ' + DIALECTS[p.dialect || 'egy'].guide,
      dialectRules(p.dialect || 'egy'),
      'عدد اللقطات: ' + n + ' تقريباً (المدة الكلية نحو ' + (p.duration || 30) + ' ثانية).',
      'اللقطة الأولى خطّاف قوي (سؤال أو مفارقة)، والأخيرة خلاصة قصيرة.'
    ];
    if (p.stickers) lines.push('أضف لكل لقطة تقريباً حقل sticker: كلمة أو كلمتان بالإنجليزية فقط تصفان أنسب رمز أو إيموجي مسطح للقطة (اسم ملموس مفرد مثل thermometer أو sleeping face أو alarm clock)، وسيُستعمل للبحث في مكتبة أيقونات.');
    if (p.photos) lines.push('وأضف حقل photo (في لقطتين أو ثلاث لقطات كحد أقصى من الفيديو فقط، حيث تفيد صورة واقعية كخلفية): عبارة بحث إنجليزية من 2 إلى 4 كلمات عن صورة فوتوغرافية عامة مناسبة (مثل night sky stars أو forest morning light)، ولا تذكر أشخاصاً بأسمائهم ولا علامات تجارية.');
    if (p.theme && p.theme !== 'auto') lines.push('theme المطلوب: ' + p.theme);
    if (p.research) lines.push('معلومات مرجعية من البحث (استند إليها ولا تتجاوزها):\n' + p.research);
    if (p.recent && p.recent.length) lines.push('لا تكرر هذه العناوين السابقة: ' + p.recent.slice(0, 10).join(' | '));
    lines.push('أخرج JSON فقط.');
    return lines.join('\n');
  }

  /* ---------- تطبيع JSON (تحقق صارم) ---------- */
  const S = () => global.Stage;
  function str(v, max) { return String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, max); }
  const kw = (v) => { const t = String(v == null ? '' : v).toLowerCase().replace(/[^a-z0-9 \-]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40); return t.length >= 2 ? t : undefined; };
  function normalize(raw, defaults) {
    defaults = defaults || {};
    let obj = raw;
    if (typeof raw === 'string') {
      let s = raw.trim().replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
      const a = s.indexOf('{'), b = s.lastIndexOf('}'); if (a >= 0 && b > a) s = s.slice(a, b + 1);
      obj = JSON.parse(s);
    }
    if (!obj || !Array.isArray(obj.shots)) throw new Error('الاستجابة لا تحوي لقطات.');
    const ST = S(), inList = (v, list, d) => (list.includes(v) ? v : d);
    const theme = inList(obj.theme, ST.THEMES, defaults.theme && defaults.theme !== 'auto' ? defaults.theme : 'night');
    const emojiRe = /^(?:\p{Extended_Pictographic}|\p{Emoji_Presentation})(?:️|‍|\p{Extended_Pictographic}|\p{Emoji_Modifier})*$/u;
    let last = 'right';
    const shots = obj.shots.slice(0, 26).map((s, i) => {
      const text = str(s.text, 240).replace(/[*_#`]/g, '');
      if (!text) return null;
      const nW = text.split(/\s+/).length;
      const headline = (Array.isArray(s.headline) ? s.headline : (typeof s.headline === 'string' ? [{ t: s.headline }] : [])).slice(0, 3).map((h, k) => {
        const t = str(h && (h.t || h.text || h), 34); if (!t) return null;
        const o = { t, c: inList(h && h.c, Object.keys(ST.COLORS), 'white') };
        if (h && Number.isInteger(h.at) && h.at >= 0 && h.at < nW) o.at = h.at;
        if (h && ST.HEAD_ICONS.includes(h.icon)) o.icon = h.icon;
        return o;
      }).filter(Boolean);
      let char = inList(s.char, ST.SLOTS, null);
      if (!char) char = last === 'right' ? 'left' : 'right';
      if (char !== 'none') last = char;
      const emoji = typeof s.emoji === 'string' && emojiRe.test(s.emoji.trim()) ? s.emoji.trim() : undefined;
      return {
        speaker: inList(s.speaker, ST.SPEAKERS, 'narrator'), text, headline,
        icon: ST.ICONS.includes(s.icon) ? s.icon : undefined, emoji,
        mood: inList(s.mood, ST.MOODS, 'neutral'), fx: inList(s.fx, ST.FX, 'none'), char,
        bg: ST.THEMES.includes(s.bg) ? s.bg : undefined,
        sticker: kw(s.sticker), photo: kw(s.photo)
      };
    }).filter(Boolean);
    if (shots.length < 3) throw new Error('السيناريو قصير جداً (أقل من 3 لقطات).');
    let maxPhotos = Math.max(1, Math.ceil(shots.length * 0.4)); shots.forEach((sh) => { if (sh.photo) { if (maxPhotos-- <= 0) sh.photo = undefined; } });
    return { title: str(obj.title, 80) || 'فيديو جديد', theme, shots };
  }

  /* ---------- تشكيل النص قبل الصوت (للنطق السليم، خاصة الدارجة) ---------- */
  const TASHKEEL_GUIDE = {
    alg: 'الدارجة الجزائرية: شكّل الكلمات كما ينطقها الجزائريون في الكلام اليومي (أمثلة: واش = وَاشْ، بزّاف = بَزَّافْ، كيفاش = كِيفَاشْ، علاش = عْلَاشْ، تاع = تَاعْ، دروك = دْرُوكْ، راهو = رَاهُو)، وأسكِن الحروف التي تُسكَّن في الدارجة، ولا تُعرِب أواخر الكلمات إعراب الفصحى ولا تضع تنويناً.',
    egy: 'اللهجة المصرية: شكّل الكلمات كما تُنطق في الكلام المصري اليومي (أمثلة: عشان = عَشَانْ، دلوقتي = دِلْوَقْتِي، بيشتغل = بِيِشْتَغَلْ)، ولا تُعرِب أواخر الكلمات إعراب الفصحى ولا تضع تنويناً.',
    gulf: 'اللهجة الخليجية: شكّل الكلمات كما تُنطق في الكلام الخليجي اليومي، ولا تُعرِب أواخر الكلمات إعراب الفصحى ولا تضع تنويناً.',
    msa: 'الفصحى: شكّل تشكيلاً كاملاً سليماً، مع تسكين آخر كلمة في كل جملة (الوقف).'
  };
  const strip = (s) => String(s).replace(/[\u064B-\u065F\u0670\u0640]/g, '').replace(/[^\u0621-\u064A\u066E-\u06D3a-zA-Z0-9]/g, '');
  async function diacritize(texts, dialect, model, pool, opt) {
    opt = opt || {};
    const system = 'أنت مدقّق نطق عربي. تتلقى مصفوفة JSON من النصوص (تعليق صوتي أو حوار) وتُعيد مصفوفة JSON من السلاسل فقط، بنفس العدد والترتيب، وفي كل سلسلة نفس النص مشكولاً بالحركات ليُنطق نطقاً صحيحاً.\n' +
      'قواعد صارمة: لا تغيّر أي حرف ولا تُضف كلمة ولا تحذف ولا تعيد ترتيب الكلمات؛ أبقِ علامات الترقيم كما هي؛ الأرقام والكلمات اللاتينية تُترك كما هي.\n' + (TASHKEEL_GUIDE[dialect] || TASHKEEL_GUIDE.msa);
    const models = Array.from(new Set([model, 'gemini-3.8-flash-lite', 'gemini-3.8-flash'].filter(Boolean)));
    let lastErr;
    for (const m of models) {
      try {
        const json = await pool.run(m, (key) => post(m, {
          systemInstruction: { parts: [{ text: system }] },
          contents: [{ role: 'user', parts: [{ text: JSON.stringify(texts) }] }],
          generationConfig: { responseMimeType: 'application/json', temperature: 0.2, maxOutputTokens: 8192 }
        }, key, opt.signal), opt);
        const parts = json.candidates && json.candidates[0] && json.candidates[0].content && json.candidates[0].content.parts;
        let raw = (parts ? parts.map((p) => p.text || '').join('') : '').trim().replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
        const arr = JSON.parse(raw);
        if (!Array.isArray(arr) || arr.length !== texts.length) throw new Error('عدد النصوص المُشكَّلة لا يطابق الأصل.');
        const out = texts.slice(); let todo = texts.map((_, i) => i);
        const accept = (arr2, idx) => { const left = []; idx.forEach((ti, k) => { const t = arr2[k]; if (typeof t === 'string' && strip(t) === strip(texts[ti])) out[ti] = t.trim(); else left.push(ti); }); return left; };
        todo = accept(arr, todo);
        for (let pass = 0; pass < 2 && todo.length; pass++) {
          try {
            const j2 = await pool.run(m, (key) => post(m, { systemInstruction: { parts: [{ text: system }] }, contents: [{ role: 'user', parts: [{ text: JSON.stringify(todo.map((i) => texts[i])) }] }], generationConfig: { responseMimeType: 'application/json', temperature: 0.1, maxOutputTokens: 8192 } }, key, opt.signal), opt);
            const p2 = j2.candidates && j2.candidates[0] && j2.candidates[0].content && j2.candidates[0].content.parts;
            const a2 = JSON.parse((p2 ? p2.map((p) => p.text || '').join('') : '').trim().replace(/^```(?:json)?/i, '').replace(/```$/, '').trim());
            if (Array.isArray(a2) && a2.length === todo.length) todo = accept(a2, todo);
          } catch (e2) { if (e2.name === 'AbortError') throw e2; break; }
        }
        return { texts: out, bad: todo.length };
      } catch (e) {
        if (e.name === 'AbortError') throw e; lastErr = e;
        if (e.allZero || e.notFound || e instanceof SyntaxError || /لا يطابق/.test(e.message)) continue;
        throw e;
      }
    }
    throw lastErr || new Error('تعذّر التشكيل.');
  }

  /* ---------- توحيد اللهجة: كشف محلي + إعادة صياغة اللقطات المخلوطة فقط ---------- */
  async function unifyDialect(script, dialect, model, pool, opt) {
    opt = opt || {}; const D = global.Dialect;
    if (!D || !D.GLOSS.hasOwnProperty(dialect)) return { fixed: 0, left: [] };
    const label = DIALECTS[dialect].label;
    const system = 'أنت مدقّق لهجة عربي. تتلقى مصفوفة JSON من لقطات فيها كلمات من غير اللهجة المطلوبة. أعد صياغة كل لقطة ' + (dialect === 'msa' ? 'بالفصحى المبسّطة' : 'بلهجة واحدة هي: ' + label) + ' فقط، مع الإبقاء على المعنى والطول التقريبي وعدد أسطر العناوين.\n' +
      'لا تُبقِ أي كلمة من لهجة أخرى ولا من الفصحى الرسمية الثقيلة. ' + (D.GLOSS[dialect] ? 'مقابلات: ' + D.GLOSS[dialect] + '\n' : '') +
      'الإدخال: [{"i":رقم,"text":"...","headline":["سطر",...],"bad":["كلمات مشكوك فيها"]}]. الإخراج: مصفوفة JSON بنفس الشكل بلا حقل bad: [{"i":رقم,"text":"...","headline":["..."]}]. التعليق جمل قصيرة بلا رموز، وكل سطر عنوان من كلمتين إلى أربع كلمات.';
    const models = Array.from(new Set([model, 'gemini-3.8-flash', 'gemini-3.8-flash-lite'].filter(Boolean)));
    let fixed = 0, flagged = D.lint(script, dialect);
    for (let pass = 0; pass < 2 && flagged.length; pass++) {
      const payload = flagged.map((f) => ({ i: f.i, text: script.shots[f.i].text, headline: (script.shots[f.i].headline || []).map((h) => h.t), bad: f.bad }));
      let arr = null, lastErr;
      for (const m of models) {
        try {
          const json = await pool.run(m, (key) => post(m, { systemInstruction: { parts: [{ text: system }] }, contents: [{ role: 'user', parts: [{ text: JSON.stringify(payload) }] }], generationConfig: { responseMimeType: 'application/json', temperature: 0.3, maxOutputTokens: 8192 } }, key, opt.signal), opt);
          const parts = json.candidates && json.candidates[0] && json.candidates[0].content && json.candidates[0].content.parts;
          arr = JSON.parse((parts ? parts.map((p) => p.text || '').join('') : '').trim().replace(/^```(?:json)?/i, '').replace(/```$/, '').trim());
          if (!Array.isArray(arr)) throw new Error('ردّ غير صالح');
          break;
        } catch (e) { if (e.name === 'AbortError') throw e; lastErr = e; arr = null; if (e.allZero || e.notFound || e instanceof SyntaxError || /ردّ غير/.test(e.message)) continue; throw e; }
      }
      if (!arr) throw lastErr || new Error('تعذّر توحيد اللهجة.');
      const score = (txt, hl) => { const r = [txt].concat(hl).map((x) => D.check(x, dialect)); return r.reduce((n, o) => n + o.foreign.length + o.formal.length, 0); };
      for (const it of arr) {
        const sh = it && script.shots[it.i]; if (!sh || typeof it.text !== 'string') continue;
        const text = str(it.text, 240).replace(/[*_#`]/g, ''); if (!text) continue;
        const hl = sh.headline || [], newH = Array.isArray(it.headline) && it.headline.length === hl.length ? it.headline.map((t) => str(t, 34)) : hl.map((h) => h.t);
        if (newH.some((t) => !t)) continue;
        if (score(text, newH) >= score(sh.text, hl.map((h) => h.t))) continue; // لا يقبل إلا ما يقلّل الدخيل
        sh.text = text; const nW = text.split(/\s+/).length;
        hl.forEach((h, k) => { h.t = newH[k]; if (Number.isInteger(h.at) && h.at >= nW) h.at = Math.max(0, nW - 1); });
        sh.tts = undefined; fixed++;
      }
      flagged = D.lint(script, dialect);
    }
    return { fixed, left: flagged };
  }

  /* ---------- الاستدعاءات ---------- */
  async function generateScript(params, pool, opt) {
    opt = opt || {};
    const models = Array.from(new Set([params.textModel, 'gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-flash-latest'].filter(Boolean)));
    let lastErr;
    for (const model of models) {
      try {
        const json = await pool.run(model, (key) => post(model, {
          systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
          contents: [{ role: 'user', parts: [{ text: promptFor(params) }] }],
          generationConfig: { responseMimeType: 'application/json', temperature: 0.9, maxOutputTokens: 8192 }
        }, key, opt.signal), opt);
        const part = json.candidates && json.candidates[0] && json.candidates[0].content && json.candidates[0].content.parts;
        const text = part && part.map((p) => p.text || '').join('');
        if (!text) throw new Error('استجابة فارغة من النموذج.');
        return normalize(text, params);
      } catch (e) {
        if (e.name === 'AbortError') throw e; lastErr = e;
        if (e.allZero || e.notFound || e instanceof SyntaxError) { if (opt.onLog) opt.onLog('النموذج ' + model + ' غير متاح، أجرّب غيره…'); continue; }
        throw e;
      }
    }
    throw lastErr || new Error('تعذّر توليد السيناريو.');
  }

  async function research(topic, pool, opt) {
    opt = opt || {};
    const model = (opt.model) || 'gemini-3.8-flash';
    const json = await pool.run(model, (key) => post(model, {
      contents: [{ role: 'user', parts: [{ text: 'ابحث على الويب وأعطني 6 إلى 8 نقاط موجزة ودقيقة بالعربية الفصحى عن: ' + topic + '. نقاط فقط بلا مقدمة.' }] }],
      tools: [{ google_search: {} }]
    }, key, opt.signal), opt);
    const parts = json.candidates && json.candidates[0] && json.candidates[0].content && json.candidates[0].content.parts;
    return (parts ? parts.map((p) => p.text || '').join('') : '').slice(0, 2500);
  }

  function b64ToBytes(b64) { const bin = atob(b64), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; }
  /* يفك WAV (RIFF) أو PCM خام 16-بت → Float32 */
  function decodeAudio(bytes, mime) {
    let rate = 24000; const m = /rate=(\d+)/.exec(mime || ''); if (m) rate = +m[1];
    let off = 0;
    if (bytes.length > 44 && bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46) {
      const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength); rate = dv.getUint32(24, true);
      let p = 12; off = 44; while (p + 8 < bytes.length) { const id = String.fromCharCode(bytes[p], bytes[p + 1], bytes[p + 2], bytes[p + 3]), sz = dv.getUint32(p + 4, true); if (id === 'data') { off = p + 8; break; } p += 8 + sz; }
    }
    const n = Math.floor((bytes.length - off) / 2), dv2 = new DataView(bytes.buffer, bytes.byteOffset + off, n * 2), out = new Float32Array(n);
    for (let i = 0; i < n; i++) out[i] = dv2.getInt16(i * 2, true) / 32768;
    return { pcm: out, rate };
  }

  function ttsBody(shape, text, voice, style) {
    if (shape === 'new') {
      const part = { text }; if (style) part.speech_metadata = { style };
      return { contents: [{ role: 'user', parts: [part] }], generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { voice } } } };
    }
    return { contents: [{ role: 'user', parts: [{ text: (style ? style + ': ' : '') + text }] }], generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } } } } };
  }
  /* نموذج الصوت والصيغة يُقفلان طوال الفيديو: لا تبديل صامت بين لقطة وأخرى (سبب اختلاف الصوت) */
  class TtsUnavailable extends Error { constructor(model, why) { super('نموذج الصوت «' + model + '» غير متاح: ' + why); this.name = 'TtsUnavailable'; this.model = model; } }
  async function ttsCall(model, shape, p, pool, opt) {
    let empty = 0;
    for (;;) {
      try {
        const json = await pool.run(model, (key) => post(model, ttsBody(shape, p.text, p.voice, p.style), key, opt.signal), opt);
        const parts = json.candidates && json.candidates[0] && json.candidates[0].content && json.candidates[0].content.parts;
        const inl = parts && parts.map((x) => x.inlineData || x.inline_data).find(Boolean);
        if (!inl || !inl.data) throw Object.assign(new Error('لم يُرجع النموذج صوتاً.'), { empty: true });
        const au = decodeAudio(b64ToBytes(inl.data), inl.mimeType || inl.mime_type);
        if (!au.pcm.length || au.pcm.every((v) => Math.abs(v) < 1e-4)) throw Object.assign(new Error('الصوت الناتج صامت.'), { empty: true });
        return au;
      } catch (e) { if (e.empty && empty++ < 2) continue; throw e; } // إعادة نفس النموذج والصيغة
    }
  }
  /* يحدّد الصيغة الصالحة للنموذج بأول لقطة ويُرجع {shape, audio} أو يرمي TtsUnavailable */
  async function ttsLock(p, pool, opt) {
    opt = opt || {}; const model = p.model;
    const shapes = /gemini-3/.test(model) ? ['new', 'old'] : ['old', 'new']; let last;
    for (const shape of shapes) {
      try { return { shape, audio: await ttsCall(model, shape, p, pool, opt) }; }
      catch (e) { if (e.name === 'AbortError') throw e; last = e; if (e.status === 400 || e.status === 404 || e.notFound || e.allZero || e.empty) continue; throw e; }
    }
    throw new TtsUnavailable(model, (last && last.message) || 'فشل');
  }
  async function tts(p, pool, opt) { // p.model وp.shape ثابتان
    opt = opt || {};
    try { return await ttsCall(p.model, p.shape || 'new', p, pool, opt); }
    catch (e) { if (e.name === 'AbortError' || e instanceof QuotaError) throw e; if (e.status === 400 || e.status === 404 || e.notFound || e.allZero || e.empty) throw new TtsUnavailable(p.model, e.message); throw e; }
  }

  /* جلب النماذج المتاحة للمفتاح وتصنيفها: نماذج تحليل (gemini نصية فقط) ونماذج صوت (TTS فقط) */
  async function listModels(key, signal) {
    const all = []; let token = '';
    for (let page = 0; page < 8; page++) {
      let r;
      try { r = await fetch(API + 'models?pageSize=1000&key=' + encodeURIComponent(key) + (token ? '&pageToken=' + encodeURIComponent(token) : ''), { signal }); }
      catch (e) { if (e.name === 'AbortError') throw e; throw new Error('تعذّر الاتصال بالشبكة.'); }
      let j = {}; try { j = await r.json(); } catch (_) {}
      if (!r.ok) throw new Error((j.error && j.error.message) || ('HTTP ' + r.status));
      all.push(...(j.models || [])); token = j.nextPageToken || ''; if (!token) break;
    }
    return classifyModels(all);
  }
  function classifyModels(list) {
    const text = [], tts = [];
    for (const m of list) {
      const id = String(m.name || '').replace(/^models\//, '');
      if (!(m.supportedGenerationMethods || []).includes('generateContent')) continue;
      if (/tts/i.test(id)) { tts.push(id); continue; }
      if (!/^gemini/i.test(id)) continue;
      if (/image|embedding|live|audio|robotics|computer-use|aqa|veo|imagen|learnlm|vision/i.test(id)) continue;
      text.push(id);
    }
    const rank = (a, b) => (a.startsWith(b) ? 1 : b.startsWith(a) ? -1 : b.localeCompare(a, 'en', { numeric: true }));
    return { text: Array.from(new Set(text)).sort(rank), tts: Array.from(new Set(tts)).sort(rank) };
  }

  async function testKey(key, model) {
    try { await post(model || 'gemini-3.8-flash', { contents: [{ role: 'user', parts: [{ text: 'قل: تمام' }] }], generationConfig: { maxOutputTokens: 8 } }, key); return { ok: true }; }
    catch (e) { if (e instanceof QuotaError) return { ok: !e.zero, msg: e.zero ? 'الحصة المجانية لهذا النموذج صفر' : 'المفتاح صالح (الحصة مؤقتاً ممتلئة)' }; return { ok: false, msg: e.message }; }
  }

  /* وضع تجريبي: سيناريو جاهز دون مفتاح */
  const DEMO = {
    title: 'لماذا ننام؟ (تجريبي)', theme: 'night',
    shots: [
      { speaker: 'narrator', text: 'هل فكرت ليه جسمك بيسخن وانت نايم؟', headline: [{ t: 'ليه جسمك بيسخن؟', c: 'white' }], icon: 'thermometer', sticker: 'thermometer', emoji: '🤔', mood: 'thinking', fx: 'heat', char: 'right' },
      { speaker: 'narrator', text: 'عشان المخ بيشتغل أسرع وبيطلّع حرارة أكتر', headline: [{ t: 'المخ أسرع', c: 'white' }, { t: 'حرارة أكتر', c: 'orange', at: 5 }], icon: 'brain', sticker: 'brain', photo: 'night sky stars', mood: 'happy', fx: 'sparkle', char: 'left' },
      { speaker: 'narrator', text: 'وبعد عشرين دقيقة بتلاقي الغطا على الأرض', headline: [{ t: 'بعد 20 دقيقة', c: 'white' }, { t: 'الغطا على الأرض', c: 'red', at: 3 }], icon: 'clock', sticker: 'alarm clock', mood: 'surprised', fx: 'none', char: 'right' },
      { speaker: 'narrator', text: 'ودا طبيعي جدا، فمتقلقش وغطّيه تاني', headline: [{ t: 'طبيعي جدا', c: 'green', icon: 'check' }], icon: 'check', emoji: '💤', mood: 'happy', fx: 'zzz', char: 'none' }
    ]
  };

  global.Gemini = { KeyPool, QuotaError, DIALECTS, KINDS, SEEDS, VOICES: ['Kore', 'Puck', 'Charon', 'Zephyr', 'Fenrir', 'Leda', 'Orus', 'Aoede', 'Callirrhoe', 'Autonoe', 'Enceladus', 'Iapetus', 'Umbriel', 'Algieba', 'Despina', 'Erinome', 'Algenib', 'Rasalgethi', 'Laomedeia', 'Achernar', 'Alnilam', 'Schedar', 'Gacrux', 'Pulcherrima', 'Achird', 'Zubenelgenubi', 'Vindemiatrix', 'Sadachbia', 'Sadaltager', 'Sulafat'], normalize, generateScript, research, diacritize, unifyDialect, tts, ttsLock, TtsUnavailable, testKey, listModels, classifyModels, decodeAudio, DEMO };
})(typeof window !== 'undefined' ? window : globalThis);

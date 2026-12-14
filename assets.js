/* assets.js — أيقونات من Iconify وصور من Openverse (اختيارية)، مع كاش في IndexedDB وتتبّع للمصادر والتراخيص */
(function (global) {
  'use strict';
  const ICONIFY = 'https://api.iconify.design/', OPENVERSE = 'https://api.openverse.org/v1/';
  /* مجموعات ملوّنة جميلة، بالترتيب. التحقق الفعلي من الترخيص يتم وقت التشغيل من بيانات المجموعة */
  const PREFERRED = ['fluent-emoji-flat', 'noto', 'noto-v1', 'fxemoji', 'flat-color-icons', 'fluent-emoji', 'twemoji', 'openmoji', 'emojione', 'streamline-emojis'];
  const FREE = ['MIT', 'Apache-2.0', 'ISC', 'CC0-1.0', 'Unlicense', 'BSD-3-Clause', 'BSD-2-Clause', '0BSD'];
  const ATTR = ['CC-BY-4.0', 'CC-BY-3.0', 'CC-BY-2.5', 'CC-BY-SA-4.0', 'CC-BY-SA-3.0'];
  const memo = new Map();
  const norm = (q) => String(q || '').toLowerCase().replace(/[^a-z0-9 \-]/g, ' ').replace(/\s+/g, ' ').trim();
  const lim = async (arr, n, fn) => { let i = 0; await Promise.all(Array.from({ length: Math.min(n, arr.length) }, async () => { while (i < arr.length) { const k = i++; await fn(arr[k], k); } })); };

  async function getJSON(url, signal) {
    let r; try { r = await fetch(url, { signal }); } catch (e) { if (e.name === 'AbortError') throw e; throw new Error('تعذّر الاتصال بالشبكة'); }
    if (!r.ok) throw new Error('HTTP ' + r.status); return r.json();
  }
  function loadImage(src) { return new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => rej(new Error('تعذّر فك الصورة')); im.src = src; }); }
  /* يحوّل SVG إلى كانفس مربع عالي الدقة ليبقى واضحاً عند التكبير */
  async function rasterSvg(svg, size) {
    svg = svg.replace(/(<svg[^>]*?)\swidth="[^"]*"/, '$1').replace(/(<svg[^>]*?)\sheight="[^"]*"/, '$1').replace('<svg', '<svg width="' + size + '" height="' + size + '"');
    const im = await loadImage('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg));
    const c = document.createElement('canvas'); c.width = c.height = size;
    const ar = (im.naturalWidth || size) / (im.naturalHeight || size), w = ar >= 1 ? size : size * ar, h = ar >= 1 ? size / ar : size;
    c.getContext('2d').drawImage(im, (size - w) / 2, (size - h) / 2, w, h); return c;
  }
  async function bitmapOf(blob) {
    if (global.createImageBitmap) { try { return await createImageBitmap(blob); } catch (_) {} }
    const u = URL.createObjectURL(blob); try { return await loadImage(u); } finally { setTimeout(() => URL.revokeObjectURL(u), 5000); }
  }

  /* ---------- الأيقونات ---------- */
  function licenseOk(coll, allowAttr) {
    const sp = coll && coll.license && coll.license.spdx; if (!sp) return false;
    return FREE.includes(sp) || (allowAttr && ATTR.includes(sp));
  }
  async function searchIcon(q, allowAttr, signal) {
    const tries = [ICONIFY + 'search?query=' + encodeURIComponent(q) + '&limit=48&prefixes=' + PREFERRED.join(','), ICONIFY + 'search?query=' + encodeURIComponent(q) + '&limit=96'];
    for (const url of tries) {
      const j = await getJSON(url, signal), colls = j.collections || {}, icons = j.icons || [];
      const cands = icons.map((id, idx) => { const [prefix, name] = id.split(':'); const co = colls[prefix]; return { prefix, name, idx, co, rank: PREFERRED.indexOf(prefix) }; })
        .filter((x) => x.name && licenseOk(x.co, allowAttr));
      if (!cands.length) continue;
      const score = (x) => (x.co.palette ? 0 : 1000) + (x.rank >= 0 ? x.rank * 10 : 500) + x.idx * 0.1;
      cands.sort((a, b) => score(a) - score(b)); return cands[0];
    }
    return null;
  }
  async function iconFor(q, o) {
    o = o || {}; q = norm(q); if (!q) return null;
    const mk = 'map:icon:' + (o.allowAttr ? 'a:' : 'f:') + q;
    if (memo.has(mk)) return memo.get(mk);
    const p = (async () => {
      let rec = null; const m = await DB.get('assets', mk).catch(() => null);
      if (m) rec = await DB.get('assets', 'icon:' + m.ref).catch(() => null);
      if (!rec) {
        if (o.cacheOnly) return null;
        const hit = await searchIcon(q, o.allowAttr, o.signal); if (!hit) return null;
        const mono = !hit.co.palette, url = ICONIFY + hit.prefix + '/' + hit.name + '.svg?height=256' + (mono ? '&color=%23ffffff' : '');
        let r; try { r = await fetch(url, { signal: o.signal }); } catch (e) { if (e.name === 'AbortError') throw e; throw new Error('تعذّر الاتصال بالشبكة'); }
        if (!r.ok) throw new Error('HTTP ' + r.status); const svg = await r.text(); if (!/<svg/i.test(svg)) throw new Error('استجابة ليست SVG');
        const co = hit.co, meta = { kind: 'icon', ref: hit.prefix + ':' + hit.name, title: co.name || hit.prefix, author: (co.author && co.author.name) || '', author_url: (co.author && co.author.url) || '', license: co.license.title || co.license.spdx, spdx: co.license.spdx, license_url: co.license.url || '', url: 'https://icon-sets.iconify.design/' + hit.prefix + '/' + hit.name + '/' };
        rec = { id: 'icon:' + meta.ref, svg, meta, created: Date.now() };
        await DB.put('assets', rec).catch(() => {}); await DB.put('assets', { id: mk, ref: meta.ref, created: Date.now() }).catch(() => {});
      }
      const img = await rasterSvg(rec.svg, 512);
      return { img, meta: rec.meta, ref: rec.meta.ref };
    })();
    memo.set(mk, p); p.catch(() => memo.delete(mk)); return p;
  }
  async function iconByRef(ref) {
    const rec = await DB.get('assets', 'icon:' + ref).catch(() => null); if (!rec) return null;
    return { img: await rasterSvg(rec.svg, 512), meta: rec.meta, ref };
  }

  /* ---------- الصور (Openverse) ---------- */
  async function photoFor(q, o) {
    o = o || {}; q = norm(q); if (!q) return null;
    const orient = o.orient === 'land' ? 'land' : 'port', mk = 'map:photo:' + (o.allowAttr ? 'a:' : 'f:') + orient + ':' + q;
    if (memo.has(mk)) return memo.get(mk);
    const p = (async () => {
      let rec = null; const m = await DB.get('assets', mk).catch(() => null);
      if (m) rec = await DB.get('assets', 'photo:' + m.ref).catch(() => null);
      if (!rec) {
        if (o.cacheOnly) return null;
        const lic = o.allowAttr ? 'cc0,pdm,by' : 'cc0,pdm', base = OPENVERSE + 'images/?q=' + encodeURIComponent(q) + '&license=' + lic + '&category=photograph&page_size=20&mature=false';
        let j = await getJSON(base + '&aspect_ratio=' + (orient === 'land' ? 'wide' : 'tall'), o.signal);
        if (!(j.results || []).length) j = await getJSON(base, o.signal);
        for (const r of (j.results || []).slice(0, 6)) {
          const src = r.thumbnail || r.url; if (!src) continue;
          try {
            const resp = await fetch(src, { signal: o.signal }); if (!resp.ok) continue;
            const blob = await resp.blob(); if (!/^image\//.test(blob.type) || blob.size < 4000) continue;
            const lic2 = String(r.license || '').toLowerCase(), meta = { kind: 'photo', ref: String(r.id), title: r.title || q, author: r.creator || '', author_url: r.creator_url || '', license: lic2 === 'cc0' ? 'CC0' : lic2 === 'pdm' ? 'Public Domain' : 'CC ' + lic2.toUpperCase() + ' ' + (r.license_version || ''), license_url: r.license_url || '', url: r.foreign_landing_url || '', source: r.source || 'Openverse' };
            rec = { id: 'photo:' + meta.ref, blob, meta, created: Date.now() };
            await DB.put('assets', rec).catch(() => {}); await DB.put('assets', { id: mk, ref: meta.ref, created: Date.now() }).catch(() => {}); break;
          } catch (e) { if (e.name === 'AbortError') throw e; }
        }
        if (!rec) return null;
      }
      return { img: await bitmapOf(rec.blob), meta: rec.meta, ref: rec.meta.ref };
    })();
    memo.set(mk, p); p.catch(() => memo.delete(mk)); return p;
  }
  async function photoByRef(ref) {
    const rec = await DB.get('assets', 'photo:' + ref).catch(() => null); if (!rec) return null;
    return { img: await bitmapOf(rec.blob), meta: rec.meta, ref };
  }

  /* ---------- تحميل أصول سيناريو كامل ---------- */
  /* o: {stickers, photos, allowAttr, photoAttr, orient, cacheOnly, signal, onLog} → {stickers[], photos[], credits[]} */
  async function load(script, o) {
    o = o || {}; const n = script.shots.length, res = { stickers: new Array(n).fill(null), photos: new Array(n).fill(null), credits: [] };
    const seen = new Set(), addCredit = (m) => { if (m && !seen.has(m.kind + m.ref)) { seen.add(m.kind + m.ref); res.credits.push(m); } };
    const jobs = [];
    script.shots.forEach((sh, i) => {
      if (o.stickers && (sh.sticker || sh.stickerRef)) jobs.push({ i, t: 'icon' });
      if (o.photos && (sh.photo || sh.photoRef)) jobs.push({ i, t: 'photo' });
    });
    await lim(jobs, 3, async (j) => {
      const sh = script.shots[j.i];
      try {
        let r = null;
        if (j.t === 'icon') {
          if (sh.stickerRef) r = await iconByRef(sh.stickerRef);
          if (!r && sh.sticker) r = await iconFor(sh.sticker, { allowAttr: o.allowAttr, cacheOnly: o.cacheOnly, signal: o.signal });
          if (r) { sh.stickerRef = r.ref; res.stickers[j.i] = r.img; addCredit(r.meta); } else if (o.onLog) o.onLog('لا أيقونة مناسبة للقطة ' + (j.i + 1) + (sh.sticker ? ' («' + sh.sticker + '»)' : '') + '، سأستعمل الأيقونة المرسومة.');
        } else {
          if (sh.photoRef) r = await photoByRef(sh.photoRef);
          if (!r && sh.photo) r = await photoFor(sh.photo, { allowAttr: o.photoAttr, orient: o.orient, cacheOnly: o.cacheOnly, signal: o.signal });
          if (r) { sh.photoRef = r.ref; res.photos[j.i] = r.img; addCredit(r.meta); } else if (o.onLog) o.onLog('لا صورة مناسبة للقطة ' + (j.i + 1) + ' («' + sh.photo + '»)، سأبقي الخلفية المرسومة.');
        }
      } catch (e) { if (e.name === 'AbortError') throw e; if (o.onLog) o.onLog('تعذّر جلب ' + (j.t === 'icon' ? 'أيقونة' : 'صورة') + ' للقطة ' + (j.i + 1) + ': ' + e.message); }
    });
    return res;
  }

  function creditsText(list) {
    return (list || []).map((m) => (m.kind === 'photo' ? 'صورة' : 'أيقونة') + ': «' + m.title + '»' + (m.author ? ' — ' + m.author : '') + ' — ' + m.license + (m.url ? ' — ' + m.url : '')).join('\n');
  }

  /* اختبار سريع للمصادر من جهازك */
  async function selfTest(allowAttr) {
    const out = []; const add = (name, ok, msg) => out.push({ name, ok, msg });
    try { const j = await getJSON(ICONIFY + 'search?query=heart&limit=32&prefixes=' + PREFERRED.join(',')); add('بحث الأيقونات (Iconify)', (j.icons || []).length > 0, (j.icons || []).length + ' نتيجة'); }
    catch (e) { add('بحث الأيقونات (Iconify)', false, e.message); }
    try { const r = await iconFor('heart', { allowAttr }); add('جلب أيقونة وتحويلها', !!r, r ? r.meta.ref + ' — ' + r.meta.license : 'لا نتيجة بترخيص مسموح'); }
    catch (e) { add('جلب أيقونة وتحويلها', false, e.message); }
    try { const j = await getJSON(OPENVERSE + 'images/?q=sunset&license=cc0,pdm&page_size=5&mature=false'); add('بحث الصور (Openverse)', (j.results || []).length > 0, (j.results || []).length + ' نتيجة'); }
    catch (e) { add('بحث الصور (Openverse)', false, e.message); }
    try { const r = await photoFor('sunset', { allowAttr: false, orient: 'port' }); add('جلب صورة كملف محلي (CORS)', !!r, r ? r.meta.license + ' — ' + (r.img.width || '?') + '×' + (r.img.height || '?') : 'لا صورة قابلة للجلب'); }
    catch (e) { add('جلب صورة كملف محلي (CORS)', false, e.message); }
    return out;
  }

  async function clearCache() { memo.clear(); await DB.clear('assets'); }
  async function cacheCount() { try { return (await DB.all('assets')).length; } catch (_) { return 0; } }

  global.Assets = { load, iconFor, photoFor, creditsText, selfTest, clearCache, cacheCount, norm };
})(typeof window !== 'undefined' ? window : globalThis);

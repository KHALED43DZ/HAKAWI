/* stage.js — محرّك الرسم: خلفيات، شخصيات، أيقونات، عنوان علوي ملوّن، ترجمة سفلية بنمط الفيديو
   كل شيء دالّة صرفة في الزمن t، فيمكن المعاينة والتسجيل والاختبار بنفس الكود. */
(function (global) {
  'use strict';
  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const easeOut = (t) => 1 - Math.pow(1 - clamp(t, 0, 1), 3);
  const easeBack = (t) => { t = clamp(t, 0, 1); const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); };

  /* ---------- مفردات (تُستعمل أيضاً في gemini.js للتحقق) ---------- */
  const COLORS = { white: '#ffffff', yellow: '#ffd84a', orange: '#ff9a3c', red: '#ff5a5a', green: '#5be28a', blue: '#6cc0ff', pink: '#ff7eb6' };
  const THEMES = ['night', 'day', 'sunset', 'space', 'nature', 'lab'];
  const ICONS = ['thermometer', 'heart', 'moon', 'sun', 'star', 'clock', 'bulb', 'question', 'exclaim', 'check', 'cross', 'drop', 'flame', 'snow', 'brain', 'book', 'magnifier', 'gear', 'cloud', 'globe', 'apple', 'zzz', 'arrow_up', 'arrow_down'];
  const MOODS = ['neutral', 'happy', 'thinking', 'surprised', 'sad', 'angry', 'sleepy'];
  const FX = ['none', 'heat', 'snow', 'sparkle', 'hearts', 'rain', 'zzz', 'confetti'];
  const SLOTS = ['left', 'center', 'right', 'none'];
  const SPEAKERS = ['narrator', 'kid', 'elder'];
  const HEAD_ICONS = ['x', 'check', 'q'];

  const THEME_DEF = {
    night:  { sky: ['#4b50a8', '#33327a', '#262457'], floor: '#3a2f58', floorTop: '#4a3d6e', glow: 'rgba(255,200,120,0.16)' },
    day:    { sky: ['#7fcdfb', '#a9e0ff', '#d9f2ff'], floor: '#c79a6e', floorTop: '#d8ab7e', glow: 'rgba(255,255,255,0.25)' },
    sunset: { sky: ['#5b2a86', '#ff5e62', '#ffb36b'], floor: '#3a1f4d', floorTop: '#4d2a63', glow: 'rgba(255,190,120,0.22)' },
    space:  { sky: ['#070b24', '#141047', '#2a1a63'], floor: '#120f33', floorTop: '#1c1748', glow: 'rgba(140,120,255,0.18)' },
    nature: { sky: ['#6ec6ff', '#a6e3ff', '#dff6ff'], floor: '#3f9a4d', floorTop: '#56b862', glow: 'rgba(255,255,200,0.2)' },
    lab:    { sky: ['#1b4455', '#256476', '#2f7f8d'], floor: '#16303b', floorTop: '#1f4352', glow: 'rgba(120,255,230,0.14)' }
  };

  const DESIGNS = {
    narrator: { skin: '#f3c9a5', hair: '#2b1b17', style: 'long', top: '#ff6f61', bottom: '#2b2b3a', dress: true, acc: null },
    kid:      { skin: '#e8b98f', hair: '#3a2a1f', style: 'short', top: '#4cc38a', bottom: '#3b4a8a', dress: false, acc: null },
    elder:    { skin: '#e9bf9b', hair: '#e8e8ee', style: 'elder', top: '#8d7bd1', bottom: '#4a4a5a', dress: false, acc: 'glasses' }
  };

  /* ---------- أدوات رسم ---------- */
  function ell(c, x, y, rx, ry) { c.beginPath(); c.ellipse(x, y, Math.max(0.01, rx), Math.max(0.01, ry), 0, 0, TAU); }
  function rr(c, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2); c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
  }
  function line(c, x1, y1, x2, y2, w, col) { c.strokeStyle = col; c.lineWidth = w; c.lineCap = 'round'; c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke(); }
  function toIndic(s) { return String(s).replace(/[0-9]/g, (d) => '٠١٢٣٤٥٦٧٨٩'[d]); }
  const EMOJI_FONT = '"Apple Color Emoji","Noto Color Emoji","Segoe UI Emoji","Twemoji Mozilla",sans-serif';

  /* ---------- التخطيط ---------- */
  function layout(W, H) {
    const land = W > H;
    return land
      ? { land, headY: H * 0.17, capY: H * 0.88, box: { x: 0, y: H * 0.2, w: W, h: H * 0.62 }, hf: H * 0.095, cf: H * 0.082, badgeF: H * 0.036, barH: Math.max(3, H * 0.008), pad: W * 0.03 }
      : { land, headY: H * 0.122, capY: H * 0.826, box: { x: 0, y: H * 0.27, w: W, h: H * 0.5 }, hf: W * 0.08, cf: W * 0.078, badgeF: W * 0.033, barH: Math.max(3, H * 0.0065), pad: W * 0.04 };
  }

  /* ---------- الخلفيات ---------- */
  function drawBackground(c, W, H, L, theme, t, shotT) {
    const T = THEME_DEF[theme] || THEME_DEF.night;
    const g = c.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, T.sky[0]); g.addColorStop(0.55, T.sky[1]); g.addColorStop(1, T.sky[2]);
    c.fillStyle = g; c.fillRect(0, 0, W, H);
    // بقع ضوء ناعمة (bokeh)
    for (let i = 0; i < 5; i++) {
      const bx = (0.15 + 0.7 * ((i * 0.37 + 0.1) % 1)) * W + Math.sin(t * 0.25 + i * 1.7) * W * 0.03;
      const by = (0.2 + 0.5 * ((i * 0.53 + 0.2) % 1)) * H + Math.cos(t * 0.2 + i) * H * 0.02;
      const r = Math.min(W, H) * (0.28 + 0.06 * (i % 3));
      const rg = c.createRadialGradient(bx, by, 0, bx, by, r);
      rg.addColorStop(0, T.glow); rg.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = rg; c.fillRect(bx - r, by - r, r * 2, r * 2);
    }
    const b = L.box, u = Math.min(b.w * 0.9, b.h);
    const floorY = b.y + b.h * 0.82;
    // زخارف
    if (theme === 'night') {
      const ws = u * 0.5, wx = L.land ? W * 0.74 : W * 0.72, wy = L.land ? H * 0.2 : H * 0.14;
      c.fillStyle = '#12164a'; rr(c, wx - ws / 2, wy, ws, ws * 1.05, 4); c.fill();
      c.strokeStyle = '#6b5a52'; c.lineWidth = Math.max(3, u * 0.025); rr(c, wx - ws / 2, wy, ws, ws * 1.05, 4); c.stroke();
      c.lineWidth = Math.max(2, u * 0.018); c.beginPath(); c.moveTo(wx, wy); c.lineTo(wx, wy + ws * 1.05); c.moveTo(wx - ws / 2, wy + ws * 0.52); c.lineTo(wx + ws / 2, wy + ws * 0.52); c.stroke();
      for (let i = 0; i < 7; i++) { const sx = wx - ws / 2 + ((i * 53) % 97) / 97 * ws, sy = wy + ((i * 31) % 89) / 89 * ws * 1.0; c.fillStyle = `rgba(255,255,255,${0.5 + 0.5 * Math.sin(t * 2 + i)})`; c.fillRect(sx, sy, 2, 2); }
      drawIcon(c, 'moon', wx + ws * 0.18, wy + ws * 0.3, ws * 0.2, t);
      // مصباح
      const lx = W * (L.land ? 0.08 : 0.06);
      c.fillStyle = '#6b4a3a'; c.fillRect(lx - 3, floorY - u * 0.8, 6, u * 0.8);
      c.fillStyle = '#e9c040'; c.beginPath(); c.moveTo(lx - u * 0.12, floorY - u * 0.8); c.quadraticCurveTo(lx, floorY - u * 0.98, lx + u * 0.12, floorY - u * 0.8); c.closePath(); c.fill();
    } else if (theme === 'day') {
      drawIcon(c, 'sun', W * 0.82, b.y - u * 0.02, u * 0.16, t);
      for (let i = 0; i < 3; i++) drawIcon(c, 'cloud', ((i * 0.4 + 0.1 + t * 0.01) % 1.2 - 0.1) * W, b.y + u * (0.08 + i * 0.13), u * (0.15 + i * 0.03), t);
    } else if (theme === 'sunset') {
      c.fillStyle = '#ffe9a8'; ell(c, W * 0.5, floorY - u * 0.1, u * 0.26, u * 0.26); c.fill();
      c.fillStyle = '#4d2a63'; c.beginPath(); c.moveTo(0, floorY); for (let x = 0; x <= W; x += W / 12) c.lineTo(x, floorY - u * (0.12 + 0.1 * Math.sin(x * 0.02 + 1))); c.lineTo(W, floorY); c.closePath(); c.fill();
    } else if (theme === 'space') {
      for (let i = 0; i < 40; i++) { const sx = ((i * 97) % 100) / 100 * W, sy = ((i * 61) % 100) / 100 * H * 0.85; c.fillStyle = `rgba(255,255,255,${0.3 + 0.7 * Math.abs(Math.sin(t * 1.5 + i))})`; c.fillRect(sx, sy, 2, 2); }
      const pg = c.createRadialGradient(W * 0.22, b.y + u * 0.2, 0, W * 0.22, b.y + u * 0.2, u * 0.22);
      pg.addColorStop(0, '#ffb27a'); pg.addColorStop(1, '#c4506b'); c.fillStyle = pg; ell(c, W * 0.22, b.y + u * 0.2, u * 0.2, u * 0.2); c.fill();
      c.strokeStyle = 'rgba(255,220,180,.7)'; c.lineWidth = 3; ell(c, W * 0.22, b.y + u * 0.2, u * 0.34, u * 0.08); c.stroke();
    } else if (theme === 'nature') {
      c.fillStyle = '#58b96a'; c.beginPath(); c.moveTo(0, floorY); for (let x = 0; x <= W; x += W / 10) c.lineTo(x, floorY - u * (0.16 + 0.09 * Math.sin(x * 0.015))); c.lineTo(W, floorY); c.closePath(); c.fill();
      drawIcon(c, 'cloud', ((0.3 + t * 0.012) % 1.2 - 0.1) * W, b.y + u * 0.1, u * 0.16, t);
      drawIcon(c, 'sun', W * 0.16, b.y + u * 0.02, u * 0.12, t);
    } else if (theme === 'lab') {
      c.fillStyle = '#2b5566'; c.fillRect(0, floorY - u * 0.55, W, u * 0.04);
      for (let i = 0; i < 4; i++) { const fx = W * (0.12 + i * 0.22), col = ['#ff8aa8', '#7ef0c0', '#ffd84a', '#8ab6ff'][i]; c.fillStyle = col; rr(c, fx, floorY - u * 0.55 - u * 0.15, u * 0.1, u * 0.15, 5); c.fill(); c.fillStyle = 'rgba(255,255,255,.35)'; c.fillRect(fx + 2, floorY - u * 0.55 - u * 0.15, u * 0.02, u * 0.15); }
    }
    // الأرضية
    c.fillStyle = T.floor; c.fillRect(0, floorY, W, H - floorY);
    c.fillStyle = T.floorTop; c.fillRect(0, floorY, W, Math.max(3, u * 0.03));
    return floorY;
  }

  /* ---------- الأيقونات (متجهية) ---------- */
  function drawIcon(c, name, x, y, r, t) {
    c.save(); c.translate(x, y);
    const lw = Math.max(2, r * 0.09);
    switch (name) {
      case 'thermometer': {
        const lvl = 0.45 + 0.4 * (0.5 + 0.5 * Math.sin(t * 1.6));
        c.fillStyle = '#fff6ee'; rr(c, -r * 0.16, -r, r * 0.32, r * 1.5, r * 0.16); c.fill();
        c.strokeStyle = '#7a5a44'; c.lineWidth = lw; rr(c, -r * 0.16, -r, r * 0.32, r * 1.5, r * 0.16); c.stroke();
        c.fillStyle = '#ff8a2a'; rr(c, -r * 0.08, lerp(0.35, -0.9, lvl) * r, r * 0.16, (0.35 - lerp(0.35, -0.9, lvl)) * r + r * 0.1, r * 0.08); c.fill();
        c.fillStyle = '#ff8a2a'; ell(c, 0, r * 0.62, r * 0.3, r * 0.3); c.fill(); c.strokeStyle = '#7a5a44'; c.stroke();
        break; }
      case 'heart': {
        const s = 1 + 0.08 * Math.sin(t * 5); c.scale(s, s);
        c.fillStyle = '#ff4b5c'; c.beginPath(); c.moveTo(0, r * 0.75); c.bezierCurveTo(-r * 1.2, -r * 0.1, -r * 0.7, -r * 0.95, 0, -r * 0.35); c.bezierCurveTo(r * 0.7, -r * 0.95, r * 1.2, -r * 0.1, 0, r * 0.75); c.fill();
        c.fillStyle = 'rgba(255,255,255,.45)'; ell(c, -r * 0.45, -r * 0.35, r * 0.14, r * 0.09); c.fill();
        break; }
      case 'moon': {
        c.save(); c.beginPath(); c.arc(0, 0, r, 0, TAU); c.clip();
        c.fillStyle = '#ffe9a8'; c.beginPath(); c.arc(0, 0, r, 0, TAU); c.moveTo(r * 0.55 + r * 0.85, -r * 0.2); c.arc(r * 0.55, -r * 0.2, r * 0.85, 0, TAU); c.fill('evenodd');
        c.restore();
        break; }
      case 'sun': {
        c.rotate(t * 0.3); c.strokeStyle = '#ffc93c'; c.lineWidth = Math.max(3, r * 0.13); c.lineCap = 'round';
        for (let i = 0; i < 10; i++) { const a = i / 10 * TAU; c.beginPath(); c.moveTo(Math.cos(a) * r * 1.15, Math.sin(a) * r * 1.15); c.lineTo(Math.cos(a) * r * 1.5, Math.sin(a) * r * 1.5); c.stroke(); }
        c.fillStyle = '#ffd84a'; c.beginPath(); c.arc(0, 0, r, 0, TAU); c.fill();
        break; }
      case 'star': {
        c.rotate(Math.sin(t * 2) * 0.15); c.fillStyle = '#ffd23c'; c.beginPath();
        for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rad = i % 2 ? r * 0.45 : r; c.lineTo(Math.cos(a) * rad, Math.sin(a) * rad); }
        c.closePath(); c.fill(); c.strokeStyle = '#c99400'; c.lineWidth = lw * 0.6; c.lineJoin = 'round'; c.stroke();
        break; }
      case 'clock': {
        c.fillStyle = '#fff'; c.beginPath(); c.arc(0, 0, r, 0, TAU); c.fill(); c.strokeStyle = '#4b4f7a'; c.lineWidth = lw * 1.4; c.stroke();
        for (let i = 0; i < 12; i++) { const a = i / 12 * TAU; line(c, Math.cos(a) * r * 0.82, Math.sin(a) * r * 0.82, Math.cos(a) * r * 0.92, Math.sin(a) * r * 0.92, lw * 0.6, '#4b4f7a'); }
        const am = t * 1.2 - Math.PI / 2, ah = t * 0.1 - Math.PI / 2;
        line(c, 0, 0, Math.cos(am) * r * 0.7, Math.sin(am) * r * 0.7, lw * 0.8, '#ff5a5a'); line(c, 0, 0, Math.cos(ah) * r * 0.45, Math.sin(ah) * r * 0.45, lw * 1.2, '#2b2f5a');
        break; }
      case 'bulb': {
        const gl = c.createRadialGradient(0, -r * 0.2, 0, 0, -r * 0.2, r * 1.7); gl.addColorStop(0, 'rgba(255,230,120,.55)'); gl.addColorStop(1, 'rgba(255,230,120,0)'); c.fillStyle = gl; c.fillRect(-r * 2, -r * 2, r * 4, r * 4);
        c.fillStyle = '#ffe27a'; c.beginPath(); c.arc(0, -r * 0.2, r * 0.7, 0, TAU); c.fill();
        c.fillStyle = '#9aa0b5'; rr(c, -r * 0.3, r * 0.4, r * 0.6, r * 0.45, r * 0.1); c.fill();
        c.strokeStyle = '#d9a400'; c.lineWidth = lw; c.beginPath(); c.moveTo(-r * 0.2, r * 0.2); c.lineTo(0, -r * 0.1); c.lineTo(r * 0.2, r * 0.2); c.stroke();
        break; }
      case 'question': case 'exclaim': case 'check': case 'cross': {
        const col = { question: '#4a90e2', exclaim: '#ff7a3c', check: '#34c76a', cross: '#ff4b4b' }[name];
        c.fillStyle = col; c.beginPath(); c.arc(0, 0, r, 0, TAU); c.fill();
        c.strokeStyle = '#fff'; c.fillStyle = '#fff'; c.lineWidth = r * 0.2; c.lineCap = 'round'; c.lineJoin = 'round';
        if (name === 'check') { c.beginPath(); c.moveTo(-r * 0.45, 0); c.lineTo(-r * 0.1, r * 0.35); c.lineTo(r * 0.5, -r * 0.35); c.stroke(); }
        else if (name === 'cross') { c.beginPath(); c.moveTo(-r * 0.4, -r * 0.4); c.lineTo(r * 0.4, r * 0.4); c.moveTo(r * 0.4, -r * 0.4); c.lineTo(-r * 0.4, r * 0.4); c.stroke(); }
        else { c.font = `900 ${r * 1.4}px Cairo, Tajawal, sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(name === 'question' ? '؟' : '!', 0, r * 0.08); }
        break; }
      case 'drop': {
        c.fillStyle = '#4fb4ff'; c.beginPath(); c.moveTo(0, -r); c.bezierCurveTo(r * 0.9, -r * 0.1, r * 0.8, r * 0.9, 0, r * 0.9); c.bezierCurveTo(-r * 0.8, r * 0.9, -r * 0.9, -r * 0.1, 0, -r); c.fill();
        c.fillStyle = 'rgba(255,255,255,.5)'; ell(c, -r * 0.28, r * 0.2, r * 0.1, r * 0.2); c.fill();
        break; }
      case 'flame': {
        const s = 1 + 0.06 * Math.sin(t * 9); c.scale(1, s);
        c.fillStyle = '#ff7a1c'; c.beginPath(); c.moveTo(0, -r); c.bezierCurveTo(r * 0.3, -r * 0.5, r * 0.9, -r * 0.1, r * 0.6, r * 0.5); c.bezierCurveTo(r * 0.4, r * 0.95, -r * 0.4, r * 0.95, -r * 0.6, r * 0.5); c.bezierCurveTo(-r * 0.8, r * 0.1, -r * 0.2, -r * 0.3, 0, -r); c.fill();
        c.fillStyle = '#ffd23c'; c.beginPath(); c.moveTo(0, -r * 0.2); c.bezierCurveTo(r * 0.3, r * 0.1, r * 0.4, r * 0.5, 0, r * 0.7); c.bezierCurveTo(-r * 0.4, r * 0.5, -r * 0.3, r * 0.1, 0, -r * 0.2); c.fill();
        break; }
      case 'snow': {
        c.rotate(t * 0.4); c.strokeStyle = '#d8f1ff'; c.lineWidth = lw * 1.1; c.lineCap = 'round';
        for (let i = 0; i < 6; i++) { c.save(); c.rotate(i / 6 * TAU); c.beginPath(); c.moveTo(0, 0); c.lineTo(0, -r); c.moveTo(0, -r * 0.6); c.lineTo(-r * 0.2, -r * 0.8); c.moveTo(0, -r * 0.6); c.lineTo(r * 0.2, -r * 0.8); c.stroke(); c.restore(); }
        break; }
      case 'brain': {
        c.fillStyle = '#ff9fb8'; for (const [bx, by, br] of [[-0.35, -0.2, 0.5], [0.35, -0.2, 0.5], [-0.3, 0.3, 0.42], [0.3, 0.3, 0.42], [0, 0.05, 0.5]]) { c.beginPath(); c.arc(bx * r, by * r, br * r, 0, TAU); c.fill(); }
        c.strokeStyle = '#d96a8e'; c.lineWidth = lw; c.lineCap = 'round'; c.beginPath(); c.moveTo(0, -r * 0.7); c.quadraticCurveTo(r * 0.2, 0, 0, r * 0.7); c.moveTo(-r * 0.5, -r * 0.1); c.quadraticCurveTo(-r * 0.25, 0, -r * 0.45, r * 0.3); c.moveTo(r * 0.5, -r * 0.1); c.quadraticCurveTo(r * 0.25, 0, r * 0.45, r * 0.3); c.stroke();
        break; }
      case 'book': {
        c.fillStyle = '#4a6cf0'; rr(c, -r, -r * 0.65, r * 2, r * 1.4, r * 0.1); c.fill();
        c.fillStyle = '#fff8e8'; c.beginPath(); c.moveTo(0, -r * 0.5); c.quadraticCurveTo(-r * 0.5, -r * 0.7, -r * 0.9, -r * 0.5); c.lineTo(-r * 0.9, r * 0.55); c.quadraticCurveTo(-r * 0.5, r * 0.35, 0, r * 0.55); c.closePath(); c.fill();
        c.beginPath(); c.moveTo(0, -r * 0.5); c.quadraticCurveTo(r * 0.5, -r * 0.7, r * 0.9, -r * 0.5); c.lineTo(r * 0.9, r * 0.55); c.quadraticCurveTo(r * 0.5, r * 0.35, 0, r * 0.55); c.closePath(); c.fill();
        c.strokeStyle = '#c9c0a8'; c.lineWidth = lw * 0.5; for (let i = 0; i < 3; i++) { line(c, -r * 0.7, -r * 0.2 + i * r * 0.22, -r * 0.15, -r * 0.2 + i * r * 0.22, lw * 0.5, '#c9c0a8'); line(c, r * 0.15, -r * 0.2 + i * r * 0.22, r * 0.7, -r * 0.2 + i * r * 0.22, lw * 0.5, '#c9c0a8'); }
        break; }
      case 'magnifier': {
        c.rotate(Math.sin(t * 2) * 0.12); c.fillStyle = 'rgba(190,230,255,.45)'; c.beginPath(); c.arc(-r * 0.15, -r * 0.15, r * 0.65, 0, TAU); c.fill();
        c.strokeStyle = '#e8eefc'; c.lineWidth = r * 0.16; c.stroke(); line(c, r * 0.32, r * 0.32, r * 0.95, r * 0.95, r * 0.22, '#c98a4b');
        break; }
      case 'gear': {
        c.rotate(t * 0.6); c.fillStyle = '#b8c0d4'; c.beginPath();
        for (let i = 0; i < 16; i++) { const a = i / 16 * TAU, rad = (i % 2 ? 0.78 : 1) * r, a2 = (i + 1) / 16 * TAU; c.lineTo(Math.cos(a) * rad, Math.sin(a) * rad); c.lineTo(Math.cos(a2 - 0.01) * rad, Math.sin(a2 - 0.01) * rad); }
        c.closePath(); c.moveTo(r * 0.35, 0); c.arc(0, 0, r * 0.35, 0, TAU); c.fill('evenodd');
        break; }
      case 'cloud': {
        c.fillStyle = 'rgba(255,255,255,.92)'; for (const [bx, by, br] of [[-0.5, 0.1, 0.45], [0, -0.15, 0.6], [0.55, 0.1, 0.45]]) { c.beginPath(); c.arc(bx * r, by * r, br * r, 0, TAU); c.fill(); }
        rr(c, -r * 0.9, 0.05 * r, r * 1.9, r * 0.5, r * 0.25); c.fill();
        break; }
      case 'globe': {
        c.fillStyle = '#3f9bff'; c.beginPath(); c.arc(0, 0, r, 0, TAU); c.fill();
        c.save(); c.beginPath(); c.arc(0, 0, r, 0, TAU); c.clip(); c.fillStyle = '#4fcf7a'; const sh = (t * 0.1 % 1) * r * 2;
        for (const k of [0, 1]) { c.save(); c.translate(-sh + k * r * 2.2, 0); ell(c, -r * 0.2, -r * 0.2, r * 0.45, r * 0.35); c.fill(); ell(c, r * 0.5, r * 0.35, r * 0.3, r * 0.25); c.fill(); c.restore(); }
        c.restore(); c.strokeStyle = 'rgba(255,255,255,.4)'; c.lineWidth = lw * 0.5; c.beginPath(); c.arc(0, 0, r, 0, TAU); c.stroke();
        break; }
      case 'apple': {
        c.fillStyle = '#ff4b4b'; c.beginPath(); c.arc(-r * 0.3, r * 0.05, r * 0.65, 0, TAU); c.arc(r * 0.3, r * 0.05, r * 0.65, 0, TAU); c.fill();
        c.strokeStyle = '#6b4a2a'; c.lineWidth = lw; line(c, 0, -r * 0.45, r * 0.08, -r * 0.9, lw, '#6b4a2a'); c.fillStyle = '#4cc35a'; ell(c, r * 0.35, -r * 0.7, r * 0.3, r * 0.14); c.fill();
        break; }
      case 'zzz': {
        c.fillStyle = '#d8e4ff'; c.textAlign = 'center'; c.textBaseline = 'middle';
        for (let i = 0; i < 3; i++) { const p = ((t * 0.5 + i / 3) % 1); c.globalAlpha = Math.sin(p * Math.PI); c.font = `900 ${r * (0.6 + i * 0.3)}px Cairo, sans-serif`; c.fillText('Z', (p - 0.3) * r * 1.6, -p * r * 1.8 + r * 0.6); }
        c.globalAlpha = 1; break; }
      case 'arrow_up': case 'arrow_down': {
        const d = name === 'arrow_up' ? -1 : 1, bob = Math.sin(t * 4) * r * 0.08;
        c.translate(0, bob * d); c.fillStyle = d < 0 ? '#34c76a' : '#ff5a5a';
        c.beginPath(); c.moveTo(0, d * r); c.lineTo(r * 0.8, -d * r * 0.1); c.lineTo(r * 0.3, -d * r * 0.1); c.lineTo(r * 0.3, -d * r); c.lineTo(-r * 0.3, -d * r); c.lineTo(-r * 0.3, -d * r * 0.1); c.lineTo(-r * 0.8, -d * r * 0.1); c.closePath(); c.fill();
        break; }
      default: break;
    }
    c.restore();
  }

  /* أيقونة/ملصق جاهز (كانفس أو صورة) بحجم r */
  function drawSticker(c, img, x, y, r, t) {
    const iw = img.naturalWidth || img.width || 1, ih = img.naturalHeight || img.height || 1, sz = r * 1.8, ar = iw / ih;
    const w = ar >= 1 ? sz : sz * ar, h = ar >= 1 ? sz / ar : sz;
    c.save(); c.translate(x, y + Math.sin(t * 2) * r * 0.05); c.rotate(Math.sin(t * 1.6) * 0.05);
    c.fillStyle = 'rgba(255,255,255,0.10)'; c.beginPath(); c.arc(0, 0, sz * 0.55, 0, TAU); c.fill();
    c.shadowColor = 'rgba(0,0,0,.35)'; c.shadowBlur = r * 0.25; c.shadowOffsetY = r * 0.08;
    c.drawImage(img, -w / 2, -h / 2, w, h); c.restore();
  }
  /* صورة خلفية بملء الإطار مع حركة تقريب بطيئة وتعتيم لقراءة النص */
  function drawPhotoBg(c, W, H, L, img, shotT, dur) {
    const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
    const k = Math.max(W / iw, H / ih) * (1 + 0.07 * clamp(shotT / Math.max(1, dur), 0, 1));
    c.fillStyle = '#10112c'; c.fillRect(0, 0, W, H);
    c.drawImage(img, (W - iw * k) / 2, (H - ih * k) / 2, iw * k, ih * k);
    const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, 'rgba(8,9,32,.50)'); g.addColorStop(0.5, 'rgba(8,9,32,.22)'); g.addColorStop(1, 'rgba(8,9,32,.68)');
    c.fillStyle = g; c.fillRect(0, 0, W, H);
    return L.box.y + L.box.h * 0.82;
  }

  function drawEmoji(c, ch, x, y, r, t) {
    c.save(); c.translate(x, y);
    c.fillStyle = 'rgba(255,255,255,0.16)'; c.beginPath(); c.arc(0, 0, r * 1.05, 0, TAU); c.fill();
    c.font = `${Math.round(r * 1.5)}px ${EMOJI_FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = '#fff';
    c.rotate(Math.sin(t * 2.2) * 0.06); c.fillText(ch, 0, r * 0.08);
    c.restore();
  }

  /* ---------- مؤثرات ---------- */
  function drawFx(c, name, box, t, floorY) {
    if (!name || name === 'none') return;
    const u = Math.min(box.w * 0.9, box.h);
    c.save();
    if (name === 'heat') {
      c.strokeStyle = 'rgba(255,150,70,.85)'; c.lineWidth = Math.max(2, u * 0.012); c.lineCap = 'round';
      for (let i = 0; i < 9; i++) { const p = (t * 0.45 + i * 0.37) % 1, x = box.x + box.w * (0.14 + (i * 0.1)) % box.w, y0 = floorY - u * 0.1 - p * u * 0.7; c.globalAlpha = Math.sin(p * Math.PI) * 0.9; c.beginPath(); for (let k = 0; k <= 8; k++) { const yy = y0 - k * u * 0.018, xx = x + Math.sin(k * 0.9 + t * 4 + i) * u * 0.02; k ? c.lineTo(xx, yy) : c.moveTo(xx, yy); } c.stroke(); }
    } else if (name === 'snow') {
      c.fillStyle = '#fff';
      for (let i = 0; i < 26; i++) { const p = (t * 0.18 + i * 0.137) % 1, x = (i * 0.0617 * box.w * 7 + Math.sin(t + i) * 12) % box.w, y = box.y - u * 0.2 + p * (floorY - box.y + u * 0.3); c.globalAlpha = 0.85; c.beginPath(); c.arc(box.x + x, y, 1.5 + (i % 3), 0, TAU); c.fill(); }
    } else if (name === 'sparkle') {
      for (let i = 0; i < 12; i++) { const x = box.x + ((i * 0.431 + 0.1) % 1) * box.w, y = box.y + ((i * 0.277 + 0.05) % 1) * (floorY - box.y), s = Math.max(0, Math.sin(t * 3 + i * 1.3)); c.globalAlpha = s; c.fillStyle = '#fff3a8'; const r = u * 0.03 * (0.5 + s); c.beginPath(); c.moveTo(x, y - r * 2); c.lineTo(x + r * 0.5, y - r * 0.5); c.lineTo(x + r * 2, y); c.lineTo(x + r * 0.5, y + r * 0.5); c.lineTo(x, y + r * 2); c.lineTo(x - r * 0.5, y + r * 0.5); c.lineTo(x - r * 2, y); c.lineTo(x - r * 0.5, y - r * 0.5); c.closePath(); c.fill(); }
    } else if (name === 'hearts') {
      for (let i = 0; i < 7; i++) { const p = (t * 0.3 + i * 0.19) % 1, x = box.x + box.w * (0.12 + ((i * 0.29) % 0.76)) + Math.sin(t * 2 + i) * 8, y = floorY - p * (floorY - box.y); c.globalAlpha = Math.sin(p * Math.PI) * 0.9; drawIcon(c, 'heart', x, y, u * 0.045 + (i % 3) * 3, t + i); }
    } else if (name === 'rain') {
      c.strokeStyle = 'rgba(190,225,255,.8)'; c.lineWidth = 2; c.lineCap = 'round';
      for (let i = 0; i < 34; i++) { const p = (t * 1.1 + i * 0.213) % 1, x = box.x + ((i * 0.347) % 1) * box.w, y = box.y - u * 0.1 + p * (floorY - box.y + u * 0.2); c.beginPath(); c.moveTo(x, y); c.lineTo(x - 6, y + 16); c.stroke(); }
    } else if (name === 'zzz') {
      drawIcon(c, 'zzz', box.x + box.w * 0.3, floorY - u * 0.55, u * 0.22, t);
    } else if (name === 'confetti') {
      const cols = ['#ff5a5a', '#ffd84a', '#5be28a', '#6cc0ff', '#ff7eb6'];
      for (let i = 0; i < 32; i++) { const p = (t * 0.35 + i * 0.113) % 1, x = box.x + ((i * 0.381) % 1) * box.w + Math.sin(t * 3 + i) * 10, y = box.y - u * 0.1 + p * (floorY - box.y + u * 0.2); c.save(); c.translate(x, y); c.rotate(t * 3 + i); c.fillStyle = cols[i % 5]; c.fillRect(-4, -2, 8, 4); c.restore(); }
    }
    c.restore();
  }

  /* ---------- الشخصية ---------- */
  function drawChar(c, d, x, y, s, o) {
    const t = o.t, mood = o.mood || 'neutral', mouth = clamp(o.mouth || 0, 0, 1);
    c.save(); c.translate(x, y);
    if (o.flip) c.scale(-1, 1);
    c.fillStyle = 'rgba(0,0,0,.22)'; ell(c, 0, 0.004 * s, 0.2 * s, 0.032 * s); c.fill();
    const bob = Math.sin(t * 2.4) * 0.006 * s + mouth * 0.004 * s;
    c.translate(0, -bob);
    // الساقان
    c.fillStyle = d.bottom;
    if (!d.dress) { rr(c, -0.085 * s, -0.24 * s, 0.07 * s, 0.23 * s, 0.03 * s); c.fill(); rr(c, 0.015 * s, -0.24 * s, 0.07 * s, 0.23 * s, 0.03 * s); c.fill(); }
    else { rr(c, -0.075 * s, -0.22 * s, 0.045 * s, 0.215 * s, 0.02 * s); c.fill(); rr(c, 0.03 * s, -0.22 * s, 0.045 * s, 0.215 * s, 0.02 * s); c.fill(); }
    c.fillStyle = '#23232f'; ell(c, -0.06 * s, -0.005 * s, 0.05 * s, 0.022 * s); c.fill(); ell(c, 0.06 * s, -0.005 * s, 0.05 * s, 0.022 * s); c.fill();
    // الشعر الطويل (خلف)
    if (d.style === 'long') { c.fillStyle = d.hair; rr(c, -0.2 * s, -0.9 * s, 0.4 * s, 0.46 * s, 0.17 * s); c.fill(); }
    // الجسم
    c.fillStyle = d.top;
    c.beginPath();
    if (d.dress) { c.moveTo(-0.13 * s, -0.56 * s); c.lineTo(0.13 * s, -0.56 * s); c.lineTo(0.2 * s, -0.2 * s); c.lineTo(-0.2 * s, -0.2 * s); }
    else { c.moveTo(-0.14 * s, -0.56 * s); c.lineTo(0.14 * s, -0.56 * s); c.lineTo(0.15 * s, -0.25 * s); c.lineTo(-0.15 * s, -0.25 * s); }
    c.closePath(); c.fill();
    if (!d.dress) { c.fillStyle = d.bottom; rr(c, -0.15 * s, -0.27 * s, 0.3 * s, 0.05 * s, 0.015 * s); c.fill(); }
    // الذراعان
    const pose = o.pose || 'idle', sway = Math.sin(t * 2.6) * 0.1 + mouth * 0.25 * Math.sin(t * 7);
    const armL = 0.25 * s, sk = d.skin, sh = 0.53 * s, th = 0.045 * s;
    function arm(side, deg, len) {
      const sx = side * 0.14 * s, sy = -sh, a = deg * Math.PI / 180;
      const ex = sx + side * len * Math.sin(a), ey = sy + len * Math.cos(a);
      line(c, sx, sy, ex, ey, th, d.top); c.fillStyle = sk; c.beginPath(); c.arc(ex, ey, 0.032 * s, 0, TAU); c.fill();
    }
    if (pose === 'think') {
      arm(-1, 14 + sway * 20, armL);
      const sx = 0.14 * s, sy = -sh, ex = 0.19 * s, ey = -0.36 * s, hx = 0.06 * s, hy = -0.6 * s;
      line(c, sx, sy, ex, ey, th, d.top); line(c, ex, ey, hx, hy, th, d.top); c.fillStyle = sk; c.beginPath(); c.arc(hx, hy, 0.032 * s, 0, TAU); c.fill();
    } else if (pose === 'wave') { arm(-1, 14, armL); arm(1, 145 + 22 * Math.sin(t * 8), armL); }
    else if (pose === 'up') { arm(-1, 150 + 10 * Math.sin(t * 7), armL); arm(1, 150 - 10 * Math.sin(t * 7), armL); }
    else if (pose === 'point') { arm(-1, 14 + sway * 10, armL); arm(1, -100 - 6 * Math.sin(t * 3), armL * 1.05); }
    else if (pose === 'shrug') { arm(-1, 55, armL * 0.9); arm(1, 55, armL * 0.9); }
    else { arm(-1, 12 + sway * 25, armL); arm(1, 12 - sway * 25, armL); }
    // العنق والرأس
    c.fillStyle = sk; rr(c, -0.03 * s, -0.6 * s, 0.06 * s, 0.07 * s, 0.02 * s); c.fill();
    const hy = -0.73 * s, hr = 0.175 * s;
    c.fillStyle = sk; ell(c, 0, hy, hr, hr * 1.04); c.fill();
    // شعر أمامي
    c.fillStyle = d.hair;
    if (d.style === 'long') { c.beginPath(); c.moveTo(-hr * 1.04, hy + 0.02 * s); c.quadraticCurveTo(-hr * 1.1, hy - hr * 1.3, 0, hy - hr * 1.15); c.quadraticCurveTo(hr * 1.1, hy - hr * 1.3, hr * 1.04, hy + 0.02 * s); c.quadraticCurveTo(hr * 0.4, hy - hr * 0.55, -hr * 0.2, hy - hr * 0.55); c.quadraticCurveTo(-hr * 0.8, hy - hr * 0.45, -hr * 1.04, hy + 0.02 * s); c.fill(); }
    else if (d.style === 'short') { c.beginPath(); c.moveTo(-hr * 1.03, hy - 0.01 * s); c.quadraticCurveTo(-hr * 1.1, hy - hr * 1.35, 0, hy - hr * 1.2); c.quadraticCurveTo(hr * 1.1, hy - hr * 1.35, hr * 1.03, hy - 0.01 * s); c.quadraticCurveTo(hr * 0.5, hy - hr * 0.6, 0, hy - hr * 0.7); c.quadraticCurveTo(-hr * 0.5, hy - hr * 0.6, -hr * 1.03, hy - 0.01 * s); c.fill(); }
    else { // كبير السن: جانبان أبيضان
      ell(c, -hr * 1.0, hy + 0.01 * s, hr * 0.22, hr * 0.45); c.fill(); ell(c, hr * 1.0, hy + 0.01 * s, hr * 0.22, hr * 0.45); c.fill();
      c.beginPath(); c.moveTo(-hr * 0.8, hy - hr * 0.8); c.quadraticCurveTo(0, hy - hr * 1.2, hr * 0.8, hy - hr * 0.8); c.quadraticCurveTo(0, hy - hr * 0.95, -hr * 0.8, hy - hr * 0.8); c.fill();
    }
    // الوجه
    const blink = (t % 3.4) > 3.28, ex = 0.065 * s, ey = hy + 0.005 * s;
    const bigEye = mood === 'surprised' ? 1.3 : (mood === 'sleepy' ? 0.5 : 1);
    const lx = clamp(o.look || 0, -1, 1) * 0.012 * s;
    for (const sd of [-1, 1]) {
      if (blink || mood === 'sleepy' && (t % 2) > 0.3) { line(c, sd * ex - 0.035 * s, ey, sd * ex + 0.035 * s, ey, 0.012 * s, '#3a2a2a'); }
      else {
        c.fillStyle = '#fff'; ell(c, sd * ex, ey, 0.04 * s, 0.042 * s * bigEye); c.fill();
        c.fillStyle = '#2b2233'; ell(c, sd * ex + lx, ey + 0.004 * s, 0.021 * s, 0.024 * s * Math.min(1.2, bigEye)); c.fill();
        c.fillStyle = '#fff'; ell(c, sd * ex + lx - 0.006 * s, ey - 0.006 * s, 0.006 * s, 0.006 * s); c.fill();
      }
      // حاجب
      const by = ey - 0.07 * s * (mood === 'surprised' ? 1.25 : 1), bw = 0.04 * s;
      let ia = 0, oa = 0;
      if (mood === 'happy') { ia = -0.01; oa = -0.02; } else if (mood === 'sad') { ia = -0.035; oa = 0.012; }
      else if (mood === 'angry') { ia = 0.03; oa = -0.012; } else if (mood === 'thinking' && sd === 1) { ia = -0.02; oa = -0.03; }
      line(c, sd * (ex - bw), by + ia * s, sd * (ex + bw), by + oa * s, 0.012 * s, d.hair === '#e8e8ee' ? '#9a9aa8' : '#2b1b17');
    }
    if (d.acc === 'glasses') { c.strokeStyle = '#3a3a48'; c.lineWidth = 0.01 * s; for (const sd of [-1, 1]) { c.beginPath(); c.arc(sd * ex, ey, 0.052 * s, 0, TAU); c.stroke(); } line(c, -ex + 0.052 * s, ey, ex - 0.052 * s, ey, 0.01 * s, '#3a3a48'); }
    // خدود
    c.fillStyle = 'rgba(255,120,120,.28)'; ell(c, -0.1 * s, hy + 0.05 * s, 0.026 * s, 0.016 * s); c.fill(); ell(c, 0.1 * s, hy + 0.05 * s, 0.026 * s, 0.016 * s); c.fill();
    // الفم
    const my = hy + 0.085 * s;
    if (mouth > 0.08) { c.fillStyle = '#7a2434'; ell(c, 0, my, 0.03 * s + mouth * 0.012 * s, 0.008 * s + mouth * 0.034 * s); c.fill(); c.fillStyle = '#ff8a9a'; ell(c, 0, my + (0.008 * s + mouth * 0.034 * s) * 0.45, 0.018 * s, (0.008 * s + mouth * 0.034 * s) * 0.4); c.fill(); }
    else if (mood === 'surprised') { c.fillStyle = '#7a2434'; ell(c, 0, my, 0.02 * s, 0.026 * s); c.fill(); }
    else { c.strokeStyle = '#7a2434'; c.lineWidth = 0.011 * s; c.lineCap = 'round'; c.beginPath(); if (mood === 'sad' || mood === 'angry') { c.moveTo(-0.03 * s, my + 0.008 * s); c.quadraticCurveTo(0, my - 0.012 * s, 0.03 * s, my + 0.008 * s); } else { c.moveTo(-0.032 * s, my - 0.004 * s); c.quadraticCurveTo(0, my + 0.022 * s, 0.032 * s, my - 0.004 * s); } c.stroke(); }
    if (d.style === 'elder') { c.fillStyle = '#e8e8ee'; c.beginPath(); c.moveTo(-0.055 * s, my - 0.018 * s); c.quadraticCurveTo(0, my - 0.045 * s, 0.055 * s, my - 0.018 * s); c.quadraticCurveTo(0, my - 0.004 * s, -0.055 * s, my - 0.018 * s); c.fill(); }
    c.restore();
  }
  const MOOD_POSE = { neutral: 'idle', happy: 'wave', thinking: 'think', surprised: 'up', sad: 'idle', angry: 'point', sleepy: 'idle' };

  /* ---------- النصوص ---------- */
  function fitFont(c, text, size, weight, family, maxW) {
    c.font = `${weight} ${size}px ${family}`;
    const w = c.measureText(text).width;
    if (w > maxW) { size = size * maxW / w; c.font = `${weight} ${size}px ${family}`; }
    return size;
  }
  function drawText(c, text, x, y, size, fill, opts) {
    opts = opts || {};
    c.save(); c.translate(x, y);
    if (opts.scale && opts.scale !== 1) c.scale(opts.scale, opts.scale);
    if (opts.alpha !== undefined) c.globalAlpha *= opts.alpha;
    c.direction = 'rtl'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round';
    c.shadowColor = 'rgba(0,0,0,.45)'; c.shadowBlur = size * 0.18; c.shadowOffsetY = size * 0.05;
    c.lineWidth = size * (opts.stroke || 0.14); c.strokeStyle = 'rgba(14,12,48,.62)'; c.strokeText(text, 0, 0);
    c.shadowColor = 'transparent'; c.fillStyle = fill; c.fillText(text, 0, 0);
    c.restore();
  }

  function drawHeadline(c, W, H, L, shot, st, shotT) {
    if (!shot.headline || !shot.headline.length) return;
    const fam = st.fontFamily, maxW = W * (L.land ? 0.7 : 0.9);
    let y = L.headY, first = true;
    shot.headline.forEach((ln, i) => {
      const at = ln.atSec !== undefined ? ln.atSec : 0.1;
      if (shotT < at) return;
      const colored = ln.c && ln.c !== 'white';
      const base = L.hf * (colored ? 1.1 : (i === 0 ? 1 : 0.84));
      const txt = st.indic ? toIndic(ln.t) : ln.t;
      const size = fitFont(c, txt, base, 900, fam, maxW - (ln.icon ? base * 1.2 : 0));
      const p = clamp((shotT - at) / 0.26, 0, 1), e = easeBack(p);
      const lh = size * 1.28;
      if (!first) y += 0; first = false;
      const yy = y + (1 - easeOut(p)) * -size * 0.5;
      drawText(c, txt, W / 2, yy, size, COLORS[ln.c] || '#fff', { scale: lerp(0.86, 1, e), alpha: easeOut(p * 1.6) });
      if (ln.icon) {
        c.font = `900 ${size}px ${fam}`; const tw = c.measureText(txt).width;
        c.save(); c.globalAlpha = easeOut(p * 1.6);
        drawIcon(c, ln.icon === 'x' ? 'cross' : ln.icon === 'check' ? 'check' : 'question', W / 2 - tw / 2 - size * 0.8, yy, size * 0.42, shotT);
        c.restore();
      }
      y += lh;
    });
  }

  function drawSubtitle(c, W, H, L, shot, st, shotT) {
    const chunks = shot.chunks; if (!chunks || !chunks.length) return;
    const ch = chunks.find((k) => shotT >= k.s && shotT < k.e);
    if (!ch) return;
    const fam = st.fontFamily, base = L.cf * (st.subScale || 1), maxW = W * (L.land ? 0.8 : 0.92);
    const y = H * (st.subY || (L.capY / H));
    const age = shotT - ch.s, p = clamp(age / 0.16, 0, 1);
    const sc = p < 1 ? lerp(0.78, 1, easeBack(p)) : 1;
    if (st.karaoke && ch.words && ch.words.length) {
      // كاريوكي: نقيس العبارة ونلوّن الكلمة الحالية
      const size = fitFont(c, ch.text, base, 900, fam, maxW);
      c.save(); c.translate(W / 2, y); c.scale(sc, sc); c.globalAlpha = easeOut(p * 2.2);
      c.direction = 'rtl'; c.textBaseline = 'middle'; c.textAlign = 'right';
      const spaceW = c.measureText(' ').width, widths = ch.words.map((w) => c.measureText(w.w).width);
      const total = widths.reduce((a, b) => a + b, 0) + spaceW * (widths.length - 1);
      let x = total / 2; // RTL: نبدأ من اليمين
      ch.words.forEach((w, i) => {
        const cur = shotT >= w.s && shotT < w.e + 0.02;
        c.save(); c.translate(x, 0); c.textAlign = 'right';
        c.shadowColor = 'rgba(0,0,0,.45)'; c.shadowBlur = size * 0.18; c.lineWidth = size * 0.14; c.lineJoin = 'round'; c.strokeStyle = 'rgba(14,12,48,.62)'; c.strokeText(w.w, 0, 0);
        c.shadowColor = 'transparent'; c.fillStyle = cur ? '#ffd84a' : '#fff'; c.fillText(w.w, 0, 0); c.restore();
        x -= widths[i] + spaceW;
      });
      c.restore();
    } else {
      const size = fitFont(c, ch.text, base, 900, fam, maxW);
      drawText(c, ch.text, W / 2, y, size, '#fff', { scale: sc, alpha: easeOut(p * 2.2) });
    }
  }

  function drawChrome(c, W, H, L, st, t, total) {
    // شريط التقدّم (من اليمين إلى اليسار)
    const pr = clamp(t / Math.max(0.01, total), 0, 1);
    c.fillStyle = st.barColor || '#f6c21c'; c.fillRect(W - W * pr, 0, W * pr, L.barH);
    if (st.badge) {
      c.save(); c.direction = 'rtl'; c.textAlign = 'right'; c.textBaseline = 'middle'; c.font = `800 ${L.badgeF}px ${st.fontFamily}`;
      c.shadowColor = 'rgba(0,0,0,.5)'; c.shadowBlur = 4; c.fillStyle = '#ffe38a';
      c.fillText(st.badge, W - L.pad, L.land ? H * 0.06 : H * 0.052); c.restore();
    }
  }

  /* ---------- الإطار الكامل ---------- */
  function renderFrame(c, W, H, project, t) {
    const st = project.style, L = layout(W, H);
    let idx = project.shots.findIndex((s) => t >= s.start && t < s.start + s.dur);
    if (idx < 0) idx = t < 0 ? 0 : project.shots.length - 1;
    const shot = project.shots[idx], shotT = t - shot.start;
    c.save(); c.clearRect(0, 0, W, H);
    const floorY = shot.photoImg ? drawPhotoBg(c, W, H, L, shot.photoImg, shotT, shot.dur) : drawBackground(c, W, H, L, shot.theme, t, shotT);
    const b = L.box, u = Math.min(b.w * 0.9, b.h);
    const slotX = { left: b.x + b.w * (L.land ? 0.24 : 0.24), center: b.x + b.w * 0.5, right: b.x + b.w * (L.land ? 0.76 : 0.76) };
    const hasChar = shot.char && shot.char !== 'none';
    // مؤثر خلفي
    drawFx(c, shot.fx, b, t, floorY);
    // الدعامة الرئيسية
    const propSlot = hasChar ? (shot.char === 'right' ? 'left' : shot.char === 'left' ? 'right' : 'right') : 'center';
    const px = slotX[propSlot], py = floorY - u * (hasChar ? 0.42 : 0.4);
    const pIn = easeBack(shotT / 0.45);
    const pr = u * (hasChar ? 0.27 : 0.34);
    if (shot.stickerImg) { c.save(); c.translate(px, py); c.scale(pIn, pIn); c.translate(-px, -py); drawSticker(c, shot.stickerImg, px, py, pr, t); c.restore(); }
    else if (shot.icon) { c.save(); c.translate(px, py); c.scale(pIn, pIn); c.translate(-px, -py); drawIcon(c, shot.icon, px, py + Math.sin(t * 2) * u * 0.012, pr, t); c.restore(); }
    if (shot.emoji && !shot.stickerImg) {
      const ex = shot.icon && !hasChar ? px + pr * 1.5 : px;
      const ey = shot.icon ? (hasChar ? py - pr * 1.6 : py - pr * 0.95) : py;
      const es = easeBack((shotT - 0.15) / 0.45);
      c.save(); c.translate(ex, ey); c.scale(es, es); c.translate(-ex, -ey); drawEmoji(c, shot.emoji, ex, ey, shot.icon ? pr * 0.55 : pr * 0.9, t); c.restore();
    }
    // الشخصية
    if (hasChar) {
      const d = DESIGNS[shot.speaker] || DESIGNS.narrator;
      const cs = u * (shot.speaker === 'kid' ? 0.7 : 0.86);
      const enter = easeBack(shotT / 0.5);
      const mouth = envAt(shot, shotT);
      const cx = slotX[shot.char];
      c.save(); c.translate(cx, floorY + u * 0.02); c.scale(lerp(0.85, 1, enter), lerp(0.85, 1, enter)); c.translate(-cx, -(floorY + u * 0.02));
      drawChar(c, d, cx, floorY + u * 0.02, cs, { t, mood: shot.mood, pose: MOOD_POSE[shot.mood] || 'idle', mouth, look: propSlot === 'left' ? -1 : propSlot === 'right' ? 1 : 0, flip: shot.char === 'right' });
      c.restore();
    }
    // انتقال دخول اللقطة
    const fade = 1 - clamp(shotT / 0.22, 0, 1);
    if (fade > 0) { c.fillStyle = `rgba(10,10,30,${fade * 0.55})`; c.fillRect(0, 0, W, H); }
    drawHeadline(c, W, H, L, shot, st, shotT);
    drawSubtitle(c, W, H, L, shot, st, shotT);
    drawChrome(c, W, H, L, st, t, project.total);
    c.restore();
  }

  function envAt(shot, shotT) {
    const e = shot.env; if (!e || !e.length) return 0;
    const i = Math.floor((shotT - (shot.lead || 0)) * 50);
    if (i < 0 || i >= e.length) return 0;
    return e[i];
  }

  /* ---------- الزمن: تقدير توقيت الكلمات + العبارات ---------- */
  const PUNCT = /[،,.!؟?:؛;…]$/;
  function analyzeAudio(pcm, rate) {
    const win = Math.round(rate / 50), n = Math.floor(pcm.length / win), env = new Float32Array(n);
    for (let i = 0; i < n; i++) { let s = 0; for (let k = 0; k < win; k++) { const v = pcm[i * win + k]; s += v * v; } env[i] = Math.sqrt(s / win); }
    const sorted = Array.from(env).sort((a, b) => a - b), p90 = sorted[Math.floor(n * 0.9)] || 0.01, mx = sorted[n - 1] || 0.01;
    const thr = Math.max(0.004, mx * 0.05);
    let a = 0, z = n - 1; while (a < n && env[a] < thr) a++; while (z > a && env[z] < thr) z--;
    const norm = new Float32Array(n); for (let i = 0; i < n; i++) norm[i] = clamp(env[i] / Math.max(p90, 0.005), 0, 1) * (env[i] > thr * 0.7 ? 1 : 0);
    return { env: norm, s0: Math.max(0, a / 50 - 0.03), s1: Math.min(pcm.length / rate, (z + 1) / 50 + 0.04), dur: pcm.length / rate };
  }
  function wordTimes(text, s0, s1) {
    const ws = text.trim().split(/\s+/).filter(Boolean);
    const weights = ws.map((w) => Math.max(2, w.replace(/[^؀-ۿa-zA-Z0-9]/g, '').length) + (PUNCT.test(w) ? 2.6 : 0));
    const tot = weights.reduce((a, b) => a + b, 0) || 1, dur = Math.max(0.2, s1 - s0);
    let t = s0; const out = [];
    ws.forEach((w, i) => { const d = dur * weights[i] / tot, speak = PUNCT.test(w) ? d * Math.max(0.55, 1 - 2.6 / weights[i]) : d; out.push({ w, s: t, e: t + speak }); t += d; });
    return out;
  }
  function makeChunks(words, shotDur) {
    const chunks = []; let cur = [];
    const flush = () => { if (cur.length) { chunks.push(cur); cur = []; } };
    words.forEach((w, i) => {
      cur.push(w);
      const len = cur.reduce((a, b) => a + b.w.length, 0) + cur.length - 1;
      const next = words[i + 1];
      const brk = PUNCT.test(w.w) || cur.length >= 3 || len >= 18 || (cur.length === 2 && len >= 13);
      if (brk) flush();
    });
    flush();
    // دمج الأيتام: عبارة من كلمة واحدة في النهاية تُضمّ للسابقة (حتى 4 كلمات)
    if (chunks.length > 1 && chunks[chunks.length - 1].length === 1 && chunks[chunks.length - 2].length <= 3 && !PUNCT.test(chunks[chunks.length - 2][chunks[chunks.length - 2].length - 1].w)) { const l = chunks.pop(); chunks[chunks.length - 1].push(...l); }
    return chunks.map((cw, i) => {
      const s = cw[0].s, nxt = chunks[i + 1] ? chunks[i + 1][0].s : shotDur;
      const last = cw[cw.length - 1], e = Math.min(nxt - 0.04, Math.max(last.e + 0.28, s + 0.45));
      return { text: cw.map((w) => w.w).join(' '), s, e: Math.max(e, s + 0.3), words: cw };
    });
  }

  /* يبني خط الزمن: shots + audios (كل صوت {pcm:Float32Array, rate}) */
  function buildTimeline(script, audios, style, opts) {
    opts = opts || {}; const LEAD = 0.14, TAIL = 0.32;
    let cursor = 0; const shots = [];
    script.shots.forEach((sh, i) => {
      const au = audios[i], an = au ? analyzeAudio(au.pcm, au.rate) : { env: new Float32Array(0), s0: 0, s1: Math.max(1.2, sh.text.length * 0.07), dur: Math.max(1.2, sh.text.length * 0.07) };
      const words = wordTimes(sh.text, an.s0, an.s1).map((w) => ({ w: w.w, s: w.s + LEAD, e: w.e + LEAD }));
      const dur = LEAD + an.dur + TAIL + (i === script.shots.length - 1 ? 0.8 : 0);
      const nW = Math.max(1, words.length), nL = (sh.headline || []).length;
      const headline = (sh.headline || []).map((ln, k) => {
        let wi = Number.isInteger(ln.at) ? ln.at : Math.floor(k * nW / Math.max(1, nL));
        if (k === 0 && !Number.isInteger(ln.at)) wi = 0;
        wi = clamp(wi, 0, nW - 1);
        return Object.assign({}, ln, { atSec: k === 0 && wi === 0 ? 0.1 : Math.max(0.1, (words[wi] ? words[wi].s : 0.1) - 0.08) });
      });
      shots.push({ start: cursor, dur, lead: LEAD, theme: sh.bg || script.theme || 'night', text: sh.text, words, chunks: makeChunks(words, dur), headline, icon: sh.icon, emoji: sh.emoji, stickerRef: sh.stickerRef, photoRef: sh.photoRef, mood: sh.mood, fx: sh.fx, char: sh.char, speaker: sh.speaker, env: an.env });
      cursor += dur;
    });
    return { shots, total: cursor, style };
  }

  global.Stage = { COLORS, THEMES, ICONS, MOODS, FX, SLOTS, SPEAKERS, HEAD_ICONS, layout, renderFrame, buildTimeline, analyzeAudio, wordTimes, makeChunks, toIndic, drawIcon };
})(typeof window !== 'undefined' ? window : globalThis);

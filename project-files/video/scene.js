/* Smart Eco Station (ECO-PULSE) explainer, 1920x1080.
   draw(ctx, t) paints the frame at time t (seconds). Pure function of t, so it
   renders the same in the browser preview and in the MP4 renderer. */
(function (root) {
  const W = 1920, H = 1080, FPS = 30;
  const C = {
    bg: '#07140f', deep: '#0e2a22', panel: '#10302a', panel2: '#14392f', edge: '#1d4537',
    line: 'rgba(198,243,91,0.16)', line2: 'rgba(198,243,91,0.34)',
    ink: '#eef7f0', muted: '#9db5aa', dim: '#6f8a7e', lime: '#c6f35b', mint: '#7be0a8', moss: '#1e8a5a',
    wet: '#4fa9e8', dry: '#e9a23b', metal: '#b9c4c9', red: '#ef4444', orange: '#f59e0b'
  };
  const F = {
    d: (w, s) => `${w} ${s}px "Space Grotesk", Inter, sans-serif`,
    b: (w, s) => `${w} ${s}px Inter, sans-serif`,
    m: (s, w = 500) => `${w} ${s}px "DejaVu Sans Mono", "JetBrains Mono", ui-monospace, monospace`
  };

  // ---------- helpers ----------
  const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
  const lerp = (a, b, p) => a + (b - a) * p;
  const seg = (t, a, b) => clamp((t - a) / (b - a));
  const eo = x => 1 - Math.pow(1 - clamp(x), 3);
  const ei = x => Math.pow(clamp(x), 3);
  const eio = x => { x = clamp(x); return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; };
  const eb = x => { x = clamp(x); const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2); };
  const TAU = Math.PI * 2;
  let SA = 1; // scene alpha
  const ga = (ctx, a) => { ctx.globalAlpha = clamp(SA * a); };

  function rng(seed) { return function () { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  const R = rng(7); const PARTS = Array.from({ length: 70 }, () => ({ x: R() * W, y: R() * H, s: 0.4 + R() * 1.6, v: 8 + R() * 22, p: R() * TAU }));

  function rr(ctx, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2); ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }
  function box(ctx, x, y, w, h, r, fill, stroke, lw = 2) { rr(ctx, x, y, w, h, r); if (fill) { ctx.fillStyle = fill; ctx.fill(); } if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw; ctx.stroke(); } }
  function txt(ctx, s, x, y, font, color, align = 'left', base = 'alphabetic') { ctx.font = font; ctx.fillStyle = color; ctx.textAlign = align; ctx.textBaseline = base; ctx.fillText(s, x, y); }
  function tw(ctx, s, font) { ctx.font = font; return ctx.measureText(s).width; }
  function tracked(ctx, s, x, y, font, color, sp, align = 'left') {
    ctx.font = font; ctx.fillStyle = color; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    let total = 0; for (const ch of s) total += ctx.measureText(ch).width + sp; total -= sp;
    let cx = align === 'center' ? x - total / 2 : align === 'right' ? x - total : x;
    for (const ch of s) { ctx.fillText(ch, cx, y); cx += ctx.measureText(ch).width + sp; }
    return total;
  }
  function wrapLines(ctx, s, font, maxW) {
    ctx.font = font; const words = s.split(' '); const lines = []; let cur = '';
    for (const w of words) { const t = cur ? cur + ' ' + w : w; if (ctx.measureText(t).width > maxW && cur) { lines.push(cur); cur = w; } else cur = t; }
    if (cur) lines.push(cur); return lines;
  }
  // a line that slides up and fades in
  function lineIn(ctx, s, x, y, font, color, p, align = 'left') {
    if (p <= 0) return; ctx.save(); ga(ctx, eo(p)); txt(ctx, s, x, y + (1 - eo(p)) * 36, font, color, align); ctx.restore();
  }
  function paraIn(ctx, s, x, y, font, color, maxW, lh, t0, t, step = 0.12) {
    const lines = wrapLines(ctx, s, font, maxW);
    lines.forEach((l, i) => lineIn(ctx, l, x, y + i * lh, font, color, seg(t, t0 + i * step, t0 + i * step + 0.6)));
    return lines.length * lh;
  }
  function chip(ctx, s, x, y, color, p, fg = C.bg) {
    if (p <= 0) return; ctx.save(); ga(ctx, eo(p));
    const f = F.m(20, 700); const w = tw(ctx, s, f) + s.length * 2.2 + 40;
    const sx = x - (1 - eo(p)) * 20;
    box(ctx, sx, y - 30, w, 42, 21, color); tracked(ctx, s, sx + 20, y - 2, f, fg, 2.2); ctx.restore(); return w;
  }
  function glow(ctx, x, y, r, color, a) { const g = ctx.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, color); g.addColorStop(1, 'rgba(0,0,0,0)'); ctx.save(); ga(ctx, a); ctx.fillStyle = g; ctx.fillRect(x - r, y - r, 2 * r, 2 * r); ctx.restore(); }
  function pop(ctx, s, x, y, p, color = C.lime, size = 54) {
    if (p <= 0 || p >= 1) return; ctx.save(); const a = p < 0.7 ? 1 : 1 - (p - 0.7) / 0.3; ga(ctx, a);
    const sc = eb(seg(p, 0, 0.35)); ctx.translate(x, y - eo(p) * 70); ctx.scale(sc, sc);
    txt(ctx, s, 0, 0, F.d(700, size), color, 'center', 'middle'); ctx.restore();
  }
  function check(ctx, x, y, s, color, lw = 4) { ctx.save(); ctx.strokeStyle = color; ctx.lineWidth = lw; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.beginPath(); ctx.moveTo(x - s * 0.5, y); ctx.lineTo(x - s * 0.12, y + s * 0.38); ctx.lineTo(x + s * 0.55, y - s * 0.4); ctx.stroke(); ctx.restore(); }

  // ---------- background ----------
  function background(ctx, t) {
    ctx.globalAlpha = 1; ctx.fillStyle = C.bg; ctx.fillRect(0, 0, W, H);
    const blob = (x, y, r, c) => { const g = ctx.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, c); g.addColorStop(1, 'rgba(7,20,15,0)'); ctx.fillStyle = g; ctx.fillRect(x - r, y - r, 2 * r, 2 * r); };
    blob(380 + 140 * Math.sin(t * 0.13), 280 + 70 * Math.cos(t * 0.11), 760, 'rgba(30,138,90,0.26)');
    blob(1620 + 110 * Math.cos(t * 0.09), 150 + 60 * Math.sin(t * 0.12), 640, 'rgba(79,169,232,0.11)');
    blob(1250 + 160 * Math.sin(t * 0.07), 980, 720, 'rgba(198,243,91,0.06)');
    ctx.fillStyle = 'rgba(198,243,91,0.055)';
    for (let x = 24; x < W; x += 48) for (let y = 24; y < H; y += 48) ctx.fillRect(x - 1, y - 1, 2, 2);
    for (const p of PARTS) {
      const y = ((p.y - t * p.v) % H + H) % H; const x = p.x + Math.sin(t * 0.3 + p.p) * 14;
      ctx.globalAlpha = 0.25 + 0.25 * Math.sin(t * 1.3 + p.p); ctx.fillStyle = C.lime;
      ctx.beginPath(); ctx.arc(x, y, p.s, 0, TAU); ctx.fill();
    }
    ctx.globalAlpha = 1;
    const v = ctx.createRadialGradient(W / 2, H / 2, H * 0.35, W / 2, H / 2, H * 1.05);
    v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,0.55)'); ctx.fillStyle = v; ctx.fillRect(0, 0, W, H);
  }

  // ---------- waste items ----------
  function item(ctx, kind, x, y, s = 1, rot = 0) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.scale(s, s);
    if (kind === 'peel') {
      ctx.lineCap = 'round'; ctx.strokeStyle = '#f2cf3a'; ctx.lineWidth = 22;
      ctx.beginPath(); ctx.arc(0, -34, 46, 0.18 * Math.PI, 0.82 * Math.PI); ctx.stroke();
      ctx.strokeStyle = '#e0b42a'; ctx.lineWidth = 9;
      ctx.beginPath(); ctx.moveTo(-6, 10); ctx.quadraticCurveTo(-26, 20, -34, 34); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(6, 10); ctx.quadraticCurveTo(26, 22, 30, 36); ctx.stroke();
      ctx.fillStyle = '#5b4214'; ctx.beginPath(); ctx.arc(-38, -14, 5, 0, TAU); ctx.arc(40, -12, 5, 0, TAU); ctx.fill();
    } else if (kind === 'bottle') {
      box(ctx, -20, -40, 40, 80, 12, 'rgba(140,210,255,0.5)', '#cdeeff', 2.5);
      box(ctx, -9, -56, 18, 18, 3, 'rgba(140,210,255,0.5)', '#cdeeff', 2.5);
      box(ctx, -11, -66, 22, 11, 3, C.wet);
      ctx.fillStyle = 'rgba(198,243,91,0.85)'; ctx.fillRect(-20, -8, 40, 18);
      ctx.strokeStyle = 'rgba(255,255,255,0.6)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(-11, -30); ctx.lineTo(-11, 28); ctx.stroke();
    } else if (kind === 'can') {
      const g = ctx.createLinearGradient(-24, 0, 24, 0); g.addColorStop(0, '#8d9aa0'); g.addColorStop(0.35, '#eef3f5'); g.addColorStop(1, '#7c898f');
      box(ctx, -24, -36, 48, 72, 7, g, '#5d6a70', 2);
      ctx.fillStyle = '#d64545'; ctx.fillRect(-24, -12, 48, 24);
      ctx.fillStyle = '#c9d3d7'; ctx.beginPath(); ctx.ellipse(0, -36, 24, 6, 0, 0, TAU); ctx.fill(); ctx.strokeStyle = '#5d6a70'; ctx.stroke();
    } else if (kind === 'paper') {
      ctx.fillStyle = '#e9efe9'; ctx.strokeStyle = '#b8c4bb'; ctx.lineWidth = 2; ctx.beginPath();
      const pts = [[-34, -20], [-12, -36], [10, -28], [34, -34], [30, -6], [38, 18], [12, 32], [-14, 26], [-36, 30], [-28, 4]];
      pts.forEach(([a, b], i) => i ? ctx.lineTo(a, b) : ctx.moveTo(a, b)); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-20, -10); ctx.lineTo(4, 2); ctx.lineTo(22, -12); ctx.moveTo(-10, 16); ctx.lineTo(14, 12); ctx.stroke();
    } else if (kind === 'apple') {
      ctx.fillStyle = '#f4e3b5'; ctx.beginPath(); ctx.ellipse(0, 0, 14, 30, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = '#d94b3d'; ctx.beginPath(); ctx.ellipse(0, -28, 22, 10, 0, 0, TAU); ctx.ellipse(0, 28, 22, 10, 0, 0, TAU); ctx.fill();
      ctx.strokeStyle = '#5b4214'; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(0, -36); ctx.lineTo(4, -50); ctx.stroke();
      ctx.fillStyle = '#3b2a10'; ctx.beginPath(); ctx.ellipse(-3, -2, 3, 5, 0, 0, TAU); ctx.ellipse(4, 6, 3, 5, 0, 0, TAU); ctx.fill();
    }
    ctx.restore();
  }

  // ---------- LCD ----------
  function lcd(ctx, x, y, w, h, l1, l2, scale = 1) {
    box(ctx, x, y, w, h, 10 * scale, C.moss);
    box(ctx, x + 12 * scale, y + 12 * scale, w - 24 * scale, h - 24 * scale, 4 * scale, '#0a3326');
    const f = F.m(Math.round(22 * scale), 700); const cw = (w - 48 * scale) / 16;
    const row = (s, yy) => { ctx.font = f; ctx.fillStyle = C.lime; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; for (let i = 0; i < Math.min(16, s.length); i++) ctx.fillText(s[i], x + 24 * scale + cw * (i + 0.5), yy); };
    ctx.save(); ctx.shadowColor = 'rgba(198,243,91,0.6)'; ctx.shadowBlur = 8 * scale;
    row(l1 || '', y + h * 0.37); row(l2 || '', y + h * 0.66); ctx.restore();
  }

  // ---------- station, front view ----------
  // local units: body 640 x 520 at (0,0)
  function station(ctx, o) {
    const t = o.t || 0;
    ctx.save(); ctx.translate(o.x, o.y); ctx.scale(o.s || 1, o.s || 1);
    // solar panel (display only)
    ctx.save(); ctx.translate(470, -30); ctx.fillStyle = C.edge; ctx.fillRect(10, -20, 10, 30); ctx.fillRect(120, -20, 10, 30);
    ctx.beginPath(); ctx.moveTo(-30, -20); ctx.lineTo(170, -20); ctx.lineTo(140, -120); ctx.lineTo(0, -120); ctx.closePath();
    ctx.fillStyle = '#26406b'; ctx.fill(); ctx.strokeStyle = '#7fa6e0'; ctx.lineWidth = 2; ctx.stroke();
    ctx.strokeStyle = 'rgba(160,195,240,0.45)'; ctx.lineWidth = 1.5;
    for (let i = 1; i < 5; i++) { const a = i / 5; ctx.beginPath(); ctx.moveTo(lerp(-30, 0, 0) + a * 200, -20); ctx.lineTo(a * 140, -120); ctx.stroke(); }
    for (let j = 1; j < 3; j++) { const b = j / 3; ctx.beginPath(); ctx.moveTo(lerp(-30, 0, b), lerp(-20, -120, b)); ctx.lineTo(lerp(170, 140, b), lerp(-20, -120, b)); ctx.stroke(); }
    ctx.restore();
    // camera in the lid
    box(ctx, 290, -46, 60, 50, 8, C.edge, C.line2); ctx.fillStyle = '#05100c'; ctx.beginPath(); ctx.arc(320, -21, 12, 0, TAU); ctx.fill();
    ctx.fillStyle = C.wet; ctx.beginPath(); ctx.arc(320, -21, 5, 0, TAU); ctx.fill();
    // weather box
    if (!o.noWeather) {
    box(ctx, -215, 300, 195, 220, 18, C.panel2, C.line2);
    txt(ctx, 'WEATHER', -118, 336, F.m(16, 700), C.mint, 'center');
    lcd(ctx, -200, 352, 165, 74, o.lcd2a || 'T:29.3C H:61%', o.lcd2b || 'Air: Good', 0.62);
    for (let i = 0; i < 4; i++) { ctx.fillStyle = C.edge; ctx.fillRect(-185 + i * 40, 455, 24, 6); }
    ctx.fillStyle = '#d7e4dc'; ctx.beginPath(); ctx.arc(-150, 490, 12, 0, TAU); ctx.fill(); ctx.fillStyle = '#5d6a70'; ctx.beginPath(); ctx.arc(-92, 490, 14, 0, TAU); ctx.fill();
    }
    // metal side tray
    box(ctx, 650, 230, 160, 290, 18, '#26343a', 'rgba(185,196,201,0.55)');
    box(ctx, 670, 250, 120, 26, 6, '#101a1e');
    txt(ctx, 'METAL', 730, 340, F.d(700, 30), C.metal, 'center');
    ctx.save(); ctx.strokeStyle = 'rgba(239,68,68,0.8)'; ctx.setLineDash([6, 6]); ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(675, 290); ctx.lineTo(785, 290); ctx.stroke(); ctx.restore();
    if (o.trayFill != null) { box(ctx, 675, 500 - 170 * o.trayFill, 110, 170 * o.trayFill, 6, 'rgba(185,196,201,0.25)'); }
    // body
    const g = ctx.createLinearGradient(0, 0, 0, 520); g.addColorStop(0, '#12362c'); g.addColorStop(1, '#0b221b');
    box(ctx, 0, 0, 640, 520, 26, g, C.line2, 2.5);
    box(ctx, 0, 0, 640, 74, 26, '#163f33'); ctx.fillStyle = '#163f33'; ctx.fillRect(0, 50, 640, 24);
    tracked(ctx, 'SMART ECO STATION', 320, 46, F.d(700, 26), C.lime, 5, 'center');
    // RFID pad
    const hl = o.rfidGlow || 0;
    if (hl > 0) glow(ctx, 170, 180, 220, 'rgba(79,169,232,0.55)', hl);
    box(ctx, 60, 108, 220, 144, 18, '#1c5a86', hl > 0 ? `rgba(160,215,255,${0.5 + 0.5 * hl})` : 'rgba(160,215,255,0.5)', 2.5);
    ctx.save(); ctx.strokeStyle = 'rgba(230,245,255,0.85)'; ctx.lineWidth = 5; ctx.lineCap = 'round';
    for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.arc(170, 205, 24 + i * 18, -Math.PI * 0.78, -Math.PI * 0.22); ctx.stroke(); }
    ctx.restore(); tracked(ctx, 'TAP CARD', 170, 236, F.m(18, 700), '#e6f5ff', 3, 'center');
    // LCD 1
    lcd(ctx, 330, 108, 260, 100, o.lcd1a != null ? o.lcd1a : 'Tap your card', o.lcd1b != null ? o.lcd1b : 'to start');
    // bins
    const bin = (bx, label, col, fill) => {
      box(ctx, bx, 270, 280, 220, 18, '#0a1d17', 'rgba(255,255,255,0.08)');
      if (fill != null) { ctx.save(); rr(ctx, bx, 270, 280, 220, 18); ctx.clip(); ctx.fillStyle = col; ctx.globalAlpha *= 0.18; ctx.fillRect(bx, 490 - 220 * fill, 280, 220 * fill); ctx.restore(); }
      chipStatic(ctx, label, bx + 140, 312, col);
      ctx.fillStyle = 'rgba(255,255,255,0.08)'; ctx.fillRect(bx + 110, 440, 60, 8);
    };
    bin(30, 'WET', C.wet, o.wetFill); bin(330, 'DRY', C.dry, o.dryFill);
    ctx.restore();
  }
  function chipStatic(ctx, s, cx, y, col) { const f = F.m(18, 700); const w = tw(ctx, s, f) + 3 * s.length + 34; box(ctx, cx - w / 2, y - 26, w, 38, 19, col); tracked(ctx, s, cx, y - 1, f, C.bg, 3, 'center'); }

  // ---------- card ----------
  function rfidCard(ctx, x, y, rot, s = 1) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.scale(s, s);
    ctx.shadowColor = 'rgba(0,0,0,0.5)'; ctx.shadowBlur = 30; ctx.shadowOffsetY = 12;
    box(ctx, -125, -80, 250, 160, 16, '#f1f7f2'); ctx.shadowColor = 'transparent';
    const g = ctx.createLinearGradient(-125, 0, 125, 0); g.addColorStop(0, C.moss); g.addColorStop(1, C.lime);
    ctx.save(); rr(ctx, -125, -80, 250, 160, 16); ctx.clip(); ctx.fillStyle = g; ctx.fillRect(-125, -80, 250, 44); ctx.restore();
    tracked(ctx, 'ECO-PULSE', -105, -50, F.m(18, 700), C.bg, 3);
    box(ctx, -105, -18, 46, 34, 6, '#d9b45a'); ctx.strokeStyle = '#a8873a'; ctx.lineWidth = 1.5; ctx.strokeRect(-95, -10, 26, 18);
    txt(ctx, 'AARAV', -105, 52, F.d(700, 26), C.bg); txt(ctx, 'UID A3 5F 8C 12', -105, 72, F.m(13), '#5c7268');
    ctx.strokeStyle = C.moss; ctx.lineWidth = 3; ctx.lineCap = 'round';
    for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.arc(84, 10, 8 + i * 9, -0.75, 0.75); ctx.stroke(); }
    ctx.restore();
  }

  // ---------- scene header ----------
  function header(ctx, lt, label, labelCol, lines, opts = {}) {
    const x = opts.x || 110, y = opts.y || 150;
    chip(ctx, label, x, y, labelCol, seg(lt, 0.15, 0.6));
    let yy = y + 78;
    lines.forEach((l, i) => { const [s, col] = Array.isArray(l) ? l : [l, C.ink]; lineIn(ctx, s, x, yy, F.d(500, opts.size || 58), col, seg(lt, 0.3 + i * 0.12, 0.9 + i * 0.12)); yy += (opts.size || 58) * 1.12; });
    return yy;
  }

  // ================= SCENES =================
  // 1. Title
  function sTitle(ctx, lt, d) {
    const p0 = seg(lt, 0.3, 1.1);
    ctx.save(); ga(ctx, eo(p0)); tracked(ctx, 'ECO-PULSE  ·  SMART SENSOR-POWERED ECO-STATION', 160, 330, F.m(24, 700), C.lime, 7); ctx.restore();
    const big = F.d(700, 120);
    lineIn(ctx, 'A bin that sorts itself', 152, 500, big, C.ink, seg(lt, 0.7, 1.6));
    const p = seg(lt, 0.95, 1.85);
    if (p > 0) {
      ctx.save(); ga(ctx, eo(p)); const yy = 650 + (1 - eo(p)) * 36; let x = 152;
      txt(ctx, 'and ', x, yy, big, C.ink); x += tw(ctx, 'and ', big);
      const tw2 = tw(ctx, 'thanks you', big);
      const g = ctx.createLinearGradient(x - 200 + lt * 120, 0, x + tw2 + lt * 120, 0); g.addColorStop(0, C.lime); g.addColorStop(0.5, C.mint); g.addColorStop(1, C.lime);
      txt(ctx, 'thanks you', x, yy, big, g); x += tw2 + tw(ctx, ' ', big);
      txt(ctx, 'for it.', x, yy, big, C.ink); ctx.restore();
    }
    const q = seg(lt, 2.0, 2.8);
    ctx.save(); ga(ctx, eo(q)); ctx.fillStyle = C.lime; ctx.fillRect(160, 740, 640 * eo(q), 4); ctx.restore();
    lineIn(ctx, 'Smart Eco Station: how it works', 160, 812, F.b(500, 36), C.muted, seg(lt, 2.3, 3.1));
    // floating items on the right
    const items = [['peel', 1640, 300], ['bottle', 1790, 470], ['can', 1620, 620], ['paper', 1790, 780], ['apple', 1640, 900]];
    items.forEach(([k, x, y], i) => { const a = seg(lt, 1.6 + i * 0.15, 2.4 + i * 0.15); if (a <= 0) return; ctx.save(); ga(ctx, eo(a)); item(ctx, k, x + Math.sin(lt * 0.9 + i) * 10, y + Math.cos(lt * 0.8 + i * 2) * 12 + (1 - eo(a)) * 60, 1.5, Math.sin(lt * 0.6 + i) * 0.25); ctx.restore(); });
  }

  // 2. Problem
  function sProblem(ctx, lt, d) {
    header(ctx, lt, 'THE PROBLEM', C.dry, ['One bin.', ['Everything mixed.', C.dry]], { size: 84, y: 260 });
    paraIn(ctx, 'When wet food waste touches dry paper and plastic, they get dirty. Mixed waste is hard to recycle and often ends up in landfill.', 110, 560, F.b(400, 34), C.muted, 700, 50, 1.2, lt);
    // bin
    const bx = 1340, top = 560;
    const kinds = ['peel', 'bottle', 'paper', 'can', 'apple', 'paper', 'bottle', 'peel', 'can', 'apple'];
    // back rim
    ctx.save(); ctx.fillStyle = '#1b2b26'; ctx.beginPath(); ctx.ellipse(bx, top, 220, 38, 0, 0, TAU); ctx.fill(); ctx.restore();
    kinds.forEach((k, i) => {
      const t0 = 0.6 + i * 0.42; const p = seg(lt, t0, t0 + 0.9); if (p <= 0) return;
      const x = bx - 140 + ((i * 97) % 280); const y = lerp(-120, top + 60, ei(p));
      ctx.save(); rr(ctx, 0, 0, W, top + 6, 0); if (p > 0.85) { ctx.beginPath(); ctx.rect(0, 0, W, top + 4); ctx.clip(); }
      item(ctx, k, x, y, 1.3, p * (i % 2 ? 3 : -3)); ctx.restore();
    });
    // pile peeking over rim
    const fillP = seg(lt, 1.2, 5.4);
    ctx.save(); ctx.beginPath(); ctx.ellipse(bx, top, 212, 32, 0, 0, TAU); ctx.clip();
    ctx.fillStyle = '#4b5a3a'; ctx.globalAlpha *= 0.9 * fillP; ctx.fillRect(bx - 220, top - 40, 440, 80); ctx.restore();
    // front body
    const g = ctx.createLinearGradient(bx - 220, 0, bx + 220, 0); g.addColorStop(0, '#2a3a35'); g.addColorStop(0.45, '#4a5c56'); g.addColorStop(1, '#22302c');
    ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(bx - 220, top); ctx.lineTo(bx - 180, top + 400); ctx.quadraticCurveTo(bx, top + 430, bx + 180, top + 400); ctx.lineTo(bx + 220, top); ctx.ellipse(bx, top, 220, 38, 0, 0, Math.PI); ctx.fill();
    ctx.strokeStyle = '#5f726b'; ctx.lineWidth = 6; ctx.beginPath(); ctx.ellipse(bx, top, 220, 38, 0, 0, TAU); ctx.stroke();
    tracked(ctx, 'MIXED', bx, top + 230, F.d(700, 56), 'rgba(238,247,240,0.55)', 10, 'center');
    // smell lines
    const sp = seg(lt, 3.5, 4.5);
    if (sp > 0) { ctx.save(); ga(ctx, sp * 0.7); ctx.strokeStyle = C.dry; ctx.lineWidth = 4; ctx.lineCap = 'round'; for (let i = 0; i < 3; i++) { const x = bx - 80 + i * 80; ctx.beginPath(); for (let k = 0; k <= 20; k++) { const yy = top - 60 - k * 7; const xx = x + Math.sin(k * 0.6 + lt * 4 + i) * 10; k ? ctx.lineTo(xx, yy) : ctx.moveTo(xx, yy); } ctx.stroke(); } ctx.restore(); }
  }

  // 3. Meet the station
  const ST = { x: 720, y: 400 };
  function sMeet(ctx, lt, d) {
    header(ctx, lt, 'MEET THE STATION', C.lime, ['Smart Eco Station'], { size: 64, y: 130 });
    const p = eo(seg(lt, 0.2, 1.3));
    ctx.save(); ga(ctx, p); station(ctx, { x: ST.x, y: ST.y + (1 - p) * 60, s: 1, t: lt, wetFill: 0.3, dryFill: 0.42 }); ctx.restore();
    const labels = [
      ['RFID card reader', 170 + ST.x, 108 + ST.y, 470, 330],
      ['Camera', 320 + ST.x, -46 + ST.y, 1040, 250],
      ['Solar panel', 610 + ST.x, -110 + ST.y, 1480, 200],
      ['LCD screen', 590 + ST.x, 150 + ST.y, 1700, 420],
      ['Metal tray', 810 + ST.x, 360 + ST.y, 1700, 620],
      ['Wet and dry bins', 470 + ST.x, 520 + ST.y, 1260, 1000],
      ['Weather box', -118 + ST.x, 520 + ST.y, 420, 1000]
    ];
    labels.forEach(([s, ax, ay, lx, ly], i) => {
      const q = seg(lt, 1.3 + i * 0.32, 1.9 + i * 0.32); if (q <= 0) return;
      ctx.save(); ga(ctx, eo(q));
      const f = F.b(600, 26); const w = tw(ctx, s, f) + 56;
      ctx.strokeStyle = C.lime; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(lerp(ax, lx, eo(q)), lerp(ay, ly, eo(q))); ctx.stroke();
      ctx.fillStyle = C.lime; ctx.beginPath(); ctx.arc(ax, ay, 6, 0, TAU); ctx.fill();
      const bxx = lx - w / 2; box(ctx, bxx, ly - 26, w, 52, 26, 'rgba(7,20,15,0.92)', C.lime, 2);
      ctx.fillStyle = C.lime; ctx.beginPath(); ctx.arc(bxx + 24, ly, 7, 0, TAU); ctx.fill();
      txt(ctx, s, bxx + 40, ly + 1, f, C.ink, 'left', 'middle'); ctx.restore();
    });
  }

  // 4. Tap
  function sTap(ctx, lt, d) {
    const z = lerp(1, 1.85, eio(seg(lt, 0, 1.2)));
    const fx = ST.x + 325, fy = ST.y + 175;
    const sx = lerp(960 + 40, 1250, eio(seg(lt, 0, 1.2))), sy = lerp(540 + 35, 640, eio(seg(lt, 0, 1.2)));
    const tapT = 2.2;
    const tapped = lt > tapT;
    let l1 = 'Tap your card', l2 = 'to start';
    if (tapped) {
      const k = lt - tapT;
      if (k < 0.5) { l1 = 'Reading card...'; l2 = ''; }
      else { const a = 'Hi Aarav!', b = 'Put waste in'; const n = Math.floor((k - 0.5) * 22); l1 = a.slice(0, n); l2 = b.slice(0, Math.max(0, n - a.length)); if (k > 2.3) { l2 = 'Put waste in ' + Math.max(1, 10 - Math.floor((k - 2.3) * 2)) + 's'; } }
    }
    const ring = tapped ? Math.exp(-(lt - tapT) * 1.2) : 0;
    ctx.save(); ctx.translate(sx, sy); ctx.scale(z, z); ctx.translate(-fx, -fy);
    station(ctx, { x: ST.x, y: ST.y, s: 1, t: lt, lcd1a: l1, lcd1b: l2, rfidGlow: ring, wetFill: 0.3, dryFill: 0.42, noWeather: true });
    // ripples
    if (tapped) for (let i = 0; i < 3; i++) { const k = (lt - tapT - i * 0.25); if (k < 0 || k > 1.2) continue; ctx.save(); ga(ctx, (1 - k / 1.2) * 0.8); ctx.strokeStyle = C.wet; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(ST.x + 170, ST.y + 180, 40 + k * 140, 0, TAU); ctx.stroke(); ctx.restore(); }
    // card
    const cp = eio(seg(lt, 1.0, tapT));
    const back = eio(seg(lt, tapT + 0.35, tapT + 1.2));
    const cx = lerp(ST.x + 420, ST.x + 170, cp) + back * 60, cy = lerp(ST.y + 520, ST.y + 180, cp) - back * 180;
    const bob = tapped ? Math.sin(Math.min(1, (lt - tapT) / 0.3) * Math.PI) * -6 : 0;
    if (lt > 0.9) { ctx.save(); ga(ctx, clamp((lt - 0.9) / 0.3) * (1 - back)); rfidCard(ctx, cx, cy + bob, lerp(0.35, -0.08, cp) + back * 0.15, lerp(0.85, 0.72, cp)); ctx.restore(); }
    ctx.restore();
    // text column
    header(ctx, lt, 'STEP 1 · TAP', C.wet, ['Tap your', 'RFID card.'], { size: 66, y: 210 });
    paraIn(ctx, 'The station reads the card, finds you in Firebase and says hello.', 110, 520, F.b(400, 32), C.muted, 430, 46, 0.9, lt);
    lineIn(ctx, 'RC522 RFID  ·  ESP32  ·  Firebase', 110, 700, F.m(22), C.mint, seg(lt, 1.4, 2.0));
    const ok = seg(lt, tapT + 0.4, tapT + 0.9);
    if (ok > 0) { ctx.save(); ga(ctx, eo(ok)); box(ctx, 110, 760, 360, 64, 32, 'rgba(198,243,91,0.12)', C.lime, 2); check(ctx, 148, 792, 22, C.lime, 5); txt(ctx, 'Card found: Aarav', 178, 793, F.b(600, 26), C.ink, 'left', 'middle'); ctx.restore(); }
  }

  // 5. Sense & sort (cutaway)
  const CW = { x0: 600, x1: 1320, y0: 170, y1: 960, px: 960, py: 470, L: 190 };
  function cutaway(ctx, st) {
    const { x0, x1, y0, y1, px, py, L } = CW;
    box(ctx, x0, y0, x1 - x0, y1 - y0, 28, 'rgba(14,42,34,0.65)', C.line2, 2.5);
    box(ctx, x0, y0, x1 - x0, 84, 28, '#163f33'); ctx.fillStyle = '#163f33'; ctx.fillRect(x0, y0 + 60, x1 - x0, 24);
    tracked(ctx, 'INSIDE THE STATION', (x0 + x1) / 2, y0 + 52, F.m(20, 700), C.lime, 5, 'center');
    // camera + LED ring
    box(ctx, px - 36, y0 + 84, 72, 40, 8, C.edge, C.line2); ctx.fillStyle = '#05100c'; ctx.beginPath(); ctx.arc(px, y0 + 124, 14, 0, Math.PI); ctx.fill();
    txt(ctx, 'ESP32-CAM', px, y0 + 160, F.m(16), C.dim, 'center');
    if (st.flash > 0) { glow(ctx, px, y0 + 130, 260, 'rgba(255,255,255,0.9)', st.flash * 0.7); }
    // eyes
    const ex = px + 170; box(ctx, ex - 52, y0 + 84, 104, 36, 6, '#1f5f8a'); ctx.fillStyle = '#cfd9de'; ctx.beginPath(); ctx.arc(ex - 24, y0 + 112, 14, 0, TAU); ctx.arc(ex + 24, y0 + 112, 14, 0, TAU); ctx.fill();
    ctx.fillStyle = '#58656b'; ctx.beginPath(); ctx.arc(ex - 24, y0 + 112, 8, 0, TAU); ctx.arc(ex + 24, y0 + 112, 8, 0, TAU); ctx.fill();
    txt(ctx, 'ULTRASONIC EYES', ex, y0 + 160, F.m(16), C.dim, 'center');
    if (st.sonar > 0) for (let i = 0; i < 4; i++) { const k = ((st.sonarT * 1.6 + i / 4) % 1); ctx.save(); ga(ctx, st.sonar * (1 - k) * 0.9); ctx.strokeStyle = C.wet; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(ex, y0 + 126, 30 + k * 190, Math.PI * 0.62, Math.PI * 0.88); ctx.stroke(); ctx.restore(); }
    // scan line from camera
    if (st.scan > 0 && st.scan < 1) { ctx.save(); ga(ctx, 0.8); const yy = lerp(py - 120, py + 10, st.scan); const g = ctx.createLinearGradient(0, yy - 30, 0, yy); g.addColorStop(0, 'rgba(198,243,91,0)'); g.addColorStop(1, 'rgba(198,243,91,0.55)'); ctx.fillStyle = g; ctx.fillRect(px - 150, yy - 30, 300, 30); ctx.fillStyle = C.lime; ctx.fillRect(px - 150, yy - 2, 300, 3); ctx.restore();
      ctx.save(); ga(ctx, 0.5); ctx.strokeStyle = C.lime; ctx.setLineDash([8, 8]); ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(px - 14, y0 + 126); ctx.lineTo(px - 150, py - 10); ctx.moveTo(px + 14, y0 + 126); ctx.lineTo(px + 150, py - 10); ctx.stroke(); ctx.restore(); }
    // bins
    const bins = [[630, 940, 'WET', C.wet, st.wet], [980, 1290, 'DRY', C.dry, st.dry]];
    for (const [a, b, s, col, f] of bins) {
      box(ctx, a, 640, b - a, 290, 18, '#0a1d17', 'rgba(255,255,255,0.1)');
      ctx.save(); rr(ctx, a, 640, b - a, 290, 18); ctx.clip(); ctx.fillStyle = col; ctx.globalAlpha *= 0.28; ctx.fillRect(a, 930 - 290 * f, b - a, 290 * f); ctx.globalAlpha /= 0.28; ctx.globalAlpha *= 0.9; ctx.fillStyle = col; ctx.fillRect(a, 930 - 290 * f, b - a, 4); ctx.restore();
      chipStatic(ctx, s, (a + b) / 2, 700, col);
      const pct = Math.round(f * 100) + '%'; txt(ctx, pct, (a + b) / 2, 890, F.d(700, 34), col, 'center');
    }
    // chutes
    ctx.strokeStyle = 'rgba(198,243,91,0.18)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(px - L - 20, py + 40); ctx.lineTo(640, 630); ctx.moveTo(px + L + 20, py + 40); ctx.lineTo(1280, 630); ctx.stroke();
    // servo
    box(ctx, px - 34, py + 6, 68, 64, 8, '#1b2b26', 'rgba(255,255,255,0.15)'); txt(ctx, 'SERVO', px, py + 48, F.m(14, 700), C.dim, 'center');
    // flap
    ctx.save(); ctx.translate(px, py); ctx.rotate(st.ang);
    if (st.metalGlow > 0) glow(ctx, -70, 0, 120, 'rgba(185,196,201,0.9)', st.metalGlow);
    box(ctx, -L, -7, 2 * L, 14, 5, 'rgba(190,235,255,0.22)', 'rgba(200,240,255,0.8)', 2);
    // moisture probe under flap
    ctx.fillStyle = C.moss; ctx.fillRect(40, 7, 40, 14); ctx.fillStyle = '#d7c27a'; ctx.fillRect(48, 21, 6, 22); ctx.fillRect(66, 21, 6, 22);
    if (st.moistGlow > 0) glow(ctx, 60, 10, 90, st.moistCol || 'rgba(79,169,232,0.9)', st.moistGlow);
    // inductive ring
    ctx.strokeStyle = C.metal; ctx.lineWidth = 3; ctx.beginPath(); ctx.ellipse(-70, 16, 20, 7, 0, 0, TAU); ctx.stroke();
    // item on flap
    if (st.onFlap) { const it = st.onFlap; item(ctx, it.k, it.s, -7 - it.h, 1.15, it.r || 0); }
    ctx.restore();
    ctx.fillStyle = C.lime; ctx.beginPath(); ctx.arc(px, py, 9, 0, TAU); ctx.fill();
    if (st.free) { const it = st.free; ctx.save(); if (it.clipY) { ctx.beginPath(); ctx.rect(0, 0, W, it.clipY); ctx.clip(); } item(ctx, it.k, it.x, it.y, 1.15, it.r); ctx.restore(); }
  }

  const PASSES = [
    { k: 'peel', h: 22, wet: true, moist: 78, cam: 'food waste', dir: -1 },
    { k: 'bottle', h: 40, wet: false, moist: 6, cam: 'plastic bottle', dir: 1 }
  ];
  function sSort(ctx, lt, d) {
    const P = 7.0; const idx = Math.min(1, Math.floor(lt / P)); const u = lt - idx * P; const ps = PASSES[idx];
    let wet = 0.30, dry = 0.42;
    if (lt > 5.6) wet = lerp(0.30, 0.36, eo(seg(lt, 5.6, 6.2)));
    if (lt > P + 5.6) dry = lerp(0.42, 0.48, eo(seg(lt, P + 5.6, P + 6.2)));
    const st = { wet, dry, ang: 0, sonar: 0, sonarT: u, scan: 0, flash: 0, moistGlow: 0 };
    // drop onto flap
    const dropP = seg(u, 0.2, 1.0);
    const amax = 0.5 * ps.dir;
    const tilt = eio(seg(u, 4.4, 4.9)) - eio(seg(u, 6.0, 6.7));
    st.ang = amax * tilt;
    const slide = ei(seg(u, 4.75, 5.15));
    const fallP = seg(u, 5.15, 5.75);
    if (dropP < 1) {
      const y = lerp(CW.y0 + 140, CW.py - 7 - ps.h, eb(dropP));
      st.free = { k: ps.k, x: CW.px, y, r: (1 - dropP) * 1.2 * ps.dir, clipY: null };
    } else if (fallP <= 0) {
      st.onFlap = { k: ps.k, s: slide * (CW.L + 30) * ps.dir, h: ps.h, r: 0 };
    } else if (fallP < 1) {
      const ex = CW.px + Math.cos(amax) * (CW.L + 30) * ps.dir, ey = CW.py + Math.sin(amax) * (CW.L + 30) * ps.dir - ps.h;
      const tx = ps.dir < 0 ? 785 : 1135, ty = ps.dir < 0 ? 880 : 870;
      st.free = { k: ps.k, x: lerp(ex, tx, fallP) + Math.sin(fallP * Math.PI) * -30 * ps.dir * 0, y: lerp(ey, ty, ei(fallP)), r: amax + fallP * 2 * ps.dir };
    }
    st.sonar = seg(u, 1.0, 1.3) * (1 - seg(u, 2.6, 3.0)); st.sonarT = u;
    st.scan = seg(u, 1.9, 2.9); st.flash = Math.max(0, 1 - Math.abs(u - 1.9) / 0.25);
    const mP = seg(u, 2.9, 3.9);
    st.moistGlow = ps.wet ? 0.7 * mP * (1 - seg(u, 4.2, 4.6)) : 0;
    cutaway(ctx, st);
    // +10
    pop(ctx, '+10', ps.dir < 0 ? 785 : 1135, 760, seg(u, 5.6, 6.9));
    // readout panel
    const rx = 1390, ry = 250, rw = 450;
    box(ctx, rx, ry, rw, 560, 26, 'rgba(14,42,34,0.82)', C.line2);
    txt(ctx, 'LIVE READOUT', rx + 32, ry + 52, F.m(18, 700), C.lime);
    const row = (i, name, val, col, on) => { const y = ry + 110 + i * 92; ctx.save(); ga(ctx, on ? 1 : 0.45); txt(ctx, name, rx + 32, y, F.b(500, 22), C.muted); txt(ctx, val, rx + 32, y + 36, F.d(600, 30), col); ctx.restore(); ctx.fillStyle = 'rgba(198,243,91,0.1)'; ctx.fillRect(rx + 32, y + 54, rw - 64, 1); };
    row(0, 'Ultrasonic eyes', u < 1.1 ? 'waiting' : 'item seen', u < 1.1 ? C.dim : C.ink, u >= 1.1);
    row(1, 'Camera', u < 1.9 ? 'standby' : u < 2.9 ? 'scanning...' : ps.cam, u < 2.9 ? C.dim : C.ink, u >= 1.9);
    // moisture bar
    { const y = ry + 110 + 2 * 92; const on = u >= 2.9; ctx.save(); ga(ctx, on ? 1 : 0.45); txt(ctx, 'Moisture', rx + 32, y, F.b(500, 22), C.muted); const v = Math.round(ps.moist * eo(mP)); txt(ctx, v + '%', rx + rw - 32, y, F.d(600, 26), ps.wet ? C.wet : C.dry, 'right'); box(ctx, rx + 32, y + 18, rw - 64, 16, 8, 'rgba(255,255,255,0.08)'); if (v > 0) box(ctx, rx + 32, y + 18, (rw - 64) * v / 100, 16, 8, ps.wet ? C.wet : C.dry); ctx.restore(); }
    { const y = ry + 110 + 3 * 92; const dp = seg(u, 4.0, 4.4); txt(ctx, 'Decision', rx + 32, y, F.b(500, 22), C.muted); if (dp > 0) { ctx.save(); ga(ctx, eo(dp)); const s = ps.wet ? 'WET  ←  left' : 'DRY  →  right'; const col = ps.wet ? C.wet : C.dry; box(ctx, rx + 32, y + 14, rw - 64, 62, 14, col); txt(ctx, s, rx + 32 + (rw - 64) / 2, y + 46, F.d(700, 30), C.bg, 'center', 'middle'); ctx.restore(); } }
    // LCD mini
    const lcdA = u < 4.0 ? 'Checking...' : (ps.wet ? 'Detected: WET' : 'Detected: DRY'), lcdB = u < 5.6 ? (u < 4.0 ? '' : ps.wet ? '-> Wet bin' : '-> Dry bin') : '+10 points!';
    lcd(ctx, rx + 40, ry + 455 + 8, rw - 80, 84, lcdA, lcdB, 0.85);
    // text column
    const sorting = u >= 4.2;
    const fadeA = 1 - seg(u, 4.0, 4.3), fadeB = seg(u, 4.3, 4.6);
    ctx.save(); SA0 = SA;
    if (fadeA > 0) { const s0 = SA; SA = s0 * fadeA; header(ctx, idx === 0 ? lt : u + 1, 'STEP 2 · SENSE', C.mint, ['It sees,', 'feels and', 'decides.'], { size: 60, y: 260, x: 90 }); paraIn(ctx, 'Ultrasonic eyes spot the item. The camera and a moisture probe tell wet from dry.', 90, 620, F.b(400, 28), C.muted, 440, 40, idx === 0 ? 0.9 : 1.2, idx === 0 ? lt : u + 1); SA = s0; }
    if (fadeB > 0) { const s0 = SA; SA = s0 * fadeB; header(ctx, u - 4.3 + 0.2, 'STEP 3 · SORT', C.lime, ['The flap', 'tips.'], { size: 60, y: 260, x: 90 }); paraIn(ctx, 'A servo tips it left for wet and right for dry, then the item earns +10 points.', 90, 560, F.b(400, 28), C.muted, 440, 40, 0.6, u - 4.3 + 0.2); SA = s0; }
    ctx.restore();
  }
  let SA0 = 1;

  // 6. Metal
  function sMetal(ctx, lt, d) {
    header(ctx, lt, 'METAL', C.metal, ['Metal gets its own tray.'], { size: 60, y: 140 });
    paraIn(ctx, 'An inductive sensor spots metal and the flap stays level. The can goes in the side tray, and an IR beam checks that it really dropped in.', 110, 310, F.b(400, 28), C.muted, 1000, 40, 0.8, lt);
    const fx = 640, fy = 720, L = 270;
    // flap and stand
    box(ctx, fx - 34, fy + 8, 68, 64, 8, '#1b2b26', 'rgba(255,255,255,0.15)');
    const pulse = seg(lt, 1.0, 1.4) * (1 - seg(lt, 3.2, 3.6));
    if (pulse > 0) glow(ctx, fx - 20, fy, 200, 'rgba(185,196,201,0.8)', pulse * (0.6 + 0.4 * Math.sin(lt * 10)));
    box(ctx, fx - L, fy - 7, 2 * L, 14, 5, 'rgba(190,235,255,0.22)', 'rgba(200,240,255,0.8)', 2);
    ctx.strokeStyle = C.metal; ctx.lineWidth = 3; ctx.beginPath(); ctx.ellipse(fx - 20, fy + 16, 22, 7, 0, 0, TAU); ctx.stroke();
    ctx.fillStyle = C.lime; ctx.beginPath(); ctx.arc(fx, fy, 9, 0, TAU); ctx.fill();
    // lock badge
    const lk = seg(lt, 1.4, 1.8) * (1 - seg(lt, 3.6, 4.0));
    if (lk > 0) { ctx.save(); ga(ctx, eo(lk)); box(ctx, fx - 200, fy + 100, 400, 56, 28, 'rgba(185,196,201,0.16)', C.metal, 2); txt(ctx, 'METAL  ·  flap stays level', fx, fy + 129, F.m(20, 700), C.ink, 'center', 'middle'); ctx.restore(); }
    // tray
    const tx0 = 1240, tx1 = 1500, ty0 = 560, ty1 = 930;
    box(ctx, tx0, ty0, tx1 - tx0, ty1 - ty0, 20, '#26343a', 'rgba(185,196,201,0.55)', 2.5);
    txt(ctx, 'METAL TRAY', (tx0 + tx1) / 2, ty1 - 36, F.m(20, 700), C.metal, 'center');
    // IR beam
    const by = ty0 + 40; const canP = seg(lt, 2.2, 3.4);
    const canX = lerp(fx - 20, (tx0 + tx1) / 2, eio(canP)), canY = lerp(fy - 7 - 36, ty1 - 110, ei(canP)) - Math.sin(canP * Math.PI) * 260;
    const broke = Math.abs(canY - by) < 40 && canP > 0.5 && canP < 1;
    const trip = seg(lt, 3.0, 3.1) * (1 - seg(lt, 3.5, 3.8));
    box(ctx, tx0 - 30, by - 14, 30, 28, 5, '#3a1414', C.red, 2); box(ctx, tx1, by - 14, 30, 28, 5, '#3a1414', C.red, 2);
    ctx.save(); ctx.strokeStyle = broke || trip > 0.5 ? 'rgba(239,68,68,0.25)' : C.red; ctx.lineWidth = 3; ctx.setLineDash([10, 8]); ctx.lineDashOffset = -lt * 40; ctx.beginPath(); ctx.moveTo(tx0, by); ctx.lineTo(tx1, by); ctx.stroke(); ctx.restore();
    if (!broke) glow(ctx, (tx0 + tx1) / 2, by, 160, 'rgba(239,68,68,0.5)', 0.35);
    txt(ctx, 'IR BEAM', tx1 + 50, by + 8, F.m(18, 700), C.red);
    // can
    if (lt < 2.2) item(ctx, 'can', fx - 20, fy - 7 - 40 + (1 - eb(seg(lt, 0.3, 1.0))) * -200, 1.25, 0);
    else item(ctx, 'can', canX, canY, 1.25, canP * 3);
    // confirmed
    const cf = seg(lt, 3.5, 3.9);
    if (cf > 0) { ctx.save(); ga(ctx, eo(cf)); box(ctx, tx0 - 40, ty0 - 110, 340, 60, 30, 'rgba(198,243,91,0.14)', C.lime, 2); check(ctx, tx0 - 4, ty0 - 80, 22, C.lime, 5); txt(ctx, 'Drop confirmed', tx0 + 26, ty0 - 79, F.b(600, 26), C.ink, 'left', 'middle'); ctx.restore(); }
    pop(ctx, '+10', (tx0 + tx1) / 2, ty0 + 160, seg(lt, 3.6, 5.0));
  }

  // 7. Bins & weather
  function sBins(ctx, lt, d) {
    header(ctx, lt, 'BINS & WEATHER', C.mint, ['Bins say how full they are.'], { size: 58, y: 140 });
    paraIn(ctx, 'At 70% a compactor squeezes the waste down. The weather box shows temperature, humidity and air quality.', 110, 300, F.b(400, 28), C.muted, 1000, 40, 0.8, lt);
    const bins = [[180, 'WET', C.wet, 0.32, 0.55], [560, 'DRY', C.dry, 0.45, 0.72]];
    const comp = seg(lt, 3.3, 4.1), rel = seg(lt, 4.1, 4.6);
    bins.forEach(([x, s, col, a, b], i) => {
      const w = 300, y0 = 460, y1 = 950, h = y1 - y0 - 70;
      let f = lerp(a, b, eio(seg(lt, 0.6, 3.2)));
      if (i === 1) f = lerp(f, 0.46, eio(comp));
      box(ctx, x, y0, w, y1 - y0, 20, '#0a1d17', 'rgba(255,255,255,0.1)');
      // sensor
      box(ctx, x + w / 2 - 50, y0 + 10, 100, 34, 6, '#1f5f8a'); ctx.fillStyle = '#cfd9de'; ctx.beginPath(); ctx.arc(x + w / 2 - 22, y0 + 36, 12, 0, TAU); ctx.arc(x + w / 2 + 22, y0 + 36, 12, 0, TAU); ctx.fill();
      const surf = y1 - 10 - h * f;
      for (let k = 0; k < 3; k++) { const q = ((lt * 1.2 + k / 3 + i * 0.2) % 1); const yy = lerp(y0 + 50, surf, q); ctx.save(); ga(ctx, (1 - q) * 0.7); ctx.strokeStyle = C.wet; ctx.lineWidth = 3; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(x + w / 2 - 34, yy); ctx.lineTo(x + w / 2 + 34, yy); ctx.stroke(); ctx.restore(); }
      // waste
      ctx.save(); rr(ctx, x, y0, w, y1 - y0, 20); ctx.clip();
      ctx.fillStyle = col; ctx.globalAlpha *= (i === 1 ? lerp(0.28, 0.5, comp) : 0.28); ctx.fillRect(x, surf, w, y1 - surf);
      ctx.restore(); ctx.fillStyle = col; ctx.fillRect(x + 6, surf, w - 12, 4);
      // compactor plate (dry)
      if (i === 1) { const py = lerp(y0 + 60, surf - 18, eio(seg(lt, 3.1, 3.3)) ) ; const plateY = comp > 0 || rel > 0 ? lerp(lerp(y0 + 60, surf - 18, eio(seg(lt, 3.1, 3.3))), y0 + 60, eio(rel)) : y0 + 60; ctx.fillStyle = '#7c898f'; ctx.fillRect(x + w / 2 - 5, y0 + 44, 10, plateY - y0 - 44); box(ctx, x + 14, plateY, w - 28, 18, 4, '#b9c4c9'); }
      chipStatic(ctx, s, x + w / 2, y0 + 100, col);
      const pctc = f >= 0.7 ? C.orange : C.ink;
      txt(ctx, Math.round(f * 100) + '%', x + w / 2, y1 + 60, F.d(700, 48), pctc, 'center');
    });
    const cl = seg(lt, 3.0, 3.3) * (1 - seg(lt, 4.4, 4.8));
    if (cl > 0) { ctx.save(); ga(ctx, eo(cl)); box(ctx, 520, 400, 380, 50, 25, C.orange); txt(ctx, '70% reached: compacting', 710, 426, F.m(19, 700), C.bg, 'center', 'middle'); ctx.restore(); }
    // weather card
    const wx = 1060, wy = 450, ww = 760, wh = 520; const wp = eo(seg(lt, 0.5, 1.2));
    ctx.save(); ga(ctx, wp); ctx.translate(0, (1 - wp) * 40);
    box(ctx, wx, wy, ww, wh, 28, 'rgba(14,42,34,0.82)', C.line2);
    txt(ctx, 'Weather box', wx + 40, wy + 64, F.d(700, 38), C.ink); txt(ctx, 'Arduino Uno  ·  DHT22  ·  MQ-135', wx + 40, wy + 102, F.m(19), C.mint);
    const k = eo(seg(lt, 1.0, 2.8));
    const tiles = [['Temperature', (29.3 * k).toFixed(1) + '°C', C.dry, 0.58], ['Humidity', Math.round(61 * k) + '%', C.wet, 0.61], ['Air quality', k > 0.6 ? 'Good' : '...', C.lime, 0.8]];
    tiles.forEach(([n, v, col, g], i) => {
      const tx = wx + 40 + i * 230, ty = wy + 140; box(ctx, tx, ty, 210, 200, 20, 'rgba(7,20,15,0.6)', 'rgba(255,255,255,0.06)');
      ctx.save(); ctx.lineCap = 'round'; ctx.lineWidth = 10; ctx.strokeStyle = 'rgba(255,255,255,0.08)'; ctx.beginPath(); ctx.arc(tx + 105, ty + 110, 58, Math.PI * 0.75, Math.PI * 2.25); ctx.stroke();
      ctx.strokeStyle = col; ctx.beginPath(); ctx.arc(tx + 105, ty + 110, 58, Math.PI * 0.75, Math.PI * 0.75 + Math.PI * 1.5 * g * k); ctx.stroke(); ctx.restore();
      txt(ctx, v, tx + 105, ty + 120, F.d(700, i === 2 ? 30 : 34), C.ink, 'center', 'middle'); txt(ctx, n, tx + 105, ty + 186, F.b(500, 20), C.muted, 'center');
    });
    lcd(ctx, wx + 40, wy + 370, 420, 110, k > 0.95 ? 'Temp: 29.3 C' : 'Temp: --.- C', k > 0.95 ? 'Humid: 61 %' : 'Humid: -- %', 1);
    txt(ctx, 'LCD 2', wx + 500, wy + 432, F.m(20, 700), C.dim);
    ctx.restore();
  }

  // 8. Rewards
  const TIERS = [['Green Beginner', 50], ['Eco Starter', 250], ['Recycling Champion', 500], ['Sustainability Leader', 1000], ['Climate Hero', 2500], ['Planet Guardian', 5000]];
  function sReward(ctx, lt, d) {
    header(ctx, lt, 'STEP 4 · REWARD', C.lime, ['Every sorted item', ['= +10 points.', C.lime]], { size: 64, y: 150 });
    const pts = Math.round(2500 * eio(seg(lt, 1.0, 4.6)) / 10) * 10;
    const cert = seg(lt, 5.0, 5.7);
    // counter
    ctx.save(); ga(ctx, (1 - eo(cert)) * eo(seg(lt, 0.6, 1.1)));
    txt(ctx, pts.toLocaleString('en-US'), 110, 610, F.d(700, 190), C.lime);
    txt(ctx, 'points  ·  ' + (pts / 10) + ' items sorted', 116, 680, F.b(500, 32), C.muted);
    txt(ctx, 'Saved live in Firebase. Check them on the website.', 116, 760, F.b(400, 26), C.dim);
    ctx.restore();
    // certificate
    if (cert > 0) {
      ctx.save(); ga(ctx, eo(cert)); ctx.translate(470, 640 + (1 - eo(cert)) * 60); ctx.rotate(-0.04 * (1 - eo(cert)) - 0.02);
      ctx.shadowColor = 'rgba(0,0,0,0.5)'; ctx.shadowBlur = 40; ctx.shadowOffsetY = 16;
      box(ctx, -360, -200, 720, 400, 18, '#f4f8f1'); ctx.shadowColor = 'transparent';
      ctx.strokeStyle = C.moss; ctx.lineWidth = 3; rr(ctx, -340, -180, 680, 360, 10); ctx.stroke();
      tracked(ctx, 'CERTIFICATE OF ACHIEVEMENT', 0, -120, F.m(18, 700), C.moss, 4, 'center');
      txt(ctx, 'Climate Hero', 0, -40, F.d(700, 64), '#0e2a22', 'center');
      txt(ctx, 'awarded to Aarav', 0, 10, F.b(500, 26), '#3d5a4e', 'center');
      txt(ctx, '2,500 points  ·  250 items sorted', 0, 52, F.b(500, 22), '#3d5a4e', 'center');
      ctx.fillStyle = C.lime; ctx.beginPath(); for (let i = 0; i < 10; i++) { const r = i % 2 ? 22 : 46; const a = -Math.PI / 2 + i * Math.PI / 5; ctx.lineTo(260 + Math.cos(a) * r, 110 + Math.sin(a) * r); } ctx.closePath(); ctx.fill(); ctx.strokeStyle = C.moss; ctx.lineWidth = 3; ctx.stroke();
      txt(ctx, 'ECO-PULSE  ·  Smart Eco Station', -310, 140, F.m(16, 700), C.moss);
      ctx.restore();
    }
    // tiers
    const tx = 1060, ty = 220, tw0 = 760;
    TIERS.forEach(([n, v], i) => {
      const y = ty + i * 118; const a = eo(seg(lt, 0.5 + i * 0.1, 1.0 + i * 0.1)); if (a <= 0) return;
      const on = pts >= v; const unlockP = on ? seg(pts, v, v + 200) : 0;
      ctx.save(); ga(ctx, a); ctx.translate((1 - a) * 40, 0);
      box(ctx, tx, y, tw0, 100, 22, on ? 'rgba(198,243,91,0.12)' : 'rgba(14,42,34,0.7)', on ? C.lime : 'rgba(255,255,255,0.08)', 2);
      ctx.beginPath(); ctx.arc(tx + 50, y + 50, 24, 0, TAU); ctx.fillStyle = on ? C.lime : 'rgba(255,255,255,0.06)'; ctx.fill();
      if (on) check(ctx, tx + 50, y + 50, 22, C.bg, 4.5); else { ctx.strokeStyle = C.dim; ctx.lineWidth = 3; rr(ctx, tx + 40, y + 48, 20, 15, 3); ctx.stroke(); ctx.beginPath(); ctx.arc(tx + 50, y + 48, 7, Math.PI, 0); ctx.stroke(); }
      txt(ctx, n, tx + 96, y + 46, F.d(600, 30), on ? C.ink : C.muted);
      txt(ctx, v.toLocaleString('en-US') + ' pts', tx + tw0 - 30, y + 46, F.d(700, 28), on ? C.lime : C.dim, 'right');
      const prev = i ? TIERS[i - 1][1] : 0; const prog = clamp((pts - prev) / (v - prev));
      box(ctx, tx + 96, y + 66, tw0 - 126, 10, 5, 'rgba(255,255,255,0.07)'); if (prog > 0) box(ctx, tx + 96, y + 66, (tw0 - 126) * prog, 10, 5, on ? C.lime : C.mint);
      if (unlockP > 0 && unlockP < 1) glow(ctx, tx + 50, y + 50, 120, 'rgba(198,243,91,0.9)', 1 - unlockP);
      ctx.restore();
    });
  }

  // 9. Authority Portal
  function sPortal(ctx, lt, d) {
    header(ctx, lt, 'AUTHORITY PORTAL', C.wet, ['Staff see every bin live.'], { size: 58, y: 130 });
    const wp = eo(seg(lt, 0.3, 1.0));
    const x0 = 150, y0 = 260, w = 1620, h = 760;
    ctx.save(); ga(ctx, wp); ctx.translate(0, (1 - wp) * 60);
    ctx.shadowColor = 'rgba(0,0,0,0.5)'; ctx.shadowBlur = 50; ctx.shadowOffsetY = 20;
    box(ctx, x0, y0, w, h, 22, '#0b1d17', 'rgba(198,243,91,0.22)', 2); ctx.shadowColor = 'transparent';
    ctx.save(); rr(ctx, x0, y0, w, 58, 22); ctx.clip(); ctx.fillStyle = '#123329'; ctx.fillRect(x0, y0, w, 58); ctx.restore();
    ['#ef4444', '#f59e0b', '#22c55e'].forEach((c, i) => { ctx.fillStyle = c; ctx.beginPath(); ctx.arc(x0 + 32 + i * 26, y0 + 29, 8, 0, TAU); ctx.fill(); });
    box(ctx, x0 + 130, y0 + 12, 520, 34, 17, 'rgba(7,20,15,0.8)'); txt(ctx, 'Authority Portal  ·  STATION-01', x0 + 152, y0 + 30, F.b(500, 18), C.muted, 'left', 'middle');
    // bin levels card
    const cx = x0 + 40, cy = y0 + 100;
    box(ctx, cx, cy, 760, 330, 20, 'rgba(14,42,34,0.8)', 'rgba(255,255,255,0.06)');
    txt(ctx, 'Bin levels', cx + 32, cy + 54, F.d(700, 32), C.ink); txt(ctx, 'LIVE', cx + 728, cy + 52, F.m(18, 700), C.lime, 'right');
    ctx.fillStyle = C.lime; ctx.globalAlpha = SA * wp * (0.5 + 0.5 * Math.sin(lt * 6)); ctx.beginPath(); ctx.arc(cx + 660, cy + 46, 6, 0, TAU); ctx.fill(); ga(ctx, wp);
    const dryV = lerp(0.70, 0.92, eio(seg(lt, 1.2, 3.4)));
    const bars = [['WET', 0.45, C.wet], ['DRY', dryV, null]];
    bars.forEach(([n, v, col], i) => {
      const y = cy + 110 + i * 100; const c = col || (v >= 0.95 ? C.red : v >= 0.75 ? C.orange : C.dry);
      txt(ctx, n, cx + 32, y + 22, F.m(22, 700), C.ink); txt(ctx, Math.round(v * 100) + '%', cx + 728, y + 22, F.d(700, 30), c, 'right');
      box(ctx, cx + 120, y, 500, 30, 15, 'rgba(255,255,255,0.07)'); box(ctx, cx + 120, y, 500 * v, 30, 15, c);
    });
    // alert banner
    const al = seg(lt, 2.95, 3.3);
    if (al > 0) { const pulse = 0.85 + 0.15 * Math.sin(lt * 8); ctx.save(); ga(ctx, wp * eo(al)); box(ctx, cx, cy + 350, 760, 90, 20, `rgba(239,68,68,${0.18 * pulse})`, C.red, 2.5);
      ctx.fillStyle = C.red; ctx.beginPath(); ctx.moveTo(cx + 50, cy + 375); ctx.lineTo(cx + 74, cy + 417); ctx.lineTo(cx + 26, cy + 417); ctx.closePath(); ctx.fill(); txt(ctx, '!', cx + 50, cy + 409, F.d(700, 26), '#2a0a0a', 'center');
      txt(ctx, 'DRY bin is 92% full. Please empty it.', cx + 100, cy + 396, F.b(600, 28), C.ink, 'left', 'middle'); ctx.restore(); }
    // buttons
    ['Register card', 'Adjust points'].forEach((s, i) => { box(ctx, cx + i * 280, cy + 480, 260, 64, 16, 'rgba(198,243,91,0.1)', C.line2); txt(ctx, s, cx + i * 280 + 130, cy + 513, F.b(600, 24), C.lime, 'center', 'middle'); });
    // live log
    const lx = x0 + 840, ly = y0 + 100, lw = 740;
    box(ctx, lx, ly, lw, 620, 20, 'rgba(14,42,34,0.8)', 'rgba(255,255,255,0.06)');
    txt(ctx, 'Live event log', lx + 32, ly + 54, F.d(700, 32), C.ink);
    const events = [
      [0.0, '17:24:02', 'SCAN', 'Card A3 5F 8C 12, Aarav', C.wet],
      [0.0, '17:24:09', 'REWARD', 'Aarav  +10 (wet)', C.lime],
      [0.0, '17:24:17', 'REWARD', 'Aarav  +10 (dry)', C.lime],
      [1.4, '17:24:26', 'REWARD', 'Aarav  +10 (metal)', C.lime],
      [2.2, '17:25:40', 'SCAN', 'Card 7B 21 C4 09, Meera', C.wet],
      [3.0, '17:25:51', 'ALERT', 'DRY bin 92% full', C.red]
    ];
    const visible = events.filter(e => lt >= e[0] + 0.6);
    visible.slice().reverse().forEach((e, i) => {
      const p = eo(seg(lt, e[0] + 0.6, e[0] + 1.0)); const y = ly + 96 + i * 84;
      ctx.save(); ga(ctx, wp * p); ctx.translate((1 - p) * 30, 0);
      box(ctx, lx + 24, y, lw - 48, 70, 14, e[2] === 'ALERT' ? 'rgba(239,68,68,0.12)' : 'rgba(7,20,15,0.6)');
      txt(ctx, e[1], lx + 46, y + 42, F.m(18), C.dim); box(ctx, lx + 160, y + 18, 118, 34, 17, e[4]); txt(ctx, e[2], lx + 219, y + 36, F.m(16, 700), C.bg, 'center', 'middle');
      txt(ctx, e[3], lx + 298, y + 42, F.b(500, 24), C.ink); ctx.restore();
    });
    ctx.restore();
  }

  // 10. Close
  function sClose(ctx, lt, d) {
    const words = [['Sense.', C.mint], ['Sort.', C.ink], ['Reward.', C.lime]];
    words.forEach(([s, col], i) => lineIn(ctx, s, 160, 340 + i * 150, F.d(700, 150), col, seg(lt, 0.2 + i * 0.35, 0.9 + i * 0.35)));
    const p = seg(lt, 1.6, 2.4);
    ctx.save(); ga(ctx, eo(p)); ctx.fillStyle = C.lime; ctx.fillRect(1100, 300, 4, 420 * eo(p)); ctx.restore();
    lineIn(ctx, 'ECO-PULSE', 1160, 400, F.d(700, 84), C.lime, seg(lt, 1.8, 2.5));
    lineIn(ctx, 'Smart Eco Station', 1160, 470, F.d(500, 44), C.ink, seg(lt, 2.0, 2.7));
    paraIn(ctx, 'A bin that sorts itself and thanks you for it.', 1160, 560, F.b(400, 30), C.muted, 640, 42, 2.3, lt);
    lineIn(ctx, 'Ridit Malhotra · Vivaan Arora · Arjun Arora · Aahan Rawal', 160, 900, F.b(500, 26), C.dim, seg(lt, 2.8, 3.5));
    const items = [['peel', 1300, 820], ['bottle', 1440, 830], ['can', 1580, 830], ['paper', 1720, 830]];
    items.forEach(([k, x, y], i) => { const a = seg(lt, 2.6 + i * 0.12, 3.2 + i * 0.12); if (a <= 0) return; ctx.save(); ga(ctx, eo(a)); item(ctx, k, x, y + Math.sin(lt * 1.5 + i) * 6, 1.0, 0); ctx.restore(); });
  }

  const SCENES = [
    [sTitle, 6.0], [sProblem, 7.0], [sMeet, 7.0], [sTap, 6.5], [sSort, 14.0], [sMetal, 6.0], [sBins, 6.5], [sReward, 7.5], [sPortal, 7.0], [sClose, 6.0]
  ];
  let acc = 0; const TL = SCENES.map(([fn, d]) => { const s = acc; acc += d; return { fn, s, d }; });
  const DUR = acc;

  function draw(ctx, t) {
    ctx.save(); background(ctx, t);
    for (let i = 0; i < TL.length; i++) {
      const sc = TL[i]; const lt = t - sc.s; if (lt < 0 || lt >= sc.d) continue;
      const fin = i === 0 ? 1 : clamp(lt / 0.45), fout = clamp((sc.d - lt) / 0.45);
      SA = eio(Math.min(fin, fout)); ctx.save(); ctx.globalAlpha = SA; sc.fn(ctx, lt, sc.d); ctx.restore();
    }
    SA = 1; ctx.globalAlpha = 1;
    // progress line
    ctx.fillStyle = 'rgba(198,243,91,0.5)'; ctx.fillRect(0, H - 4, W * clamp(t / DUR), 4);
    // fade at very end
    const end = seg(t, DUR - 0.8, DUR); if (end > 0) { ctx.globalAlpha = end; ctx.fillStyle = C.bg; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1; }
    ctx.restore();
  }

  const api = { W, H, FPS, DUR, draw, TL };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.EcoVideo = api;
})(typeof window !== 'undefined' ? window : globalThis);

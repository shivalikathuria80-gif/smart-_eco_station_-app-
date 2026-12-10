/* =====================================================================
   eco-canvas.js  -  generative Canvas layer for the Smart Eco Station site
   ---------------------------------------------------------------------
   Plain Canvas 2D, no libraries. Real HTML stays real HTML (selectable,
   accessible, keyboard friendly); the canvas only paints around it.

   What it gives the page:
     EcoCanvas.field(opts)        living background: seeds drifting on a flow field
     EcoCanvas.ripples()          "underwater typing": every keystroke / tap ripples
     EcoCanvas.ripple(x, y, o)    one ripple at viewport x, y
     EcoCanvas.burst(x, y, txt)   leaf burst + floating "+10" text
     EcoCanvas.bins(canvas, o)    live bin-fill jars  -> .update(binsObject)
     EcoCanvas.forest(canvas, o)  leaderboard forest  -> .update(usersArray)
     EcoCanvas.tree(canvas, o)    growing hero tree   -> .setPoints(total)
     EcoCanvas.setTheme(name)     shift the background palette per page

   Everything pauses when the tab is hidden and draws one still frame when
   the visitor prefers reduced motion.

   NOTE: authority/eco-canvas.js is a copy of this file (the Authority
   Portal is its own Vercel project and cannot load files from the root).
   Keep the two in sync.
   ===================================================================== */
(function () {
  'use strict';

  const RM = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const DPR = () => Math.min(window.devicePixelRatio || 1, 2);
  const TAU = Math.PI * 2;

  const C = {
    bg: '#07140f', ink: '#eef7f0', muted: '#9db5aa',
    lime: '#c6f35b', mint: '#7be0a8', moss: '#1e8a5a',
    wet: '#4fa9e8', dry: '#e9a23b', metal: '#b9c4c9',
    ledGreen: '#4ade80', ledBlue: '#60a5fa', ledRed: '#f87171'
  };

  // ---------- small helpers ----------
  function rgba(hex, a) {
    const n = parseInt(hex.slice(1), 16);
    return `rgba(${n >> 16 & 255},${n >> 8 & 255},${n & 255},${a})`;
  }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function hash(str) {                       // deterministic 32-bit hash -> seeds per user
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  function rng(seed) {                       // mulberry32
    let a = seed >>> 0;
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      let t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  function fitCanvas(cv, maxDpr) {
    const r = cv.getBoundingClientRect();
    const d = Math.min(DPR(), maxDpr || 2);
    const w = Math.max(1, Math.round(r.width * d)), h = Math.max(1, Math.round(r.height * d));
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    const ctx = cv.getContext('2d');
    ctx.setTransform(d, 0, 0, d, 0, 0);
    return { ctx, w: r.width, h: r.height };
  }
  function visible(el) { return !!(el && el.offsetParent !== null && el.getClientRects().length); }
  function rr(ctx, x, y, w, h, r) {
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(x, y, w, h, r);
    else { ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
  }
  const DISPLAY = '"Space Grotesk", Inter, system-ui, sans-serif';

  // One shared animation loop. Each job returns false to stop.
  const jobs = new Set();
  let looping = false;
  function loop(t) {
    if (document.hidden) { looping = false; return; }
    jobs.forEach(fn => { if (fn(t) === false) jobs.delete(fn); });
    if (jobs.size) requestAnimationFrame(loop); else looping = false;
  }
  function addJob(fn) {
    jobs.add(fn);
    if (!looping && !document.hidden) { looping = true; requestAnimationFrame(loop); }
  }
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && jobs.size && !looping) { looping = true; requestAnimationFrame(loop); }
  });

  // =================================================================
  // 1. LIVING FIELD  -  full-page background
  // =================================================================
  const THEMES = {
    dashboard:   [C.lime, C.mint, C.wet, C.dry],
    leaderboard: [C.lime, C.dry, '#ffd36b', C.mint],
    rewards:     ['#c4a6ff', C.lime, C.mint, '#ffd36b'],
    about:       [C.wet, C.mint, C.lime, C.metal],
    auth:        [C.mint, C.lime, C.wet, C.mint],
    authority:   [C.lime, C.mint, C.wet, C.dry]
  };
  let field = null;

  function makeField(opts) {
    opts = opts || {};
    const cv = document.createElement('canvas');
    cv.className = 'eco-field';
    cv.setAttribute('aria-hidden', 'true');
    document.body.prepend(cv);

    let W = 0, H = 0, ctx, parts = [], palette = THEMES[opts.theme] || THEMES.dashboard;
    const mouse = { x: -9999, y: -9999, vx: 0, vy: 0 };

    function seed(p, anywhere) {
      p.x = Math.random() * W;
      p.y = anywhere ? Math.random() * H : (Math.random() < 0.5 ? -5 : H + 5);
      if (!anywhere) p.x = Math.random() * W;
      p.life = 200 + Math.random() * 500;
      p.c = palette[(Math.random() * palette.length) | 0];
      p.s = 0.35 + Math.random() * 0.9;
      p.w = Math.random() < 0.12 ? 2.2 : 1.1;
      return p;
    }
    function resize() {
      const f = fitCanvas(cv, 1.5); ctx = f.ctx; W = f.w; H = f.h;
      const n = Math.round(clamp(W * H / 7000, 60, 260));
      parts = Array.from({ length: n }, () => seed({}, true));
      ctx.fillStyle = C.bg; ctx.fillRect(0, 0, W, H);
      if (RM) drawStill();
    }
    function angle(x, y, t) {
      return Math.sin(x * 0.0021 + t * 0.00011) * 1.6 + Math.cos(y * 0.0018 - t * 0.00009) * 1.6 + Math.sin((x + y) * 0.0007 + t * 0.00005) * 1.2;
    }
    function drawStill() {
      ctx.fillStyle = C.bg; ctx.fillRect(0, 0, W, H);
      parts.forEach(p => { ctx.fillStyle = rgba(p.c, 0.35); ctx.beginPath(); ctx.arc(p.x, p.y, p.w, 0, TAU); ctx.fill(); });
    }
    function frame(t) {
      ctx.fillStyle = 'rgba(7,20,15,0.09)';         // trail fade
      ctx.fillRect(0, 0, W, H);
      ctx.lineCap = 'round';
      for (const p of parts) {
        const a = angle(p.x, p.y, t);
        let vx = Math.cos(a) * p.s, vy = Math.sin(a) * p.s - 0.12;   // seeds drift slightly upward
        const dx = p.x - mouse.x, dy = p.y - mouse.y, d2 = dx * dx + dy * dy;
        if (d2 < 22000) {                                            // the cursor is a breeze
          const f = (1 - d2 / 22000);
          vx += mouse.vx * 0.06 * f + dx / 90 * f; vy += mouse.vy * 0.06 * f + dy / 90 * f;
        }
        const ox = p.x, oy = p.y;
        p.x += vx; p.y += vy; p.life--;
        const fade = Math.min(1, p.life / 60);
        ctx.strokeStyle = rgba(p.c, 0.55 * fade);
        ctx.lineWidth = p.w;
        ctx.beginPath(); ctx.moveTo(ox, oy); ctx.lineTo(p.x, p.y); ctx.stroke();
        if (p.life <= 0 || p.x < -20 || p.x > W + 20 || p.y < -20 || p.y > H + 20) seed(p, Math.random() < 0.7);
      }
      mouse.vx *= 0.9; mouse.vy *= 0.9;
    }

    resize();
    let rt; window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(resize, 120); });
    window.addEventListener('pointermove', e => {
      mouse.vx = e.clientX - (mouse.x < -999 ? e.clientX : mouse.x);
      mouse.vy = e.clientY - (mouse.y < -999 ? e.clientY : mouse.y);
      mouse.x = e.clientX; mouse.y = e.clientY;
    }, { passive: true });
    if (!RM) addJob(t => { frame(t); return true; });

    return {
      setTheme(name) {
        palette = THEMES[name] || palette;
        parts.forEach(p => { if (Math.random() < 0.6) p.c = palette[(Math.random() * palette.length) | 0]; });
        if (RM) drawStill();
      }
    };
  }

  // =================================================================
  // 2. RIPPLES  -  "underwater typing" overlay (+ leaf bursts)
  // =================================================================
  let overlay = null;
  function getOverlay() {
    if (overlay) return overlay;
    const cv = document.createElement('canvas');
    cv.className = 'eco-overlay';
    cv.setAttribute('aria-hidden', 'true');
    document.body.appendChild(cv);
    let ctx, W, H;
    const rings = [], leaves = [], texts = [];
    function resize() { const f = fitCanvas(cv); ctx = f.ctx; W = f.w; H = f.h; }
    resize(); window.addEventListener('resize', resize);
    let running = false;
    function frame() {
      ctx.clearRect(0, 0, W, H);
      for (let i = rings.length - 1; i >= 0; i--) {
        const r = rings[i]; r.age++;
        const k = r.age / r.ttl;
        if (k >= 1) { rings.splice(i, 1); continue; }
        const ease = 1 - Math.pow(1 - k, 3);
        for (let e = 0; e < r.echo; e++) {
          const rad = r.max * ease - e * r.max * 0.18;
          if (rad <= 0) continue;
          ctx.strokeStyle = rgba(r.c, (1 - k) * (0.75 - e * 0.22));
          ctx.lineWidth = r.lw * (1 - k * 0.6);
          ctx.beginPath(); ctx.ellipse(r.x, r.y, rad, rad * r.flat, 0, 0, TAU); ctx.stroke();
        }
      }
      for (let i = leaves.length - 1; i >= 0; i--) {
        const l = leaves[i]; l.age++;
        l.vy += 0.12; l.vx *= 0.985; l.x += l.vx + Math.sin(l.age * 0.1 + l.ph) * 0.6; l.y += l.vy; l.rot += l.vr;
        const a = 1 - l.age / l.ttl;
        if (a <= 0) { leaves.splice(i, 1); continue; }
        ctx.save(); ctx.translate(l.x, l.y); ctx.rotate(l.rot);
        ctx.fillStyle = rgba(l.c, a);
        ctx.beginPath(); ctx.ellipse(0, 0, l.s, l.s * 0.45, 0, 0, TAU); ctx.fill();
        ctx.strokeStyle = rgba('#07140f', a * 0.5); ctx.lineWidth = 0.8;
        ctx.beginPath(); ctx.moveTo(-l.s, 0); ctx.lineTo(l.s, 0); ctx.stroke();
        ctx.restore();
      }
      for (let i = texts.length - 1; i >= 0; i--) {
        const tx = texts[i]; tx.age++;
        const a = 1 - tx.age / 90;
        if (a <= 0) { texts.splice(i, 1); continue; }
        ctx.font = `700 ${22 + tx.age * 0.08}px ${DISPLAY}`;
        ctx.textAlign = 'center';
        ctx.fillStyle = rgba(C.lime, a);
        ctx.shadowColor = rgba(C.lime, a * 0.8); ctx.shadowBlur = 16;
        ctx.fillText(tx.s, tx.x, tx.y - tx.age * 0.7);
        ctx.shadowBlur = 0;
      }
      if (!rings.length && !leaves.length && !texts.length) { ctx.clearRect(0, 0, W, H); running = false; return false; }
      return true;
    }
    function kick() { if (!running) { running = true; addJob(frame); } }
    overlay = {
      ring(x, y, o) {
        if (RM) return;
        o = o || {};
        rings.push({ x, y, age: 0, ttl: o.ttl || 55, max: o.max || 34, c: o.color || C.lime, lw: o.lw || 1.6, echo: o.echo || 3, flat: o.flat || 0.42 });
        if (rings.length > 80) rings.shift();
        kick();
      },
      burst(x, y, text, color) {
        if (RM) return;
        const cols = [C.lime, C.mint, '#9be15d', color || C.lime];
        for (let i = 0; i < 26; i++) {
          const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.4, sp = 3 + Math.random() * 5;
          leaves.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, rot: Math.random() * TAU, vr: (Math.random() - 0.5) * 0.3,
            s: 4 + Math.random() * 5, c: cols[i % cols.length], age: 0, ttl: 70 + Math.random() * 40, ph: Math.random() * TAU });
        }
        if (text) texts.push({ x, y: y - 10, s: text, age: 0 });
        this.ring(x, y, { max: 80, ttl: 60, color: C.lime, flat: 1, echo: 2, lw: 2 });
        kick();
      }
    };
    return overlay;
  }

  // Where the caret sits inside an <input>, in viewport coordinates.
  const measureCtx = document.createElement('canvas').getContext('2d');
  function caretPoint(el) {
    const r = el.getBoundingClientRect(), cs = getComputedStyle(el);
    let upto = el.value.length;
    try { if (typeof el.selectionStart === 'number') upto = el.selectionStart; } catch (_) { /* email/number inputs */ }
    let txt = el.value.slice(0, upto);
    if (el.type === 'password') txt = '•'.repeat(txt.length);
    measureCtx.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    const pl = parseFloat(cs.paddingLeft) + parseFloat(cs.borderLeftWidth);
    let x;
    if (cs.textAlign === 'center') x = r.left + r.width / 2 + measureCtx.measureText(el.value).width / 2;
    else x = r.left + pl + measureCtx.measureText(txt).width - el.scrollLeft;
    return { x: clamp(x, r.left + 6, r.right - 6), y: r.top + r.height / 2, h: r.height };
  }

  function makeRipples() {
    const ov = getOverlay();
    const TEXTY = /^(text|search|email|password|number|tel|url)$/;
    document.addEventListener('input', e => {
      const el = e.target;
      if (!(el instanceof HTMLInputElement) || !TEXTY.test(el.type)) return;
      const p = caretPoint(el);
      const del = e.inputType && e.inputType.startsWith('delete');
      ov.ring(p.x, p.y, { max: clamp(p.h * 0.75, 22, 46), color: del ? C.dry : C.lime, ttl: 50 });
    }, true);
    document.addEventListener('pointerdown', e => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      ov.ring(e.clientX, e.clientY, { max: 26, ttl: 40, color: C.mint, echo: 2, flat: 1, lw: 1.2 });
    }, { passive: true });
  }

  // =================================================================
  // 3. LIVE BIN JARS  -  wet / dry (/ metal) fill levels from /bins
  // =================================================================
  const BIN_COLORS = { wet: C.wet, dry: C.dry, metal: C.metal };
  const BIN_ICONS = { wet: 'drops', dry: 'paper', metal: 'nuts' };
  function ledFor(v) { return v >= 70 ? C.ledRed : v >= 50 ? C.ledBlue : C.ledGreen; }   // same rule as the bin LEDs

  function makeBins(cv, opts) {
    opts = opts || {};
    const compactAt = opts.compactAt || 70;
    let jars = [];                     // { key, label, sub, color, target, level, slosh, bubbles[], bits[] }
    let empty = true, ctx, W, H, hoverX = -1, lastHover = -1;

    function jarFor(key, label, sub, kind) {
      let j = jars.find(x => x.key === key);
      if (!j) {
        const R = rng(hash(key));
        j = { key, kind, label, sub, color: BIN_COLORS[kind] || C.mint, target: 0, level: 0, slosh: 0, ph: R() * TAU,
          bubbles: [], bits: Array.from({ length: 22 }, () => ({ u: R(), v: R(), r: R() * TAU, s: 0.6 + R() * 0.8 })) };
      }
      j.label = label; j.sub = sub;
      return j;
    }

    function update(bins) {
      const list = [];
      const stations = Object.entries(bins || {});
      const use = opts.all ? stations : stations.slice(0, 1);
      use.forEach(([id, b]) => {
        const cols = (b && b.columns) || {};
        Object.keys(cols).sort((a, c) => ['wet', 'dry', 'metal'].indexOf(a) - ['wet', 'dry', 'metal'].indexOf(c)).forEach(k => {
          const j = jarFor(id + '/' + k, k.charAt(0).toUpperCase() + k.slice(1), opts.all ? id : (b.zone || id), k.toLowerCase());
          j.target = clamp(Number(cols[k]) || 0, 0, 100);
          list.push(j);
        });
      });
      empty = !list.length;
      jars = empty ? ['wet', 'dry'].map(k => { const j = jarFor('demo/' + k, k === 'wet' ? 'Wet' : 'Dry', 'waiting for station', k); j.target = 0; return j; }) : list;
      const desc = empty ? 'No station has reported bin levels yet.'
        : jars.map(j => `${j.label} bin${opts.all ? ' at ' + j.sub : ''}: ${Math.round(j.target)} percent full`).join('. ') + '.';
      cv.setAttribute('aria-label', 'Live bin fill levels. ' + desc);
      if (RM) draw(0);
    }

    function draw(t) {
      const f = fitCanvas(cv); ctx = f.ctx; W = f.w; H = f.h;
      ctx.clearRect(0, 0, W, H);
      const n = jars.length || 1;
      const gap = Math.min(48, W * 0.06);
      const jw = Math.min(150, (W - gap * (n + 1)) / n);
      const total = jw * n + gap * (n - 1);
      const x0 = (W - total) / 2;
      const top = 30, bottom = H - 58, jh = bottom - top;

      jars.forEach((j, i) => {
        // ease level + slosh
        const prev = j.level;
        j.level += (j.target - j.level) * (RM ? 1 : 0.035);
        j.slosh = j.slosh * 0.96 + Math.abs(j.level - prev) * 0.9;
        const x = x0 + i * (jw + gap);
        if (hoverX >= x && hoverX <= x + jw && lastHover !== i) { j.slosh += 1.6; lastHover = i; }

        // glass body
        ctx.save();
        rr(ctx, x, top, jw, jh, 18);
        ctx.fillStyle = 'rgba(238,247,240,0.035)'; ctx.fill();
        ctx.clip();

        // liquid
        const lv = j.level / 100;
        const surf = bottom - lv * jh;
        const amp = (3 + j.slosh * 5) * (lv > 0.01 ? 1 : 0);
        const tt = t * 0.002;
        const wave = (px, k) => surf + Math.sin(px * 0.045 + tt * (k ? 1.3 : 1) + j.ph + (k ? 2 : 0)) * amp * (k ? 0.7 : 1)
                                  + Math.sin(px * 0.11 - tt * 1.7) * amp * 0.35;
        [1, 0].forEach(k => {
          ctx.beginPath(); ctx.moveTo(x, bottom);
          for (let px = 0; px <= jw; px += 4) ctx.lineTo(x + px, wave(px, k));
          ctx.lineTo(x + jw, bottom); ctx.closePath();
          const g = ctx.createLinearGradient(0, surf, 0, bottom);
          g.addColorStop(0, rgba(j.color, k ? 0.35 : 0.85));
          g.addColorStop(1, rgba(j.color, k ? 0.15 : 0.35));
          ctx.fillStyle = g; ctx.fill();
        });

        // contents: wet = droplets, dry = paper scraps, metal = nuts
        if (lv > 0.02) {
          j.bits.forEach(b => {
            const bx = x + 10 + b.u * (jw - 20);
            const by = bottom - 8 - b.v * Math.max(0, bottom - surf - 14);
            if (by < surf + 6) return;
            ctx.save(); ctx.translate(bx, by + Math.sin(tt + b.r) * 1.5); ctx.rotate(b.r + Math.sin(tt * 0.6 + b.u * 9) * 0.15);
            const s = 4.5 * b.s;
            if (BIN_ICONS[j.kind] === 'paper') { ctx.fillStyle = 'rgba(255,244,214,0.55)'; ctx.fillRect(-s, -s * 0.6, s * 2, s * 1.2); }
            else if (BIN_ICONS[j.kind] === 'nuts') {
              ctx.fillStyle = 'rgba(230,236,240,0.7)'; ctx.beginPath();
              for (let a = 0; a < 6; a++) ctx.lineTo(Math.cos(a / 6 * TAU) * s, Math.sin(a / 6 * TAU) * s);
              ctx.fill(); ctx.fillStyle = rgba(j.color, 0.9); ctx.beginPath(); ctx.arc(0, 0, s * 0.4, 0, TAU); ctx.fill();
            } else { ctx.fillStyle = 'rgba(210,240,255,0.5)'; ctx.beginPath(); ctx.ellipse(0, 0, s * 0.7, s, 0, 0, TAU); ctx.fill(); }
            ctx.restore();
          });
          // bubbles
          if (!RM && Math.random() < 0.08 + lv * 0.1) j.bubbles.push({ x: x + 8 + Math.random() * (jw - 16), y: bottom - 4, r: 1 + Math.random() * 2.4, v: 0.4 + Math.random() * 0.8 });
          ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.lineWidth = 1;
          for (let k = j.bubbles.length - 1; k >= 0; k--) {
            const b = j.bubbles[k]; b.y -= b.v; b.x += Math.sin(b.y * 0.08) * 0.3;
            if (b.y < surf + 3) { j.bubbles.splice(k, 1); continue; }
            ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, TAU); ctx.stroke();
          }
        } else j.bubbles.length = 0;

        // glass shine
        const sh = ctx.createLinearGradient(x, 0, x + jw, 0);
        sh.addColorStop(0, 'rgba(255,255,255,0.10)'); sh.addColorStop(0.18, 'rgba(255,255,255,0.02)'); sh.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = sh; ctx.fillRect(x, top, jw, jh);
        ctx.restore();

        rr(ctx, x, top, jw, jh, 18);
        ctx.strokeStyle = 'rgba(238,247,240,0.22)'; ctx.lineWidth = 1.5; ctx.stroke();

        // compactor line
        const cy = bottom - compactAt / 100 * jh;
        ctx.setLineDash([5, 5]); ctx.strokeStyle = rgba(C.lime, 0.55); ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(x + 4, cy); ctx.lineTo(x + jw - 4, cy); ctx.stroke(); ctx.setLineDash([]);
        ctx.font = `600 10px ${DISPLAY}`; ctx.fillStyle = rgba(C.lime, 0.8); ctx.textAlign = 'right';
        ctx.fillText('compact ' + compactAt + '%', x + jw - 8, cy - 5);

        // status LED (green < 50, blue 50-70, red >= 70)
        const led = empty ? 'rgba(157,181,170,0.5)' : ledFor(j.level);
        const pulse = RM ? 1 : 0.65 + Math.sin(t * 0.005 + i) * 0.35;
        ctx.save(); ctx.shadowColor = led; ctx.shadowBlur = empty ? 0 : 14 * pulse;
        ctx.fillStyle = led; ctx.beginPath(); ctx.arc(x + jw - 14, top - 12, 5, 0, TAU); ctx.fill(); ctx.restore();

        // labels
        ctx.textAlign = 'left'; ctx.fillStyle = C.ink; ctx.font = `600 14px ${DISPLAY}`;
        ctx.fillText(j.label, x + 2, top - 8);
        ctx.textAlign = 'center';
        const full = j.level >= 95;
        ctx.font = `700 ${Math.min(34, jw * 0.26)}px ${DISPLAY}`;
        ctx.fillStyle = full && !RM && Math.floor(t / 450) % 2 ? C.ledRed : C.ink;
        ctx.fillText(empty ? '–' : Math.round(j.level) + '%', x + jw / 2, bottom + 32);
        ctx.font = `500 11px Inter, system-ui, sans-serif`; ctx.fillStyle = C.muted;
        ctx.fillText(full ? 'FULL - empty me' : j.sub, x + jw / 2, bottom + 50, jw + gap - 6);
      });
      return true;
    }

    cv.addEventListener('pointermove', e => { const r = cv.getBoundingClientRect(); hoverX = e.clientX - r.left; });
    cv.addEventListener('pointerleave', () => { hoverX = -1; lastHover = -1; });
    update(null);
    if (RM) { draw(0); window.addEventListener('resize', () => draw(0)); }
    else addJob(t => { if (visible(cv)) draw(t); return true; });
    return { update };
  }

  // =================================================================
  // 4. LEADERBOARD FOREST  -  every recycler is a plant
  // =================================================================
  function makeForest(cv, opts) {
    opts = opts || {};
    const tiers = opts.tiers || [];
    let plants = [], hover = -1, ctx, W, H, born = performance.now();

    function update(users) {
      const list = (users || []).slice(0, opts.max || 18);
      const maxPts = Math.max(50, ...list.map(u => u.points));
      plants = list.map((u, i) => {
        const old = plants.find(p => p.uid === u.uid);
        const R = rng(hash(u.uid));
        return {
          uid: u.uid, name: u.name, points: u.points, rank: i + 1,
          h: 0.18 + 0.82 * Math.sqrt(u.points / maxPts),
          grown: old ? old.grown : 0,
          lean: (R() - 0.5) * 0.25, ph: R() * TAU,
          leaves: Math.min(14, 2 + Math.floor(u.points / 40)),
          flowers: tiers.filter(t => u.points >= t.pts).map(t => t.color),
          hue: R()
        };
      });
      born = performance.now();
      cv.setAttribute('aria-label', plants.length
        ? 'Recycling forest: ' + plants.slice(0, 5).map(p => `${p.name} ${p.points} points`).join(', ') + (plants.length > 5 ? ', and more.' : '.')
        : 'Recycling forest: no recyclers yet.');
      if (RM) draw(0);
    }

    function draw(t) {
      const f = fitCanvas(cv); ctx = f.ctx; W = f.w; H = f.h;
      ctx.clearRect(0, 0, W, H);
      const ground = H - 40;
      // hills
      ctx.beginPath(); ctx.moveTo(0, H);
      for (let x = 0; x <= W; x += 8) ctx.lineTo(x, ground + Math.sin(x * 0.012) * 5 + Math.sin(x * 0.031 + 1) * 3);
      ctx.lineTo(W, H); ctx.closePath();
      const gg = ctx.createLinearGradient(0, ground - 10, 0, H);
      gg.addColorStop(0, 'rgba(30,138,90,0.55)'); gg.addColorStop(1, 'rgba(7,20,15,0.0)');
      ctx.fillStyle = gg; ctx.fill();

      if (!plants.length) {
        ctx.fillStyle = C.muted; ctx.font = `500 14px Inter, system-ui, sans-serif`; ctx.textAlign = 'center';
        ctx.fillText('Plant the first tree: tap a card at the station.', W / 2, ground - 40);
        return true;
      }
      // rank 1 in the middle, others alternate outwards
      const order = [];
      plants.forEach((p, i) => { if (i % 2) order.push(p); else order.unshift(p); });
      if (plants.length % 2 === 0) order.reverse();
      const slot = W / (order.length + 1);
      const maxH = ground - 46;
      order.forEach((p, i) => {
        const bx = slot * (i + 1);
        p.x = bx;
        p.grown = RM ? 1 : Math.min(1, p.grown + 0.012);
        const g = 1 - Math.pow(1 - p.grown, 3);
        const h = p.h * maxH * g;
        const sway = RM ? 0 : Math.sin(t * 0.0012 + p.ph) * 0.06 + Math.sin(t * 0.0031 + p.ph) * 0.015;
        const tipX = bx + (p.lean + sway) * h, tipY = ground - h;
        const cx = bx + (p.lean + sway) * h * 0.15, cy = ground - h * 0.55;
        const hl = hover === p.rank;

        if (p.rank === 1) {   // champion glow
          const rg = ctx.createRadialGradient(tipX, tipY, 0, tipX, tipY, 70);
          rg.addColorStop(0, 'rgba(255,211,107,0.35)'); rg.addColorStop(1, 'rgba(255,211,107,0)');
          ctx.fillStyle = rg; ctx.beginPath(); ctx.arc(tipX, tipY, 70, 0, TAU); ctx.fill();
        }
        // stem
        ctx.strokeStyle = hl ? C.lime : rgba(C.mint, 0.9);
        ctx.lineWidth = 2 + p.h * 3; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(bx, ground); ctx.quadraticCurveTo(cx, cy, tipX, tipY); ctx.stroke();
        // leaves along the stem
        for (let k = 0; k < p.leaves; k++) {
          const u = (k + 1) / (p.leaves + 1);
          if (u > g) break;
          const lx = (1 - u) * (1 - u) * bx + 2 * (1 - u) * u * cx + u * u * tipX;
          const ly = (1 - u) * (1 - u) * ground + 2 * (1 - u) * u * cy + u * u * tipY;
          const side = k % 2 ? 1 : -1;
          const s = (6 + p.h * 8) * (1 - u * 0.4);
          ctx.save(); ctx.translate(lx, ly); ctx.rotate(side * (0.9 + Math.sin(t * 0.002 + k + p.ph) * 0.12) - Math.PI / 2 + sway);
          ctx.fillStyle = k % 3 === 0 ? rgba(C.lime, 0.9) : rgba('#5fc77f', 0.85);
          ctx.beginPath(); ctx.ellipse(0, -s * 0.9, s * 0.42, s, 0, 0, TAU); ctx.fill();
          ctx.restore();
        }
        // flowers = certificates reached
        if (g > 0.95) p.flowers.forEach((col, k) => {
          const fr = 5 + k * 1.6;
          const fx = tipX + (k ? Math.cos(k * 2.4) * 10 : 0), fy = tipY - (k ? Math.sin(k * 2.4) * 8 + 4 : 0);
          ctx.fillStyle = col;
          for (let a = 0; a < 5; a++) {
            const aa = a / 5 * TAU + t * 0.0004 * (k % 2 ? -1 : 1);
            ctx.beginPath(); ctx.ellipse(fx + Math.cos(aa) * fr * 0.8, fy + Math.sin(aa) * fr * 0.8, fr * 0.55, fr * 0.35, aa, 0, TAU); ctx.fill();
          }
          ctx.fillStyle = '#ffe9a6'; ctx.beginPath(); ctx.arc(fx, fy, fr * 0.35, 0, TAU); ctx.fill();
        });
        // labels
        if (p.rank <= 3 || hl || order.length <= 8) {
          ctx.textAlign = 'center';
          ctx.font = `600 12px ${DISPLAY}`; ctx.fillStyle = hl ? C.lime : C.ink;
          const nm = p.name.length > 12 ? p.name.slice(0, 11) + '…' : p.name;
          ctx.fillText(nm, bx, ground + 20, slot - 4);
          ctx.font = `500 11px Inter, system-ui, sans-serif`; ctx.fillStyle = C.muted;
          ctx.fillText(p.points + ' pts', bx, ground + 34);
        }
        if (p.rank <= 3) {
          ctx.font = `700 11px ${DISPLAY}`; ctx.fillStyle = ['#ffd36b', '#d9e2ea', '#e8a15c'][p.rank - 1];
          ctx.fillText('#' + p.rank, tipX, tipY - 16 - p.flowers.length * 3);
        }
      });
      return true;
    }

    cv.addEventListener('pointermove', e => {
      const r = cv.getBoundingClientRect(), x = e.clientX - r.left;
      let best = -1, bd = 40;
      plants.forEach(p => { if (p.x != null && Math.abs(p.x - x) < bd) { bd = Math.abs(p.x - x); best = p.rank; } });
      hover = best;
      if (RM) draw(0);
    });
    cv.addEventListener('pointerleave', () => { hover = -1; if (RM) draw(0); });
    if (RM) window.addEventListener('resize', () => draw(0));
    else addJob(t => { if (visible(cv)) draw(t); return true; });
    return { update };
  }

  // =================================================================
  // 5. GROWING TREE  -  sign-in hero (more points = more leaves)
  // =================================================================
  function makeTree(cv) {
    let seed = 7, branches = [], tips = [], start = performance.now(), points = 0, falling = [];

    function build() {
      const R = rng(seed);
      branches = []; tips = [];
      (function grow(parent, ang, len, depth) {
        const b = { parent, ang, len, depth, w: Math.max(0.8, 9 * Math.pow(0.68, depth)), ph: R() * TAU };
        branches.push(b);
        if (depth >= 8) { tips.push(b); return; }
        const kids = depth < 2 ? 2 : (R() < 0.3 ? 3 : 2);
        for (let k = 0; k < kids; k++) {
          const spread = 0.35 + R() * 0.35;
          grow(b, ang + (k - (kids - 1) / 2) * spread * 1.2 + (R() - 0.5) * 0.25, len * (0.7 + R() * 0.12), depth + 1);
        }
      })(null, -Math.PI / 2, 1, 0);
      tips.forEach(tp => { tp.leafCol = [C.lime, C.mint, '#5fc77f', '#9be15d'][(R() * 4) | 0]; tp.leafR = R(); });
      start = performance.now();
    }
    build();

    function draw(t) {
      const f = fitCanvas(cv), ctx = f.ctx, W = f.w, H = f.h;
      ctx.clearRect(0, 0, W, H);
      // sky
      const sky = ctx.createLinearGradient(0, 0, 0, H);
      sky.addColorStop(0, '#0d3a2c'); sky.addColorStop(0.6, '#0a2219'); sky.addColorStop(1, '#07140f');
      ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);
      const sunX = W * 0.78, sunY = H * 0.2;
      const sg = ctx.createRadialGradient(sunX, sunY, 0, sunX, sunY, H * 0.35);
      sg.addColorStop(0, 'rgba(198,243,91,0.35)'); sg.addColorStop(1, 'rgba(198,243,91,0)');
      ctx.fillStyle = sg; ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = 'rgba(230,255,170,0.85)'; ctx.beginPath(); ctx.arc(sunX, sunY, 16, 0, TAU); ctx.fill();

      const ground = H * 0.62;
      ctx.fillStyle = 'rgba(30,138,90,0.35)';
      ctx.beginPath(); ctx.moveTo(0, H); ctx.lineTo(0, ground);
      ctx.quadraticCurveTo(W * 0.3, ground - 14, W * 0.55, ground + 4); ctx.quadraticCurveTo(W * 0.8, ground + 16, W, ground - 6);
      ctx.lineTo(W, H); ctx.fill();

      const growT = RM ? 1 : clamp((t - start) / 2600, 0, 1);
      const unit = Math.min(W, H) * 0.155;
      const leafShare = clamp(0.25 + points / 3000, 0.25, 1);     // more community points, fuller canopy
      const sway = RM ? 0 : 1;
      branches.forEach(b => {
        const p = b.parent;
        b.sx = p ? p.ex : W * 0.42; b.sy = p ? p.ey : ground + 6;
        const local = clamp(growT * 9 - b.depth, 0, 1);
        const a = b.ang + sway * Math.sin(t * 0.0011 + b.ph) * 0.02 * b.depth;
        b.ex = b.sx + Math.cos(a) * b.len * unit * local;
        b.ey = b.sy + Math.sin(a) * b.len * unit * local;
        if (local <= 0) return;
        ctx.strokeStyle = b.depth < 3 ? '#4a3a26' : rgba('#6b8f5a', 0.9);
        ctx.lineWidth = b.w; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(b.sx, b.sy); ctx.lineTo(b.ex, b.ey); ctx.stroke();
      });
      if (growT > 0.85) {
        const a = (growT - 0.85) / 0.15;
        tips.forEach(tp => {
          if (tp.leafR > leafShare) return;
          ctx.fillStyle = rgba(tp.leafCol, 0.85 * a);
          ctx.beginPath(); ctx.arc(tp.ex, tp.ey, 3.4 + tp.leafR * 3, 0, TAU); ctx.fill();
        });
        if (!RM && Math.random() < 0.06) {
          const tp = tips[(Math.random() * tips.length) | 0];
          falling.push({ x: tp.ex, y: tp.ey, vx: 0.3 + Math.random() * 0.6, vy: 0.4 + Math.random() * 0.5, r: Math.random() * TAU, c: tp.leafCol, age: 0 });
        }
      }
      for (let i = falling.length - 1; i >= 0; i--) {
        const l = falling[i]; l.age++; l.x += l.vx + Math.sin(l.age * 0.05) * 0.8; l.y += l.vy; l.r += 0.05;
        if (l.y > H || l.age > 600) { falling.splice(i, 1); continue; }
        ctx.save(); ctx.translate(l.x, l.y); ctx.rotate(l.r); ctx.fillStyle = rgba(l.c, 0.7);
        ctx.beginPath(); ctx.ellipse(0, 0, 4, 2, 0, 0, TAU); ctx.fill(); ctx.restore();
      }
      return true;
    }
    cv.addEventListener('click', () => { seed = (Math.random() * 1e9) | 0; build(); if (RM) draw(0); });
    if (RM) { draw(0); window.addEventListener('resize', () => draw(0)); }
    else addJob(t => { if (visible(cv)) draw(t); return true; });
    return { setPoints(n) { points = Number(n) || 0; if (RM) draw(0); } };
  }

  // =================================================================
  window.EcoCanvas = {
    reducedMotion: RM,
    field(opts) { if (!field) field = makeField(opts); return field; },
    ripples() { makeRipples(); },
    ripple(x, y, o) { getOverlay().ring(x, y, o); },
    burst(x, y, text, color) { getOverlay().burst(x, y, text, color); },
    bins: makeBins,
    forest: makeForest,
    tree: makeTree,
    setTheme(name) { if (field) field.setTheme(name); }
  };
})();

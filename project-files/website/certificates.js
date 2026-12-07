// --- MY CERTIFICATES (Rewards page) ---
// 1. Finds the card in /users (by UID or name) and reads its points fresh from Firebase.
// 2. Cross-checks that balance against the station's activity log (/logs "reward" entries).
// 3. Lists every tier in CERT_TIERS; each earned one downloads as a locked PDF.
//
// The PDF is "flattened": the whole certificate is drawn on a canvas and embedded as ONE
// image, so there is no text to select, copy or edit. On top of that the PDF is encrypted
// with a random owner password and only the "print" permission, so PDF readers block
// editing, copying and page extraction. Nobody knows the owner password (it is thrown away).
//
// Needs (from the main page): database, currentLeaderboardData, CERT_TIERS, POINTS_PER_ITEM,
// esc(), normalizeUid(). jsPDF is loaded from vendor/ only when the first PDF is made.
(function () {
  const form = document.getElementById('mcForm');
  const input = document.getElementById('mcQuery');
  const out = document.getElementById('mcResult');
  let selectedUid = null;   // the card being shown; re-rendered live when /users changes
  let logCheck = null;      // cross-check result for selectedUid

  // ---------- finding the card ----------
  function findMatches(q) {
    const users = currentLeaderboardData;
    const uid = normalizeUid(q);
    const lower = q.toLowerCase().replace(/\s+/g, ' ');
    let hit = users.filter(u => (uid && u.uid === uid) || u.uid.toLowerCase() === lower);
    if (hit.length) return hit;
    hit = users.filter(u => u.name.toLowerCase() === lower);
    if (hit.length) return hit;
    return users.filter(u => u.name.toLowerCase().includes(lower));
  }

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const q = input.value.trim();
    if (!q) return showMsg('Please enter your card UID or name.', true);
    if (!currentLeaderboardData.length) return showMsg('Still loading cards from the database. Try again in a moment.', true);
    const matches = findMatches(q);
    if (!matches.length) return showMsg(`No registered card matches "${esc(q)}". Check the UID printed on the station's LCD.`, true);
    if (matches.length > 1) {
      out.innerHTML = `<p class="mc-msg">More than one card matches. Pick yours:</p><div class="mc-picks">${
        matches.slice(0, 12).map(u => `<button type="button" data-uid="${esc(u.uid)}">${esc(u.name)} · ${esc(u.uid)}</button>`).join('')}</div>`;
      out.querySelectorAll('[data-uid]').forEach(b => b.addEventListener('click', () => select(b.dataset.uid)));
      return;
    }
    select(matches[0].uid);
  });

  function showMsg(html, isError) {
    selectedUid = null;
    out.innerHTML = `<p class="mc-msg${isError ? ' error' : ''}">${isError ? '<i class="fa-solid fa-circle-xmark" aria-hidden="true"></i> ' : ''}${html}</p>`;
  }

  async function select(uid) {
    selectedUid = uid;
    logCheck = null;
    out.innerHTML = '<p class="mc-msg"><i class="fa-solid fa-spinner fa-spin" aria-hidden="true"></i> Checking your points in the database…</p>';
    try {
      // Fresh reads, not the cached leaderboard: the card itself and the whole activity log.
      const [userSnap, logSnap] = await Promise.all([
        database.ref('users/' + uid).once('value'),
        database.ref('logs').once('value').catch(() => null)
      ]);
      if (selectedUid !== uid) return;
      const u = userSnap.val();
      if (!u) return showMsg('That card is no longer registered.', true);
      logCheck = crossCheck(u.name || '', Number(u.points) || 0, logSnap ? logSnap.val() : undefined);
    } catch (err) {
      if (selectedUid !== uid) return;
      return showMsg('Could not read the database: ' + esc(err && err.message), true);
    }
    render();
  }

  // Sum every reward the station (and the Authority Portal) logged for this name.
  //   ESP32:  "<name> earned +10 pts (WET waste)"
  //   Portal: "<name> adjusted +25 points (manual)"
  function crossCheck(name, dbPoints, logs) {
    const r = { available: logs !== undefined, earned: 0, manual: 0, items: 0, byType: {} };
    if (!r.available) return r;
    const earnedRe = /^ earned \+(\d+) pts \((\w+) waste\)/;
    const manualRe = /^ adjusted ([+-]?\d+) points/;
    Object.values(logs || {}).forEach(l => {
      if (!l || l.type !== 'reward' || typeof l.text !== 'string' || !l.text.startsWith(name)) return;
      const rest = l.text.slice(name.length);
      let m;
      if ((m = earnedRe.exec(rest))) {
        r.earned += +m[1]; r.items += 1;
        const t = m[2].toUpperCase(); r.byType[t] = (r.byType[t] || 0) + 1;
      } else if ((m = manualRe.exec(rest))) {
        r.manual += +m[1];
      }
    });
    r.logTotal = r.earned + r.manual;
    r.diff = dbPoints - r.logTotal;
    return r;
  }

  // ---------- rendering ----------
  function render() {
    const idx = currentLeaderboardData.findIndex(u => u.uid === selectedUid);
    if (idx === -1) return showMsg('That card is no longer registered.', true);
    const user = currentLeaderboardData[idx];
    const earned = CERT_TIERS.filter(t => user.points >= t.pts);
    const next = CERT_TIERS.find(t => user.points < t.pts);
    const c = logCheck || { available: false };

    let state = 'warn', head = 'Activity log unavailable', body = 'Your certificates use the points saved on your card in the database.';
    if (c.available) {
      // logCheck was computed against the fresh read; recompute against the live balance.
      c.diff = user.points - c.logTotal;
      if (c.diff === 0) { state = 'ok'; head = 'Points verified'; body = 'Your database balance matches every reward in the station’s activity log.'; }
      else if (c.diff > 0) { head = 'Partly verified'; body = `${c.diff} of your points are older than the saved activity log (the log may have been cleared). Your certificates use the database balance.`; }
      else { head = 'Balance lower than the log'; body = `The log shows ${-c.diff} more points than your card holds, so an administrator probably corrected it. Your certificates use the database balance.`; }
    }
    const types = c.available ? Object.entries(c.byType).map(([k, v]) => `${v} ${k.toLowerCase()}`).join(', ') : '';

    out.innerHTML = `
      <div class="mc-profile">
        <article class="user-card">
          <div class="uc-head">
            <div class="uc-avatar" aria-hidden="true">${esc((user.name.trim()[0] || '?').toUpperCase())}</div>
            <div style="min-width:0;"><div class="uc-name">${esc(user.name)}</div><div class="uc-uid">${esc(user.uid)}</div></div>
            <span class="uc-rank">#${idx + 1}</span>
          </div>
          <div class="uc-pts">${user.points} <span>pts</span></div>
          <div class="uc-meta">
            <span><i class="fa-solid fa-certificate" aria-hidden="true"></i> ${earned.length} of ${CERT_TIERS.length} certificates</span>
            <span>${next ? `${next.pts - user.points} pts to ${esc(next.name.replace(' Certificate', ''))}` : 'All certificates earned'}</span>
          </div>
        </article>
        <div class="mc-check ${state}" role="status">
          <h3><i class="fa-solid ${state === 'ok' ? 'fa-circle-check' : 'fa-circle-exclamation'}" aria-hidden="true"></i> ${head}</h3>
          <dl>
            <dt>Database balance</dt><dd>${user.points} pts</dd>
            ${c.available ? `<dt>Station rewards in log</dt><dd>${c.earned} pts${c.items ? ` · ${c.items} item${c.items > 1 ? 's' : ''}` : ''}</dd>
            ${types ? `<dt>Waste sorted</dt><dd>${esc(types)}</dd>` : ''}
            ${c.manual ? `<dt>Manual adjustments</dt><dd>${c.manual > 0 ? '+' : ''}${c.manual} pts</dd>` : ''}` : ''}
          </dl>
          <p>${body}</p>
        </div>
      </div>
      <div class="cert-grid">
        ${CERT_TIERS.map(t => {
          const got = user.points >= t.pts;
          return `<div class="cert-card ${got ? 'earned' : 'locked'}">
            <div class="cc-face" style="background:${t.bg}"><i class="fa-solid ${t.icon}" aria-hidden="true"></i>
              <div><div class="cc-name">${esc(t.name)}</div><div class="cc-pts">${t.pts} PTS</div></div></div>
            <div class="cc-status"><i class="fa-solid ${got ? 'fa-circle-check' : 'fa-lock'}" aria-hidden="true"></i>
              ${got ? 'Earned' : `Locked · ${t.pts - user.points} pts to go`}</div>
            ${got ? `<button type="button" class="cert-dl" data-tier="${t.id}"><i class="fa-solid fa-file-pdf" aria-hidden="true"></i> Download PDF</button>` : ''}
          </div>`;
        }).join('')}
      </div>
      <p class="mc-note"><i class="fa-solid fa-lock" aria-hidden="true"></i> Each PDF is a single flattened image with print-only permissions, so it can be printed but not edited or copied. Every certificate carries a certificate number made from the card UID and tier.</p>`;

    out.querySelectorAll('.cert-dl').forEach(b => b.addEventListener('click', () => download(user, CERT_TIERS.find(t => t.id === b.dataset.tier), b)));
  }

  // Live: the ESP32 adds points while the page is open.
  window.onUsersUpdated = () => { if (selectedUid && logCheck) render(); };

  // ---------- certificate image ----------
  async function certNumber(uid, tier) {
    const data = new TextEncoder().encode(`smart-eco-station|${uid}|${tier.id}`);
    const hex = [...new Uint8Array(await crypto.subtle.digest('SHA-256', data))].map(b => b.toString(16).padStart(2, '0')).join('').toUpperCase();
    return `SES-${String(tier.pts).padStart(4, '0')}-${hex.slice(0, 4)}-${hex.slice(4, 8)}`;
  }

  function fitText(ctx, text, maxW, size, weight, family) {
    let s = size;
    do { ctx.font = `${weight} ${s}px ${family}`; s -= 2; } while (ctx.measureText(text).width > maxW && s > 20);
  }

  async function drawCertificate(user, tier) {
    const W = 3508, H = 2480; // A4 landscape at 300 dpi
    const F = "Inter, 'Segoe UI', Arial, sans-serif";
    await Promise.all(['300', '400', '600', '700', '800'].map(w => document.fonts.load(`${w} 40px Inter`).catch(() => {})));
    const cv = document.createElement('canvas');
    cv.width = W; cv.height = H;
    const ctx = cv.getContext('2d');
    const accent = tier.color, dark = '#0f172a', muted = '#475569';

    // paper
    ctx.fillStyle = '#fbfdf9'; ctx.fillRect(0, 0, W, H);
    const glow = ctx.createRadialGradient(W * 0.15, 0, 0, W * 0.15, 0, W * 0.7);
    glow.addColorStop(0, accent + '22'); glow.addColorStop(1, '#ffffff00');
    ctx.fillStyle = glow; ctx.fillRect(0, 0, W, H);

    // security pattern: faint repeated text across the page (makes edits in an image editor obvious)
    ctx.save();
    ctx.translate(W / 2, H / 2); ctx.rotate(-Math.PI / 9);
    ctx.font = `600 34px ${F}`; ctx.fillStyle = accent + '0e';
    const pat = `SMART ECO STATION · ${user.uid} · `;
    const pw = ctx.measureText(pat).width;
    for (let y = -H; y < H; y += 92) for (let x = -W - (y % 300); x < W; x += pw) ctx.fillText(pat, x, y);
    ctx.restore();

    // borders
    ctx.strokeStyle = accent; ctx.lineWidth = 28; ctx.strokeRect(70, 70, W - 140, H - 140);
    ctx.strokeStyle = '#10b981'; ctx.lineWidth = 6; ctx.strokeRect(130, 130, W - 260, H - 260);
    // corner leaves
    [[130, 130, 0], [W - 130, 130, 1], [W - 130, H - 130, 2], [130, H - 130, 3]].forEach(([x, y, k]) => {
      ctx.save(); ctx.translate(x, y); ctx.rotate(k * Math.PI / 2);
      ctx.fillStyle = '#10b981';
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(150, 10, 170, 170); ctx.quadraticCurveTo(10, 150, 0, 0); ctx.fill();
      ctx.strokeStyle = '#fbfdf9'; ctx.lineWidth = 6; ctx.beginPath(); ctx.moveTo(10, 10); ctx.lineTo(150, 150); ctx.stroke();
      ctx.restore();
    });

    ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
    const cx = W / 2;
    ctx.fillStyle = '#047857'; ctx.font = `700 64px ${F}`;
    ctx.fillText('SMART ECO STATION', cx, 400);
    ctx.fillStyle = muted; ctx.font = `600 46px ${F}`;
    ctx.fillText('C E R T I F I C A T E   O F   A C H I E V E M E N T', cx, 500);

    ctx.fillStyle = accent; fitText(ctx, tier.name, W - 700, 150, 800, F);
    ctx.fillText(tier.name, cx, 700);

    ctx.fillStyle = muted; ctx.font = `400 60px ${F}`;
    ctx.fillText('This certifies that', cx, 880);

    ctx.fillStyle = dark; fitText(ctx, user.name, W - 900, 190, 700, F);
    ctx.fillText(user.name, cx, 1100);
    ctx.strokeStyle = '#10b981'; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(cx - 900, 1160); ctx.lineTo(cx + 900, 1160); ctx.stroke();
    ctx.fillStyle = muted; ctx.font = `500 46px ui-monospace, Consolas, monospace`;
    ctx.fillText(`RFID card ${user.uid}`, cx, 1240);

    ctx.fillStyle = '#1e293b'; ctx.font = `400 62px ${F}`;
    ctx.fillText(`has earned ${user.points} eco-points by sorting waste correctly at the Smart Eco Station,`, cx, 1400);
    ctx.fillText(`reaching the ${tier.pts}-point milestone (about ${Math.floor(tier.pts / POINTS_PER_ITEM)} items kept out of mixed waste).`, cx, 1490);

    // seal
    const sx = cx, sy = 1820, R = 210;
    ctx.save(); ctx.translate(sx, sy);
    ctx.fillStyle = accent;
    ctx.beginPath();
    for (let i = 0; i < 48; i++) { const a = i * Math.PI / 24, r = i % 2 ? R : R * 0.9; ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#fbfdf9'; ctx.lineWidth = 8; ctx.beginPath(); ctx.arc(0, 0, R * 0.72, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = '#fbfdf9'; ctx.font = `800 110px ${F}`; ctx.textBaseline = 'middle';
    ctx.fillText(String(tier.pts), 0, -10);
    ctx.font = `700 40px ${F}`; ctx.fillText('POINTS', 0, 80);
    ctx.restore(); ctx.textBaseline = 'alphabetic';

    // footer: date, signature line, certificate number
    const no = await certNumber(user.uid, tier);
    const date = new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' });
    const col = (x, value, label) => {
      ctx.fillStyle = dark; ctx.font = `600 54px ${F}`; ctx.fillText(value, x, 1900);
      ctx.strokeStyle = '#94a3b8'; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(x - 420, 1950); ctx.lineTo(x + 420, 1950); ctx.stroke();
      ctx.fillStyle = muted; ctx.font = `500 42px ${F}`; ctx.fillText(label, x, 2020);
    };
    col(820, date, 'Date issued');
    col(W - 820, 'Smart Eco Station', 'Station authority');
    ctx.fillStyle = '#64748b'; ctx.font = `500 38px ${F}`;
    ctx.fillText(`Certificate no. ${no}  ·  verified against the Smart Eco Station database  ·  10 points = 1 item sorted`, cx, 2250);
    return { canvas: cv, no };
  }

  // ---------- PDF ----------
  let jsPdfLoading = null;
  function loadJsPdf() {
    if (window.jspdf) return Promise.resolve();
    return jsPdfLoading || (jsPdfLoading = new Promise((ok, fail) => {
      const s = document.createElement('script');
      s.src = 'vendor/jspdf.umd.min.js';
      s.onload = ok; s.onerror = () => { jsPdfLoading = null; fail(new Error('Could not load the PDF maker.')); };
      document.head.appendChild(s);
    }));
  }

  function randomPassword() {
    return [...crypto.getRandomValues(new Uint8Array(24))].map(b => b.toString(16).padStart(2, '0')).join('');
  }

  async function download(user, tier, btn) {
    const label = btn.innerHTML;
    btn.disabled = true;
    btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin" aria-hidden="true"></i> Preparing…';
    try {
      // Re-check eligibility against the database at the moment of download.
      const snap = await database.ref('users/' + user.uid + '/points').once('value');
      const points = Number(snap.val()) || 0;
      if (points < tier.pts) throw new Error(`The database shows ${points} points, below ${tier.pts}.`);
      const live = { ...user, points };

      await loadJsPdf();
      const { canvas, no } = await drawCertificate(live, tier);
      const img = canvas.toDataURL('image/jpeg', 0.9);
      const pdf = new window.jspdf.jsPDF({
        orientation: 'landscape', unit: 'mm', format: 'a4', compress: true,
        encryption: { userPassword: '', ownerPassword: randomPassword(), userPermissions: ['print'] }
      });
      pdf.addImage(img, 'JPEG', 0, 0, 297, 210);
      pdf.setProperties({ title: `${tier.name} - ${live.name}`, subject: `Certificate no. ${no}`, author: 'Smart Eco Station', creator: 'Smart Eco Station' });
      const safeName = live.name.replace(/[^\w-]+/g, '_').replace(/^_+|_+$/g, '') || 'card';
      pdf.save(`${tier.name.replace(/\s+/g, '_')}_${safeName}.pdf`);
    } catch (err) {
      alertBox(btn, err && err.message);
    } finally {
      btn.disabled = false;
      btn.innerHTML = label;
    }
  }

  function alertBox(btn, msg) {
    const p = document.createElement('p');
    p.className = 'mc-msg error';
    p.setAttribute('role', 'alert');
    p.innerHTML = `<i class="fa-solid fa-circle-xmark" aria-hidden="true"></i> ${esc(msg || 'Could not make the PDF.')}`;
    btn.insertAdjacentElement('afterend', p);
    setTimeout(() => p.remove(), 6000);
  }
})();

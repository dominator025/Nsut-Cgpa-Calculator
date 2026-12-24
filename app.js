(function () {
  'use strict';

  const {
    GRADES,
    getGradeInfo,
    gradeFromNS,
    evaluateCourse,
    formatNum,
  } = window.NSUTGrading;

  const STORAGE_KEY = 'nsut_approx_calc_v6';
  const THEME_FLAG = 'nsut_doomsday_theme_v1';
  const GAUGE_CIRCUMFERENCE = 2 * Math.PI * 66; // r = 66 -> 414.69

  // Doomsday red-to-orange palette for the NS scale & grade badges
  const DOOM_GRADE_PALETTE = {
    F:    { color: '#ff2e43', bg: 'rgba(139, 0, 24, 0.24)' },
    D:    { color: '#ff4757', bg: 'rgba(176, 0, 32, 0.22)' },
    C:    { color: '#ff5e3a', bg: 'rgba(214, 26, 36, 0.20)' },
    B:    { color: '#ff7043', bg: 'rgba(230, 57, 31, 0.20)' },
    'B+': { color: '#ff8a3d', bg: 'rgba(242, 92, 5, 0.20)' },
    A:    { color: '#ffa233', bg: 'rgba(255, 120, 0, 0.20)' },
    'A+': { color: '#ffbc38', bg: 'rgba(255, 152, 0, 0.20)' },
    O:    { color: '#ffd166', bg: 'rgba(255, 183, 3, 0.20)' },
  };

  const GRADE_MID_NS = {
    F: -1.8,
    D: -1.25,
    C: -0.75,
    B: -0.25,
    'B+': 0.25,
    A: 0.75,
    'A+': 1.3,
    O: 1.75,
  };

  function doomColor(grade) {
    return DOOM_GRADE_PALETTE[grade] || getGradeInfo(grade);
  }

  function uid() {
    return 'sub_' + Math.random().toString(36).slice(2, 9);
  }

  function loadState() {
    let loaded = null;
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const p = JSON.parse(raw);
        if (Array.isArray(p.subjects)) loaded = p;
      }
    } catch {}

    if (loaded) {
      return {
        subjects: loaded.subjects,
      };
    }

    return {
      subjects: [{ id: uid(), name: 'Subject 1', credits: 4, classStrength: 60, marks: '', avg: '' }],
    };
  }

  let state = loadState();
  let lastAddedId = null;

  // Track last displayed numbers for smooth HUD counter animation
  const animState = { sgpa: 0, pct: 0, subs: 0, cr: 0 };
  const animFrames = {};

  function save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {}
  }

  function esc(str) {
    return String(str ?? '')
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;')
      .replaceAll("'", '&#39;');
  }

  function animateValue(key, el, target, formatter, fallback = '—') {
    if (animFrames[key]) {
      cancelAnimationFrame(animFrames[key]);
      delete animFrames[key];
    }
    if (target === null || !Number.isFinite(target)) {
      el.textContent = fallback;
      animState[key] = 0;
      return;
    }
    const start = Number.isFinite(animState[key]) ? animState[key] : 0;
    const delta = target - start;
    if (Math.abs(delta) < 0.005) {
      animState[key] = target;
      el.textContent = formatter(target);
      return;
    }
    const duration = 360;
    const t0 = performance.now();
    const tick = (now) => {
      const p = Math.min(1, (now - t0) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      const cur = start + delta * eased;
      el.textContent = formatter(cur);
      if (p < 1) {
        animFrames[key] = requestAnimationFrame(tick);
      } else {
        animState[key] = target;
        el.textContent = formatter(target);
        delete animFrames[key];
      }
    };
    animFrames[key] = requestAnimationFrame(tick);
  }

  /**
   * Realistic SD estimate (0-100 exam) when only Class Average is entered.
   */
  function getAssumedSD(avg) {
    const m = Math.max(0, Math.min(100, Number(avg)));
    if (!Number.isFinite(m)) return 12;
    const room = Math.min(m, 100 - m);
    return Number(Math.min(15, Math.max(5, room / 2.5)).toFixed(1));
  }

  function evalSubject(s) {
    const hasMarks = s.marks !== '' && s.marks !== null && Number.isFinite(Number(s.marks));
    const cs = Number(s.classStrength);
    const isAbs = Number.isFinite(cs) && cs > 0 && cs <= 30;
    const hasAvg = s.avg !== '' && s.avg !== null && Number.isFinite(Number(s.avg));

    if (!hasMarks || (!isAbs && !hasAvg)) {
      return { ready: false, isAbs };
    }

    const usedSd = isAbs ? 0 : getAssumedSD(Number(s.avg));
    // Section 9.4 moderation is permanently active per NSUT Ordinance
    const res = evaluateCourse(
      {
        mode: 'auto',
        marks: Number(s.marks),
        mean: isAbs ? 0 : Number(s.avg),
        sd: usedSd,
        classStrength: cs > 0 ? cs : 60,
        credits: Number(s.credits) || 0,
      },
      { applyModeration: true }
    );
    return { ready: true, isAbs, usedSd, ...res };
  }

  function updateBanner() {
    let totalCr = 0;
    let totalPts = 0;
    let readyCount = 0;

    for (const s of state.subjects) {
      const r = evalSubject(s);
      if (!r.ready) continue;
      readyCount += 1;
      totalCr += r.countedCredits;
      totalPts += r.creditPoints;
    }

    const sgpa = totalCr > 0 ? totalPts / totalCr : null;
    animateValue('sgpa', document.getElementById('out-sgpa'), sgpa, (v) => formatNum(v, 2), '—');
    animateValue('pct', document.getElementById('chip-pct'), sgpa !== null ? sgpa * 10 : null, (v) => `${formatNum(v, 1)}%`, '—%');
    animateValue('subs', document.getElementById('chip-subs'), readyCount, (v) => `${Math.round(v)}`, '0');
    animateValue('cr', document.getElementById('chip-cr'), totalCr, (v) => {
      const rounded = Math.round(v * 2) / 2;
      return rounded % 1 === 0 ? `${rounded}` : rounded.toFixed(1);
    }, '0');

    const ring = document.getElementById('gauge-ring');
    const ratio = sgpa !== null ? Math.max(0, Math.min(1, sgpa / 10)) : 0;
    ring.style.strokeDashoffset = (GAUGE_CIRCUMFERENCE * (1 - ratio)).toFixed(2);
  }

  function nsHtml(r) {
    if (!r.ready) return `<span class="muted">—</span>`;
    if (r.effectiveMode === 'absolute') {
      return `<span class="mode-hint">TBL 5 · ≤30</span>`;
    }
    const cls = r.ns > 0 ? 'pos' : r.ns < 0 ? 'neg' : '';
    const arrow = r.ns > 0 ? '<span class="ns-arrow">▲</span>' : r.ns < 0 ? '<span class="ns-arrow">▼</span>' : '';
    return `<span class="ns-chip ${cls}">${arrow}~${r.ns > 0 ? '+' : ''}${formatNum(r.ns, 2)}</span><span class="sub-tag">est. σ=${r.usedSd}</span>`;
  }

  function gradeHtml(r) {
    if (!r.ready) return `<span class="muted" style="font-size:12px;">Enter marks &amp; avg</span>`;
    const pal = doomColor(r.grade);
    const mod = r.rulesTriggered.length
      ? `<span class="mod-tag ${r.rulesTriggered[0].type}">${esc(r.rulesTriggered[0].code)}</span>`
      : '';
    return `
      <div class="grade-wrap">
        <span class="grade-badge" style="color:${pal.color};background:${pal.bg}">${esc(r.grade)}</span>
        <span class="gp-text">${r.gp} GP</span>
      </div>
      ${mod}
    `;
  }

  function renderTable() {
    const tbody = document.getElementById('tbody');
    if (state.subjects.length === 0) {
      tbody.innerHTML = `<tr><td colspan="8" class="empty">No active subjects detected. Click <strong>Add Subject</strong> to begin monitoring.</td></tr>`;
      updateBanner();
      return;
    }

    tbody.innerHTML = state.subjects
      .map((s) => {
        const r = evalSubject(s);
        const cls = s.id === lastAddedId ? 'row-enter' : '';
        return `
          <tr data-id="${s.id}" class="${cls}">
            <td class="cell-name" data-label="Subject"><input class="in" type="text" data-f="name" value="${esc(s.name)}" placeholder="Subject name" /></td>
            <td class="cell-field" data-label="Credits"><input class="in num" type="number" inputmode="decimal" data-f="credits" min="0" max="12" step="0.5" value="${esc(s.credits)}" placeholder="4" /></td>
            <td class="cell-field" data-label="Strength"><input class="in num" type="number" inputmode="numeric" data-f="classStrength" min="1" max="500" step="1" value="${esc(s.classStrength)}" placeholder="60" /></td>
            <td class="cell-field" data-label="Marks /100"><input class="in num" type="number" inputmode="decimal" data-f="marks" min="0" max="100" step="0.5" value="${esc(s.marks)}" placeholder="0–100" /></td>
            <td class="cell-field" data-label="Class Avg /100"><input class="in num" type="number" inputmode="decimal" data-f="avg" min="0" max="100" step="0.5" value="${r.isAbs ? '' : esc(s.avg)}" ${r.isAbs ? 'disabled placeholder="—"' : 'placeholder="0–100"'} /></td>
            <td class="col-ns cell-ns" data-label="Est. NS">${nsHtml(r)}</td>
            <td class="col-grade cell-grade" data-label="Approx. Grade">${gradeHtml(r)}</td>
            <td class="col-del cell-del"><button class="del-btn" data-del="1" title="Remove subject" aria-label="Remove subject">×</button></td>
          </tr>
        `;
      })
      .join('');

    lastAddedId = null;
    updateBanner();
  }

  function updateRow(id) {
    const s = state.subjects.find((x) => x.id === id);
    const tr = document.querySelector(`#tbody tr[data-id="${id}"]`);
    if (!s || !tr) return renderTable();
    const r = evalSubject(s);

    const avgEl = tr.querySelector('input[data-f="avg"]');
    avgEl.disabled = r.isAbs;
    if (r.isAbs) {
      avgEl.value = '';
      avgEl.placeholder = '—';
    } else {
      if (document.activeElement !== avgEl) avgEl.value = s.avg;
      avgEl.placeholder = '0–100';
    }

    tr.children[5].innerHTML = nsHtml(r);
    tr.children[6].innerHTML = gradeHtml(r);
    updateBanner();
  }

  function renderQuickNS() {
    const inputEl = document.getElementById('quick-ns-input');
    const sliderEl = document.getElementById('quick-ns-slider');
    const raw = Number(inputEl.value);
    const { ns, grade, gp } = gradeFromNS(raw);
    const pal = doomColor(grade);

    if (Number.isFinite(raw)) {
      sliderEl.value = Math.max(-2.2, Math.min(2.2, raw));
    }

    const meaning = !Number.isFinite(ns)
      ? 'Enter a valid Normalized Score'
      : ns > 0
        ? 'Above class average'
        : ns < 0
          ? 'Below class average'
          : 'At class average';
    document.getElementById('quick-meaning').textContent = meaning;

    document.getElementById('quick-result').innerHTML = Number.isFinite(ns)
      ? `<span class="grade-badge" style="color:${pal.color};background:${pal.bg};font-size:15px;height:34px;padding:0 13px;">${grade}</span><span class="mono" style="font-weight:700;font-size:14px;">${gp} GP</span>`
      : '';

    const ordered = [...GRADES].reverse();
    document.getElementById('ns-scale').innerHTML = ordered
      .map((g) => {
        const gpPal = doomColor(g.grade);
        const active = Number.isFinite(ns) && g.grade === grade;
        return `
          <button type="button" class="scale-seg ${active ? 'active' : ''}" data-pick-grade="${g.grade}" style="color:${active ? gpPal.color : ''};background:${active ? gpPal.bg : ''}">
            <span class="sg">${g.grade} · ${g.gp}</span>
            <span class="sr">${g.nsRange}</span>
          </button>
        `;
      })
      .join('');
  }

  function renderRules() {
    document.getElementById('rules-t4').innerHTML = GRADES.map((g) => {
      const pal = doomColor(g.grade);
      return `<tr><td class="mono">${g.nsRange}</td><td><span class="grade-badge" style="color:${pal.color};background:${pal.bg};height:24px;">${g.grade}</span></td><td class="mono"><b>${g.gp}</b></td></tr>`;
    }).join('');
    document.getElementById('rules-t5').innerHTML = GRADES.map((g) => {
      const pal = doomColor(g.grade);
      return `<tr><td class="mono">${g.absRange}</td><td><span class="grade-badge" style="color:${pal.color};background:${pal.bg};height:24px;">${g.grade}</span></td><td class="mono"><b>${g.gp}</b></td></tr>`;
    }).join('');
  }

  function lockDoomsdayTheme() {
    document.documentElement.setAttribute('data-theme', 'dark');
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) metaTheme.setAttribute('content', '#050505');
  }

  // ==================== DOCTOR DOOM REMASTERED ANIMATION ENGINE ====================
  // Recreates the uploaded ZIP's parallax depth, dual-layer drifting particles
  // with mouse repel, and smooth cursor glow + energy trail behind the HUD.
  function initEmbers() {
    const canvas = document.getElementById('ember-canvas');
    const bgWrap = document.querySelector('.bg-doom-wrap');
    if (!canvas || !canvas.getContext) return;
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const ctx = canvas.getContext('2d');
    const isTouch = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
    let w = 0;
    let h = 0;
    let rafId = null;

    // Smooth mouse state (matches ZIP depth.smooth = 0.12)
    const mouse = { x: -9999, y: -9999, tx: 0, ty: 0, sx: 0, sy: 0, active: false };
    const trail = [];

    function resize() {
      w = canvas.width = window.innerWidth;
      h = canvas.height = window.innerHeight;
    }

    // Layer 1: ambient dust (#3ddc84 Doctor Doom mist + faint crimson)
    // Layer 2: wind-drifted interactive sparks (mouse repel, radius ~160px)
    const dustCount = window.innerWidth < 640 ? 22 : 44;
    const sparkCount = window.innerWidth < 640 ? 18 : 38;

    const dust = Array.from({ length: dustCount }, () => ({
      x: Math.random() * window.innerWidth,
      y: Math.random() * window.innerHeight,
      r: 0.9 + Math.random() * 1.8,
      vx: (Math.random() - 0.5) * 0.25,
      vy: (Math.random() - 0.5) * 0.2,
      alpha: 0.18 + Math.random() * 0.42,
      rgb: Math.random() > 0.28 ? '61,220,132' : '255,30,66',
      phase: Math.random() * Math.PI * 2,
    }));

    const sparks = Array.from({ length: sparkCount }, () => ({
      x: Math.random() * window.innerWidth,
      y: Math.random() * window.innerHeight,
      r: 1.0 + Math.random() * 2.1,
      vx: 0.35 + Math.random() * 0.65,
      vy: -(0.35 + Math.random() * 0.75),
      ox: 0,
      oy: 0,
      alpha: 0.28 + Math.random() * 0.55,
      rgb: Math.random() > 0.42 ? '30,255,0' : '255,48,64',
      phase: Math.random() * Math.PI * 2,
    }));

    if (!isTouch) {
      window.addEventListener('pointermove', (e) => {
        mouse.x = e.clientX;
        mouse.y = e.clientY;
        mouse.tx = (e.clientX / Math.max(1, w) - 0.5) * 2;
        mouse.ty = (e.clientY / Math.max(1, h) - 0.5) * 2;
        mouse.active = true;
        trail.push({ x: e.clientX, y: e.clientY, life: 1 });
        if (trail.length > 22) trail.shift();
      }, { passive: true });
      window.addEventListener('pointerleave', () => {
        mouse.active = false;
      }, { passive: true });
    }

    function drawParticle(p, a, glowScale) {
      const grad = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r * glowScale);
      grad.addColorStop(0, `rgba(${p.rgb}, ${a.toFixed(3)})`);
      grad.addColorStop(1, `rgba(${p.rgb}, 0)`);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r * glowScale, 0, Math.PI * 2);
      ctx.fill();
    }

    function draw(time) {
      ctx.clearRect(0, 0, w, h);

      // Smooth mouse parallax on Doctor Doom 4K background
      if (bgWrap && !isTouch) {
        mouse.sx += (mouse.tx - mouse.sx) * 0.08;
        mouse.sy += (mouse.ty - mouse.sy) * 0.08;
        bgWrap.style.transform = `translate3d(${(-mouse.sx * 18).toFixed(2)}px, ${(-mouse.sy * 12).toFixed(2)}px, 0)`;
      }

      // Layer 1: Ambient Doctor Doom mist dust
      for (const p of dust) {
        p.x += p.vx + Math.sin(time * 0.0005 + p.phase) * 0.14;
        p.y += p.vy + Math.cos(time * 0.0004 + p.phase) * 0.12;
        if (p.x < -12) p.x = w + 12;
        if (p.x > w + 12) p.x = -12;
        if (p.y < -12) p.y = h + 12;
        if (p.y > h + 12) p.y = -12;
        const a = p.alpha * (0.68 + 0.32 * Math.sin(time * 0.0018 + p.phase));
        drawParticle(p, a, 3.2);
      }

      // Layer 2: Drifting sparks with mouse repel physics (R = 160px)
      const repelR = 160;
      for (const p of sparks) {
        p.x += p.vx + p.ox;
        p.y += p.vy + p.oy;
        p.ox *= 0.92;
        p.oy *= 0.92;

        if (mouse.active) {
          const dx = p.x - mouse.x;
          const dy = p.y - mouse.y;
          const distSq = dx * dx + dy * dy;
          if (distSq > 1 && distSq < repelR * repelR) {
            const dist = Math.sqrt(distSq);
            const force = (1 - dist / repelR) * 1.15;
            p.ox += (dx / dist) * force;
            p.oy += (dy / dist) * force;
          }
        }

        if (p.y < -14) { p.y = h + 14; p.x = Math.random() * w; }
        if (p.x > w + 14) { p.x = -14; p.y = Math.random() * h; }
        if (p.x < -14) { p.x = w + 14; }

        const a = p.alpha * (0.7 + 0.3 * Math.sin(time * 0.0024 + p.phase));
        drawParticle(p, a, 3.8);
      }

      // Cursor glow + flowing ribbon trail (desktop only)
      if (!isTouch && mouse.active) {
        const glow = ctx.createRadialGradient(mouse.x, mouse.y, 0, mouse.x, mouse.y, 108);
        glow.addColorStop(0, 'rgba(61, 220, 132, 0.20)');
        glow.addColorStop(0.55, 'rgba(61, 220, 132, 0.06)');
        glow.addColorStop(1, 'rgba(61, 220, 132, 0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(mouse.x, mouse.y, 108, 0, Math.PI * 2);
        ctx.fill();
      }

      if (trail.length > 1) {
        ctx.lineCap = 'round';
        for (let i = 1; i < trail.length; i += 1) {
          const prev = trail[i - 1];
          const cur = trail[i];
          cur.life -= 0.045;
          if (cur.life <= 0) continue;
          ctx.strokeStyle = `rgba(68, 202, 77, ${(cur.life * 0.24).toFixed(3)})`;
          ctx.lineWidth = cur.life * 9;
          ctx.beginPath();
          ctx.moveTo(prev.x, prev.y);
          ctx.lineTo(cur.x, cur.y);
          ctx.stroke();
        }
        while (trail.length && trail[0].life <= 0) trail.shift();
      }

      rafId = requestAnimationFrame(draw);
    }

    resize();
    window.addEventListener('resize', resize, { passive: true });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && rafId) {
        cancelAnimationFrame(rafId);
        rafId = null;
      } else if (!document.hidden && !rafId) {
        rafId = requestAnimationFrame(draw);
      }
    });
    rafId = requestAnimationFrame(draw);
  }

  // ==================== COMPULSORY AVENGERS THEME AUDIO ====================
  function initAudio() {
    const audio = document.getElementById('doom-audio');
    if (!audio) return;
    const AUDIO_START_SEC = 3.5; // Skip leading 3.5s silence so music hits immediately
    audio.volume = 0.6;

    let unlocked = false;
    let initialSeekDone = false;
    const gestureEvents = ['pointerdown', 'mousedown', 'touchstart', 'keydown', 'click', 'wheel'];

    function seekToAudibleStart() {
      if (initialSeekDone) return;
      try {
        if (audio.readyState >= 1 && audio.currentTime < AUDIO_START_SEC) {
          audio.currentTime = AUDIO_START_SEC;
          initialSeekDone = true;
        }
      } catch {}
    }

    audio.addEventListener('loadedmetadata', seekToAudibleStart, { once: true });

    function isPageActive() {
      return !document.hidden && document.hasFocus();
    }

    function removeUnlockListeners() {
      for (const ev of gestureEvents) {
        window.removeEventListener(ev, unlockAudio, true);
      }
    }

    async function playIfActive() {
      if (!isPageActive()) return false;
      seekToAudibleStart();
      try {
        audio.muted = false;
        audio.volume = 0.6;
        if (audio.paused) await audio.play();
        unlocked = true;
        removeUnlockListeners();
        return true;
      } catch {
        return false;
      }
    }

    async function unlockAudio() {
      if (!isPageActive()) return;
      await playIfActive();
    }

    function pauseAudio() {
      if (!audio.paused) audio.pause();
    }

    // Pause immediately when switching tabs, minimizing, or switching to another app
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        pauseAudio();
      } else if (document.hasFocus()) {
        playIfActive();
      }
    });
    window.addEventListener('blur', pauseAudio);
    window.addEventListener('pagehide', pauseAudio);
    window.addEventListener('focus', () => {
      if (!document.hidden) playIfActive();
    });

    // Initial playback on load (only if page is active/focused)
    (async () => {
      const ok = await playIfActive();
      if (!ok) {
        for (const ev of gestureEvents) {
          window.addEventListener(ev, unlockAudio, { capture: true, passive: true });
        }
      }
    })();
  }

  // ==================== BOOT OVERLAY ====================
  function runBoot() {
    const overlay = document.getElementById('boot-overlay');
    if (!overlay) return;
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      overlay.remove();
      return;
    }
    setTimeout(() => {
      overlay.classList.add('done');
      setTimeout(() => overlay.remove(), 500);
    }, 820);
  }

  // ==================== EVENTS ====================
  document.getElementById('btn-rules').addEventListener('click', (e) => {
    const drawer = document.getElementById('rules-drawer');
    const open = drawer.hidden;
    drawer.hidden = !open;
    e.currentTarget.setAttribute('aria-expanded', open ? 'true' : 'false');
  });

  document.getElementById('btn-add').addEventListener('click', () => {
    const s = {
      id: uid(),
      name: `Subject ${state.subjects.length + 1}`,
      credits: 4,
      classStrength: 60,
      marks: '',
      avg: '',
    };
    state.subjects.push(s);
    lastAddedId = s.id;
    save();
    renderTable();
    const input = document.querySelector(`#tbody tr[data-id="${s.id}"] input[data-f="name"]`);
    if (input) input.focus();
  });

  document.getElementById('btn-clear').addEventListener('click', () => {
    const s = { id: uid(), name: 'Subject 1', credits: 4, classStrength: 60, marks: '', avg: '' };
    state.subjects = [s];
    lastAddedId = s.id;
    save();
    renderTable();
  });

  const tbody = document.getElementById('tbody');
  tbody.addEventListener('input', (e) => {
    const tr = e.target.closest('tr[data-id]');
    const f = e.target.dataset.f;
    if (!tr || !f) return;
    const s = state.subjects.find((x) => x.id === tr.dataset.id);
    if (!s) return;
    s[f] = e.target.value;
    save();
    if (f !== 'name') updateRow(s.id);
  });

  tbody.addEventListener('click', (e) => {
    const del = e.target.closest('[data-del]');
    if (!del) return;
    const tr = e.target.closest('tr[data-id]');
    if (!tr) return;
    const id = tr.dataset.id;
    tr.classList.add('row-exit');
    setTimeout(() => {
      state.subjects = state.subjects.filter((x) => x.id !== id);
      save();
      renderTable();
    }, 200);
  });

  document.getElementById('quick-ns-input').addEventListener('input', renderQuickNS);
  document.getElementById('quick-ns-slider').addEventListener('input', (e) => {
    document.getElementById('quick-ns-input').value = Number(e.target.value).toFixed(2);
    renderQuickNS();
  });
  document.getElementById('ns-scale').addEventListener('click', (e) => {
    const seg = e.target.closest('[data-pick-grade]');
    if (!seg) return;
    const val = GRADE_MID_NS[seg.dataset.pickGrade];
    if (val !== undefined) {
      document.getElementById('quick-ns-input').value = val.toFixed(2);
      renderQuickNS();
    }
  });

  // Boot
  lockDoomsdayTheme();
  renderRules();
  renderTable();
  renderQuickNS();
  initEmbers();
  initAudio();
  runBoot();
})();

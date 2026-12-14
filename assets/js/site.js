(() => {
  const root = document.documentElement;
  root.classList.add('js');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const outCubic = t => 1 - Math.pow(1 - t, 3);
  const inOut = t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const inQuad = t => t * t;

  /* ---------- checkout ---------- */
  const cfg = window.LIVRO_CHECKOUT || {};
  let pending = false;
  document.querySelectorAll('[data-checkout]').forEach(a => {
    const c = cfg[a.dataset.checkout] || {};
    if (c.url) { a.href = c.url; a.rel = 'noopener'; }
    else { pending = true; a.removeAttribute('href'); a.setAttribute('role', 'link'); a.setAttribute('aria-disabled', 'true'); }
    const price = document.querySelector(`[data-price="${a.dataset.checkout}"]`);
    if (price && c.preco) { price.textContent = c.preco; price.hidden = false; }
  });
  const note = document.querySelector('[data-pending]');
  if (note) note.hidden = !pending;

  /* ---------- os 3 pilares ---------- */
  const perf = document.querySelector('.perf');
  if (perf) {
    const tabs = [...perf.querySelectorAll('[role="tab"]')];
    const panels = [...perf.querySelectorAll('[role="tabpanel"]')];
    const segs = [...perf.querySelectorAll('.seg')];
    const cap = perf.querySelector('b[data-cap]');
    const capLabel = perf.querySelector('span[data-cap-label]');
    const select = (k, focus) => {
      perf.dataset.k = k;
      tabs.forEach(t => {
        const on = t.dataset.k === k;
        t.setAttribute('aria-selected', on);
        t.tabIndex = on ? 0 : -1;
        if (on && focus) t.focus();
      });
      panels.forEach(p => {
        p.hidden = p.dataset.k !== k;
        if (!p.hidden && cap) { cap.textContent = p.dataset.cap; if (capLabel) capLabel.textContent = p.dataset.capLabel; }
      });
      segs.forEach(s => s.classList.toggle('is-on', s.dataset.k === k));
    };
    tabs.forEach((t, i) => {
      t.addEventListener('click', () => select(t.dataset.k));
      t.addEventListener('keydown', e => {
        const d = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
        let n = d ? (i + d + tabs.length) % tabs.length : e.key === 'Home' ? 0 : e.key === 'End' ? tabs.length - 1 : -1;
        if (n < 0) return;
        e.preventDefault();
        select(tabs[n].dataset.k, true);
      });
    });
    segs.forEach(s => s.addEventListener('click', () => select(s.dataset.k)));
    select(tabs[0].dataset.k);
  }

  /* ---------- frases: pausa fora da tela ---------- */
  const ticker = document.querySelector('.ticker');
  if (ticker && 'IntersectionObserver' in window) {
    new IntersectionObserver(([e]) => ticker.classList.toggle('is-off', !e.isIntersecting)).observe(ticker);
  }

  /* ---------- o livro que cai ---------- */
  const canvas = document.querySelector('.book-canvas');
  const heroA = document.querySelector('[data-book-anchor="hero"]');
  const buyA = document.querySelector('[data-book-anchor="buy"]');
  const fall = document.querySelector('.fall');
  const words = document.querySelector('.fall__words');
  const lead = document.querySelector('.fall__lead');
  if (reduce || !canvas || !heroA || !buyA || !fall || !canvas.getContext || !window.createImageBitmap) return;

  const ctx = canvas.getContext('2d');
  const N = 180, RATIO = 752 / 960;
  const F_SCENE_END = 146;                       // capa já voltando para a frente: a cena solta e ele segue para a compra
  const small = innerWidth < 700 || (navigator.connection && navigator.connection.saveData);
  const STEP = navigator.connection && navigator.connection.saveData ? 2 : 1;
  const LO_DIR = `assets/frames/${small ? 'sm' : 'lo'}/`;
  const HI_DIR = `assets/frames/${small ? 'md' : 'hd'}/`;
  const HI_MAX = small ? 12 : 18;                // quadros nítidos mantidos decodificados
  const name = i => String(i).padStart(3, '0') + '.webp';

  // Duas camadas: quadros leves, todos decodificados (movimento sempre fluido),
  // e quadros nítidos decodificados só em volta do quadro atual.
  const lo = new Array(N);
  const hiBlob = new Array(N);
  const hi = new Map();
  const decoding = new Set();
  let dirty = true, vw = 0, vh = 0, dpr = 1, wordsH = 0, sy = scrollY, last = 0, cur = 0, snap = 1, hiA = 0, hiF = 0;
  const buf = document.createElement('canvas'), bctx = buf.getContext('2d');

  const grab = url => fetch(url).then(r => (r.ok ? r.blob() : Promise.reject(r.status)));
  const loadLo = i => grab(LO_DIR + name(i)).then(createImageBitmap).then(b => { lo[i] = b; dirty = true; }).catch(() => {});
  const loadHi = i => grab(HI_DIR + name(i)).then(b => { hiBlob[i] = b; if (Math.abs(i - cur) < 3) dirty = true; }).catch(() => {});
  const pool = async (list, job, n) => { for (let i = 0; i < list.length; i += n) await Promise.all(list.slice(i, i + n).map(job)); };
  const order = [];
  for (const step of [12, 4, 2, 1]) if (step >= STEP) for (let i = 0; i < N; i += step) if (!order.includes(i)) order.push(i);
  if (!order.includes(N - 1)) order.push(N - 1);

  loadLo(0).then(async () => {
    root.classList.add('book-live');
    measure();
    loadHi(0);                                    // a capa parada fica nítida primeiro
    await pool(order, loadLo, 8);
    await pool([N - 1, ...order], loadHi, 4);
  });

  const nearestLo = f => {
    for (let d = 0; d < N; d++) {
      if (lo[f - d]) return lo[f - d];
      if (lo[f + d]) return lo[f + d];
    }
    return null;
  };
  const wantHi = i => {
    if (i < 0 || i >= N || !hiBlob[i] || hi.has(i) || decoding.has(i) || decoding.size >= 4) return;
    decoding.add(i);
    createImageBitmap(hiBlob[i]).then(b => {
      decoding.delete(i);
      hi.set(i, b);
      while (hi.size > HI_MAX) {                  // solta o quadro mais distante do atual
        let far = -1, dist = -1;
        for (const k of hi.keys()) { const d = Math.abs(k - cur); if (d > dist) { dist = d; far = k; } }
        hi.get(far).close(); hi.delete(far);
      }
      dirty = true;
    }).catch(() => decoding.delete(i));
  };

  function measure() {
    vw = innerWidth; vh = innerHeight; dpr = Math.min(devicePixelRatio || 1, vw < 700 ? 3 : 2);
    canvas.width = Math.round(vw * dpr); canvas.height = Math.round(vh * dpr);
    wordsH = words ? words.scrollHeight : 0;
    dirty = true;
  }
  addEventListener('resize', measure);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(measure);

  const fit = r => {                              // quadro inteiro dentro da âncora
    const h = Math.min(r.height, r.width / RATIO), w = h * RATIO;
    return { x: r.left + (r.width - w) / 2, y: r.top + (r.height - h) / 2, w, h };
  };

  // "lag" é quanto o scroll suavizado ainda está atrás do scroll real:
  // o progresso da animação segue o suavizado, as âncoras seguem a página.
  function state(lag) {
    const fr = fall.getBoundingClientRect();
    const frTop = fr.top + lag;
    const hr = fit(heroA.getBoundingClientRect());
    const sceneH = Math.min(vh * 0.8, vw * 1.16);
    const centre = { w: sceneH * RATIO, h: sceneH, x: (vw - sceneH * RATIO) / 2, y: (vh - sceneH) / 2 };

    // 1. da abertura até o centro da cena
    if (frTop > 0) {
      const total = fr.top + scrollY;
      const t = inOut(clamp(sy / total));
      return {
        f: t * 10,
        x: lerp(hr.x, centre.x, t), y: lerp(hr.y, centre.y, t),
        w: lerp(hr.w, centre.w, t), h: lerp(hr.h, centre.h, t), p: 0
      };
    }
    // 2. a queda: o livro gira no centro, as palavras sobem
    const p = clamp(-frTop / (fr.height - vh));
    if (p < 1) {
      return {
        f: 10 + p * (F_SCENE_END - 10),
        x: centre.x + Math.sin(p * Math.PI * 2) * vw * 0.035,
        y: centre.y + Math.sin(p * Math.PI * 3) * vh * 0.02,
        w: centre.w, h: centre.h, p
      };
    }
    // 3. o pouso: do centro da cena direto para a compra, sempre por cima da página
    const br = fit(buyA.getBoundingClientRect());
    const sceneEnd = fr.bottom + scrollY - vh;               // scroll em que a cena solta
    const landAt = Math.max(sceneEnd + vh * 0.55, br.y + scrollY - vh * 0.2);
    const q = clamp((sy - sceneEnd) / (landAt - sceneEnd));
    const e = inOut(q);
    if (q >= 1 && (br.y > vh || br.y + br.h < 0)) return { p: 1, hidden: true };
    return {
      f: F_SCENE_END + e * (N - 1 - F_SCENE_END),
      x: lerp(centre.x, br.x, e), y: lerp(centre.y, br.y, e),
      w: lerp(centre.w, br.w, e), h: lerp(centre.h, br.h, e),
      p: 1, land: q
    };
  }

  function draw(now) {
    requestAnimationFrame(draw);
    const dt = Math.min(64, now - last || 16); last = now;
    const gap = scrollY - sy;
    if (Math.abs(gap) > 0.4) { sy += gap * (1 - Math.exp(-dt / 130)); dirty = true; }
    else if (gap !== 0) { sy = scrollY; dirty = true; }
    const was = snap;
    snap = clamp(snap + (Math.abs(gap) > 1.5 ? -dt / 120 : dt / 260));
    if (snap !== was) dirty = true;
    if (!dirty) return;
    dirty = false;

    const lag = scrollY - sy;
    const s = state(lag);
    if (words) {
      const y = -s.p * (wordsH - vh * 0.6);
      words.style.transform = `translate3d(0,${y.toFixed(1)}px,0)`;
      if (lead) lead.style.opacity = (1 - clamp((s.p - 0.05) / 0.08)).toFixed(3);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, vw, vh);
    if (s.hidden) return;

    // Quadro fracionário: em movimento, mistura dois quadros vizinhos (o giro fica contínuo);
    // parado, encaixa no quadro inteiro mais próximo e troca para a versão nítida.
    const fz = clamp(s.f, 0, N - 1);
    let fr = Math.round(fz);
    if (STEP > 1 && fr !== N - 1) fr -= fr % STEP;
    const dirn = fr >= cur ? 1 : -1;
    cur = fr;
    if (Math.abs(lag) < 320) { wantHi(fr); for (let k = 1; k <= 3; k++) wantHi(fr + dirn * STEP * k); wantHi(fr - dirn * STEP); }

    const shown = lerp(fz, fr, inOut(snap));
    const base = Math.min(Math.floor(shown / STEP) * STEP, N - 1);
    const next = Math.min(base + STEP, N - 1);
    const t = next > base ? (shown - base) / (next - base) : 0;
    const a = lo[base], b = lo[next];
    let im = a || nearestLo(fr);
    if (!im) return;
    if (a && b && t > 0.01 && t < 0.99) {
      if (buf.width !== a.width || buf.height !== a.height) { buf.width = a.width; buf.height = a.height; }
      else bctx.clearRect(0, 0, buf.width, buf.height);
      bctx.globalCompositeOperation = 'source-over'; bctx.globalAlpha = 1 - t; bctx.drawImage(a, 0, 0);
      bctx.globalCompositeOperation = 'lighter'; bctx.globalAlpha = t; bctx.drawImage(b, 0, 0, a.width, a.height);
      im = buf;
    } else if (b && t >= 0.99) im = b;

    const sharp = hi.get(fr);
    if (snap >= 1 && sharp) { hiF = fr; hiA = Math.min(1, hiA + dt / 180); }
    else hiA = Math.max(0, hiA - dt / 90);
    if ((snap > 0 && snap < 1) || (hiA > 0 && hiA < 1)) dirty = true;
    ctx.imageSmoothingQuality = 'high';

    if (s.land !== undefined) {
      const a = Math.pow(s.land, 4) * 0.3;        // sombra de contato ao pousar
      const cx = s.x + s.w * 0.47, cy = s.y + s.h * 0.935, rx = s.w * 0.36, ry = s.h * 0.03;
      ctx.save();
      ctx.translate(cx, cy); ctx.scale(1, ry / rx);
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
      g.addColorStop(0, `rgba(37,16,27,${a})`); g.addColorStop(1, 'rgba(37,16,27,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, rx, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
    ctx.drawImage(im, s.x, s.y, s.w, s.h);
    const top = hiA > 0 && hi.get(hiF);
    if (top) { ctx.globalAlpha = hiA; ctx.drawImage(top, s.x, s.y, s.w, s.h); ctx.globalAlpha = 1; }
  }
  requestAnimationFrame(draw);
})();

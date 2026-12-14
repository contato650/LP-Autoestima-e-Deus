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

  /* ---------- títulos: o contorno se desenha e a letra enche de baixo para cima ---------- */
  // Versão sem framework do efeito "stroke draw type": cada letra é um <text> de SVG posto
  // exatamente sobre a letra real do título, que continua na página (transparente) para
  // leitores de tela, busca e quebra de linha.
  const bezier = (x1, y1, x2, y2) => {
    const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx, cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
    return x => {
      if (x <= 0) return 0; if (x >= 1) return 1;
      let t = x;
      for (let i = 0; i < 6; i++) { const e = ((ax * t + bx) * t + cx) * t - x, d = (3 * ax * t + 2 * bx) * t + cx; if (Math.abs(e) < 1e-5 || !d) break; t -= e / d; }
      return ((ay * t + by) * t + cy) * t;
    };
  };
  const drawEase = bezier(0.55, 0.06, 0.35, 1), fillEase = bezier(0.3, 0, 0.2, 1);
  const NS = 'http://www.w3.org/2000/svg';
  const svgEl = (tag, attrs, parent) => { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); if (parent) parent.appendChild(e); return e; };
  let titleUid = 0;

  function strokeTitle(h) {
    const DROPS = 3, SAMPLES = 9, D = 1.1, DELAY = 0.1;
    const id = ++titleUid;
    const ink = getComputedStyle(h).color;
    const accent = h.closest('.perf, .doctors, .foot') ? '#dcc083' : '#9c7718';
    const s = { clock: 0, started: false, hoverOn: false, running: false, last: 0 };
    let L = null, builtW = 0;

    function build() {
      const old = h.querySelector('svg.sdt'); if (old) old.remove();
      const cs = getComputedStyle(h), FS = parseFloat(cs.fontSize), box = h.getBoundingClientRect();
      if (!box.width) return;
      builtW = box.width;
      const mctx = document.createElement('canvas').getContext('2d');
      mctx.font = `${cs.fontWeight} ${FS}px ${cs.fontFamily}`;
      const asc = mctx.measureText('H').fontBoundingBoxAscent || FS * 0.9;
      const upper = cs.textTransform === 'uppercase';
      const letters = [], range = document.createRange(), walk = document.createTreeWalker(h, NodeFilter.SHOW_TEXT);
      for (let node; (node = walk.nextNode());) {
        const txt = node.nodeValue;
        for (let i = 0; i < txt.length; i++) {
          if (!txt[i].trim()) continue;
          range.setStart(node, i); range.setEnd(node, i + 1);
          const r = range.getClientRects()[0]; if (!r || !r.width) continue;
          const w = r.width;
          letters.push({ ch: upper ? txt[i].toUpperCase() : txt[i], x: r.left - box.left, left: r.left - box.left, right: r.right - box.left,
            base: Math.round((r.top - box.top + asc) * 10) / 10, dash: Math.min(FS * 9, 2.4 * w + FS * 1.05) });
        }
      }
      const n = letters.length; if (!n) return;
      const ST = Math.min(0.05, 1.4 / n);
      const sw = Math.max(1, FS * 0.014), pad = FS * 0.4;
      const svg = svgEl('svg', { class: 'sdt', 'aria-hidden': 'true', focusable: 'false', viewBox: `0 0 ${box.width.toFixed(2)} ${box.height.toFixed(2)}`, width: box.width, height: box.height });
      const tp = { 'font-size': FS, 'font-family': cs.fontFamily, 'font-weight': cs.fontWeight, y: 0 };
      const defs = svgEl('defs', {}, svg);
      const region = { filterUnits: 'userSpaceOnUse', x: -pad, y: -pad, width: box.width + pad * 2, height: box.height + pad * 2 + FS, 'color-interpolation-filters': 'sRGB' };
      const goo = svgEl('filter', { id: `sdt-goo-${id}`, ...region }, defs);
      svgEl('feGaussianBlur', { in: 'SourceGraphic', stdDeviation: FS * 0.032, result: 'b' }, goo);
      svgEl('feColorMatrix', { in: 'b', type: 'matrix', values: '1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 22 -9', result: 'g' }, goo);
      svgEl('feGaussianBlur', { in: 'g', stdDeviation: FS * 0.008 }, goo);
      const glow = svgEl('filter', { id: `sdt-glow-${id}`, ...region }, defs);
      svgEl('feGaussianBlur', { in: 'SourceGraphic', stdDeviation: FS * 0.03, result: 'halo' }, glow);
      const merge = svgEl('feMerge', {}, glow);
      svgEl('feMergeNode', { in: 'halo' }, merge); svgEl('feMergeNode', { in: 'halo' }, merge); svgEl('feMergeNode', { in: 'SourceGraphic' }, merge);

      // uma máscara por linha: a superfície de uma linha não pode revelar a de baixo
      const lines = new Map();
      letters.forEach((l, i) => { if (!lines.has(l.base)) lines.set(l.base, []); lines.get(l.base).push(i); });
      const fills = [], rand = (a => () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; })(n * 7919 + id);
      let li = 0;
      for (const [base, idx] of lines) {
        const mid = `sdt-mask-${id}-${li++}`;
        const mask = svgEl('mask', { id: mid, maskUnits: 'userSpaceOnUse', x: -pad, y: base - FS * 1.5, width: box.width + pad * 2, height: FS * 2.6 }, defs);
        const mg = svgEl('g', { filter: `url(#sdt-goo-${id})`, fill: '#fff' }, mask);
        const fg = svgEl('g', { mask: `url(#${mid})`, fill: ink }, svg);
        fills.push({ g: fg, mid, idx });
        for (const i of idx) {
          const l = letters[i];
          l.top = base - FS * 0.98; l.bottom = base + FS * 0.04;
          l.surface = svgEl('path', {}, mg);
          l.drops = [];
          const w = l.right - l.left;
          for (let d = 0; d < DROPS; d++) {
            const drop = { x: l.left + w * (0.2 + 0.6 * ((d + 0.5) / DROPS)) + (rand() - 0.5) * w * 0.15, r: FS * (0.035 + rand() * 0.035), k: 55 + rand() * 110, off: FS * (0.02 + rand() * 0.04), y: 1e4, v: 0 };
            drop.el = svgEl('circle', { cx: drop.x.toFixed(2), cy: base + FS, r: drop.r.toFixed(2) }, mg);
            l.drops.push(drop);
          }
          svgEl('text', { ...tp, x: l.x.toFixed(2), y: base }, fg).textContent = l.ch;
        }
      }
      const sg = svgEl('g', { fill: 'none', stroke: ink, 'stroke-width': sw.toFixed(2), 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }, svg);
      const tg = svgEl('g', { fill: 'none', stroke: accent, 'stroke-width': (sw * 2.4).toFixed(2), 'stroke-linecap': 'round', filter: `url(#sdt-glow-${id})` }, svg);
      letters.forEach(l => {
        l.stroke = svgEl('text', { ...tp, x: l.x.toFixed(2), y: l.base }, sg); l.stroke.textContent = l.ch;
        l.tip = svgEl('text', { ...tp, x: l.x.toFixed(2), y: l.base }, tg); l.tip.textContent = l.ch;
        l.drain = 0; l.hoverAt = 0; l.sy = 0;
      });
      h.appendChild(svg);
      h.classList.add('is-sdt');
      L = { letters, fills, n, ST, FS, tip: FS * 0.07, total: DELAY + (n - 1) * ST + D * 0.58 + D * 0.85 };
      frame(0, true);
    }

    function frame(dt, settle) {
      if (!L) return false;
      const { letters, fills, n, ST, FS, tip } = L;
      if (s.started) s.clock += dt;
      const t = s.clock;
      let moving = s.started && t < L.total + 0.1;
      for (let i = 0; i < n; i++) {
        const l = letters[i], s0 = DELAY + i * ST;
        const p = s.started ? drawEase(clamp((t - s0) / D)) : 0;
        let lv = s.started ? fillEase(clamp((t - s0 - D * 0.58) / (D * 0.85))) : 0;
        const target = s.hoverOn && t >= l.hoverAt ? 1 : 0;
        const step = dt / (target > l.drain ? D * 0.85 : D * 0.6);
        l.drain = target > l.drain ? Math.min(target, l.drain + step) : Math.max(target, l.drain - step);
        if (l.drain !== target) moving = true;
        lv *= 1 - fillEase(l.drain);
        l.lv = lv;

        if (p >= 1) { l.stroke.style.strokeDasharray = 'none'; l.stroke.style.strokeDashoffset = '0'; }
        else { l.stroke.style.strokeDasharray = `${l.dash} ${l.dash}`; l.stroke.style.strokeDashoffset = (l.dash * (1 - p)).toFixed(2); }
        l.stroke.style.opacity = p <= 0 ? '0' : '1';
        l.tip.style.strokeDasharray = `${tip} ${FS * 18}`;
        l.tip.style.strokeDashoffset = (-(p * l.dash - tip)).toFixed(2);
        l.tip.style.opacity = (p > 0 && p < 1 ? Math.min(1, p * 12, (1 - p) * 6) : 0).toFixed(3);

        const lo = l.top - FS * 0.12, hi = l.bottom + FS * 0.16;
        const y = hi + (lo - hi) * lv, prev = l.sy || y;
        l.sy = y;
        const vel = dt > 0 ? (y - prev) / dt : 0;
        const amp = Math.min(FS * 0.035, Math.abs(vel) * 0.012) + (lv > 0 && lv < 1 ? FS * 0.008 : 0);
        const x0 = l.left - FS * 0.08, x1 = l.right + FS * 0.08, k1 = 11 / FS, k2 = 27 / FS;
        let d = `M${x0.toFixed(1)} ${(hi + FS).toFixed(1)}`;
        for (let k = 0; k <= SAMPLES; k++) {
          const x = x0 + ((x1 - x0) * k) / SAMPLES;
          d += `L${x.toFixed(1)} ${(y + amp * Math.sin(x * k1 + t * 7 + i * 1.7) + amp * 0.5 * Math.sin(x * k2 - t * 4.3)).toFixed(1)}`;
        }
        l.surface.setAttribute('d', d + `L${x1.toFixed(1)} ${(hi + FS).toFixed(1)}Z`);
        for (const drop of l.drops) {                 // gotas presas por mola: ficam para trás quando o nível desce
          const goal = y + drop.off + drop.r;
          if (settle || dt <= 0 || drop.y > 9e3) { drop.y = goal; drop.v = 0; }
          else for (let q = 0, hh = dt / 3; q < 3; q++) { drop.v += (-drop.k * (drop.y - goal) - 11 * drop.v) * hh; drop.y += drop.v * hh; }
          if (Math.abs(drop.v) > 0.5) moving = true;
          drop.el.setAttribute('cy', drop.y.toFixed(2));
        }
      }
      for (const f of fills) {                        // linha cheia e parada: dispensa a máscara e o filtro
        const full = f.idx.every(i => letters[i].lv >= 1 && letters[i].drops.every(dr => Math.abs(dr.v) < 0.5));
        f.g.setAttribute('mask', full ? 'none' : `url(#${f.mid})`);
      }
      return moving || s.hoverOn;
    }

    function tick(now) {
      const dt = Math.min(0.05, (now - s.last) / 1000 || 0.016); s.last = now;
      if (frame(dt, false)) requestAnimationFrame(tick); else s.running = false;
    }
    const wake = () => { if (!s.running) { s.running = true; s.last = performance.now(); requestAnimationFrame(tick); } };

    build();
    new IntersectionObserver(([e], io) => { if (e.isIntersecting) { io.disconnect(); s.started = true; wake(); } }, { threshold: 0.35 }).observe(h);
    if ('ResizeObserver' in window) new ResizeObserver(() => { if (Math.abs(h.getBoundingClientRect().width - builtW) > 0.5) { build(); wake(); } }).observe(h);
    h.addEventListener('pointerenter', e => {
      if (!L || !s.started || e.pointerType === 'touch') return;
      const b = h.getBoundingClientRect(), px = e.clientX - b.left, py = e.clientY - b.top;
      let best = 0, bd = Infinity;
      L.letters.forEach((l, i) => { const dd = Math.hypot((l.left + l.right) / 2 - px, l.base - L.FS * 0.4 - py); if (dd < bd) { bd = dd; best = i; } });
      s.hoverOn = true;
      L.letters.forEach((l, i) => { l.hoverAt = s.clock + Math.abs(i - best) * 0.03; });
      wake();
    });
    h.addEventListener('pointerleave', () => { s.hoverOn = false; wake(); });
  }
  if (!reduce && 'IntersectionObserver' in window && document.fonts && document.fonts.ready) {
    document.fonts.ready.then(() => document.querySelectorAll('h2.display').forEach(strokeTitle));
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

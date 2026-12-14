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
    const lite = matchMedia('(pointer: coarse)').matches;   // celular: sem filtros de desfoque, que pesam no scroll
    const DROPS = lite ? 0 : 3, SAMPLES = 9, D = 1.1, DELAY = 0.1;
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
      // linha de base medida na própria página (vale em qualquer navegador): uma caixa vazia no início do título
      const probe = document.createElement('span');
      probe.style.cssText = 'display:inline-block;width:0;height:0;vertical-align:baseline';
      h.insertBefore(probe, h.firstChild);
      const base0 = probe.getBoundingClientRect().bottom - box.top;
      probe.remove();
      let LH = parseFloat(cs.lineHeight); if (!(LH > 0)) LH = FS;
      let top0 = null;
      const upper = cs.textTransform === 'uppercase';
      const letters = [], range = document.createRange(), walk = document.createTreeWalker(h, NodeFilter.SHOW_TEXT);
      for (let node; (node = walk.nextNode());) {
        const txt = node.nodeValue;
        for (let i = 0; i < txt.length; i++) {
          if (!txt[i].trim()) continue;
          range.setStart(node, i); range.setEnd(node, i + 1);
          const r = range.getClientRects()[0]; if (!r || !r.width) continue;
          const w = r.width;
          if (top0 === null) top0 = r.top;
          letters.push({ ch: upper ? txt[i].toUpperCase() : txt[i], x: r.left - box.left, left: r.left - box.left, right: r.right - box.left,
            base: Math.round((base0 + Math.round((r.top - top0) / LH) * LH) * 10) / 10, dash: Math.min(FS * 9, 2.4 * w + FS * 1.05) });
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
        const mg = svgEl('g', lite ? { fill: '#fff' } : { filter: `url(#sdt-goo-${id})`, fill: '#fff' }, mask);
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
      const tg = svgEl('g', { fill: 'none', stroke: accent, 'stroke-width': (sw * 2.4).toFixed(2), 'stroke-linecap': 'round', ...(lite ? {} : { filter: `url(#sdt-glow-${id})` }) }, svg);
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
  // O canvas tem só o tamanho do livro e anda pela página com transform (trabalho do
  // compositor); o desenho só é refeito quando o quadro muda. Isso mantém o celular leve.
  let canvas = document.querySelector('.book-canvas');
  const heroA = document.querySelector('[data-book-anchor="hero"]');
  const buyA = document.querySelector('[data-book-anchor="buy"]');
  const fall = document.querySelector('.fall');
  const stage = document.querySelector('.fall__stage');
  const words = document.querySelector('.fall__words');
  const lead = document.querySelector('.fall__lead');
  if (reduce || !canvas || !heroA || !buyA || !fall || !stage || !canvas.getContext || !window.createImageBitmap) return;

  const B = { n: 180, ratio: 752 / 960, sceneEnd: 146, sceneVh: 0.8, sceneVw: 1.16, land: 0.55, shadow: [0.47, 0.935, 0.36, 0.03, '37,16,27'] };
  // O livro vem de um vídeo percorrido pelo scroll. Com ?livro=quadros na URL, ou se o vídeo
  // não puder ser usado, entram os quadros em imagem.
  let useVideo = !/[?&]livro=quadros\b/.test(location.search);
  let ctx = null, gl = null, video = null, vReady = false, vFresh = false, sought = -1, uShadow = null, uMix = null, shadowQ = 0, vNew = false, hiMix = 0, hiTexF = -1, hiReq = -1;
  const N = B.n, RATIO = B.ratio;
  const small = innerWidth < 700;
  const touch = matchMedia('(pointer: coarse)').matches;
  const STEP = navigator.connection && navigator.connection.saveData ? 2 : 1;
  const LO_DIR = `assets/frames/${small ? 'sm' : 'lo'}/`;
  const HI_DIR = `assets/frames/${small ? 'md' : 'hd'}/`;
  const HI_MAX = small ? 8 : 18;                 // quadros nítidos mantidos decodificados
  const TAU = touch ? 70 : 130;                  // suavização do scroll, em ms
  const name = i => String(i).padStart(3, '0') + '.webp';

  // Duas camadas: quadros leves, todos decodificados (movimento sempre fluido),
  // e quadros nítidos decodificados só em volta do quadro atual.
  const lo = new Array(N);
  const hiBlob = new Array(N);
  const hi = new Map();
  const decoding = new Set();
  let dirty = true, vw = 0, vh = 0, dpr = 1, CW = 1, CH = 1, wordsH = 0, centre = null;
  let sy = scrollY, last = 0, cur = 0, snap = 1, hiA = 0, hiF = 0, key = '', shown = false;

  const grab = url => fetch(url).then(r => (r.ok ? r.blob() : Promise.reject(r.status)));
  const loadLo = i => grab(LO_DIR + name(i)).then(createImageBitmap).then(b => { lo[i] = b; dirty = true; key = ''; }).catch(() => {});
  const loadHi = i => grab(HI_DIR + name(i)).then(b => { hiBlob[i] = b; if (Math.abs(i - cur) < 3) dirty = true; }).catch(() => {});
  const pool = async (list, job, n) => { for (let i = 0; i < list.length; i += n) await Promise.all(list.slice(i, i + n).map(job)); };
  const order = [];
  for (const step of [12, 4, 2, 1]) if (step >= STEP) for (let i = 0; i < N; i += step) if (!order.includes(i)) order.push(i);
  if (!order.includes(N - 1)) order.push(N - 1);

  // O vídeo traz a cor na metade esquerda e a transparência na direita (funciona também no
  // iPhone, que não aceita vídeo com canal alfa); um shader junta as duas no canvas.
  function initVideo() {
    gl = canvas.getContext('webgl', { premultipliedAlpha: true, antialias: false });
    if (!gl) return false;
    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
    const pr = gl.createProgram();
    gl.attachShader(pr, sh(gl.VERTEX_SHADER, 'attribute vec2 p;varying vec2 u;void main(){u=vec2(p.x*.5+.5,.5-p.y*.5);gl_Position=vec4(p,0.,1.);}'));
    gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, 'precision mediump float;uniform sampler2D t;uniform sampler2D t2;uniform float s;uniform float h;uniform vec4 e;uniform vec3 k;varying vec2 u;void main(){float x=clamp(u.x,.003,.997)*.5;vec3 c=texture2D(t,vec2(x,u.y)).rgb;float a=smoothstep(.03,.97,texture2D(t,vec2(x+.5,u.y)).r);vec4 b=mix(vec4(c*a,a),texture2D(t2,u),h);float d=s*clamp(1.-length((u-e.xy)/e.zw),0.,1.)*(1.-b.a);gl_FragColor=vec4(b.rgb+k*d,b.a+d);}'));
    gl.linkProgram(pr); gl.useProgram(pr);
    uShadow = gl.getUniformLocation(pr, 's');   // sombra de contato ao pousar, desenhada no próprio shader
    gl.uniform4f(gl.getUniformLocation(pr, 'e'), B.shadow[0], B.shadow[1], B.shadow[2], B.shadow[3]);
    gl.uniform3fv(gl.getUniformLocation(pr, 'k'), B.shadow[4].split(',').map(v => v / 255));
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(pr, 'p');
    gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    uMix = gl.getUniformLocation(pr, 'h');
    gl.uniform1i(gl.getUniformLocation(pr, 't'), 0); gl.uniform1i(gl.getUniformLocation(pr, 't2'), 1);
    for (const unit of [gl.TEXTURE1, gl.TEXTURE0]) {  // 1: imagem nítida do quadro parado; 0: vídeo
      gl.activeTexture(unit);
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      for (const [k, v] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
    }
    video = document.createElement('video');
    video.muted = true; video.playsInline = true; video.preload = 'auto';
    video.setAttribute('muted', ''); video.setAttribute('playsinline', '');
    const fresh = () => { vNew = true; vFresh = true; dirty = true; };
    video.addEventListener('seeked', fresh);
    video.addEventListener('loadeddata', () => { if (useVideo && !vReady) { vReady = true; root.classList.add('book-live'); measure(); fresh(); } });
    video.addEventListener('error', useFrames);
    setTimeout(() => { if (!vReady) useFrames(); }, 9000);
    grab(`assets/video/${small ? 'livro-sm' : 'livro'}.mp4`).then(b => {   // baixa inteiro antes: buscar um quadro fica imediato
      video.src = URL.createObjectURL(b); video.load();
      const pl = video.play(); if (pl) pl.then(() => video.pause()).catch(() => {});
    }).catch(useFrames);
    return true;
  }
  function videoFrame(fz, sh, dt) {
    const want = Math.round(fz), q = Math.round(sh * 300);
    if (q !== shadowQ) { shadowQ = q; vFresh = true; }
    if (vReady && want !== sought && !video.seeking) { sought = want; video.currentTime = (want + 0.5) / 30; }
    // Parado: a imagem nítida do quadro entra por cima do vídeo, que é mais leve e menos definido.
    const still = snap >= 1 && sought === want && !video.seeking;
    if (!still) hiReq = -1;
    else if (hiTexF !== want && hiReq !== want) {
      hiReq = want;
      grab(HI_DIR + name(want))
        .then(bl => createImageBitmap(bl, { premultiplyAlpha: 'premultiply' }).catch(() => createImageBitmap(bl)))
        .then(bm => {
          if (hiReq === want && gl) {
            gl.activeTexture(gl.TEXTURE1); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bm); gl.activeTexture(gl.TEXTURE0);
            hiTexF = want; dirty = true;
          }
          if (bm.close) bm.close();
        }).catch(() => {});
    }
    const was = hiMix;
    hiMix = still && hiTexF === want ? Math.min(1, hiMix + dt / 180) : Math.max(0, hiMix - dt / 90);
    if (hiMix !== was) vFresh = true;
    if (vFresh && video.readyState >= 2) {
      vFresh = false;
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform1f(uShadow, shadowQ / 300);
      gl.uniform1f(uMix, hiMix);
      if (vNew) { vNew = false; gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, video); }
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    if (want !== sought || vFresh || (hiMix > 0 && hiMix < 1)) dirty = true;   // ainda há algo a buscar ou a desenhar
  }

  function useFrames() {                          // quadros em imagem: reserva do vídeo
    if (ctx || vReady) return;
    if (gl) { const fresh = canvas.cloneNode(false); canvas.replaceWith(fresh); canvas = fresh; gl = null; shown = false; }
    useVideo = false;
    ctx = canvas.getContext('2d');
    loadLo(0).then(async () => {
      root.classList.add('book-live');
      measure();
      loadHi(0);                                  // a capa parada fica nítida primeiro
      await pool(order, loadLo, 8);
      await pool([N - 1, ...order], loadHi, 4);
    });
  }
  if (!useVideo || !initVideo()) useFrames();

  const nearestLo = f => {
    for (let d = 0; d < N; d++) {
      if (lo[f - d]) return lo[f - d];
      if (lo[f + d]) return lo[f + d];
    }
    return null;
  };
  const wantHi = i => {
    if (i < 0 || i >= N || !hiBlob[i] || hi.has(i) || decoding.has(i) || decoding.size >= (small ? 2 : 4)) return;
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

  const fit = r => {                              // quadro inteiro dentro da âncora
    const h = Math.min(r.height, r.width / RATIO), w = h * RATIO;
    return { x: r.left + (r.width - w) / 2, y: r.top + (r.height - h) / 2, w, h };
  };
  const stageH = () => stage.clientHeight || innerHeight;   // 100svh: não muda quando a barra do navegador some

  function measure() {
    vw = innerWidth; vh = stageH(); dpr = Math.min(devicePixelRatio || 1, 2);
    let sceneH = Math.min(vh * B.sceneVh, vw * B.sceneVw), top = (vh - sceneH) / 2;
    if (small && lead) {                          // celular: o livro fica abaixo do texto da cena
      const lb = lead.offsetTop + lead.offsetHeight + 14;
      sceneH = Math.min(sceneH, vh - lb - 20); top = Math.max((vh - sceneH) / 2, lb);
    }
    centre = { w: sceneH * RATIO, h: sceneH, x: (vw - sceneH * RATIO) / 2, y: top };
    CH = Math.ceil(Math.max(sceneH, fit(heroA.getBoundingClientRect()).h, fit(buyA.getBoundingClientRect()).h));
    CW = Math.ceil(CH * RATIO);
    canvas.width = Math.round(CW * dpr); canvas.height = Math.round(CH * dpr);
    canvas.style.width = CW + 'px'; canvas.style.height = CH + 'px';
    wordsH = words ? words.scrollHeight : 0;
    key = ''; vFresh = true; vNew = true; dirty = true;
  }
  // No celular a altura da janela muda o tempo todo (barra de endereço): só a largura
  // ou a altura estável da cena pedem nova medição.
  addEventListener('resize', () => { if (innerWidth !== vw || Math.abs(stageH() - vh) > 1) measure(); });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(measure);

  // "lag" é quanto o scroll suavizado ainda está atrás do scroll real:
  // o progresso da animação segue o suavizado, as âncoras seguem a página.
  function state(lag) {
    const fr = fall.getBoundingClientRect();
    const frTop = fr.top + lag;
    // 1. da abertura até o centro da cena
    if (frTop > 0) {
      const hr = fit(heroA.getBoundingClientRect());
      const t = inOut(clamp(sy / (fr.top + scrollY)));
      return {
        f: t * 10,
        x: lerp(hr.x, centre.x, t), y: lerp(hr.y, centre.y, t),
        w: lerp(hr.w, centre.w, t), h: lerp(hr.h, centre.h, t), p: 0, pre: frTop / vh
      };
    }
    // 2. a queda: o livro gira no centro, as palavras sobem
    const p = clamp(-frTop / (fr.height - vh));
    if (p < 1) {
      return {
        f: 10 + p * (B.sceneEnd - 10),
        x: centre.x + Math.sin(p * Math.PI * 2) * vw * 0.035,
        y: centre.y + Math.sin(p * Math.PI * 3) * vh * 0.02,
        w: centre.w, h: centre.h, p
      };
    }
    // 3. o pouso: do centro da cena direto para a compra, sempre por cima da página
    const br = fit(buyA.getBoundingClientRect());
    const sceneEnd = fr.bottom + scrollY - vh;               // scroll em que a cena solta
    const landAt = Math.max(sceneEnd + vh * B.land, br.y + scrollY - vh * 0.2);
    const q = clamp((sy - sceneEnd) / (landAt - sceneEnd));
    const e = inOut(q);
    if (q >= 1 && (br.y > innerHeight || br.y + br.h < 0)) return { p: 1, hidden: true };
    return {
      f: B.sceneEnd + e * (N - 1 - B.sceneEnd),
      x: lerp(centre.x, br.x, e), y: lerp(centre.y, br.y, e),
      w: lerp(centre.w, br.w, e), h: lerp(centre.h, br.h, e),
      p: 1, land: q
    };
  }

  function draw(now) {
    requestAnimationFrame(draw);
    const dt = Math.min(64, now - last || 16); last = now;
    const gap = scrollY - sy;
    if (Math.abs(gap) > 0.4) { sy += gap * (1 - Math.exp(-dt / TAU)); dirty = true; }
    else if (gap !== 0) { sy = scrollY; dirty = true; }
    const was = snap;
    snap = clamp(snap + (Math.abs(gap) > 1.5 ? -dt / 120 : dt / 260));
    if (snap !== was) dirty = true;
    if (!dirty || !centre) return;
    dirty = false;

    const lag = scrollY - sy;
    const s = state(lag);
    if (words) {
      const y = -s.p * (wordsH - vh * 0.6);
      words.style.transform = `translate3d(0,${y.toFixed(1)}px,0)`;
      // celular: o texto da cena só aparece quando o livro já passou por ele
      if (lead) lead.style.opacity = ((1 - clamp((s.p - (small ? 0.1 : 0.05)) / 0.08)) * (small && s.pre !== undefined ? clamp(1 - s.pre / 0.3) : 1)).toFixed(3);
    }
    if (s.hidden) { if (shown) { canvas.style.visibility = 'hidden'; shown = false; } return; }
    if (!shown) { canvas.style.visibility = 'visible'; shown = true; }
    canvas.style.transform = `translate3d(${s.x.toFixed(2)}px,${s.y.toFixed(2)}px,0) scale(${(s.w / CW).toFixed(5)})`;

    // Quadro fracionário: em movimento, mistura dois quadros vizinhos (o giro fica contínuo);
    // parado, encaixa no quadro inteiro mais próximo e troca para a versão nítida.
    const fz = clamp(s.f, 0, N - 1);
    if (useVideo) { videoFrame(fz, s.land !== undefined ? Math.pow(s.land, 4) * 0.3 : 0, dt); return; }
    let fr = Math.round(fz);
    if (STEP > 1 && fr !== N - 1) fr -= fr % STEP;
    const dirn = fr >= cur ? 1 : -1;
    cur = fr;
    if (Math.abs(lag) < 320) { wantHi(fr); for (let k = 1; k <= (small ? 1 : 3); k++) wantHi(fr + dirn * STEP * k); if (!small) wantHi(fr - dirn * STEP); }

    const pos = lerp(fz, fr, inOut(snap));
    const base = Math.min(Math.floor(pos / STEP) * STEP, N - 1);
    const next = Math.min(base + STEP, N - 1);
    const t = next > base ? Math.round(((pos - base) / (next - base)) * 24) / 24 : 0;
    const a = lo[base], b = lo[next];
    const sharp = hi.get(fr);
    if (snap >= 1 && sharp) { hiF = fr; hiA = Math.min(1, hiA + dt / 180); }
    else hiA = Math.max(0, hiA - dt / 90);
    if ((snap > 0 && snap < 1) || (hiA > 0 && hiA < 1)) dirty = true;
    const top = hiA > 0 && hi.get(hiF);
    const sh = s.land !== undefined ? Math.pow(s.land, 4) * 0.3 : 0;

    const k = `${base}|${next}|${t}|${a ? 1 : 0}${b ? 1 : 0}|${top ? hiF + ':' + hiA.toFixed(2) : ''}|${sh.toFixed(3)}`;
    if (k === key) return;                        // mesmo desenho: só o transform mudou
    key = k;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
    ctx.clearRect(0, 0, CW, CH);
    ctx.imageSmoothingQuality = touch ? 'medium' : 'high';
    if (hiA < 1 || !top) {
      if (a && b && t > 0 && t < 1) {
        ctx.globalAlpha = 1 - t; ctx.drawImage(a, 0, 0, CW, CH);
        ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = t; ctx.drawImage(b, 0, 0, CW, CH);
        ctx.globalCompositeOperation = 'source-over';
      } else {
        const im = (t >= 1 && b) || a || nearestLo(fr);
        if (im) ctx.drawImage(im, 0, 0, CW, CH);
      }
    }
    if (top) { ctx.globalAlpha = hiA; ctx.drawImage(top, 0, 0, CW, CH); }
    if (sh > 0) {                                 // sombra de contato ao pousar, por baixo do livro
      const [fx, fy, frx, fry, rgb] = B.shadow, cx = CW * fx, cy = CH * fy, rx = CW * frx, ry = CH * fry;
      ctx.globalCompositeOperation = 'destination-over'; ctx.globalAlpha = 1;
      ctx.translate(cx, cy); ctx.scale(1, ry / rx);
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
      g.addColorStop(0, `rgba(${rgb},${sh})`); g.addColorStop(1, `rgba(${rgb},0)`);
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, rx, 0, Math.PI * 2); ctx.fill();
    }
  }
  requestAnimationFrame(draw);
})();

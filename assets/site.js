/* Presentation only: all estimates come from build_story_data.py's checked-in export (story_data.js).
   Part 1 is Amine's chart logic (unchanged numbers, new colours). Part 2 is the scroll engine. */
(() => {
  'use strict';
  const S = window.STORY;
  const $ = (id) => document.getElementById(id);
  const charts = new Map();
  const percent = (logDifference, days = 1) => 100 * Math.expm1(logDifference / days);
  const signed = (value, digits = 1) => `${value > 0 ? '+' : ''}${value.toFixed(digits)}`;
  const C = { ink: '#eaf2ee', muted: '#9db2b5', grid: '#1d3540', mint: '#a6ebc9', amber: '#ffb547', grey: '#5d7a82', wash: '#07141b' };
  const models = [
    { code: 'D1', label: 'Peers + own history', axis: 'Peers +<br>own history', insight: 'Much of the relative gap comes from peers trading less. The result does not survive correction for multiple tests.' },
    { code: 'P2', label: 'Own history only', axis: 'Own history<br>only', insight: 'Without peers, the estimated difference is much smaller. The interval includes no change.' },
    { code: 'D3', label: 'Add earnings controls', axis: 'With earnings<br>controls', insight: 'Accounting for earnings on both sides leaves an uncertain estimate. This model uses a smaller, covered sample.' },
  ];
  let selectedModel = 'D1';
  let excludeBP = false;
  let selectedOutcome = 'loss';
  const plotSpecs = new Map();
  window.GAME = { sbEstimate: null };

  function fail(id) {
    $('data-error').hidden = false;
    if (id && $(id)) {
      $(id).textContent = 'Chart unavailable. See the notebook for the full results.';
      $(id).style.minHeight = '0';
    }
  }
  function checkData() {
    if (!S) throw new Error('Missing story data');
    const required = { sb_ladder: ['label', 'coef', 'lo', 'hi', 'n'], wc_result: ['label', 'mean', 'lo', 'hi', 'n'], sponsors: ['sponsor', 'ticker', 'year', 'effect', 'role'], tests: ['test', 'p', 'p_adj'] };
    for (const [key, fields] of Object.entries(required)) {
      const section = S[key];
      if (!section || !fields.every((f) => Array.isArray(section[f]))) throw new Error(`Missing ${key} fields`);
      if (!fields.every((f) => section[f].length === section[fields[0]].length)) throw new Error(`Misaligned ${key} fields`);
    }
    for (const [key, fields] of Object.entries({ sb_ladder: ['coef', 'lo', 'hi', 'n'], wc_result: ['mean', 'lo', 'hi', 'n'], tests: ['p', 'p_adj'] })) {
      if (!fields.every((field) => S[key][field].every(Number.isFinite))) throw new Error(`Non-finite values in ${key}`);
    }
    for (const m of models) {
      m.index = S.sb_ladder.label.findIndex((label) => label.startsWith(`${m.code} `));
      if (m.index < 0) throw new Error(`Missing model ${m.code}`);
    }
    if (!['win', 'draw', 'loss'].every((r) => S.wc_result.label.includes(r))) throw new Error('Missing match outcomes');
  }
  function layout(extra = {}) {
    const small = window.innerWidth < 680;
    const base = {
      paper_bgcolor: 'rgba(0,0,0,0)', plot_bgcolor: 'rgba(0,0,0,0)',
      font: { family: 'Archivo, Helvetica Neue, Arial, sans-serif', size: 14, color: C.muted },
      margin: { l: small ? 52 : 58, r: 20, t: 18, b: 60 },
      height: small ? 290 : 310, showlegend: false,
      hoverlabel: { font: { size: 14, family: 'Archivo, Arial, sans-serif', color: C.wash }, bgcolor: C.ink, bordercolor: C.ink },
      xaxis: { fixedrange: true, gridcolor: C.grid, zerolinecolor: C.ink, zerolinewidth: 1, ticksuffix: '%', automargin: true },
      yaxis: { fixedrange: true, gridcolor: C.grid, zerolinecolor: C.ink, automargin: true, tickfont: { color: C.ink } },
    };
    for (const [key, value] of Object.entries(extra)) {
      base[key] = ['xaxis', 'yaxis', 'margin'].includes(key) ? { ...base[key], ...value } : value;
    }
    return base;
  }
  async function plot(id, traces, options) {
    if (!window.Plotly) { fail(id); return; }
    try {
      plotSpecs.set(id, { traces, options });
      await window.Plotly.react(id, traces, layout(options), { displayModeBar: false, responsive: true, scrollZoom: false });
    } catch (error) { console.error(`Could not render ${id}`, error); fail(id); }
  }
  function intervalTrace(values, lo, hi, labels, colors) {
    return {
      type: 'scatter', mode: 'markers', x: values, y: labels,
      marker: { color: colors, size: 14, line: { color: C.wash, width: 2 } },
      error_x: { type: 'data', symmetric: false, array: hi.map((v, i) => v - values[i]), arrayminus: values.map((v, i) => v - lo[i]), color: C.muted, thickness: 2, width: 6 },
      customdata: values.map((v, i) => [lo[i], hi[i]]),
      hovertemplate: '%{x:+.1f}% per day<br>95% interval: %{customdata[0]:+.1f}% to %{customdata[1]:+.1f}%<extra></extra>',
    };
  }
  function drawSuperBowl() {
    const d = S.sb_ladder;
    const value = (field) => models.map((m) => percent(d[field][m.index], 3));
    const m = models.find((item) => item.code === selectedModel);
    window.GAME.sbEstimate = percent(d.coef[m.index], 3);
    window.dispatchEvent(new Event('game:sb'));
    $('sb-estimate').textContent = `${signed(window.GAME.sbEstimate)}% per day`;
    $('sb-insight').textContent = `Average over three trading days. ${m.insight}`;
    document.querySelectorAll('[data-model]').forEach((button) => button.setAttribute('aria-pressed', String(button.dataset.model === selectedModel)));
    return plot('chart-sb', [intervalTrace(value('coef'), value('lo'), value('hi'), models.map((item) => item.axis), models.map((item) => (item.code === selectedModel ? C.amber : C.mint)))], {
      margin: { l: window.innerWidth < 680 ? 104 : 114 },
      xaxis: { title: { text: 'Estimated daily difference', font: { size: 14 } } },
      yaxis: { autorange: 'reversed', showgrid: false },
    });
  }
  function drawWorldCup() {
    const d = S.wc_result;
    const indices = ['win', 'draw', 'loss'].map((r) => d.label.indexOf(r));
    const value = (field) => indices.map((i) => percent(d[field][i], 2));
    const selected = d.label.indexOf(selectedOutcome);
    $('wc-estimate').textContent = `${signed(percent(d.mean[selected], 2))}% per day`;
    $('wc-insight').textContent = `Estimated after a ${selectedOutcome}, averaged over two trading days. These simple comparisons do not establish a reliable effect after multiple-testing correction.`;
    document.querySelectorAll('[data-outcome]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.outcome === selectedOutcome)));
    return plot('chart-wc', [intervalTrace(value('mean'), value('lo'), value('hi'), ['Win', 'Draw', 'Loss'], ['win', 'draw', 'loss'].map((r) => (r === selectedOutcome ? C.amber : C.grey)))], {
      margin: { l: 60 },
      xaxis: { title: { text: 'Estimated daily difference', font: { size: 14 } } },
      yaxis: { autorange: 'reversed', showgrid: false },
    });
  }
  function sponsorRows() {
    const d = S.sponsors;
    return d.effect.map((effect, i) => ({ effect, ticker: d.ticker[i], year: d.year[i], name: d.sponsor[i], role: d.role[i] }))
      .filter((r) => r.role === 'FIFA sponsor' && Number.isFinite(r.effect))
      .filter((r) => !(excludeBP && r.ticker === 'BP' && r.year === 2010));
  }
  function drawSponsors() {
    const rows = sponsorRows();
    const mean = rows.reduce((sum, r) => sum + r.effect, 0) / rows.length;
    $('bp-toggle').setAttribute('aria-pressed', String(excludeBP));
    $('bp-toggle').textContent = excludeBP ? 'Restore BP in 2010' : 'Exclude BP in 2010';
    $('sponsor-insight').textContent = `${rows.length} sponsor-tournaments. Mean log difference: ${signed(mean, 2)}. ${excludeBP ? 'Removing BP changes the average, not the cautious conclusion.' : 'Try excluding the amber outlier.'}`;
    const jitter = (i) => (Math.sin(i * 12.9898) * 43758.5453 % 1) * 0.3;
    return plot('chart-sponsors', [{
      type: 'scatter', mode: 'markers', x: rows.map((r) => r.effect), y: rows.map((r, i) => jitter(i)),
      marker: { size: 12, color: rows.map((r) => (r.ticker === 'BP' && r.year === 2010 ? C.amber : C.mint)), opacity: 0.88, line: { color: C.wash, width: 1.5 } },
      text: rows.map((r) => `${r.name} · ${r.year}`),
      hovertemplate: '%{text}<br>Log difference: %{x:+.2f}<extra></extra>',
    }], {
      margin: { l: 25, r: 25, t: 38 },
      xaxis: { ticksuffix: '', title: { text: 'Difference in average log volume', font: { size: 14 } } },
      yaxis: { range: [-0.55, 0.55], visible: false },
      shapes: [{ type: 'line', x0: mean, x1: mean, y0: 0, y1: 1, yref: 'paper', line: { color: C.ink, dash: 'dot', width: 2 } }],
      annotations: [{ x: mean, y: 1.03, yref: 'paper', text: `Mean ${signed(mean, 2)}`, showarrow: false, font: { size: 14, color: C.ink } }],
    });
  }
  function addRow(tbody, cells) {
    const row = document.createElement('tr');
    cells.forEach((value, i) => {
      const cell = document.createElement(i === 0 ? 'th' : 'td');
      if (i === 0) cell.scope = 'row';
      cell.textContent = value;
      row.append(cell);
    });
    tbody.append(row);
  }
  function fillTables() {
    const passing = S.tests.p_adj.map((p) => Number.isFinite(p) && p < 0.05);
    const count = passing.filter(Boolean).length;
    $('significant-count').textContent = count;
    $('test-count').textContent = S.tests.test.length;
    const lamps = $('lamps');
    passing.forEach((lit, i) => { const lamp = document.createElement('i'); lamp.style.setProperty('--i', i); if (lit) lamp.className = 'lit'; lamps.append(lamp); });
    const headline = $('chart-values');
    models.forEach((m) => {
      const d = S.sb_ladder, i = m.index;
      addRow(headline, [`Super Bowl · ${m.label}`, `${signed(percent(d.coef[i], 3))}%`, `${signed(percent(d.lo[i], 3))}% to ${signed(percent(d.hi[i], 3))}%`, d.n[i]]);
    });
    ['win', 'draw', 'loss'].forEach((r) => {
      const d = S.wc_result, i = d.label.indexOf(r);
      addRow(headline, [`World Cup · ${r}`, `${signed(percent(d.mean[i], 2))}%`, `${signed(percent(d.lo[i], 2))}% to ${signed(percent(d.hi[i], 2))}%`, d.n[i]]);
    });
    S.tests.test.forEach((name, i) => addRow($('test-values'), [name, S.tests.p[i] === null ? 'Unavailable' : S.tests.p[i].toFixed(3), S.tests.p_adj[i] === null ? 'Unavailable' : S.tests.p_adj[i].toFixed(3)]));
    // ticker values, straight from the export
    const tick = (key, text) => document.querySelectorAll(`[data-tick="${key}"]`).forEach((el) => { el.textContent = text; });
    const d1 = models[0].index, loss = S.wc_result.label.indexOf('loss');
    tick('sb', `${signed(percent(S.sb_ladder.coef[d1], 3))}%`);
    tick('wc', `${signed(percent(S.wc_result.mean[loss], 2))}%`);
    tick('tests', `${count} / ${S.tests.test.length}`);
  }
  try { checkData(); fillTables(); } catch (error) {
    console.error('Story data validation failed', error);
    fail();
    document.querySelectorAll('.panel button').forEach((button) => { button.disabled = true; });
    return;
  }
  charts.set('chart-sb', drawSuperBowl);
  charts.set('chart-wc', drawWorldCup);
  charts.set('chart-sponsors', drawSponsors);
  document.querySelectorAll('[data-model]').forEach((button) => button.addEventListener('click', () => { selectedModel = button.dataset.model; drawSuperBowl(); }));
  $('bp-toggle').addEventListener('click', () => { excludeBP = !excludeBP; drawSponsors(); });
  document.querySelectorAll('[data-outcome]').forEach((button) => button.addEventListener('click', () => { selectedOutcome = button.dataset.outcome; drawWorldCup(); }));
  const dialog = $('chart-dialog');
  document.querySelectorAll('[data-expand]').forEach((button) => button.addEventListener('click', async () => {
    const spec = plotSpecs.get(button.dataset.expand);
    if (!spec || !window.Plotly) return;
    const figure = button.closest('figure');
    $('dialog-title').textContent = figure.querySelector('h3').textContent;
    $('dialog-note').textContent = figure.querySelector('.chart-note').textContent;
    dialog.showModal();
    const expanded = layout(spec.options);
    expanded.height = Math.max(280, Math.min(600, window.innerHeight - 260));
    expanded.xaxis.fixedrange = false;
    expanded.yaxis.fixedrange = false;
    await Plotly.newPlot('expanded-chart', spec.traces, expanded, { responsive: true, displaylogo: false, scrollZoom: false });
  }));
  $('close-chart').addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => { if (window.Plotly) Plotly.purge('expanded-chart'); });
  // Each chart renders independently so one failure cannot hide the others.
  const drawAll = () => charts.forEach((draw) => draw());
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(drawAll); else drawAll();
  let resizeTimer;
  window.addEventListener('resize', () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(drawAll, 180); });
})();

/* ---------- Part 2: scroll engine ---------- */
(() => {
  'use strict';
  const root = document.documentElement;
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  let motion = !reduce.matches;
  root.classList.toggle('motion', motion);

  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const ease = (t) => 1 - Math.pow(1 - t, 3);
  const $ = (s) => document.querySelector(s);

  const hero = $('.hero');
  const chapters = [...document.querySelectorAll('.chapter')];
  const takeaway = $('.takeaway');
  const ticker = $('#ticker-track');
  const progress = $('#reading-progress');
  const period = $('#bug-period');
  const chapterName = $('#bug-chapter');
  const nav = $('#chapter-nav');
  const menu = $('.bug-menu');
  const sections = [$('#intro'), ...chapters, takeaway, $('#evidence')];

  /* Make the ticker loop seamlessly: duplicate its items once. */
  if (ticker) ticker.innerHTML += ticker.innerHTML;

  /* Jumbotron: project the estimate onto the screen quad with a homography. */
  const QUAD = [[0.336, 0.262], [0.758, 0.372], [0.757, 0.704], [0.317, 0.638]]; // TL, TR, BR, BL as fractions of the image
  const screen = $('#jumbo-screen');
  const jumboValue = $('#jumbo-value');
  function placeScreen() {
    if (!screen) return;
    const art = screen.parentElement;
    const W = art.offsetWidth, H = art.offsetHeight, w = screen.offsetWidth, h = screen.offsetHeight;
    const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = QUAD.map(([x, y]) => [x * W, y * H]);
    const dx1 = x1 - x2, dx2 = x3 - x2, dy1 = y1 - y2, dy2 = y3 - y2;
    const sx = x0 - x1 + x2 - x3, sy = y0 - y1 + y2 - y3;
    const det = dx1 * dy2 - dx2 * dy1;
    let g = (sx * dy2 - dx2 * sy) / det, k = (dx1 * sy - sx * dy1) / det;
    let a = x1 - x0 + g * x1, b = x3 - x0 + k * x3, d = y1 - y0 + g * y1, e = y3 - y0 + k * y3;
    a /= w; d /= w; g /= w; b /= h; e /= h; k /= h;
    screen.style.transform = `matrix3d(${a},${d},0,${g},${b},${e},0,${k},0,0,1,0,${x0},${y0},0,1)`;
    screen.classList.add('is-placed');
  }
  let jumboShown = null;
  function setJumbo(ramp) {
    const est = window.GAME && window.GAME.sbEstimate;
    if (!jumboValue || est == null) return;
    const v = est * (motion ? ease(ramp) : 1);
    const text = `${v > 0.05 ? '+' : ''}${Math.abs(v - est) < 0.05 ? est.toFixed(1) : v.toFixed(0)}%`;
    if (text !== jumboShown) { jumboValue.textContent = text; jumboShown = text; }
  }

  let vh = window.innerHeight, geo = null;
  function measure() {
    vh = window.innerHeight;
    const top = (el) => el.getBoundingClientRect().top + window.scrollY;
    geo = {
      hero: { top: top(hero), h: hero.offsetHeight },
      chapters: chapters.map((c) => ({ el: c, top: top(c), h: c.offsetHeight, work: c.querySelector('.step-work') })),
      ticker: ticker ? { top: top(ticker), half: ticker.scrollWidth / 2 } : null,
      take: { top: top(takeaway), h: takeaway.offsetHeight },
      sections: sections.map((s) => ({ el: s, top: top(s) })),
      max: document.documentElement.scrollHeight - vh,
    };
    placeScreen();
  }

  let current = null;
  function frame() {
    ticking = false;
    if (!geo) measure();
    const y = window.scrollY;

    // hero: camera push + line draw
    const p = clamp((y - geo.hero.top) / Math.max(1, geo.hero.h - vh));
    if (motion) {
      hero.style.setProperty('--p', p.toFixed(4));
      hero.style.setProperty('--draw', ease(clamp((p - 0.03) / 0.6)).toFixed(4));
    }

    // chapters
    geo.chapters.forEach((c, i) => {
      const cp = clamp((y - c.top) / Math.max(1, c.h - vh));
      const work = c.work.getBoundingClientRect().top;
      const dim = 0.12 + 0.62 * clamp(1 - work / vh);
      c.el.style.setProperty('--cp', motion ? cp.toFixed(4) : 0);
      c.el.style.setProperty('--dim', dim.toFixed(3));
      if (i === 0) setJumbo(clamp((y - c.top + vh * 0.35) / (vh * 0.85)));
    });

    // ticker moves with the scroll, looping
    if (motion && geo.ticker && geo.ticker.half > 0) {
      const tx = -(((y - geo.ticker.top + vh) * 0.45) % geo.ticker.half + geo.ticker.half) % geo.ticker.half;
      ticker.style.setProperty('--tx', `${tx.toFixed(1)}px`);
    }

    // verdict: the whistle swings in
    if (motion) takeaway.style.setProperty('--tp', clamp((y + vh - geo.take.top) / (vh + geo.take.h * 0.5)).toFixed(4));

    // score bug: game clock + period
    progress.style.transform = `scaleX(${geo.max > 0 ? clamp(y / geo.max) : 0})`;
    let found = null;
    geo.sections.forEach((s) => { if (s.top - vh * 0.45 <= y) found = s.el; });
    if (found !== current) {
      current = found;
      const link = found ? nav.querySelector(`a[href="#${found.id}"]`) : null;
      period.textContent = link ? link.dataset.period : 'Pre-game';
      chapterName.textContent = found && found.dataset.name ? found.dataset.name : (found ? 'What we measure' : 'Does Wall Street watch the game?');
      nav.querySelectorAll('a').forEach((a) => (a === link ? a.setAttribute('aria-current', 'location') : a.removeAttribute('aria-current')));
    }
  }
  let ticking = false;
  const request = () => { if (!ticking) { ticking = true; requestAnimationFrame(frame); } };

  window.addEventListener('scroll', request, { passive: true });
  let rt;
  window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => { measure(); request(); }, 120); });
  window.addEventListener('load', () => { measure(); request(); });
  window.addEventListener('game:sb', () => { jumboShown = null; request(); });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { measure(); request(); });
  reduce.addEventListener('change', () => { motion = !reduce.matches; root.classList.toggle('motion', motion); measure(); request(); });
  // details/dialog change page height
  document.querySelectorAll('details').forEach((d) => d.addEventListener('toggle', () => { measure(); request(); }));
  measure(); frame();

  // one orchestrated moment at the verdict: the 13 lamps scan once
  const lamps = document.getElementById('lamps');
  if (lamps && 'IntersectionObserver' in window) {
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) { if (motion) lamps.classList.add('scan'); io.disconnect(); }
    }, { threshold: 0.6 });
    io.observe(lamps);
  }

  // menu
  const closeMenu = () => { menu.setAttribute('aria-expanded', 'false'); nav.classList.remove('is-open'); };
  menu.addEventListener('click', () => {
    const open = menu.getAttribute('aria-expanded') !== 'true';
    menu.setAttribute('aria-expanded', String(open));
    nav.classList.toggle('is-open', open);
    if (open) nav.querySelector('a').focus();
  });
  nav.querySelectorAll('a').forEach((a) => a.addEventListener('click', closeMenu));
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && nav.classList.contains('is-open')) { closeMenu(); menu.focus(); } });
  document.addEventListener('click', (e) => { if (!e.target.closest('.bug')) closeMenu(); });
})();

/* ---------- Part 3: "What we measure" — Coca-Cola, 2014 Super Bowl, built as you scroll ---------- */
(() => {
  'use strict';
  const S = window.STORY;
  const svg = document.getElementById('ko-chart');
  if (!svg || !S || !S.example || !Array.isArray(S.example.k)) return;
  const E = S.example;
  const NS = 'http://www.w3.org/2000/svg';
  const k0 = E.k[0], k1 = E.k[E.k.length - 1];
  const vAt = (k) => E.volume_m[E.k.indexOf(k)];
  const base = E.baseline_m, day0 = vAt(0), earnV = vAt(10);
  const fmt = (v) => `${Math.round(v)}M`;
  const still = window.matchMedia('(prefers-reduced-motion: reduce)');
  const readV = document.getElementById('ko-read-v'), readK = document.getElementById('ko-read-k');
  const readout = readV && readV.parentElement;
  // The y-axis fits what has been drawn so far, so the earnings spike visibly zooms the chart out.
  let top = 30, topGoal = 30, x, y, clipRect, head, layout = null;

  function el(name, attrs, parent = svg, text) {
    const n = document.createElementNS(NS, name);
    for (const [a, v] of Object.entries(attrs)) n.setAttribute(a, v);
    if (text != null) n.textContent = text;
    parent.append(n); return n;
  }
  function build() {
    const narrow = window.innerWidth <= 600;
    if (layout === `${narrow}${top}`) return;
    layout = `${narrow}${top}`;
    svg.textContent = '';
    const W = narrow ? 400 : 720, H = narrow ? 300 : 420;
    const m = narrow ? { l: 34, r: 10, t: 14, b: 24 } : { l: 46, r: 18, t: 16, b: 30 };
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.classList.toggle('is-narrow', narrow);
    x = (k) => m.l + (k - k0) / (k1 - k0) * (W - m.l - m.r);
    y = (v) => m.t + (1 - v / top) * (H - m.t - m.b);
    const bottom = H - m.b;

    const grid = el('g', { class: 'ko-grid' });
    for (let v = 0; v <= top; v += 10) {
      el('line', { x1: m.l, x2: W - m.r, y1: y(v), y2: y(v) }, grid);
      el('text', { x: m.l - 6, y: y(v) + 4, 'text-anchor': 'end' }, grid, v === 0 ? '0' : `${v}M`);
    }
    const xa = el('g', { class: 'ko-x' });
    [-60, -40, -20, 0, 10].forEach((k) => el('text', { x: x(k), y: H - 6, 'text-anchor': 'middle' }, xa, k > 0 ? `+${k}` : k === 0 ? '0' : `−${-k}`));

    const win = el('g', { class: 'ko-layer ko-window' });
    el('rect', { x: x(-60), y: m.t, width: x(-11) - x(-60), height: bottom - m.t }, win);
    el('text', { x: (x(-60) + x(-11)) / 2, y: m.t + 16, 'text-anchor': 'middle', class: 'ko-note' }, win, 'Normal period');

    const band = el('g', { class: 'ko-layer ko-band' });
    el('rect', { x: x(-0.5), y: m.t, width: x(2.5) - x(-0.5), height: bottom - m.t }, band);
    el('text', { x: x(2.5) + 5, y: bottom - 8, class: 'ko-note' }, band, 'Days 0–2');
    // abnormal volume itself: the area between the line and the normal level on days 0-2
    const ex = [0, 1, 2].map((k) => `${x(k)},${y(Math.max(base, vAt(k)))}`);
    el('path', { class: 'ko-excess', d: `M${x(0)},${y(base)}L${ex.join('L')}L${x(2)},${y(base)}Z` }, band);

    const defs = el('defs', {});
    const clip = el('clipPath', { id: 'ko-clip' }, defs);
    clipRect = el('rect', { x: 0, y: 0, width: 0, height: H }, clip);
    const pts = E.k.map((k, i) => `${x(k).toFixed(1)},${y(E.volume_m[i]).toFixed(1)}`);
    const series = el('g', { 'clip-path': 'url(#ko-clip)' });
    el('path', { class: 'ko-area', d: `M${x(k0)},${y(0)}L${pts.join('L')}L${x(k1)},${y(0)}Z` }, series);
    el('path', { class: 'ko-line', d: `M${pts.join('L')}` }, series);

    const bl = el('g', { class: 'ko-layer ko-baseline' });
    el('line', { x1: m.l, x2: W - m.r, y1: y(base), y2: y(base) }, bl);
    const chip = el('rect', { class: 'ko-chip', rx: 3 }, bl);
    const blText = el('text', { x: x(-62), y: y(base) + 5, class: 'ko-note' }, bl, `Normal day: ${base.toFixed(0)}M`);
    const bb = blText.getBBox();   // the chip hides the line behind the label
    Object.entries({ x: bb.x - 6, y: bb.y - 3, width: bb.width + 12, height: bb.height + 6 }).forEach(([a, v]) => chip.setAttribute(a, v));

    const d0 = el('g', { class: 'ko-layer ko-day0' });
    el('line', { x1: x(0), x2: x(0), y1: m.t, y2: bottom }, d0);
    el('text', { x: x(0) - 6, y: m.t + 14, 'text-anchor': 'end', class: 'ko-note' }, d0, 'Super Bowl');

    const gap = el('g', { class: 'ko-layer ko-gap' });
    el('line', { x1: x(0), x2: x(0), y1: y(base), y2: y(day0) }, gap);
    el('text', { x: x(0) - 8, y: y(day0) - 10, 'text-anchor': 'end', class: 'ko-note ko-note-big' }, gap, `${fmt(day0)}, ${(day0 / base).toFixed(1)}×`);

    const earn = el('g', { class: 'ko-layer ko-earn' });
    el('circle', { cx: x(10), cy: y(earnV), r: 8 }, earn);
    el('text', { x: x(10) - 12, y: y(earnV) + (narrow ? 22 : 28), 'text-anchor': 'end', class: 'ko-note' }, earn, `Earnings: ${fmt(earnV)}`);

    head = el('circle', { class: 'ko-head', r: narrow ? 4 : 5, cx: x(k0), cy: y(E.volume_m[0]), opacity: 0 });
    shown = null;
  }

  const valueAt = (k) => {
    const i = Math.max(0, Math.min(E.k.length - 2, Math.floor(k - k0)));
    const t = Math.min(1, Math.max(0, k - E.k[i]));
    return E.volume_m[i] + (E.volume_m[i + 1] - E.volume_m[i]) * t;
  };
  const steps = [...document.querySelectorAll('.ex-step')];
  const section = svg.closest('.explainer');
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  let shown = null, ticking = false;
  function frame() {
    ticking = false;
    const vh = window.innerHeight;
    const trigger = window.innerWidth <= 960 ? 0.86 : 0.62;
    let reveal = k0 - 0.5, prev = k0 - 0.5, active = -1;
    steps.forEach((s, i) => {
      const t = s.getBoundingClientRect().top;
      const to = Number(s.dataset.to);
      reveal += (to - prev) * clamp((vh * (trigger + 0.25) - t) / (vh * 0.45)); prev = to;
      if (t < vh * trigger) active = i;
    });
    const rk = clamp(reveal, k0 - 0.5, k1);
    const sr = section.getBoundingClientRect();
    section.style.setProperty('--fx', clamp(-sr.top / Math.max(1, sr.height - vh)).toFixed(4));
    let peak = 0;
    for (let i = 0; i < E.k.length && E.k[i] <= rk; i++) peak = Math.max(peak, E.volume_m[i]);
    if (rk > k0) peak = Math.max(peak, valueAt(rk));
    topGoal = Math.max(30, Math.ceil(peak / 10) * 10);
    if (Math.abs(topGoal - top) > 0.05) {
      top = still.matches ? topGoal : top + (topGoal - top) * 0.16;
      if (Math.abs(topGoal - top) < 0.05) top = topGoal;
      build(); request();             // keep easing until the axis settles
    }
    clipRect.setAttribute('width', Math.max(0, x(rk) + 1));
    if (readout) {
      const kk = Math.round(clamp(rk, k0, k1));
      readV.textContent = `${valueAt(clamp(rk, k0, k1)).toFixed(1)}M`;
      readK.textContent = kk === 0 ? 'day 0, after the game' : kk > 0 ? `day +${kk}` : `day −${-kk}`;
      readout.classList.toggle('is-after', rk >= -0.5);
    }
    const visible = rk > k0;
    head.setAttribute('opacity', visible && rk < k1 ? 1 : 0);
    if (visible) { head.setAttribute('cx', x(rk)); head.setAttribute('cy', y(valueAt(rk))); }
    const show = active >= 0 ? steps[active].dataset.show : '';
    if (show !== shown) {
      shown = show; svg.dataset.show = show;
      steps.forEach((s, i) => s.classList.toggle('is-active', i === active));
    }
  }
  const request = () => { if (!ticking) { ticking = true; requestAnimationFrame(frame); } };
  window.addEventListener('scroll', request, { passive: true });
  window.addEventListener('resize', () => { build(); request(); });
  build(); frame();
})();

/* Does Wall Street Watch the Game? Bull & Bear edition.
   Presentation only: every estimate comes from story_data.js, the checked-in export of the final notebook
   (src/scripts/build_story_data.py). Per-day percentages follow the notebook's convention:
   a sum of log differences over n days, divided by n, read as a percentage (0.27 over three days ≈ +9% a day). */

/* ---------- Part 0: shared helpers and the two characters ---------- */
(() => {
  'use strict';
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  const NAMES = { bull: 'Bull', bear: 'Bear' };

  const ALT = { bull: 'the Bull', bear: 'the Bear' };
  function avatarHTML(who, mood) {
    return `<img src="assets/img/characters/${who}_${mood}.webp" alt="" draggable="false" data-alt="${ALT[who]}">`;
  }
  function build(el) {
    if (el.classList.contains('built')) return;
    const who = el.dataset.who, mood = el.dataset.mood || 'talk';
    const bubble = document.createElement('div');
    bubble.className = 'bubble';
    const name = document.createElement('b');
    name.className = 'who'; name.textContent = NAMES[who];
    bubble.append(name, ...el.childNodes);
    const avatar = document.createElement('div');
    avatar.className = 'avatar'; avatar.setAttribute('aria-hidden', 'true');
    avatar.innerHTML = avatarHTML(who, mood);
    el.append(avatar, bubble);
    el.classList.add('built');
  }
  /* Change who speaks in a bubble (used by the interactive panels). */
  function setTalk(el, who, mood, html) {
    if (!el) return;
    if (!el.classList.contains('built')) build(el);
    const changed = el.dataset.who !== who || el.dataset.mood !== mood;
    el.dataset.who = who; el.dataset.mood = mood;
    el.querySelector('.who').textContent = NAMES[who];
    const body = el.querySelector('.bubble');
    [...body.childNodes].forEach((n) => { if (!(n.classList && n.classList.contains('who'))) n.remove(); });
    const holder = document.createElement('div');
    holder.innerHTML = html;
    body.append(...holder.childNodes);
    if (changed) el.querySelector('.avatar').innerHTML = avatarHTML(who, mood);
    el.classList.add('in');
    if (!reduce.matches) { el.classList.remove('swap'); void el.offsetWidth; el.classList.add('swap'); }
  }
  /* Swap the pose of a standalone character (studio desk, goalkeeper). */
  function setChar(el, mood) {
    if (!el || el.dataset.mood === mood) return;
    el.dataset.mood = mood;
    el.innerHTML = avatarHTML(el.dataset.char, mood);
  }
  window.TALK = { setTalk, setChar };

  document.querySelectorAll('.talk').forEach(build);
  document.querySelectorAll('[data-char]').forEach((el) => { el.innerHTML = avatarHTML(el.dataset.char, el.dataset.mood); });

  const talks = document.querySelectorAll('.talk.built');
  if (reduce.matches || !('IntersectionObserver' in window)) {
    talks.forEach((t) => t.classList.add('in'));
  } else {
    const io = new IntersectionObserver((entries) => {
      entries.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } });
    }, { threshold: 0.2, rootMargin: '0px 0px -8% 0px' });
    talks.forEach((t) => io.observe(t));
  }

  /* Lower thirds and referee cards animate in once. */
  document.querySelectorAll('.chyron, .halftime-head, .var-head, .pundits-copy, .ex-step:first-child, .takeaway-copy').forEach((el) => el.classList.add('lt'));
  const reveal = document.querySelectorAll('.lt, .verdict-card');
  if (reduce.matches || !('IntersectionObserver' in window)) reveal.forEach((el) => el.classList.add('in'));
  else {
    const io2 = new IntersectionObserver((entries) => {
      entries.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); io2.unobserve(e.target); } });
    }, { threshold: 0.35 });
    reveal.forEach((el) => io2.observe(el));
  }

  /* Segmented choices: a block slides behind the selected tab. Amber when the Bull's option is on, mint for the Bear's. */
  document.querySelectorAll('.choice-group').forEach((group) => {
    const buttons = [...group.querySelectorAll('button')];
    if (buttons.length > 3) group.classList.add('grid-2');
    const ind = document.createElement('span');
    ind.className = 'seg-ind'; ind.setAttribute('aria-hidden', 'true');
    group.prepend(ind);
    const owner = { A: 'bull', legend: 'bull', D1: 'bear', D3: 'bear', P2: 'bear', up: 'bear' };
    const place = () => {
      const on = buttons.find((b) => b.getAttribute('aria-pressed') === 'true');
      if (!on) return;
      ind.style.width = `${on.offsetWidth}px`; ind.style.height = `${on.offsetHeight}px`;
      ind.style.transform = `translate(${on.offsetLeft}px, ${on.offsetTop}px)`;
      const who = owner[on.dataset.model || on.dataset.rule] || '';
      ind.className = `seg-ind ${who}`;
    };
    new MutationObserver(place).observe(group, { attributes: true, subtree: true, attributeFilter: ['aria-pressed'] });
    window.addEventListener('resize', place);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(place);
    place();
  });

  /* Expand buttons become an icon (the label stays for screen readers and as a tooltip). */
  document.querySelectorAll('.expand-chart').forEach((b) => {
    b.title = 'Explore full screen';
    b.innerHTML = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M10 2h4v4M6 14H2v-4M14 2 9.5 6.5M2 14l4.5-4.5"/></svg>';
  });
})();

/* ---------- Part 1: data, charts and panels ---------- */
(() => {
  'use strict';
  const S = window.STORY;
  const $ = (id) => document.getElementById(id);
  const talk = (id, who, mood, html) => window.TALK.setTalk($(id), who, mood, html);
  const charts = new Map();
  const perDay = (logSum, days) => (100 * logSum) / days;            // notebook convention
  const signed = (v, digits = 0) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(digits)}`;
  const times = (v) => `${v.toFixed(2)}×`;
  const C = { ink: '#eaf2ee', muted: '#9db2b5', grid: '#1d3540', mint: '#a6ebc9', amber: '#ffb547', grey: '#5d7a82', wash: '#07141b' };
  const plotSpecs = new Map();
  window.GAME = { sb: null };

  const models = [
    { code: 'A', label: "Bull's comparison: vs peers, same Monday", axis: "Bull's:<br>vs peers",
      who: 'bear', mood: 'stern', line: (e) => `The Bull's comparison: <strong>${e}</strong> a day. But it finds a gap this big on <strong>16% of ordinary dates</strong> without any game. Most of that is the earnings calendar.` },
    { code: 'D1', label: 'Fair: gap to peers, ad years vs own other years', axis: 'Fair:<br>vs own years',
      who: 'bear', mood: 'talk', line: (e) => `Our main comparison: each company against its own years without an ad. About <strong>${e}</strong> a day, and the whole range stays above zero.` },
    { code: 'D3', label: 'Fair, with earnings checked on both sides', axis: '+ earnings<br>checked',
      who: 'bear', mood: 'think', line: (e) => `Also account for who published results, on both sides: about <strong>${e}</strong> a day. Smaller, and now the range includes zero.` },
    { code: 'P2', label: 'Ignore peers: own history only', axis: 'Ignore<br>peers',
      who: 'bear', mood: 'point', line: (e) => `Forget the peers and compare advertisers only with their own other years: about <strong>${e}</strong> a day. So most of the fair gap came from the <strong>peers trading less</strong>.` },
  ];
  let selectedModel = 'D1';
  let selectedOutcome = 'win';
  let excludeBP = false;
  let selectedRule = 'legend';

  function fail(id) {
    $('data-error').hidden = false;
    if (id && $(id)) { $(id).textContent = 'Chart unavailable. See the notebook for the full results.'; $(id).style.minHeight = '0'; }
  }
  function checkData() {
    if (!S) throw new Error('Missing story data');
    const required = { sb_ladder: ['label', 'coef', 'lo', 'hi', 'n'], wc_result: ['label', 'mean', 'lo', 'hi', 'n'], sponsors: ['sponsor', 'ticker', 'year', 'effect', 'role'],
      tests: ['test', 'p', 'p_adj'], wc_scatter: ['cav_rel', 'result', 'label'], indicator: ['year', 'ret', 'nfc', 'winner'] };
    for (const [key, fields] of Object.entries(required)) {
      const section = S[key];
      if (!section || !fields.every((f) => Array.isArray(section[f]))) throw new Error(`Missing ${key} fields`);
      if (!fields.every((f) => section[f].length === section[fields[0]].length)) throw new Error(`Misaligned ${key} fields`);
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
      height: small ? 290 : 320, showlegend: false,
      hoverlabel: { font: { size: 14, family: 'Archivo, Arial, sans-serif', color: C.wash }, bgcolor: C.ink, bordercolor: C.ink },
      xaxis: { fixedrange: true, gridcolor: C.grid, zerolinecolor: C.ink, zerolinewidth: 1, automargin: true },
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
  const timesAxis = (lo, hi) => {
    const vals = [0.125, 0.25, 0.5, 1, 2, 4, 8].filter((v) => v >= lo * 0.99 && v <= hi * 1.01);
    const text = { 0.125: '⅛×', 0.25: '¼×', 0.5: '½×', 1: '1×', 2: '2×', 4: '4×', 8: '8×' };
    return { type: 'log', range: [Math.log10(lo), Math.log10(hi)], tickvals: vals, ticktext: vals.map((v) => text[v]), zeroline: false };
  };
  const DISPLAY = 'Big Shoulders, Arial Narrow, sans-serif';
  const label = (x, y, text, color, extra = {}) => ({ x, y, text, showarrow: false, font: { family: DISPLAY, size: 16, color }, ...extra });
  const setEstimate = (id, text, who) => { const el = $(id); el.textContent = text; el.classList.toggle('is-bull', who === 'bull'); el.classList.toggle('is-bear', who === 'bear'); };
  const jitter = (i, amp) => ((Math.abs(Math.sin(i * 12.9898) * 43758.5453) % 1) - 0.5) * 2 * amp;

  /* 1a. The earnings trap */
  function drawEarnings() {
    const B = S.sb_blocks;
    const order = [0, 1, 2, 3];
    const names = ['All years', 'Neither side<br>reports', 'Advertiser<br>reports', 'Only a peer<br>reports'];
    const tr = (side, name, color, short) => ({
      type: 'bar', orientation: 'h', name, y: order.map((i) => names[i]), x: order.map((i) => perDay(B[side].mean[i], 3)),
      marker: { color, line: { width: 0 } },
      text: order.map((i, k) => `${k === 0 ? `${short} ` : ''}${signed(perDay(B[side].mean[i], 3))}%`),
      textposition: 'outside', cliponaxis: false, textfont: { family: DISPLAY, size: 15, color: color === C.grey ? C.muted : color },
      customdata: order.map((i) => [perDay(B[side].ci_low[i], 3), perDay(B[side].ci_high[i], 3), B[side].n[i]]),
      hovertemplate: `${name}<br>%{x:+.0f}% per day<br>95% interval: %{customdata[0]:+.0f}% to %{customdata[1]:+.0f}%<br>%{customdata[2]} company-years<extra></extra>`,
    });
    return plot('chart-earn', [tr('ad', 'Years with an ad', C.amber, 'with an ad'), tr('nonad', 'Years without an ad', C.grey, 'no ad')], {
      barmode: 'group', bargap: 0.28, bargroupgap: 0.08,
      margin: { l: window.innerWidth < 680 ? 96 : 110, r: 30 },
      xaxis: { ticksuffix: '%', range: [-40, 34], showgrid: false, zerolinecolor: C.muted, title: { text: 'Gap to peers, per day', font: { size: 14 } } },
      yaxis: { autorange: 'reversed', showgrid: false },
    });
  }

  /* 1b. Super Bowl: change the comparison */
  function drawSuperBowl() {
    const d = S.sb_ladder;
    const value = (field) => models.map((m) => perDay(d[field][m.index], 3));
    const m = models.find((item) => item.code === selectedModel);
    const est = perDay(d.coef[m.index], 3);
    const text = `${signed(est)}%`;
    window.GAME.sb = { label: m.label, value: text };
    window.dispatchEvent(new Event('game:sb'));
    setEstimate('sb-estimate', `${text} per day`, m.code === 'A' ? 'bull' : 'bear');
    talk('sb-talk', m.who, m.mood, `<p>${m.line(text)}</p>`);
    document.querySelectorAll('[data-model]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.model === selectedModel)));
    const vals = value('coef'), lo = value('lo'), hi = value('hi');
    return plot('chart-sb', [{
      type: 'scatter', mode: 'markers', x: vals, y: models.map((x) => x.axis),
      marker: { color: models.map((x) => (x.code === 'A' ? C.amber : C.mint)), size: models.map((x) => (x.code === selectedModel ? 21 : 13)),
        opacity: models.map((x) => (x.code === selectedModel ? 1 : 0.7)), line: { color: models.map((x) => (x.code === selectedModel ? C.ink : C.wash)), width: models.map((x) => (x.code === selectedModel ? 3 : 2)) } },
      error_x: { type: 'data', symmetric: false, array: hi.map((v, i) => v - vals[i]), arrayminus: vals.map((v, i) => v - lo[i]), color: C.muted, thickness: 2, width: 6 },
      customdata: vals.map((v, i) => [lo[i], hi[i], d.n[models[i].index]]),
      hovertemplate: '%{x:+.1f}% per day<br>95% interval: %{customdata[0]:+.1f}% to %{customdata[1]:+.1f}%<br>%{customdata[2]} company-years<extra></extra>',
    }], {
      margin: { l: window.innerWidth < 680 ? 96 : 110, t: 30 },
      xaxis: { ticksuffix: '%', showgrid: false, zerolinecolor: C.muted, title: { text: 'Extra trading per day', font: { size: 14 } } },
      yaxis: { autorange: 'reversed', showgrid: false },
      annotations: [
        label(0, 1.07, 'no effect', C.muted, { yref: 'paper', xanchor: 'center' }),
        label(est, models.findIndex((x) => x.code === selectedModel), text, m.code === 'A' ? C.amber : C.mint, { yshift: 22 }),
      ],
    });
  }

  /* Half-time: the Super Bowl indicator */
  function indicatorRows() {
    const I = S.indicator;
    return I.year.map((year, i) => {
      const up = I.ret[i] > 0;
      const right = selectedRule === 'legend' ? I.nfc[i] === up : up;
      return { year, ret: I.ret[i], nfc: I.nfc[i], winner: I.winner[i], right };
    });
  }
  function drawIndicator() {
    const rows = indicatorRows();
    const hits = rows.filter((r) => r.right).length;
    setEstimate('ind-score', `${hits} / ${rows.length}`, selectedRule === 'legend' ? 'bull' : 'bear');
    $('ind-insight').textContent = selectedRule === 'legend' ? 'years called correctly by the legend' : 'years called correctly by always saying "up"';
    document.querySelectorAll('[data-rule]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.rule === selectedRule)));
    const nfc = rows.filter((r) => r.nfc), afc = rows.filter((r) => !r.nfc);
    const mean = (a) => a.reduce((s, r) => s + r.ret, 0) / a.length;
    const pct = (n) => Math.round((100 * n) / rows.length);
    if (selectedRule === 'legend') {
      talk('ind-talk', 'bull', 'shock', `<p>Only <strong>${hits} of ${rows.length}</strong> years right (${pct(hits)}%)? And the market did slightly <em>better</em> after AFC wins (${signed(mean(afc), 1)}%) than after NFC wins (${signed(mean(nfc), 1)}%)!</p>`);
    } else {
      talk('ind-talk', 'bear', 'smile', `<p>Saying "stocks go up" every single year gets <strong>${hits} of ${rows.length}</strong> right (${pct(hits)}%). The legend does worse than not trying at all.</p>`);
    }
    return plot('chart-ind', [{
      type: 'bar', x: rows.map((r) => r.year), y: rows.map((r) => r.ret),
      marker: { color: rows.map((r) => (r.right ? (selectedRule === 'legend' ? C.amber : C.mint) : '#23404a')), line: { width: 0 } },
      customdata: rows.map((r) => [r.winner, r.nfc ? 'NFC' : 'AFC', r.right ? 'rule was right' : 'rule was wrong']),
      hovertemplate: '%{x}: %{y:+.1f}%<br>Winner: %{customdata[0]} (%{customdata[1]})<br>%{customdata[2]}<extra></extra>',
    }], {
      bargap: 0.18,
      xaxis: { tickmode: 'linear', dtick: 4, showgrid: false },
      yaxis: { ticksuffix: '%', showgrid: false, zerolinecolor: C.muted, title: { text: 'Return to year end', font: { size: 14 } } },
      annotations: [label(2008, -32.9, '2008 crash', C.muted, { yshift: -14 })],
    });
  }

  /* 2. World Cup: every team-match */
  const OUT = { win: 'W', draw: 'D', loss: 'L' };
  const WC_LINES = {
    win: ['bull', 'sad', '<p>A win changes nothing? Where\'s my party?</p>'],
    draw: ['bull', 'talk', '<p>A draw: nothing either. Fair enough, nobody celebrates a draw.</p>'],
    loss: ['bull', 'shock', '<p>After a <strong>loss</strong>, about <strong>{e}</strong> a day?! People trade more when their team loses?</p>'],
  };
  function drawWorldCup() {
    const d = S.wc_result, W = S.wc_scatter;
    const sel = d.label.indexOf(selectedOutcome);
    const est = `${signed(perDay(d.mean[sel], 2))}%`;
    setEstimate('wc-estimate', `${est} per day`, 'bear');
    $('wc-insight').textContent = `${d.n[sel]} team-matches. Average after a ${selectedOutcome}, over two trading days${selectedOutcome === 'loss' ? '. Its range just stays above zero.' : '. Its range includes zero.'}`;
    const [who, mood, line] = WC_LINES[selectedOutcome];
    talk('wc-talk', who, mood, line.replace('{e}', est));
    document.querySelectorAll('[data-outcome]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.outcome === selectedOutcome)));
    const rows = ['win', 'draw', 'loss'];
    const yName = { win: 'Win', draw: 'Draw', loss: 'Loss' };
    const traces = rows.map((r, k) => {
      const idx = W.result.map((res, i) => (res === OUT[r] ? i : -1)).filter((i) => i >= 0);
      const on = r === selectedOutcome;
      return {
        type: 'scatter', mode: 'markers', x: idx.map((i) => Math.exp(W.cav_rel[i] / 2)), y: idx.map((i) => k + jitter(i, 0.3)),
        marker: { size: on ? 8 : 6, color: on ? C.mint : C.grey, opacity: on ? 0.85 : 0.3, line: { width: 0 } },
        text: idx.map((i) => W.label[i]), hovertemplate: `%{text}<br>${yName[r]}: %{x:.2f}× normal per day<extra></extra>`,
      };
    });
    traces.push({
      type: 'scatter', mode: 'markers', x: rows.map((r) => Math.exp(d.mean[d.label.indexOf(r)] / 2)), y: [0, 1, 2],
      marker: { symbol: 'line-ns', size: 46, line: { color: C.ink, width: 4 } },
      customdata: rows.map((r) => `${signed(perDay(d.mean[d.label.indexOf(r)], 2))}%`),
      hovertemplate: 'Average: %{customdata} per day<extra></extra>',
    });
    return plot('chart-wc', traces, {
      margin: { l: 60 },
      xaxis: { ...timesAxis(0.09, 11), showgrid: false, title: { text: 'Trading vs funds not playing, per day', font: { size: 14 } } },
      yaxis: { tickvals: [0, 1, 2], ticktext: ['Win', 'Draw', 'Loss'], range: [2.6, -0.75], showgrid: false, zeroline: false, tickfont: { family: DISPLAY, size: 17, color: C.ink } },
      shapes: [{ type: 'line', x0: 1, x1: 1, y0: 0, y1: 1, yref: 'paper', line: { color: C.muted, dash: 'dot', width: 1 } }],
      annotations: [label(0, -0.68, 'as usual', C.muted, { xanchor: 'center' }),
        ...rows.map((r, k) => label(Math.log10(Math.exp(d.mean[d.label.indexOf(r)] / 2)), k, `${signed(perDay(d.mean[d.label.indexOf(r)], 2))}%`, r === selectedOutcome ? C.ink : C.muted, { xanchor: 'left', xshift: 8, yshift: 18 }))],
    });
  }

  /* 3. Sponsors */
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
    $('bp-toggle').textContent = excludeBP ? 'Put BP back' : 'Remove BP in 2010';
    setEstimate('sp-estimate', times(Math.exp(mean)), excludeBP ? 'bear' : 'bull');
    $('sponsor-insight').textContent = `Average over ${rows.length} sponsor-tournaments, compared with the same weeks in the years before and after.`;
    if (excludeBP) {
      talk('sp-talk', 'bear', 'stern', `<p>That dot was <strong>BP</strong>, during the <strong>Deepwater Horizon oil spill</strong>, right in the middle of the 2010 World Cup. Take it out and the average drops to <strong>${times(Math.exp(mean))}</strong>: no more trading than usual.</p>`);
    } else {
      talk('sp-talk', 'bull', 'happy', '<p>See the amber dot on the far right? Several times its usual volume during the tournament. <strong>Football fever!</strong></p>');
    }
    return plot('chart-sponsors', [{
      type: 'scatter', mode: 'markers', x: rows.map((r) => Math.exp(r.effect)), y: rows.map((r, i) => jitter(i + 3, 0.32)),
      marker: { size: 13, color: rows.map((r) => (r.ticker === 'BP' && r.year === 2010 ? C.amber : C.mint)), opacity: 0.9, line: { color: C.wash, width: 1.5 } },
      text: rows.map((r) => `${r.name}, ${r.year}`),
      hovertemplate: '%{text}<br>%{x:.2f}× the volume of other years<extra></extra>',
    }], {
      margin: { l: 25, r: 25, t: 38 },
      xaxis: { ...timesAxis(0.3, 9), showgrid: false, title: { text: 'Trading during the World Cup vs other years', font: { size: 14 } } },
      yaxis: { range: [-0.6, 0.6], visible: false },
      shapes: [{ type: 'line', x0: Math.exp(mean), x1: Math.exp(mean), y0: 0, y1: 1, yref: 'paper', line: { color: excludeBP ? C.mint : C.ink, dash: 'dot', width: 2 } }],
      annotations: [label(Math.log10(Math.exp(mean)), 1.06, `average ${times(Math.exp(mean))}`, excludeBP ? C.mint : C.ink, { yref: 'paper' }),
        ...rows.map((r, i) => ({ r, y: jitter(i + 3, 0.32) })).filter((o) => o.r.ticker === 'BP' && o.r.year === 2010)
          .map((o) => label(Math.log10(Math.exp(o.r.effect)), o.y, 'BP, 2010', C.amber, { yshift: 18 }))],
    });
  }

  /* Tables in the post-game section, and the full-time lamps */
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
      addRow(headline, [`Super Bowl: ${m.label}`, `${signed(perDay(d.coef[i], 3), 1)}% per day`, `${signed(perDay(d.lo[i], 3), 1)}% to ${signed(perDay(d.hi[i], 3), 1)}%`, d.n[i]]);
    });
    ['win', 'draw', 'loss', 'group-stage loss', 'knockout loss (eliminated)'].forEach((r) => {
      const d = S.wc_result, i = d.label.indexOf(r);
      if (i < 0) return;
      addRow(headline, [`World Cup: after a ${r.replace(' (eliminated)', '')}`, `${signed(perDay(d.mean[i], 2), 1)}% per day`, `${signed(perDay(d.lo[i], 2), 1)}% to ${signed(perDay(d.hi[i], 2), 1)}%`, d.n[i]]);
    });
    S.tests.test.forEach((name, i) => addRow($('test-values'), [name.replace(/\s+/g, ' '), S.tests.p[i] === null ? 'Unavailable' : S.tests.p[i].toFixed(3), S.tests.p_adj[i] === null ? 'Unavailable' : S.tests.p_adj[i].toFixed(3)]));
  }

  try { checkData(); fillTables(); } catch (error) {
    console.error('Story data validation failed', error);
    fail();
    document.querySelectorAll('.panel button, .shootout button').forEach((button) => { button.disabled = true; });
    return;
  }
  charts.set('chart-earn', drawEarnings);
  charts.set('chart-sb', drawSuperBowl);
  charts.set('chart-ind', drawIndicator);
  charts.set('chart-wc', drawWorldCup);
  charts.set('chart-sponsors', drawSponsors);
  document.querySelectorAll('[data-model]').forEach((b) => b.addEventListener('click', () => { selectedModel = b.dataset.model; drawSuperBowl(); }));
  document.querySelectorAll('[data-outcome]').forEach((b) => b.addEventListener('click', () => { selectedOutcome = b.dataset.outcome; drawWorldCup(); }));
  document.querySelectorAll('[data-rule]').forEach((b) => b.addEventListener('click', () => { selectedRule = b.dataset.rule; drawIndicator(); }));
  $('bp-toggle').addEventListener('click', () => { excludeBP = !excludeBP; drawSponsors(); });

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
  const drawAll = () => charts.forEach((draw) => draw());
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(drawAll); else drawAll();
  let resizeTimer;
  window.addEventListener('resize', () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(drawAll, 180); });
})();

/* ---------- Part 2: scroll engine (hero, scenes, jumbotron, score bug) ---------- */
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
  const sections = [...document.querySelectorAll('main > section[id]')].filter((s) => s !== hero);

  if (ticker) ticker.innerHTML += ticker.innerHTML;

  /* Jumbotron: project the text onto the screen quad with a homography. */
  const QUAD = [[0.336, 0.262], [0.758, 0.372], [0.757, 0.704], [0.317, 0.638]];
  const screen = $('#jumbo-screen');
  const jumbo = { label: $('#jumbo-label'), value: $('#jumbo-value'), sub: $('#jumbo-sub') };
  const jumboSteps = [...document.querySelectorAll('.ch-ads [data-jumbo]')];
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
  function setJumbo(step) {
    if (!step || !jumbo.value) return;
    let [label, value, sub] = step.dataset.jumbo.split('|');
    if (step.dataset.jumbo === '{sb}' || label === 'Fair comparison') {
      const g = window.GAME && window.GAME.sb;
      if (g) { label = 'Your comparison'; value = g.value; sub = 'per day, three trading days'; }
    }
    const key = `${label}|${value}|${sub}`;
    if (key === jumboShown) return;
    jumboShown = key;
    jumbo.label.textContent = label; jumbo.value.textContent = value; jumbo.sub.textContent = sub;
    const n = value.length;
    jumbo.value.style.fontSize = n <= 4 ? '' : n <= 6 ? '160px' : '118px';
  }

  let vh = window.innerHeight, geo = null;
  function measure() {
    vh = window.innerHeight;
    const top = (el) => el.getBoundingClientRect().top + window.scrollY;
    geo = {
      hero: { top: top(hero), h: hero.offsetHeight },
      chapters: chapters.map((c) => ({ el: c, top: top(c), h: c.offsetHeight, first: c.querySelector('.step-talk, .step-work') })),
      ticker: ticker ? { top: top(ticker), half: ticker.scrollWidth / 2 } : null,
      take: { top: top(takeaway), h: takeaway.offsetHeight },
      sections: sections.map((s) => ({ el: s, top: top(s) })),
      max: document.documentElement.scrollHeight - vh,
    };
    placeScreen();
  }

  /* Running Bull vs Bear score: each [data-score="bull,bear"] counts once it scrolls past mid-screen. */
  const scoreEls = [...document.querySelectorAll('[data-score]')];
  const scoreOut = { bull: document.getElementById('score-bull'), bear: document.getElementById('score-bear') };
  const fmtScore = (v) => { const w = Math.floor(v), h = v - w > 0.25; return w === 0 && h ? '½' : `${w}${h ? '½' : ''}`; };
  function updateScore() {
    let bull = 0, bear = 0;
    scoreEls.forEach((el) => {
      if (el.getBoundingClientRect().top < vh * 0.55) { const [a, b] = el.dataset.score.split(',').map(Number); bull += a; bear += b; }
    });
    [['bull', bull], ['bear', bear]].forEach(([k, v]) => {
      const out = scoreOut[k]; if (!out) return;
      const t = fmtScore(v);
      if (out.textContent !== t) { out.textContent = t; out.classList.remove('flash'); void out.offsetWidth; out.classList.add('flash'); }
    });
  }

  let current = null;
  function frame() {
    ticking = false;
    if (!geo) measure();
    const y = window.scrollY;

    const p = clamp((y - geo.hero.top) / Math.max(1, geo.hero.h - vh));
    if (motion) {
      hero.style.setProperty('--p', p.toFixed(4));
      hero.style.setProperty('--draw', ease(clamp((p - 0.03) / 0.6)).toFixed(4));
    }

    geo.chapters.forEach((c) => {
      const cp = clamp((y - c.top) / Math.max(1, c.h - vh));
      const first = c.first.getBoundingClientRect().top;
      const dim = 0.12 + 0.62 * clamp(1 - first / vh);
      c.el.style.setProperty('--cp', motion ? cp.toFixed(4) : 0);
      c.el.style.setProperty('--dim', dim.toFixed(3));
    });

    let jStep = jumboSteps[0];
    jumboSteps.forEach((s) => { if (s.getBoundingClientRect().top < vh * 0.55) jStep = s; });
    setJumbo(jStep);

    if (motion && geo.ticker && geo.ticker.half > 0) {
      const tx = -(((y - geo.ticker.top + vh) * 0.45) % geo.ticker.half + geo.ticker.half) % geo.ticker.half;
      ticker.style.setProperty('--tx', `${tx.toFixed(1)}px`);
    }
    if (motion) takeaway.style.setProperty('--tp', clamp((y + vh - geo.take.top) / (vh + geo.take.h * 0.5)).toFixed(4));

    progress.style.transform = `scaleX(${geo.max > 0 ? clamp(y / geo.max) : 0})`;
    updateScore();
    let found = null;
    geo.sections.forEach((s) => { if (s.top - vh * 0.45 <= y) found = s.el; });
    if (found !== current) {
      current = found;
      const link = found ? nav.querySelector(`a[href="#${found.id}"]`) : null;
      period.textContent = link ? link.dataset.period : 'Pre-game';
      chapterName.textContent = found && found.dataset.name ? found.dataset.name : 'Does Wall Street watch the game?';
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
  document.querySelectorAll('details').forEach((d) => d.addEventListener('toggle', () => { measure(); request(); }));
  if ('ResizeObserver' in window) { let ro; new ResizeObserver(() => { clearTimeout(ro); ro = setTimeout(() => { measure(); request(); }, 150); }).observe(document.body); }
  measure(); frame();

  const lamps = document.getElementById('lamps');
  if (lamps && 'IntersectionObserver' in window) {
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) { if (motion) lamps.classList.add('scan'); io.disconnect(); }
    }, { threshold: 0.6 });
    io.observe(lamps);
  }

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

/* ---------- Part 3: warm-up, Coca-Cola around the 2014 Super Bowl, built as you scroll ---------- */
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
    const bb = blText.getBBox();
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
      build(); request();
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

/* ---------- Part 4: the reader's bets ---------- */
(() => {
  'use strict';
  const form = document.getElementById('bets');
  if (!form) return;
  const KEY = 'ada60-bets';
  const Q = {
    sb: { right: 'little', words: { lot: 'a lot more', little: 'a little more', none: 'no differently' },
      ok: 'About 1 to 9% more a day, though not proven.', near: 'Fair enough, the data can\'t rule out "no difference" either.', no: 'A little more at most (1 to 9% a day), and not proven.' },
    wc: { right: 'loss', words: { win: 'a win', draw: 'a draw', loss: 'a loss' },
      ok: 'Losses, though the signal is weak.', no: 'It was losses, and only a weak hint at that.' },
    sp: { right: 'no', words: { yes: 'yes', no: 'no' },
      ok: 'No extra trading for sponsors, or for Nike.', no: 'Sponsors trade like in any other year.' },
  };
  const BULL = { sb: 'lot', wc: 'win', sp: 'yes' };
  let bets = {};
  try { bets = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) { bets = {}; }
  Object.entries(bets).forEach(([k, v]) => { const input = form.querySelector(`input[name="${k}"][value="${v}"]`); if (input) input.checked = true; });

  function render() {
    const n = Object.keys(bets).length;
    document.getElementById('bets-status').textContent = n === 0 ? 'No bets yet. You can also just scroll on.' : n < 3 ? `${n} of 3 bets placed.` : 'All three bets placed.';
    document.querySelectorAll('[data-bet-result]').forEach((el) => {
      const k = el.dataset.betResult, q = Q[k], b = bets[k];
      if (!b) { el.innerHTML = 'You didn\'t bet on this one. The Bull said <b>' + q.words[BULL[k]] + '</b>.'; return; }
      const right = b === q.right;
      const msg = right ? q.ok : (k === 'sb' && b === 'none' ? q.near : q.no);
      el.innerHTML = `You bet <b>${q.words[b]}</b>. <span class="${right ? 'ok' : 'no'}">${right ? 'Right.' : 'Not this time.'}</span> ${msg}`;
    });
    report();
  }

  /* The pundits react to your slip: the Bull grins when you agree with him, the Bear looks thoughtful when you don't. */
  const studioBull = document.querySelector('.studio-bull'), studioBear = document.querySelector('.studio-bear');
  function react(name, value) {
    if (!window.TALK || !studioBull) return;
    const agree = BULL[name] === value;
    window.TALK.setChar(studioBull, agree ? 'happy' : 'shock');
    window.TALK.setChar(studioBear, agree ? 'think' : 'smile');
  }

  /* Full time: a match report built from the page itself (verdicts, points) and your bets. */
  function report() {
    const box = document.getElementById('match-report');
    if (!box) return;
    const fmt = (v) => { const w = Math.floor(v), h = v - w > 0.25; return w === 0 && h ? '½' : `${w}${h ? '½' : ''}`; };
    const rows = [];
    let bullT = 0, bearT = 0;
    document.querySelectorAll('[data-score]').forEach((el) => {
      const [a, b] = el.dataset.score.split(',').map(Number); bullT += a; bearT += b;
      const sec = el.closest('section');
      const tag = sec && sec.querySelector('.chyron-tag');
      const period = sec && sec.id === 'takeaway' ? 'VAR review' : tag ? tag.firstChild.textContent.trim() : '';
      const topic = sec && sec.id === 'takeaway' ? '13 tests' : tag && tag.querySelector('span') ? tag.querySelector('span').textContent : '';
      const v = el.querySelector('.verdict');
      const verdict = v ? v.textContent.replace(/^\s*Verdict\s*/, '') : sec && sec.id === 'halftime' ? 'The legend was right 10 years out of 27.' : 'No test passes the correction.';
      const card = el.classList.contains('card-red') ? '#d9483b' : el.classList.contains('card-yellow') ? '#f2c230' : '#eaf2ee';
      const pt = a && b ? ['half', '½ – ½'] : a ? ['bull', 'Point Bull'] : ['bear', 'Point Bear'];
      rows.push(`<li><i class="mr-card" style="--card:${card}"></i><span class="mr-period">${period}<br><small>${topic}</small></span><span class="mr-verdict">${verdict}</span><span class="mr-pt ${pt[0]}">${pt[1]}</span></li>`);
    });
    const n = Object.keys(bets).length;
    const you = Object.entries(bets).filter(([k, v]) => Q[k].right === v).length;
    const bull = Object.entries(BULL).filter(([k, v]) => Q[k].right === v).length;
    const betLine = n ? `Your bets: <b>${you} of ${n}</b> right. The Bull's: <b>${bull} of 3</b>.` : 'You didn\'t place any bets. The Bull got <b>' + bull + ' of 3</b>.';
    box.innerHTML = `<div class="mr-score"><p class="mr-title">Match report</p>
      <p class="mr-final"><span class="b1"><small>Bull</small> ${fmt(bullT)}</span><i>–</i><span class="b2">${fmt(bearT)} <small>Bear</small></span></p>
      <p class="mr-bets">${betLine}</p></div><ol class="mr-rows">${rows.join('')}</ol>`;
  }
  form.addEventListener('change', (e) => {
    if (e.target.name) { bets[e.target.name] = e.target.value; react(e.target.name, e.target.value); }
    try { localStorage.setItem(KEY, JSON.stringify(bets)); } catch (err) { /* storage unavailable: keep in memory */ }
    render();
  });
  form.addEventListener('submit', (e) => e.preventDefault());
  render();
})();

/* ---------- Part 5: mini-game, spot the real Super Bowl Monday among 44 placebo dates ---------- */
(() => {
  'use strict';
  const S = window.STORY;
  const box = document.getElementById('placebo');
  if (!box || !S || !S.sb_placebo) return;
  const P = S.sb_placebo;
  const vals = P.did.map((v) => ({ v: (100 * v) / 3, real: false })).concat([{ v: (100 * P.real_did) / 3, real: true }]);
  // fixed shuffle so the real dot is not always last in tab order
  const order = vals.map((d, i) => ({ d, k: (Math.abs(Math.sin((i + 1) * 78.233) * 43758.5453) % 1) })).sort((a, b) => a.k - b.k).map((o) => o.d);
  const lo = -8, hi = 11;
  const text = document.getElementById('placebo-text');
  const revealBtn = document.getElementById('placebo-reveal');
  const fakeMax = Math.max(...P.did.map((v) => (100 * v) / 3));
  let done = false, buttons = [];

  function layoutDots() {
    box.querySelectorAll('.pdot, .placebo-axis, .placebo-zero, .pdot-label').forEach((n) => n.remove());
    const W = box.clientWidth, H = box.clientHeight, D = W < 500 ? 15 : 19;
    const px = (v) => 12 + ((v - lo) / (hi - lo)) * (W - 24);
    const placed = [];
    buttons = [];
    const sorted = [...order].sort((a, b) => a.v - b.v);
    sorted.forEach((d) => {
      const x = px(d.v);
      let yOff = 0;
      for (let k = 0; k < 40; k++) {
        const cand = (k % 2 ? 1 : -1) * Math.ceil(k / 2) * (D * 0.55);
        if (placed.every((q) => Math.hypot(q.x - x, q.y - cand) >= D)) { yOff = cand; break; }
      }
      placed.push({ x, y: yOff });
      d.x = x; d.y = H / 2 + yOff;
    });
    const zero = document.createElement('i'); zero.className = 'placebo-zero'; zero.style.left = `${px(0)}px`; box.append(zero);
    const axis = document.createElement('div'); axis.className = 'placebo-axis';
    [-5, 0, 5, 10].forEach((t) => { const s = document.createElement('span'); s.style.left = `${px(t)}px`; s.textContent = t === 0 ? '0%' : `${t > 0 ? '+' : '−'}${Math.abs(t)}%`; axis.append(s); });
    box.append(axis);
    order.forEach((d, i) => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'pdot'; b.style.left = `${d.x}px`; b.style.top = `${d.y}px`;
      b.setAttribute('aria-label', `Monday ${i + 1}`);
      b.addEventListener('click', () => pick(d, b));
      d.el = b; buttons.push(b); box.append(b);
    });
    if (done) showReal();
  }
  function showReal() {
    box.classList.add('done');
    const real = order.find((d) => d.real);
    real.el.classList.add('real');
    real.el.setAttribute('aria-label', 'The real Super Bowl Monday');
    const lab = document.createElement('span'); lab.className = 'pdot-label'; lab.textContent = 'Real Super Bowl Monday';
    lab.style.left = `${real.x}px`; lab.style.top = `${real.y}px`; box.append(lab);
    buttons.forEach((b) => b.setAttribute('tabindex', '-1'));
  }
  function pick(d, b) {
    if (done) return;
    done = true;
    b.classList.add('picked');
    showReal();
    const real = order.find((q) => q.real);
    const gapTxt = (real.v - fakeMax).toFixed(1);
    text.innerHTML = d.real
      ? `<strong>Spot on!</strong> The real Monday is the most extreme of all 45 (+${real.v.toFixed(1)}% a day), ahead of every fake Monday, though only by ${gapTxt} points.`
        : `Not that one. The real Monday is the mint dot: further right than all 44 fakes (+${real.v.toFixed(1)}% a day vs at most +${fakeMax.toFixed(1)}%). That's what a real effect should look like.`;
    revealBtn.hidden = true;
  }
  revealBtn.addEventListener('click', () => {
    if (done) return;
    done = true; showReal();
    const real = order.find((q) => q.real);
    text.innerHTML = `The real Monday is the mint dot: further right than all 44 fakes (+${real.v.toFixed(1)}% a day vs at most +${fakeMax.toFixed(1)}%). That's what a real effect should look like.`;
    revealBtn.hidden = true;
  });
  let t; window.addEventListener('resize', () => { clearTimeout(t); t = setTimeout(layoutDots, 150); });
  layoutDots();
})();

/* ---------- Part 6: the VAR review, 13 tests as a penalty shootout ---------- */
(() => {
  'use strict';
  const S = window.STORY;
  const pitch = document.querySelector('.pitch');
  if (!pitch || !S || !S.tests || !window.TALK) return;
  const T = S.tests;
  const $ = (id) => document.getElementById(id);
  const say = (who, mood, html) => window.TALK.setTalk($('var-talk'), who, mood, html);
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const NAMES = ['Super Bowl: Bull\'s comparison (vs peers)', 'Super Bowl: fair comparison (main)', 'Super Bowl: fair + earnings checked', 'Super Bowl: ignore peers',
    'Super Bowl: ignore peers + earnings', 'World Cup: after a win', 'World Cup: after a loss', 'World Cup: win vs draw (model)', 'World Cup: loss vs draw (model)',
    'World Cup: extra for a knockout loss', 'Sponsors: FIFA sponsors', 'Sponsors: Nike', 'Half-time: the Super Bowl legend'];
  const tests = T.test.map((raw, i) => ({ name: T.test.length === NAMES.length ? NAMES[i] : raw.replace(/\s+/g, ' '), p: T.p[i], padj: T.p_adj[i], i }));
  const keeper = pitch.querySelector('.keeper');
  const pose = (m) => window.TALK.setChar(keeper, m);
  const lockHint = document.getElementById('lock-hint');
  const ballsBox = $('balls');
  const list = $('shot-list');
  const count = $('goal-count');
  const btnShoot = $('btn-shoot'), btnLuck = $('btn-luck'), btnVar = $('btn-var');
  const rnd = (i, s) => Math.abs(Math.sin((i + 1) * s) * 43758.5453) % 1;
  let goals = 0;

  tests.forEach((t, i) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'ball';
    b.style.left = `${8 + (i * 84) / (tests.length - 1)}%`; b.style.top = '88%';
    b.title = `${t.name}: p = ${t.p.toFixed(3)}`;
    b.innerHTML = `<span>${i + 1}</span>`;
    b.setAttribute('aria-label', `Shot ${i + 1}: ${t.name}`);
    t.ball = b; ballsBox.append(b);
    const li = document.createElement('li');
    li.innerHTML = `<span class="nm"></span><span class="pv">p = ${t.p.toFixed(3)}</span><span class="pa"></span><span class="st">–</span>`;
    li.querySelector('.nm').textContent = t.name;
    t.li = li; list.append(li);
    const on = (v) => { b.classList.toggle('active', v); li.classList.toggle('active', v); };
    b.addEventListener('mouseenter', () => on(true)); b.addEventListener('mouseleave', () => on(false));
    b.addEventListener('focus', () => on(true)); b.addEventListener('blur', () => on(false));
    li.addEventListener('mouseenter', () => on(true)); li.addEventListener('mouseleave', () => on(false));
  });

  const wait = (ms) => new Promise((r) => setTimeout(r, reduce ? 0 : ms));
  async function shoot() {
    btnShoot.disabled = true; btnShoot.dataset.done = '';
    say('bull', 'happy', '<p>Here we go…</p>');
    let saveSide = 0;
    for (const t of tests) {
      const b = t.ball; b.classList.add('flying');
      if (t.p < 0.05) {
        const left = rnd(t.i, 12.9) < 0.5 ? 18 + rnd(t.i, 3.1) * 18 : 64 + rnd(t.i, 7.7) * 18;
        b.style.left = `${left}%`; b.style.top = `${16 + rnd(t.i, 5.3) * 34}%`;
        keeper.style.left = left < 50 ? '62%' : '38%';
        b.classList.add('goal-in'); goals++; count.textContent = goals; pose('think');
        t.li.classList.add('is-goal'); t.li.querySelector('.st').textContent = 'Goal';
      } else if (t.p < 0.3) {
        const left = 42 + (saveSide++ % 2) * 16;
        keeper.style.left = `${left}%`;
        b.style.left = `${left}%`; b.style.top = '40%'; pose('smile');
        await wait(260); b.classList.add('missed'); b.style.top = '70%';
        t.li.querySelector('.st').textContent = 'Saved';
      } else {
        const side = rnd(t.i, 9.1) < 0.5;
        b.style.left = side ? '4%' : '96%'; b.style.top = `${8 + rnd(t.i, 2.2) * 20}%`;
        keeper.style.left = '50%';
        await wait(200); b.classList.add('missed');
        t.li.querySelector('.st').textContent = 'Wide';
      }
      await wait(360);
    }
    keeper.style.left = '50%'; pose('stern');
    if (lockHint) lockHint.hidden = true;
    say('bull', 'happy', `<p>${goals} goals. Two for the Super Bowl ads, one for World Cup losses. Bull wins!</p>`);
    btnLuck.disabled = false; btnVar.disabled = false;
  }

  function luck() {
    const season = () => Array.from({ length: tests.length }, () => Math.random() < 0.05);
    const one = season(), k = one.filter(Boolean).length;
    let atLeastOne = 0; const N = 2000;
    for (let s = 0; s < N; s++) if (season().some(Boolean)) atLeastOne++;
    const share = Math.round((100 * atLeastOne) / N);
    const dots = one.map((g) => `<i class="${g ? 'in' : ''}"></i>`).join('');
    say('bear', 'point', `<p>Here's a made-up season with <strong>no real effect at all</strong>: ${k} of 13 went in by luck.</p><p class="fake-season" aria-hidden="true">${dots}</p><p>Over 2,000 made-up seasons, <strong>${share}%</strong> score at least once. With 13 shots, a lucky goal or two is normal. Press it again, or call VAR.</p>`);
  }

  async function review() {
    btnVar.disabled = true; btnLuck.disabled = true; btnVar.dataset.done = ''; btnLuck.dataset.done = '';
    say('bear', 'stern', '<p>VAR is checking every goal, knowing we took 13 shots…</p>');
    pose('point');
    tests.forEach((t) => { t.li.querySelector('.pa').textContent = `adj. ${t.padj.toFixed(3)}`; });
    for (const t of tests.filter((x) => x.p < 0.05)) {
      await wait(700);
      if (t.padj >= 0.05) {
        t.ball.classList.remove('goal-in'); t.ball.classList.add('disallowed');
        goals--; count.textContent = goals;
        t.li.classList.remove('is-goal'); t.li.classList.add('is-off'); t.li.querySelector('.st').textContent = 'No goal';
      } else {
        t.li.querySelector('.st').textContent = 'Goal stands';
      }
    }
    const close = [...tests].sort((a, b) => a.padj - b.padj).slice(0, 3);
    const stands = tests.filter((t) => t.padj < 0.05).length;
    await wait(400);
    pose('smile');
    say('bear', stands ? 'smile' : 'stern', stands
      ? `<p>After the review, ${stands} goal${stands > 1 ? 's' : ''} still stand${stands > 1 ? 's' : ''}.</p>`
      : `<p>No goal stands. After the correction for 13 shots (Benjamini–Hochberg), the closest calls are the two Super Bowl comparisons (adjusted p = ${close[0].padj.toFixed(3)}) and the World Cup loss (${close[2].padj.toFixed(3)}). Close, but not enough.</p>`);
  }
  btnShoot.addEventListener('click', shoot);
  btnLuck.addEventListener('click', luck);
  btnVar.addEventListener('click', review);
})();

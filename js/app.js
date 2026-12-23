// SwimTracker dashboard. One IIFE, state at top, render() rebuilds the page.
(() => {
  const S = window.SwimStore;
  const KEY = 'swimtracker.v1';
  const state = {
    store: S.empty(),
    memberId: null,
    view: 'event',        // 'event' = one event over time, 'stroke' = pace per 25 across distances
    event: null,
    stroke: null,
    cmpA: null, cmpB: null,  // compare view selections
    evA: null, evB: null,    // "Compare events" tab
    cutSex: null, cutGroup: 'auto',   // "Next cuts" card: standards table to use
  };

  // ---------- storage (browser only; the page still works without it) ----------
  function load() {
    try { const raw = localStorage.getItem(KEY); if (raw) state.store = JSON.parse(raw); } catch {}
    try { const ui = JSON.parse(localStorage.getItem(KEY + '.ui') || '{}'); Object.assign(state, pick(ui, ['memberId', 'view', 'event', 'stroke', 'cmpA', 'cmpB', 'evA', 'evB', 'cutSex', 'cutGroup'])); } catch {}
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(state.store)); } catch {}
    saveUi();
  }
  function saveUi() {
    try { localStorage.setItem(KEY + '.ui', JSON.stringify(pick(state, ['memberId', 'view', 'event', 'stroke', 'cmpA', 'cmpB', 'evA', 'evB', 'cutSex', 'cutGroup']))); } catch {}
  }
  const pick = (o, ks) => Object.fromEntries(ks.filter(k => o[k] !== undefined).map(k => [k, o[k]]));

  // Optional published data (data/store.json) when nothing is saved in this browser.
  async function loadPublished() {
    if (Object.keys(state.store.swimmers || {}).length) return;
    try {
      const r = await fetch('data/store.json', { cache: 'no-store' });
      if (r.ok) { state.store = await r.json(); render(); }
    } catch {}
  }

  // ---------- small DOM helper (text always via textContent) ----------
  function h(tag, attrs, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (const k of kids.flat()) if (k != null && k !== false) el.append(k.nodeType ? k : document.createTextNode(String(k)));
    return el;
  }
  const svgNS = 'http://www.w3.org/2000/svg';
  function s(tag, attrs, text) {
    const el = document.createElementNS(svgNS, tag);
    for (const [k, v] of Object.entries(attrs || {})) if (v != null) el.setAttribute(k, v);
    if (text != null) el.textContent = text;
    return el;
  }

  const fmtDate = (d, opts) => d ? new Date(d + 'T12:00:00').toLocaleDateString(undefined, opts || { month: 'short', day: 'numeric', year: 'numeric' }) : '';
  const fmtChange = c => c == null ? '' : (c < 0 ? '−' + Math.abs(c).toFixed(2) : '+' + c.toFixed(2));
  const timeText = sw => sw.time + (sw.converted ? '*' : '');
  const pbBadge = sw => sw.pb ? h('span', { class: 'pb', title: sw.first ? 'First time swimming this event' : 'Personal best' }, sw.first ? 'NEW' : 'PB') : null;

  // ---------- render ----------
  function swimmer() {
    const all = state.store.swimmers || {};
    const ids = Object.keys(all);
    if (!ids.length) return null;
    if (!all[state.memberId]) state.memberId = ids[0];
    return all[state.memberId];
  }

  function render() {
    chartHides.forEach(f => f()); chartHides.clear();
    const sw = swimmer();
    const main = document.getElementById('main');
    main.replaceChildren();
    document.getElementById('name').textContent = sw ? (sw.member.shortName || sw.member.fullName || 'Swimmer') : 'SwimTracker';
    const meta = document.getElementById('meta');
    meta.replaceChildren();
    if (!sw) {
      main.append(h('div', { class: 'card empty' },
        h('h2', null, 'No times yet'),
        h('p', { class: 'muted' }, 'Install the pull button, use it on the swimmer\'s USA Swimming Data Hub page, then import the saved file here.'),
        h('p', null, h('a', { class: 'btn', href: 'install.html' }, 'Set up the pull button'), ' ', h('button', { class: 'primary', onclick: openImport }, 'Import'))));
      return;
    }
    const a = S.analyze(sw);
    const lastPull = sw.pulls[sw.pulls.length - 1];
    meta.append([sw.member.clubName, sw.member.lscCode, sw.member.swimmerAge ? 'age ' + sw.member.swimmerAge : null]
      .filter(Boolean).join(' · ') + (lastPull ? ' · updated ' + fmtDate(lastPull.pulledAt.slice(0, 10)) : ''));

    const ids = Object.keys(state.store.swimmers);
    if (ids.length > 1) {
      main.append(h('div', { class: 'chips' }, ids.map(id => {
        const m = state.store.swimmers[id].member;
        return h('button', { class: 'chip' + (id === state.memberId ? ' on' : ''), onclick: () => { state.memberId = id; saveUi(); render(); } }, m.shortName || m.fullName || id);
      })));
    }

    main.append(tiles(a));
    main.append(meetSummaryCard(a));
    main.append(chartCard(a));
    main.append(cutsCard(a, sw));
    main.append(compareCard(a));
    main.append(bestTable(a));
    main.append(meetList(a));
  }

  function tiles(a) {
    const last = a.meets[0];
    const lastBests = last ? last.swims.filter(x => x.pb).length : 0;
    const drops = a.swims.filter(x => x.pb && !x.first);
    const biggest = drops.reduce((b, x) => (!b || x.change < b.change ? x : b), null);
    const tile = (label, value, sub) => h('div', { class: 'tile' }, h('div', { class: 'label' }, label), h('div', { class: 'value' }, value), sub ? h('div', { class: 'sub' }, sub) : null);
    return h('div', { class: 'tiles' },
      tile('Meets', String(a.meets.length), a.meets.length ? fmtDate(a.meets[a.meets.length - 1].start, { month: 'short', year: 'numeric' }) + ' – ' + fmtDate(a.meets[0].start, { month: 'short', year: 'numeric' }) : ''),
      tile('Swims', String(a.swims.length), a.events.length + ' events'),
      tile('Last meet', last ? lastBests + ' of ' + last.swims.length : '–', last ? 'best times · ' + fmtDate(last.start, { month: 'short', day: 'numeric' }) : ''),
      tile('Biggest drop', biggest ? fmtChange(biggest.change) + ' s' : '–', biggest ? S.eventName(biggest.event) + ' · ' + fmtDate(biggest.date, { month: 'short', year: 'numeric' }) : ''));
  }

  // ---------- chart card ----------
  const SERIES = ['var(--s1)', 'var(--s2)', 'var(--s3)'];   // categorical slots 1-3 (validated all-pairs)
  const SHAPES = ['circle', 'square', 'diamond'];

  function chartCard(a) {
    const card = h('section', { class: 'card' });
    const strokes = [...new Set(a.events.map(e => e.best.stroke))];
    if (!a.events.some(e => e.event === state.event)) state.event = (a.events.slice().sort((x, y) => y.count - x.count)[0] || {}).event;
    if (!strokes.includes(state.stroke)) state.stroke = S.parseEvent(state.event).stroke || strokes[0];

    const tabs = h('div', { class: 'chips seg', role: 'tablist' },
      h('button', { class: 'chip' + (state.view === 'event' ? ' on' : ''), role: 'tab', onclick: () => { state.view = 'event'; saveUi(); render(); } }, 'By event'),
      h('button', { class: 'chip' + (state.view === 'stroke' ? ' on' : ''), role: 'tab', onclick: () => { state.view = 'stroke'; saveUi(); render(); } }, 'By stroke (all distances)'),
      h('button', { class: 'chip' + (state.view === 'events' ? ' on' : ''), role: 'tab', onclick: () => { state.view = 'events'; saveUi(); render(); } }, 'Compare events'));
    card.append(h('div', { class: 'cardhead' }, h('h2', null, 'Times over time'), tabs));

    if (state.view === 'events') {
      compareEvents(a, card);
    } else if (state.view === 'stroke') {
      card.append(h('div', { class: 'chips' }, strokes.map(st => h('button', {
        class: 'chip' + (st === state.stroke ? ' on' : ''), onclick: () => { state.stroke = st; saveUi(); render(); }
      }, S.STROKES[st] || st))));
      const evs = a.events.filter(e => e.best.stroke === state.stroke).sort((x, y) => x.best.distance - y.best.distance);
      const series = evs.map((e, i) => ({
        label: e.best.distance + ' ' + e.best.course, color: SERIES[i % 3], shape: SHAPES[i % 3],
        points: e.swims.map(x => ({ x: x.date, y: x.secs / (x.distance / 25), swim: x })),
      }));
      const n = series.reduce((t, x) => t + x.points.length, 0);
      card.append(h('p', { class: 'muted small' },
        'Pace per 25 (time ÷ number of 25s), so 25s, 50s and 100s of ' + (S.STROKES[state.stroke] || state.stroke) +
        ' share one chart. Longer races are naturally a little slower per 25, so compare each distance\'s own trend. Higher on the chart = faster. ' + n + ' swims.'));
      if (evs.length > 3) card.append(h('p', { class: 'muted small' }, 'Showing the three shortest distances.'));
      card.append(chart(series.slice(0, 3), { yLabel: 's per 25', yFmt: v => v.toFixed(1) + ' s', tipFmt: p => timeText(p.swim) + ' (' + S.eventName(p.swim.event) + ') · ' + p.y.toFixed(2) + ' s per 25' }));
      card.append(historyTable(evs.flatMap(e => e.swims).sort((x, y) => (x.date < y.date ? 1 : -1)), true));
    } else {
      card.append(h('div', { class: 'chips' }, a.events.map(e => h('button', {
        class: 'chip' + (e.event === state.event ? ' on' : ''), onclick: () => { state.event = e.event; saveUi(); render(); }
      }, e.name.replace(/ (SCY|SCM|LCM)$/, '') + ' (' + e.count + ')'))));
      const e = a.events.find(x => x.event === state.event);
      if (!e) return card;
      card.append(h('p', { class: 'muted small' }, e.name + ' · best ' + timeText(e.best) + ' · ' + e.count + ' swim' + (e.count === 1 ? '' : 's') + '. Higher on the chart = faster.'));
      if (e.count < 2) card.append(h('p', { class: 'muted small' }, 'Only one swim so far. Try "By stroke" to see it next to the other ' + (S.STROKES[e.best.stroke] || '') + ' distances.'));
      card.append(chart([{ label: e.name, color: SERIES[0], shape: 'circle', points: e.swims.map(x => ({ x: x.date, y: x.secs, swim: x })) }],
        { yFmt: v => S.fmtSecs(v), tipFmt: p => timeText(p.swim), single: true }));
      card.append(historyTable(e.swims.slice().reverse(), false));
    }
    return card;
  }

  // Line chart, time on x, seconds on y with faster (smaller) at the top.
  function chart(series, opt) {
    const wrap = h('div', { class: 'chart' });
    const pts = series.flatMap((sr, si) => sr.points.filter(p => p.x && p.y != null).map(p => Object.assign({ si, t: Date.parse(p.x + 'T12:00:00') }, p)));
    if (!pts.length) { wrap.append(h('p', { class: 'muted' }, 'No times to chart.')); return wrap; }
    const legend = series.length > 1 ? h('div', { class: 'legend' }, series.map(sr => h('span', null, markerSvg(sr.shape, sr.color), ' ' + sr.label))) : null;

    const draw = () => {
      const W = Math.max(300, Math.round(wrap.clientWidth || 600)), H = W < 480 ? 230 : 280;
      const m = { l: 52, r: 16, t: 14, b: 28 };
      let t0 = Math.min(...pts.map(p => p.t)), t1 = Math.max(...pts.map(p => p.t));
      if (t1 - t0 < 864e5 * 20) { t0 -= 864e5 * 30; t1 += 864e5 * 30; }
      const pad = (t1 - t0) * 0.04; t0 -= pad; t1 += pad;
      let y0 = Math.min(...pts.map(p => p.y)), y1 = Math.max(...pts.map(p => p.y));
      const span = Math.max(y1 - y0, y0 * 0.04, 1);
      const step = niceStep(span / 4);
      y0 = Math.floor((y0 - span * 0.08) / step) * step; y1 = Math.ceil((y1 + span * 0.08) / step) * step;
      const X = t => m.l + (t - t0) / (t1 - t0) * (W - m.l - m.r);
      const Y = v => m.t + (v - y0) / (y1 - y0) * (H - m.t - m.b);      // faster (smaller) at the top
      const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': 'Times over time chart' });

      for (let v = y0; v <= y1 + 1e-9; v += step) {
        svg.append(s('line', { x1: m.l, x2: W - m.r, y1: Y(v), y2: Y(v), stroke: 'var(--grid)', 'stroke-width': 1 }));
        svg.append(s('text', { x: m.l - 8, y: Y(v) + 4, 'text-anchor': 'end' }, opt.yFmt(v)));
      }
      for (const tk of monthTicks(t0, t1, W)) {
        svg.append(s('text', { x: X(tk.t), y: H - 8, 'text-anchor': 'middle' }, tk.label));
      }
      series.forEach((sr, si) => {
        const p = pts.filter(q => q.si === si).sort((a, b) => a.t - b.t);
        if (p.length > 1) svg.append(s('polyline', { points: p.map(q => X(q.t) + ',' + Y(q.y)).join(' '), fill: 'none', stroke: sr.color, 'stroke-width': 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }));
        for (const q of p) svg.append(marker(sr.shape, X(q.t), Y(q.y), sr.color, q.swim && q.swim.pb));
        if (opt.single) {   // direct label on the best swim
          const b = p.reduce((x, q) => (!x || q.y < x.y ? q : x), null);
          const right = X(b.t) > W - 90;
          svg.append(s('text', { class: 'lbl', x: X(b.t) + (right ? -10 : 10), y: Y(b.y) - 8, 'text-anchor': right ? 'end' : 'start' }, 'Best ' + b.swim.time));
        }
      });
      const cross = s('line', { y1: m.t, y2: H - m.b, stroke: 'var(--muted)', 'stroke-width': 1, visibility: 'hidden' });
      const halo = s('g', { 'pointer-events': 'none' });
      svg.append(cross, halo);
      const hit = s('rect', { x: 0, y: 0, width: W, height: H, fill: 'transparent' });
      svg.append(hit);
      const tip = document.getElementById('tip');
      let shown = null;
      const hide = () => { tip.hidden = true; cross.setAttribute('visibility', 'hidden'); halo.replaceChildren(); shown = null; };
      // Snap to the swim nearest the finger/pointer on the time axis; the tip sits above the chart
      // (below it if there is no room), never under the finger.
      const show = clientX => {
        const r = svg.getBoundingClientRect();
        const px = (clientX - r.left) * W / r.width;
        let best = null;
        for (const q of pts) if (!best || Math.abs(X(q.t) - px) < Math.abs(X(best.t) - px)) best = q;
        if (shown === best.t) return;
        shown = best.t;
        const same = pts.filter(q => q.t === best.t);
        cross.setAttribute('x1', X(best.t)); cross.setAttribute('x2', X(best.t)); cross.setAttribute('visibility', 'visible');
        halo.replaceChildren(...same.map(q => s('circle', { cx: X(q.t), cy: Y(q.y), r: 11, fill: 'none', stroke: series[q.si].color, 'stroke-width': 2, opacity: 0.5 })));
        tip.replaceChildren(h('div', { class: 'muted' }, fmtDate(best.x)),
          ...same.map(q => h('div', null, h('b', null, opt.tipFmt(q)), q.swim.change != null ? ' ' + fmtChange(q.swim.change) : '', pbBadge(q.swim))),
          h('div', { class: 'muted' }, (state.store.swimmers[state.memberId].meets[best.swim.meetId] || {}).name || ''));
        tip.hidden = false;
        const cx = r.left + X(best.t) * r.width / W;
        tip.style.left = Math.max(8, Math.min(cx - tip.offsetWidth / 2, window.innerWidth - tip.offsetWidth - 8)) + 'px';
        const above = r.top - tip.offsetHeight - 8;
        tip.style.top = (above >= 8 ? above : Math.min(r.bottom + 8, window.innerHeight - tip.offsetHeight - 8)) + 'px';
      };
      // Mouse: hover. Touch: press and drag sideways to scrub; a mostly vertical swipe still scrolls
      // the page. Once scrubbing, the page stays still until the finger lifts; the tip stays up
      // after lifting until the next tap elsewhere or a scroll.
      hit.addEventListener('pointermove', ev => { if (ev.pointerType === 'mouse') show(ev.clientX); });
      hit.addEventListener('pointerleave', ev => { if (ev.pointerType === 'mouse') hide(); });
      hit.addEventListener('mousedown', ev => show(ev.clientX));
      let touch = null;
      hit.addEventListener('touchstart', ev => {
        const t = ev.touches[0];
        touch = { x: t.clientX, y: t.clientY, at: Date.now(), scrub: false };
        show(t.clientX);
      }, { passive: true });
      hit.addEventListener('touchmove', ev => {
        if (!touch) return;
        const t = ev.touches[0], dx = Math.abs(t.clientX - touch.x), dy = Math.abs(t.clientY - touch.y);
        if (!touch.scrub) {
          if (dx < 4 && dy < 4) return;
          if (dy > dx * 1.2 && Date.now() - touch.at < 300) { touch = null; hide(); return; }   // a scroll
          touch.scrub = true;
        }
        ev.preventDefault();
        show(t.clientX);
      }, { passive: false });
      hit.addEventListener('touchend', () => { touch = null; });
      hit.addEventListener('touchcancel', () => { touch = null; hide(); });
      chartHides.add(hide);
      wrap.replaceChildren(...(legend ? [legend] : []), svg);
    };
    requestAnimationFrame(draw);
    let last = 0;
    new ResizeObserver(() => { const w = wrap.clientWidth; if (Math.abs(w - last) > 4) { last = w; draw(); } }).observe(wrap);
    return wrap;
  }
  const chartHides = new Set();
  const hideCharts = ev => { if (!(ev && ev.target && ev.target.closest && ev.target.closest('.chart'))) chartHides.forEach(f => f()); };
  document.addEventListener('pointerdown', hideCharts, true);
  window.addEventListener('scroll', () => chartHides.forEach(f => f()), { passive: true });
  function niceStep(raw) {
    const p = Math.pow(10, Math.floor(Math.log10(raw))), f = raw / p;
    return (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) * p;
  }
  function monthTicks(t0, t1, W) {
    const out = [], d = new Date(t0); d.setDate(1); d.setHours(12);
    const months = (t1 - t0) / (864e5 * 30.4);
    const every = Math.max(1, Math.ceil(months / Math.max(2, Math.floor(W / 80))));
    for (d.setMonth(d.getMonth() + 1); d.getTime() <= t1; d.setMonth(d.getMonth() + every)) {
      out.push({ t: d.getTime(), label: d.toLocaleDateString(undefined, d.getMonth() === 0 || !out.length ? { month: 'short', year: '2-digit' } : { month: 'short' }) });
    }
    return out;
  }
  // PB markers are filled; other swims are hollow. Both carry a 2px surface ring.
  function marker(shape, x, y, color, filled) {
    const fill = filled ? color : 'var(--surface)';
    const common = { fill, stroke: color, 'stroke-width': 2 };
    const g = s('g');
    const ring = { fill: 'none', stroke: 'var(--surface)', 'stroke-width': 2 };
    if (shape === 'square') { g.append(s('rect', { x: x - 6, y: y - 6, width: 12, height: 12, ...ring })); g.append(s('rect', { x: x - 4.5, y: y - 4.5, width: 9, height: 9, rx: 1.5, ...common })); }
    else if (shape === 'diamond') { const d = (r) => `M${x},${y - r} L${x + r},${y} L${x},${y + r} L${x - r},${y} Z`; g.append(s('path', { d: d(8), ...ring })); g.append(s('path', { d: d(6), ...common })); }
    else { g.append(s('circle', { cx: x, cy: y, r: 6.5, ...ring })); g.append(s('circle', { cx: x, cy: y, r: 4.5, ...common })); }
    return g;
  }
  function markerSvg(shape, color) {
    const svg = s('svg', { width: 14, height: 14, viewBox: '-7 -7 14 14', 'aria-hidden': 'true' });
    svg.append(marker(shape, 0, 0, color, true));
    return svg;
  }

  function historyTable(swims, showEvent) {
    const meets = state.store.swimmers[state.memberId].meets;
    return h('details', { class: 'hist' }, h('summary', null, 'All ' + swims.length + ' swim' + (swims.length === 1 ? '' : 's') + ' as a table'), h('div', { class: 'scroll' }, h('table', { class: 'small' },
      h('thead', null, h('tr', null, h('th', null, 'Date'), showEvent ? h('th', null, 'Event') : null, h('th', { class: 'wide' }, 'Meet'), h('th', { class: 'num' }, 'Time'), h('th', { class: 'num' }, 'vs best'), h('th', { class: 'num wide' }, 'Place'))),
      h('tbody', null, swims.map(x => h('tr', null,
        h('td', null, fmtDate(x.date, { month: 'short', day: 'numeric', year: '2-digit' })),
        showEvent ? h('td', null, S.eventName(x.event)) : null,
        h('td', { class: 'wide' }, (meets[x.meetId] || {}).name || ''),
        h('td', { class: 'num' }, timeText(x), pbBadge(x)),
        h('td', { class: 'num' }, fmtChange(x.change)),
        h('td', { class: 'num wide' }, x.place ?? '')))))));
  }

  // ---------- compare two events over time ----------
  function compareEvents(a, card) {
    const byCount = a.events.slice().sort((x, y) => y.count - x.count);
    const has = ev => a.events.some(e => e.event === ev);
    if (!has(state.evA)) state.evA = (byCount[0] || {}).event;
    if (!has(state.evB) || state.evB === state.evA) state.evB = (byCount.find(e => e.event !== state.evA) || {}).event;
    const pick = which => h('select', { 'aria-label': which === 'evA' ? 'First event' : 'Second event',
      onchange: ev => { state[which] = ev.target.value; saveUi(); render(); } },
      a.events.map(e => { const o = h('option', { value: e.event }, e.name + ' (' + e.count + ')'); if (e.event === state[which]) o.selected = true; return o; }));
    card.append(h('div', { class: 'cmp' }, pick('evA'), h('span', { class: 'muted' }, 'vs'), pick('evB')));
    const evs = [state.evA, state.evB].map(ev => a.events.find(e => e.event === ev)).filter(Boolean);
    if (evs.length < 2) { card.append(h('p', { class: 'muted' }, 'Swim at least two different events to compare them.')); return; }
    if (evs[0].event === evs[1].event) { card.append(h('p', { class: 'muted' }, 'Pick two different events.')); return; }

    // Same distance: real times on one axis. Different distances: pace per 25 so both share one scale.
    const sameDist = evs[0].best.distance === evs[1].best.distance;
    const val = x => sameDist ? x.secs : x.secs / (x.distance / 25);
    card.append(h('p', { class: 'muted small' }, sameDist
      ? 'Both are ' + evs[0].best.distance + 's, so the chart shows the actual times. Higher = faster.'
      : 'Different distances, so the chart shows pace per 25 (time ÷ number of 25s). Higher = faster.'));
    card.append(chart(evs.map((e, i) => ({ label: e.name, color: SERIES[i], shape: SHAPES[i], points: e.swims.map(x => ({ x: x.date, y: val(x), swim: x })) })), {
      yFmt: v => sameDist ? S.fmtSecs(v) : v.toFixed(1) + ' s',
      tipFmt: p => timeText(p.swim) + ' (' + S.eventName(p.swim.event) + ')' + (sameDist ? '' : ' · ' + p.y.toFixed(2) + ' s per 25'),
    }));
    // Side by side: first swim, best, last, improvement (seconds and %, so any two events compare).
    const stat = e => {
      const first = e.swims[0], best = e.best, last = e.swims[e.swims.length - 1];
      const gain = first.secs - best.secs;
      return { first, best, last, gain, pct: first.secs ? gain / first.secs * 100 : 0, count: e.count };
    };
    const [p, q] = evs.map(stat);
    const row = (label, f) => h('tr', null, h('td', null, label), h('td', { class: 'num' }, f(p)), h('td', { class: 'num' }, f(q)));
    const when = sw => h('div', { class: 'muted small' }, fmtDate(sw.date, { month: 'numeric', day: 'numeric', year: '2-digit' }));
    const more = (x, y) => x.count < 2 ? '' : x.pct > y.pct + 0.05 ? ' ◀' : '';
    card.append(h('div', { class: 'scroll' }, h('table', { class: 'small cmpev' },
      h('thead', null, h('tr', null, h('th', null, ''), h('th', { class: 'num' }, evs[0].name), h('th', { class: 'num' }, evs[1].name))),
      h('tbody', null,
        row('Swims', s => String(s.count)),
        row('First', s => [timeText(s.first), when(s.first)]),
        row('Best', s => [h('b', null, timeText(s.best)), when(s.best)]),
        row('Last', s => [timeText(s.last), when(s.last)]),
        !sameDist ? row('Best pace per 25', s => (s.best.secs / (s.best.distance / 25)).toFixed(2) + ' s') : null,
        row('Improvement', s => s.count < 2 ? 'one swim' : '−' + s.gain.toFixed(2) + ' s'),
        row('Improvement %', s => s.count < 2 ? '–' : s.pct.toFixed(1) + '%' + more(s, s === p ? q : p))))));
    if (p.count > 1 && q.count > 1) {
      const lead = p.pct > q.pct ? [evs[0], p, q] : [evs[1], q, p];
      card.append(h('p', { class: 'muted small' }, Math.abs(p.pct - q.pct) < 0.05 ? 'Both improved by about the same share since the first swim.'
        : lead[0].name + ' has improved more since the first swim: ' + lead[1].pct.toFixed(1) + '% vs ' + lead[2].pct.toFixed(1) + '%.'));
    }
  }

  // ---------- compare: two points in time (or two meets) side by side ----------
  function compareOptions(a) {
    const opts = [{ key: 'best', label: 'Best times now', group: '' }];
    const meets = a.meets.slice().reverse();                // oldest first
    const seen = new Set();
    for (const m of meets) if (!seen.has(m.start)) {
      seen.add(m.start);
      opts.push({ key: 'asof:' + m.start, label: 'Bests after ' + fmtDate(m.start, { month: 'short', day: 'numeric', year: 'numeric' }), group: 'Best times as of' });
    }
    for (const m of a.meets) opts.push({ key: 'meet:' + m.meetId, label: fmtDate(m.start, { month: 'short', year: '2-digit' }) + ' · ' + m.name, group: 'Swims at one meet' });
    return opts;
  }
  // event code -> the swim that represents it for this choice
  function compareSet(a, key) {
    const out = {};
    const take = x => { if (x.secs != null && (!out[x.event] || x.secs < out[x.event].secs)) out[x.event] = x; };
    if (key === 'best') a.swims.forEach(take);
    else if (key.startsWith('asof:')) a.swims.filter(x => x.date <= key.slice(5)).forEach(take);
    else if (key.startsWith('meet:')) a.swims.filter(x => x.meetId === key.slice(5)).forEach(take);
    return out;
  }
  function compareCard(a) {
    const opts = compareOptions(a);
    const keys = new Set(opts.map(o => o.key));
    if (!keys.has(state.cmpB)) state.cmpB = 'best';
    if (!keys.has(state.cmpA)) {            // default: bests about six months before the latest swim
      const last = a.swims.length ? a.swims[a.swims.length - 1].date : '';
      const cut = last ? new Date(Date.parse(last + 'T12:00:00') - 182 * 864e5).toISOString().slice(0, 10) : '';
      const asof = opts.filter(o => o.key.startsWith('asof:'));
      state.cmpA = (asof.filter(o => o.key.slice(5) <= cut).pop() || asof[0] || opts[0]).key;
    }
    const select = (which) => {
      const sel = h('select', { 'aria-label': which === 'cmpA' ? 'Compare from' : 'Compare to', onchange: e => { state[which] = e.target.value; saveUi(); render(); } });
      let group = null;
      for (const o of opts) {
        if (o.group && (!group || group.label !== o.group)) { group = h('optgroup', { label: o.group }); sel.append(group); }
        const opt = h('option', { value: o.key }, o.label);
        if (o.key === state[which]) opt.selected = true;
        (o.group ? group : sel).append(opt);
      }
      return sel;
    };
    const A = compareSet(a, state.cmpA), B = compareSet(a, state.cmpB);
    const events = [...new Set([...Object.keys(A), ...Object.keys(B)])].sort(S.compareEvents);
    let faster = 0, both = 0;
    const rows = events.map(ev => {
      const x = A[ev], y = B[ev];
      let change = '', cls = '';
      if (x && y) {
        both++;
        const d = +(y.secs - x.secs).toFixed(2);
        if (d < 0) { faster++; change = fmtChange(d) + ' faster'; cls = 'gain'; }
        else if (d > 0) change = fmtChange(d) + ' slower';
        else change = 'same';
      } else change = y ? 'new' : '–';
      const cell = sw => sw ? [timeText(sw), h('div', { class: 'muted small' }, fmtDate(sw.date, { month: 'numeric', day: 'numeric', year: '2-digit' }))] : '–';
      return h('tr', null, h('td', null, S.eventName(ev)), h('td', { class: 'num' }, cell(x)), h('td', { class: 'num' }, cell(y)), h('td', { class: 'num ' + cls }, change));
    });
    return h('section', { class: 'card' },
      h('h2', null, 'Compare'),
      h('div', { class: 'cmp' }, select('cmpA'), h('span', { class: 'muted' }, 'vs'), select('cmpB')),
      both ? h('p', { class: 'muted small' }, 'Faster in ' + faster + ' of ' + both + ' event' + (both === 1 ? '' : 's') + ' swum in both.') : null,
      h('div', { class: 'scroll' }, h('table', { class: 'small' },
        h('thead', null, h('tr', null, h('th', null, 'Event'), h('th', { class: 'num' }, 'First'), h('th', { class: 'num' }, 'Second'), h('th', { class: 'num' }, 'Change'))),
        h('tbody', null, rows))));
  }

  // ---------- time to the next motivational cut (js/standards.js) ----------
  const GROUPS = [['10U', '10 & under'], ['11-12', '11–12'], ['13-14', '13–14'], ['15-16', '15–16'], ['17-18', '17–18']];
  const groupForAge = age => age <= 10 ? '10U' : age <= 12 ? '11-12' : age <= 14 ? '13-14' : age <= 16 ? '15-16' : '17-18';
  function cutsCard(a, sw) {
    const STD = window.SwimStandards;
    const card = h('section', { class: 'card' }, h('h2', null, 'Next cuts'));
    if (!STD) return card;
    const m = sw.member || {};
    const sexField = String(m.gender || m.sex || m.genderCode || '').toUpperCase();
    const sex = state.cutSex || (/^F|GIRL|WOMAN/.test(sexField) ? 'F' : 'M');
    const age = parseInt(m.swimmerAge || m.age, 10);
    const group = state.cutGroup !== 'auto' && STD.groups[state.cutGroup] ? state.cutGroup : groupForAge(isNaN(age) ? 11 : age);
    const L = STD.levels, table = STD.groups[group][sex];
    const sel = (label, value, options, on) => h('select', { 'aria-label': label, onchange: e => { on(e.target.value); saveUi(); render(); } },
      options.map(([v, t]) => h('option', Object.assign({ value: v }, v === value ? { selected: true } : {}), t)));
    card.append(h('div', { class: 'cmp' },
      sel('Age group', state.cutGroup === 'auto' ? 'auto' : group, [['auto', 'Age ' + (isNaN(age) ? '?' : age) + ' (' + GROUPS.find(g => g[0] === group)[1] + ')'], ...GROUPS.map(([k, t]) => [k, t])], v => { state.cutGroup = v; }),
      sel('Boys or girls', sex, [['M', 'Boys'], ['F', 'Girls']], v => { state.cutSex = v; })));

    const rows = [], noStd = [];
    for (const e of a.events) {
      const cuts = table[e.event];
      if (!cuts) { noStd.push(e.name.replace(/ (SCY|SCM|LCM)$/, '')); continue; }
      const best = e.best.secs, first = e.swims[0].secs;
      let lvl = -1;
      cuts.forEach((c, i) => { if (best <= c) lvl = i; });
      const next = lvl < L.length - 1 ? lvl + 1 : null;
      const gap = next == null ? 0 : +(best - cuts[next]).toFixed(2);
      // How much of the distance from his first swim to the next cut is already behind him.
      const closed = next != null && e.swims.length > 1 && first > cuts[next] ? Math.max(0, Math.min(1, (first - best) / (first - cuts[next]))) : null;
      rows.push({ e, best, lvl, next, gap, pct: next == null ? 0 : gap / best * 100, closed, cut: next == null ? null : cuts[next] });
    }
    rows.sort((x, y) => (x.next == null) - (y.next == null) || x.pct - y.pct);
    if (!rows.length) {
      card.append(h('p', { class: 'muted' }, 'None of these events has a ' + STD.name + ' time for this age group yet.'));
    } else {
      const closest = rows.find(r => r.next != null);
      card.append(h('p', { class: 'muted small' }, STD.name + ' standards, ' + GROUPS.find(g => g[0] === group)[1] + ' ' + (sex === 'F' ? 'girls' : 'boys') +
        '. Closest first' + (closest ? ': ' + S.eventName(closest.e.event).replace(/ (SCY|SCM|LCM)$/, '') + ' needs ' + closest.gap.toFixed(2) + ' s for ' + L[closest.next] : '') + '.'));
      const courses = new Set(rows.map(r => r.e.event.split(' ')[2]));
      card.append(h('div', { class: 'scroll' }, h('table', { class: 'cuts' },
        h('thead', null, h('tr', null, h('th', null, 'Event'), h('th', { class: 'num' }, 'Best'), h('th', { class: 'num' }, 'Next cut'), h('th', { class: 'num' }, 'To go'))),
        h('tbody', null, rows.map(r => h('tr', null,
          h('td', null,
            h('div', null, r.e.name.replace(/ (SCY|SCM|LCM)$/, ''), courses.size > 1 ? h('span', { class: 'muted small' }, ' ' + r.e.event.split(' ')[2]) : '',
              r.lvl >= 0 ? h('span', { class: 'lvl' }, L[r.lvl]) : ''),
            r.closed == null ? (r.e.swims.length < 2 ? h('div', { class: 'muted small' }, '1 swim so far') : '') : h('div', { class: 'meter', role: 'img', title: Math.round(r.closed * 100) + '% of the way from the first swim to the next cut',
              'aria-label': Math.round(r.closed * 100) + '% of the way from the first swim to the next cut' },
              h('span', { style: 'width:' + Math.round(r.closed * 100) + '%' }), h('em', null, Math.round(r.closed * 100) + '%'))),
          h('td', { class: 'num nowrap' }, timeText(r.e.best)),
          h('td', { class: 'num nowrap' }, r.next == null ? 'Top' : h('span', null, h('span', { class: 'lvl' }, L[r.next]), ' ' + S.fmtSecs(r.cut))),
          h('td', { class: 'num nowrap' }, r.next == null ? '' : [h('b', null, '−' + r.gap.toFixed(2)), h('div', { class: 'muted small' }, r.pct.toFixed(1) + '%')])))))));
      card.append(h('p', { class: 'muted small' }, 'The bar under each event shows how much of the way from the first swim to the next cut has been covered.'));
    }
    if (noStd.length) card.append(h('p', { class: 'muted small' }, 'No standard for: ' + noStd.join(', ') + ' (25s and meters short course are not in this table).'));
    return card;
  }

  function bestTable(a) {
    return h('section', { class: 'card' }, h('h2', null, 'Best times'),
      h('div', { class: 'scroll' }, h('table', null,
        h('thead', null, h('tr', null, h('th', null, 'Event'), h('th', { class: 'num' }, 'Best'), h('th', null, 'When'), h('th', { class: 'num' }, 'Last swim'), h('th', { class: 'num wide' }, 'Swims'))),
        h('tbody', null, a.events.map(e => h('tr', {
          class: 'pick' + (state.view === 'event' && e.event === state.event ? ' on' : ''), tabindex: 0,
          onclick: () => { state.view = 'event'; state.event = e.event; saveUi(); render(); window.scrollTo({ top: 0, behavior: 'smooth' }); }
        },
          h('td', null, e.name),
          h('td', { class: 'num' }, h('b', null, timeText(e.best))),
          h('td', null, fmtDate(e.best.date, { month: 'short', year: 'numeric' }), h('div', { class: 'muted small wide' }, e.bestMeet ? e.bestMeet.name : '')),
          h('td', { class: 'num' }, timeText(e.last), h('div', { class: 'muted small' }, e.last.id === e.best.id ? 'best' : fmtChange(+(e.last.secs - e.best.secs).toFixed(2)) + ' off best')),
          h('td', { class: 'num wide' }, e.count)))))),
      a.swims.some(x => x.converted) ? h('p', { class: 'muted small' }, '* Converted to yards by SwimTopia.') : null,
      h('p', { class: 'muted small' }, 'Tap an event to chart it. USA Swimming lists every time so far as "Slower Than B"; time standards are coming next.'));
  }

  // ---------- one meet at a glance: each swim against the best before it, with its event's history ----------
  function meetSummaryCard(a) {
    const card = h('section', { class: 'card msum' });
    if (!a.meets.length) return card;
    const meet = a.meets[0];
    // Meets added by hand or from a results page can be renamed; the name syncs (newest edit wins).
    const rename = String(meet.meetId).startsWith('cap-') ? h('button', { class: 'small', onclick: () => {
      const name = (prompt('Meet name', meet.name) || '').trim();
      if (!name || name === meet.name) return;
      Object.assign(swimmer().meets[meet.meetId], { name, editedAt: new Date().toISOString() });
      save(); render(); syncNow('rename meet');
    } }, 'Rename') : null;
    card.append(h('div', { class: 'cardhead' }, h('h2', null, 'Latest meet'), rename),
      h('div', { class: 'mname' }, meet.name, h('span', { class: 'muted' }, ' · ' + fmtDate(meet.start) + (meet.end && meet.end !== meet.start ? ' – ' + fmtDate(meet.end) : ''))));
    const rows = meet.swims.map(sw => {
      const hist = a.swims.filter(x => x.event === sw.event && (x.date < sw.date || x.date === sw.date && x.id <= sw.id));
      const prev = hist.length > 1 ? hist[hist.length - 2] : null;
      const before = sw.change != null ? sw.secs - sw.change : null;               // best before this swim
      return { sw, hist, prev, pct: before ? sw.change / before * 100 : null };
    });
    const pbs = rows.filter(r => r.sw.pb && !r.sw.first), firsts = rows.filter(r => r.sw.first);
    const dropped = pbs.reduce((t, r) => t + r.sw.change, 0);
    const wins = rows.filter(r => r.sw.place === 1).length;
    const slower = rows.filter(r => r.sw.change > 0);
    // Net: every swim against the best time before it (new bests and slower swims together).
    const net = +rows.filter(r => r.sw.change != null).reduce((t, r) => t + r.sw.change, 0).toFixed(2);
    card.append(h('div', { class: 'mhead' }, rows.some(r => r.sw.change != null)
      ? [h('b', null, Math.abs(net).toFixed(2) + ' seconds'), net <= 0 ? ' dropped in all' : ' slower in all']
      : h('b', null, 'First swims in every event')));
    if (pbs.length || slower.length) card.append(h('div', { class: 'muted small' },
      [pbs.length ? pbs.length + ' best time' + (pbs.length > 1 ? 's' : '') + ' (' + pbs.map(r => S.eventName(r.sw.event).replace(/ (SCY|SCM|LCM)$/, '') + ' ' + fmtChange(r.sw.change)).join(', ') + ')' : '',
       slower.length ? 'slower in ' + slower.map(r => S.eventName(r.sw.event).replace(/ (SCY|SCM|LCM)$/, '') + ' ' + fmtChange(r.sw.change)).join(', ') : ''].filter(Boolean).join('; ') + '.'));
    const stat = (v, l) => h('div', { class: 'mstat' }, h('b', null, v), h('span', null, l));
    card.append(h('div', { class: 'mstats' },
      stat(pbs.length + ' of ' + rows.filter(r => !r.sw.first).length, 'best times'),
      firsts.length ? stat(String(firsts.length), 'first-time event' + (firsts.length > 1 ? 's' : '')) : null,
      wins ? stat(String(wins), 'first place' + (wins > 1 ? 's' : '')) : null));
    card.append(h('div', { class: 'muted small' }, 'Bars: change against the best time before this meet, right = faster. Line: every swim of that event so far, higher = faster; the ringed point is this meet.'));

    const maxPct = Math.max(3, ...rows.map(r => Math.abs(r.pct || 0)));
    card.append(h('div', { class: 'mrows' }, rows.map(r => {
      const { sw } = r;
      const faster = r.pct != null && r.pct < 0;
      const w = r.pct == null ? 0 : Math.max(2, Math.abs(r.pct) / maxPct * 100);
      return h('div', { class: 'mrow' },
        h('div', { class: 'mtop' },
          h('span', { class: 'mev' }, S.eventName(sw.event).replace(/ (SCY|SCM|LCM)$/, '')),
          h('span', { class: 'mtime' }, timeText(sw), pbBadge(sw)),
          sw.place != null ? h('span', { class: 'muted small' }, ordinal(sw.place)) : null),
        h('div', { class: 'mbot' },
          spark(r.hist),
          h('div', { class: 'mbar', role: 'img', 'aria-label': r.pct == null ? 'first swim of this event' : (faster ? 'faster' : 'slower') + ' by ' + Math.abs(sw.change).toFixed(2) + ' seconds' },
            h('span', { class: 'mzero' }),
            r.pct == null ? null : h('span', { class: faster ? 'mfast' : 'mslow', style: (faster ? 'left:50%;' : 'right:50%;') + 'width:' + (w / 2) + '%' })),
          h('div', { class: 'mchg' }, r.pct == null ? h('span', { class: 'muted small' }, 'first swim') : h('b', null, fmtChange(sw.change) + ' s'))),
        r.pct == null ? null : h('div', { class: 'muted small' }, (r.pct < 0 ? '−' : '+') + Math.abs(r.pct).toFixed(1) + '% against the previous best, ' + S.fmtSecs(sw.secs - sw.change) +
          (r.prev && r.prev.secs !== sw.secs - sw.change ? ' · last swim ' + timeText(r.prev) + ' (' + fmtDate(r.prev.date, { month: 'short', day: 'numeric' }) + ')' : '')));
    })));
    return card;
  }
  const ordinal = n => n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
  // Small history line for one event: faster higher, the last point (this meet) ringed, filled if a best.
  function spark(hist) {
    const W = 96, H = 30, p = 6;
    const svg = s('svg', { class: 'spark', viewBox: `0 0 ${W} ${H}`, width: W, height: H, 'aria-hidden': 'true' });
    const pts = hist.slice(-8);
    if (pts.length < 2) { svg.append(s('circle', { cx: W - p - 2, cy: H / 2, r: 3.5, fill: 'var(--s1)' })); return svg; }
    const ys = pts.map(x => x.secs), lo = Math.min(...ys), hi = Math.max(...ys), span = hi - lo || 1;
    const X = i => p + i / (pts.length - 1) * (W - 2 * p - 2), Y = v => p + (v - lo) / span * (H - 2 * p);
    svg.append(s('polyline', { points: pts.map((x, i) => X(i) + ',' + Y(x.secs)).join(' '), fill: 'none', stroke: 'var(--s1)', 'stroke-width': 1.5, 'stroke-linejoin': 'round', opacity: 0.8 }));
    const lx = X(pts.length - 1), ly = Y(pts[pts.length - 1].secs), last = pts[pts.length - 1];
    svg.append(s('circle', { cx: lx, cy: ly, r: 4.5, fill: last.pb ? 'var(--s1)' : 'var(--surface)', stroke: 'var(--s1)', 'stroke-width': 2 }));
    return svg;
  }

  function meetList(a) {
    return h('section', { class: 'card' }, h('h2', null, 'Meets'),
      a.meets.map((m, i) => h('details', { class: 'meet', open: i === 0 },
        h('summary', null, h('h3', null, m.name)),
        h('div', { class: 'muted small' }, fmtDate(m.start) + (m.end && m.end !== m.start ? ' – ' + fmtDate(m.end) : '') + ' · ' + m.type + ' · ' + m.swims.filter(x => x.pb).length + ' of ' + m.swims.length + ' best times'),
        h('table', { class: 'small' }, h('tbody', null, m.swims.map(x => h('tr', null,
          h('td', null, S.eventName(x.event)),
          h('td', { class: 'num' }, timeText(x), pbBadge(x)),
          h('td', { class: 'num' }, fmtChange(x.change)),
          h('td', { class: 'num muted wide' }, x.place != null ? 'place ' + x.place : ''))))))));
  }

  // ---------- import / export ----------
  function openImport() {
    document.getElementById('importMsg').textContent = '';
    document.getElementById('paste').value = '';
    document.getElementById('file').value = '';
    document.getElementById('importDlg').showModal();
  }
  async function doImport(ev) {
    ev.preventDefault();
    const msg = document.getElementById('importMsg');
    const texts = [];
    for (const f of document.getElementById('file').files) {
      if (/\.pdf$/i.test(f.name) || f.type === 'application/pdf') {
        msg.textContent = 'Reading ' + f.name + '…';
        try { texts.push(await pdfText(f)); } catch (e) { msg.textContent = 'Could not read ' + f.name + ': ' + e.message; return; }
      } else texts.push(await f.text());
    }
    const pasted = document.getElementById('paste').value.trim();
    if (pasted) texts.push(pasted);
    if (!texts.length) { msg.textContent = 'Pick a file or paste a pull first.'; return; }
    const lines = importTexts(texts);
    save();
    render();
    syncNow('import');
    msg.textContent = lines.join('\n\n');
    document.getElementById('file').value = '';
    document.getElementById('paste').value = '';
  }
  // Merges pulls, captures or Export files (JSON text) into the store; returns one message per text.
  function importTexts(texts) {
    const lines = [];
    for (const t of texts) {
      try {
        if (!/^\s*[{[]/.test(t)) {            // plain text: times typed in or copied from a team app
          const sw0 = state.store.swimmers[state.memberId || Object.keys(state.store.swimmers)[0]];
          const nm = String(sw0 && (sw0.member.shortName || sw0.member.fullName) || '').trim().split(/\s+/);
          const cap = S.textToCapture(t, 'Typed in', { lastName: nm.length > 1 ? nm[nm.length - 1] : '', firstName: nm.length > 1 ? nm[0] : '' });
          if (cap.results) {
            const r = S.mergeCapture(state.store, state.memberId || Object.keys(state.store.swimmers)[0], cap);
            lines.push(r.found ? (cap.title || 'Meet results') + ': ' + r.found + ' swim(s) for ' + nm.join(' ') + ', ' + r.added + ' new.'
              : 'Meet results read, but no swims under the name ' + nm.join(' ') + ' were found.');
            continue;
          }
          const r = S.mergeCapture(state.store, state.memberId || Object.keys(state.store.swimmers)[0], cap);
          lines.push(r.found ? r.found + ' typed swim(s) read, ' + r.added + ' new. A swim USA Swimming also has is shown once.'
            : 'No swims found in that text. Write one per line: event, time, date, e.g. 50 Back 49.75 Nov 14, 2026');
          continue;
        }
        const data = JSON.parse(t);
        if (data && data.swimmers) {           // an Export file: merge its swimmers
          S.mergeStores(state.store, data);
          lines.push('Restored ' + Object.keys(data.swimmers).length + ' swimmer(s) from an export.');
          continue;
        }
        if (data && data.kind === 'swimtracker-capture') {
          const r = S.mergeCapture(state.store, state.memberId || Object.keys(state.store.swimmers)[0], data);
          lines.push('Capture from ' + data.site + ': ' + r.found + ' swim(s) read, ' + r.added + ' new.' +
            (r.notes.length ? '\n' + r.notes.join('\n') : '') +
            (!r.found ? '\nSend this file to Claude so the importer can learn this page\'s layout.' : ''));
          continue;
        }
        const r = S.merge(state.store, data);
        state.memberId = r.memberId;
        if (r.older) { lines.push('That pull is older than the times already stored, so nothing changed.'); continue; }
        lines.push((data.member && data.member.shortName || r.memberId) + ': ' + r.added + ' new swim' + (r.added === 1 ? '' : 's') +
          (r.removed ? ', ' + r.removed + ' no longer on USA Swimming removed' : '') +
          (r.partial ? ' (the pull had problems, so nothing was removed)' : '') +
          (r.newBests.length ? '\nNew best times: ' + r.newBests.join(', ') : r.firstImport ? '' : '\nNo new best times this time.') +
          (data.errors && data.errors.length ? '\nThe pull reported ' + data.errors.length + ' problem(s): ' + data.errors.join('; ') : ''));
      } catch (e) { lines.push('Could not import: ' + e.message); }
    }
    return lines;
  }

  // Meet-results PDF (HY-TEK and similar): pdf.js is loaded only when a PDF is picked, and the
  // text is rebuilt line by line from each item's position so result rows stay on one line.
  const PDFJS = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/';
  function loadScript(src) {
    return new Promise((ok, fail) => { const el = h('script', { src }); el.onload = ok; el.onerror = () => fail(new Error('could not load the PDF reader (offline?)')); document.head.append(el); });
  }
  async function pdfText(file) {
    if (!window.pdfjsLib) await loadScript(PDFJS + 'pdf.min.js');
    window.pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS + 'pdf.worker.min.js';
    const doc = await window.pdfjsLib.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
    const out = [];
    for (let p = 1; p <= doc.numPages; p++) {
      const items = (await (await doc.getPage(p)).getTextContent()).items.filter(i => i.str.trim());
      const rows = [];
      for (const it of items) {
        const y = it.transform[5], x = it.transform[4];
        let row = rows.find(r => Math.abs(r.y - y) < 2.5);
        if (!row) rows.push(row = { y, items: [] });
        row.items.push({ x, s: it.str });
      }
      rows.sort((a, b) => b.y - a.y);
      for (const r of rows) out.push(r.items.sort((a, b) => a.x - b.x).map(i => i.s).join('   '));
    }
    return out.join('\n');
  }

  // The pull / capture buttons open this page as <url>#add=<packed data>. The part after # never
  // leaves the browser, so the data goes straight from the Data Hub tab into this browser's storage.
  async function unpack(v) {
    if (v.startsWith('j.')) return decodeURIComponent(v.slice(2));
    if (!v.startsWith('z.')) throw new Error('unknown data format');
    const bin = atob(v.slice(2).replace(/-/g, '+').replace(/_/g, '/'));
    const bytes = Uint8Array.from(bin, c => c.charCodeAt(0));
    return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();
  }
  async function receiveFromLink() {
    const m = location.hash.match(/^#add=(.+)$/);
    if (!m) return;
    history.replaceState(null, '', location.pathname + location.search);
    let lines;
    try { lines = importTexts([await unpack(m[1])]); save(); render(); syncNow('add from button'); }
    catch (e) { lines = ['Could not add the data from the button: ' + e.message, 'Use Save file on the button\'s panel and Import instead.']; }
    document.getElementById('importMsg').textContent = 'Added from the button.\n\n' + lines.join('\n\n');
    document.getElementById('importDlg').showModal();
  }
  function doExport() {
    const blob = new Blob([JSON.stringify(state.store, null, 1)], { type: 'application/json' });
    const a = h('a', { href: URL.createObjectURL(blob), download: 'swimtracker-' + new Date().toISOString().slice(0, 10) + '.json' });
    document.body.append(a); a.click(); a.remove();
  }

  document.getElementById('importBtn').addEventListener('click', openImport);
  document.getElementById('exportBtn').addEventListener('click', doExport);
  document.getElementById('doImport').addEventListener('click', doImport);
  // ---------- sync (js/sync.js) ----------
  const Y = window.SwimSync;
  let syncSha = null, syncBusy = null;
  function syncStatus(text, err) {
    const el = document.getElementById('syncStatus');
    el.textContent = text; el.classList.toggle('err', !!err);
  }
  // Load the synced copy, merge it in, and (with a read/write token) save back anything new.
  async function syncNow(reason) {
    const c = Y.getConfig();
    if (!Y.enabled(c)) { syncStatus(''); return; }
    if (syncBusy) { await syncBusy; return syncNow(reason); }
    syncBusy = (async () => {
      syncStatus('Syncing…');
      try {
        for (let attempt = 0; attempt < 2; attempt++) {
          const remote = await Y.pull(c);
          syncSha = remote.sha;
          if (remote.store && S.mergeStores(state.store, remote.store).changed) { save(); render(); }
          if (c.canWrite === false || !Object.keys(state.store.swimmers).length) break;
          const probe = remote.store ? JSON.parse(JSON.stringify(remote.store)) : S.empty();
          if (remote.store && !S.mergeStores(probe, state.store).changed) break;     // nothing new here
          try {
            syncSha = await Y.push(c, state.store, syncSha, 'SwimTracker: ' + reason);
            if (c.canWrite !== true) { c.canWrite = true; Y.setConfig(c); }
            break;
          } catch (e) {
            if (e.status === 403) { c.canWrite = false; Y.setConfig(c); throw e; }   // read-only token
            if ((e.status !== 409 && e.status !== 422) || attempt) throw e;        // changed meanwhile: merge again
          }
        }
        syncStatus((c.canWrite === false ? 'View only · updated ' : 'Synced ') + new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }));
      } catch (e) {
        syncStatus(e.status === 403 && c.canWrite === false ? 'View only: ' + e.message : 'Sync problem: ' + e.message, true);
      }
    })();
    try { await syncBusy; } finally { syncBusy = null; }
  }
  function openSync() {
    const c = Y.getConfig();
    document.getElementById('syOwner').value = c.owner;
    document.getElementById('syRepo').value = c.repo;
    document.getElementById('syToken').value = '';
    document.getElementById('syToken').placeholder = c.token ? 'saved (leave blank to keep)' : 'github_pat_…';
    document.getElementById('syncMsg').textContent = Y.enabled(c) ? (c.canWrite === true ? 'Connected: this device can add times.' : c.canWrite === false ? 'Connected: view only (this token cannot save).' : 'Connected.') : 'Not connected.';
    document.getElementById('syncDlg').showModal();
  }
  async function saveSync() {
    const old = Y.getConfig();
    const c = Object.assign({}, old, {
      owner: document.getElementById('syOwner').value.trim(),
      repo: document.getElementById('syRepo').value.trim(),
      token: document.getElementById('syToken').value.trim() || old.token,
    });
    const msg = document.getElementById('syncMsg');
    if (!c.owner || !c.repo || !c.token) { msg.textContent = 'Fill in owner, repository and token.'; return; }
    msg.textContent = 'Checking the token…';
    try {
      const t = await Y.test(c);
      delete c.canWrite;            // learned again from the next save
      Y.setConfig(c);
      msg.textContent = 'Connected to ' + t.fullName + '.' +
        (t.private ? '' : '\nWarning: this repository is PUBLIC, so the times in it are visible to anyone. Make it private on GitHub.');
      await syncNow('first sync from this device');
      msg.textContent += '\n' + document.getElementById('syncStatus').textContent;
    } catch (e) { msg.textContent = e.message; }
  }
  function syncOff() {
    Y.setConfig({});
    syncStatus('');
    document.getElementById('syncMsg').textContent = 'Sync is off on this device; the token was removed from this browser. Times already here stay.';
  }
  document.getElementById('syncBtn').addEventListener('click', openSync);
  document.getElementById('sySave').addEventListener('click', saveSync);
  document.getElementById('syOff').addEventListener('click', syncOff);
  // A tab left open keeps old code; when the page comes back into view and the site has a newer
  // app.js, reload (data is in this browser's storage, so nothing is lost). Skipped while a dialog is open.
  const tagOf = () => fetch('js/app.js', { method: 'HEAD', cache: 'no-store' })
    .then(r => r.ok && (r.headers.get('etag') || r.headers.get('last-modified')) || '').catch(() => '');
  const loadedTag = tagOf();
  async function reloadIfUpdated() {
    const [a, b] = await Promise.all([loadedTag, tagOf()]);
    if (a && b && a !== b && !document.querySelector('dialog[open]')) { location.reload(); return true; }
    return false;
  }
  // Installable app (Add to Home Screen): works offline with the last copy of the page.
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) navigator.serviceWorker.register('sw.js').catch(() => {});
  document.addEventListener('visibilitychange', async () => {
    if (document.visibilityState !== 'visible') return;
    if (!(await reloadIfUpdated())) syncNow('refresh');
  });

  // Share link: <site>/#token=<token> (or /token/<token>/ via 404.html) sets up sync on this device.
  function tokenFromLink() {
    const h0 = location.hash.match(/^#token=(.*)$/);
    if (!h0) return;
    let raw = h0[1]; try { raw = decodeURIComponent(raw); } catch {}
    const m = [null, raw.replace(/\s+/g, '').replace(/^[<"']+/, '').replace(/[\/>"'.,;:!)]+$/, '')];
    if (!/^[A-Za-z0-9_]{20,255}$/.test(m[1])) {
      history.replaceState(null, '', location.pathname + location.search);
      syncStatus('The share link\'s token does not look right (' + m[1].length + ' characters). Copy it again from GitHub.', true);
      return;
    }
    history.replaceState(null, '', location.pathname + location.search);
    const c = Y.getConfig();
    if (c.token !== m[1]) { c.token = m[1]; delete c.canWrite; Y.setConfig(c); }
    syncStatus('Sync set up from the link…');
  }

  load();
  render();
  tokenFromLink();
  receiveFromLink().then(() => syncNow('open')).then(loadPublished);
})();

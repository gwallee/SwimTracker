// SwimTracker capture: saves the tables on the page you are looking at (for example a
// SwimTopia athlete or meet-results page) so SwimTracker can import them. Reads only what
// is already on screen; makes no requests.
(async () => {
  const clean = t => String(t || '').replace(/\s+/g, ' ').trim();
  const tables = [...document.querySelectorAll('table')].map((t, i) => {
    const rows = [...t.rows].map(r => [...r.cells].map(c => clean(c.innerText)));
    let heading = '';
    for (let el = t; el && !heading; el = el.parentElement) {
      let p = el.previousElementSibling;
      while (p && !heading) { if (/^H[1-6]$/.test(p.tagName) || /title|header|heading/i.test(p.className)) heading = clean(p.innerText); p = p.previousElementSibling; }
    }
    return { index: i, heading: heading.slice(0, 200), rows: rows.filter(r => r.some(Boolean)) };
  }).filter(t => t.rows.length);
  // Some sites lay results out with div grids instead of tables: keep the visible text too.
  const main = document.querySelector('main, #main, .main, #content, .content') || document.body;
  const out = {
    kind: 'swimtracker-capture', version: 1, site: location.hostname, url: location.href,
    title: document.title, capturedAt: new Date().toISOString(),
    headings: [...document.querySelectorAll('h1,h2,h3')].map(e => clean(e.innerText)).filter(Boolean).slice(0, 40),
    tables, text: clean(main.innerText).slice(0, 60000),
    // Line by line, for card layouts (Captyn: "Name Age 11 • Nov 14, 2026" / "50 Back" / "49.75Y").
    lines: String(main.innerText || '').split(/\n/).map(clean).filter(Boolean).slice(0, 5000)
  };
  // Packs JSON for the #add= link: deflate + base64url when the browser can, plain otherwise.
  const pack = async json => {
    try {
      const cs = new Blob([json]).stream().pipeThrough(new CompressionStream('deflate-raw'));
      const buf = new Uint8Array(await new Response(cs).arrayBuffer());
      let bin = '';
      for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
      return 'z.' + btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    } catch (e) { return 'j.' + encodeURIComponent(json); }
  };
  const APP = '__SWIMTRACKER_URL__';
  const addToApp = async data => { location.href = APP + '#add=' + await pack(JSON.stringify(data)); };
  // Tables SwimTracker can read have a header row with Event and Time columns.
  const timeRows = tables.reduce((n, t) => {
    const hi = t.rows.findIndex(r => r.some(c => /^event/i.test(c)) && r.some(c => /time/i.test(c)));
    return hi < 0 ? n : n + t.rows.length - hi - 1;
  }, 0);
  // Card layouts: lines that are a swim time (49.75Y, 1:54.54) after an event line.
  const timeRe = /^(?:\d{1,2}:)?\d{1,2}\.\d{2}\s*[YLS*]?$/, eventRe = /\b(25|50|100|200|400|500|1000|1650)\s+(free|back|breast|fly|im|individual)/i;
  const textTimes = timeRows ? 0 : out.lines.filter((l, i) => timeRe.test(l) && i && eventRe.test(out.lines[i - 1])).length;
  const json = JSON.stringify(out, null, 1);
  const host = location.hostname.replace(/^www\./, '').split('.')[0];
  const name = 'swimtracker-capture-' + host + '-' + out.capturedAt.slice(0, 10) + '.json';

  const box = document.createElement('div');
  box.style.cssText = 'position:fixed;inset:12px;z-index:2147483647;background:#fff;color:#111;' +
    'font:14px system-ui,sans-serif;border:2px solid #0b5ea8;border-radius:10px;padding:14px;' +
    'display:flex;flex-direction:column;gap:10px;box-shadow:0 8px 30px rgba(0,0,0,.35)';
  const title = document.createElement('b');
  title.textContent = 'SwimTracker capture';
  const msg = document.createElement('div');
  msg.textContent = timeRows
    ? 'Found ' + timeRows + ' result row(s) with Event and Time columns. Tap Add to SwimTracker.'
    : textTimes ? 'Found ' + textTimes + ' time(s) on this page. Tap Add to SwimTracker. Only swims under your swimmer\'s name are added. ' +
      'If the list is long, scroll to the bottom first so every time is loaded.'
    : 'Did not find a times table (Event and Time columns) on this page' + (tables.length ? ' (' + tables.length + ' other table(s))' : '') +
      '. If the times are on another tab of this page, open it and tap the button again. Otherwise tap Save file and send the file to Claude so SwimTracker can learn this page.';
  const row = document.createElement('div');
  row.style.cssText = 'display:flex;gap:8px;flex-wrap:wrap';
  const btn = (label, fn) => {
    const b = document.createElement('button');
    b.textContent = label;
    b.style.cssText = 'padding:8px 12px;border-radius:6px;border:1px solid #0b5ea8;background:#0b5ea8;color:#fff;font:inherit';
    b.onclick = fn; row.appendChild(b); return b;
  };
  const ta = document.createElement('textarea');
  ta.value = json; ta.readOnly = true;
  ta.style.cssText = 'flex:1;min-height:120px;font:11px ui-monospace,monospace';
  btn(timeRows || textTimes ? 'Add to SwimTracker' : 'Add anyway', () => addToApp(out));
  btn('Save file', () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
    a.download = name; document.body.appendChild(a); a.click(); a.remove();
  });
  const copyBtn = btn('Copy', async () => {
    try { await navigator.clipboard.writeText(json); } catch { ta.select(); document.execCommand('copy'); }
    copyBtn.textContent = 'Copied';
  });
  btn('Close', () => box.remove());
  box.append(title, msg, row, ta);
  document.body.appendChild(box);
})();

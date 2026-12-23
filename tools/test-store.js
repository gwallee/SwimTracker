// Store regression with synthetic data (no real swimmer data in the repo).
// Usage: node tools/test-store.js
const S = require('../js/store.js');
const fail = [];
const eq = (a, b, msg) => { if (JSON.stringify(a) !== JSON.stringify(b)) fail.push(msg + ': got ' + JSON.stringify(a) + ', want ' + JSON.stringify(b)); };

eq(S.toSecs('1:43.61'), 103.61, 'toSecs m:ss');
eq(S.toSecs('55.27'), 55.27, 'toSecs ss');
eq(S.toSecs('DQ'), null, 'toSecs DQ');
eq(S.fmtSecs(103.61), '1:43.61', 'fmtSecs');
eq(S.fmtSecs(60.8), '1:00.80', 'fmtSecs pad');
eq(S.eventName('50 BK SCY'), '50 Back SCY', 'eventName');

const pull = {
  kind: 'swimtracker-pull', version: 1, pulledAt: '2026-01-10T00:00:00Z', memberId: 'X1',
  member: { memberId: 'X1', shortName: 'Test Swimmer', clubName: 'Club' },
  bestTimes: [{ eventCode: '50 FR SCY', swimTime: '40.00', swimDate: '2025-10-05T00:00:00' }],
  meets: [
    { meetId: 1, meetName: 'Fall', minDate: '2025-09-01T00:00:00', maxDate: '2025-09-01T00:00:00', meetType: 'Open', courseCode: 'SCY' },
    { meetId: 2, meetName: 'Two day', minDate: '2025-10-04T00:00:00', maxDate: '2025-10-05T00:00:00', meetType: 'Open', courseCode: 'SCY' },
  ],
  meetTimes: {
    1: [{ swimTimeId: 10, eventCode: '50 FR SCY', swimTime: '42.50', timeDrop: null, finishPosition: 3 },
        { swimTimeId: 11, eventCode: '100 FR SCY', swimTime: '1:35.00', timeDrop: null }],
    2: [{ swimTimeId: 20, eventCode: '50 FR SCY', swimTime: '40.00', timeDrop: -2.5 },
        { swimTimeId: 21, eventCode: '100 FR SCY', swimTime: '1:36.10', timeDrop: 1.1 }],
  },
  errors: [],
};
const st = S.empty();
const r1 = S.merge(st, pull);
eq(r1.added, 4, 'first merge adds 4');
eq(S.merge(st, pull).added, 0, 're-merge adds nothing');
const sw = st.swimmers.X1;
eq(sw.swims['20'].date, '2025-10-05', 'multi-day meet uses best-time date');
eq(sw.swims['21'].date, '2025-10-04', 'multi-day meet falls back to start date');
const a = S.analyze(sw);
eq(a.events.map(e => e.event), ['50 FR SCY', '100 FR SCY'], 'events in distance order');
eq(a.events[0].best.time, '40.00', '50 best');
eq(a.events[1].best.time, '1:35.00', '100 best kept when later swim slower');
eq(a.swims.find(s => s.id === '20').change, -2.5, 'change vs earlier best');
eq(a.swims.find(s => s.id === '21').pb, false, 'slower swim is not a PB');
eq(a.meets[0].name, 'Two day', 'meets newest first');

// Capture of a summer-league style page (layout is a stand-in until a real SwimTopia capture arrives).
eq(S.eventFromText('Boys 9-10 50 Yard Freestyle', 'SCY'), '50 FR SCY', 'event text yards');
eq(S.eventFromText('Boys 9-10 25 Meter Backstroke', 'SCY'), '25 BK SCM', 'event text meters');
eq(S.eventFromText('Mixed 200 Medley Relay', 'SCY'), null, 'relay skipped');
eq(S.eventFromText('100 IM', 'SCM'), '100 IM SCM', 'IM default course');
eq(S.dateFromText('6/14/2026'), '2026-06-14', 'date m/d/y');
const cap = {
  kind: 'swimtracker-capture', version: 1, site: 'tidalwaves.swimtopia.com', title: 'Results', capturedAt: '2026-07-01T00:00:00Z',
  headings: ['Tidal Waves vs Sharks 6/14/2026'],
  tables: [{ heading: 'Tidal Waves vs Sharks 6/14/2026', rows: [
    ['Event', 'Name', 'Place', 'Time'],
    ['Boys 9-10 25 Yard Freestyle', 'Swimmer, Test', '2', '18.50'],
    ['Boys 9-10 25 Yard Freestyle', 'Other, Kid', '1', '17.00'],
    ['Boys 9-10 50 Yard Backstroke', 'Swimmer, Test', '4', 'DQ'],
    ['Boys 9-10 100 Yard Freestyle Relay', 'Swimmer, Test', '1', '1:20.00'],
  ] }],
};
const c = S.mergeCapture(st, 'X1', cap);
eq([c.found, c.added], [1, 1], 'capture reads only this swimmer, skips DQ and relay');
eq(S.mergeCapture(st, 'X1', cap).added, 0, 'capture re-import adds nothing');
const a2 = S.analyze(st.swimmers.X1);
eq(a2.events.map(e => e.event), ['25 FR SCY', '50 FR SCY', '100 FR SCY'], '25 free joins the event list');
eq(S.parseCapture({ tables: [{ rows: [['a', 'b']] }] }).notes[0], 'No table with Event and Time columns was found on that page.', 'unrecognized page note');

// Snapshot replacement: a newer complete pull replaces the USA Swimming swims, keeps captures.
const snap = S.empty();
S.merge(snap, pull);                                   // pulledAt 2026-01-10, swims 10, 11, 20, 21
S.mergeCapture(snap, 'X1', cap);                       // + one captured swim
const corrected = JSON.parse(JSON.stringify(pull));
corrected.pulledAt = '2026-02-01T00:00:00Z';
corrected.meetTimes[2] = [{ swimTimeId: 20, eventCode: '50 FR SCY', swimTime: '40.10', timeDrop: -2.4 }];   // 21 gone, 20 corrected
const rr = S.merge(snap, corrected);
const ids = Object.keys(snap.swimmers.X1.swims).sort();
eq([rr.added, rr.removed], [0, 1], 'newer pull: nothing new, one swim removed');
eq(ids.filter(k => !k.startsWith('cap-')), ['10', '11', '20'], 'snapshot replaced');
eq(ids.filter(k => k.startsWith('cap-')).length, 1, 'captured swim kept');
eq(snap.swimmers.X1.swims['20'].time, '40.10', 'corrected time replaces the old one');
eq(S.merge(snap, pull).older, true, 'older pull ignored');
eq(Object.keys(snap.swimmers.X1.swims).length, 4, 'older pull changed nothing');
const partial = JSON.parse(JSON.stringify(corrected));
partial.pulledAt = '2026-03-01T00:00:00Z'; partial.meetTimes[1] = null; partial.errors = ['meet 1 of 2: 500'];
eq(S.merge(snap, partial).removed, 0, 'partial pull removes nothing');
eq(Object.keys(snap.swimmers.X1.swims).length, 4, 'partial pull keeps meet 1 swims');
eq(snap.swimmers.X1.snapshotAt, '2026-02-01T00:00:00Z', 'partial pull does not move the snapshot');

// Sync between devices: the newer snapshot wins in both directions; captures are unioned.
const oldDev = S.empty(); S.merge(oldDev, pull);
const newDev = JSON.parse(JSON.stringify(snap));
const m1 = JSON.parse(JSON.stringify(oldDev)); S.mergeStores(m1, newDev);
const m2 = JSON.parse(JSON.stringify(newDev)); S.mergeStores(m2, oldDev);
eq(Object.keys(m1.swimmers.X1.swims).sort(), Object.keys(m2.swimmers.X1.swims).sort(), 'merge order does not matter');
eq(!!m1.swimmers.X1.swims['21'], false, 'removed swim does not come back from an older device');
eq(m1.swimmers.X1.swims['20'].time, '40.10', 'older device takes the corrected time');
eq(S.mergeStores(JSON.parse(JSON.stringify(m2)), oldDev).changed, false, 'older device brings nothing new');

// SwimTopia athlete best-times layout (Event | Time | Date | Meet; * = converted to yards). Values are made up.
const topia = S.parseCapture({ site: 'team.swimtopia.com', headings: ['Display Options'], tables: [{ heading: '', rows: [
  ['Event', 'Time', 'Date', 'Meet'],
  ['25 Freestyle', '20.10', '05/23/26', 'Home vs Away'],
  ['25 Backstroke', '24.00*', '06/27/26', 'Div 2 Championship (RR,SR,BHC)'],
  ['100 Individual Medley', '2:20.00', '05/30/26', 'Away at Pool'],
] }] }, {});
eq(topia.swims.map(x => [x.event, x.time, x.date, !!x.converted]),
  [['25 FR SCY', '20.10', '2026-05-23', false], ['25 BK SCY', '24.00', '2026-06-27', true], ['100 IM SCY', '2:20.00', '2026-05-30', false]], 'SwimTopia best-times table');
eq(Object.values(topia.meets)[0].type, 'Summer league (SwimTopia)', 'SwimTopia meets labelled');

// Times typed in or copied from the team app (date line, event line, time line; or all on one line).
const typed = S.empty(); S.merge(typed, pull);
const text = 'Test Swimmer Age 11, now 11 • Nov 14, 2026\n50 Back\n49.75Y\n100 Free 1:35.00 Sep 1, 2025\n50 Free 41.00 2025-12-01\nnot a swim';
eq(S.textToCapture(text).tables[0].rows.slice(1), [['50 BK SCY', '49.75', '2026-11-14'], ['100 FR SCY', '1:35.00', '2025-09-01'], ['50 FR SCY', '41.00', '2025-12-01']], 'typed text rows');
const tr = S.mergeCapture(typed, 'X1', S.textToCapture(text));
eq([tr.found, tr.added], [3, 3], 'typed swims stored');
const ta = S.analyze(typed.swimmers.X1);
eq(ta.swims.length, 6, 'typed swim USA Swimming already has is shown once');
eq(ta.events.find(e => e.event === '50 BK SCY').best.time, '49.75', 'typed swim in a new event');
eq(S.dateFromText('Oct 4, 2025'), '2025-10-04', 'month-name date');

// Captyn-style card page captured by the capture button: no tables, one swim per card, other swimmers skipped.
const cy = S.empty(); S.merge(cy, pull);
const cr = S.mergeCapture(cy, 'X1', { kind: 'swimtracker-capture', site: 'app.captyn.com', tables: [], lines: [
  'Nitro Swimming', 'ALL', 'YARDS', 'FASTEST ONLY', 'Test Swimmer', 'Age 11, now 11 • Nov 14, 2026', '50 Back', '49.75Y',
  'Other Kid Age 12, now 12 • Nov 14, 2026', '50 Back', '38.00Y', 'Test Swimmer Age 10, now 11 • Oct 4, 2025', '25 Fly', '34.42Y'] });
eq([cr.found, cr.added], [2, 2], 'Captyn cards: two swims for this swimmer');
eq(Object.values(cy.swimmers.X1.swims).filter(x => x.source === 'app.captyn.com').map(x => [x.event, x.time, x.date]).sort(),
  [['25 FL SCY', '34.42', '2025-10-04'], ['50 BK SCY', '49.75', '2026-11-14']], 'Captyn swims read');

// Meet-results text (HY-TEK layout, as the PDF reader rebuilds it). Names are made up.
const res = ['Some Club - Site License   HY-TEK\'s MEET MANAGER 8.0 - 9:13 AM 12/23/2026 Page 1',
  'Winter Splash - 12/19/2026', 'Results - Saturday Session',
  'Event 4 Boys 11-12 50 Yard Backstroke', 'Name   Age Team   Seed Time   Finals Time   Points',
  '1 Swimmer, Test   11 Some Club-ST   49.75   48.38', '2 Other, Kid   12 Some Club-ST   NT   55.10',
  'Some Club - Site License   HY-TEK\'s MEET MANAGER 8.0 - 9:13 AM 12/23/2026 Page 2',
  'Event 25 Boys 11-12 100 Yard IM', '--- Swimmer, Test   11 Some Club-ST   2:32.98   DQ',
  'Event 8 Boys 11-12 50 Yard Freestyle', '3 Swimmer, Test   11 Some Club-ST   45.61   x43.44', '4 Swimmer, Other   11 Some Club-ST   NT   50.00'];
const rc = S.textToCapture(res, 'Typed in', { lastName: 'Swimmer', firstName: 'Test' });
eq(rc.results, true, 'results layout recognised');
eq(rc.tables[0].rows.slice(1), [['50 BK SCY', '48.38', '2026-12-19', 'Winter Splash', '1'], ['50 FR SCY', '43.44', '2026-12-19', 'Winter Splash', '3']],
  'results: finals time, own name only (not a sibling), DQ skipped, page header ignored');

// A renamed hand-added meet wins over the old name in either merge direction.
const ren = S.empty(); S.merge(ren, pull); S.mergeCapture(ren, 'X1', S.textToCapture('50 Back 49.75 Nov 14, 2026'));
const renKey = Object.keys(ren.swimmers.X1.meets).find(k => k.startsWith('cap-'));
const renamed = JSON.parse(JSON.stringify(ren)); Object.assign(renamed.swimmers.X1.meets[renKey], { name: 'Real Meet', editedAt: '2026-12-23T00:00:00Z' });
const old1 = JSON.parse(JSON.stringify(ren)); S.mergeStores(old1, renamed);
const new1 = JSON.parse(JSON.stringify(renamed)); S.mergeStores(new1, ren);
eq([old1.swimmers.X1.meets[renKey].name, new1.swimmers.X1.meets[renKey].name], ['Real Meet', 'Real Meet'], 'meet rename syncs');

// Motivational standards table: spot values from the published 2024-2028 SCY/LCM tables, and every row ordered B (slowest) to AAAA.
const STD = require('../js/standards.js');
eq(STD.groups['11-12'].M['50 FR SCY'], [32.79, 30.49, 28.09, 26.99, 25.79, 24.59], '11-12 boys 50 free SCY');
eq(STD.groups['11-12'].F['100 BK SCY'][0], 86.59, '11-12 girls 100 back SCY B');
eq(STD.groups['10U'].M['50 FL SCY'][0], 46.49, '10U boys 50 fly B');
eq(Object.values(STD.groups).every(g => Object.values(g).every(t => Object.values(t).every(v => v.length === 6 && v.every((x, i) => !i || x < v[i - 1])))), true, 'standards ordered');

if (fail.length) { console.error('FAIL\n' + fail.join('\n')); process.exit(1); }
console.log('ok: store merge, analyze and capture parsing');

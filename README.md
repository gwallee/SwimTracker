# SwimTracker

Track a swimmer's times from the USA Swimming Data Hub (and summer-league pages such as
SwimTopia) in one place: best times, how each event has changed over time, and every meet.

## Use

1. **Install the buttons once** from `install.html`:
   - **SwimTracker pull**: on the swimmer's page at `data.usaswimming.org/search/athlete/<memberId>`
     (signed in with a free USA Swimming account). It runs in your own browser, uses the page's own
     device id and makes the same read-only requests the page makes, for that one swimmer, with a
     pause between requests. Then it adds them to SwimTracker (below).
   - **SwimTracker capture**: on any page that shows times in a table (SwimTopia athlete or meet
     results). It reads the tables already on screen (no requests of its own) and adds them the same way.
2. **After each meet**, tap the button. When it finishes it opens the dashboard as
   `<site>#add=<data>` (deflate + base64url) and the dashboard adds the swims, lists new best times
   and clears the link. The part after `#` is never sent to a server. If the pull had problems the
   button shows a panel with **Add to SwimTracker** / **Save file** (then **Import**).
   Importing again is safe: swims already stored are skipped. The site URL is built into the
   buttons (`tools/build.js`, `SWIMTRACKER_URL` to override).
3. **Dashboard** (`index.html`):
   - Tiles: meets, swims, best times at the last meet, biggest drop.
   - *Times over time*: **By event** (one event, faster = higher) or **By stroke** (pace per 25 so the
     25, 50 and 100 of a stroke share one chart, one marker shape per distance).
   - Best-times table (tap a row to chart it) and every meet with PB / NEW markers.

Each complete pull is a **snapshot**: Daniel's USA Swimming swims are replaced with exactly what the
Data Hub shows (corrected or removed times included); captured summer-league swims are kept. A pull
with errors only adds; a pull older than the stored one is ignored. Synced devices follow the newest
snapshot.

The access token is kept in the dashboard (Sync), not in the bookmarklets: they run inside the
USA Swimming page, whose scripts could see a token, and that site may block requests to GitHub.
The button hands the data to the dashboard, which saves it to the private repo at once.

Data lives in the browser (localStorage). **Export** saves it all as one file; importing that file
on another device restores it. If `data/store.json` exists next to the page (an Export file), the
page loads it when the browser has nothing saved, which is how a shared copy could be published.
This repository is public, so don't commit swimmer data unless you mean to publish it.

Data Hub endpoints used (`/api/times/swims`, undocumented; read from the site's own scripts):
`TimesSearch/GetMember/{id}`, `TimesSearch/GetBestTimesForMember/{id}`,
`TimesSearch/GetSwimmerMeets/{id}`, `TimesSearch/GetSwimmerMeetTimes/{id}/{meetId}`.

## Sync (optional)

**Sync** in the dashboard keeps the data in `store.json` in a **private** GitHub repo
(default `gwallee/SwimTracker-data`) through the GitHub API, with a fine-grained token entered on
each device and kept only in that browser (`js/sync.js`).

- Read/write token (Contents: Read and write, that one repo): the device loads the synced copy on
  open and when the tab comes back, and saves whenever new swims arrive. Saves merge first, so two
  devices adding meets never lose each other's swims (a save that races another is merged and retried).
- Read-only token (Contents: Read-only): view only, for family. It never writes.
- Tokens expire (at most a year); make a new one and enter it again under Sync.

## Compare

**Times over time → Compare events** charts two events against each other (actual times when the
distances match, pace per 25 when they differ) with a side-by-side table: swims, first, best, last,
best pace, and improvement in seconds and percent since the first swim.


The **Compare** card puts two selections side by side per event, with the change and "faster in N of M":
best times now, best times as of any meet date, or the swims at one meet.

## Share links

`https://gwallee.github.io/SwimTracker/#token=<token>` (or `/token/<token>/`, handled by `404.html`)
saves the token on that device and opens the dashboard, removing the token from the address bar
and history. Use a **read-only** token for family. The `#` form never reaches a server; the `/token/`
form is sent to GitHub Pages as part of the page request.

## Develop

Zero dependencies: plain HTML/CSS/JS (`index.html`, `css/app.css`, `js/store.js`, `js/sync.js`, `js/app.js`).

- `node tools/build.js` builds the bookmarklets (`bookmarklet/*.js`) into `install.html`.
- `node tools/test-store.js` checks merge, best times, drops and capture parsing (synthetic data).
- `node tools/test-sync.js` runs two devices (read/write and read-only) against a mocked GitHub API.
- `node tools/test-bookmarklet.js` runs both buttons on mocked pages and follows them into the dashboard (Playwright; no real requests).
- The capture importer recognizes tables by their header row (Event + Time required; Date, Meet,
  Place, Name optional). Its SwimTopia handling is a stand-in until a real capture is checked.

## On a phone

- **Charts:** press and drag sideways to move through the swims; the details show above the chart.
  A vertical swipe still scrolls the page. Tap elsewhere to hide the details.
- **Install as an app:** Safari → Share → Add to Home Screen (Chrome: Install app). It opens full
  screen and works offline with the last data. An installed app on iPhone keeps its own storage,
  separate from Safari, so turn on Sync in it too (Sync → paste the token); the buttons add times in
  Safari, and sync brings them to the app.
- **Captyn (team app):** in Safari, sign in at app.captyn.com, open the times list and tap the
  SwimTracker capture button. Only swims under your swimmer's name are added. In the Captyn phone
  app, copy the text if it lets you and paste it into Import.
- **Install the buttons from the copy of the site you use** (install.html on that address): the
  buttons send times to the site they were installed from.

## Next cuts

The **Next cuts** card compares each best time with the USA Swimming 2024-2028 Motivational
standards (B, BB, A, AA, AAA, AAAA; SCY and LCM, in `js/standards.js`). It shows the level
already reached, the next cut, how much time is left, and a bar for how much of the way from the
first swim to that cut has been covered. Closest cuts are listed first. The age group follows the
swimmer's age from the USA Swimming pull; it and boys/girls can be changed on the card. 25s and
short-course-meters swims have no standard there. Next cycle (2029), replace `js/standards.js`.

## Meet-results PDFs

Import accepts the results PDF a meet posts (HY-TEK Meet Manager and similar layouts). Only the
swimmer's own lines are added (matched on last and first name), using the finals time; DQ, NS and
scratches are skipped, and the meet name and date come from the PDF's title line. The PDF reader
(pdf.js from cdnjs) loads only when a PDF is picked. Copying the PDF's text and pasting it into
Import works the same way.

## Latest meet

The **Latest meet** card (top of the page) summarizes the newest meet: net seconds dropped in all (every swim
against the best time before it, slower swims included), best times reached, first places, and per swim a bar for the change
against the best time before that meet (right = faster) beside a small line of every swim of that
event so far, with the meet's swim ringed.

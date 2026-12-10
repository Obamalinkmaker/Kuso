# What was and was not verified

Verified by running them (build sandbox, Node 22, headless Chromium):
* Syntax check of all 61 first-party JS/JSON files.
* Backend: registration, login, logout, wrong password, duplicate names, input validation, cross-origin write rejection, data isolation between accounts,
  account deletion cascade, favorites, history, playlists (CRUD, order, duplicates, ownership), prefs, queue, guest import, Audius client behaviour,
  stream proxy with Range/206, outage and 429 handling, static-file allowlist, reader SSRF refusals.
* Browser end-to-end: UI search, **real audio playback through the stream proxy (playback clock advances, seek, pause, volume, mute)**, queue/next/previous/shuffle/repeat,
  gated-track handling, artist/track/playlist pages, guest library persistence, UI sign-up, library import into the account, server-side persistence, a second device
  logging in and seeing the same library/queue/settings, a second account seeing nothing, and no horizontal scrolling at 390 px width.

NOT verified: anything against the real Audius network. The sandbox's proxy blocks audius.co / api.audius.co, so search, artwork and streaming were exercised only against
`test/mock-audius.js`, which follows Audius's documented API shape from memory of its docs (data envelope, `artwork` sizes, `user`, `is_streamable`, `/stream` redirect).
If the live API differs (field names, the host, a required key), adjust `server/services/audius.js` (`normalize*` and `AUDIUS_API_BASE`). First thing to do after deploying:
open Music → Discover and press play on a trending track. Existing game-catalogue titles that contain the letters "AI" (third-party game names) were not touched.

## Scramjet
Verified (test/scramjet.test.js, run): Kuso's hook-up only, using a FAKE stand-in for the bootstrap package: the health flag, `/scramjet/` is served with its own CSP, proxy assets and the `/wisp/` upgrade are refused without a session or from a foreign Origin and accepted with both, and the main CSP stays strict.
NOT verified: Scramjet itself. `@mercuryworkshop/proxy-bootstrap` could not be installed here (no npm registry access) and downloads its runtime from npm at start-up, so the real proxy, the `scramjet/app.js` page against the real client API, and actual site browsing were never run. Test it first after `npm install` with SCRAMJET_ENABLED=true.

Run: `node test/scramjet-ui.mjs` (headless Chromium, fake bootstrap) checks that a browser tab uses `/scramjet/?embed=1&goto=…` when the setting is on. The real proxy still was not run.

Tab cloaking: `node test/cloak.mjs` (headless Chromium, run) checks presets, custom title, persistence across navigation/reload, restore on off, the panic key (target page intercepted) and the about:blank launcher. Panic key and launcher were tested with a stubbed destination, not a real external site.

Separate proxy origin: covered by a test in test/scramjet.test.js (ticket handoff, single-use, open-redirect refusal, proxy host exposes none of Kuso's routes or /api, main host never proxies, websocket needs proxy cookie + proxy origin) and `SEP=1 node test/scramjet-ui.mjs` (tab frame points at the proxy origin). It was tested with localhost vs 127.0.0.1 over http, using the fake bootstrap, so cross-site cookie behaviour under https/third-party-cookie blocking was NOT exercised. Dockerfile/compose: not built (no Docker daemon available).

Engines and Wisp hardening: tests run (stand-in packages): option values and host-block matching, the fallback engine's asset serving (login required, content types, path traversal refused), its scoped service worker, and that only /wisp/ upgrades are passed on. NOT verified: that the real wisp-js 0.4.1 honors allow_private_ips / allow_loopback_ips / hostname_blacklist / dns_servers; that Scramjet 1.1.0 accepts `prefix: '/~/sj/'` as written in scramjet/app.js (if it ignores it, its default /scramjet/ prefix would collide with Kuso's proxy page); the real fallback engine end to end.

Themes and particles: `node test/scenes.mjs` (headless Chromium, run) checks palette contrast for all 39 themes, that no seasonal or scene themes remain (a saved Christmas theme falls back to the default), that ordinary themes have no moving background, that particles are drawn and animate when chosen, that snow can be added to any theme, the off switch, reduced motion (setting and device flag) and the Settings controls.

Ordinary themes have no moving background by default; scenes.mjs checks the layer is hidden then, and that connected dots still draw, animate and react to the pointer when chosen in Settings.

## Security, devices and keywords
Run and passing here: `npm test` (27), `test/security-ui.mjs`, `test/improve-ui.mjs` (keywords from the top bar, phone-width decoration position). Not verified: Scramjet itself and Docker (no network/daemon in the build sandbox).

Command palette and icons: `test/palette-ui.mjs` ran and passed (open, filter, run, theme switch, empty state, Escape, no page errors). Visual polish (hover, depth, motion) was checked by screenshot on desktop only; phone view of the new card effects was not re-checked.

`test/settings-ui.mjs` ran and passed: no Scramjet switch, Keyboard shortcuts section lists the real shortcuts. The list was written from the key handlers in the code, not from every key being pressed in a browser.

Phone-width audit (360/390/768px) of home, browse, cloud, music, apps, chat, settings, account, proxy and downloads found no sideways scrolling; the games page was not in the audit because it crashes headless Chromium here. A shimmer animation on the home wordmark made headless Chromium crash in the scenes test, so it was removed. Settings search and palette bookmark search are covered by settings-ui and palette-ui.

Guest mode: proxy no longer requires an account by default (SCRAMJET_REQUIRE_LOGIN=false). Backend test covers guest asset access and the require-login option; test/scramjet-ui.mjs was run as guest (GUEST=1) and signed-in, in same-origin and separate-origin modes. Guests still use stand-in proxy modules here, so a real page through Scramjet is unverified.

## Full code audit (this round)
Checked: every JS file parses; all 168 internal imports resolve and the named exports exist; every page was opened in a browser in two themes, collecting console errors and failed requests (the only ones were Audius/cloud-gaming hosts that the build sandbox cannot reach); all settings sections open; cleanup of timers/listeners on route change was read in each view; no innerHTML takes user data. A separate read of the server code found real bugs, fixed here: (1) a malformed cookie could crash the whole process when SCRAMJET_REQUIRE_LOGIN=true; (2) client IP taken from the client-controlled end of X-Forwarded-For (defeated rate limits); (3) rate-limit map could grow without bound; (4) bad percent-encoding / bad redirect returned 500; (5) playlists over 100 tracks could not be reordered; (6) reader fetch had no timeout while reading the body; (7) unknown music routes answered 401 not 404; (8) chat history grew forever (now latest 500 per room); (9) library import could trigger thousands of Audius calls (capped at 300); (10) HEAD on audio left the upstream open; (11) ticket owner id was undefined; (12) docs/.env.example contradicted the defaults; .dockerignore now also excludes storage/ and sqlite files.
NOT fixed: DNS-rebinding in the reader and audio proxies (an attacker-controlled DNS name could resolve public at check time and private at connect time). Closing it needs a connection-level IP check (undici Agent) that is not available without installing packages. Keep SCRAMJET_REQUIRE_LOGIN=true and PROXY_ENABLED=false on a public server. Also not fixed: no package-lock.json (needs network to generate), so Docker builds use floating versions.
The frontend subagent review did not finish (rate limit), so the frontend was checked by the greps and browser crawl above, not by a line-by-line read of every file.

## API security
Per-IP request budgets, concurrency caps and temporary IP bans were built, tested, and then removed at the owner's request. What remains is the password-guess lockout, request hygiene (405/414/403) and hardened JSON headers, covered by `test/guard.test.js` (part of `npm test`).


## Enhanced Edition: seven features (this round)
**Run and passing:** `npm test` (48 backend tests, including cloud, backup and translate), `test/features-ui.mjs` (67 checks in real Chromium against a real server, run twice), and the earlier browser suites (e2e, cloak, scenes, security-ui, improve-ui, palette-ui, settings-ui, scramjet-ui in default/SEP/GUEST modes) after the changes.
`features-ui.mjs` covers: tab rename (and that it survives navigation), tab search (title/address matching, recently closed listed separately, reopen, 250 tabs), saved sessions (save, restore, persisted), translation (consent prompt names the provider, text replaced, *Show original* restores, unreadable page gives a message), search engines (defaults present, `javascript:` refused, custom engine, home engine separate from the address-bar engine), backup (create/download, executable/renamed-program/non-backup files refused, unsafe URLs and `__proto__` dropped, merge never overwrites, replace needs confirmation), sidebar pins (app, game, music control, custom link; real mouse drag reorder; unpin; collapse; music pin drives the player), Cloud (upload with progress, list, usage, executable and renamed-program refused, text/image preview, download bytes identical, rename, folders, delete, cloud bookmarks), isolation (a second account sees none of it and gets 404 on direct file ids, signed-out gets 401), a signed-in backup (cloud file names only, no password, no file contents), sync of pins / engines / sessions to a second device, replace-restore round trip, and the security activity list.
**Not verified, said plainly:**
- Translation uses a **stand-in provider** in tests. Real MyMemory output, its quota behaviour, and the browser's on-device Translator (headless Chromium reports the API but never answers, so the code times out and falls back) were not exercised for real.
- Translating real pages through **Scramjet** was not tested (Scramjet itself is not runnable in the build sandbox). The translate test used a same-origin page (the app's own `/404.html`). Cross-origin frames cannot be read by any browser, so they show the "can't be translated here" message.
- Cloud previews of PDF, audio and video were not opened in a browser test (image and text were). Upload of files near the 25 MB limit and the 250 MB quota were tested at the API level with small configured limits, not through the browser.
- Drag and drop was tested with a real mouse drag in Chromium only (no touch).
- The old Settings *Import settings* now accepts only appearance files; everything else goes through the validated Backup restore.
- Docker, live Audius, and the frontend subagent review remain as stated earlier. `main.js` still deletes data left by the removed AI feature (the only place those old names appear).
- Test flake noted: `improve-ui.mjs` failed once before and passed afterwards; a wait was added after its route change.


## This update
Run and passed in the sandbox: `npm test` (49), `test/features-ui.mjs`, `test/owner-games-ui.mjs` (owner gating, games paging), `test/scenes.mjs` (incl. particles animate with the device reduced-motion flag on), `e2e`, `cloak`, `improve-ui`, `palette-ui`, `settings-ui`, `security-ui`, and `scramjet-ui` (default, SEP=1, GUEST=1; stand-in proxy).
Not run: the real Scramjet proxy, Docker, real in-browser translation, and your own network.

### Tools update
`npm test` 54 (adds theme contrast, my-theme sanitising and calculator tests), `test/more-ui.mjs` (cloak presets, genres, random, notes, calculator, 8 new themes animate, my theme saves and animates), plus the older UI suites.
Not run: `npm run check-games` against the real game sites (no outside network here; tested on local servers), the interactive password prompt of `npm run setup` (needs a terminal), and Windows `npm.cmd` handling.

`test/more2-ui.mjs` covers play time (counts while open, not while closed), history, similar games, Resume, clearing history and the tab-group shortcut. `npm test` adds the owner-password-across-restarts test (55).

### Look and in-app apps update
`npm test` 55 and every UI suite re-run after the restyle, plus `test/apps-inapp-ui.mjs` (a Quick App click goes to `#/browse` with the app URL in a Kuso tab, opens no new window; Ctrl-click keeps new-tab behaviour).
Judged by eye from Chromium screenshots (Home, Settings, Music); "less vibe coded" is subjective. Not run: real Scramjet in the sandbox, so whether a given site loads inside the proxy depends on that site.

### SoundCloud and icons update
`npm test` 58 (new `test/soundcloud.test.js`), `test/soundcloud-ui.mjs` and all earlier UI suites re-run. The e2e suite lost its Audius music steps. The pinned "Music controls" test was removed with the feature.
Not tested: real SoundCloud playback, because the sandbox has no outside network, so the tests stub soundcloud.com and check the player iframe address, the saved list and the browser search tab. Whether SoundCloud lets a given track be embedded is up to the artist. Remote favicons were not tested against real sites.

### Audius removed, SoundCloud search added
Audius code, routes, tables (migration 0008), built-in player, queue, mini player and bundled MP3s were deleted. `npm test` (53) covers the SoundCloud search client against `test/mock-soundcloud.js` (token flow, headers, normalising, dropping blocked or off-site results, caching, outage, rate limit, bad credentials, not configured) and `test/migrate-music.test.js` (a database holding Audius rows upgrades and loses only the music tables). `test/soundcloud-ui.mjs` checks search without a link, play on click, the widget script under the page's real Content-Security-Policy (now allowing `https://w.soundcloud.com` for scripts), and the browser fallback when no keys are set.
NOT verified: anything against the real SoundCloud API. The sandbox has no outside network and I have no SoundCloud app credentials. The token request, `OAuth <token>` header, `/tracks?q=` endpoint and field names (`permalink_url`, `title`, `user.username`, `artwork_url`, `duration`, `access`) follow SoundCloud's published API notes, but if the live reply differs, adjust `server/services/soundcloud.js`. SoundCloud approves API apps itself, so getting a key may not be possible for everyone.

### Look pass 2
`test/look-ui.mjs` checks the new default (theme, no wallpaper, no button glow, 16:10 covers) and that the old untouched default migrates while a chosen accent or theme is kept. All other UI suites were re-run. "Looks less generated" was judged by eye from Chromium screenshots and remains subjective.

### Removed features (reader proxy, cloud files, command palette, backup/restore)
Older notes above that mention these describe features that no longer exist. `npm test` and the browser suites were updated to match (tests for the removed features were deleted; `api.test.js` and `cloud.test.js` now check that their endpoints return 404).

### Kuso Red, Audius, relay games
`npm test` 47; browser suites music-ui, relay-ui and the all-pages sweep pass against local stand-ins for Audius and for the game host. NOT verified: real Audius (needs your key), real jsDelivr, real playback on your machine.

# Kuso — Full-Stack Music Edition

Kuso is a browser hub (home, search, app and game libraries, tabbed browser, bookmarks, history, themes, clock) with a
**Node.js + SQLite backend** and **music from [Audius](https://audius.co/) plus bundled tracks**.

* No npm dependencies and no paid services. Needs **Node.js 22.13 or newer** (uses the built-in `node:sqlite`).
* No API key is needed for basic operation.

## Quick start

```bash
node -v            # must be v22.13+
npm start          # or: node server/index.js
# open http://localhost:3000
```

The database (`storage/kuso.sqlite`) and all tables are created automatically on first start (migrations in `migrations/`).
Copy `.env.example` to `.env` to change settings. `npm run migrate` applies pending migrations without starting the server.

## What is real

| Area | Implementation |
|---|---|
| Accounts | Register / login / logout / delete account. Passwords hashed with scrypt (per-user salt, constant-time compare). Sessions are random 256-bit tokens in an `HttpOnly; SameSite=Lax` cookie (`Secure` over HTTPS); only the SHA-256 of the token is stored. Rate-limited. Origin check on writes. |
| Cloud sync | While signed in, settings, theme, bookmarks, history, saved apps/games, favorites and other preferences are saved to the account (`users.data`, ≤1 MB) a moment after each change and loaded on login on any device. |
| Audius music | `GET /api/music/search?q=` and `/api/music/stream/:id` talk to Audius from the server, with the API key kept server-side (`AUDIUS_API_KEY`, free at https://api.audius.co/plans). Without a key the 20 bundled Kuso Originals tracks still play. |
| Community chat | The lobby chat is its own page (`#/chat`). |

## Music (Audius)
Search, trending, favourites, playlists, a queue and a mini player that follows you between pages. Audius needs a free API key: create one at <https://api.audius.co/plans>, then set `AUDIUS_API_KEY` in `.env`. Tracks stream through this server (Range requests supported). Favourites, playlists and history are stored per account in SQLite; guests keep them in the browser. The bundled **Kuso Originals** tracks need no key.
Games: entries marked `relay` in `data/games.json` (about 22,800, hosted on jsDelivr, which serves HTML as plain text) are fetched by the server and served from `/api/play` in a sandbox, so they run instead of showing source code.

## Configuration (`.env.example`)
`PORT`, `HOST`, `DB_PATH`, `COOKIE_SECURE` (`auto|true|false`), `TRUST_PROXY`, `SESSION_DAYS`, `ALLOWED_ORIGINS`,
`AUDIUS_API_KEY` (optional, server-only), `SCRAMJET_REQUIRE_LOGIN`, `SCRAMJET_TRANSPORT`.

## API reference
All responses are JSON `{ ok: true, ... }` or `{ ok: false, code, message }`. Write requests must be `application/json`.

**Health**: `GET /api/health`

**Account** — `GET /api/account` (session status + saved data); `POST /api/account` with `action`:
`signup {username,password,data?}`, `login {username,password}`, `logout`, `save {data}`, `delete {password}`.

**Chat** — `GET /api/chat?room=lobby&after=<id>`, `POST /api/chat {room,name,text}`.

**Music** — `GET /api/music/search?q=…`, `/api/music/trending`, `/api/music/stream/:id`, plus account-only `/api/music/favorites`, `/my-playlists`, `/recent`, `/prefs`. `GET /api/play?u=…` serves relay games.

## Enhanced Edition: seven features
All seven live in the existing interface (no new top-level navigation items).

1. **Advanced browser** (Browse): tabs you can create, close, switch, rename (double-click a tab or right-click, *Rename tab*), pin and group; *Recently closed*; **saved sessions** (More menu, *Saved sessions*: save the open tabs under a name, restore by adding or replacing); loading, slow-site and blocked-site states with Retry. Sessions and tab preferences are stored in your settings and synced when signed in.
2. **Kuso Cloud** (nav item *Cloud*, tabs *Bookmarks / Cloud gaming*): bookmarks that follow your account, merged per item. (File storage was removed.)
3. *(Backup and restore was removed.)*
4. **Custom sidebar**: the sidebar's *Pinned* list holds apps, games, bookmarks and custom links. Drag to reorder (or Alt+Up/Down on a focused pin), unpin with the x, collapse/expand the sidebar. Saved with the sidebar preferences and synced across devices when signed in.
5. **Tab search**: Ctrl/Cmd+Shift+A (or the magnifier in the tab strip). Matches title and address as you type, jumps to the tab on Enter or click, lists *Recently closed* tabs separately, draws at most 50 rows so hundreds of tabs stay fast.
6. **Page translation**: the globe/translate button in the browser bar. It uses your browser's own on-device Translator when it has the language pair (nothing leaves the device); otherwise it offers the server translation service **only after you agree**, naming the provider and what is sent (page text only). Default provider is MyMemory (free, no key, small daily quota); `TRANSLATE_PROVIDER=libretranslate` with `TRANSLATE_URL` uses a LibreTranslate server; `none` turns it off. Pages that Kuso cannot read (cross-origin frames) get a clear message and an offer to open the reader view; nothing is invented. *Show original* restores the page.
7. **Search engine manager** (Settings, *Search engines*): Google, DuckDuckGo, Bing (plus Brave and Startpage) built in; choose the default, add / edit / remove custom engines (https only, must contain `%s`, `javascript:` and other schemes are rejected), and pick a separate engine for the Home page. Synced when signed in.

New endpoints: `/api/cloud/bookmarks*`, `/api/translate*`, and `activity` on `/api/account` (your own security events, shown on the Account page). All require login except translate, which requires `consent:true`. Per-user rate limits apply; security events (denied access, rejected uploads, restores, sign-ins) are written to `security_events`.

## Themes and scenes

* **39 themes**, in plain colours: no glow, no gradients, no scenery. The seasonal themes (Christmas, Halloween, Winter, Spring, Summer, Autumn) and the automatic-season switch were removed. A saved seasonal theme opens as the default look.
* **Particles** (connected dots, snow, embers, petals, stars, leaves, bubbles) can be added to any theme in Settings. They pause in hidden tabs, and "Always reduce motion" makes them still.
* **Video wallpaper:** Settings → Wallpaper has "Blossom Night (video)", a muted looping clip (black-and-white blossoms, about 6 s, 1060×516 so it is upscaled on large screens). Press Apply to keep it. Panels turn see-through while a wallpaper is on, and "Always reduce motion" shows only the still picture. To use your own clip, replace `wallpapers/blossom-night.mp4` and `.jpg`.
* **GeForce NOW:** Cloud → Cloud gaming has a CloudMoon / GeForce NOW switch, and Apps has a GeForce NOW tile. Like other proxy sites, GeForce NOW loads inside the page through the Scramjet proxy (owner account, proxy running). Without the proxy it falls back to buttons that open it in the Kuso browser or a new tab. The game stream itself is WebRTC straight to NVIDIA, so it can fail on networks that block NVIDIA, and it may not work through the proxy; the new tab is the fallback. You need your own NVIDIA account.

* **Full-window pages:** Browser and Cloud gaming fill the window under the navigation bar. Home, Games, Settings and the rest stay one click away in the bar.
* Everything is drawn locally (canvas and inline SVG): no downloads, no external images.

## Account security and quick-search keywords

- **Change password / devices** (Account → Security, server mode only): change your password (current password required; other devices are signed out), see signed-in devices, sign one out, or sign out all others. API actions: `sessions`, `revoke`, `password`. Migration `0004_session_meta.sql` adds session metadata.
- **Quick-search keywords**: type `yt lofi`, `gh repo`, `w cats` (also `mdn`, `maps`, `imdb`, `r`, `ddg`, `amz`, `so`) in the address bar to search that site. Add your own in Settings (template must be https and contain `%s`).

The Scramjet proxy no longer has an on/off switch: it is always on when the server has it enabled and you are signed in. Settings → Keyboard shortcuts lists every shortcut.

Settings has a search box that narrows the sections as you type.

## API security

- **Password guessing:** 5 wrong passwords for one account from one IP locks that account for that IP for 15 minutes. Other networks are never affected, so nobody can lock you out of your own account from elsewhere. This also covers change-password and delete-account. Trade-off: someone who knows your username can lock you out for 15 minutes by guessing, but cannot get in. Tunable in `.env`.
- **There are no global per-IP request budgets, concurrency caps or temporary IP bans.** (They were built and then removed on request.) The older per-endpoint limits still apply: sign-in/sign-up attempts, chat, reader fetches, music requests, cloud uploads.
- **Request hygiene:** only GET/HEAD/POST/PUT/PATCH/DELETE/OPTIONS are accepted (405 otherwise), URLs over 2048 characters get 414, JSON bodies must arrive within 15 seconds, cross-site writes (`Sec-Fetch-Site: cross-site`) and foreign `Origin`s get 403.
- **Hardened JSON headers:** `X-Frame-Options: DENY`, `Cross-Origin-Resource-Policy: same-origin`, a locked-down `Content-Security-Policy`, `Permissions-Policy`, `nosniff`, `no-store`.
- Behind a reverse proxy set `TRUST_PROXY=true` so the real client IP (the rightmost `X-Forwarded-For` entry) is used for the remaining per-endpoint limits.
- Security events (failed sign-ins, lockouts, denied access to another user's files, rejected uploads, restores) are stored and shown to you under Account.

## Using Kuso without an account

No account is needed for anything, including the web proxy. As a guest your settings, bookmarks, favorites, playlists and history are kept in this browser only: they are not synced and are lost if you clear site data. Make an account any time to sync them. Operators can require accounts for the proxy with `SCRAMJET_REQUIRE_LOGIN=true`.

## Icons

The icon set is duotone (soft fill + line) with new icons for Browser and Chat; sidebar icons can be re-picked in Settings → Sidebar.

## Tab cloaking (Settings → Browser & tabs)

* **Tab label:** presets (Documents, Notes, Calculator, New Tab, My Files) or a custom title and emoji icon. The label stays when you move between pages and after a reload, and turning it off restores the normal title.
* **about:blank launcher:** opens Kuso inside a blank tab (allow pop-ups).
* **Panic key:** optional single key (default `` ` ``) that jumps to a page you choose (default Wikipedia). It does not erase anything.

This only changes how the tab looks. It does not hide activity from a network, school or device administrator. Presets are deliberately generic (no real company names or logos).

## Optional Scramjet integration (disabled by default)

Kuso can embed [Scramjet](https://github.com/MercuryWorkshop/scramjet) (MercuryWorkshop) as a full-site web proxy at `/scramjet/`.

```
npm install                 # fetches Scramjet (listed in package.json), wisp-js, libcurl-transport and bare-mux
# .env  (copy .env.example to .env first)
SCRAMJET_ENABLED=false       # explicitly opt in only on a network you administer
SCRAMJET_REQUIRE_LOGIN=true
SCRAMJET_TRANSPORT=libcurl   # or epoxy
npm start
```

When explicitly enabled, the bootstrap package may download Scramjet, its controller and transport from the npm registry, so the server needs outbound internet. Then open **Proxy → Open web proxy** in Kuso.
How it is wired: the bootstrap's request router runs before static files; its `/wisp/` websocket is accepted only from the same origin and, by default, only with a valid Kuso session; `/scramjet/*` has its own CSP (WebAssembly allowed) while the main app keeps the strict one.
**Interstellar-style use:** open **Proxy** and tick *Open browser tabs and online games through Scramjet*. Browser tabs and publisher-hosted games then load inside `/scramjet/?embed=1` frames instead of directly. (This follows the idea of the [Interstellar](https://github.com/UseInterstellar/Interstellar) project; I could not read its source, so nothing was copied from it.)
If the package is missing, Kuso prints a message and starts without it.

**Security:** proxied pages run on Kuso's own origin (that is how Scramjet works), so a hostile page could act as your logged-in Kuso user (guests have no account to attack). On a public server set `SCRAMJET_REQUIRE_LOGIN=true` (the server prints a warning at startup if it is open) so strangers can't use it as an open relay. Use a Kuso server you trust, don't sign in to other sites through it, and ideally host the proxy on a separate subdomain. Also: a web proxy lets visitors make your server request arbitrary sites. Leave `SCRAMJET_REQUIRE_LOGIN=true`, and check your host allows it. Whether Wisp blocks private/internal addresses is up to the Scramjet package, not verified here.
**License:** Scramjet is AGPL-3.0. If you offer Kuso with Scramjet to others over a network, you must make the corresponding source available to them.

### Engines and Wisp hardening
* `SCRAMJET_ENGINE=auto` (default) tries the `@mercuryworkshop/proxy-bootstrap` package first, then falls back to the classic Scramjet 1.x set-up (service worker + bare-mux + libcurl + Wisp; its service worker is scoped to `/~/sj/` so it never touches Kuso's pages). Force one with `bootstrap` or `legacy`. `npm install` fetches the packages for both.
* The Wisp server (what actually connects to other sites) is configured by Kuso: TCP only, private and loopback addresses refused, filtering DNS (`SCRAMJET_DNS`, default `1.1.1.3,1.0.0.3`; empty = system resolver) and an optional `SCRAMJET_BLOCK_HOSTS` list. Those option names come from the wisp-js docs and Scramjet's demo; whether your installed wisp-js version honors each one should be checked once (try opening `http://localhost:3000/` through the proxy; it should be refused).
* Open the proxy page with `/scramjet/?url=https://example.com` (or `?goto=`) to start on a page.

### Safer: give the proxy its own address (recommended for public hosting)
Point a second hostname at the same Kuso server (for example `proxy.example.com` next to `kuso.example.com`) and set:
```
SCRAMJET_ORIGIN=https://proxy.example.com
SCRAMJET_MAIN_ORIGIN=https://kuso.example.com
```
Then proxied pages run on the proxy hostname and cannot read Kuso's cookies, storage or `/api` (the proxy hostname returns 404 for all of Kuso's own routes). Kuso hands your browser a one-time, 60-second ticket that the proxy hostname swaps for its own proxy-only cookie; the Wisp websocket needs that cookie and the proxy origin. Use https for both. Browsers that block third-party cookies may stop the embedded tabs from signing in; the proxy page still works when opened on its own at `/scramjet/`.
Kuso's own address bars use your chosen search engine.

### Ultraviolet and Epoxy (extra proxy options, from Interstellar)
`npm install` also fetches the optional `@titaniumnetwork-dev/ultraviolet` package and installs the Epoxy transport from `vendor/` (that folder must stay with the project). When they are present the **Proxy** page shows two choices: the engine (Scramjet or Ultraviolet) and the connection (libcurl or Epoxy's end-to-end encrypted one). The defaults are unchanged. Ultraviolet runs in its own service worker that only controls `/~/uv/`, and everything is behind the same proxy login and Wisp hardening as Scramjet. If a package is missing, its choice simply does not appear.
Kuso's automated tests for this use fake stand-ins for both packages, so they check the wiring (routes, login, the page choices, the frame address) and not Ultraviolet or Epoxy themselves. Try both choices on a real install before relying on them.

## Docker
`docker compose up --build` (or `docker build -t kuso . && docker run -p 3000:3000 -v kuso-data:/data kuso`). The database lives in the `/data` volume. The Dockerfile has not been built in the environment this was written in (no Docker daemon there), so treat it as untested.

## Database
SQLite file at `DB_PATH`. Tables: `users`, `sessions`, `messages`, `music_tracks`, `music_favorites`, `music_recent`, `music_playlists`,
`music_playlist_tracks`, `music_prefs`, `music_queue`, `schema_migrations`. To change the schema add `migrations/0004_name.sql`; it runs once, in order, inside a transaction.
Back up by copying the `.sqlite` file (plus `-wal`/`-shm` while running).

## Free deployment (any Node host)
SQLite needs a disk that survives restarts; the code itself is host-agnostic.
* **Render / Railway / Fly.io / a VPS**: build command none, start command `npm start`, set `TRUST_PROXY=true`, `COOKIE_SECURE=true`,
  and mount a persistent disk, e.g. `DB_PATH=/data/kuso.sqlite`. Free tiers without a persistent disk lose accounts on restart — pick one with a volume, or accept that.
* **Docker**: `FROM node:22-slim`, copy the project, `CMD ["node","--disable-warning=ExperimentalWarning","server/index.js"]`, mount a volume at the `DB_PATH` directory.
* Static-only hosts (GitHub Pages, Cloudflare Pages without Functions) cannot run the backend; the old Cloudflare Worker was replaced by `server/`.

## Tests
`npm run check` (syntax) · `npm test` (backend: auth, isolation, Audius client, migrations, static security) · `npm run test:features` (headless Chromium, the seven Enhanced-Edition features end to end) · `npm run test:e2e` (headless Chromium; needs Playwright installed globally).
**Important:** the automated tests use `test/mock-audius.js`, a local stand-in for Audius (and the browser tests stub soundcloud.com). They prove Kuso's code works; they do not prove live SoundCloud behaviour.

## Project layout
`server/` backend · `migrations/` SQL · `src/` frontend (ES modules, no build step) · `audio/` bundled tracks · `test/` tests · `x/`, `games/`, `data/` game assets (unchanged).


## Update: owner-only proxy, games, themes

- **Proxy integration is disabled by default.** To enable it on a network you own or are authorized to administer, set `SCRAMJET_ENABLED=true`, configure a private `OWNER_PASSWORD`, and retain `SCRAMJET_REQUIRE_LOGIN=true`. There is no built-in owner password. The Scramjet proxy itself has not been run in the build sandbox (no network); only its gate and routing were tested with a stand-in.
- **Games:** 34,063 entries including the PotatoLand list. The Games page renders 48 cards at a time and loads more as you scroll; static files are gzipped.
- **Removed:** the Downloads page and its sidebar item, the My files tab in Cloud, and the video "live" wallpapers (still pictures and your own uploads remain).
- **Themes and particles:** every theme has its own particle type (snow, petals, embers, bubbles, stars, leaves, fireflies, neon rain, code rain, network). Particles keep moving even if your device has *reduce motion* on; choose *Always reduce motion* in Settings to freeze them.
- **Home:** flat surfaces, a single accent, no glows or gradient text.
- Search defaults to Google (DuckDuckGo, Bing, Brave, Startpage are listed). Most big sites refuse to be shown inside a plain frame, so the owner account with Scramjet running is what makes them open.


## Update: more tools, genres, themes

- **One-command setup:** `npm run setup` checks Node, creates `.env`, optionally sets the owner password, and runs `npm install`.
- **Games:** 15 genre filters (Action, Shooter, Racing, Sports, Platformer, Adventure, Horror, Sandbox, Idle, Multiplayer, Puzzle, Strategy, Classic, Casual, Arcade). The PotatoLand games were sorted by title keywords with `scripts/categorize-games.mjs`, so some will sit in a wrong genre. A **Random game** button sits in the toolbar.
- **Dead links:** run `npm run check-games` on your own computer (it needs internet and takes a while: it requests every game URL, resumable). It writes `data/dead-games.json`; restart Kuso and dead games are hidden, and games whose site refuses to be framed show a hint. Delete that file to start over. It was tested here against local stand-in servers only, not the real game sites.
- **Notes** (sidebar): plain-text notes with search, pin, copy and download. They live in your account data, so they sync.
- **Calculator** (Apps & Tools): typed or keypad maths with no code evaluation.
- **Themes:** eight new ones (Synthwave, Cyberpunk, Aurora Borealis, Deep Sea, Volcano, Galaxy, Mint Fresh, Cotton Candy) with their own particles, plus **Make your own theme** in Settings → Themes (pick background, panels, accents and a particle type; text colour is chosen for readability).
- **Tab cloaking:** 12 more neutral labels (Spreadsheet, Slides, Inbox, Calendar, Homework, Study guide, and others). There are no copies of real brands' names or logos.
- **Wallpapers:** 11 generated scenery wallpapers (`node scripts/generate-wallpapers.mjs` rebuilds them); 12 more search engines (17 total).
- **Owner password:** the stored password follows `OWNER_PASSWORD` in `.env` each time the server starts.

## Update: history, similar games, owner password

- **Game history** (Games → History): every game you played, plays, time played and when. Time counts only while a game is open and the tab is showing. Clear it any time.
- **Continue playing** on Home (on by default for new accounts; for an existing one, switch it on in Settings → Home page) with a Resume button.
- **Similar games** under every game: same genres, shared tags and similar titles.
- **Tab groups with colours** already existed (right-click a tab). New: "Group all N tabs from this site".
- **Owner password:** change it on the Account page (Change password). It now stays across restarts. `OWNER_PASSWORD` in `.env` only overrides it when you change that value in `.env`.

## Update: calmer look, apps open inside Kuso
- **Less "generated" look.** A final stylesheet (`src/styles/refine.css`) flattens the surfaces: no gradients or glow, smaller radii, quieter chips and a muted nav. Home is a plain greeting, a search box and a compact list. The extra Play style filters sit behind a "More filters" disclosure. Game art is slightly desaturated and the default wallpaper dim is 0.6. Remove the `refine.css` link in `index.html` to go back to the old look.
- **Apps open in the built-in browser.** Clicking a Quick App or Quick link opens it in a Kuso browser tab (Scramjet for the owner account) instead of a new window. Ctrl/Cmd-click or middle-click still opens a normal new tab. Sites that refuse to be framed show the "can't be shown inside Kuso" notice for non-owner accounts; use the owner account or open in a new tab.

## Update: new look, Audius music back, games fixed
- **Kuso Red.** New default theme, red K mark, flat panels, tighter corners and a bar under the current page. People on the old default move to it once; every other theme is untouched.
- **Music is Audius again** (the original player: search, trending, favourites, playlists, queue, mini player, bundled tracks). SoundCloud is gone.
- **Movies and TMDB are removed.**
- **Games:** about 22,800 catalogue games load through `/api/play` because their host serves them as text. Not tested against the real jsDelivr from here.

## Update: second pass on the look
- New default theme **Kuso Ink** (near-black with one muted blue accent) and **no wallpaper** by default. If your saved look is the untouched old default (purple theme plus mountain wallpaper, no custom accent), it moves to the new default on first load; anything you chose yourself is kept. Pick the old look again under Settings → Themes and Wallpaper.
- Placeholder game covers are flat tones with a small title instead of gradients and giant text (`npm run flatten-covers` redoes them). Real cover art is untouched, and covers keep their 16:10 shape.
- No glow on buttons, quieter badges, Settings categories as a plain tab row, app edit/remove buttons only on hover or focus, a flat logo.


## Update: proxy works without signing in
The web proxy (Browser, Cloud gaming and proxied games and apps) no longer needs the owner account. `SCRAMJET_REQUIRE_LOGIN` now defaults to `false`; set it to `true` to go back to owner-only. With it open, anyone who can reach your server can use it as a proxy, so do not leave it open on a public address.


## Update: removed features
Removed on request: the **reader proxy** (the Browser's reader view, the Proxy page's backends, test and history panels, the Reader card in Apps, and `/api/proxy`), **cloud file storage** (uploads, folders, quota; cloud bookmarks stay; migration `0009_drop_cloud_files.sql` drops the two empty tables), the **command palette** (Ctrl/Cmd+Shift+P), and **Backup and restore** (Settings and `/api/backup`). The Proxy page now has the Scramjet web proxy, a privacy status and clearing of local session data. `PROXY_ENABLED`, `PROXY_ALLOWLIST` and `CLOUD_*` settings no longer do anything.
## Update: renamed to Kuso
The app is now called **Kuso** everywhere (name, themes, tab titles, storage keys, cookie, package and Docker names, the icon). On first load Kuso copies old `zyro…` browser settings to the new names, accepts old `zyro-*` theme ids, and keeps using an existing `storage/zyro.sqlite` database if there is no `storage/kuso.sqlite`. Uploaded wallpapers and files keep their old internal database name so they are still found. Everyone is signed out once because the session cookie is now `kuso_session`. The owner account `L0ovyn` is unchanged.

## Deploying on Render (or any Node host)
1. Push this folder to GitHub, then on Render choose **New > Blueprint** and pick the repo (`render.yaml` is included), or **New > Web Service** with build command `npm install --omit=dev` and start command `npm start`. It must be a *web service*, not a static site: chat, music, accounts and the web proxy all run on the Kuso server.
2. Set `NODE_VERSION=22.12.0`, `OWNER_PASSWORD` and (for music) `AUDIUS_API_KEY`. Render sets `PORT` itself; Kuso reads it and trusts Render's proxy headers automatically.
3. **Keep accounts and chat on the free plan.** Render's free disk is wiped on every restart or sleep, so accounts, passwords and chat vanish and the same username can be registered again. To prevent that, make a PRIVATE GitHub repo (with a README so it has a main branch), create a fine-grained token limited to that repo with "Contents: Read and write", and set `BACKUP_GITHUB_REPO=owner/name` and `BACKUP_GITHUB_TOKEN`. Kuso then saves the database there every couple of minutes when something changed and on shutdown, and restores it when it starts with no database. `/api/health` shows `backup` status. The copy holds password hashes and chat, so the repo must stay private. A paid plan with a disk (see `render.yaml`) is the other way.
4. The web proxy (Scramjet) is always on. It uses WebSockets, which Render supports. If it does not start, the Render logs say why in the first lines after boot.
4. Render's free plan sleeps when idle and wipes the database on each deploy, so accounts are lost. For permanent accounts use a paid plan with a disk and set `DB_PATH=/data/kuso.sqlite`.
5. Not tested from here: I can run the server, but not a real Render deploy or the real Scramjet engine.

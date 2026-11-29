# my-OpenGotha — portable web reimplementation of OpenGotha

> ## ⚠️ Personal study fork — not the original OpenGotha
>
> This repository is a **personal fork of [OpenGotha](https://github.com/lucvannier/opengotha)**,
> the Go tournament manager by **Luc Vannier**. It is a test of concept and a
> study project: an independent reimplementation in plain HTML5/CSS/JavaScript
> with an Electron shell, kept for my own learning. It is **not a maintained
> release**, and it is not affiliated with or endorsed by the original author.
>
> - **All credit for OpenGotha goes to the excellent original work by Luc
>   Vannier.** The rules, pairing/standings model, XML tournament format and
>   many UI ideas are OpenGotha's; the reference implementation is his
>   Java/Swing application. This fork exists because that work is worth
>   studying.
> - **For a real tournament, use the original OpenGotha**
>   ([GitHub](https://github.com/lucvannier/opengotha)), not this fork. Treat
>   this code as a workbench: features may be incomplete or break, and changes
>   are not reviewed by anyone.
> - **Licensing:** GPL-3.0-or-later, matching the original. Original OpenGotha
>   © Luc Vannier. See [`LICENSE`](LICENSE) and [`NOTICE`](NOTICE).
> - **No warranty.** Always keep the original tournament file until you have
>   verified the round-trip.

my-OpenGotha reimplements OpenGotha's tournament workflow for Windows 10/11,
designed to live on a USB stick and run without installing anything. It reads
and writes the original OpenGotha XML format.

### Initial accounts

| User id | Password | Role |
|---|---|---|
| `admin` | `admin` | Admin |
| `organiser` | `organiser` | Organiser |
| `judge` | `judge` | Judge |
| `coach` | `coach` | Coach |
| `player` | `player` | Player |

Fan needs no account. Change the initial passwords after the first sign-in
(Settings → Account, or Admin → Reset password).

Status: **1.3.0** — portable shell, lossless OpenGotha XML, setup/players,
MacMahon and Swiss pairing, results, standings, publication, projector,
database import, autosave/recovery, undo/redo, audit log, translated shell,
three themes and SQLite-backed role-based access control.

User documentation: [`docs/USER-GUIDE.md`](docs/USER-GUIDE.md).

![Pairings screen](docs/p3-pairings.png)

## Run it

Fastest: double-click `release\win64\my-OpenGotha.exe` (or `Start
my-OpenGotha.bat` in the release ZIP). Data is stored in `data` next to it; no
install, no admin, no network. Use `my-OpenGotha (safe mode).bat` if the window
fails to start on an old machine.

Development (needs Node 20+):

```powershell
cd webapp
npm install --ignore-scripts          # see "Install notes" below
node node_modules/electron/install.js # downloads the Electron runtime
npm test                              # builds dist/ and runs unit + DOM tests
npm run dev                           # build + launch
```

Release build (portable folder, ZIP and SHA-256):

```powershell
npm run package:win
# release\win64\my-OpenGotha.exe
# release\my-OpenGotha-<version>-win64.zip
# release\SHA256SUMS.txt
```

**Running it:** extract the ZIP to a folder first (do not run from inside the
ZIP), then double-click `Start my-OpenGotha.bat`. The launcher retries in
compatibility mode if the normal start fails. If nothing appears, run
`Diagnose.bat` and send `diagnose.txt`.

## Layout

```
webapp/
├─ app/
│  ├─ css/           design tokens, layout, tables, modals, print
│  └─ js/
│     ├─ core/       model · ranks · XML reader/writer (DOM-free except parsing)
│     ├─ views/      setup · players
│     ├─ ui/         escaping helpers
│     └─ main.js     app shell, routing, state, dialogs, save/open
├─ electron/         main process, preload, portable path resolution, menu
├─ build/            build.mjs (esbuild bundle), portable.mjs (USB packaging)
├─ dist/             built renderer (generated)
├─ release/win64/    portable build (generated)
├─ tests/            node:test suites + jsdom renderer tests + fixtures
├─ tools/            make-demo.mjs (sample tournament for screenshots/manual QA)
├─ docs/             PLAN.md, format notes, screenshots
├─ data/             tournaments, autosave, backups, logs (generated, on the stick)
└─ portable.marker   marks the USB root so data/ always travels with the app
```

## Portable storage rules

- The app walks up from `my-OpenGotha.exe` until it finds `portable.marker`; all
  state goes to `<root>/data`, never to `%APPDATA%`.
- No absolute paths are stored anywhere, so drive letters may change freely.
- Saves are atomic (temp + rename), with rolling backups and autosave.
- Chromium's disk cache is capped at 8 MB to spare small/FAT32 sticks.
- If the stick is read-only, the app opens in read-only mode instead of failing.

## Install notes (this sandbox / locked-down machines)

`npm install` may fail when lifecycle scripts are blocked (`spawn EPERM`).
Workaround:

```powershell
npm install --ignore-scripts
node node_modules/electron/install.js
```

If the download cache must live inside the project:

```powershell
$env:electron_config_cache = "$PWD\.electron-cache"
node node_modules/electron/install.js
```

The Electron zip can also be extracted manually into `node_modules\electron\dist`
followed by writing `path.txt` containing `electron.exe`.

## What works today

- Application shell with seven sections, keyboard shortcuts (`1`–`6`, `Ctrl+S`,
  `Ctrl+O`, `Ctrl+N`, `Esc`), dark/light theme.
- **Lossless OpenGotha XML**: reads and writes `dataVersion` 200/201 files,
  preserves unknown attributes and unfamiliar sections, round-trips real
  upstream files to an identical model.
- **Setup screen**: identity, dates, rounds, komi, board size, McMahon
  bar/floor/zero, ordered placement criteria — all editable with live validation.
- **Players screen**: add/edit/delete with a modal editor, search by name, club,
  country or EGF PIN, rank/rating validation, duplicate-key handling, CJK names.
- Renaming a player rewrites every game, bye and team board reference.
- **MacMahon and Swiss pairing**: weighted criteria (no repeat games, score
  proximity, colour balance, club separation, DUDD float balance, category
  mixing, deterministic tie-break) optimised by a maximum-weight matching
  (Edmonds' blossom). Handles odd fields with byes.
- **Handicap stones** from rank or McMahon difference, with threshold,
  correction and ceiling from the `hd*` parameters; stronger player takes White.
- **Categories** with editable rank limits, used both for the pairing penalty
  and the category column in standings.
- **Results**: per-board result entry (win/loss/draw/both-win/both-loss),
  round navigation, immediate standings recalculation.
- **Standings**: MMS with OpenGotha's bar/floor/zero formula, NBW, SOSM, SOSOSM,
  direct confrontation, configurable placement order.
- Save/open through native dialogs, drag-and-drop, `--open <file>`, dirty
  tracking, atomic writes and rolling backups.
- **Player database import**: EGF (`egf_db.txt`), FFG (`ech_ffg_V3.txt`) and
  AGA (`tdlista.txt`) lists, with fuzzy search, multi-select and duplicate
  skipping by PIN/licence/id/name.
- **Publish**: self-contained offline HTML results, CSV standings, FFG `.tou`
  and AGA `.h9` files, A4 print sheets (standings portrait, boards landscape).
- **Projector window**: large standings/pairings, live updates, 1/2 keys to
  switch views.
- **Autosave and crash recovery**: a recovery copy every 1.2 s, cleared on
  save; the next launch offers to restore it with tournament name, time and file.
- **Undo/redo** (Ctrl+Z / Ctrl+Shift+Z or Ctrl+Y) for players, pairings,
  results and setup edits, with a 40-step history.
- **Audit log** of opens, saves, pairings, results and player changes in
  `data/logs/audit.log`, with the last entries shown in Settings.
- **Access control**: six roles (Admin, Organiser, Judge, Coach, Player, Fan)
  stored in SQLite (`data/acl.sqlite`) with scrypt password hashes. Sign-in from
  the top bar, an Admin page for users and a per-role capability matrix. Fan is
  read-only without an account.
- **Three themes** — Dark, Medium (dim slate) and Light — chosen in Settings or
  cycled from the sidebar button, persisted across restarts.
- **Languages**: English, French and Chinese for the navigation and main
  actions (detailed help stays English); language selector in Settings.
- **Accessibility**: focus trap and focus restoration in dialogs, keyboard
  shortcuts, ARIA labels on icon buttons, live-region toasts.
- Portable data directory that survives drive-letter changes.
- **Automated tests**: rank parsing, model invariants, key mapping, XML
  round-trip, matching engine against brute force, pairing invariants,
  Swiss grouping, DUDD counts, handicaps, categories, standings arithmetic,
  export formats, database parsers, undo/redo, recovery prompt, language
  switching, themes, ACL database and roles, renderer flows, portable paths,
  200-player performance, 20k-player list parsing.

## Not there yet

Final packaging polish, documentation pass and a wider USB/HiDPI test matrix.
That is P7 in `docs/PLAN.md`.

## Known limitations in 1.3.0

- Access control is application-level: the database sits on the stick and a
  determined local user can edit it. It is not an operating-system security
  boundary.
- Initial passwords are the user ids until changed; change them after setup.
- Roles are fixed; administrators can rename nothing but can toggle every
  capability, except that Admin always keeps user/role management.
- Pairing is a weighted optimum, not a bit-exact reproduction of OpenGotha;
  DUDD, Swiss and category handling are approximations (see PLAN.md).
- `.tou`/`.h9` exports follow OpenGotha's sample layouts but are not validated
  against the federations' importers.
- Translation covers navigation and main actions; detailed help is English.
- Pairing is capped at 400 players per round; 200 players pair in ~350 ms.
- Federation lists are not bundled; import them from a downloaded file.
- The exe is unsigned: Windows SmartScreen shows a warning on first run.
- Built and tested on Windows 10/11 x64 only.

## Credits and licensing

**my-OpenGotha is a fork/study project, not the original OpenGotha.**

- Original **OpenGotha** by **Luc Vannier** — the Go tournament manager this
  project is built to learn from:
  <https://github.com/lucvannier/opengotha>. Thank you for the excellent
  original work, the documented file format and the reference behaviour.
- This reimplementation is GPL-3.0-or-later, matching the original. Original
  © Luc Vannier; the reimplementation code © 2026 my-OpenGotha contributors.
  See [`LICENSE`](LICENSE) for the full text and [`NOTICE`](NOTICE) for the
  credit and bundled-component notices.
- This project is an independent reimplementation and is **not affiliated with
  or endorsed by** the original author. Use the original OpenGotha for real
  events.

# my-OpenGotha — reimplementation plan

Decisions locked with the user:

| Decision | Value |
|---|---|
| Platform | Windows 10/11 x64 only (USB, no install, no admin) |
| Compatibility | Read/write OpenGotha XML and reproduce its pairings |
| Scope | Phased: core MVP first, then full parity |

Reference implementation: OpenGotha 3.52.03, Java/Swing, GPL.
Source: <https://github.com/lucvannier/opengotha>.
Format: [`tournament.dtd`](https://raw.githubusercontent.com/lucvannier/opengotha/master/tournamentfiles/tournament.dtd),
written as `dataVersion="200"`, read tolerantly up to `201`.

## Architecture

```
Renderer (HTML/CSS/vanilla JS)
  views: Setup · Players · Pairings · Results · Standings · Publish · Settings
  core/ (pure logic, no DOM): model · ranks · MMS · criteria · pairing ·
        standings · import/export
  pairing runs in a Web Worker so 1000+ players never freeze the UI
        │ contextBridge (enumerated IPC only)
Electron main (Node): dialogs · portable paths · atomic save/backup ·
        print · optional LAN score entry · no auto-update
```

- No native modules, no Java, no runtime npm dependencies.
- Renderer sandboxed: `contextIsolation`, `sandbox`, CSP, no `nodeIntegration`.
- `app/` is bundled by esbuild into `dist/app.js` (IIFE) so `file://` loads work.

## Portable layout and rules

- `portable.marker` at the `webapp` root; main walks up from the exe to find it.
- `app.setPath('userData', <root>/data)` before `whenReady()`.
- Atomic writes, rolling backups, autosave; read-only fallback for locked sticks.
- Chromium cache capped, shader cache off, `--safe-mode` disables the GPU.
- Build output `release/win64/` is produced without electron-builder:
  Electron's runtime plus `resources/app/{dist,electron,package.json}`.

## Pairing engine (P2, delivered)

1. Candidate graph of all participating players for the round.
2. Cost per pair = weighted criteria, maximised by Edmonds' blossom
   (`app/js/vendor/blossom.js`, MIT port of Joris van Rantwijk's mwmatching,
   verified against brute force on 400 random graphs).
3. Weights currently implemented, highest priority first:
   - repeat of an earlier game: 4×10⁸
   - McMahon score difference: 2×10⁶ per half-point
   - both players needing the same colour: 1.5×10⁵
   - same club: 5×10⁴
   - deterministic hash tie-break: 0…999
4. Odd fields: the weakest player without a bye takes the bye.
5. Colours: assigned from each player's white/black history; ties go to the
   stronger rank.
6. Deterministic: same field, same scores and same round produce the same
   pairings (seed derived from tournament name and round).
7. Not yet implemented: seeding systems (`paiMaSeedSystem1/2`) and the
   `paiSe*` Swiss parameters are stored and preserved, but not interpreted.

### Swiss system

Same matcher, different score basis: the number of wins instead of the McMahon
score, and a stronger grouping weight (8×10⁶ per half-point instead of 2×10⁶).
Players on equal wins are paired together wherever a non-repeating matching
allows it.

### DUDD

Draw-up/draw-down counts are derived from previous rounds: on every board with
different scores, the weaker player is drawing up and the stronger drawing down.
The matcher adds a 6×10⁴ penalty per accumulated float in the same direction,
which spreads floats across the field. This is a heuristic, not the original's
`paiMaDUDD*` modes.

### Handicap stones

```
threshold = rankToInt(hdNoHdRankThreshold)   # 1D -> 0
if max(rank_a, rank_b) >= threshold: 0 stones
diff = hdBasedOnMMS ? |score_a - score_b| / 2 : |rank_a - rank_b|
stones = clamp(round(diff - hdCorrection), 0, hdCeiling)
```

When stones are given, the stronger player takes White and the game carries the
`handicap` attribute in the XML.

### Categories

`numberOfCategories` with a lower rank limit per category (Setup screen). The
pairing penalty applies when `paiMaAvoidMixingCategories` is non-zero; standings
can show the category column.

## Publication (P4, delivered)

- `exportHtml`: one self-contained file with standings and every round played.
- `exportCsv`: standings with BOM for spreadsheets.
- `exportTou` / `exportH9`: FFG and AGA layouts observed in the upstream
  `exportfiles/` samples. Best effort; validate with the federation importer
  before submission.
- `exportPrintHtml`: standalone A4 sheets (standings portrait, boards landscape).
- Printing: hidden Electron window with `webContents.print()`.
- Projector: second window driven by IPC state, large type, live updates,
  standings/pairings tabs. Above 30 rows it switches to a compact layout.

### McMahon scores

Matches OpenGotha's `Player.smms()`:

```
zero = rankToInt(genMMZero)        # 30K -> -30
bar  = rankToInt(genMMBar)         # 4D  -> 3
floor= rankToInt(genMMFloor)       # 20K -> -20
mms0 = clamp(rankToInt(rank) - zero, floor - zero, bar - zero) + smmsCorrection
mms  = mms0 + wins
```

Scores are computed on a half-point scale internally (`win = 2`, `draw = 1`),
matching the `*X2` fields in the original source.

### Standings

MMS, NBW, SOSM, SOSOSM, DC and RATING, ordered by the placement criteria from
the tournament file. SOSM sums opponents' MMS; SOSOSM sums their SOSM; DC counts
wins against players tied on MMS.

## Roadmap

| Phase | Deliverable | Acceptance | Days |
|---|---|---|---|
| P0 | Shell, portable paths, XML reader, portable build | Runs from `release/win64`, opens a real file, tests green | done |
| P1 | Domain model, XML writer, Setup + Players UI | Round-trip real files; semantic diff = 0 | done |
| P2 | MacMahon pairing, MMS/SOS standings, rounds, results | Matching optimal vs brute force; pairing invariants; 120-player round <100 ms | done |
| P3 | Swiss, handicaps, categories, DUDD, placement config | 200-player round <500 ms; no constraint violations | done |
| P4 | HTML/CSV/`.tou`/`.h9` exports, print sheets, projector | Offline HTML, A4 print sheets, projector state tested | done |
| P5 | EGF/FFG/AGA database import | 20k-player list <3 s; search <1 s; duplicates skipped | done |
| P6 | Autosave recovery, undo/redo, audit log, i18n, a11y | Kill mid-edit → recovery restores last state | done |
| P7 | Packaging polish, docs, test matrix | Full tournament on a clean PC, offline, from USB | done |

## Known deviations from OpenGotha (as of P3)

- Weights use a smaller numeric range than the original (which uses values up
  to 5×10¹⁴). The priority order is preserved, not the exact values.
- DUDD is a float-balance heuristic rather than the original draw-up/down
  machinery; seeding systems are not interpreted.
- Swiss is not a strict fold system.
- Handicap is applied per board but does not influence the matching weights.

## Player databases (P5, delivered)

Formats are taken from OpenGotha's `ratinglists/` snapshots:

| List | Format | Notes |
|---|---|---|
| EGF `egf_db.txt` | HTML page with a fixed-width `<pre>` table | PIN, name, club, grade, GoR |
| FFG `ech_ffg_V3.txt` | `#Echelle` header + fixed-width rows | licence, club, rating; rank derived |
| AGA `tdlista.txt` | tab-separated (`Last, First` + id + …) | no grade; rank 30K default |

Import flow: file dialog (or `--import=`), format detection by name then
content, fuzzy token search, multi-select, duplicate detection by EGF PIN,
FFG licence, AGA id or player key. Nothing is bundled: the user supplies the
list, so the portable build stays small and licensing stays clean.

## Resilience and interface (P6, delivered)

- Autosave: a serialized snapshot is written 1.2 s after any change to
  `data/autosave/recovery.xml` + `recovery.json`; saving clears it. On launch
  the app offers recovery with name, timestamp and original path.
- Undo/redo: snapshot history (40 steps) for players, pairings, results and
  setup edits; coalesced while typing; Ctrl+Z / Ctrl+Shift+Z / Ctrl+Y.
- Audit log: append-only text file in `data/logs/audit.log`; last entries are
  shown in Settings.
- i18n: English/French/Chinese dictionaries for navigation, headings and main
  actions, persisted in localStorage; the remaining help text is English.
- Themes: Dark, Medium and Light, selected in Settings or cycled from the
  sidebar, persisted across restarts.
- Accessibility: focus trap and focus restore in dialogs, labelled icon
  buttons, keyboard shortcuts and live-region toasts.

## Release packaging (P7, delivered)

- `build/portable.mjs` copies the Electron runtime, embeds the app, applies the
  icon and version metadata with rcedit (when available), and writes
  `README.txt`, the user guide and docs beside the exe.
- `build/release.mjs` produces `my-OpenGotha-<version>-win64.zip` and
  `SHA256SUMS.txt`.
- Without `portable.marker`, a packaged build keeps its `data` folder next to
  the exe, so copying just `win64` to a stick is enough.
- Tested: dev suite, packaged smoke screenshots, standalone copy (no marker),
  recovery prompt, OpenGotha XML round-trip.

## Access control (R1–R4, delivered)

- Six fixed roles: Admin, Organiser, Judge, Coach, Player, Fan.
- Users and role capabilities live in `data/acl.sqlite` (SQLite via sql.js);
  passwords are salted scrypt hashes.
- Initial users `admin`, `organiser`, `judge`, `coach`, `player` with the user id
  as password; Fan needs no account and is read-only.
- Admin page manages users (create, role, active, reset password) and toggles
  every capability per role. Admin always keeps user/role management.
- Sessions are resolved on every privileged IPC call; the renderer hides
  forbidden navigation and disables edits, while the main process independently
  enforces save, import, export, print and projector permissions.

## Workflows (R1–R5, delivered)

1. **Join requests** — anonymous visitors submit `join_requests` (username,
   password hash, requested role). Admin approves with a final role or rejects.
2. **Tournament ownership** — an organiser opening or saving a tournament
   registers it with `ogTournamentId` and becomes its owner.
3. **Staff and entries** — the owner assigns judges (`tournament_staff`) and
   approves player requests (`tournament_players`).
4. **Scoped result rights** — the owner or an assigned judge may edit results;
   pairing and publishing stay with the owner. The main process also scopes the
   save IPC for assigned judges.
5. **Teams** — optional `teams` / `team_members` per tournament; the organiser
   manages all teams, a coach manages the roster of a team they coach.
6. Individual events can simply ignore teams.

## Quality gates

- Golden tests against OpenGotha's own pairings on sample tournaments.
- Property tests: each player paired once, no repeat game, color balance bounds.
- Differential tests of the matching against brute force.
- Field tests: odd counts, late entries, withdrawals, corrections after publish,
  non-ASCII names, USB removal during save.
- Performance budgets: 50 players <50 ms, 200 <300 ms, 1000 <3 s, 2000 <15 s.

## Risks

| Risk | Mitigation |
|---|---|
| Pairings not bit-identical (heuristics, tie-breaks) | Golden fixtures, exact defaults, stored seed, difference view |
| Blossom bugs | Proven reference port, brute-force and randomized tests |
| 2000-player runtime | Worker, candidate pruning, benchmarks, group fallback |
| Real-file quirks (`dataVersion 201`, extra attributes) | Tolerant reader, preserve unknown fields, real fixtures |
| GPL / player-data licensing | Ship GPL-3.0 with attribution; do not bundle rating DBs by default |
| USB corruption, AV warnings, Windows 7 | Atomic writes + backups, published hashes, Win10+ documented |

## Known environment notes

- `npm install` lifecycle scripts can fail with `spawn EPERM` in restricted
  environments; use `--ignore-scripts` and run Electron's `install.js` directly.
- This development host requires `--no-sandbox --disable-gpu` to launch Electron;
  normal user machines run the default sandbox. The shipped app does not disable
  the sandbox.

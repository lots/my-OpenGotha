# my-OpenGotha — user guide

my-OpenGotha is a portable Go tournament manager. It runs from a folder or USB
stick on Windows 10/11, stores everything next to itself, and reads the
original OpenGotha tournament format.

It is a **personal study fork** of [OpenGotha](https://github.com/lucvannier/opengotha)
by Luc Vannier, kept as a test of concept for own study. It is not a maintained
release; for a real tournament, use the original OpenGotha. All credit for the
original work belongs to Luc Vannier.

No installation, no admin rights, no network connection.

## 1. Start it

1. **Extract the complete ZIP to a folder.** Running the exe from inside the
   ZIP preview fails silently because its `resources` folder is missing.
2. Double-click **Start my-OpenGotha.bat** (recommended). It starts the app and,
   if the normal launch fails, retries once in compatibility mode.
   You can also run **my-OpenGotha.exe** directly.
3. If the window flashes and closes on an older machine, run
   **my-OpenGotha (safe mode).bat**.
4. Data lives in the `data` folder next to the exe: tournaments, autosaves,
   backups, exports, logs.
5. Still nothing on screen? Run **Diagnose.bat**, then send the generated
   `diagnose.txt`.

## 2. Sign in and access control

The app opens as **Fan**: read-only access to players, results and standings,
no account needed. Click the **Fan** chip in the top bar to sign in.

Initial accounts (password = user id — change them after first sign-in):

| User id | Role | Default access |
|---|---|---|
| `admin` | Admin | Everything; manages users and capabilities |
| `organiser` | Organiser | Players, pairing, results, settings, publishing |
| `judge` | Judge | Pairing and result corrections |
| `coach` | Coach | Read-only draws, results and profiles |
| `player` | Player | Read-only draws, results and profiles |

**Admin page** (visible to Admin):

- **Users** — add users, change roles, enable/disable accounts, reset passwords.
- **Role capabilities** — tick what each role may do. Every capability can be
  switched on or off per role; Admin always keeps user and role management so
  the tournament cannot be locked out.

Passwords are stored as salted scrypt hashes in `data/acl.sqlite`. The file
travels on the stick with the tournaments. Access control is application-level,
not an OS security boundary — use it to stop accidental edits, not a determined
local user.

### Typical workflows

1. **Join the system** — a visitor clicks **Fan → Request access**, chooses a
   user id, password and requested role. An Admin opens **Admin → Join
   requests**, picks the final role and approves. The account can then sign in.
2. **Run a tournament** — the Organiser creates or opens a tournament and is
   registered as its owner. On the **Tournament** page they assign a Judge and
   approve player entry requests (players press **Request tournament entry**).
   Approving an entry grants access; add the person to the **Players** list if
   they are not registered there yet.
3. **Pair and publish** — the Organiser pairs rounds and publishes results.
   The assigned Judge can enter results; the Organiser can always correct them.
4. **Teams** — the Organiser creates teams/clubs, assigns a coach and players.
   A Coach can add or remove players in a team they coach. Teams are optional;
   individual events can skip them entirely.

![Tournament access](docs/workflow-tournament.png)

![Fan view](docs/acl-fan.png)
![Admin page](docs/acl-admin.png)

## 3. Run a tournament

### Appearance

Settings → **Appearance** offers three themes:

- **Dark** — near-black, best in a dim tournament hall (default).
- **Medium** — dim slate, lower contrast for long sessions.
- **Light** — warm off-white, best in a bright room or for printing on screen.

The button at the bottom of the sidebar cycles Dark → Medium → Light. The choice
is remembered.

![Themes](docs/theme-medium.png)

### Setup

1. **New tournament**.
2. Fill in name, dates, rounds, komi, board size and the McMahon bar/floor.
3. Choose the pairing system: **MacMahon** (score groups) or **Swiss** (wins).
4. Set handicap rules (based on rank or McMahon score, threshold, correction,
   ceiling) and category limits if you use categories.
5. Placement criteria order decides the standings tie-breaks.

![Setup](docs/p3-setup.png)

### Players

- **Add player** for manual entry, or **Import list…** for a federation file
  (see §4).
- Search by name, club, country or PIN.
- Rename propagates into games, byes and team boards automatically.

![Players](docs/p1-players.png)

### Pair a round

- Open **Pairings**, choose the round, press **Pair round N**.
- Boards avoid repeat games, keep scores close, balance colours, separate
  clubs and spread floaters (DUDD).
- Odd fields get one bye, given to the weakest player without a previous bye.
- Handicap stones are shown in the **H** column; the stronger player has White.
- **Re-pair round** asks before replacing pairings and results.

![Pairings](docs/p3-pairings.png)

### Results and standings

- **Results** → set the outcome per board (win, loss, draw, both win, both
  lose). Standings recalculate immediately.
- **Standings** shows MMS, SOSM, SOSOSM, DC, NBW and category, ordered by your
  criteria.

![Standings](docs/p3-standings.png)

## 4. Import a federation list

Players → **Import list…** and choose one of:

| Federation | Typical file |
|---|---|
| EGF | `egf_db.txt` |
| FFG | `ech_ffg_V3.txt` |
| AGA | `tdlista.txt` |

Search, tick the people you need, **Add N players**. Duplicates (same PIN,
licence, id or name) are skipped and reported.

![Import](docs/p5-import.png)

## 5. Publish

**Publish** offers:

- **Export HTML** — one self-contained file with standings and all rounds.
- **Export CSV** — standings for spreadsheets.
- **FFG .tou / AGA .h9** — federation submission layouts (best effort; check
  with the federation before sending).
- **Print** — A4 standings (portrait) and boarding sheets (landscape). Use the
  print dialog's “Save as PDF” if you need a PDF.
- **Projector** — a second window with large standings/pairings. Switch with
  the tabs or keys `1`/`2`.

![Publish](docs/p4-publish.png)
![Projector](docs/p4-projector.png)

## 6. Saving, backups and recovery

- `Ctrl+S` saves; `Ctrl+Shift+S` is Save As.
- Overwriting a file keeps up to 10 backups in `data\backups`.
- Every change is autosaved to `data\autosave` after about a second. If the app
  crashes, the next launch offers to restore it.
- The audit log (`data\logs\audit.log`) records opens, saves, pairings, results
  and player changes. The last entries appear in **Settings**.

![Recovery](docs/p6-recovery.png)

## 7. On a USB stick

1. Copy the whole release folder (`win64` contents) to the stick. Keeping
   `data` beside the exe makes it self-contained.
2. Run `my-OpenGotha.exe` from the stick. **Settings → Portable storage** shows
   the current root and whether it is writable.
3. Drive letters do not matter — paths are relative.
4. If the stick is write-protected, the app opens read-only; copy the file to a
   writable location before saving.

## 8. Keyboard shortcuts

| Keys | Action |
|---|---|
| `1`…`6` | Switch section |
| `Ctrl+S` / `Ctrl+Shift+S` | Save / Save As |
| `Ctrl+O` / `Ctrl+N` | Open / new tournament |
| `Ctrl+Z` / `Ctrl+Shift+Z` / `Ctrl+Y` | Undo / redo |
| `Esc` | Close dialog |
| `Tab` | Move through dialog fields (focus is trapped inside) |

## 9. File compatibility

- Reads and writes OpenGotha XML (`dataVersion` 200/201), including unknown
  attributes and sections.
- The pairing system is stored as `ogSystem="SWISS"`; OpenGotha ignores it and
  treats a missing value as MacMahon.
- Round-trip is lossless for the formats OpenGotha ships; always keep the
  original file until you have verified the result.

## 10. Troubleshooting

| Problem | What to do |
|---|---|
| Nothing appears when starting | run **Start my-OpenGotha.bat**; if it still fails, **Diagnose.bat** |
| Window closes immediately | `my-OpenGotha (safe mode).bat` |
| “my-OpenGotha could not load its interface” | incomplete extraction: unzip again, keep `resources` beside the exe |
| “portable build not found” | build with `npm run package:win` |
| SmartScreen warning | unsigned exe: More info → Run anyway |
| Save does nothing | Settings → Writable; the medium may be read-only |
| Pairing button does nothing | round already paired, or fewer than 2 players |
| Wrong numbers in standings | check bar/floor/zero, placement order and category limits |
| Import finds no players | wrong file or format; EGF/FFG/AGA lists only |

## 11. Known limitations

- Pairing is a weighted optimum, not a byte-identical reproduction of
  OpenGotha; DUDD, Swiss and category handling are approximations.
- `.tou` and `.h9` exports follow OpenGotha's sample layouts but have not been
  validated by the federations.
- Translation covers navigation and main actions; detailed help is English.
- Pairing is capped at 400 players per round.
- Federation lists are not bundled; download them separately.
- Access control is application-level. The SQLite file can be edited by anyone
  with local access to the stick; it is not an OS security boundary.

Version 1.3.0 · GPL-3.0-or-later · personal study fork of OpenGotha; original © Luc Vannier.


# Testing my-OpenGotha

Three levels: automated tests, a 10-minute manual pass, and a USB/portability
check. You do not need Node.js to *run* the app — only to build or to run the
test suites.

---

## 1. Automated tests

From `webapp/`:

```powershell
npm install --ignore-scripts
node node_modules/electron/install.js   # only needed to launch the GUI
npm test
```

`npm test` builds `dist/` and runs **99 tests**:

| Suite | What it proves |
|---|---|
| `tests/model.test.mjs` | ranks, keys, rename propagation, validation, participation |
| `tests/xml.test.mjs` | OpenGotha read/write, lossless round-trip, unknown fields, system attribute |
| `tests/pairing.test.mjs` | matching optimality, no repeats, byes, Swiss grouping, DUDD counts, handicaps, categories, 200-player timing |
| `tests/standings.test.mjs` | McMahon formula, SOSM/SOSOSM, sorting, byes |
| `tests/export.test.mjs` | CSV/HTML/`.tou`/`.h9`, print sheets, projector state |
| `tests/playerdb.test.mjs` | EGF/FFG/AGA parsers, detection, fuzzy search, duplicates, 20k rows |
| `tests/acl-db.test.mjs` | SQLite seeding, logins, role toggles, join requests, tournament staff/entries, teams |
| `tests/renderer.test.mjs` | UI: open, edit, add/delete player, pair, enter result, save, export, print |
| `tests/portable.test.mjs` | marker-based data dir, atomic writes, backup rotation |

Run one suite directly (core suites need no build):

```powershell
node tests\pairing.test.mjs
node tests\standings.test.mjs
```

The renderer suite needs `dist/`, so run `npm run build` first.

### UI smoke test without clicking

```powershell
npm run build
.\node_modules\electron\dist\electron.exe . --smoke --no-sandbox --disable-gpu
# writes data\smoke.png of the running window
```

`--smoke` takes a screenshot ~1.2 s after load and quits. Useful for CI or for
checking a screen after a change:

```powershell
.\node_modules\electron\dist\electron.exe . --smoke --no-sandbox --disable-gpu `
  --open=data\demo-tournament.xml --view=pairings --round=3
```

On a normal desktop machine drop `--no-sandbox --disable-gpu`; they are only
needed in restricted/RDP/headless environments.

---

## 2. Ten-minute manual pass

Launch the portable build:

```powershell
.\release\win64\my-OpenGotha.exe
```

> Unsigned exe: SmartScreen may ask for confirmation. If the window closes
> immediately on an older machine, run `my-OpenGotha.exe --safe-mode`.

1. **Open a tournament** — `File → Open` (or the welcome button) and pick
   `data\demo-tournament.xml`. The header shows “Coupe de la Rentrée”, the status
   bar “12 players · 5 rounds”.
2. **Setup** — change `Location`, confirm the status bar says “unsaved changes”
   and the validation panel stays green/“Ready”.
3. **Players** — search `Vannier`, edit a club, add a new player, then try rank
   `banana`: the dialog must stay open with “not valid”. Delete the new player;
   confirm the confirmation dialog first.
4. **Import a database** — Players → **Import list…**, choose
   `tests/fixtures/egf-sample.txt`. Search `abeska`, tick the result,
   **Add 1 player**; the player appears with rank and EGF PIN. Repeating the
   import must report “already registered” instead of duplicating.
4. **Pairings** — the demo has rounds 1–2, so round 3 is next. Select round 3,
   press **Pair round 3**: six boards, `H` column shows handicap stones for kyu
   boards, no repeat warnings. Press **Re-pair round** and confirm — the round is
   replaced, not duplicated.
5. **Results** — enter winners on round 3; the counter becomes “6/6 results”.
6. **Standings** — switch to round 3: places, MMS (e.g. `34`), SOSM, SOSOSM, DC,
   NBW, and the category column update.
7. **Save** — `Ctrl+S`, then `File → Open` the same file again: everything is
   still there and the status bar no longer says “unsaved”. A backup of the
   previous version is in `data\backups\`.
8. **New tournament** — create one, set 5 rounds, add 3 players, pair round 1:
   one board plus one bye (weakest player).
9. **Undo/redo** — add a player, press `Ctrl+Z` (row disappears), `Ctrl+Y`
   (row returns); the toolbar arrows enable and disable accordingly.
10. **Crash recovery** — open a tournament, change a result, wait two seconds,
    then kill the process from Task Manager. Relaunch: a recovery prompt shows
    the tournament name and time; **Recover** restores the change.
11. **Language** — Settings → Langue → Français: navigation and headings switch
    immediately and survive a restart.
12. **Themes** — Settings → Appearance: Dark, Medium and Light all apply
    immediately; the sidebar button cycles through them and the choice survives
    a restart.
13. **Access control** — the app starts as Fan with Players/Results/Standings
    only and no edit buttons. Click **Fan** → sign in `admin` / `admin`: Admin,
    Setup, Pairings, Publish and Settings appear. Open **Admin**: the five
    initial users are listed; tick a capability for Coach and confirm it saves;
    add a user and reset a password. Sign out and verify Fan is read-only again.
14. **Default password** — Settings → Account shows “initial (change it)”;
    change it, sign out, sign in with the new password.
15. **Join request** — sign out, click Fan → **Request access**, submit a new
    user; sign in as Admin → Admin → Join requests → approve with a role; the
    new account can sign in.
16. **Tournament workflow** — as Organiser open a tournament, go to
    **Tournament**, assign the Judge and approve a player request. Sign in as
    Judge: Results are editable for that tournament only. The Organiser can
    still change the same results.
17. **Teams** — as Organiser create a team with the Coach; sign in as Coach and
    add/remove players in that team; the Coach cannot manage another team.

### Publication and projector

- **Publish → Export HTML** — save the file, open it in a browser with the
  network off: standings and every played round must render, no missing assets.
- **Export CSV** — opens in Excel/LibreOffice with accents and CJK intact (the
  file starts with a UTF-8 BOM).
- **FFG .tou / AGA .h9** — inspect the text: header lines (`;name=`, `; EV[`,
  `; DT[`) and one row per player with game tokens such as `3+w0`.
- **Print** — “Standings sheet” opens the system print dialog; choose “Save as
  PDF” to check the A4 layout (portrait standings, landscape boards).
- **Projector** — opens a second window; it shows standings, switches to
  pairings with the keys `1`/`2` or the tabs, and updates after you change a
  result in the main window.

### Edge cases worth trying

- **One player** — pairing shows an error toast (“At least two…”), no crash.
- **Duplicate name** — add two players named `Martin Paul`; the second gets a
  key suffix internally and the file still loads.
- **CJK names** — the demo already contains 马超 and 陈静; they must render and
  survive save/reopen.
- **Reopen while dirty** — New/Open asks before discarding changes.
- **Read-only stick** — Settings shows `Writable: NO`; opening still works.

---

## 3. USB / portability test

1. Copy the whole `webapp` folder to the stick (at least `release\`,
   `portable.marker`, and optionally `data\`).
2. Run `release\win64\my-OpenGotha.exe` from the stick. **Settings → Portable
   storage** must show the stick path and `Writable: yes`.
3. Save a tournament, close, move the stick to another PC (different drive
   letter), reopen: the file list in `data\tournaments` and the settings are
   unchanged.
4. Pull the stick while the app is running, then save: the app reports a save
   error instead of corrupting the previous file (atomic writes + backups).

Expected: no installer, no admin prompt, no Java, no network.

---

## 4. File compatibility check
1. Open any real OpenGotha `.xml`/`.gotha` file.
2. `File → Save As…` to a new name.
3. Close and reopen the new file.
4. Compare the player list, rounds, results and standings with the original in
   OpenGotha. Unknown attributes and sections are preserved but not editable.

The Swiss system is stored as an extra root attribute `ogSystem="SWISS"`;
OpenGotha ignores it, and a missing attribute means MacMahon.

---

## 5. Release artifacts

```powershell
npm run package:win
```

Produces `release\win64\`, `release\my-OpenGotha-<version>-win64.zip` and
`release\SHA256SUMS.txt`. Verify:

1. `(Get-Item release\win64\my-OpenGotha.exe).VersionInfo.ProductName` is
   `my-OpenGotha` (rcedit metadata).
2. Copy only `release\win64` to another folder, run the exe: `data\` must be
   created next to it (standalone fallback without `portable.marker`).
3. `Get-FileHash` of the exe and ZIP matches `SHA256SUMS.txt`.

---

## Troubleshooting

| Symptom | Cause / fix |
|---|---|
| `my-OpenGotha portable build not found` | run `npm run package:win` |
| Window flashes and exits | `my-OpenGotha.exe --safe-mode` (GPU driver) |
| Nothing appears at all | extract the ZIP fully, run `Start my-OpenGotha.bat`, then `Diagnose.bat` |
| Nothing happens in RDP/headless | Electron needs an interactive desktop |
| SmartScreen warning | expected for an unsigned exe; “More info → Run anyway” |
| `npm test` fails with `spawn EPERM` | lifecycle scripts blocked; use `npm install --ignore-scripts` |
| Pairing button does nothing | check the toast — round already paired, or fewer than 2 participating players |
| Save does nothing | Settings → Writable; the medium may be read-only |

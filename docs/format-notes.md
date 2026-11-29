# OpenGotha file format — working notes

Reverse-engineered from the DTD and from real tournament files in the upstream
repository (`tournamentfiles/`). These notes drive the P1 reader/writer.

## Root

```xml
<Tournament dataVersion="201" externalIPAddress="…" fullVersionNumber="3.52"
            runningMode="SAL" saveDT="20240101120000">
```

- `dataVersion` is `200` in the DTD defaults but real files use `201`; the reader
  must accept any value and preserve unknown attributes on write.
- `saveDT` is local time `yyyyMMddHHmmss`.
- Child order in real files: `Players`, `Games`, `ByePlayers?`, `Teams?`,
  `TournamentParameterSet`, `TeamTournamentParameterSet?`.
- This project adds one optional attribute, `ogSystem="SWISS"`, on the root to
  remember the pairing system. OpenGotha ignores unknown attributes, and the
  reader treats a missing value as MacMahon.
- It also adds `ogTournamentId`, a UUID used as the key for tournament staff,
  entries and teams in the local ACL database. OpenGotha ignores it; a file
  without it receives a new id when opened.

## Players

```xml
<Player name="Vannier" firstName="Luc" rank="4K" grade=" 3K" rating="1723"
        country="FR" club="31Ba" egfPin="10437350" ffgLicence=""
        agaId="" agaExpirationDate="" ffgLicenceStatus=""
        ratingOrigin="EGF : 1723" smmsCorrection="0"
        participating="11111111111111111111" registeringStatus="FIN"/>
```

- `name` is the family name, `firstName` the given name.
- `rank` is the tournament rank; `grade` is a display grade (can have leading
  spaces and can differ, e.g. `grade=" 3K"` with `rank="4K"`).
- `participating` is a per-round bitmap of 20 characters (`1`/`0`).
- `registeringStatus`: `FIN` (registered), other values exist for pending/absent.
- Ranks are strings: `30K` … `1K`, `1D` … `9D`; ratings are integers, often
  `-2950`…`2900`.

## Player identity in games

Games reference **`(name + firstName).toUpperCase()`**, with all spaces removed:

```
name="Vannier" firstName="Remi"  ->  "VANNIERREMI"
name="马"      firstName="超"     ->  "马超"
name="Vannier" firstName="Luc"   ->  "VANNIERLUC"
```

The writer must maintain a unique key map; collisions (same name) need a
disambiguating suffix or an error surfaced to the director.

## McMahon score

`Player.smms()` in the original source:

```
zero  = rankToInt(genMMZero)    # 30K -> -30
bar   = rankToInt(genMMBar)     # 4D  -> 3
floor = rankToInt(genMMFloor)   # 20K -> -20
smms  = clamp(rankToInt(rank) - zero, floor - zero, bar - zero) + smmsCorrection
```

`rankToInt`: 1D = 0 … 9D = 8; 1K = -1 … 30K = -30 (so 30K with zero 30K is 0,
but the floor lifts it to 10 in the common configuration).

MMS = smms + wins; all scores are kept doubled internally (`nbwX2`, `mmsX2`).

## Games and byes

```xml
<Game roundNumber="1" tableNumber="1" whitePlayer="马超"
      blackPlayer="VANNIERREMI" knownColor="true" handicap="0"
      result="RESULT_WHITEWINS"/>
<ByePlayer roundNumber="2" player="SOMEONE"/>
```

Result tokens seen: `RESULT_UNKNOWN`, `RESULT_WHITEWINS`, `RESULT_BLACKWINS`,
`RESULT_BOTHWIN`. Expect also loss/forfeit variants in other files; the parser
should accept an enum plus `RESULT_UNKNOWN` fallback.

## Parameter sets (selected, with real-file values)

| Attribute | DTD default | Real file |
|---|---|---|
| `paiBaAvoidDuplGame` | 500000000000000 | same |
| `paiBaBalanceWB` | 1000 | **1000000** |
| `paiMaAvoidMixingCategories` | 20000000000000 | **0** |
| `paiMaMinimizeScoreDifference` | 100000000000 | same |
| `paiMaDUDDWeight` | 100000000 | same |
| `paiBaRandom` | 0 | 0 |
| `paiMaSeedSystem2` | SPLITANDFOLD | **SPLITANDSLIP** |
| `paiMaDUDDUpperMode` / `LowerMode` | MID | MID |

So defaults must come from the file when present, and the DTD only serves as a
fallback.

## Teams

```xml
<Teams>
  <Team teamNumber="2" teamName="Chine">
    <Board roundNumber="1" boardNumber="1" player="马超"/>
  </Team>
</Teams>
```

Team tournaments add `TeamTournamentParameterSet` with `teamSize` and their own
placement criteria (`TEAMP`, `BDW`, `BDW3U`, `BDW2U`, `BDW1U`, `MNR`).

## Compatibility checklist (P1 status)

- [x] Read and re-serialize the two upstream fixtures used in tests
      (`TournoiChinois`-derived sample and `tournamentshortname.xml`) with a
      semantically identical model.
- [x] Preserve unknown attributes and unknown top-level sections verbatim.
- [x] Round-trip CJK names and `grade` whitespace.
- [x] Reject a non-`Tournament` root with a clear message.
- [ ] Round-trip the remaining upstream sample files (they cover teams, long
      player lists and older `dataVersion` values); scheduled with P2's golden
      corpus so pairing output can be compared at the same time.

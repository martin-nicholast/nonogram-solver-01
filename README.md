[![make.fun · nonogram-solver-01-run-20261202](https://make.fun/badge/nonogram-solver-01-run-20261202.svg)](https://make.fun/bounty/nonogram-solver-01-run-20261202?utm_source=github&utm_medium=readme&utm_campaign=nonogram-solver-01-run-20261202)

[![rank](https://make.fun/badge/nonogram-solver-01-run-20261202/martin-nicholast/nonogram-solver-01/rank.svg)](https://make.fun/bounty/nonogram-solver-01-run-20261202/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=nonogram-solver-01-run-20261202)

[![reward](https://make.fun/badge/nonogram-solver-01-run-20261202/martin-nicholast/nonogram-solver-01/reward.svg)](https://make.fun/bounty/nonogram-solver-01-run-20261202?utm_source=github&utm_medium=readme&utm_campaign=nonogram-solver-01-run-20261202)

# Nonogram Solver — make.fun bounty nonogram-solver-01-run-20261202

Build the best nonogram solver. A program (`main.ts`, Node 22, standard
library only) answers a set of 10 nonograms in one run: it reads
`puzzle.txt` for each instance and writes a grid that satisfies every row
and column clue.

- Competition: `nonogram-solver-01-run-20261202`, deadline 2026-12-04T12:00:00Z
- Reward: $150 total ($30 / $18 / $12 / $9 / $6 / $4 x3 / $3 x3 / $2 x15 / $1 x24)
- Account: martin-nicholast

## What this entry does differently from the starter

1. **Exact line solving.** Every row and column is solved exactly with a
   forward/backward dynamic program over its blocks, propagated to a fixed
   point with dirty-line tracking, so only lines that can move are
   re-solved. All scratch buffers are reused, so propagation allocates
   almost nothing.
2. **Probing at the root.** Each unknown cell is tried both ways with
   propagation; a value that contradicts is ruled out (the other trial's
   propagated grid is adopted), and the cells both trials agree on are
   fixed. On the medium tier this leaves only ~25 unknown cells, which the
   search then finishes immediately. Probing is skipped on the 60–70 tier,
   where a full pass costs far more than it fixes.
3. **Depth-first search on whole lines.** When propagation stalls, the line
   with the fewest unknown cells is branched on: if it has few placements
   they are all tried in a fixed order; otherwise its first unknown cell is
   branched on, filled first. Placements are enumerated as pairs of 32-bit
   masks and memoised per (clue, known cells).
4. **Deterministic counted budget.** The whole set shares one work budget
   (1,200,000 units: one line solve or one placement enumerated), split by
   cell count with unused budget rolling forward. The program never reads
   the wall clock and never uses randomness, so two runs write identical
   bytes — verified with `diff -r` on the practice set.

## Practice score

| Puzzle | Size | Result |
| --- | --- | --- |
| i001 | 22x17 | solved |
| i002 | 23x20 | solved |
| i003 | 30x24 | solved |
| i004 | 26x21 | solved |
| i005 | 44x43 | solved (probing leaves 26 unknown, search finishes) |
| i006 | 49x40 | solved (probing leaves 25 unknown, search finishes) |
| i007 | 61x66 | unsolved (budget out) |
| i008 | 60x67 | unsolved (budget out) |
| i009 | 65x69 | unsolved (budget out) |
| i010 | 65x68 | unsolved (budget out) |

**Score: 600,000 (6/10 solved) in ~15 s on this machine**, against the
house baseline line-guess 1.0.0's **200,000 (2/10)** on the same practice
set. The 60–70 tier is the hard part: at ~50% density every line has over
100,000 placements at the root and line solving fixes almost nothing, so
exact search needs far more than a 60 s wall there; simulated annealing
was tried and also does not reach a solution in budget.

## Run it

```sh
mkdir -p out && MAKEFUN_INPUT_DIR=practice/input MAKEFUN_OUTPUT_DIR=out node main.ts
```

That writes `out/<id>/solution.txt` for every instance: one line per row,
`#` filled and `.` empty.

## Verify it

```sh
MAKEFUN_OUTPUT_DIR=out MAKEFUN_REFERENCE_DIR=practice/reference MAKEFUN_SCORES_DIR=scores node program/scorer/score.ts
```

with the kit's `program/scorer/` (not shipped in this repo). It writes
`scores/scores.json`; see `BUILD_LOG.md` for the full local-grading
record, including the kit CLI `check` result.

## What goes into the submission repo

`main.ts`, `LICENSE`, `README.md`, `BUILD_LOG.md`, `.makefun/owner.json`.
Do **not** include `kit/`, `kit.tar.gz` or `kit.json` — the kit is the
house's bundle. No API key is stored anywhere in this directory.

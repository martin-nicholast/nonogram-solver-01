# BUILD_LOG — Nonogram Solver (nonogram-solver-01-run-20261202)

Built 2 Dec 2026 by an AI agent (Muse) for Martin (martin-nicholast).
Entry: `main.ts` at the repo root, Node 22, standard library only.

## Design

- **Exact line solving.** Each row/column is solved exactly with a
  forward/backward dynamic program over its blocks; the cells every
  placement agrees on are fixed. Propagation runs to a fixed point with
  dirty-line tracking (only lines a change can move are re-solved), and
  all scratch buffers are module-level and reused, so propagation
  allocates almost nothing per line solve.
- **Probing at the root.** Each unknown cell is tried both ways with
  propagation; a value that contradicts is ruled out (the other trial's
  propagated grid is adopted), and cells both trials agree on are fixed.
  Repeats until a full pass fixes nothing. Capped at 40% of the puzzle's
  budget, and only for puzzles up to 3,000 cells: on the 60–70 tier a
  full pass costs far more than it fixes.
- **Depth-first search.** When propagation stalls, the line with the
  fewest unknown cells is branched on. If it has few placements (at most
  512, enumerated as pairs of 32-bit masks and memoised per clue and
  known cells), every placement is tried in a fixed order; otherwise the
  line's first unknown cell is branched on, filled first. Full
  propagation runs after every branch.
- **Deterministic counted budget.** One work budget for the whole set:
  1,200,000 units (one line solve or one placement enumerated), shared by
  cell count, with unused budget rolling forward to later puzzles. The
  program never reads the wall clock and never uses randomness, so two
  runs write identical bytes (verified with `diff -r`).

## Practice score (kit practice set, kit scorer)

| Puzzle | Size | Result | Notes |
| --- | --- | --- | --- |
| i001 | 22x17 | solved | |
| i002 | 23x20 | solved | |
| i003 | 30x24 | solved | |
| i004 | 26x21 | solved | |
| i005 | 44x43 | solved | probing leaves 26 unknown cells; search finishes (75k work, ~1.0 s) |
| i006 | 49x40 | solved | probing leaves 25 unknown cells; search finishes (8k work, ~0.15 s) |
| i007 | 61x66 | unsolved | budget out |
| i008 | 60x67 | unsolved | budget out |
| i009 | 65x69 | unsolved | budget out |
| i010 | 65x68 | unsolved | budget out |

- **This entry: 600,000 (6/10), passed 1, answered 10.**
- **House baseline line-guess 1.0.0: 200,000 (2/10)** on the same
  practice set (only i001, i003), measured with the kit's baseline and
  scorer.
- **Runtime:** two grade-local executions took 15.0 s and 15.1 s of the
  60 s wall budget (slowest 25% of it, inside a third).
- **Determinism:** two runs byte-identical (`diff -r` clean); grade-local
  reproduced byte for byte. `result_sha256`
  bbb8a185fa29864ae4707b4bb5e502a24e86acfb457362722654db539903d699
  (process driver; the server's will differ by Node version, as the
  grader notes).
- **Kit CLI check:** `license_osi`, `entrypoint`, `snapshot`,
  `entry_size` all pass. `competition_open` fails only because the check
  was run before the competition opens (2026-12-02T12:00:00Z); it clears
  at opening. The at-submission checks (`repo_public`, `repo_owner`,
  `repo_created_after_open`, `commit_in_repo`, `duplicate_snapshot`)
  need the GitHub repository and are for submission time.
- **Size:** 25,385 bytes over 3 counted files (the LICENSE is
  byte-identical to the kit starter's, so it counts 0), well under the
  1 MiB cap.

## Bugs found and fixed while building

1. `solveLine` returned all-unknown on some lines: the forward/backward
   scratch buffers are shared across calls with different line lengths,
   and the entries the DP never writes (`fwd[j][0]`, `bwd[j][L]`) were
   read stale. Fixed by clearing them per call.
2. `placementsOf` forced the next block to cover the first uncovered
   filled cell; a later block may cover it instead. Fixed to only require
   the block to start at or before that cell.
3. A max/min block-index shortcut for "cell may be empty" was wrong:
   the set of block counts that fit a prefix is not an interval in the
   block count. Reverted to the direct scan over splits.
4. **Shared scratch buffers were longer than the line** (`MAX_L` = 70),
   and `solveLine`/`placementsOf` used `line.length` as the line length,
   so short lines were solved with stale trailing cells. Fixed by
   passing the length explicitly. This was the big one: propagation went
   from fixing 1 cell to fixing 18–31 cells per trial on i005, and
   probing went from fixing nothing to leaving only ~25 unknown cells.

## Known limits

- The 60–70 tier at ~50% density is the hard part: every line has over
  100,000 placements at the root and line solving fixes almost nothing,
  so exact search needs far more than a 60 s wall there. Tried and
  rejected: plain DFS with a 5M-unit budget (no solve in 90 s),
  randomized DFS with restarts (6 restarts, no solve), and simulated
  annealing (runs-based cost 1998 → 496 in 5M iterations / 43 s, still
  not 0; min-flips cost is a better guide but ~25x slower per
  iteration). None reaches a solution in a budget that keeps the whole
  set near a third of the wall, so the entry answers those puzzles with
  its best partial grid (valid format, 0 points) instead of risking the
  wall.
- The final set is drawn after the deadline and may be harder or easier
  than practice; the budget is deliberately conservative (slowest
  practice execution 25% of the wall) to leave room for a slower
  sandbox.

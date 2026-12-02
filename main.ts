// Nonogram solver — make.fun bounty nonogram-solver-01-run-20261202.
//
// Design: exact line solving by forward/backward dynamic programming to a
// fixed point, then depth-first search. At each node the line with the
// fewest unknown cells is branched on: if it has few placements, every
// placement is tried in a fixed order; otherwise one of its cells is
// branched on (filled first). Placements are enumerated as pairs of
// 32-bit masks (lines are at most 70 cells) and memoised per (clue, known
// cells). All scratch buffers are reused module-level, so the search
// allocates almost nothing per node. The whole 10-puzzle set is budgeted
// by counted work (line solves and placements enumerated), never by the
// wall clock, so two runs write identical bytes. Node 22, standard
// library only, plain JavaScript (erasable TypeScript: no type
// annotations, enums or namespaces).
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const UNKNOWN = 0;
const FILLED = 1;
const EMPTY = 2;

// ---------------------------------------------------------------------------
// Work budget: counted, deterministic. One unit is one line solve or one
// placement enumerated. TOTAL_WORK is shared across the set by cell count;
// unused budget rolls forward to later puzzles.
// ---------------------------------------------------------------------------
const TOTAL_WORK = 1200000;
const MIN_SHARE = 50000;
const BRANCH_CAP = 512;

// ---------------------------------------------------------------------------
// Line solving (exact): forward/backward DP over the blocks.
// solveLine(line, clue, out): writes the cells every placement consistent
// with `line` agrees on into `out` (UNKNOWN where they disagree).
// Returns false on contradiction. All scratch is module-level and reused.
// ---------------------------------------------------------------------------
const MAX_L = 70;
const MAX_K = 35;
const fwd = new Uint8Array((MAX_K + 1) * (MAX_L + 1));
const bwd = new Uint8Array((MAX_K + 1) * (MAX_L + 2));
const canEmpty = new Uint8Array(MAX_L);
const fillMark = new Int32Array(MAX_L + 1);
const emptyBefore = new Int32Array(MAX_L + 1);
const filledBefore = new Int32Array(MAX_L + 1);

function solveLine(line, n, clue, out) {
  const L = n;
  const k = clue.length;
  const W1 = L + 1;
  const W2 = L + 2;
  emptyBefore[0] = 0;
  filledBefore[0] = 0;
  for (let i = 0; i < L; i++) {
    emptyBefore[i + 1] = emptyBefore[i] + (line[i] === EMPTY ? 1 : 0);
    filledBefore[i + 1] = filledBefore[i] + (line[i] === FILLED ? 1 : 0);
  }
  // The DP loops never write fwd[j][0] (j >= 1) or bwd[j][L] (j < k), but
  // both are read: clear them, since the scratch is reused across calls.
  for (let j = 1; j <= k; j++) fwd[j * W1] = 0;
  for (let j = 0; j < k; j++) bwd[j * W2 + L] = 0;

  for (let i = 0; i <= L; i++) fwd[i] = filledBefore[i] === 0 ? 1 : 0;
  for (let j = 1; j <= k; j++) {
    const len = clue[j - 1];
    const base = j * W1;
    const prev = (j - 1) * W1;
    for (let i = 1; i <= L; i++) {
      let ok = fwd[base + i - 1] === 1 && line[i - 1] !== FILLED;
      const s = i - len;
      if (!ok && s >= 0 && emptyBefore[i] - emptyBefore[s] === 0) {
        if (j === 1) ok = fwd[s] === 1;
        else ok = s >= 1 && line[s - 1] !== FILLED && fwd[prev + s - 1] === 1;
      }
      fwd[base + i] = ok ? 1 : 0;
    }
  }
  if (fwd[k * W1 + L] !== 1) return false;

  for (let i = 0; i <= L; i++) bwd[k * W2 + i] = filledBefore[L] - filledBefore[i] === 0 ? 1 : 0;
  for (let j = k - 1; j >= 0; j--) {
    const len = clue[j];
    const base = j * W2;
    const next = (j + 1) * W2;
    for (let i = L - 1; i >= 0; i--) {
      let ok = line[i] !== FILLED && bwd[base + i + 1] === 1;
      const e = i + len;
      if (!ok && e <= L && emptyBefore[e] - emptyBefore[i] === 0) {
        if (j === k - 1) ok = bwd[k * W2 + e] === 1;
        else ok = e < L && line[e] !== FILLED && bwd[next + e + 1] === 1;
      }
      bwd[base + i] = ok ? 1 : 0;
    }
  }

  // A cell c may be empty iff some split j has the first j blocks in
  // [0, c) and the rest in (c, L]. (The set of such j is not an interval,
  // so this is a direct scan, not a max/min shortcut.)
  for (let c = 0; c < L; c++) canEmpty[c] = 0;
  for (let c = 0; c < L; c++) {
    if (line[c] === FILLED) continue;
    for (let j = 0; j <= k; j++) {
      if (fwd[j * W1 + c] === 1 && bwd[j * W2 + c + 1] === 1) {
        canEmpty[c] = 1;
        break;
      }
    }
  }

  for (let c = 0; c <= L; c++) fillMark[c] = 0;
  for (let j = 0; j < k; j++) {
    const len = clue[j];
    for (let s = 0; s + len <= L; s++) {
      if (emptyBefore[s + len] - emptyBefore[s] !== 0) continue;
      const left =
        j === 0 ? fwd[s] === 1 : s >= 1 && line[s - 1] !== FILLED && fwd[j * W1 + s - 1] === 1;
      if (!left) continue;
      const e = s + len;
      const right =
        j === k - 1
          ? bwd[k * W2 + e] === 1
          : e < L && line[e] !== FILLED && bwd[(j + 1) * W2 + e + 1] === 1;
      if (!right) continue;
      fillMark[s]++;
      fillMark[e]--;
    }
  }
  let run = 0;
  for (let c = 0; c < L; c++) {
    run += fillMark[c];
    const f = run > 0;
    const e = canEmpty[c] === 1;
    if (!f && !e) return false;
    out[c] = f && e ? UNKNOWN : f ? FILLED : EMPTY;
  }
  return true;
}

// ---------------------------------------------------------------------------
// Placement enumeration for one line. A placement is {lo, hi}: bits 0..31
// in lo, bits 32..69 in hi (lines are at most 70 cells). Enumerates in a
// fixed order (leftmost block start first) and stops after `cap`
// placements; returns {list, complete}. Memoised on the line's clue and
// its known filled/empty masks.
// ---------------------------------------------------------------------------
const placeCache = new Map();

function placementsOf(line, n, clue, cap) {
  const L = n;
  let filledLo = 0;
  let filledHi = 0;
  let emptyLo = 0;
  let emptyHi = 0;
  for (let i = 0; i < L; i++) {
    if (i < 32) {
      if (line[i] === FILLED) filledLo |= 1 << i;
      else if (line[i] === EMPTY) emptyLo |= 1 << i;
    } else {
      if (line[i] === FILLED) filledHi |= 1 << (i - 32);
      else if (line[i] === EMPTY) emptyHi |= 1 << (i - 32);
    }
  }
  const key =
    clue.join(',') + '|' + filledLo + ',' + filledHi + '|' + emptyLo + ',' + emptyHi;
  const hit = placeCache.get(key);
  if (hit && hit.cap >= cap) return hit;
  const k = clue.length;
  const list = [];
  let cut = false;
  const suffix = new Int32Array(k + 1);
  for (let j = k - 1; j >= 0; j--) suffix[j] = suffix[j + 1] + clue[j] + 1;
  // filledAt / emptyAt: known cells. nextFilled[i]: first known-filled
  // cell at or after i (or -1), so the recursion finds it in O(1).
  const filledAt = new Uint8Array(L);
  const emptyAt = new Uint8Array(L);
  const nextFilled = new Int32Array(L + 1);
  for (let i = 0; i < L; i++) {
    filledAt[i] = line[i] === FILLED ? 1 : 0;
    emptyAt[i] = line[i] === EMPTY ? 1 : 0;
  }
  nextFilled[L] = -1;
  for (let i = L - 1; i >= 0; i--) nextFilled[i] = filledAt[i] ? i : nextFilled[i + 1];
  const rec = (j, minPos, lo, hi) => {
    if (cut) return;
    if (j === k) {
      // Every known-filled cell must be covered by the placed blocks.
      if ((lo & filledLo) === filledLo && (hi & filledHi) === filledHi) list.push({ lo, hi });
      if (list.length >= cap) cut = true;
      return;
    }
    const len = clue[j];
    // First known-filled cell at or after minPos not yet covered.
    const p = nextFilled[minPos];
    let loS = minPos;
    let hiS = L - len - suffix[j + 1];
    if (p >= 0 && p < hiS) hiS = p;
    for (let s = loS; s <= hiS && !cut; s++) {
      if (s > 0 && filledAt[s - 1]) continue;
      let bad = false;
      for (let i = s; i < s + len; i++) {
        if (emptyAt[i]) {
          bad = true;
          break;
        }
      }
      if (bad) continue;
      const e = s + len;
      if (e < L && filledAt[e]) continue;
      let nlo = lo;
      let nhi = hi;
      for (let i = s; i < s + len; i++) {
        if (i < 32) nlo |= 1 << i;
        else nhi |= 1 << (i - 32);
      }
      rec(j + 1, e + 1, nlo, nhi);
    }
  };
  rec(0, 0, 0, 0);
  const res = { list, complete: !cut };
  if (placeCache.size < 20000) placeCache.set(key, { list, complete: !cut, cap });
  return res;
}

// ---------------------------------------------------------------------------
// Propagation to a fixed point, with dirty-line tracking and reused
// buffers. Returns 'solved' | 'stuck' | 'contradiction'. Counts line
// solves in state.work and stops with 'stuck' when the budget is out.
// ---------------------------------------------------------------------------
const propRowBuf = new Int8Array(MAX_L);
const propRowOut = new Int8Array(MAX_L);
const propColBuf = new Int8Array(MAX_L);
const propColOut = new Int8Array(MAX_L);

function propagate(p, grid, state) {
  // state.rowDirty / state.colDirty hold the initial dirty set, set by the
  // caller: all lines at the root, only the lines a branch changed below.
  // Propagation then closes over exactly the lines that can move.
  const { W, H, rows, cols } = p;
  const rowDirty = state.rowDirty;
  const colDirty = state.colDirty;
  const rowBuf = propRowBuf;
  const rowOut = propRowOut;
  const colBuf = propColBuf;
  const colOut = propColOut;
  for (let more = true; more; ) {
    more = false;
    for (let y = 0; y < H; y++) {
      if (!rowDirty[y]) continue;
      rowDirty[y] = 0;
      let unknown = 0;
      for (let x = 0; x < W; x++) {
        rowBuf[x] = grid[y * W + x];
        if (rowBuf[x] === UNKNOWN) unknown++;
      }
      if (unknown === 0) continue;
      if (++state.work > state.budget) return 'stuck';
      if (!solveLine(rowBuf, W, rows[y], rowOut)) return 'contradiction';
      for (let x = 0; x < W; x++) {
        if (rowOut[x] !== rowBuf[x]) {
          grid[y * W + x] = rowOut[x];
          colDirty[x] = 1;
          more = true;
        }
      }
    }
    for (let x = 0; x < W; x++) {
      if (!colDirty[x]) continue;
      colDirty[x] = 0;
      let unknown = 0;
      for (let y = 0; y < H; y++) {
        colBuf[y] = grid[y * W + x];
        if (colBuf[y] === UNKNOWN) unknown++;
      }
      if (unknown === 0) continue;
      if (++state.work > state.budget) return 'stuck';
      if (!solveLine(colBuf, H, cols[x], colOut)) return 'contradiction';
      for (let y = 0; y < H; y++) {
        if (colOut[y] !== colBuf[y]) {
          grid[y * W + x] = colOut[y];
          rowDirty[y] = 1;
          more = true;
        }
      }
    }
  }
  for (let i = 0; i < grid.length; i++) if (grid[i] === UNKNOWN) return 'stuck';
  return verify(p, grid) ? 'solved' : 'contradiction';
}

function verify(p, grid) {
  const { W, H, rows, cols } = p;
  for (let y = 0; y < H; y++) {
    if (!sameClue(lineClueOf(grid, y * W, 1, W), rows[y])) return false;
  }
  for (let x = 0; x < W; x++) {
    if (!sameClue(lineClueOf(grid, x, W, H), cols[x])) return false;
  }
  return true;
}

function lineClueOf(grid, start, step, n) {
  const out = [];
  let run = 0;
  for (let i = 0; i < n; i++) {
    if (grid[start + i * step] === FILLED) run++;
    else if (run > 0) {
      out.push(run);
      run = 0;
    }
  }
  if (run > 0) out.push(run);
  return out;
}

function sameClue(a, b) {
  return a.length === b.length && a.every((v, i) => v === b[i]);
}

// ---------------------------------------------------------------------------
// Probing at the root: line solving, then each unknown cell tried both
// ways with propagation; a value that contradicts is ruled out (the other
// trial's propagated grid is adopted), and the cells both trials agree on
// are fixed. Repeats until a full pass fixes nothing. Returns 'solved' |
// 'stuck' | 'contradiction'. Counts trial line solves in state.work and
// stops with 'stuck' when the probe budget (state.budget) is out.
// ---------------------------------------------------------------------------
function probeRoot(p, grid, state) {
  const { W, H } = p;
  state.rowDirty.fill(1);
  state.colDirty.fill(1);
  let status = propagate(p, grid, state);
  if (status !== 'stuck') return status;
  const trial = {
    work: 0,
    budget: 1,
    rowDirty: new Uint8Array(H),
    colDirty: new Uint8Array(W),
  };
  for (let moved = true; moved; ) {
    moved = false;
    for (let cell = 0; cell < grid.length; cell++) {
      if (grid[cell] !== UNKNOWN) continue;
      if (state.work > state.budget) return 'stuck';
      const y = (cell / W) | 0;
      const x = cell % W;
      const gA = grid.slice();
      gA[cell] = FILLED;
      trial.work = 0;
      trial.budget = Math.max(1, state.budget - state.work);
      trial.rowDirty.fill(0);
      trial.colDirty.fill(0);
      trial.rowDirty[y] = 1;
      trial.colDirty[x] = 1;
      const sA = propagate(p, gA, trial);
      state.work += trial.work;
      if (sA === 'solved') {
        grid.set(gA);
        return 'solved';
      }
      const gB = grid.slice();
      gB[cell] = EMPTY;
      trial.work = 0;
      trial.budget = Math.max(1, state.budget - state.work);
      trial.rowDirty.fill(0);
      trial.colDirty.fill(0);
      trial.rowDirty[y] = 1;
      trial.colDirty[x] = 1;
      const sB = propagate(p, gB, trial);
      state.work += trial.work;
      if (sB === 'solved') {
        grid.set(gB);
        return 'solved';
      }
      if (sA === 'contradiction' && sB === 'contradiction') return 'contradiction';
      if (sA === 'contradiction') {
        grid.set(gB);
        moved = true;
      } else if (sB === 'contradiction') {
        grid.set(gA);
        moved = true;
      } else {
        let changed = false;
        for (let i = 0; i < grid.length; i++) {
          if (grid[i] === UNKNOWN && gA[i] !== UNKNOWN && gA[i] === gB[i]) {
            grid[i] = gA[i];
            changed = true;
          }
        }
        if (changed) {
          moved = true;
          state.rowDirty.fill(1);
          state.colDirty.fill(1);
          const s = propagate(p, grid, state);
          if (s !== 'stuck') return s;
        }
      }
    }
  }
  return 'stuck';
}

// ---------------------------------------------------------------------------
// Depth-first search: propagate, then branch on the line with the fewest
// unknown cells. Its placements (enumerated, capped) are tried in order
// when few; otherwise the line's first unknown cell is branched on,
// filled first. Deterministic: fixed orders everywhere.
// ---------------------------------------------------------------------------
const searchLineBuf = new Int8Array(MAX_L);
// Diagnostics only: nodes visited by the search (not used for any
// decision, so determinism is unaffected).
const searchStats = { nodes: 0 };

function search(p, grid, state) {
  searchStats.nodes++;
  const status = propagate(p, grid, state);
  if (status !== 'stuck' || state.work > state.budget) return status === 'solved';
  const { W, H, rows, cols } = p;
  let bestIsRow = true;
  let bestIdx = 0;
  let bestUnknown = Infinity;
  let bestFirst = -1;
  for (let y = 0; y < H; y++) {
    let n = 0;
    let first = -1;
    for (let x = 0; x < W; x++) {
      if (grid[y * W + x] === UNKNOWN) {
        n++;
        if (first < 0) first = y * W + x;
      }
    }
    if (n > 0 && n < bestUnknown) {
      bestUnknown = n;
      bestIsRow = true;
      bestIdx = y;
      bestFirst = first;
    }
  }
  for (let x = 0; x < W; x++) {
    let n = 0;
    let first = -1;
    for (let y = 0; y < H; y++) {
      if (grid[y * W + x] === UNKNOWN) {
        n++;
        if (first < 0) first = y * W + x;
      }
    }
    if (n > 0 && n < bestUnknown) {
      bestUnknown = n;
      bestIsRow = false;
      bestIdx = x;
      bestFirst = first;
    }
  }

  const len = bestIsRow ? W : H;
  const line = searchLineBuf;
  for (let i = 0; i < len; i++) {
    line[i] = bestIsRow ? grid[bestIdx * W + i] : grid[i * W + bestIdx];
  }
  const clue = bestIsRow ? rows[bestIdx] : cols[bestIdx];
  const r = placementsOf(line, len, clue, BRANCH_CAP);
  state.work += r.list.length;
  if (state.work > state.budget) return false;

  if (r.complete && r.list.length > 1) {
    for (const mask of r.list) {
      if (state.work > state.budget) return false;
      const g = grid.slice();
      state.rowDirty.fill(0);
      state.colDirty.fill(0);
      if (bestIsRow) state.rowDirty[bestIdx] = 1;
      else state.colDirty[bestIdx] = 1;
      for (let i = 0; i < len; i++) {
        const c = bestIsRow ? bestIdx * W + i : i * W + bestIdx;
        if (g[c] === UNKNOWN) {
          if (i < 32) g[c] = ((mask.lo >> i) & 1) ? FILLED : EMPTY;
          else g[c] = ((mask.hi >> (i - 32)) & 1) ? FILLED : EMPTY;
          if (bestIsRow) state.colDirty[i] = 1;
          else state.rowDirty[i] = 1;
        }
      }
      if (search(p, g, state)) {
        grid.set(g);
        return true;
      }
      if (state.work > state.budget) return false;
    }
    return false;
  }

  for (const v of [FILLED, EMPTY]) {
    if (state.work > state.budget) return false;
    const g = grid.slice();
    g[bestFirst] = v;
    state.rowDirty.fill(0);
    state.colDirty.fill(0);
    state.rowDirty[(bestFirst / W) | 0] = 1;
    state.colDirty[bestFirst % W] = 1;
    if (search(p, g, state)) {
      grid.set(g);
      return true;
    }
  }
  return false;
}

// ---------------------------------------------------------------------------
// Puzzle I/O and driver.
// ---------------------------------------------------------------------------
function readPuzzle(text) {
  const lines = text.trim().split('\n');
  const [width, height] = lines[0].split(' ').map(Number);
  const clue = (l) => (l.trim() === '0' ? [] : l.trim().split(/\s+/).map(Number));
  const rows = lines.slice(1, 1 + height).map(clue);
  const cols = lines.slice(1 + height, 1 + height + width).map(clue);
  return { W: width, H: height, rows, cols };
}

function gridText(p, grid) {
  const out = [];
  for (let y = 0; y < p.H; y++) {
    let row = '';
    for (let x = 0; x < p.W; x++) row += grid[y * p.W + x] === FILLED ? '#' : '.';
    out.push(row);
  }
  return out.join('\n') + '\n';
}

function solveOne(p, budget) {
  const grid = new Int8Array(p.W * p.H);
  const state = {
    work: 0,
    budget,
    rowDirty: new Uint8Array(p.H).fill(1),
    colDirty: new Uint8Array(p.W).fill(1),
  };
  // Probing is strong on the medium tier (it leaves only ~25 unknown
  // cells there) and nearly useless on the 60-70 tier, where a full pass
  // costs far more than it fixes; run it only on the smaller puzzles,
  // capped at 40% of the puzzle's budget.
  if (p.W * p.H <= 3000) {
    const probeBudget = Math.floor(budget * 0.4);
    const probeState = {
      work: 0,
      budget: probeBudget,
      rowDirty: new Uint8Array(p.H).fill(1),
      colDirty: new Uint8Array(p.W).fill(1),
    };
    const ps = probeRoot(p, grid, probeState);
    state.work += probeState.work;
    if (ps === 'solved') return { grid, solved: true, work: state.work };
    // Otherwise the search runs on the same budget: state.work already
    // counts the probing, so the search gets the remainder.
    state.rowDirty.fill(1);
    state.colDirty.fill(1);
  }
  const solved = search(p, grid, state);
  return { grid, solved, work: state.work };
}

const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
const ids = readdirSync(I).sort();

// Read all puzzles first so the budget shares are by cell count.
const puzzles = [];
let totalCells = 0;
for (const id of ids) {
  try {
    const p = readPuzzle(readFileSync(join(I, id, 'puzzle.txt'), 'utf8'));
    puzzles.push({ id, p });
    totalCells += p.W * p.H;
  } catch {
    // Unreadable instance: nothing to solve; still write nothing (no size
    // is known). The harness never ships such an instance.
  }
}

let remaining = TOTAL_WORK;
const shares = puzzles.map(({ p }) =>
  Math.max(MIN_SHARE, Math.floor((TOTAL_WORK * p.W * p.H) / totalCells)),
);
for (let k = 0; k < puzzles.length; k++) {
  const { id, p } = puzzles[k];
  const left = puzzles.length - k - 1;
  // Surplus: budget still held beyond what this and later puzzles' fair
  // shares need (earlier puzzles left it unspent). This puzzle may spend
  // its share plus the surplus, but later puzzles keep their minimum.
  const laterShares = shares.slice(k + 1).reduce((a, b) => a + b, 0);
  const surplus = Math.max(0, remaining - shares[k] - laterShares);
  let budget = Math.min(remaining - MIN_SHARE * left, shares[k] + surplus);
  if (budget < 1) budget = 1;
  const { grid, work } = solveOne(p, budget);
  remaining -= Math.min(work, budget);
  if (remaining < 0) remaining = 0;
  mkdirSync(join(O, id), { recursive: true });
  writeFileSync(join(O, id, 'solution.txt'), gridText(p, grid));
}

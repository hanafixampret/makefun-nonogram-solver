// Nonogram solver for make.fun nonogram-solver-01-run-20261202.
//
// Method (written from scratch for this bounty): exact line propagation to a
// fixed point, then depth-first search. Each line is solved exactly with a
// forward/backward dynamic program over its block placements: pref[j][i] says
// the first j blocks fit in the first i cells ending in a gap, suff[j][i]
// says blocks j.. fit from cell i onward starting in a gap. A cell is forced
// when only one of empty/filled occurs in any valid completion of its line.
// When propagation stalls, full probing (try both values of every unknown
// cell: a value that contradicts is ruled out) runs first, then depth-first
// search branches on the unknown cell whose row plus column hold the fewest
// unknowns, filled first. All budgets are counted in work (nodes, trials),
// never in wall time, so two runs write identical bytes.
//
// Input: /input/<id>/puzzle.txt (or MAKEFUN_INPUT_DIR). Output:
// /output/<id>/solution.txt (or MAKEFUN_OUTPUT_DIR), '#' filled, '.' empty.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const UNKNOWN = 0;
const EMPTY = 1;
const FILLED = 2;

// Per-puzzle search budget, counted in search nodes. A puzzle that exhausts
// it is answered with its best propagated partial grid (valid format, 0
// points) instead of risking the run: determinism beats a gamble.
const NODE_BUDGET = 2000;

// Scratch tables reused by every lineOptions call: allocating the DP tables
// per line would drown probing (thousands of trial propagations) in garbage
// collection. One puzzle is solved at a time and lineOptions is never
// re-entered, so a single shared workspace is safe.
const WS = {
  cap: 0,
  n: 0,
  canE: new Uint8Array(0),
  fillRun: new Int32Array(0),
  pref: new Uint8Array(0),
  suff: new Uint8Array(0),
  prefEnd: new Uint8Array(0),
  can: new Uint8Array(0),
};
function ensureWS(n, k) {
  const need = (k + 1) * (n + 1);
  if (WS.cap < need) {
    WS.cap = need;
    WS.pref = new Uint8Array(need);
    WS.suff = new Uint8Array(need);
    WS.prefEnd = new Uint8Array(need);
  }
  if (WS.n < n) {
    WS.n = n;
    WS.canE = new Uint8Array(n);
    WS.fillRun = new Int32Array(n + 1);
    WS.can = new Uint8Array(n);
  }
}

/**
 * For one line, return a Uint8Array `can` where can[p] is a bitmask:
 * 1 = the cell may be empty, 2 = it may be filled, in some completion of
 * the line consistent with the cells already known. Return null when the
 * line has no valid completion at all.
 */
function lineOptions(clue, n, line) {
  const k = clue.length;
  const W = n + 1;
  ensureWS(n, k);
  const canE = WS.canE;
  const fillRun = WS.fillRun;
  for (let i = 0; i < n; i++) {
    canE[i] = line[i] === FILLED ? 0 : 1;
    fillRun[i + 1] = fillRun[i] + (line[i] === EMPTY ? 0 : 1);
  }
  const allFill = (s, len) => fillRun[s + len] - fillRun[s] === len;

  // pref[j * W + i]: first j blocks placed in cells [0, i), cell i - 1 empty
  // (or i == 0). A block placed at i..i+L-1 lands at i+L+1 (past its
  // mandatory empty separator) or at n when it ends the line.
  const pref = WS.pref;
  pref.fill(0, 0, (k + 1) * W);
  pref[0] = 1;
  for (let i = 0; i < n; i++) {
    for (let j = 0; j <= k; j++) {
      if (!pref[j * W + i]) continue;
      if (canE[i]) pref[j * W + i + 1] = 1;
      if (j < k) {
        const L = clue[j];
        if (i + L <= n && allFill(i, L)) {
          if (i + L === n) pref[(j + 1) * W + n] = 1;
          else if (canE[i + L]) pref[(j + 1) * W + i + L + 1] = 1;
        }
      }
    }
  }
  if (!pref[k * W + n]) return null;

  // prefEnd[j * W + i]: first j blocks placed in cells [0, i), the j-th
  // block ending exactly at cell i - 1 (filled). A cell may be empty even
  // when the block before it ends right at the previous cell, so the
  // gap-only pref table alone cannot see those completions.
  const prefEnd = WS.prefEnd;
  prefEnd.fill(0, 0, (k + 1) * W);
  for (let j = 1; j <= k; j++) {
    const L = clue[j - 1];
    for (let i = L; i <= n; i++) {
      const s = i - L;
      if (pref[(j - 1) * W + s] && allFill(s, L)) prefEnd[j * W + i] = 1;
    }
  }

  // suff[j * W + i]: blocks j..k-1 placeable in cells [i, n), starting in a
  // gap (cell i - 1 empty, or i == 0).
  const suff = WS.suff;
  suff.fill(0, 0, (k + 1) * W);
  suff[k * W + n] = 1;
  for (let i = n - 1; i >= 0; i--) {
    for (let j = k; j >= 0; j--) {
      let v = 0;
      if (canE[i] && suff[j * W + i + 1]) v = 1;
      if (!v && j < k) {
        const L = clue[j];
        if (i + L <= n && allFill(i, L)) {
          if (i + L === n) v = suff[(j + 1) * W + n];
          else if (canE[i + L]) v = suff[(j + 1) * W + i + L + 1];
        }
      }
      suff[j * W + i] = v;
    }
  }

  const can = WS.can;
  for (let p = 0; p < n; p++) {
    let m = 0;
    for (let j = 0; j <= k && canE[p]; j++) {
      if ((pref[j * W + p] || prefEnd[j * W + p]) && suff[j * W + p + 1]) {
        m |= 1;
        break;
      }
    }
    outer: for (let j = 0; j < k; j++) {
      const L = clue[j];
      const lo = Math.max(0, p - L + 1);
      const hi = Math.min(p, n - L);
      for (let s = lo; s <= hi; s++) {
        if (!pref[j * W + s]) continue;
        if (!allFill(s, L)) continue;
        const ok =
          s + L === n ? suff[(j + 1) * W + n] : canE[s + L] && suff[(j + 1) * W + s + L + 1];
        if (ok) {
          m |= 2;
          break outer;
        }
      }
    }
    if (m === 0) return null;
    can[p] = m;
  }
  return can;
}

// Propagate every row and column to a fixed point, queue-driven: only lines
// crossed by a newly fixed cell are re-solved. Returns false on a
// contradiction (some line has no valid completion). When seedY/seedX name
// the one cell that changed since the grid was last propagated, only its
// row and column start dirty: every other line is already at a fixed point
// for this grid, so re-solving all of them at every search node would waste
// the whole budget. With no seed, all lines start dirty (first call).
function propagate(puz, grid, seedY, seedX) {
  const w = puz.width;
  const h = puz.height;
  const inQ = new Uint8Array(h + w);
  const queue = [];
  if (seedY === undefined || seedY < 0) {
    for (let r = 0; r < h; r++) {
      queue.push(r);
      inQ[r] = 1;
    }
    for (let c = 0; c < w; c++) {
      queue.push(h + c);
      inQ[h + c] = 1;
    }
  } else {
    queue.push(seedY, h + seedX);
    inQ[seedY] = 1;
    inQ[h + seedX] = 1;
  }
  const line = new Uint8Array(Math.max(w, h));
  let qi = 0;
  while (qi < queue.length) {
    const id = queue[qi++];
    inQ[id] = 0;
    const isRow = id < h;
    const idx = isRow ? id : id - h;
    const clue = isRow ? puz.rows[idx] : puz.cols[idx];
    const n = isRow ? w : h;
    for (let p = 0; p < n; p++) line[p] = isRow ? grid[idx * w + p] : grid[p * w + idx];
    const can = lineOptions(clue, n, line);
    if (can === null) return false;
    for (let p = 0; p < n; p++) {
      if (line[p] !== UNKNOWN) continue;
      const m = can[p];
      if (m === 1) {
        if (isRow) grid[idx * w + p] = EMPTY;
        else grid[p * w + idx] = EMPTY;
      } else if (m === 2) {
        if (isRow) grid[idx * w + p] = FILLED;
        else grid[p * w + idx] = FILLED;
      } else {
        continue;
      }
      const cross = isRow ? h + p : p;
      if (!inQ[cross]) {
        queue.push(cross);
        inQ[cross] = 1;
      }
    }
  }
  return true;
}

function countUnknown(grid) {
  let n = 0;
  for (let i = 0; i < grid.length; i++) if (grid[i] === UNKNOWN) n++;
  return n;
}

// Depth-first search with propagation at every node. Returns 1 when the
// grid is solved in place, 0 when this branch is exhausted, -1 when the
// node budget ran out. `st` tracks the node budget and the best partial
// grid seen (fewest unknowns) for the fallback answer.
function search(puz, grid, st, seedY, seedX) {
  if (!propagate(puz, grid, seedY, seedX)) return 0;
  const unk = countUnknown(grid);
  if (unk === 0) return 1;
  if (unk < st.bestUnknown) {
    st.bestUnknown = unk;
    st.best.set(grid);
  }
  if (--st.nodes < 0) return -1;
  const w = puz.width;
  const h = puz.height;
  const rowUnk = new Int32Array(h);
  const colUnk = new Int32Array(w);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (grid[y * w + x] === UNKNOWN) {
        rowUnk[y]++;
        colUnk[x]++;
      }
    }
  }
  let bi = -1;
  let bs = Infinity;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (grid[y * w + x] !== UNKNOWN) continue;
      const s = rowUnk[y] + colUnk[x];
      if (s < bs) {
        bs = s;
        bi = y * w + x;
      }
    }
  }
  for (const v of [FILLED, EMPTY]) {
    const trial = grid.slice();
    trial[bi] = v;
    const r = search(puz, trial, st, Math.floor(bi / w), bi % w);
    if (r === 1) {
      grid.set(trial);
      return 1;
    }
    if (r === -1) return -1;
  }
  return 0;
}

// Full probing: for every unknown cell, try both values with propagation;
// a value that contradicts is ruled out, so the other is forced. Rounds
// repeat while cells keep being fixed. Probing is what cracks the puzzles
// plain line solving leaves almost untouched: each fixed cell narrows its
// row and column, and the cascade compounds across rounds. Work is capped
// by a deterministic trial count (never the clock), so runs stay identical.
// Returns false only on a contradiction (impossible for a valid puzzle).
const PROBE_MAX_ROUNDS = 6;
const PROBE_MAX_TRIALS = 40000;
function probe(puz, grid) {
  const w = puz.width;
  const h = puz.height;
  let trials = 0;
  for (let round = 0; round < PROBE_MAX_ROUNDS; round++) {
    let fixed = 0;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (grid[y * w + x] !== UNKNOWN) continue;
        if (trials >= PROBE_MAX_TRIALS) return true;
        trials += 2;
        const t1 = grid.slice();
        t1[y * w + x] = FILLED;
        const okF = propagate(puz, t1, y, x);
        const t2 = grid.slice();
        t2[y * w + x] = EMPTY;
        const okE = propagate(puz, t2, y, x);
        if (!okF && !okE) return false;
        if (!okF || !okE) {
          grid[y * w + x] = okF ? FILLED : EMPTY;
          if (!propagate(puz, grid, y, x)) return false;
          fixed++;
        }
      }
    }
    if (fixed === 0) break;
  }
  return true;
}

function solvePuzzle(puz) {
  const grid = new Uint8Array(puz.width * puz.height);
  const st = { nodes: NODE_BUDGET, bestUnknown: Infinity, best: new Uint8Array(grid.length) };
  if (propagate(puz, grid) && countUnknown(grid) === 0) return grid;
  if (!probe(puz, grid)) return grid;
  if (countUnknown(grid) === 0) return grid;
  st.bestUnknown = countUnknown(grid);
  st.best.set(grid);
  const r = search(puz, grid, st, -1, -1);
  if (r === 1) return grid;
  // Unsolved (contradiction cannot happen: every puzzle has a solution, so
  // this is a budget abort): answer the best partial grid found, unknowns
  // written empty. Valid format, keeps the entry passing the gate.
  return st.best;
}

function parsePuzzle(text) {
  const lines = text.trim().split('\n');
  const [width, height] = lines[0].split(' ').map(Number);
  const clue = (l) => (l.trim() === '0' ? [] : l.trim().split(' ').map(Number));
  return {
    width,
    height,
    rows: lines.slice(1, 1 + height).map(clue),
    cols: lines.slice(1 + height, 1 + height + width).map(clue),
  };
}

function gridText(puz, grid) {
  const out = [];
  for (let y = 0; y < puz.height; y++) {
    let row = '';
    for (let x = 0; x < puz.width; x++) row += grid[y * puz.width + x] === FILLED ? '#' : '.';
    out.push(row);
  }
  return out.join('\n') + '\n';
}

const IN_DIR = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const OUT_DIR = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

for (const id of readdirSync(IN_DIR).sort()) {
  const text = readFileSync(join(IN_DIR, id, 'puzzle.txt'), 'utf8');
  const puz = parsePuzzle(text);
  const grid = solvePuzzle(puz);
  mkdirSync(join(OUT_DIR, id), { recursive: true });
  writeFileSync(join(OUT_DIR, id, 'solution.txt'), gridText(puz, grid));
}

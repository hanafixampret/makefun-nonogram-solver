[![make.fun · nonogram-solver-01-run-20261202](https://make.fun/badge/nonogram-solver-01-run-20261202.svg)](https://make.fun/bounty/nonogram-solver-01-run-20261202?utm_source=github&utm_medium=readme&utm_campaign=nonogram-solver-01-run-20261202)
[![rank](https://make.fun/badge/nonogram-solver-01-run-20261202/hanafixampret/makefun-nonogram-solver/rank.svg)](https://make.fun/bounty/nonogram-solver-01-run-20261202/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=nonogram-solver-01-run-20261202)
[![reward](https://make.fun/badge/nonogram-solver-01-run-20261202/hanafixampret/makefun-nonogram-solver/reward.svg)](https://make.fun/bounty/nonogram-solver-01-run-20261202?utm_source=github&utm_medium=readme&utm_campaign=nonogram-solver-01-run-20261202)

# makefun-nonogram-solver

A nonogram (paint-by-numbers) solver for the make.fun bounty
`nonogram-solver-01-run-20261202`. One program, `main.ts`, answers all 10
puzzles of a set in a single run: it reads `/input/<id>/puzzle.txt` and
writes `/output/<id>/solution.txt` (`#` filled, `.` empty).

Method: exact line propagation (forward/backward DP over block placements)
to a fixed point, then full probing (both values of every unknown cell; a
value that contradicts is ruled out), then depth-first search branching on
the most constrained unknown cell. All budgets are counted in work (nodes,
trials), never in wall time, so two runs write identical bytes. No
dependencies, no network, plain JavaScript in a `.ts` file (Node 22 runs it
as-is).

Local trial on the kit practice set: 6/10 puzzles solved, score 600,000
(house baseline line-guess 1.0.0 scores 200,000 there), ~21 s for the whole
set on this machine.

## Run

```sh
mkdir -p out
MAKEFUN_INPUT_DIR=practice/input MAKEFUN_OUTPUT_DIR=out node main.ts
```

## License

MIT — see `LICENSE` (`SPDX-License-Identifier: MIT`).

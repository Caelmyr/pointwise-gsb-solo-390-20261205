# Paper Register

A local puzzle about folding and punching a sheet of paper. Reproduce the marked holes on the original grid. Select a grid line and raise one side. Each folded square shows its number of layers. Select a folded square to see its original cells from top to bottom. Set the press depth and use **Punch layers**.

Run `python3 -m http.server 21390 --bind 127.0.0.1` from this directory and open `http://127.0.0.1:21390/`. Run `node --test --test-reporter=tap` for the unit tests. There are no runtime dependencies.

Grid cells and lines are zero-based. A vertical line at 3 lies between columns 2 and 3. A raised stack reverses its order, flips faces and lands on top. A layer that already has a hole still counts toward press depth. The original paper view always shows the identities hit by actual actions. Undo rewinds the last command. The browser keeps the current command history for this puzzle.

## Booklet binding

`node bin/bind.mjs` folds the sheet into a booklet a reader can open page by page. The workbench is given:

- the sheet size and the **allowed fold lines** (whole grid lines, per axis),
- the **fold budget** and how many cells the folded packet may cover,
- the **reading goals**: original cells with a face (`front`/`back`) that must surface in the listed order as the reader turns pages,
- one **stamped cell** that no fold line may border (a bordering crease would cross the stamp),
- which side the booklet **opens from**: the top of each stack, or the bottom (the packet is turned over, so every face reads flipped).

The reader lifts one layer at a time from the opening side of each occupied cell, sweeping the cells row by row. A binding is found by breadth-first search over fold sequences (`src/bind.mjs`); the 6 × 4 sheet with the asymmetric marks `3,3 back → 2,2 back → 2,1 front` and the seal on `5,0` is defined in `src/scenarios.mjs` along with its variants (smaller footprint, opening only from the other side, and two impossible requests).

The search reports every binding on the compactness/flips frontier, so a looser packet that shortens the reading can be traded against a tighter one that costs more page turns. When no binding fits the limits, the workbench says so and names the first reading goal that cannot be served in order, instead of pretending the sheet is folded. Every reported binding is reopened from its original fold sequence with the same replay engine the puzzle uses, and every limit and goal is checked again before it is shown.

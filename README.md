# Paper Register

A local puzzle about folding, punching and edge-cutting a sheet of paper. Reproduce the marked holes on the original grid. Select a grid line and raise one side. Each folded square shows its number of layers. Select a folded square to see its original cells from top to bottom. Set the press depth and use **Punch layers**.

The **Edge knife** is a narrow blade that drops along one edge of a selected folded cell. Choose the cell on the folded sheet, click one of its four edge handles (or use the Top/Right/Bottom/Left buttons), set the depth from the top layer and press **Cut edge**.

- Each of the `depth` layers is traced through the folds it actually rode (a per-original-cell axis-reflection parity, not the front/back face) back to the matching side of its own original cell.
- A stroke only severs the paper bridge between that original cell and its **real original neighbour**. An original side on the sheet's outer boundary cuts no new line, but the layer still consumes blade depth and is reported as `Outer edge — no bridge`.
- If several layers resolve to the same canonical original edge (including two real neighbours whose edges coincided after folding), that bridge is recorded once; later hits in the same or later strokes are reported `Already broken`. Folded adjacency never joins or splits original pieces.
- Every stroke is listed in **Knife strokes** with folded cell and edge, depth position, each layer's original cell and mapped original edge, and `New break` / `Already broken` / `Outer edge — no bridge`.
- After a cut the **Original sheet** panel switches to the read-only **Cut map**: actual broken edges are drawn in red and original cells are tinted by connected piece (links are exactly the uncut real bridges; interior punch holes never split a piece). Click an original cell for its piece members and the stroke sources of every incident broken edge. Switching tabs or cells does not change the folded work order.

Run `python3 -m http.server 21390 --bind 127.0.0.1` from this directory and open `http://127.0.0.1:21390/`. Run `node --test --test-reporter=tap` for the unit tests (`test/register.test.mjs` covers folding, punching, history and storage; `test/cut.test.mjs` covers edge mapping, the Two Ends cut script, dedup, components, mixed-axis folds with a randomized geometry oracle and save/reopen; `test/app.dom.test.mjs` drives the browser entry through a DOM shim). There are no runtime dependencies.

Grid cells and lines are zero-based. A vertical line at 3 lies between columns 2 and 3. A raised stack reverses its order, flips faces and lands on top. A layer that already has a hole still counts toward press depth. The original paper view always shows the identities hit by actual actions. Undo rewinds the last command — fold, punch or knife stroke alike. The browser keeps the current command history for this puzzle; saving writes only the action log and reopening replays it to reconstruct holes, cut edges, stroke reports and connected pieces.

## Two Ends acceptance script

On the flat 6 × 4 sheet cut the top and bottom edges of original cells `(0,1)` and `(5,1)` (the inward bridges to `(1,1)` and `(4,1)` stay intact). Fold along vertical line `3` raising the left side, then along vertical line `5` raising the right side. At folded cell `(4,1)`:

- right edge, depth 1 cuts only `v5:1`, isolating original `(5,1)`;
- undo and right edge, depth 2 cuts `v5:1` and `v1:1`, isolating both end cells;
- right edge, depth 4 resolves `(5,1)→v5:1`, `(0,1)→v1:1`, `(1,1)→v1:1` (already), `(4,1)→v5:1` (already): two distinct bridges;
- left edge, depth 2 maps the top two layers to the outer right edge of `(5,1)` and outer left edge of `(0,1)`: no new break.

A mixed `y = 2` top-raise followed by `x = 3` left-raise is checked separately in `test/cut.test.mjs`.

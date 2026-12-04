# Paper Register

A local puzzle about folding, punching and seeing through a folded sheet. Reproduce the marked holes on the original grid, print two-faced color samples on the four small corners of each original cell, and cut corner windows that stay open from both faces.

Run `python3 -m http.server 21390 --bind 127.0.0.1` from this directory and open `http://127.0.0.1:21390/`. Run `node --test --test-reporter=tap` for the unit tests and `node test/smoke.mjs` for a DOM-level smoke run. There are no runtime dependencies.

## Rules

Grid cells and lines are zero-based. A vertical line at 3 lies between columns 2 and 3. A raised stack reverses its order, flips faces and lands on top. A layer that already has a hole still counts toward press depth. The original paper view always shows the identities hit by actual actions. Undo rewinds the last fold or punch; print and window edits are kept. The browser keeps the current command history and print plan for this puzzle.

- The four corners are named northwest, northeast, southwest and southeast from the front-up orientation. The back face uses the same physical corner names; it does not get a second numbering.
- Every fold mirrors the carried corners across that crease. A vertical fold swaps west and east, a horizontal fold swaps north and south; two perpendicular folds in a row exchange both.
- Top and bottom views share one fixed workbench grid and the same corner coordinates. Switching view only changes which layer is met first and which face of each piece is read; the coordinate directions never move.
- From near to far, a sight line skips a layer when the whole original cell was punched through, or when a real pre-cut window lands on that corner. The first opaque piece stops the line and reports its color, original cell, face and original corner. Blank printing is still opaque paper and is never treated as a window. If every layer is crossed, the line sees through to the empty backing.
- Folding, undo, punching and print or window updates all recompute the sight lines from the real layers. **Export transparent window image** writes a PNG of the current top or bottom view on the shared workbench grid; see-through corners stay transparent.

## Practice sheet (6 × 4)

The built-in practice plan cuts windows at the original northwest corner of `(0,3)` and `(5,0)` and the original southeast corner of `(5,3)` and `(0,0)`, with distinguishable inks on the relevant faces. Use **Practice prints** to restore it.

1. Fold the right half over `x = 3`, then the bottom half over `y = 2`. At folded `(0,0)`:
   - top view, southwest: crosses the `(0,3)` window and stops at the front original northeast of `(5,3)`;
   - bottom view, southeast: crosses the `(0,0)` window and stops at the front original southwest of `(5,0)`.
2. Fold `y = 2` first and `x = 3` second. Top view, northeast: crosses the `(5,0)` window and stops at the front original southwest of `(5,3)`.
3. Back to the x-then-y folding, punch one layer at the top. Top view, northwest: crosses the whole-cell punch in `(0,3)`, then the `(5,3)` window, and stops at the back original northeast of `(5,0)`.

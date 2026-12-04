# Paper Register

A local puzzle about folding and punching a sheet of paper. Reproduce the marked holes on the original grid. Select a grid line and raise one side. Each folded square shows its number of layers. Select a folded square to see its original cells from top to bottom. Set the press depth and use **Punch layers**.

Run `python3 -m http.server 21390 --bind 127.0.0.1` from this directory and open `http://127.0.0.1:21390/`. Run `node --test --test-reporter=tap` for the unit tests. There are no runtime dependencies.

Grid cells and lines are zero-based. A vertical line at 3 lies between columns 2 and 3. A raised stack reverses its order, flips faces and lands on top. A layer that already has a hole still counts toward press depth. The original paper view always shows the identities hit by actual actions. Undo rewinds the last command. The browser keeps the current command history for this puzzle.

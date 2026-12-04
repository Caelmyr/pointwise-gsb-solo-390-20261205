import {viewGrid} from './viewgrid.mjs';

// Renders the transparent-window picture on any canvas-like 2D context.
// Open sight lines (and cells without material) stay fully transparent; only
// opaque blocking colors and a faint paper outline are painted.
export function paintView(context, paper, plan, holes, view, cellSize = 64) {
  const grid = viewGrid(paper, plan, holes, view);
  const half = cellSize / 2;
  context.clearRect(0, 0, grid.width * cellSize, grid.height * cellSize);
  for (const row of grid.rows) {
    for (const cell of row) {
      const px = (cell.x - grid.bounds.left) * cellSize;
      const py = (cell.y - grid.bounds.top) * cellSize;
      const spots = [
        ['nw', px, py],
        ['ne', px + half, py],
        ['sw', px, py + half],
        ['se', px + half, py + half],
      ];
      for (const [corner, qx, qy] of spots) {
        const color = cell.quadrants[corner];
        if (color !== null) {
          context.fillStyle = color;
          context.fillRect(qx, qy, half, half);
        }
      }
      context.strokeStyle = 'rgba(40, 39, 31, .55)';
      context.lineWidth = 1;
      context.strokeRect(px + .5, py + .5, cellSize - 1, cellSize - 1);
    }
  }
  return grid;
}

export function exportView(windowRef, documentRef, paper, plan, holes, view) {
  const cellSize = 64;
  const probe = paintView(documentRef.createElement('canvas').getContext('2d'), paper, plan, holes, view, cellSize);
  const canvas = documentRef.createElement('canvas');
  canvas.width = probe.width * cellSize;
  canvas.height = probe.height * cellSize;
  const context = canvas.getContext('2d');
  paintView(context, paper, plan, holes, view, cellSize);
  const link = documentRef.createElement('a');
  link.download = `paper-register-${view}-view.png`;
  link.href = canvas.toDataURL('image/png');
  link.addEventListener('click', () => windowRef.setTimeout(() => windowRef.URL.revokeObjectURL(link.href), 0));
  link.click();
  return probe;
}

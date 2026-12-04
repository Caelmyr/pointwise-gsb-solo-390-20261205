import {corners, occupiedBounds} from './paper.mjs';
import {inspectSight} from './sight.mjs';

// Top and bottom views share one workbench grid: the same occupied cells and
// the same fixed corner coordinates. Each cell is split into four corner
// quadrants; a transparent quadrant means the sight line reaches the backing.
export function viewGrid(paper, plan, holes, view) {
  const bounds = occupiedBounds(paper);
  const rows = [];
  for (let y = bounds.top; y <= bounds.bottom; y++) {
    const row = [];
    for (let x = bounds.left; x <= bounds.right; x++) {
      const quadrants = {};
      for (const corner of corners) {
        const sight = inspectSight(paper, plan, holes, view, x, y, corner);
        quadrants[corner] = sight.empty ? null : sight.color;
      }
      row.push(Object.freeze({x, y, quadrants: Object.freeze(quadrants)}));
    }
    rows.push(Object.freeze(row));
  }
  return Object.freeze({
    view, bounds: Object.freeze(bounds),
    width: bounds.right - bounds.left + 1,
    height: bounds.bottom - bounds.top + 1,
    rows: Object.freeze(rows),
  });
}

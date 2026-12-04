export const paperVersion = 'paper-register/2';
export const cellKey = (x, y) => `${x},${y}`;

export const corners = Object.freeze(['nw', 'ne', 'sw', 'se']);
export const faces = Object.freeze(['front', 'back']);
export const identityCorners = Object.freeze({nw: 'nw', ne: 'ne', sw: 'sw', se: 'se'});
export const oppositeFace = face => (face === 'front' ? 'back' : 'front');

export function createPaper(width, height) {
  if (![width, height].every(size => Number.isInteger(size) && size >= 2 && size <= 12)) {
    throw new Error('Use between 2 and 12 cells on each side.');
  }
  const cells = {};
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const id = cellKey(x, y);
      cells[id] = Object.freeze([Object.freeze({
        id, x, y, face: 'front', corners: identityCorners,
      })]);
    }
  }
  return Object.freeze({version: paperVersion, width, height, cells: Object.freeze(cells)});
}

export function location(key) {
  return key.split(',').map(Number);
}

export function stackAt(paper, x, y) {
  return paper.cells[cellKey(x, y)] ?? [];
}

export function occupiedBounds(paper) {
  const points = Object.keys(paper.cells).map(location);
  return {
    left: Math.min(...points.map(([x]) => x)), right: Math.max(...points.map(([x]) => x)),
    top: Math.min(...points.map(([, y]) => y)), bottom: Math.max(...points.map(([, y]) => y)),
  };
}

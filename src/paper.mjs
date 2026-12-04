export const paperVersion = 'paper-register/1';
export const cellKey = (x, y) => `${x},${y}`;

export function createPaper(width, height) {
  if (![width, height].every(size => Number.isInteger(size) && size >= 2 && size <= 12)) {
    throw new Error('Use between 2 and 12 cells on each side.');
  }
  const cells = {};
  // Orientation of every original cell's material in the current folded grid frame.
  // `lr`/`tb` are parities of axis reflections the layer has undergone: each vertical
  // fold the layer rides swaps its left/right sides in the folded frame, each horizontal
  // fold swaps top/bottom. This is geometric, so it stays correct after mixed-axis folds
  // and cannot be inferred from the front/back face alone.
  const orient = {};
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const id = cellKey(x, y);
      cells[id] = Object.freeze([Object.freeze({id, x, y, face: 'front'})]);
      orient[id] = Object.freeze({lr: 0, tb: 0});
    }
  }
  return Object.freeze({
    version: paperVersion, width, height,
    cells: Object.freeze(cells),
    orient: Object.freeze(orient),
  });
}

export function location(key) {
  return key.split(',').map(Number);
}

export function stackAt(paper, x, y) {
  return paper.cells[cellKey(x, y)] ?? [];
}

export function orientationOf(paper, id) {
  return paper.orient?.[id] ?? Object.freeze({lr: 0, tb: 0});
}

export function occupiedBounds(paper) {
  const points = Object.keys(paper.cells).map(location);
  return {
    left: Math.min(...points.map(([x]) => x)), right: Math.max(...points.map(([x]) => x)),
    top: Math.min(...points.map(([, y]) => y)), bottom: Math.max(...points.map(([, y]) => y)),
  };
}

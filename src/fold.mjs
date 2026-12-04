import {cellKey, location, occupiedBounds, oppositeFace} from './paper.mjs';

const mirror = Object.freeze({
  x: Object.freeze({nw: 'ne', ne: 'nw', sw: 'se', se: 'sw'}),
  y: Object.freeze({nw: 'sw', ne: 'se', sw: 'nw', se: 'ne'}),
});

export function foldPaper(paper, axis, seam, side) {
  if (!['x', 'y'].includes(axis) || !['low', 'high'].includes(side) || !Number.isInteger(seam)) {
    throw new Error('Choose an axis, a whole grid line and a side.');
  }
  const bounds = occupiedBounds(paper);
  const min = axis === 'x' ? bounds.left : bounds.top;
  const max = axis === 'x' ? bounds.right : bounds.bottom;
  if (seam <= min || seam > max) throw new Error('The fold needs paper on both sides of the line.');

  const index = axis === 'x' ? 0 : 1;
  const flip = mirror[axis];
  const remains = {};
  const turns = [];
  for (const [key, stack] of Object.entries(paper.cells)) {
    const at = location(key);
    if ((at[index] < seam) === (side === 'low')) {
      at[index] = 2 * seam - 1 - at[index];
      // The raised stack reverses its actual stacking order, flips its face,
      // and every carried corner is mirrored across the crease line.
      const reversed = [...stack].reverse().map(layer => {
        const next = {};
        for (const corner of Object.keys(flip)) next[corner] = flip[layer.corners[corner]];
        return Object.freeze({...layer, face: oppositeFace(layer.face), corners: Object.freeze(next)});
      });
      turns.push([cellKey(...at), reversed]);
    } else {
      remains[key] = stack;
    }
  }
  for (const [key, stack] of turns) {
    remains[key] = Object.freeze([...(remains[key] ?? []), ...stack]);
  }
  return Object.freeze({...paper, cells: Object.freeze(remains)});
}

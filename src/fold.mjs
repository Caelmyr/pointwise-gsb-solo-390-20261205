import {cellKey, location, occupiedBounds} from './paper.mjs';

export function foldPaper(paper, axis, seam, side) {
  if (!['x', 'y'].includes(axis) || !['low', 'high'].includes(side) || !Number.isInteger(seam)) {
    throw new Error('Choose an axis, a whole grid line and a side.');
  }
  const bounds = occupiedBounds(paper);
  const min = axis === 'x' ? bounds.left : bounds.top;
  const max = axis === 'x' ? bounds.right : bounds.bottom;
  if (seam <= min || seam > max) throw new Error('The fold needs paper on both sides of the line.');

  const index = axis === 'x' ? 0 : 1;
  const remains = {};
  const orient = {...paper.orient};
  const turns = [];
  for (const [key, stack] of Object.entries(paper.cells)) {
    const at = location(key);
    if ((at[index] < seam) === (side === 'low')) {
      at[index] = 2 * seam - 1 - at[index];
      const reversed = [...stack].reverse().map(layer => Object.freeze({
        ...layer, face: layer.face === 'front' ? 'back' : 'front',
      }));
      // Every layer in the raised stack rides the same reflection, so its side pair
      // perpendicular to the fold axis swaps once more in the folded frame.
      for (const layer of stack) {
        const previous = paper.orient?.[layer.id] ?? {lr: 0, tb: 0};
        orient[layer.id] = Object.freeze({
          lr: axis === 'x' ? (previous.lr ? 0 : 1) : (previous.lr ?? 0),
          tb: axis === 'y' ? (previous.tb ? 0 : 1) : (previous.tb ?? 0),
        });
      }
      turns.push([cellKey(...at), reversed]);
    } else {
      remains[key] = stack;
    }
  }
  for (const [key, stack] of turns) {
    remains[key] = Object.freeze([...(remains[key] ?? []), ...stack]);
  }
  return Object.freeze({...paper, cells: Object.freeze(remains), orient: Object.freeze(orient)});
}

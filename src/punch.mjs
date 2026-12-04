import {stackAt} from './paper.mjs';

export function punch(paper, holes, {x, y, depth}) {
  if (![x, y, depth].every(Number.isInteger) || depth < 1) {
    throw new Error('Choose a paper cell and at least one whole layer.');
  }
  const stack = stackAt(paper, x, y);
  if (depth > stack.length) throw new Error(`This location has only ${stack.length} layers.`);
  const hits = stack.slice(-depth).reverse().map(layer => layer.id);
  const added = hits.filter(id => !holes.includes(id));
  if (!added.length) throw new Error('All of these layers already have a hole here.');
  return Object.freeze({hits: Object.freeze(hits), added: Object.freeze(added), holes: Object.freeze([...holes, ...added])});
}

import {corners, location, oppositeFace, stackAt} from './paper.mjs';
import {colorAt, windowAt} from './print.mjs';

// A sight line is read from a fixed workbench corner of a folded cell.
// Stacks are stored bottom-to-top: the top view starts at the last layer,
// the bottom view at the first. The two views share the same workbench
// coordinates and corner names; only the order and which face is read change.
export function inspectSight(paper, plan, holes, view, x, y, corner) {
  if (!['top', 'bottom'].includes(view)) throw new Error('Choose top or bottom view.');
  if (!corners.includes(corner)) throw new Error('Choose one of the four small corners.');
  const stack = stackAt(paper, x, y);
  const ordered = view === 'top' ? [...stack].reverse() : [...stack];
  const trace = [];
  for (const layer of ordered) {
    const originalCorner = layer.corners[corner];
    const [ox, oy] = location(layer.id);
    const face = view === 'top' ? layer.face : oppositeFace(layer.face);
    if (holes.includes(layer.id)) {
      trace.push(Object.freeze({
        kind: 'hole', layer, originalCorner, face, x: ox, y: oy,
        reason: 'punched through the whole original cell',
      }));
      continue;
    }
    if (windowAt(plan, layer.id, originalCorner)) {
      trace.push(Object.freeze({
        kind: 'window', layer, originalCorner, face, x: ox, y: oy,
        reason: 'a pre-cut window sits on this corner and is open from both sides',
      }));
      continue;
    }
    const color = colorAt(plan, layer.id, face, originalCorner);
    trace.push(Object.freeze({
      kind: 'blocked', layer, originalCorner, face, x: ox, y: oy, color,
      reason: color === null
        ? 'unprinted paper is still opaque'
        : 'the first opaque printed piece blocks the line',
    }));
    return Object.freeze({
      view, x, y, corner, blocked: trace.at(-1), trace: Object.freeze(trace),
      empty: false, color,
    });
  }
  return Object.freeze({
    view, x, y, corner, blocked: null, trace: Object.freeze(trace),
    empty: true, color: null,
  });
}

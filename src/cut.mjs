import {cellKey, location, stackAt, orientationOf} from './paper.mjs';

// Folded-grid side names. Coordinates use the rendered grid frame: y grows downward,
// so `top` is the horizontal line at the cell's y and `bottom` the line at y + 1.
export const CUT_SIDES = Object.freeze(['top', 'right', 'bottom', 'left']);
export const SIDE_LABELS = Object.freeze({
  top: 'Top', right: 'Right', bottom: 'Bottom', left: 'Left',
});

export const CUT_STATUS = Object.freeze({
  NEW: 'new',           // this stroke broke a bridge that was intact
  ALREADY: 'already',   // the original edge was already recorded as broken
  EMPTY: 'empty',       // the mapped original side is the sheet's outer boundary
});
export const STATUS_LABELS = Object.freeze({
  new: 'New break',
  already: 'Already broken',
  empty: 'Outer edge — no bridge',
});

const swapLeftRight = side => (side === 'left' ? 'right' : side === 'right' ? 'left' : side);
const swapTopBottom = side => (side === 'top' ? 'bottom' : side === 'bottom' ? 'top' : side);

// Map a side clicked in the current folded frame back to the side of the layer's
// original cell, using the layer's accumulated fold reflections (never its face).
export function originalSideForFoldedSide(layer, orient, foldedSide) {
  let originalSide = foldedSide;
  if (orient?.lr) originalSide = swapLeftRight(originalSide);
  if (orient?.tb) originalSide = swapTopBottom(originalSide);
  return originalSide;
}

// Canonical identity of one side of an ORIGINAL cell. Shared internal edges of two
// real original neighbours produce the same key from either cell; outer sides are
// marked boundary and have no neighbour.
export function originalEdge(x, y, side, width, height) {
  switch (side) {
    case 'top':
      return Object.freeze({
        key: `h${y}:${x}`, kind: 'h', line: y, segment: x, side,
        cell: Object.freeze([x, y]),
        other: y === 0 ? null : Object.freeze([x, y - 1]),
        endpoints: Object.freeze([Object.freeze([x, y]), Object.freeze([x + 1, y])]),
        boundary: y === 0,
      });
    case 'bottom':
      return Object.freeze({
        key: `h${y + 1}:${x}`, kind: 'h', line: y + 1, segment: x, side,
        cell: Object.freeze([x, y]),
        other: y === height - 1 ? null : Object.freeze([x, y + 1]),
        endpoints: Object.freeze([Object.freeze([x, y + 1]), Object.freeze([x + 1, y + 1])]),
        boundary: y === height - 1,
      });
    case 'left':
      return Object.freeze({
        key: `v${x}:${y}`, kind: 'v', line: x, segment: y, side,
        cell: Object.freeze([x, y]),
        other: x === 0 ? null : Object.freeze([x - 1, y]),
        endpoints: Object.freeze([Object.freeze([x, y]), Object.freeze([x, y + 1])]),
        boundary: x === 0,
      });
    case 'right':
      return Object.freeze({
        key: `v${x + 1}:${y}`, kind: 'v', line: x + 1, segment: y, side,
        cell: Object.freeze([x, y]),
        other: x === width - 1 ? null : Object.freeze([x + 1, y]),
        endpoints: Object.freeze([Object.freeze([x + 1, y]), Object.freeze([x + 1, y + 1])]),
        boundary: x === width - 1,
      });
    default:
      throw new Error('Choose one of the four cell edges.');
  }
}

export function edgeLabel(edge) {
  if (!edge) return '';
  const [cx, cy] = edge.cell;
  const neighbour = edge.boundary
    ? 'outer boundary'
    : `bridge to (${edge.other[0]}, ${edge.other[1]})`;
  const line = edge.kind === 'h'
    ? `horizontal line y=${edge.line}, column segment ${edge.segment}`
    : `vertical line x=${edge.line}, row segment ${edge.segment}`;
  return `Original cell (${cx}, ${cy}) ${edge.side} edge — ${line}, ${neighbour}`;
}

// Resolve one knife stroke against the current folded paper and the edges already
// recorded as broken. Depth counts whole layers from the top of the folded stack;
// every layer is resolved even when its mapped edge is an outer boundary.
export function resolveCut(paper, existingEdges, action) {
  const {x, y, side, depth} = action ?? {};
  if (![x, y, depth].every(Number.isInteger) || depth < 1) {
    throw new Error('Choose a folded cell, an edge and at least one whole layer.');
  }
  if (!CUT_SIDES.includes(side)) throw new Error('Choose one of the four cell edges.');
  const stack = stackAt(paper, x, y);
  if (depth > stack.length) {
    throw new Error(`This folded cell has only ${stack.length} layers.`);
  }

  // Stacks are stored bottom-to-top; the top `depth` layers in top-to-bottom order are
  // the last entries reversed, matching the punch tool's convention.
  const topLayers = stack.slice(-depth).reverse();
  const seen = new Set(existingEdges);
  const rows = [];
  const added = [];

  topLayers.forEach((layer, index) => {
    const position = index + 1;
    const orient = orientationOf(paper, layer.id);
    const origSide = originalSideForFoldedSide(layer, orient, side);
    const edge = originalEdge(layer.x, layer.y, origSide, paper.width, paper.height);
    let status;
    let edgeKey = null;
    if (edge.boundary) {
      // No real neighbour exists on the original sheet: no new line is cut, but the
      // layer still consumes one unit of blade depth.
      status = CUT_STATUS.EMPTY;
    } else {
      edgeKey = edge.key;
      if (seen.has(edgeKey)) {
        // Same original edge reached by an earlier stroke or by another layer in this
        // very stroke: record the bridge only once.
        status = CUT_STATUS.ALREADY;
      } else {
        status = CUT_STATUS.NEW;
        seen.add(edgeKey);
        added.push(edgeKey);
      }
    }
    rows.push(Object.freeze({
      position,
      id: layer.id,
      ox: layer.x,
      oy: layer.y,
      foldedSide: side,
      origSide,
      edgeKey,
      boundary: edge.boundary,
      status,
      ...(edge.boundary ? {} : {other: Object.freeze([...edge.other])}),
    }));
  });

  const stroke = Object.freeze({
    x, y, side, depth,
    added: Object.freeze([...added]),
    rows: Object.freeze(rows),
  });
  return Object.freeze({stroke, added: Object.freeze([...added])});
}

// Connected pieces of the ORIGINAL sheet after the recorded bridge cuts. A cell is
// joined to a real original neighbour exactly when their shared internal edge is not
// in cutEdges. Interior holes never split a bridge and are intentionally ignored.
export function connectedComponents(width, height, cutEdges) {
  const cut = new Set(cutEdges);
  const allIds = [];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) allIds.push(cellKey(x, y));
  }
  const seen = new Set();
  const components = [];
  for (const start of allIds) {
    if (seen.has(start)) continue;
    const component = [];
    const queue = [start];
    seen.add(start);
    while (queue.length) {
      const current = queue.shift();
      const [cx, cy] = location(current);
      component.push(current);
      for (const side of CUT_SIDES) {
        const edge = originalEdge(cx, cy, side, width, height);
        if (edge.boundary || cut.has(edge.key)) continue;
        const neighbour = cellKey(edge.other[0], edge.other[1]);
        if (!seen.has(neighbour)) {
          seen.add(neighbour);
          queue.push(neighbour);
        }
      }
    }
    components.push(Object.freeze(component.sort()));
  }
  return Object.freeze(components.sort((a, b) => a[0].localeCompare(b[0])));
}

export function componentFor(components, id) {
  return components.find(component => component.includes(id)) ?? Object.freeze([id]);
}

// Every broken original edge incident to one original cell.
export function incidentCutEdges(x, y, width, height, cutEdges) {
  const cut = new Set(cutEdges);
  return CUT_SIDES
    .map(side => originalEdge(x, y, side, width, height))
    .filter(edge => !edge.boundary && cut.has(edge.key));
}

// Every stroke/layer resolution that maps to a given original edge, including the
// layer that first broke it and later duplicate hits.
export function edgeSources(cutLog, edgeKey) {
  const sources = [];
  cutLog.forEach((stroke, strokeIndex) => {
    stroke.rows.forEach(row => {
      if (row.edgeKey === edgeKey) {
        sources.push(Object.freeze({strokeIndex, stroke, row}));
      }
    });
  });
  return Object.freeze(sources);
}

// Folded-frame edges targeted by any stroke, used for marking the folded sheet.
export function targetedFoldedEdges(cutLog) {
  const keys = new Set();
  for (const stroke of cutLog) keys.add(`${stroke.x},${stroke.y}:${stroke.side}`);
  return keys;
}

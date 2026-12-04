import assert from 'node:assert/strict';
import test from 'node:test';
import {stackAt, cellKey, location} from '../src/paper.mjs';
import {
  CUT_SIDES, originalEdge, connectedComponents, componentFor,
  incidentCutEdges, edgeSources, originalSideForFoldedSide,
} from '../src/cut.mjs';
import {advance, replay, start, undo} from '../src/history.mjs';
import {level} from '../src/goal.mjs';
import {save, restore, storageKey} from '../src/store.mjs';

const foldX3Low = {type: 'fold', axis: 'x', seam: 3, side: 'low'};
const foldX5High = {type: 'fold', axis: 'x', seam: 5, side: 'high'};
const cut = (x, y, side, depth = 1) => ({type: 'cut', x, y, side, depth});

// The exact opening preparation from the spec: on the flat Two Ends sheet, cut the
// top and bottom edges of the two end cells, keeping their inward bridges.
const flatEndCuts = [
  cut(0, 1, 'top'), cut(0, 1, 'bottom'),
  cut(5, 1, 'top'), cut(5, 1, 'bottom'),
];
// State after the four flat cuts and the two prescribed folds: the workbench the
// remaining experiments start from.
const twoFoldBase = () => replay(level, [...flatEndCuts, foldX3Low, foldX5High]);
const memory = () => {
  const values = new Map();
  return {getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value)};
};
const componentIds = run => connectedComponents(level.width, level.height, run.cutEdges);
const pieceOf = (run, id) => componentFor(componentIds(run), id).slice().sort();

test('original edge keys identify the same real bridge from either neighbour', () => {
  assert.equal(originalEdge(0, 1, 'right', 6, 4).key, 'v1:1');
  assert.equal(originalEdge(1, 1, 'left', 6, 4).key, 'v1:1');
  assert.deepEqual(originalEdge(0, 1, 'right', 6, 4).other, [1, 1]);
  assert.deepEqual(originalEdge(5, 1, 'left', 6, 4).other, [4, 1]);
  assert.equal(originalEdge(5, 1, 'right', 6, 4).boundary, true);
  assert.equal(originalEdge(0, 1, 'left', 6, 4).boundary, true);
  assert.equal(originalEdge(0, 0, 'top', 6, 4).boundary, true);
  assert.equal(originalEdge(0, 3, 'bottom', 6, 4).boundary, true);
  assert.equal(originalEdge(0, 1, 'top', 6, 4).key, 'h1:0');
  assert.equal(originalEdge(0, 1, 'bottom', 6, 4).key, 'h2:0');
  assert.equal(originalEdge(5, 1, 'top', 6, 4).key, 'h1:5');
  assert.equal(originalEdge(5, 1, 'bottom', 6, 4).key, 'h2:5');
});

test('flat end cuts sever only the four outer-facing horizontal bridges', () => {
  const run = replay(level, flatEndCuts);
  assert.deepEqual(run.cutEdges, ['h1:0', 'h2:0', 'h1:5', 'h2:5']);
  assert.equal(run.cutLog.length, 4);
  const components = componentIds(run);
  assert.equal(components.length, 1);
  assert.equal(components[0].length, 24);
  // The inward bridges (0,1)-(1,1) and (4,1)-(5,1) are still joined.
  assert.ok(components[0].includes('0,1') && components[0].includes('1,1'));
  assert.ok(components[0].includes('5,1') && components[0].includes('4,1'));
});

test('after the two folds the right-edge depth-1 stroke separates only the right end', () => {
  const base = twoFoldBase();
  const run = advance(base, cut(4, 1, 'right', 1));
  assert.deepEqual(run.cutEdges, ['h1:0', 'h2:0', 'h1:5', 'h2:5', 'v5:1']);
  const stroke = run.cutLog.at(-1);
  assert.equal(stroke.rows.length, 1);
  assert.deepEqual(stroke.rows[0], {
    position: 1, id: '5,1', ox: 5, oy: 1,
    foldedSide: 'right', origSide: 'left', edgeKey: 'v5:1',
    boundary: false, status: 'new', other: [4, 1],
  });
  assert.deepEqual(pieceOf(run, '5,1'), ['5,1']);
  assert.equal(pieceOf(run, '0,1').length, 23);
  assert.equal(componentIds(run).length, 2);
});

test('undoing the depth-1 cut returns to the shared folded starting state', () => {
  const one = advance(twoFoldBase(), cut(4, 1, 'right', 1));
  const back = undo(level, one);
  assert.equal(back.actions.length, 6);
  assert.equal(back.cutLog.length, 4);
  assert.deepEqual(back.cutEdges, ['h1:0', 'h2:0', 'h1:5', 'h2:5']);
  assert.equal(componentIds(back).length, 1);
});

test('from the same state a depth-2 right-edge cut frees both end cells', () => {
  const run = advance(twoFoldBase(), cut(4, 1, 'right', 2));
  const last = run.cutLog.at(-1);
  assert.deepEqual(last.added, ['v5:1', 'v1:1']);
  assert.deepEqual(last.rows.map(r => [r.id, r.origSide, r.edgeKey, r.status]), [
    ['5,1', 'left', 'v5:1', 'new'],
    ['0,1', 'right', 'v1:1', 'new'],
  ]);
  assert.deepEqual(pieceOf(run, '5,1'), ['5,1']);
  assert.deepEqual(pieceOf(run, '0,1'), ['0,1']);
  const big = componentIds(run).find(c => c.length === 22);
  assert.ok(big, 'the remaining 22 cells stay one piece');
  assert.equal(componentIds(run).length, 3);
});

test('a depth-4 stroke resolves overlapping layers to one recorded edge each', () => {
  const run = advance(twoFoldBase(), cut(4, 1, 'right', 4));
  const last = run.cutLog.at(-1);
  assert.deepEqual(last.rows.map(r => [r.position, r.id, r.origSide, r.edgeKey, r.status]), [
    [1, '5,1', 'left', 'v5:1', 'new'],
    [2, '0,1', 'right', 'v1:1', 'new'],
    [3, '1,1', 'left', 'v1:1', 'already'],
    [4, '4,1', 'right', 'v5:1', 'already'],
  ]);
  // Dedup: two layers map to v1:1 and two to v5:1, but each bridge is stored once.
  assert.deepEqual(last.added, ['v5:1', 'v1:1']);
  assert.deepEqual(run.cutEdges, ['h1:0', 'h2:0', 'h1:5', 'h2:5', 'v5:1', 'v1:1']);
  assert.equal(run.cutEdges.filter(k => k === 'v1:1').length, 1);
  assert.equal(run.cutEdges.filter(k => k === 'v5:1').length, 1);
  assert.deepEqual(pieceOf(run, '0,1'), ['0,1']);
  assert.deepEqual(pieceOf(run, '5,1'), ['5,1']);
});

test('a depth-2 left-edge stroke from the same start hits only outer edges and adds no break', () => {
  const run = advance(twoFoldBase(), cut(4, 1, 'left', 2));
  const last = run.cutLog.at(-1);
  assert.deepEqual(last.added, []);
  assert.deepEqual(last.rows.map(r => [r.id, r.origSide, r.edgeKey, r.status, r.boundary]), [
    ['5,1', 'right', null, 'empty', true],
    ['0,1', 'left', null, 'empty', true],
  ]);
  assert.deepEqual(run.cutEdges, ['h1:0', 'h2:0', 'h1:5', 'h2:5']);
  assert.equal(componentIds(run).length, 1);
  assert.equal(componentIds(run)[0].length, 24);
});

test('an already-cut edge on a later stroke is reported already, not re-added', () => {
  let run = advance(twoFoldBase(), cut(4, 1, 'right', 2));
  run = advance(run, cut(4, 1, 'right', 4));
  const second = run.cutLog.at(-1);
  assert.deepEqual(second.added, []);
  assert.ok(second.rows.every(r => r.status === 'already'));
  assert.equal(run.cutEdges.length, 6);
});

test('knife validation mirrors punch depth rules and never mutates state on error', () => {
  const run = twoFoldBase();
  assert.throws(() => advance(run, cut(4, 1, 'nope', 1)), /four cell edges/);
  assert.throws(() => advance(run, cut(4, 1, 'right', 5)), /only 4 layers/);
  assert.throws(() => advance(run, cut(0, 0, 'top', 1.5)), /whole layer|at least one/);
  assert.throws(() => advance(run, cut(-1, 1, 'right', 1)), /only 0 layers/);
  assert.equal(run.cutLog.length, 4);
  assert.equal(run.cutEdges.length, 4);
});

test('a horizontal then vertical fold remaps both axis pairs rather than trusting faces', () => {
  // y=2 low raises the top rows; x=3 low then raises the left columns in folded space.
  const actions = [
    {type: 'fold', axis: 'y', seam: 2, side: 'low'},
    {type: 'fold', axis: 'x', seam: 3, side: 'low'},
    cut(5, 3, 'top', 2),
  ];
  const run = replay(level, actions);
  const stack = stackAt(run.paper, 5, 3);
  // Top two layers, top to bottom: (0,3) rode only the vertical fold (face back),
  // (0,0) rode both folds (face front again after two flips).
  assert.deepEqual(stack.slice(-2).reverse().map(l => [l.id, l.face]), [
    ['0,3', 'back'], ['0,0', 'front'],
  ]);
  const stroke = run.cutLog.at(-1);
  assert.deepEqual(stroke.rows.map(r => [r.id, r.origSide, r.edgeKey, r.status]), [
    ['0,3', 'top', 'h3:0', 'new'],   // horizontal fold left its top edge on the folded top
    ['0,0', 'bottom', 'h1:0', 'new'], // two reflections: folded top is the ORIGINAL bottom
  ]);
  assert.deepEqual(stroke.added, ['h3:0', 'h1:0']);
  // A face-only guess would see (0,0) front and wrongly map top -> original top (boundary).
  const layer00 = stack.find(l => l.id === '0,0');
  const orient = run.paper.orient['0,0'];
  assert.deepEqual(orient, {lr: 1, tb: 1});
  assert.equal(originalSideForFoldedSide(layer00, orient, 'top'), 'bottom');
});

test('orientation mapping agrees with an independent edge-coordinate oracle on random folds', () => {
  // Reference tracker: for every original cell keep its current folded cell position
  // and the current grid line of each of its four ORIGINAL sides, applying the same
  // reflection geometry the folding rule uses. This is independent of the orient bits.
  function reference(actions) {
    const track = {};
    for (let y = 0; y < level.height; y++) {
      for (let x = 0; x < level.width; x++) {
        track[cellKey(x, y)] = {
          x, y,
          edges: {
            top: {kind: 'h', line: y}, bottom: {kind: 'h', line: y + 1},
            left: {kind: 'v', line: x}, right: {kind: 'v', line: x + 1},
          },
        };
      }
    }
    for (const action of actions) {
      if (action.type !== 'fold') continue;
      const {axis, seam, side} = action;
      for (const t of Object.values(track)) {
        const current = axis === 'x' ? t.x : t.y;
        if ((current < seam) !== (side === 'low')) continue;
        if (axis === 'x') {
          t.x = 2 * seam - 1 - t.x;
          for (const s of ['left', 'right']) t.edges[s].line = 2 * seam - t.edges[s].line;
        } else {
          t.y = 2 * seam - 1 - t.y;
          for (const s of ['top', 'bottom']) t.edges[s].line = 2 * seam - t.edges[s].line;
        }
      }
    }
    return track;
  }
  for (let session = 0; session < 12; session++) {
    let seed = 20261204 + session * 7919;
    const rand = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
    let run = start(level);
    for (let step = 0; step < 22; step++) {
      const b = {
        left: Math.min(...Object.keys(run.paper.cells).map(k => location(k)[0])),
        right: Math.max(...Object.keys(run.paper.cells).map(k => location(k)[0])),
        top: Math.min(...Object.keys(run.paper.cells).map(k => location(k)[1])),
        bottom: Math.max(...Object.keys(run.paper.cells).map(k => location(k)[1])),
      };
      const xSpan = b.right - b.left;
      const ySpan = b.bottom - b.top;
      const foldCount = run.actions.filter(a => a.type === 'fold').length;
      const foldAxes = [];
      if (xSpan > 0) foldAxes.push('x');
      if (ySpan > 0) foldAxes.push('y');
      if (rand() < 0.7 && foldCount < 5 && foldAxes.length) {
        const axis = foldAxes[Math.floor(rand() * foldAxes.length)];
        const min = axis === 'x' ? b.left : b.top;
        const max = axis === 'x' ? b.right : b.bottom;
        const seam = min + 1 + Math.floor(rand() * (max - min));
        const side = rand() < 0.5 ? 'low' : 'high';
        run = advance(run, {type: 'fold', axis, seam, side});
      } else {
        const keys = Object.keys(run.paper.cells);
        const key = keys[Math.floor(rand() * keys.length)];
        const [x, y] = location(key);
        const stack = stackAt(run.paper, x, y);
        const side = CUT_SIDES[Math.floor(rand() * 4)];
        const depth = 1 + Math.floor(rand() * stack.length);
        const before = run.cutEdges.length;
        run = advance(run, cut(x, y, side, depth));
        const track = reference(run.actions);
        const clickedLine = side === 'top' ? y : side === 'bottom' ? y + 1 : side === 'left' ? x : x + 1;
        const clickedKind = (side === 'top' || side === 'bottom') ? 'h' : 'v';
        const stroke = run.cutLog.at(-1);
        assert.equal(stroke.rows.length, depth);
        stroke.rows.forEach((row, i) => {
          const t = track[row.id];
          const expectedSide = CUT_SIDES.find(s =>
            t.edges[s].kind === clickedKind && t.edges[s].line === clickedLine);
          assert.ok(expectedSide, `oracle lost edge for ${row.id} (session ${session}, step ${step})`);
          assert.equal(row.origSide, expectedSide,
            `session ${session} step ${step}: ${row.id} clicked ${side}@(${x},${y}) depth row ${i + 1}`);
          if (row.status !== 'empty') assert.ok(run.cutEdges.includes(row.edgeKey));
        });
        assert.ok(run.cutEdges.length >= before);
      }
    }
  }
});

test('interior punch holes never split connected pieces or count as broken edges', () => {
  const base = twoFoldBase();
  const punched = advance(base, {type: 'punch', x: 4, y: 1, depth: 1}); // top layer is (5,1)
  assert.deepEqual(punched.holes, ['5,1']);
  // A second depth-1 punch at the same folded cell strikes the same top layer, which
  // already has a hole: the unchanged punch rule rejects the strike.
  assert.throws(() => advance(punched, {type: 'punch', x: 4, y: 1, depth: 1}), /already have a hole/);
  const withHoles = connectedComponents(level.width, level.height, punched.cutEdges);
  const without = connectedComponents(level.width, level.height, base.cutEdges);
  assert.deepEqual(withHoles, without);

  // A hole punched inside an original cell (here (1,1)) is cell-interior and leaves
  // every bridge, and therefore the connected piece, unchanged.
  const holedFlat = replay(level, [{type: 'punch', x: 1, y: 1, depth: 1}, ...flatEndCuts]);
  assert.deepEqual(holedFlat.holes, ['1,1']);
  assert.equal(componentIds(holedFlat).length, 1);
  assert.equal(componentIds(holedFlat)[0].length, 24);
});

test('inspection helpers report incident edges and their stroke sources', () => {
  const run = advance(twoFoldBase(), cut(4, 1, 'right', 4));
  const incident = incidentCutEdges(0, 1, 6, 4, run.cutEdges)
    .map(e => e.key).sort();
  assert.deepEqual(incident, ['h1:0', 'h2:0', 'v1:1']);
  const sources = edgeSources(run.cutLog, 'v1:1');
  assert.equal(sources.length, 2);
  assert.deepEqual(sources.map(s => [s.strokeIndex + 1, s.row.id, s.row.status]), [
    [5, '0,1', 'new'],
    [5, '1,1', 'already'],
  ]);
  const breaking = sources.find(s => s.row.status === 'new');
  assert.equal(breaking.stroke.added.includes('v1:1'), true);
});

test('undoing a fold keeps the earlier flat cuts and rebuilds the original map', () => {
  const run = replay(level, [cut(0, 1, 'top'), foldX3Low]);
  const back = undo(level, run);
  assert.equal(back.actions.length, 1);
  assert.deepEqual(back.cutEdges, ['h1:0']);
  assert.equal(back.cutLog.length, 1);
  assert.equal(stackAt(back.paper, 0, 1)[0].id, '0,1');
  assert.equal(componentIds(back).length, 1);
});

test('cut history survives save and reopen and reconstructs pieces and sources', () => {
  const actions = [...flatEndCuts, foldX3Low, foldX5High, cut(4, 1, 'right', 2)];
  const result = replay(level, actions);
  const store = memory();
  save(store, level, result);
  const restored = restore(store, level);
  assert.deepEqual(restored.actions, result.actions);
  assert.deepEqual(restored.cutEdges, result.cutEdges);
  assert.deepEqual(restored.cutLog, result.cutLog);
  assert.deepEqual(
    connectedComponents(level.width, level.height, restored.cutEdges),
    connectedComponents(level.width, level.height, result.cutEdges),
  );
  const sources = edgeSources(restored.cutLog, 'v1:1');
  assert.equal(sources.length, 1);
  assert.equal(sources[0].row.id, '0,1');
});

test('a saved impossible cut depth rejects the whole history on reopen', () => {
  const store = memory();
  store.setItem(storageKey, JSON.stringify({
    level: level.id, version: 'paper-register/1',
    actions: [cut(0, 0, 'top', 4)],
  }));
  assert.throws(() => restore(store, level), /only 1 layer/);
});

test('save payload stores only actions, never trusted cut state', () => {
  const store = memory();
  const result = advance(twoFoldBase(), cut(4, 1, 'right', 2));
  save(store, level, result);
  const packet = JSON.parse(store.getItem(storageKey));
  assert.equal(packet.cutEdges, undefined);
  assert.equal(packet.cutLog, undefined);
  assert.equal(packet.actions.length, 7);
});

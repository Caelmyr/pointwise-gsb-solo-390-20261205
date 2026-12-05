import assert from 'node:assert/strict';
import test from 'node:test';
import {createPaper, stackAt} from '../src/paper.mjs';
import {foldPaper} from '../src/fold.mjs';
import {replay} from '../src/history.mjs';
import {
  crossesStamp, flipFace, footprint, matchTargets, normalizeSpec,
  paperKey, readingOf, solveBinding, verifyBinding,
} from '../src/bind.mjs';
import {marks, scenarios, sheet} from '../src/scenarios.mjs';

const main = scenarios[0].spec;
const pages = reading => reading.map(page => `${page.id}:${page.face}`);
const twoFolds = () => foldPaper(foldPaper(createPaper(6, 4), 'x', 3, 'low'), 'x', 5, 'high');

test('a fresh sheet reads row by row, all fronts, from the top', () => {
  const reading = readingOf(createPaper(3, 2));
  assert.deepEqual(pages(reading), ['0,0:front', '1,0:front', '2,0:front', '0,1:front', '1,1:front', '2,1:front']);
});

test('opening a fresh sheet from the bottom shows the reverse faces', () => {
  const reading = readingOf(createPaper(2, 2), 'bottom');
  assert.deepEqual(pages(reading), ['0,0:back', '1,0:back', '0,1:back', '1,1:back']);
});

test('a folded stack reads from the top layer down by default', () => {
  const reading = readingOf(twoFolds());
  // cell 3,0 holds [3,0 front, 2,0 back] and cell 4,0 holds [4,0 front, 1,0 back, 0,0 front, 5,0 back]
  assert.deepEqual(pages(reading).slice(0, 6), ['2,0:back', '3,0:front', '5,0:back', '0,0:front', '1,0:back', '4,0:front']);
  assert.equal(reading.length, 24);
});

test('opening from the bottom walks the same stacks upward with flipped faces', () => {
  const reading = readingOf(twoFolds(), 'bottom');
  assert.deepEqual(pages(reading).slice(0, 6), ['3,0:back', '2,0:front', '4,0:back', '1,0:front', '0,0:back', '5,0:front']);
});

test('faces flip exactly', () => {
  assert.equal(flipFace('front'), 'back');
  assert.equal(flipFace('back'), 'front');
});

test('goals match as an in-order subsequence with faces', () => {
  const reading = [
    {id: '0,0', face: 'front'}, {id: '1,0', face: 'back'},
    {id: '2,0', face: 'front'}, {id: '3,0', face: 'front'},
  ];
  const targets = [{id: '1,0', face: 'back'}, {id: '3,0', face: 'front'}];
  const match = matchTargets(reading, targets);
  assert.equal(match.matched, 2);
  assert.equal(match.flips, 4);
  assert.deepEqual(match.hits.map(hit => hit.page), [1, 3]);
});

test('a goal with the wrong face does not count', () => {
  const reading = [{id: '1,0', face: 'front'}, {id: '2,0', face: 'front'}];
  assert.equal(matchTargets(reading, [{id: '1,0', face: 'back'}]).matched, 0);
  assert.equal(matchTargets(reading, [{id: '1,0', face: 'front'}]).matched, 1);
});

test('a later goal is not matched before its turn', () => {
  const reading = [{id: '2,0', face: 'front'}, {id: '1,0', face: 'front'}];
  const targets = [{id: '1,0', face: 'front'}, {id: '2,0', face: 'front'}];
  assert.equal(matchTargets(reading, targets).matched, 1);
});

test('fold lines bordering the stamped cell are the ones that cross it', () => {
  const paper = createPaper(6, 4);
  for (const seam of [2, 3]) assert.equal(crossesStamp(paper, '2,1', 'x', seam), true, `x seam ${seam}`);
  for (const seam of [1, 4, 5]) assert.equal(crossesStamp(paper, '2,1', 'x', seam), false, `x seam ${seam}`);
  for (const seam of [1, 2]) assert.equal(crossesStamp(paper, '2,1', 'y', seam), true, `y seam ${seam}`);
  assert.equal(crossesStamp(paper, '2,1', 'y', 3), false);
});

test('the stamp is tracked after its stack is folded to a new place', () => {
  const paper = foldPaper(createPaper(6, 4), 'x', 3, 'low'); // 2,1 moves to 3,1
  assert.equal(crossesStamp(paper, '2,1', 'x', 4), true);
  assert.equal(crossesStamp(paper, '2,1', 'x', 3), true);
  assert.equal(crossesStamp(paper, '2,1', 'x', 5), false);
  assert.equal(crossesStamp(paper, '2,1', 'y', 2), true);
});

test('the stamp is still protected when buried under other layers', () => {
  const paper = foldPaper(createPaper(6, 4), 'y', 2, 'high'); // 2,3 lands on 2,0
  assert.deepEqual(stackAt(paper, 2, 0).map(layer => layer.id), ['2,0', '2,3']);
  assert.equal(crossesStamp(paper, '2,3', 'x', 2), true);
  assert.equal(crossesStamp(paper, '2,3', 'x', 3), true);
  assert.equal(crossesStamp(paper, '2,3', 'x', 4), false);
});

test('specs reject malformed reading goals and limits', () => {
  const good = {width: 6, height: 4, targets: [{id: '0,0', face: 'front'}]};
  assert.throws(() => normalizeSpec({...good, targets: []}), /between one and eight/);
  assert.throws(() => normalizeSpec({...good, targets: [{id: '6,0', face: 'front'}]}), /original cell and a face/);
  assert.throws(() => normalizeSpec({...good, targets: [{id: '0,0', face: 'up'}]}), /original cell and a face/);
  assert.throws(() => normalizeSpec({...good, targets: [{id: '0,0', face: 'front'}, {id: '0,0', face: 'back'}]}), /listed twice/);
  assert.throws(() => normalizeSpec({...good, stamped: '9,9'}), /stamped cell/);
  assert.throws(() => normalizeSpec({...good, maxCells: 0}), /at least one cell/);
  assert.throws(() => normalizeSpec({...good, maxFolds: -1}), /between 0 and 24 folds/);
  assert.throws(() => normalizeSpec({...good, openFrom: 'side'}), /top or the bottom/);
  assert.throws(() => normalizeSpec({...good, lines: {x: [1.5], y: []}}), /whole grid lines/);
  assert.equal(normalizeSpec(good).maxCells, 24);
});

test('the 6x4 asymmetric sheet binds with a compactness/flips trade-off', () => {
  const result = solveBinding(main);
  assert.equal(result.found, true);
  assert.equal(result.complete, true);
  assert.deepEqual(result.solutions.map(s => [s.cells, s.flips]), [[6, 6], [4, 12]]);
  assert.equal(result.best.cells, 6);
  assert.equal(result.best.flips, 6);
  assert.equal(result.best.folds.length, 5);
  const tight = result.solutions[1];
  assert.ok(tight.cells < result.best.cells && tight.flips > result.best.flips, 'tighter packet costs more flips');
});

test('every binding on the frontier reopens from its original fold sequence', () => {
  const result = solveBinding(main);
  for (const solution of result.solutions) {
    const check = verifyBinding(main, solution.folds);
    assert.equal(check.ok, true, check.problems.join('; '));
    const rerun = replay({...sheet}, solution.folds);
    assert.equal(paperKey(rerun.paper), paperKey(check.paper));
    assert.ok(solution.folds.length <= main.maxFolds);
    assert.ok(solution.cells <= main.maxCells);
  }
});

test('the reading schedule exposes every original cell exactly once', () => {
  const {best} = solveBinding(main);
  assert.equal(best.reading.length, sheet.width * sheet.height);
  assert.deepEqual([...new Set(best.reading.map(page => page.id))].sort(),
    Array.from({length: 24}, (_, i) => `${i % 6},${Math.floor(i / 6)}`).sort());
  const goals = best.hits.map(hit => hit.page);
  assert.deepEqual(goals, [...goals].sort((a, b) => a - b), 'goals surface in order');
  assert.deepEqual(best.hits.map(hit => hit.id), marks.targets.map(t => t.id));
  assert.deepEqual(best.hits.map(hit => hit.face), marks.targets.map(t => t.face));
});

test('the stamped seal changes which bindings exist', () => {
  const free = solveBinding({...main, stamped: null});
  assert.ok(Math.min(...free.solutions.map(s => s.cells)) <= 3, 'without the seal a tighter packet exists');
  const sealed = solveBinding(main);
  assert.ok(Math.min(...sealed.solutions.map(s => s.cells)) >= 4, 'the seal keeps the packet larger');
});

test('a smaller allowed footprint forces the tighter, slower binding', () => {
  const result = solveBinding({...main, maxCells: 4});
  assert.equal(result.found, true);
  assert.deepEqual(result.solutions.map(s => [s.cells, s.flips]), [[4, 12]]);
});

test('a footprint that is too small fails at the first reading goal', () => {
  const result = solveBinding({...main, maxCells: 2});
  assert.equal(result.found, false);
  assert.equal(result.complete, true);
  assert.equal(result.achievable, 0);
  assert.deepEqual(result.firstUnmet, {goal: 0, id: '3,3', face: 'back'});
});

test('the booklet can be restricted to open from the other side', () => {
  const result = solveBinding({...main, openFrom: 'bottom'});
  assert.equal(result.found, true);
  assert.deepEqual(result.solutions.map(s => [s.cells, s.flips]), [[4, 10]]);
  const check = verifyBinding({...main, openFrom: 'bottom'}, result.best.folds);
  assert.equal(check.ok, true);
  assert.equal(check.reading[0].face, flipFace(check.paper.cells[Object.keys(check.paper.cells)[0]].at(0).face));
});

test('folding along one axis only fails at the second reading goal', () => {
  const result = solveBinding({...main, lines: {x: [1, 2, 3, 4, 5], y: []}});
  assert.equal(result.found, false);
  assert.equal(result.achievable, 1);
  assert.deepEqual(result.firstUnmet, {goal: 1, id: '2,2', face: 'back'});
});

test('a fold limit of zero still serves a goal already on the first page', () => {
  const result = solveBinding({width: 6, height: 4, targets: [{id: '0,0', face: 'front'}], maxFolds: 0, maxCells: 24});
  assert.equal(result.found, true);
  assert.equal(result.best.folds.length, 0);
  assert.equal(result.best.flips, 1);
});

test('every found binding respects the fold budget', () => {
  const result = solveBinding({...main, maxFolds: 2});
  assert.equal(result.found, true);
  assert.ok(result.solutions.every(s => s.folds.length <= 2));
  assert.deepEqual(result.solutions.map(s => [s.cells, s.flips]), [[8, 16]]);
});

test('verification rejects a fold that crosses the stamped cell', () => {
  const spec = {...main, stamped: '2,1'};
  const check = verifyBinding(spec, [{type: 'fold', axis: 'x', seam: 3, side: 'low'}]);
  assert.equal(check.ok, false);
  assert.ok(check.problems.some(problem => problem.includes('stamped cell 2,1')));
});

test('verification rejects lines outside the allowed set and extra folds', () => {
  const narrow = verifyBinding({...main, lines: {x: [1, 2], y: []}}, [{type: 'fold', axis: 'x', seam: 3, side: 'low'}]);
  assert.ok(narrow.problems.some(problem => problem.includes('not allowed')));
  const tooMany = verifyBinding({...main, maxFolds: 0}, [{type: 'fold', axis: 'x', seam: 1, side: 'low'}]);
  assert.ok(tooMany.problems.some(problem => problem.includes('only 0 are allowed')));
});

test('verification rejects an oversized packet and an out-of-order reading', () => {
  const big = verifyBinding(main, [{type: 'fold', axis: 'x', seam: 1, side: 'low'}]);
  assert.ok(big.problems.some(problem => problem.includes('cells')));
  const tight = solveBinding({...main, maxCells: 4}).best;
  const swapped = {...main, targets: [marks.targets[2], marks.targets[1], marks.targets[0]]};
  const outOfOrder = verifyBinding(swapped, tight.folds);
  assert.equal(outOfOrder.ok, false);
  assert.ok(outOfOrder.problems.some(problem => problem.includes('Reading goal 2')));
});

test('verification rejects anything that is not a fold list', () => {
  assert.equal(verifyBinding(main, [{type: 'punch', x: 1, y: 1, depth: 1}]).ok, false);
  assert.equal(verifyBinding(main, 'x=3').ok, false);
});

test('the shared scenarios behave as the workbench presents them', () => {
  const expected = {'book-of-six': true, 'smaller-footprint': true, 'other-side': true, 'too-small': false, 'one-axis': false};
  for (const scenario of scenarios) {
    const result = solveBinding(scenario.spec);
    assert.equal(result.found, expected[scenario.id], scenario.id);
    assert.equal(result.complete, true, scenario.id);
    if (result.found) assert.equal(verifyBinding(scenario.spec, result.best.folds).ok, true, scenario.id);
    else assert.ok(result.firstUnmet.goal < marks.targets.length, scenario.id);
  }
});

test('footprint counts the occupied rectangle', () => {
  assert.equal(footprint(createPaper(6, 4)).cells, 24);
  assert.equal(footprint(twoFolds()).cells, 8);
});

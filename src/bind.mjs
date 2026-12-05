import {createPaper, location, occupiedBounds, stackAt} from './paper.mjs';
import {foldPaper} from './fold.mjs';
import {replay} from './history.mjs';

export const flipFace = face => (face === 'front' ? 'back' : 'front');

const AXES = Object.freeze(['x', 'y']);
const SIDES = Object.freeze(['low', 'high']);
const FACES = Object.freeze(['front', 'back']);

const isId = (id, width, height) => {
  if (typeof id !== 'string') return false;
  const [x, y] = location(id);
  return Number.isInteger(x) && Number.isInteger(y) && x >= 0 && x < width && y >= 0 && y < height;
};

export function normalizeSpec(spec) {
  if (!spec || typeof spec !== 'object') throw new Error('Describe the sheet, the lines, the limits and the reading goals.');
  const {width, height} = spec;
  createPaper(width, height); // validates the dimensions
  const targets = spec.targets;
  if (!Array.isArray(targets) || targets.length < 1 || targets.length > 8) {
    throw new Error('List between one and eight reading goals.');
  }
  const seen = new Set();
  for (const target of targets) {
    if (!target || !isId(target.id, width, height) || !FACES.includes(target.face)) {
      throw new Error(`Reading goal ${JSON.stringify(target)} needs an original cell and a face.`);
    }
    if (seen.has(target.id)) throw new Error(`Reading goal ${target.id} is listed twice.`);
    seen.add(target.id);
  }
  const stamped = spec.stamped ?? null;
  if (stamped !== null && !isId(stamped, width, height)) {
    throw new Error('The stamped cell must be an original cell.');
  }
  const lines = spec.lines ?? {
    x: Array.from({length: width - 1}, (_, i) => i + 1),
    y: Array.from({length: height - 1}, (_, i) => i + 1),
  };
  for (const axis of AXES) {
    if (!Array.isArray(lines[axis]) || lines[axis].some(seam => !Number.isInteger(seam))) {
      throw new Error('Allowed fold lines must be whole grid lines.');
    }
  }
  const maxFolds = spec.maxFolds ?? 6;
  const maxCells = spec.maxCells ?? width * height;
  if (!Number.isInteger(maxFolds) || maxFolds < 0 || maxFolds > 24) throw new Error('Allow between 0 and 24 folds.');
  if (!Number.isInteger(maxCells) || maxCells < 1) throw new Error('The folded sheet must keep at least one cell.');
  const openFrom = spec.openFrom ?? 'top';
  if (!['top', 'bottom'].includes(openFrom)) throw new Error('The booklet opens from the top or the bottom.');
  const preference = spec.preference ?? 'flips';
  if (!['flips', 'tight', 'any'].includes(preference)) throw new Error('Prefer fewer flips, a tighter packet, or any binding.');
  return Object.freeze({
    width, height, stamped, maxFolds, maxCells, openFrom, preference,
    targets: Object.freeze(targets.map(t => Object.freeze({id: t.id, face: t.face}))),
    lines: Object.freeze({x: Object.freeze([...new Set(lines.x)]), y: Object.freeze([...new Set(lines.y)])}),
  });
}

export function footprint(paper) {
  const bounds = occupiedBounds(paper);
  const width = bounds.right - bounds.left + 1;
  const height = bounds.bottom - bounds.top + 1;
  return {bounds, width, height, cells: width * height};
}

// The reader lifts one layer at a time from the opening side of each occupied
// cell, sweeping the cells in reading order (top row first, left to right).
// Opening from the bottom turns the packet over, so the face toward the reader
// is the one that was facing down.
export function readingOf(paper, openFrom = 'top') {
  const {left, right, top, bottom} = occupiedBounds(paper);
  const pages = [];
  for (let y = top; y <= bottom; y++) {
    for (let x = left; x <= right; x++) {
      const stack = stackAt(paper, x, y);
      if (openFrom === 'top') {
        for (let i = stack.length - 1; i >= 0; i--) pages.push({id: stack[i].id, face: stack[i].face, x, y});
      } else {
        for (let i = 0; i < stack.length; i++) pages.push({id: stack[i].id, face: flipFace(stack[i].face), x, y});
      }
    }
  }
  return pages;
}

// The goals must surface in their listed order; other pages may sit between them.
export function matchTargets(reading, targets) {
  const hits = [];
  let need = 0;
  reading.forEach((page, index) => {
    if (need < targets.length && page.id === targets[need].id && page.face === targets[need].face) {
      hits.push({...page, page: index, goal: need});
      need += 1;
    }
  });
  return {matched: hits.length, hits, flips: hits.length ? hits.at(-1).page + 1 : 0};
}

function locate(paper, id) {
  for (const [key, stack] of Object.entries(paper.cells)) {
    if (stack.some(layer => layer.id === id)) return location(key);
  }
  return null;
}

// A fold line borders the stamped cell when the seam is one of the grid lines
// on its left/right (vertical fold) or top/bottom (horizontal fold) edge, in
// the sheet's current position. Such a fold would crease the stamp.
export function crossesStamp(paper, stamped, axis, seam) {
  const at = locate(paper, stamped);
  if (!at) return false;
  const [x, y] = at;
  return axis === 'x' ? (x === seam || x === seam - 1) : (y === seam || y === seam - 1);
}

export function paperKey(paper) {
  return Object.entries(paper.cells)
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([key, stack]) => `${key}:${stack.map(layer => `${layer.id}${layer.face[0]}`).join(',')}`)
    .join(';');
}

function pareto(solutions) {
  const byFlips = [...solutions].sort((a, b) => a.flips - b.flips || a.cells - b.cells || a.folds.length - b.folds.length);
  const front = [];
  let bestCells = Infinity;
  for (const solution of byFlips) {
    if (solution.cells < bestCells) {
      front.push(solution);
      bestCells = solution.cells;
    }
  }
  return front;
}

function pickBest(solutions, preference) {
  if (!solutions.length) return null;
  const ordered = [...solutions];
  if (preference === 'tight') ordered.sort((a, b) => a.cells - b.cells || a.flips - b.flips || a.folds.length - b.folds.length);
  else ordered.sort((a, b) => a.flips - b.flips || a.cells - b.cells || a.folds.length - b.folds.length);
  return preference === 'any' ? solutions[0] : ordered[0];
}

export function solveBinding(rawSpec, limits = {}) {
  const spec = normalizeSpec(rawSpec);
  const maxStates = limits.maxStates ?? 400000;
  const maxSolutions = limits.maxSolutions ?? 400;
  const fresh = createPaper(spec.width, spec.height);
  const seen = new Map([[paperKey(fresh), 0]]);
  const queue = [{paper: fresh, folds: []}];
  const solutions = [];
  let head = 0;
  let states = 0;
  let candidates = 0;
  let achievable = 0;
  let cutOff = false;
  while (head < queue.length) {
    const node = queue[head++];
    states += 1;
    if (states > maxStates) { cutOff = true; break; }
    const fp = footprint(node.paper);
    if (fp.cells <= spec.maxCells) {
      candidates += 1;
      const reading = readingOf(node.paper, spec.openFrom);
      const match = matchTargets(reading, spec.targets);
      achievable = Math.max(achievable, match.matched);
      if (match.matched === spec.targets.length) {
        solutions.push({
          folds: node.folds, cells: fp.cells, width: fp.width, height: fp.height,
          flips: match.flips, hits: match.hits, reading,
        });
        if (solutions.length >= maxSolutions) { cutOff = true; break; }
      }
    }
    if (node.folds.length >= spec.maxFolds) continue;
    for (const axis of AXES) {
      for (const seam of spec.lines[axis]) {
        for (const side of SIDES) {
          let paper;
          try {
            paper = foldPaper(node.paper, axis, seam, side);
          } catch {
            continue; // the line is not inside the current sheet
          }
          if (spec.stamped && crossesStamp(node.paper, spec.stamped, axis, seam)) continue;
          const key = paperKey(paper);
          if (seen.has(key) && seen.get(key) <= node.folds.length + 1) continue;
          seen.set(key, node.folds.length + 1);
          queue.push({paper, folds: [...node.folds, Object.freeze({type: 'fold', axis, seam, side})]});
        }
      }
    }
  }
  const front = pareto(solutions);
  const result = {
    found: solutions.length > 0,
    spec,
    solutions: front,
    totalSolutions: solutions.length,
    best: pickBest(solutions, spec.preference),
    checked: states,
    candidates,
    complete: !cutOff,
  };
  if (!result.found) {
    result.achievable = achievable;
    result.firstUnmet = achievable < spec.targets.length
      ? {goal: achievable, ...spec.targets[achievable]}
      : null;
  }
  return result;
}

// Reopen the binding from the original fold sequence: replay every fold with
// the workbench engine and re-check every limit and every reading goal.
export function verifyBinding(rawSpec, folds) {
  const spec = normalizeSpec(rawSpec);
  const problems = [];
  if (!Array.isArray(folds) || folds.some(fold => fold?.type !== 'fold')) {
    return {ok: false, problems: ['The binding must be a list of folds.']};
  }
  if (folds.length > spec.maxFolds) problems.push(`The binding uses ${folds.length} folds but only ${spec.maxFolds} are allowed.`);
  let paper = createPaper(spec.width, spec.height);
  folds.forEach((fold, index) => {
    const step = `Fold ${index + 1} (${fold.axis} = ${fold.seam}, raise ${fold.side})`;
    if (!spec.lines[fold.axis]?.includes(fold.seam)) problems.push(`${step} uses a line that is not allowed.`);
    if (spec.stamped && crossesStamp(paper, spec.stamped, fold.axis, fold.seam)) {
      problems.push(`${step} crosses the stamped cell ${spec.stamped}.`);
    }
    try {
      paper = foldPaper(paper, fold.axis, fold.seam, fold.side);
    } catch (error) {
      problems.push(`${step} cannot be folded: ${error.message}`);
    }
  });
  if (problems.length) return {ok: false, problems};
  const fp = footprint(paper);
  if (fp.cells > spec.maxCells) problems.push(`The packet covers ${fp.cells} cells but only ${spec.maxCells} are allowed.`);
  const reading = readingOf(paper, spec.openFrom);
  const match = matchTargets(reading, spec.targets);
  if (match.matched < spec.targets.length) {
    const missed = spec.targets[match.matched];
    problems.push(`Reading goal ${match.matched + 1} (${missed.id} ${missed.face}) is not revealed in order.`);
  }
  const rerun = replay({width: spec.width, height: spec.height}, folds);
  if (paperKey(rerun.paper) !== paperKey(paper)) {
    problems.push('Replaying the original fold sequence gives a different sheet.');
  }
  return {ok: problems.length === 0, problems, paper, reading, match, footprint: fp};
}

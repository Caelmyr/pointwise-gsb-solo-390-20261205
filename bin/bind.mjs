#!/usr/bin/env node
import {solveBinding, verifyBinding} from '../src/bind.mjs';
import {scenarios} from '../src/scenarios.mjs';

const sideName = (axis, side) => (axis === 'x' ? (side === 'low' ? 'left' : 'right') : (side === 'low' ? 'top' : 'bottom'));

export function describeFold(fold) {
  const line = fold.axis === 'x' ? `vertical line ${fold.seam}` : `horizontal line ${fold.seam}`;
  return `raise the ${sideName(fold.axis, fold.side)} side along the ${line}`;
}

export function describeSpec(spec) {
  const goals = spec.targets.map((t, i) => `${i + 1}) ${t.id} ${t.face}`).join('  ');
  const lines = ['x', 'y'].map(axis => `${axis === 'x' ? 'vertical' : 'horizontal'}: ${spec.lines[axis].join(', ') || 'none'}`).join(' · ');
  return [
    `Sheet ${spec.width} × ${spec.height} · allowed lines (${lines})`,
    `At most ${spec.maxFolds} folds · packet may cover ${spec.maxCells} cell${spec.maxCells === 1 ? '' : 's'} · opens from the ${spec.openFrom}`,
    `Reading goals: ${goals}`,
    spec.stamped ? `Stamped cell ${spec.stamped}: no fold line may border it` : 'No stamped cell',
  ];
}

function showReading(solution) {
  const marks = new Map(solution.hits.map(hit => [hit.page, hit.goal + 1]));
  return solution.reading
    .map((page, index) => `${marks.has(index) ? `>> goal ${marks.get(index)}:` : ''}${index + 1}.${page.id} ${page.face}`)
    .join('  ');
}

function showSolution(solution, spec) {
  const lines = [];
  lines.push(`  Packet ${solution.width} × ${solution.height} (${solution.cells} cells) · reader opens ${solution.flips} page${solution.flips === 1 ? '' : 's'} to finish all goals · ${solution.folds.length} folds`);
  solution.folds.forEach((fold, i) => lines.push(`    fold ${i + 1}: ${describeFold(fold)}`));
  lines.push(`    reading: ${showReading(solution)}`);
  const check = verifyBinding(spec, solution.folds);
  lines.push(`    reopened from the original fold sequence: ${check.ok ? 'OK — every limit and goal re-checked' : `FAILED — ${check.problems.join('; ')}`}`);
  return lines;
}

export function runScenario({title, spec}) {
  const result = solveBinding(spec);
  const out = [`\n${title}`, ...describeSpec(result.spec).map(line => `  ${line}`)];
  const scope = result.complete ? `complete search of ${result.checked} folded states` : `search stopped early after ${result.checked} states`;
  if (!result.found) {
    out.push(`  No binding exists within these limits (${scope}).`);
    if (result.achievable > 0) {
      out.push(`  The first ${result.achievable} goal${result.achievable === 1 ? '' : 's'} can still be served in order.`);
    } else {
      out.push('  Not even the first reading goal can be served within these limits.');
    }
    if (result.firstUnmet) {
      out.push(`  First reading goal that cannot be met: #${result.firstUnmet.goal + 1} — ${result.firstUnmet.id} ${result.firstUnmet.face}`);
    }
    return out.join('\n');
  }
  out.push(`  ${result.totalSolutions} binding${result.totalSolutions === 1 ? '' : 's'} found (${scope}); ${result.solutions.length} trade-off${result.solutions.length === 1 ? '' : 's'} on the compactness/flips frontier:`);
  result.solutions.forEach(solution => {
    out.push(`    - ${solution.cells} cells, ${solution.flips} flips, ${solution.folds.length} folds`);
  });
  out.push(`  Chosen binding (${result.spec.preference === 'tight' ? 'tightest packet' : result.spec.preference === 'any' ? 'first found' : 'fewest flips'}):`);
  out.push(...showSolution(result.best, result.spec));
  return out.join('\n');
}

if (process.argv[1] && process.argv[1].endsWith('bind.mjs')) {
  console.log('Paper Register — booklet binding workbench');
  for (const scenario of scenarios) console.log(runScenario(scenario));
}

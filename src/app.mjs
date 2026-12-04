import {occupiedBounds, stackAt, cellKey, location} from './paper.mjs';
import {advance, start, undo} from './history.mjs';
import {evaluate, level} from './goal.mjs';
import {restore, save} from './store.mjs';

const read = id => document.getElementById(id);
let run = start(level);
let selection = [0, 0];
let message = 'Choose a grid line or a paper cell.';
try {
  const restored = restore(localStorage, level);
  if (restored) {
    run = restored;
    message = 'Saved paper restored.';
  }
} catch (error) {
  message = `Saved paper could not reopen. ${error.message}`;
}

function foldedGrid() {
  const grid = read('folded');
  const {left, right, top, bottom} = occupiedBounds(run.paper);
  grid.style.setProperty('--columns', right - left + 1);
  read('size').textContent = `${right - left + 1} × ${bottom - top + 1}`;
  grid.replaceChildren();
  if (!stackAt(run.paper, ...selection).length) selection = location(Object.keys(run.paper.cells)[0]);
  for (let y = top; y <= bottom; y++) {
    for (let x = left; x <= right; x++) {
      const stack = stackAt(run.paper, x, y);
      const tile = document.createElement(stack.length ? 'button' : 'span');
      tile.className = 'cell';
      tile.dataset.x = x;
      tile.dataset.y = y;
      if (stack.length) {
        tile.type = 'button';
        tile.textContent = stack.length;
        tile.dataset.count = stack.length;
        tile.classList.toggle('cut', run.holes.includes(stack.at(-1).id));
        tile.setAttribute('aria-label', `Folded cell ${x}, ${y}; ${stack.length} layers`);
        tile.setAttribute('aria-pressed', String(cellKey(x, y) === cellKey(...selection)));
        tile.addEventListener('click', () => {
          selection = [x, y];
          for (const cell of grid.querySelectorAll('button')) cell.setAttribute('aria-pressed', String(cell === tile));
          layers();
        });
      } else {
        tile.classList.add('empty');
      }
      grid.append(tile);
    }
  }
}

function originalGrid() {
  const grid = read('original');
  grid.style.setProperty('--columns', level.width);
  grid.replaceChildren();
  const result = evaluate(level, run.holes);
  for (let y = 0; y < level.height; y++) {
    for (let x = 0; x < level.width; x++) {
      const id = cellKey(x, y);
      const tile = document.createElement('span');
      const target = level.targets.includes(id);
      const hole = run.holes.includes(id);
      tile.className = 'cell';
      tile.classList.toggle('marked', target);
      tile.classList.toggle('cut', hole);
      tile.dataset.id = id;
      tile.setAttribute('aria-label', `Original cell ${x}, ${y}${target ? ', target' : ''}${hole ? ', hole' : ''}`);
      grid.append(tile);
    }
  }
  const goal = read('goal');
  goal.classList.toggle('won', result.complete);
  goal.textContent = result.complete ? 'Pattern complete' : `${result.found.length}/${level.targets.length} targets${result.extra.length ? ` · ${result.extra.length} extra` : ''}`;
}

function layers() {
  const stack = stackAt(run.paper, ...selection);
  const list = read('layers');
  list.replaceChildren();
  read('selected').textContent = `Cell ${selection.join(', ')}`;
  for (const layer of [...stack].reverse()) {
    const item = document.createElement('li');
    item.textContent = `${layer.x}, ${layer.y} · ${layer.face}${run.holes.includes(layer.id) ? ' · punched' : ''}`;
    list.append(item);
  }
  const depth = read('depth');
  depth.max = stack.length;
  depth.value = Math.min(Number(depth.value) || 1, stack.length);
}

function render() {
  foldedGrid();
  originalGrid();
  layers();
  read('feedback').textContent = message;
  read('undo').disabled = !run.actions.length;
}

function apply(update, success) {
  try {
    run = update();
    message = success();
    try { save(localStorage, level, run); }
    catch { message += ' Browser storage is unavailable.'; }
  } catch (error) {
    message = error.message;
  }
  render();
}

read('axis').addEventListener('change', () => {
  const vertical = read('axis').value === 'x';
  read('side').options[0].label = vertical ? 'Left side' : 'Top side';
  read('side').options[1].label = vertical ? 'Right side' : 'Bottom side';
  read('seam').value = vertical ? 3 : 2;
});
read('fold-form').addEventListener('submit', event => {
  event.preventDefault();
  const axis = read('axis').value;
  const seam = read('seam').valueAsNumber;
  const side = read('side').value;
  apply(() => advance(run, {type:'fold', axis, seam, side}), () => `Folded along ${axis} = ${seam}.`);
});
read('punch-form').addEventListener('submit', event => {
  event.preventDefault();
  const [x, y] = selection;
  const depth = read('depth').valueAsNumber;
  apply(() => advance(run, {type:'punch', x, y, depth}), () => `New holes at ${run.lastHits.join(' and ')} on the original sheet.`);
});
read('undo').addEventListener('click', () => apply(() => undo(level, run), () => 'Last action undone.'));
read('reset').addEventListener('click', () => apply(() => start(level), () => 'Fresh sheet.'));
render();

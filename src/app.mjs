import {occupiedBounds, stackAt, cellKey, location, corners} from './paper.mjs';
import {advance, start, undo} from './history.mjs';
import {evaluate, level} from './goal.mjs';
import {restore, save} from './store.mjs';
import {colorAt, practicePlan, setColor, setWindow, windowAt} from './print.mjs';
import {inspectSight} from './sight.mjs';
import {exportView} from './export.mjs';

const read = id => document.getElementById(id);
let run = start(level);
let plan = practicePlan(level);
let view = 'top';
let selection = [0, 0];
let corner = 'sw';
let printCell = [0, 3];
let message = 'Choose a grid line, a folded corner or an original cell.';
try {
  const restored = restore(localStorage, level);
  if (restored) {
    run = restored.run;
    plan = restored.plan;
    message = 'Saved paper and print plan restored.';
  }
} catch (error) {
  message = `Saved paper could not reopen. ${error.message}`;
}

const cornerLabel = {nw: 'northwest', ne: 'northeast', sw: 'southwest', se: 'southeast'};
const cornerShort = {nw: 'NW', ne: 'NE', sw: 'SW', se: 'SE'};

function persist(note) {
  try {
    save(localStorage, level, run, plan);
  } catch {
    message = `${note} Browser storage is unavailable.`;
  }
}

function foldedGrid() {
  const grid = read('folded');
  const {left, right, top, bottom} = occupiedBounds(run.paper);
  grid.style.setProperty('--columns', right - left + 1);
  grid.replaceChildren();
  if (!stackAt(run.paper, ...selection).length) {
    selection = location(Object.keys(run.paper.cells)[0]);
  }
  for (let y = top; y <= bottom; y++) {
    for (let x = left; x <= right; x++) {
      const stack = stackAt(run.paper, x, y);
      const tile = document.createElement(stack.length ? 'button' : 'span');
      tile.className = 'cell folded-cell';
      tile.dataset.x = x;
      tile.dataset.y = y;
      if (stack.length) {
        tile.type = 'button';
        tile.dataset.count = stack.length;
        const selected = cellKey(x, y) === cellKey(...selection);
        tile.setAttribute('aria-pressed', String(selected));
        tile.classList.toggle('cut', run.holes.includes(stack.at(-1).id));
        for (const spot of corners) {
          const sight = inspectSight(run.paper, plan, run.holes, view, x, y, spot);
          const quadrant = document.createElement('span');
          quadrant.className = `quadrant q-${spot}`;
          if (sight.empty) {
            quadrant.classList.add('see-through');
          } else if (sight.color === null) {
            quadrant.classList.add('blank-ink');
          } else {
            quadrant.style.setProperty('--ink', sight.color);
            quadrant.classList.add('inked');
          }
          if (selected && spot === corner) quadrant.classList.add('picked');
          quadrant.title = `${cornerShort[spot]}: ${sight.empty ? 'through to the backing' : sight.color === null ? 'opaque blank paper' : sight.color}`;
          quadrant.addEventListener('click', event => {
            event.stopPropagation();
            selection = [x, y];
            corner = spot;
            syncCornerChips();
            foldedGrid();
            sightPanel();
          });
          tile.append(quadrant);
        }
        const count = document.createElement('span');
        count.className = 'count';
        count.textContent = stack.length;
        tile.append(count);
        tile.setAttribute('aria-label',
          `Folded cell ${x}, ${y}; ${stack.length} layers; selected corner ${cornerShort[corner]}`);
        tile.addEventListener('click', () => {
          selection = [x, y];
          foldedGrid();
          sightPanel();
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
      const target = level.targets.includes(id);
      const hole = run.holes.includes(id);
      const tile = document.createElement('button');
      tile.type = 'button';
      tile.className = 'cell original-cell';
      tile.classList.toggle('marked', target);
      tile.classList.toggle('cut', hole);
      tile.classList.toggle('print-picked', cellKey(x, y) === cellKey(...printCell));
      tile.setAttribute('aria-pressed', String(cellKey(x, y) === cellKey(...printCell)));
      for (const spot of corners) {
        const dot = document.createElement('span');
        dot.className = `corner-dot d-${spot}`;
        const color = colorAt(plan, id, 'front', spot) ?? colorAt(plan, id, 'back', spot);
        if (color) dot.style.setProperty('--ink', color);
        if (windowAt(plan, id, spot)) dot.classList.add('window');
        tile.append(dot);
      }
      tile.setAttribute('aria-label',
        `Original cell ${x}, ${y}${target ? ', target' : ''}${hole ? ', punched hole' : ''}`);
      tile.addEventListener('click', () => {
        printCell = [x, y];
        syncPrintForm();
        originalGrid();
      });
      grid.append(tile);
    }
  }
  const goal = read('goal');
  goal.classList.toggle('won', result.complete);
  goal.textContent = result.complete ? 'Pattern complete' : `${result.found.length}/${level.targets.length} targets${result.extra.length ? ` · ${result.extra.length} extra` : ''}`;
}

function sightPanel() {
  const list = read('layers');
  list.replaceChildren();
  const [x, y] = selection;
  const sight = inspectSight(run.paper, plan, run.holes, view, x, y, corner);
  for (const entry of sight.trace) {
    const item = document.createElement('li');
    item.className = `sight ${entry.kind}`;
    const swatch = document.createElement('i');
    swatch.className = 'swatch';
    if (entry.kind === 'blocked' && entry.color) swatch.style.setProperty('--ink', entry.color);
    else swatch.classList.add(entry.kind);
    item.append(swatch);
    const text = document.createElement('span');
    text.textContent = `${entry.x}, ${entry.y} · ${entry.face} · original ${cornerShort[entry.originalCorner]} — ${entry.reason}`;
    item.append(text);
    list.append(item);
  }
  if (sight.empty) {
    const item = document.createElement('li');
    item.className = 'sight backing';
    item.textContent = 'Every layer was crossed: the sight line ends on the empty backing.';
    list.append(item);
  }
  const stack = stackAt(run.paper, x, y);
  const depth = read('depth');
  depth.max = Math.max(stack.length, 1);
  depth.value = Math.min(Number(depth.value) || 1, Math.max(stack.length, 1));
}

function syncCornerChips() {
  for (const chip of document.querySelectorAll('.corner-chip')) {
    chip.setAttribute('aria-pressed', String(chip.dataset.corner === corner));
  }
}

function syncViewButtons() {
  read('view-top').setAttribute('aria-pressed', String(view === 'top'));
  read('view-bottom').setAttribute('aria-pressed', String(view === 'bottom'));
}

function syncPrintForm() {
  const [x, y] = printCell;
  const id = cellKey(x, y);
  const face = read('print-face').value;
  const spot = read('print-corner').value;
  read('print-selected').textContent = `Cell ${x}, ${y} · ${face} ${cornerLabel[spot]}`;
  const current = colorAt(plan, id, face, spot);
  if (current) read('print-color').value = current;
  read('print-window').checked = windowAt(plan, id, spot);}

function render() {
  syncViewButtons();
  syncCornerChips();
  foldedGrid();
  originalGrid();
  sightPanel();
  syncPrintForm();
  read('feedback').textContent = message;
  read('undo').disabled = !run.actions.length;
}

function apply(update, success) {
  try {
    update();
    message = success();
    persist(message);
  } catch (error) {
    message = error.message;
  }
  render();
}

read('view-top').addEventListener('click', () => {
  view = 'top';
  render();
});
read('view-bottom').addEventListener('click', () => {
  view = 'bottom';
  render();
});
for (const chip of document.querySelectorAll('.corner-chip')) {
  chip.addEventListener('click', () => {
    corner = chip.dataset.corner;
    syncCornerChips();
    foldedGrid();
    sightPanel();
  });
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
  apply(() => {
    run = advance(run, {type: 'fold', axis, seam, side});
  }, () => `Folded along ${axis} = ${seam}.`);
});
read('punch-form').addEventListener('submit', event => {
  event.preventDefault();
  const [x, y] = selection;
  const depth = read('depth').valueAsNumber;
  apply(() => {
    run = advance(run, {type: 'punch', x, y, depth});
  }, () => `New holes at ${run.lastHits.join(' and ')} on the original sheet.`);
});
read('print-face').addEventListener('change', syncPrintForm);
read('print-corner').addEventListener('change', syncPrintForm);
read('print-window').addEventListener('change', () => {
  const [x, y] = printCell;
  const spot = read('print-corner').value;
  apply(() => {
    plan = setWindow(level, plan, x, y, spot, read('print-window').checked);
  }, () => read('print-window').checked ? 'Corner window cut on both faces.' : 'Corner window closed; paper is opaque there.');
});
read('print-form').addEventListener('submit', event => {
  event.preventDefault();
  const [x, y] = printCell;
  const face = read('print-face').value;
  const spot = read('print-corner').value;
  if (event.submitter?.value === 'clear') {
    apply(() => {
      plan = setColor(level, plan, x, y, face, spot, null);
    }, () => 'Print cleared; the blank paper still blocks the sight line.');
    return;
  }
  const color = read('print-color').value;
  apply(() => {
    plan = setColor(level, plan, x, y, face, spot, color);
  }, () => `Printed ${color} on cell ${x}, ${y} ${face} ${cornerLabel[spot]}.`);
});
read('export').addEventListener('click', () => {
  try {
    exportView(window, document, run.paper, plan, run.holes, view);
    message = `Exported the ${view} view on the shared workbench grid.`;
  } catch (error) {
    message = error.message;
  }
  render();
});
read('undo').addEventListener('click', () => apply(() => {
  run = undo(level, run);
}, () => 'Last fold or punch undone; prints are kept.'));
read('reset').addEventListener('click', () => apply(() => {
  run = start(level);
}, () => 'Fresh sheet with the same print plan.'));
read('reset-prints').addEventListener('click', () => apply(() => {
  plan = practicePlan(level);
}, () => 'Practice windows and inks restored.'));
render();

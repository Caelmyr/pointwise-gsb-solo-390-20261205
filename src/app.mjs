import {occupiedBounds, stackAt, cellKey, location} from './paper.mjs';
import {advance, start, undo} from './history.mjs';
import {evaluate, level} from './goal.mjs';
import {restore, save} from './store.mjs';
import {
  CUT_SIDES, SIDE_LABELS, STATUS_LABELS,
  connectedComponents, componentFor, incidentCutEdges, edgeSources,
  originalEdge, edgeLabel, targetedFoldedEdges,
} from './cut.mjs';

const read = id => document.getElementById(id);
const el = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

let run = start(level);
let selection = [0, 0];
let edgeSide = null;
let message = 'Choose a grid line or a paper cell.';
try {
  const restored = restore(localStorage, level);
  if (restored) {
    run = restored;
    message = 'Saved paper restored — folds, punches and knife strokes reconstructed.';
  }
} catch (error) {
  message = `Saved paper could not reopen. ${error.message}`;
}
// The Cut map is a read-only inspection of the original sheet; its selection never
// touches the folded work order or the command history.
let originalView = run.cutLog.length ? 'inspect' : 'pattern';
let inspectId = run.cutLog.length ? run.cutLog.at(-1).rows[0].id : null;

const COMP_TINTS = ['#e4ead2', '#e2dff0', '#d9ebe4', '#f2e0d2', '#dfe6f2', '#f0dfe9'];

function foldedGrid() {
  const grid = read('folded');
  const {left, right, top, bottom} = occupiedBounds(run.paper);
  grid.style.setProperty('--columns', right - left + 1);
  read('size').textContent = `${right - left + 1} × ${bottom - top + 1}`;
  grid.replaceChildren();
  if (!stackAt(run.paper, ...selection).length) selection = location(Object.keys(run.paper.cells)[0]);
  const targeted = targetedFoldedEdges(run.cutLog);
  for (let y = top; y <= bottom; y++) {
    for (let x = left; x <= right; x++) {
      const stack = stackAt(run.paper, x, y);
      if (!stack.length) {
        const tile = document.createElement('span');
        tile.className = 'cell empty';
        grid.append(tile);
        continue;
      }
      const tile = document.createElement('div');
      tile.className = 'cell folded-cell';
      tile.dataset.x = x;
      tile.dataset.y = y;
      tile.dataset.count = stack.length;
      tile.tabIndex = 0;
      tile.setAttribute('role', 'button');
      tile.setAttribute('aria-label', `Folded cell ${x}, ${y}; ${stack.length} layers. Select a cell then an edge.`);
      tile.classList.toggle('cut', run.holes.includes(stack.at(-1).id));
      tile.append(el('span', 'cell-count', String(stack.length)));

      for (const side of CUT_SIDES) {
        if (targeted.has(`${x},${y}:${side}`)) {
          const mark = el('span', `fold-cut-mark mark-${side}`);
          mark.title = `A knife stroke already followed this folded ${SIDE_LABELS[side].toLowerCase()} edge`;
          tile.append(mark);
        }
        const handle = document.createElement('button');
        handle.type = 'button';
        handle.className = `edge-hit hit-${side}`;
        handle.dataset.side = side;
        handle.title = `${SIDE_LABELS[side]} edge of folded cell (${x}, ${y})`;
        handle.setAttribute('aria-label', `Choose the ${SIDE_LABELS[side].toLowerCase()} edge of folded cell ${x}, ${y}`);
        handle.addEventListener('click', event => {
          event.stopPropagation();
          selection = [x, y];
          edgeSide = side;
          paintFoldedSelection();
          layers();
          syncKnife();
        });
        tile.append(handle);
      }
      tile.addEventListener('click', () => {
        selection = [x, y];
        paintFoldedSelection();
        layers();
        syncKnife();
      });
      tile.addEventListener('keydown', event => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          selection = [x, y];
          paintFoldedSelection();
          layers();
          syncKnife();
        }
      });
      grid.append(tile);
    }
  }
  paintFoldedSelection();
}

function paintFoldedSelection() {
  for (const tile of read('folded').querySelectorAll('.folded-cell')) {
    const tx = Number(tile.dataset.x);
    const ty = Number(tile.dataset.y);
    const pressed = tx === selection[0] && ty === selection[1];
    tile.setAttribute('aria-pressed', String(pressed));
    for (const side of CUT_SIDES) {
      tile.classList.toggle(`edge-picked-${side}`, pressed && edgeSide === side);
    }
  }
  syncEdgePicker();
}

function renderGoal() {
  const result = evaluate(level, run.holes);
  const goal = read('goal');
  goal.classList.toggle('won', result.complete);
  goal.textContent = result.complete
    ? 'Pattern complete'
    : `${result.found.length}/${level.targets.length} targets${result.extra.length ? ` · ${result.extra.length} extra` : ''}`;
}

function renderPattern() {
  const grid = read('original');
  grid.classList.remove('inspection-grid');
  grid.style.setProperty('--columns', level.width);
  grid.replaceChildren();
  read('inspect-summary').hidden = true;
  const detail = read('inspect-detail');
  detail.hidden = true;
  detail.replaceChildren();
  for (let y = 0; y < level.height; y++) {
    for (let x = 0; x < level.width; x++) {
      const id = cellKey(x, y);
      const tile = document.createElement('span');
      tile.className = 'cell';
      const target = level.targets.includes(id);
      const hole = run.holes.includes(id);
      tile.classList.toggle('marked', target);
      tile.classList.toggle('cut', hole);
      tile.dataset.id = id;
      tile.setAttribute('aria-label', `Original cell ${x}, ${y}${target ? ', target' : ''}${hole ? ', hole' : ''}`);
      grid.append(tile);
    }
  }
}

function renderInspection() {
  const grid = read('original');
  grid.classList.add('inspection-grid');
  grid.style.setProperty('--columns', level.width);
  grid.replaceChildren();
  const components = connectedComponents(level.width, level.height, run.cutEdges);
  const compIndex = new Map();
  components.forEach((component, index) => component.forEach(id => compIndex.set(id, index)));

  for (let y = 0; y < level.height; y++) {
    for (let x = 0; x < level.width; x++) {
      const id = cellKey(x, y);
      const ci = compIndex.get(id) ?? 0;
      const tile = document.createElement('button');
      tile.type = 'button';
      tile.className = 'cell inspect-cell';
      tile.dataset.id = id;
      tile.style.background = COMP_TINTS[ci % COMP_TINTS.length];
      tile.setAttribute('aria-pressed', String(id === inspectId));
      tile.setAttribute(
        'aria-label',
        `Original cell ${x}, ${y}; connected piece ${ci + 1} of ${components.length}${run.holes.includes(id) ? '; has an interior hole' : ''}`,
      );
      for (const side of CUT_SIDES) {
        const edge = originalEdge(x, y, side, level.width, level.height);
        if (!edge.boundary && run.cutEdges.includes(edge.key)) {
          const bar = el('span', `edge-bar bar-${side}`);
          bar.title = edgeLabel(edge);
          tile.append(bar);
        }
      }
      if (run.holes.includes(id)) {
        const dot = el('span', 'hole-dot');
        dot.title = 'Punch hole inside this cell — not a broken bridge';
        tile.append(dot);
      }
      tile.addEventListener('click', () => {
        inspectId = id;
        renderInspection();
        renderInspectDetail(components);
      });
      grid.append(tile);
    }
  }

  const summary = read('inspect-summary');
  summary.hidden = false;
  read('inspect-detail').hidden = false;
  summary.replaceChildren();
  summary.append(el('span', 'summary-item', `${components.length} connected piece${components.length === 1 ? '' : 's'}`));
  summary.append(el('span', 'summary-item', `${run.cutEdges.length} broken bridge${run.cutEdges.length === 1 ? '' : 's'}`));
  summary.append(el('span', 'summary-item', `${run.holes.length} interior hole${run.holes.length === 1 ? '' : 's'}`));
  const edgeKey = el('span', 'summary-legend');
  edgeKey.append(el('i', 'cut-line-key'), document.createTextNode(' actual broken edge'));
  const compKey = el('span', 'summary-legend');
  compKey.append(el('i', 'comp-key'), document.createTextNode(' one connected piece'));
  summary.append(edgeKey, compKey);

  renderInspectDetail(components);
}

function renderInspectDetail(components) {
  const box = read('inspect-detail');
  box.replaceChildren();
  if (!inspectId) {
    box.append(el('p', 'detail-empty', 'Click an original cell to see its connected piece and the sources of every broken edge.'));
    return;
  }
  const [x, y] = location(inspectId);
  const component = componentFor(components, inspectId);
  box.append(el('h3', 'detail-title', `Original cell (${x}, ${y})`));

  const pieceRow = el('div', 'detail-row');
  pieceRow.append(el('span', 'detail-label', `Connected piece — ${component.length} cell${component.length === 1 ? '' : 's'}`));
  const chips = el('div', 'comp-chips');
  for (const id of component) {
    const [cx, cy] = location(id);
    const chip = el('button', `comp-chip${id === inspectId ? ' current' : ''}`, `(${cx}, ${cy})`);
    chip.type = 'button';
    chip.addEventListener('click', () => {
      inspectId = id;
      renderInspection();
    });
    chips.append(chip);
  }
  pieceRow.append(chips);
  box.append(pieceRow);

  const edges = incidentCutEdges(x, y, level.width, level.height, run.cutEdges);
  if (!edges.length) {
    box.append(el('p', 'detail-note', 'No broken edge touches this cell: every real neighbour bridge is intact (outer sides have no neighbour).'));
  }
  for (const edge of edges) {
    const block = el('div', 'edge-source-block');
    block.append(el(
      'p', 'edge-source-head',
      `${SIDE_LABELS[edge.side]} edge ${edge.key} — between (${edge.cell[0]}, ${edge.cell[1]}) and (${edge.other[0]}, ${edge.other[1]})`,
    ));
    const list = el('ul', 'source-list');
    for (const source of edgeSources(run.cutLog, edge.key)) {
      const {strokeIndex, stroke, row} = source;
      const li = el('li', row.status === 'new' ? 'source-entry breaks' : 'source-entry');
      li.append(el('span', 'source-text',
        `Stroke #${strokeIndex + 1}: folded (${stroke.x}, ${stroke.y}) ${SIDE_LABELS[stroke.side].toLowerCase()} edge, depth ${stroke.depth} · layer ${row.position} from top → original (${row.ox}, ${row.oy}) ${SIDE_LABELS[row.origSide].toLowerCase()} side: ${STATUS_LABELS[row.status]}.`));
      if (row.status === 'new') li.append(el('span', 'source-tag', 'This stroke broke the bridge'));
      list.append(li);
    }
    block.append(list);
    box.append(block);
  }

  const holesHere = run.holes.filter(id => id === inspectId);
  box.append(el('p', 'detail-note', holesHere.length
    ? `Interior punch hole${holesHere.length === 1 ? '' : 's'} in this cell: ${holesHere.join(', ')}. A hole lies inside the cell and does not sever any paper bridge.`
    : 'No interior punch hole in this cell.'));
}

function renderOriginalPanel() {
  read('view-pattern').setAttribute('aria-pressed', String(originalView === 'pattern'));
  read('view-inspect').setAttribute('aria-pressed', String(originalView === 'inspect'));
  if (originalView === 'inspect') renderInspection();
  else renderPattern();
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

function syncEdgePicker() {
  for (const button of read('edge-picker').querySelectorAll('.edge-choice')) {
    button.setAttribute('aria-pressed', String(button.dataset.side === edgeSide));
  }
}

function syncKnife() {
  const stack = stackAt(run.paper, ...selection);
  read('knife-context').textContent =
    `(${selection[0]}, ${selection[1]}) · ${edgeSide ? SIDE_LABELS[edgeSide] + ' edge' : 'no edge chosen'} · ${stack.length} layer${stack.length === 1 ? '' : 's'}`;
  const depth = read('cut-depth');
  depth.max = String(Math.max(1, stack.length));
  if (!Number.isInteger(Number(depth.value)) || Number(depth.value) < 1) depth.value = 1;
  if (Number(depth.value) > stack.length) depth.value = Math.max(1, stack.length);
  read('knife-note').textContent = edgeSide
    ? `Blade follows the ${SIDE_LABELS[edgeSide].toLowerCase()} side of folded cell (${selection[0]}, ${selection[1]}). Depth counts layers from the top; outer original edges still consume depth.`
    : 'Click an edge handle on the selected cell, or choose Top / Right / Bottom / Left above.';
  syncEdgePicker();
}

function renderCutLog() {
  const list = read('cut-log');
  read('cut-count').textContent = run.cutLog.length
    ? `${run.cutLog.length} stroke${run.cutLog.length === 1 ? '' : 's'} · ${run.cutEdges.length} broken edge${run.cutEdges.length === 1 ? '' : 's'}`
    : '';
  list.replaceChildren();
  if (!run.cutLog.length) {
    list.append(el('li', 'stroke-empty', 'No knife strokes yet. Select a folded cell and one of its edges, set the depth and press “Cut edge”.'));
    return;
  }
  run.cutLog.forEach((stroke, index) => {
    const card = el('li', 'stroke-card');
    const head = el('div', 'stroke-head');
    head.append(el('span', 'stroke-no', `#${index + 1}`));
    head.append(el('span', 'stroke-meta',
      `Folded (${stroke.x}, ${stroke.y}) · ${SIDE_LABELS[stroke.side]} edge · blade depth ${stroke.depth}`));
    head.append(el('span', 'stroke-new-count', `${stroke.added.length} new break${stroke.added.length === 1 ? '' : 's'}`));
    card.append(head);

    const rows = el('ul', 'stroke-rows');
    stroke.rows.forEach(row => {
      const li = el('li', `stroke-row status-${row.status}`);
      li.append(el('span', 'layer-pos', `L${row.position}`));
      li.append(el('span', 'row-map',
        `folded ${SIDE_LABELS[row.foldedSide].toLowerCase()} → original (${row.ox}, ${row.oy}) ${SIDE_LABELS[row.origSide].toLowerCase()}`));
      const edgeText = row.status === 'empty'
        ? 'original side is the sheet outer edge — no bridge'
        : `${row.edgeKey} · real neighbour (${row.other[0]}, ${row.other[1]})`;
      li.append(el('span', 'row-edge', edgeText));
      li.append(el('span', `status-badge badge-${row.status}`, STATUS_LABELS[row.status]));
      rows.append(li);
    });
    card.append(rows);
    list.append(card);
  });
}

function render() {
  foldedGrid();
  renderGoal();
  renderOriginalPanel();
  layers();
  syncKnife();
  renderCutLog();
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
    render();
    return false;
  }
  render();
  return true;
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
  apply(() => advance(run, {type: 'fold', axis, seam, side}), () => `Folded along ${axis} = ${seam}.`);
});
read('punch-form').addEventListener('submit', event => {
  event.preventDefault();
  const [x, y] = selection;
  const depth = read('depth').valueAsNumber;
  apply(() => advance(run, {type: 'punch', x, y, depth}), () => `New holes at ${run.lastHits.join(' and ')} on the original sheet.`);
});
read('cut-form').addEventListener('submit', event => {
  event.preventDefault();
  if (!edgeSide) {
    message = 'Choose one of the four edges of a folded cell first.';
    render();
    return;
  }
  const [x, y] = selection;
  const side = edgeSide;
  const depth = read('cut-depth').valueAsNumber;
  originalView = 'inspect';
  const ok = apply(() => advance(run, {type: 'cut', x, y, side, depth}), () => {
    const stroke = run.cutLog.at(-1);
    const empty = stroke.rows.filter(row => row.status === 'empty').length;
    return `Stroke #${run.cutLog.length} at folded (${x}, ${y}) ${SIDE_LABELS[side].toLowerCase()} edge, depth ${depth}: ${stroke.added.length} new broken edge${stroke.added.length === 1 ? '' : 's'}${empty ? `; ${empty} layer${empty === 1 ? '' : 's'} reached an outer edge and cut no line` : ''}. Open the Cut map for the original-sheet pieces.`;
  });
  if (ok) {
    inspectId = run.cutLog.at(-1).rows[0].id;
    render();
  }
});
for (const button of read('edge-picker').querySelectorAll('.edge-choice')) {
  button.addEventListener('click', () => {
    edgeSide = button.dataset.side;
    paintFoldedSelection();
    syncKnife();
  });
}
read('view-pattern').addEventListener('click', () => {
  originalView = 'pattern';
  renderOriginalPanel();
});
read('view-inspect').addEventListener('click', () => {
  originalView = 'inspect';
  if (!inspectId && run.cutLog.length) inspectId = run.cutLog.at(-1).rows[0].id;
  renderOriginalPanel();
});
read('undo').addEventListener('click', () => apply(() => undo(level, run), () => 'Last action undone.'));
read('reset').addEventListener('click', () => {
  edgeSide = null;
  originalView = 'pattern';
  inspectId = null;
  apply(() => start(level), () => 'Fresh sheet.');
});
render();

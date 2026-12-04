// Lightweight DOM shim that loads the real browser entry (src/app.mjs) and drives the
// complete Two Ends knife workflow through its event handlers. The pure rule engine is
// covered by register.test.mjs and cut.test.mjs; this file guards the DOM wiring
// (element ids, rendering, forms, view switching, persistence calls) without a browser.
import assert from 'node:assert/strict';
import test from 'node:test';

class FakeClassList {
  constructor(el) { this.el = el; this.set = new Set(); }
  add(...names) { names.forEach(n => this.set.add(n)); this.el._syncClass(); }
  remove(...names) { names.forEach(n => this.set.delete(n)); this.el._syncClass(); }
  toggle(name, force) {
    const on = force === undefined ? !this.set.has(name) : !!force;
    if (on) this.set.add(name); else this.set.delete(name);
    this.el._syncClass();
    return on;
  }
  contains(name) { return this.set.has(name); }
}
class FakeNode {
  constructor(tag = 'div') {
    this.tagName = String(tag).toUpperCase();
    this.children = [];
    this.attributes = {};
    this.dataset = {};
    this.listeners = {};
    this.classList = new FakeClassList(this);
    this._classes = new Set();
    this._text = '';
    this.style = {setProperty(k, v) { this[k] = v; }};
    this.value = '';
    this.disabled = false;
  }
  _syncClass() { this._classes = new Set(this.classList.set); }
  get className() { return [...this._classes].join(' '); }
  set className(v) { this._classes = new Set(String(v).split(/\s+/).filter(Boolean)); this.classList.set = new Set(this._classes); }
  get textContent() {
    if (this._text) return this._text;
    return this.children.map(c => c.textContent).join('');
  }
  set textContent(v) { this._text = String(v); this.children = []; }
  get valueAsNumber() { const n = Number(this.value); return Number.isFinite(n) ? n : NaN; }
  setAttribute(k, v) { this.attributes[k] = String(v); if (k === 'class') this.className = v; }
  getAttribute(k) { return this.attributes[k] ?? null; }
  addEventListener(type, fn) { (this.listeners[type] ??= []).push(fn); }
  append(...nodes) { for (const n of nodes) this.appendChild(n); return nodes[nodes.length - 1]; }
  appendChild(node) { this.children.push(node); return node; }
  replaceChildren(...nodes) { this.children = nodes; }
  _walk(out = []) { for (const c of this.children) { out.push(c); c._walk?.(out); } return out; }
  querySelectorAll(selector) {
    const cls = selector.replace(/^\./, '');
    return this._walk().filter(n => n._classes?.has(cls));
  }
  emit(type, event = {}) { for (const fn of [...(this.listeners[type] ?? [])]) fn(event); }
  click(event = {}) { this.emit('click', {preventDefault() {}, stopPropagation() {}, key: 'Enter', ...event}); }
}

const registry = new Map();
const document = {
  getElementById(id) {
    if (!registry.has(id)) registry.set(id, new FakeNode('div'));
    return registry.get(id);
  },
  createElement(tag) { return new FakeNode(tag); },
  createTextNode(text) { const n = new FakeNode('#text'); n._text = text; return n; },
};
const storage = new Map();
const localStorage = {
  getItem: k => (storage.has(k) ? storage.get(k) : null),
  setItem: (k, v) => storage.set(k, String(v)),
  removeItem: k => storage.delete(k),
};
globalThis.document = document;
globalThis.localStorage = localStorage;

// Static edge-picker buttons present in index.html.
const picker = document.getElementById('edge-picker');
for (const side of ['top', 'right', 'bottom', 'left']) {
  const btn = document.createElement('button');
  btn.dataset.side = side;
  btn.className = 'edge-choice';
  picker.appendChild(btn);
}
for (const [id, v] of Object.entries({axis: 'x', seam: '3', side: 'low', depth: '1', 'cut-depth': '1'})) {
  document.getElementById(id).value = v;
}

await import('../src/app.mjs');

test('browser entry wires the full Two Ends knife workflow', () => {
  const $ = id => document.getElementById(id);
  const grid = $('folded');
  const tileAt = (x, y) => grid.querySelectorAll('.folded-cell').find(t => Number(t.dataset.x) === x && Number(t.dataset.y) === y);
  const handle = (tile, side) => tile.querySelectorAll('.edge-hit').find(h => h.dataset.side === side);
  const submitForm = id => $(id).emit('submit', {preventDefault() {}});
  const cutViaSheet = (x, y, side, depth) => {
    const tile = tileAt(x, y);
    assert.ok(tile, `folded tile (${x},${y}) exists`);
    tile.click();
    handle(tile, side).click({stopPropagation() {}});
    $('cut-depth').value = String(depth);
    submitForm('cut-form');
  };

  assert.equal(grid.querySelectorAll('.folded-cell').length, 24);
  assert.equal($('cut-log').querySelectorAll('.stroke-card').length, 0);
  assert.equal($('undo').disabled, true);

  cutViaSheet(0, 1, 'top', 1);
  cutViaSheet(0, 1, 'bottom', 1);
  cutViaSheet(5, 1, 'top', 1);
  cutViaSheet(5, 1, 'bottom', 1);
  assert.equal($('cut-log').querySelectorAll('.stroke-card').length, 4);

  $('seam').value = '3'; $('side').value = 'low';
  submitForm('fold-form');
  $('seam').value = '5'; $('side').value = 'high';
  submitForm('fold-form');
  assert.ok(tileAt(4, 1), 'folded (4,1) occupied after the two prescribed folds');
  assert.equal(Number(tileAt(4, 1).dataset.count), 4);

  cutViaSheet(4, 1, 'right', 1);
  assert.match($('feedback').textContent, /1 new broken edge/);
  assert.ok($('original').classList.contains('inspection-grid'));
  assert.match($('inspect-detail').textContent, /Original cell \(5, 1\)/);
  assert.match($('inspect-detail').textContent, /Connected piece — 1 cell/);
  assert.match($('inspect-detail').textContent, /Stroke #5/);
  assert.equal($('original').querySelectorAll('.inspect-cell').length, 24);
  assert.equal($('original').querySelectorAll('.edge-bar').length, 10); // 5 edges × 2 cells

  $('undo').click();
  assert.equal($('cut-log').querySelectorAll('.stroke-card').length, 4);
  assert.equal($('feedback').textContent, 'Last action undone.');
  assert.equal($('original').querySelectorAll('.edge-bar').length, 8); // 4 edges × 2 cells

  cutViaSheet(4, 1, 'right', 2);
  assert.match($('feedback').textContent, /2 new broken edges/);
  const t01 = $('original').querySelectorAll('.inspect-cell').find(t => t.dataset.id === '0,1');
  t01.click();
  assert.match($('inspect-detail').textContent, /Original cell \(0, 1\)/);
  assert.match($('inspect-detail').textContent, /v1:1/);

  $('undo').click();
  cutViaSheet(4, 1, 'right', 4);
  const depth4Card = $('cut-log').querySelectorAll('.stroke-card').at(-1);
  const badges = depth4Card.querySelectorAll('.status-badge').map(b => b.textContent);
  assert.equal(badges.length, 4);
  assert.equal(badges.filter(b => b === 'New break').length, 2);
  assert.equal(badges.filter(b => b === 'Already broken').length, 2);

  $('undo').click();
  cutViaSheet(4, 1, 'left', 2);
  assert.match($('feedback').textContent, /cut no line/);
  const leftCard = $('cut-log').querySelectorAll('.stroke-card').at(-1);
  assert.equal(leftCard.querySelectorAll('.badge-empty').length, 2);
  assert.match($('cut-count').textContent, /4 broken edges/);

  $('view-pattern').click();
  assert.ok(!$('original').classList.contains('inspection-grid'));
  const patternCells = $('original')._walk().filter(n => n._classes?.has('cell') && !n._classes.has('inspect-cell'));
  assert.equal(patternCells.length, 24);
  $('view-inspect').click();
  assert.ok($('original').classList.contains('inspection-grid'));

  const packet = JSON.parse(localStorage.getItem('paper-register/two-ends'));
  assert.equal(packet.actions.length, 7);
  assert.equal(packet.actions.at(-1).type, 'cut');
  assert.equal(packet.actions.at(-1).side, 'left');

  $('reset').click();
  assert.equal($('cut-log').querySelectorAll('.stroke-card').length, 0);
  assert.equal($('undo').disabled, true);
  assert.match($('goal').textContent, /0\/2 targets/);
});

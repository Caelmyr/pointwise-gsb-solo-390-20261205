// Minimal DOM stub smoke test: drives src/app.mjs through the full practice
// scenario without a browser. Not part of the unit suite; run directly.
import assert from 'node:assert/strict';

const elements = new Map();
function makeEl(tag) {
  const el = {
    tag, children: [], style: {setProperty(k, v) { this[k] = v; }}, dataset: {},
    classList: {add() {}, remove() {}, toggle() {}, contains: () => false},
    attributes: {}, listeners: {}, options: [],
    get valueAsNumber() { return Number(this.value); },
    get checked() { return Boolean(this._checked); },
    set checked(v) { this._checked = v; },
    setAttribute(k, v) { this.attributes[k] = v; },
    getAttribute(k) { return this.attributes[k]; },
    addEventListener(type, fn) { (this.listeners[type] ??= []).push(fn); },
    append(...kids) { this.children.push(...kids); },
    replaceChildren(...kids) { this.children = [...kids]; },
    querySelectorAll() { return []; },
    click() { for (const fn of this.listeners.click ?? []) fn({preventDefault() {}, stopPropagation() {}}); },
    submit() { for (const fn of this.listeners.submit ?? []) fn({preventDefault() {}, submitter: {value: 'color'}}); },
  };
  return el;
}
const ids = ['goal','folded','size','original','layers','selected','depth','feedback','undo','reset',
  'axis','seam','side','fold-form','punch-form','view-top','view-bottom','print-face','print-corner',
  'print-color','print-window','print-form','print-selected','export','reset-prints'];
const defaults = {axis: 'x', seam: 3, side: 'high', depth: 1, 'print-face': 'front', 'print-corner': 'nw', 'print-color': '#1f6f8b'};
for (const id of ids) {
  const el = makeEl('input');
  if (id in defaults) el.value = defaults[id];
  elements.set(id, el);
}
const cornerChips = ['nw','ne','sw','se'].map(c => ({
  dataset: {corner: c}, listeners: {}, attributes: {},
  setAttribute(k, v) { this.attributes[k] = v; },
  addEventListener(t, fn) { (this.listeners[t] ??= []).push(fn); },
}));
globalThis.document = {
  getElementById: id => elements.get(id),
  createElement: tag => makeEl(tag),
  querySelectorAll: selector => selector === '.corner-chip' ? cornerChips : [],
};
const storeMap = new Map();
globalThis.localStorage = {getItem: k => storeMap.get(k) ?? null, setItem: (k, v) => storeMap.set(k, v)};
globalThis.window = {setTimeout: (fn) => fn(), URL: {revokeObjectURL() {}}};

await import('../src/app.mjs');

const fire = (id, type, event = {}) => {
  const base = {preventDefault() {}, stopPropagation() {}};
  if (type === 'submit') base.submitter = {value: 'color'};
  for (const fn of elements.get(id).listeners[type] ?? []) fn({...base, ...event});
};
const setVal = (id, value) => { elements.get(id).value = value; };

// Fold x=3 raising the right (high) side, then y=2 raising the bottom.
setVal('axis', 'x'); setVal('seam', 3); setVal('side', 'high');
fire('fold-form', 'submit');
setVal('axis', 'y'); setVal('seam', 2); setVal('side', 'high');
fire('fold-form', 'submit');

const saved1 = JSON.parse(storeMap.get('paper-register/two-ends'));
assert.equal(saved1.actions.length, 2);
assert.equal(saved1.version, 'paper-register/2');

// Sight list should show the window then the blocking piece.
const sightItems = elements.get('layers').children;
assert.match(sightItems[0].children[1].textContent, /0, 3 · back · original NW/);
assert.match(sightItems[1].children[1].textContent, /5, 3 · front · original NE/);

// Switch to bottom view and southeast corner.
fire('view-bottom', 'click');
for (const chip of document.querySelectorAll('.corner-chip')) {
  if (chip.dataset.corner === 'se') for (const fn of chip.listeners.click ?? []) fn({});
}
const bottomItems = elements.get('layers').children;
assert.match(bottomItems[0].children[1].textContent, /0, 0 · back · original SE/);
assert.match(bottomItems[1].children[1].textContent, /5, 0 · front · original SW/);

// Punch top layer at the selected folded cell, then check top NW trace.
fire('view-top', 'click');
for (const chip of document.querySelectorAll('.corner-chip')) {
  if (chip.dataset.corner === 'nw') for (const fn of chip.listeners.click ?? []) fn({});
}
setVal('depth', 1);
fire('punch-form', 'submit');
const punched = elements.get('layers').children;
assert.match(punched[0].children[1].textContent, /hole/);
assert.match(punched[0].children[1].textContent, /0, 3/);
assert.match(punched[1].children[1].textContent, /window/);
assert.match(punched[2].children[1].textContent, /5, 0 · back · original NE/);

// Print edit persists into the same packet.
setVal('print-face', 'front'); setVal('print-corner', 'nw'); setVal('print-color', '#123456');
fire('print-form', 'submit');
const saved2 = JSON.parse(storeMap.get('paper-register/two-ends'));
assert.equal(saved2.plan.cells['0,3'].colors.front.nw, '#123456');

// Export runs on a stub 2D context and produces a PNG data URL.
const drawn = [];
globalThis.document.createElement = tag => {
  if (tag === 'canvas') {
    return {
      width: 0, height: 0,
      getContext: () => ({clearRect() {}, fillRect(...a) { drawn.push(a); }, strokeRect() {}}),
      toDataURL: () => 'data:image/png;base64,AAAA',
    };
  }
  return makeEl(tag);
};
fire('export', 'click');
assert.ok(drawn.length > 0, 'export painted opaque corner quadrants');

// Undo rewinds the punch but keeps the print plan.
fire('undo', 'click');
const saved3 = JSON.parse(storeMap.get('paper-register/two-ends'));
assert.equal(saved3.actions.length, 2);
assert.equal(saved3.plan.cells['0,3'].colors.front.nw, '#123456');

console.log('smoke ok');

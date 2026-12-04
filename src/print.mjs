import {cellKey, corners, faces, location} from './paper.mjs';

// A plan records, per original cell, a two-faced color sample for each small
// corner and which physical corners were cut open as see-through windows.
// Blank printing is simply a missing color; it never counts as a window.

export function createPlan() {
  return Object.freeze({cells: Object.freeze({})});
}

function inside(level, x, y) {
  return Number.isInteger(x) && Number.isInteger(y) &&
    x >= 0 && x < level.width && y >= 0 && y < level.height;
}

function clonePlan(plan) {
  const cells = {};
  for (const [id, mark] of Object.entries(plan.cells)) {
    cells[id] = {
      colors: {front: {...mark.colors.front}, back: {...mark.colors.back}},
      windows: new Set(mark.windows),
    };
  }
  return cells;
}

function freezePlan(cells) {
  const out = {};
  for (const [id, mark] of Object.entries(cells)) {
    out[id] = Object.freeze({
      colors: Object.freeze({
        front: Object.freeze({...mark.colors.front}),
        back: Object.freeze({...mark.colors.back}),
      }),
      windows: Object.freeze([...mark.windows].sort()),
    });
  }
  return Object.freeze({cells: Object.freeze(out)});
}

export function setColor(level, plan, x, y, face, corner, color) {
  if (!inside(level, x, y)) throw new Error('Choose a cell on the original sheet.');
  if (!faces.includes(face)) throw new Error('Choose front or back.');
  if (!corners.includes(corner)) throw new Error('Choose one of the four small corners.');
  if (color !== null && (typeof color !== 'string' || !/^#[0-9a-f]{6}$/i.test(color))) {
    throw new Error('Use a six-digit hex color or clear the print back to blank.');
  }
  const cells = clonePlan(plan);
  const id = cellKey(x, y);
  const mark = cells[id] ?? {colors: {front: {}, back: {}}, windows: new Set()};
  if (color === null) delete mark.colors[face][corner];
  else mark.colors[face][corner] = color.toLowerCase();
  cells[id] = mark;
  return freezePlan(cells);
}

export function setWindow(level, plan, x, y, corner, open) {
  if (!inside(level, x, y)) throw new Error('Choose a cell on the original sheet.');
  if (!corners.includes(corner)) throw new Error('Choose one of the four small corners.');
  const cells = clonePlan(plan);
  const id = cellKey(x, y);
  const mark = cells[id] ?? {colors: {front: {}, back: {}}, windows: new Set()};
  if (open) mark.windows.add(corner);
  else mark.windows.delete(corner);
  cells[id] = mark;
  return freezePlan(cells);
}

export function markAt(plan, id) {
  return plan.cells[id] ?? null;
}

export function colorAt(plan, id, face, corner) {
  return plan.cells[id]?.colors[face][corner] ?? null;
}

export function windowAt(plan, id, corner) {
  return plan.cells[id]?.windows.includes(corner) ?? false;
}

// Eight distinguishable inks for the practice sheet; each face of the four
// window cells gets its own pair so every required sight line reads uniquely.
const practiceInks = Object.freeze({
  '0,3': {front: '#1f6f8b', back: '#7fb2c4'},
  '5,0': {front: '#c1440e', back: '#e3a587'},
  '5,3': {front: '#3d7a3a', back: '#9cc184'},
  '0,0': {front: '#7a3d8f', back: '#c39bd3'},
});

export function practicePlan(level) {
  let plan = createPlan();
  const opens = [
    {x: 0, y: 3, corner: 'nw'},
    {x: 5, y: 0, corner: 'nw'},
    {x: 5, y: 3, corner: 'se'},
    {x: 0, y: 0, corner: 'se'},
  ];
  for (const {x, y, corner} of opens) {
    plan = setWindow(level, plan, x, y, corner, true);
  }
  for (const [id, pair] of Object.entries(practiceInks)) {
    const [x, y] = location(id);
    for (const corner of corners) {
      plan = setColor(level, plan, x, y, 'front', corner, pair.front);
      plan = setColor(level, plan, x, y, 'back', corner, pair.back);
    }
  }
  return plan;
}

export function validatePlan(level, plan) {
  if (!plan || typeof plan !== 'object' || typeof plan.cells !== 'object') {
    throw new Error('The saved print plan is missing.');
  }
  for (const [id, mark] of Object.entries(plan.cells)) {
    const [x, y] = location(id);
    if (!inside(level, x, y)) throw new Error(`Saved print ${id} is off the sheet.`);
    if (!mark || typeof mark.colors !== 'object') throw new Error(`Saved print ${id} has no color faces.`);
    for (const face of faces) {
      const sample = mark.colors[face];
      if (!sample || typeof sample !== 'object') throw new Error(`Saved print ${id} ${face} is invalid.`);
      for (const [corner, color] of Object.entries(sample)) {
        if (!corners.includes(corner) || !/^#[0-9a-f]{6}$/i.test(color)) {
          throw new Error(`Saved print ${id} ${face} ${corner} is invalid.`);
        }
      }
    }
    if (!Array.isArray(mark.windows) || mark.windows.some(corner => !corners.includes(corner))) {
      throw new Error(`Saved window list for ${id} is invalid.`);
    }
  }
}

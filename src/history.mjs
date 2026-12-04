import {createPaper} from './paper.mjs';
import {foldPaper} from './fold.mjs';
import {punch} from './punch.mjs';

export const maxActions = 96;

export function start(level) {
  return Object.freeze({paper: createPaper(level.width, level.height), actions: Object.freeze([]), holes: Object.freeze([]), lastHits: Object.freeze([])});
}

export function advance(run, action) {
  if (!action || run.actions.length >= maxActions) throw new Error('Invalid action or workbench history is full.');
  const {type} = action;
  if (type === 'fold') {
    const {axis,seam,side} = action;
    const paper = foldPaper(run.paper, axis, seam, side);
    const next = Object.freeze({type,axis,seam,side});
    return Object.freeze({...run, paper, actions: Object.freeze([...run.actions,next]), lastHits: Object.freeze([])});
  }
  if (type === 'punch') {
    const {x,y,depth} = action;
    const result = punch(run.paper, run.holes, {x,y,depth});
    const next = Object.freeze({type,x,y,depth});
    return Object.freeze({...run, holes: result.holes, actions: Object.freeze([...run.actions,next]), lastHits: result.added});
  }
  throw new Error('Unknown action.');
}

export function replay(level, actions) {
  if (!Array.isArray(actions) || actions.length > maxActions) throw new Error('Invalid paper history.');
  return actions.reduce(advance, start(level));
}

export function undo(level, run) {
  return replay(level, run.actions.slice(0, -1));
}

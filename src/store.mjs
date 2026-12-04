import {replay} from './history.mjs';
import {paperVersion} from './paper.mjs';

export const storageKey = 'paper-register/two-ends';

export function save(store, level, run) {
  store.setItem(storageKey, JSON.stringify({version: paperVersion, level: level.id, actions: run.actions}));
}

export function restore(store, level) {
  const raw = store.getItem(storageKey);
  if (raw === null) return null;
  const packet = JSON.parse(raw);
  if (packet?.version !== paperVersion || packet.level !== level.id) {
    throw new Error('This saved history belongs to a different paper or rule version.');
  }
  return replay(level, packet.actions);
}

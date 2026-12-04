export const level = Object.freeze({
  id: 'two-ends', name: 'Two Ends', width: 6, height: 4, targets: Object.freeze(['0,1', '5,1']),
});

export function evaluate(level, holes) {
  const actual = new Set(holes);
  const target = new Set(level.targets);
  const missing = [...target].filter(id => !actual.has(id));
  const extra = [...actual].filter(id => !target.has(id));
  const found = [...target].filter(id => actual.has(id));
  return {missing, extra, found, complete: !missing.length && !extra.length};
}

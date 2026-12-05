// The 6 × 4 demonstration sheet and its variants. The three reading goals are
// deliberately asymmetric (no rotation or reflection of the sheet maps the set
// onto itself) so the fold order and the faces really matter. The stamped cell
// 5,0 carries a seal that no fold line may border.

export const sheet = Object.freeze({width: 6, height: 4});

export const marks = Object.freeze({
  targets: Object.freeze([
    Object.freeze({id: '3,3', face: 'back'}),
    Object.freeze({id: '2,2', face: 'back'}),
    Object.freeze({id: '2,1', face: 'front'}),
  ]),
  stamped: '5,0',
});

const base = Object.freeze({...sheet, ...marks, maxFolds: 5, maxCells: 8, openFrom: 'top', preference: 'flips'});

export const scenarios = Object.freeze([
  Object.freeze({
    id: 'book-of-six',
    title: 'Book of six — the 6 × 4 sheet with the asymmetric marks',
    spec: base,
  }),
  Object.freeze({
    id: 'smaller-footprint',
    title: 'Smaller footprint — the packet may cover only 4 cells',
    spec: Object.freeze({...base, maxCells: 4}),
  }),
  Object.freeze({
    id: 'other-side',
    title: 'Other side — the booklet may only be opened from the bottom',
    spec: Object.freeze({...base, openFrom: 'bottom'}),
  }),
  Object.freeze({
    id: 'too-small',
    title: 'Too small — a 2-cell packet cannot serve the first goal',
    spec: Object.freeze({...base, maxCells: 2}),
  }),
  Object.freeze({
    id: 'one-axis',
    title: 'One axis — only vertical lines may be folded',
    spec: Object.freeze({...base, lines: Object.freeze({x: Object.freeze([1, 2, 3, 4, 5]), y: Object.freeze([])})}),
  }),
]);

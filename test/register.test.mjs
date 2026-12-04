import assert from 'node:assert/strict';
import test from 'node:test';
import {createPaper, stackAt, occupiedBounds, cellKey, location, paperVersion, identityCorners} from '../src/paper.mjs';
import {foldPaper} from '../src/fold.mjs';
import {punch} from '../src/punch.mjs';
import {advance, replay, start, undo, maxActions} from '../src/history.mjs';
import {evaluate, level} from '../src/goal.mjs';
import {save, restore, storageKey} from '../src/store.mjs';
import {createPlan, practicePlan, setColor, setWindow, colorAt, windowAt, validatePlan} from '../src/print.mjs';
import {inspectSight} from '../src/sight.mjs';
import {viewGrid} from '../src/viewgrid.mjs';
import {paintView} from '../src/export.mjs';

const paper = () => createPaper(level.width, level.height);
const firstFold = {type:'fold', axis:'x', seam:3, side:'low'};
const secondFold = {type:'fold', axis:'x', seam:5, side:'high'};
const topTwo = {type:'punch', x:4, y:1, depth:2};
const xMirror = {nw:'ne', ne:'nw', sw:'se', se:'sw'};
const yMirror = {nw:'sw', ne:'se', sw:'nw', se:'ne'};
const layers = stack => stack.map(({id,face,corners}) => [id,face,corners]);
const twoFolds = () => foldPaper(foldPaper(paper(),'x',3,'low'),'x',5,'high');
const practice = () => practicePlan(level);
const memory = () => {
  const values = new Map();
  return {getItem:key => values.get(key) ?? null, setItem:(key,value) => values.set(key,value)};
};
const foldXY = () => foldPaper(foldPaper(paper(),'x',3,'high'),'y',2,'high');
const foldYX = () => foldPaper(foldPaper(paper(),'y',2,'high'),'x',3,'high');

test('original cell identities are zero based and unique', () => {
  const source=paper();
  assert.equal(Object.keys(source.cells).length,24);
  assert.deepEqual(stackAt(source,5,3),[{id:'5,3', x:5, y:3, face:'front', corners:identityCorners}]);
});
test('a fresh paper reports all four occupied edges', () => {
  assert.deepEqual(occupiedBounds(paper()),{left:0,right:5,top:0,bottom:3});
});
test('paper dimensions require finite cells in the supported range', () => {
  for (const width of [0, 1, 2.5, 13, NaN]) assert.throws(() => createPaper(width, 5), /2 and 12/);
});
test('an outlying point does not invent a layer', () => {
  assert.deepEqual(stackAt(paper(),-1,3),[]);
});
test('signed folding coordinates round trip through cell keys', () => {
  assert.deepEqual(location(cellKey(-2,5)),[-2,5]);
});

test('a second fold reverses the moving stack before layering', () => {
  assert.deepEqual(layers(stackAt(twoFolds(),4,1)),[
    ['4,1','front',identityCorners],
    ['1,1','back',xMirror],
    ['0,1','front',identityCorners],
    ['5,1','back',xMirror],
  ]);
});
test('a fold keeps the receiving faces and original paper unchanged', () => {
  const source=paper();
  const curved=foldPaper(source,'x',3,'low');
  assert.deepEqual(layers(stackAt(curved,4,2)),[
    ['4,2','front',identityCorners],
    ['1,2','back',xMirror],
  ]);
  assert.deepEqual(layers(stackAt(source,1,2)),[['1,2','front',identityCorners]]);
});
test('horizontal folds move rows and keep exact columns', () => {
  const coated=foldPaper(paper(),'y',2,'high');
  assert.deepEqual(layers(stackAt(coated,3,0)),[
    ['3,0','front',identityCorners],
    ['3,3','back',yMirror],
  ]);
});
test('paper can overhang into a negative grid index', () => {
  const curved=foldPaper(paper(),'x',1,'high');
  assert.deepEqual(layers(stackAt(curved,-4,0)),[['5,0','back',xMirror]]);
  assert.deepEqual(occupiedBounds(curved),{left:-4,right:0,top:0,bottom:3});
});
test('an outer edge does not qualify as a crease', () => {
  assert.throws(() => foldPaper(paper(),'x',0,'high'), /both sides/);
});
test('three folds conserve the number and identity of material cells', () => {
  const final=foldPaper(twoFolds(),'y',2,'low');
  const finalIds=Object.values(final.cells).flat().map(layer=>layer.id).sort();
  assert.deepEqual(finalIds,Object.keys(paper().cells).sort());
});
test('two perpendicular folds exchange left-right and up-down together', () => {
  const stack = stackAt(foldXY(),0,0);
  const turned = stack.find(layer => layer.id === '5,3');
  assert.deepEqual(turned.corners, {nw:'se', ne:'sw', sw:'ne', se:'nw'});
  assert.equal(turned.face, 'front');
});

test('an existing hole still occupies a physical layer of press depth', () => {
  const outcome=punch(twoFolds(),['5,1'],topTwo);
  assert.deepEqual(outcome.hits,['5,1','0,1']);
  assert.deepEqual(outcome.added,['0,1']);
});
test('invalid depth cannot cut a partial stack', () => {
  const holes=['0,1'];
  assert.throws(() => punch(paper(),holes,{x:5,y:1,depth:2}),/only 1 layer/);
  assert.throws(() => punch(paper(),holes,{x:-1,y:1,depth:1}),/only 0 layers/);
  assert.deepEqual(holes,['0,1']);
});
test('the punch starts at the actual top layer', () => {
  assert.deepEqual(punch(twoFolds(),[],{x:4,y:1,depth:1}).holes,['5,1']);
});
test('a repeated fully punched strike is rejected', () => {
  assert.throws(() => punch(twoFolds(),['5,1','0,1'],topTwo),/already have a hole/);
});
test('a half layer cannot be pressed', () => {
  assert.throws(() => punch(twoFolds(),[],{x:4,y:1,depth:1.5}),/whole layer/);
});

test('undoing a punch leaves the folded stack available for a different depth', () => {
  const won= replay(level,[firstFold,secondFold,topTwo]);
  const retry=advance(undo(level,won),{...topTwo,depth:1});
  assert.equal(retry.actions.length,3);
  assert.deepEqual(retry.holes,['5,1']);
});
test('a punch followed by a fold retains original hole identities', () => {
  const run=replay(level,[{type:'punch',x:5,y:1,depth:1},firstFold]);
  assert.deepEqual(run.holes,['5,1']);
  assert.equal(stackAt(run.paper,5,1)[0].id,'5,1');
});
test('unknown events cannot enter the replay', () => {
  assert.throws(() => advance(start(level),{type:'rotate'}), /Unknown action/);
});
test('the command log retains a copy of the intended action', () => {
  const change={...firstFold};
  const run=advance(start(level),change);
  change.seam=2;
  assert.equal(run.actions[0].seam,3);
});
test('an excessive command history is rejected before replay', () => {
  assert.throws(() => replay(level,Array(maxActions+1).fill(firstFold)),/Invalid paper history/);
});

test('an extra hole defeats an otherwise complete target pattern', () => {
  const result=evaluate(level,['0,1','5,1','1,1']);
  assert.equal(result.complete,false);
  assert.deepEqual(result.extra,['1,1']);
});
test('target assessment recognizes the exact two hole pattern', () => {
  assert.equal(evaluate(level,['5,1','0,1']).complete,true);
});
test('the assessment reports which single target is missing', () => {
  assert.deepEqual(evaluate(level,['5,1']).missing,['0,1']);
});
test('duplicate observations of the same hole are counted once', () => {
  assert.deepEqual(evaluate(level,['5,1','5,1']).found,['5,1']);
});
test('a visually adjacent hole on another row is still extra', () => {
  assert.deepEqual(evaluate(level,['5,2']).extra,['5,2']);
});

test('the practice plan opens the four specified original corners', () => {
  const plan = practice();
  assert.equal(windowAt(plan,'0,3','nw'),true);
  assert.equal(windowAt(plan,'5,0','nw'),true);
  assert.equal(windowAt(plan,'5,3','se'),true);
  assert.equal(windowAt(plan,'0,0','se'),true);
  assert.equal(windowAt(plan,'0,3','ne'),false);
  assert.notEqual(colorAt(plan,'5,3','front','ne'),null);
  assert.notEqual(colorAt(plan,'5,3','back','ne'),colorAt(plan,'5,3','front','ne'));
});
test('a plan stores distinct front and back inks per corner', () => {
  let plan = setColor(level, createPlan(), 1, 1, 'front', 'nw', '#ABCDEF');
  assert.equal(colorAt(plan,'1,1','front','nw'),'#abcdef');
  assert.equal(colorAt(plan,'1,1','back','nw'),null);
  plan = setColor(level, plan, 1, 1, 'front', 'nw', null);
  assert.equal(colorAt(plan,'1,1','front','nw'),null);
  assert.throws(() => setColor(level, plan, 1, 1, 'front', 'nw', 'red'), /hex color/);
});
test('blank printing is opaque and never behaves as a window', () => {
  const plan = setWindow(level, createPlan(), 0, 0, 'nw', false);
  const sight = inspectSight(paper(), plan, [], 'top', 0, 0, 'nw');
  assert.equal(sight.empty,false);
  assert.equal(sight.blocked.kind,'blocked');
  assert.equal(sight.blocked.color,null);
  assert.deepEqual(sight.trace.map(t => t.kind),['blocked']);
});
test('windows are open from both faces', () => {
  let plan = setWindow(level, createPlan(), 0, 0, 'nw', true);
  const top = inspectSight(paper(), plan, [], 'top', 0, 0, 'nw');
  const bottom = inspectSight(paper(), plan, [], 'bottom', 0, 0, 'nw');
  assert.equal(top.empty,true);
  assert.equal(bottom.empty,true);
  assert.deepEqual(top.trace.map(t => t.kind),['window']);
});

test('x then y: top southwest crosses the 0,3 window to the front northeast of 5,3', () => {
  const sight = inspectSight(foldXY(), practice(), [], 'top', 0, 0, 'sw');
  assert.equal(sight.blocked.layer.id,'5,3');
  assert.equal(sight.blocked.face,'front');
  assert.equal(sight.blocked.originalCorner,'ne');
  assert.deepEqual(sight.trace.map(t => [t.kind, t.layer.id, t.originalCorner]),[
    ['window','0,3','nw'],
    ['blocked','5,3','ne'],
  ]);
});
test('x then y: bottom southeast crosses the 0,0 window to the front southwest of 5,0', () => {
  const sight = inspectSight(foldXY(), practice(), [], 'bottom', 0, 0, 'se');
  assert.equal(sight.blocked.layer.id,'5,0');
  assert.equal(sight.blocked.face,'front');
  assert.equal(sight.blocked.originalCorner,'sw');
  assert.deepEqual(sight.trace.map(t => [t.kind, t.layer.id]),[
    ['window','0,0'],
    ['blocked','5,0'],
  ]);
});
test('y then x: top northeast crosses the 5,0 window to the front southwest of 5,3', () => {
  const sight = inspectSight(foldYX(), practice(), [], 'top', 0, 0, 'ne');
  assert.equal(sight.blocked.layer.id,'5,3');
  assert.equal(sight.blocked.face,'front');
  assert.equal(sight.blocked.originalCorner,'sw');
  assert.deepEqual(sight.trace.map(t => [t.kind, t.layer.id, t.originalCorner]),[
    ['window','5,0','nw'],
    ['blocked','5,3','sw'],
  ]);
});
test('a whole-cell punch is skipped before the window and back ink is read from the top', () => {
  const curved = foldXY();
  const struck = punch(curved, [], {x:0, y:0, depth:1});
  assert.deepEqual(struck.added,['0,3']);
  const sight = inspectSight(curved, practice(), struck.holes, 'top', 0, 0, 'nw');
  assert.deepEqual(sight.trace.map(t => [t.kind, t.layer.id, t.originalCorner, t.face]),[
    ['hole','0,3','sw','back'],
    ['window','5,3','se','front'],
    ['blocked','5,0','ne','back'],
  ]);
  assert.equal(sight.blocked.color, colorAt(practice(),'5,0','back','ne'));
});
test('bottom view reads the opposite face without moving workbench coordinates', () => {
  const sight = inspectSight(foldXY(), practice(), [], 'bottom', 0, 0, 'nw');
  assert.equal(sight.blocked.layer.id,'0,0');
  assert.equal(sight.blocked.face,'back');
  assert.equal(sight.blocked.originalCorner,'nw');
});

test('top and bottom views share one workbench grid with per-corner colors', () => {
  const top = viewGrid(foldXY(), practice(), [], 'top');
  const bottom = viewGrid(foldXY(), practice(), [], 'bottom');
  assert.deepEqual(top.bounds, bottom.bounds);
  assert.equal(top.width, bottom.width);
  assert.equal(top.height, bottom.height);
  const cell = top.rows[0][0];
  assert.equal(cell.x, 0);
  assert.equal(cell.y, 0);
  assert.equal(cell.quadrants.sw, colorAt(practice(),'5,3','front','ne'));
  assert.equal(cell.quadrants.se, colorAt(practice(),'0,3','back','ne'));
  assert.equal(bottom.rows[0][0].x, 0);
  assert.equal(bottom.rows[0][0].y, 0);
  assert.equal(bottom.rows[0][0].quadrants.se, colorAt(practice(),'5,0','front','sw'));
});

test('the transparent picture only paints blocking colors and never the open backing', () => {
  const fills = [];
  const context = {
    clearRect() {},
    fillRect: (x, y, w, h) => fills.push([x, y, context.fillStyle]),
    strokeRect() {},
  };
  const grid = paintView(context, foldXY(), practice(), [], 'top', 64);
  const southwestInk = colorAt(practice(),'5,3','front','ne');
  assert.ok(fills.some(([x, y, color]) => x === 0 && y === 32 && color === southwestInk));
  assert.ok(!fills.some(([, , color]) => color === undefined || color === null));
  const northwest = viewGrid(foldXY(), practice(), [], 'top').rows[0][0].quadrants.nw;
  assert.equal(northwest, colorAt(practice(),'0,3','back','sw'));
  assert.equal(grid.bounds.left, 0);
  assert.equal(grid.bounds.top, 0);
});

test('restoring invalid punch depth rejects the entire saved history', () => {
  const store=memory();
  store.setItem(storageKey,JSON.stringify({level:level.id,version:paperVersion,actions:[firstFold,{type:'punch',x:4,y:1,depth:4}],plan:createPlan()}));
  assert.throws(() => restore(store,level),/only 2 layers/);
});
test('saved history reconstructs folds, holes and the print plan together', () => {
  const result=replay(level,[firstFold,secondFold,topTwo]);
  const store=memory();
  save(store,level,result,practice());
  const reopened=restore(store,level);
  assert.deepEqual(reopened.run,result);
  assert.deepEqual(reopened.plan,practice());
});
test('a different rules version cannot load as this puzzle', () => {
  const store=memory();
  store.setItem(storageKey,JSON.stringify({level:level.id,version:'other',actions:[],plan:createPlan()}));
  assert.throws(() => restore(store,level),/different paper/);
});
test('empty local storage returns no game', () => {
  assert.equal(restore(memory(),level),null);
});
test('stored state is not trusted as proof of holes', () => {
  const store=memory();
  store.setItem(storageKey,JSON.stringify({level:level.id,version:paperVersion,actions:[],holes:level.targets,plan:createPlan()}));
  assert.deepEqual(restore(store,level).run.holes,[]);
});
test('a malformed saved plan rejects the whole packet', () => {
  const store=memory();
  const bad={cells:{'1,1':{colors:{front:{nw:'red'},back:{}},windows:[]}}};
  store.setItem(storageKey,JSON.stringify({level:level.id,version:paperVersion,actions:[],plan:bad}));
  assert.throws(() => restore(store,level),/invalid/);
  assert.throws(() => validatePlan(level, bad), /invalid/);
});

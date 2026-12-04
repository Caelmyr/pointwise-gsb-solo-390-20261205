import assert from 'node:assert/strict';
import test from 'node:test';
import {createPaper, stackAt, occupiedBounds, cellKey, location, paperVersion} from '../src/paper.mjs';
import {foldPaper} from '../src/fold.mjs';
import {punch} from '../src/punch.mjs';
import {advance, replay, start, undo, maxActions} from '../src/history.mjs';
import {evaluate, level} from '../src/goal.mjs';
import {save, restore, storageKey} from '../src/store.mjs';

const paper = () => createPaper(level.width, level.height);
const firstFold = {type:'fold', axis:'x', seam:3, side:'low'};
const secondFold = {type:'fold', axis:'x', seam:5, side:'high'};
const topTwo = {type:'punch', x:4, y:1, depth:2};
const layers = stack => stack.map(({id,face}) => [id,face]);
const twoFolds = () => foldPaper(foldPaper(paper(),'x',3,'low'),'x',5,'high');
const memory = () => {
  const values = new Map();
  return {getItem:key => values.get(key) ?? null, setItem:(key,value) => values.set(key,value)};
};

test('original cell identities are zero based and unique', () => {
  const source=paper();
  assert.equal(Object.keys(source.cells).length,24);
  assert.deepEqual(stackAt(source,5,3),[{id:'5,3', x:5, y:3, face:'front'}]);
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
  assert.deepEqual(layers(stackAt(twoFolds(),4,1)),[['4,1','front'],['1,1','back'],['0,1','front'],['5,1','back']]);
});
test('a fold keeps the receiving faces and original paper unchanged', () => {
  const source=paper();
  const curved=foldPaper(source,'x',3,'low');
  assert.deepEqual(layers(stackAt(curved,4,2)),[['4,2','front'],['1,2','back']]);
  assert.deepEqual(layers(stackAt(source,1,2)),[['1,2','front']]);
});
test('horizontal folds move rows and keep exact columns', () => {
  const coated=foldPaper(paper(),'y',2,'high');
  assert.deepEqual(layers(stackAt(coated,3,0)),[['3,0','front'],['3,3','back']]);
});
test('paper can overhang into a negative grid index', () => {
  const curved=foldPaper(paper(),'x',1,'high');
  assert.deepEqual(layers(stackAt(curved,-4,0)),[['5,0','back']]);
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

test('restoring invalid punch depth rejects the entire saved history', () => {
  const store=memory();
  store.setItem(storageKey,JSON.stringify({level:level.id,version:paperVersion,actions:[firstFold,{type:'punch',x:4,y:1,depth:4}]}));
  assert.throws(() => restore(store,level),/only 2 layers/);
});
test('saved history reconstructs both fold order and hole identities', () => {
  const result=replay(level,[firstFold,secondFold,topTwo]);
  const store=memory();
  save(store,level,result);
  assert.deepEqual(restore(store,level),result);
});
test('a different rules version cannot load as this puzzle', () => {
  const store=memory();
  store.setItem(storageKey,JSON.stringify({level:level.id,version:'other',actions:[]}));
  assert.throws(() => restore(store,level),/different paper/);
});
test('empty local storage returns no game', () => {
  assert.equal(restore(memory(),level),null);
});
test('stored state is not trusted as proof of holes', () => {
  const store=memory();
  store.setItem(storageKey,JSON.stringify({level:level.id,version:paperVersion,actions:[],holes:level.targets}));
  assert.deepEqual(restore(store,level).holes,[]);
});

import assert from 'node:assert/strict';
import test from 'node:test';
import { acknowledgeSave, changesBetween, reconcile } from '../src/hooks/formChanges.ts';
import { pricingContext, setupUrl, suggestedPlan } from '../src/features/setup/tasks.ts';

test('a clean form accepts another admin’s saved rate', () => {
  const base = {rate:30, enabled:true};
  const latest = {...base, rate:47};
  const result = reconcile(base,base,latest);
  assert.deepEqual(result.form,latest);
  assert.deepEqual(changesBetween(latest,result.form),[]);
});

test('a refresh preserves local edits and flags conflicts without merging arrays by position', () => {
  const saved = {rate:30, active:false, rewards:{20:['book','movie']}};
  const mine = {...saved,active:true,rewards:{20:['book']}};
  const other = {...saved,rate:47,rewards:{20:['movie']}};
  const result = reconcile(saved,mine,other);
  assert.deepEqual(result.form,{...mine,rate:47});
  assert.deepEqual(result.conflicts,['rewards.20']);
  assert.deepEqual(changesBetween(other,result.form).map(c=>c.path),['active','rewards.20']);
  assert.deepEqual(reconcile(other,result.form,result.form).conflicts,[]);
});

test('capacity links preserve the destination and recommend the first sufficient plan', () => {
  assert.equal(suggestedPlan(1,1,0,false,false,1,5),'free');
  assert.equal(suggestedPlan(1,1,0,false,false,2,5),'plus');
  assert.equal(suggestedPlan(1,1,0,false,false,1,6),'plus');
  const context = (value:string) => pricingContext(new URLSearchParams('guild=42&task=reaction-roles&capacity='+value));
  assert.equal(context('2').get('capacity'),'2');
  assert.equal(context('20').has('capacity'),false);
  assert.equal(context('x').has('capacity'),false);
  assert.equal(setupUrl('42','event-horizon'),'/server/42/games?setup=1&section=event-horizon');
});

test('successful normalized save rebases only edits made during the request', () => {
  const base = { personalities: ['original'], enabled: false };
  const mine = { ...base, personalities: ['two\nlines'] };
  const latest = { ...base, personalities: ['two lines'] };
  const refreshed = reconcile(base, mine, latest);
  assert.deepEqual(refreshed.conflicts, ['personalities']);
  const saved = acknowledgeSave(mine, refreshed.form, refreshed.base);
  assert.deepEqual(saved, { form: latest, base: latest, conflicts: [] });
  assert.deepEqual(acknowledgeSave(mine, {...mine, enabled:true}, latest).form, {...latest, enabled:true});
  assert.deepEqual(reconcile(saved.base, {...latest, enabled:true}, latest).conflicts, []);
});

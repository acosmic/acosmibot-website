import test from 'node:test';
import assert from 'node:assert/strict';
import { pricingContext, recapSelection, setupUrl, suggestedPlan, taskFrom } from '../src/features/setup/tasks.ts';

test('server handoff accepts known tasks and routes creation to the right builders',()=>{
  for(const value of ['https://example.org','../billing','__proto__','constructor',null])assert.equal(taskFrom(value),undefined);
  assert.equal(setupUrl('42',taskFrom('reaction-roles')),'/server/42/reaction-roles/new?setup=1');
  assert.equal(setupUrl('42',taskFrom('embeds')),'/server/42/embeds/new?setup=1');
  assert.equal(setupUrl('42',taskFrom('leveling')),'/server/42/leveling?setup=1');
  assert.equal(setupUrl('42'),'/server/42/overview');
});
test('checkout return is scoped to the chosen server and known recap fields',()=>{
  const params=new URLSearchParams('guild=42&task=analytics&sections=members,channels,x,members&return=https://example.org');
  assert.equal(pricingContext(params,'42').toString(),'guild=42&task=analytics&sections=channels%2Cmembers');
  assert.equal(pricingContext(params,'99').size,0);
  assert.deepEqual(recapSelection(null),[]);
  params.set('guild','../admin');
  assert.equal(pricingContext(params).size,0);
});
test('free stays recommended until an actual limit or paid feature is selected',()=>{
  assert.equal(suggestedPlan(1,1,0,false,false),'free');
  assert.equal(suggestedPlan(5,25,1,true,false),'plus');
  assert.equal(suggestedPlan(1,1,0,true,false),'plus');
  assert.equal(suggestedPlan(1,1,2,false,false),'pro');
  assert.equal(suggestedPlan(0,0,0,false,true),'pro');
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { variableRanges, variableDeletion } from '../src/features/setup/templateVariables.ts';

const vars = ['{user}', '{server}', '{channel}', '{uses}'];
const back = 'deleteContentBackward';
const del = 'deleteContentForward';

test('only complete variables supported by a field are highlighted and atomic', () => {
  const text = '🙂 {user} {unknown} {ser';
  const ranges = variableRanges(text, vars);
  assert.deepEqual(ranges, [{ start: 3, end: 9 }]);
  assert.deepEqual(variableRanges(text, ['{username}']), []);
  assert.equal(variableDeletion(ranges, 3, 3, back), undefined);
  assert.equal(variableDeletion(ranges, 9, 9, del), undefined);
  assert.equal(variableDeletion(ranges, text.length, text.length, back), undefined);
  assert.equal(variableDeletion(ranges, 9, 9, 'insertText'), undefined);
});

test('backspace and forward delete choose one variable at a shared boundary', () => {
  const ranges = variableRanges('{user}{server}{uses}', vars);
  assert.deepEqual(variableDeletion(ranges, 6, 6, back), { start: 0, end: 6 });
  assert.deepEqual(variableDeletion(ranges, 6, 6, del), { start: 6, end: 14 });
  assert.deepEqual(variableDeletion(ranges, 10, 10, back), { start: 6, end: 14 });
  assert.deepEqual(variableDeletion(ranges, 10, 10, del), { start: 6, end: 14 });
});

test('partial selections expand only across the affected variables', () => {
  const ranges = variableRanges('ok {user} hi {uses}!', vars);
  assert.deepEqual(variableDeletion(ranges, 5, 15, back), { start: 3, end: 19 });
  assert.deepEqual(variableDeletion(ranges, 0, 6, del), { start: 0, end: 9 });
  assert.equal(variableDeletion(ranges, 9, 13, back), undefined);
  assert.equal(variableDeletion(ranges, 3, 9, del), undefined);
  assert.equal(variableDeletion(ranges, 0, 0, back), undefined);
});

test('line breaks and repeated placeholders preserve native caret offsets', () => {
  const text = 'first\n{streak_bonus}\n{streak_bonus}';
  const ranges = variableRanges(text, ['{streak_bonus}']);
  assert.deepEqual(variableDeletion(ranges, text.length, text.length, back), { start: 21, end: 35 });
  assert.equal(variableDeletion(ranges, 21, 21, back), undefined);
});

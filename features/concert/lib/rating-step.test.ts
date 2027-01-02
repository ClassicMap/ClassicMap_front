import assert from 'node:assert/strict';
import { test } from 'node:test';

import { ratingForKey, stepForAction, stepRating } from '@/features/concert/lib/rating-step';

test('0.5점씩 올리고 내리며 5점을 넘지 않는다', () => {
  assert.equal(stepRating(3, 1), 3.5);
  assert.equal(stepRating(3, -1), 2.5);
  assert.equal(stepRating(5, 1), 5);
});

test('아직 안 남겼으면 0.5점부터 시작하고, 남긴 별점은 0.5점 아래로 내려가지 않는다', () => {
  assert.equal(stepRating(0, 1), 0.5);
  assert.equal(stepRating(0, -1), 0);
  assert.equal(stepRating(0.5, -1), 0.5);
});

test('화살표는 한 칸, Home·End 는 양 끝', () => {
  assert.equal(ratingForKey(2, 'ArrowRight'), 2.5);
  assert.equal(ratingForKey(2, 'ArrowUp'), 2.5);
  assert.equal(ratingForKey(2, 'ArrowLeft'), 1.5);
  assert.equal(ratingForKey(2, 'ArrowDown'), 1.5);
  assert.equal(ratingForKey(2, 'Home'), 0.5);
  assert.equal(ratingForKey(2, 'End'), 5);
});

test('다른 글쇠는 건드리지 않는다', () => {
  assert.equal(ratingForKey(2, 'Tab'), null);
  assert.equal(ratingForKey(2, 'Enter'), null);
  assert.equal(ratingForKey(2, undefined), null);
});

test('스크린리더로 두 번 두드리기는 별점을 바꾸지 않는다', () => {
  assert.equal(stepForAction('increment'), 1);
  assert.equal(stepForAction('decrement'), -1);
  assert.equal(stepForAction('activate'), null);
});

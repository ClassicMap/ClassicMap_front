import assert from 'node:assert/strict';
import { test } from 'node:test';

import { shouldFetchOnScroll, shouldFetchToFill } from '@/lib/layout/next-page';

const idle = { hasNextPage: true, isFetching: false, isError: false };

test('첫 쪽이 화면을 다 못 채우면 스크롤 없이 이어 받는다', () => {
  // 1920×945 창의 작곡가 20명, 800×1280 태블릿의 작곡가 20명
  assert.equal(shouldFetchToFill({ viewport: 865, content: 789, offset: 0 }, idle), true);
  assert.equal(shouldFetchToFill({ viewport: 1152, content: 913, offset: 0 }, idle), true);
  // 딱 맞거나 소수점만큼 길어도 스크롤은 안 된다
  assert.equal(shouldFetchToFill({ viewport: 865, content: 865, offset: 0 }, idle), true);
  assert.equal(shouldFetchToFill({ viewport: 865, content: 865.4, offset: 0 }, idle), true);
});

test('화면을 채웠으면 스크롤할 때까지 기다린다', () => {
  // 1920×945 창의 연주자 30명
  assert.equal(shouldFetchToFill({ viewport: 865, content: 1033, offset: 0 }, idle), false);
});

test('맨 끝까지 내린 채로 쪽이 왔는데 내용이 늘지 않았으면 한 쪽 더 받는다', () => {
  assert.equal(shouldFetchToFill({ viewport: 865, content: 2000, offset: 1135 }, idle), true);
  assert.equal(shouldFetchToFill({ viewport: 865, content: 2000, offset: 900 }, idle), false);
});

test('받는 중이면 겹쳐 부르지 않고, 더 없으면 멈춘다', () => {
  const short = { viewport: 865, content: 789, offset: 0 };
  assert.equal(shouldFetchToFill(short, { ...idle, isFetching: true }), false);
  assert.equal(shouldFetchToFill(short, { ...idle, hasNextPage: false }), false);
  assert.equal(shouldFetchOnScroll(short, { ...idle, isFetching: true }), false);
  assert.equal(shouldFetchOnScroll(short, { ...idle, hasNextPage: false }), false);
});

test('실패한 뒤에는 저절로 다시 부르지 않고, 사람이 스크롤하면 부른다', () => {
  const short = { viewport: 865, content: 789, offset: 0 };
  assert.equal(shouldFetchToFill(short, { ...idle, isError: true }), false);
  assert.equal(shouldFetchOnScroll(short, { ...idle, isError: true }), true);
});

test('아직 안 잰 화면과 가려진 화면(높이 0)은 부르지 않는다', () => {
  assert.equal(shouldFetchToFill({ viewport: 0, content: 0, offset: 0 }, idle), false);
  assert.equal(shouldFetchToFill({ viewport: 865, content: 0, offset: 0 }, idle), false);
  assert.equal(shouldFetchToFill({ viewport: 0, content: 789, offset: 0 }, idle), false);
});

test('스크롤할 때는 끝에서 600px 안이면 미리 받는다', () => {
  assert.equal(shouldFetchOnScroll({ viewport: 800, content: 3000, offset: 1599 }, idle), false);
  assert.equal(shouldFetchOnScroll({ viewport: 800, content: 3000, offset: 1600 }, idle), true);
});

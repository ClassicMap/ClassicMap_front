/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import {
  getPinnedRecent,
  pinRecent,
  recentSignalIds,
  sameIds,
  subscribePinnedRecent,
} from '@/lib/data/home-recommendation-recent';

const DAY = 86_400_000;

describe('홈 추천 키의 최근 본 작품', () => {
  test('최근 7일 안에 본 것만 본 순서대로 싣는다', () => {
    const now = 100 * DAY;
    const items = [
      { pieceId: 3, viewedAt: now - 1000 },
      { pieceId: 1, viewedAt: now - 7 * DAY },
      { pieceId: 2, viewedAt: now - 8 * DAY },
    ];
    assert.deepEqual(recentSignalIds(items, now), [3, 1]);
    assert.deepEqual(recentSignalIds(undefined, now), []);
  });

  test('순서까지 같아야 같은 목록이다', () => {
    assert.ok(sameIds([1, 2], [1, 2]));
    assert.ok(!sameIds([1, 2], [2, 1]));
    assert.ok(!sameIds(null, []));
    assert.ok(sameIds(null, null));
  });

  test('한 번 정하면 같은 목록으로는 알리지 않고, 다른 목록일 때만 바꾼다', () => {
    let calls = 0;
    const unsubscribe = subscribePinnedRecent(() => calls++);
    assert.equal(getPinnedRecent(), null);

    assert.equal(pinRecent([5, 4]), true);
    assert.deepEqual(getPinnedRecent(), [5, 4]);
    assert.equal(calls, 1);

    // 작품을 보고 와도 다시 정하지 않으면 그대로다. 새로고침에서 같은 목록이면 알리지 않는다
    assert.equal(pinRecent([5, 4]), false);
    assert.equal(calls, 1);

    assert.equal(pinRecent([6, 5, 4]), true);
    assert.deepEqual(getPinnedRecent(), [6, 5, 4]);
    assert.equal(calls, 2);

    unsubscribe();
    pinRecent([7]);
    assert.equal(calls, 2);
  });
});

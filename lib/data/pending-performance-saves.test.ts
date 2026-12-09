/// <reference types="node" />
import assert from 'node:assert/strict';
import { beforeEach, describe, test } from 'node:test';

import type { FavoritePerformanceItem } from '@/lib/api/client';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  MAX_PENDING_AGE_MS,
  MAX_SEND_ATTEMPTS,
  PENDING_PERFORMANCE_SAVES_KEY,
  type PerformanceSaveTarget,
  RejectedSaveError,
  STALE_SEND_MS,
  applyPerformanceSaved,
  enqueuePerformanceSave,
  flushPendingPerformanceSaves,
  isFinalSaveStatus,
  pendingPerformanceSavesFor,
  resetPendingPerformanceSavesForTest,
} from '@/lib/data/pending-performance-saves';

type Call = { pieceId: number; sourceId: number; saved: boolean };

/** 작품 7 의 원본 70, 작품 8 의 원본 80. 같은 작품의 다른 원본은 A7 */
const P7 = { pieceId: 7, sourceId: 70 };
const P8 = { pieceId: 8, sourceId: 80 };
const A7 = { pieceId: 7, sourceId: 71 };

function recorder(fail = false) {
  const calls: Call[] = [];
  const send = async (target: PerformanceSaveTarget, saved: boolean) => {
    calls.push({ ...target, saved });
    if (fail) throw new Error('offline');
  };
  return { calls, send };
}

async function stored(): Promise<unknown[]> {
  const raw = await AsyncStorage.getItem(PENDING_PERFORMANCE_SAVES_KEY);
  return raw ? (JSON.parse(raw) as unknown[]) : [];
}

beforeEach(async () => {
  resetPendingPerformanceSavesForTest();
  await AsyncStorage.removeItem(PENDING_PERFORMANCE_SAVES_KEY);
});

describe('하트 대기열', () => {
  test('같은 연주를 연달아 누르면 마지막 것만 남고, 같은 작품의 다른 원본은 따로 남는다', async () => {
    await enqueuePerformanceSave('u1', P7, true);
    await enqueuePerformanceSave('u1', P7, false);
    await enqueuePerformanceSave('u1', P8, true);
    await enqueuePerformanceSave('u1', A7, true);
    const pending = await pendingPerformanceSavesFor('u1');
    assert.deepEqual(
      [...pending.entries()],
      [
        ['7:70', false],
        ['8:80', true],
        ['7:71', true],
      ]
    );
    assert.equal((await stored()).length, 3);
  });

  test('원본이 없는 옛 형식 항목은 읽지 않는다', async () => {
    await AsyncStorage.setItem(
      PENDING_PERFORMANCE_SAVES_KEY,
      JSON.stringify([
        { userId: 'u1', pieceId: 7, saved: true, seq: 1, createdAt: Date.now(), attempts: 0 },
      ])
    );
    const { calls, send } = recorder();
    await flushPendingPerformanceSaves('u1', send);
    assert.deepEqual(calls, []);
  });

  test('보내서 끝나면 지운다', async () => {
    await enqueuePerformanceSave('u1', P7, true);
    const { calls, send } = recorder();
    const result = await flushPendingPerformanceSaves('u1', send);
    assert.deepEqual(calls, [{ ...P7, saved: true }]);
    assert.equal(result.sent.length, 1);
    assert.equal((await stored()).length, 0);
  });

  test('실패하면 남겨 두었다가 다음에 다시 보낸다', async () => {
    await enqueuePerformanceSave('u1', P7, true);
    await flushPendingPerformanceSaves('u1', recorder(true).send);
    assert.equal((await stored()).length, 1);
    const { calls, send } = recorder();
    await flushPendingPerformanceSaves('u1', send);
    assert.deepEqual(calls, [{ ...P7, saved: true }]);
    assert.equal((await stored()).length, 0);
  });

  test('앱을 다시 켜도(메모리를 비워도) 기기에 적힌 것을 보낸다', async () => {
    await enqueuePerformanceSave('u1', P7, false);
    resetPendingPerformanceSavesForTest();
    const { calls, send } = recorder();
    await flushPendingPerformanceSaves('u1', send);
    assert.deepEqual(calls, [{ ...P7, saved: false }]);
  });

  test('다른 사람이 로그인해 있으면 보내지 않고 버린다', async () => {
    await enqueuePerformanceSave('u1', P7, true);
    const { calls, send } = recorder();
    const result = await flushPendingPerformanceSaves('u2', send);
    assert.deepEqual(calls, []);
    assert.equal(result.dropped.length, 1);
    assert.equal((await stored()).length, 0);
  });

  test('보내는 사이에 다시 누른 것은 늦게 끝난 옛 요청이 지우지 않는다', async () => {
    await enqueuePerformanceSave('u1', P7, true);
    let release: () => void = () => undefined;
    const slow = (_target: PerformanceSaveTarget, _saved: boolean) =>
      new Promise<void>((resolve) => {
        release = resolve;
      });
    const flushing = flushPendingPerformanceSaves('u1', slow);
    for (let i = 0; i < 5; i += 1) await new Promise((resolve) => setImmediate(resolve));
    await enqueuePerformanceSave('u1', P7, false);
    release();
    await flushing;
    const pending = await pendingPerformanceSavesFor('u1');
    assert.deepEqual([...pending.entries()], [['7:70', false]]);
  });

  test('보내는 중인 것은 멈춘 것으로 볼 때까지 다시 보내지 않는다', async () => {
    const start = Date.now();
    await enqueuePerformanceSave('u1', P7, true, start);
    const never = () => new Promise<void>(() => undefined);
    void flushPendingPerformanceSaves('u1', never, start);
    for (let i = 0; i < 5; i += 1) await new Promise((resolve) => setImmediate(resolve));
    const soon = recorder();
    await flushPendingPerformanceSaves('u1', soon.send, start + 1_000);
    assert.deepEqual(soon.calls, []);
    const later = recorder();
    await flushPendingPerformanceSaves('u1', later.send, start + STALE_SEND_MS);
    assert.deepEqual(later.calls, [{ ...P7, saved: true }]);
  });

  test('서버가 받지 않으면(400·401·404) 다시 보내지 않고 바로 버린다', async () => {
    await enqueuePerformanceSave('u1', P7, true);
    await enqueuePerformanceSave('u1', P8, true);
    const calls: Call[] = [];
    const send = async (target: PerformanceSaveTarget, saved: boolean) => {
      calls.push({ ...target, saved });
      if (target.pieceId === 7) throw new RejectedSaveError(404);
      throw new Error('offline');
    };
    const result = await flushPendingPerformanceSaves('u1', send);
    assert.deepEqual(
      result.rejected.map((entry) => entry.pieceId),
      [7]
    );
    assert.equal(result.sent.length, 0);
    // 네트워크 오류인 8 만 남아 다음에 다시 보낸다
    const again = recorder();
    await flushPendingPerformanceSaves('u1', again.send);
    assert.deepEqual(again.calls, [{ ...P8, saved: true }]);
    assert.equal((await stored()).length, 0);
  });

  test('다시 보내지 않는 상태 코드는 400·401·404 뿐이다', () => {
    assert.deepEqual([400, 401, 404].map(isFinalSaveStatus), [true, true, true]);
    assert.deepEqual([403, 408, 429, 500, 502, 503].map(isFinalSaveStatus), [
      false,
      false,
      false,
      false,
      false,
      false,
    ]);
  });

  test('너무 많이 실패했거나 너무 오래된 것은 버린다', async () => {
    const start = Date.now();
    await enqueuePerformanceSave('u1', P7, true, start);
    for (let i = 0; i < MAX_SEND_ATTEMPTS; i += 1) {
      await flushPendingPerformanceSaves('u1', recorder(true).send, start);
    }
    const last = recorder();
    const result = await flushPendingPerformanceSaves('u1', last.send, start);
    assert.deepEqual(last.calls, []);
    assert.equal(result.dropped.length, 1);

    await enqueuePerformanceSave('u1', P8, true, start);
    const old = recorder();
    const aged = await flushPendingPerformanceSaves('u1', old.send, start + MAX_PENDING_AGE_MS + 1);
    assert.deepEqual(old.calls, []);
    assert.equal(aged.dropped.length, 1);
  });
});

describe('담은 연주 캐시 반영', () => {
  const item = (target: PerformanceSaveTarget): FavoritePerformanceItem => ({
    ...target,
    pieceTitle: '곡',
    composerId: 1,
    composerName: '작곡가',
    available: true,
    createdAt: '2026-12-09 00:00:00',
  });

  test('담으면 앞에 넣고 빼면 지운다. 같은 작품의 다른 원본은 건드리지 않는다', () => {
    const other = [item(A7)];
    const added = applyPerformanceSaved(other, P7, true, () => item(P7));
    assert.deepEqual(
      added?.map((entry) => entry.sourceId),
      [70, 71]
    );
    const removed = applyPerformanceSaved(added, P7, false, () => item(P7));
    assert.deepEqual(
      removed?.map((entry) => entry.sourceId),
      [71]
    );
  });

  test('이미 그 상태면 같은 목록을 그대로 돌려준다', () => {
    const empty: FavoritePerformanceItem[] = [];
    const added = applyPerformanceSaved(empty, P7, true, () => item(P7));
    assert.equal(
      applyPerformanceSaved(added, P7, true, () => item(P7)),
      added
    );
    assert.equal(
      applyPerformanceSaved(empty, P7, false, () => item(P7)),
      empty
    );
    assert.equal(
      applyPerformanceSaved(undefined, P7, true, () => item(P7)),
      undefined
    );
  });
});

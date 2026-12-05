/// <reference types="node" />
import assert from 'node:assert/strict';
import { beforeEach, describe, test } from 'node:test';

import type { FavoriteGroups, FavoritePieceItem } from '@/lib/api/client';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  MAX_PENDING_AGE_MS,
  MAX_SEND_ATTEMPTS,
  PENDING_PIECE_SAVES_KEY,
  STALE_SEND_MS,
  applyPieceSaved,
  enqueuePieceSave,
  flushPendingPieceSaves,
  pendingPieceSavesFor,
  resetPendingPieceSavesForTest,
} from '@/lib/data/pending-piece-saves';

type Call = { pieceId: number; saved: boolean };

function recorder(fail = false) {
  const calls: Call[] = [];
  const send = async (pieceId: number, saved: boolean) => {
    calls.push({ pieceId, saved });
    if (fail) throw new Error('offline');
  };
  return { calls, send };
}

async function stored(): Promise<unknown[]> {
  const raw = await AsyncStorage.getItem(PENDING_PIECE_SAVES_KEY);
  return raw ? (JSON.parse(raw) as unknown[]) : [];
}

beforeEach(async () => {
  resetPendingPieceSavesForTest();
  await AsyncStorage.removeItem(PENDING_PIECE_SAVES_KEY);
});

describe('하트 대기열', () => {
  test('같은 작품을 연달아 누르면 마지막 것만 남는다', async () => {
    await enqueuePieceSave('u1', 7, true);
    await enqueuePieceSave('u1', 7, false);
    await enqueuePieceSave('u1', 8, true);
    const pending = await pendingPieceSavesFor('u1');
    assert.deepEqual(
      [...pending.entries()],
      [
        [7, false],
        [8, true],
      ]
    );
    assert.equal((await stored()).length, 2);
  });

  test('보내서 끝나면 지운다', async () => {
    await enqueuePieceSave('u1', 7, true);
    const { calls, send } = recorder();
    const result = await flushPendingPieceSaves('u1', send);
    assert.deepEqual(calls, [{ pieceId: 7, saved: true }]);
    assert.equal(result.sent.length, 1);
    assert.equal((await stored()).length, 0);
  });

  test('실패하면 남겨 두었다가 다음에 다시 보낸다', async () => {
    await enqueuePieceSave('u1', 7, true);
    await flushPendingPieceSaves('u1', recorder(true).send);
    assert.equal((await stored()).length, 1);
    const { calls, send } = recorder();
    await flushPendingPieceSaves('u1', send);
    assert.deepEqual(calls, [{ pieceId: 7, saved: true }]);
    assert.equal((await stored()).length, 0);
  });

  test('앱을 다시 켜도(메모리를 비워도) 기기에 적힌 것을 보낸다', async () => {
    await enqueuePieceSave('u1', 7, false);
    resetPendingPieceSavesForTest();
    const { calls, send } = recorder();
    await flushPendingPieceSaves('u1', send);
    assert.deepEqual(calls, [{ pieceId: 7, saved: false }]);
  });

  test('다른 사람이 로그인해 있으면 보내지 않고 버린다', async () => {
    await enqueuePieceSave('u1', 7, true);
    const { calls, send } = recorder();
    const result = await flushPendingPieceSaves('u2', send);
    assert.deepEqual(calls, []);
    assert.equal(result.dropped.length, 1);
    assert.equal((await stored()).length, 0);
  });

  test('보내는 사이에 다시 누른 것은 늦게 끝난 옛 요청이 지우지 않는다', async () => {
    await enqueuePieceSave('u1', 7, true);
    let release: () => void = () => undefined;
    const slow = (_pieceId: number, _saved: boolean) =>
      new Promise<void>((resolve) => {
        release = resolve;
      });
    const flushing = flushPendingPieceSaves('u1', slow);
    for (let i = 0; i < 5; i += 1) await new Promise((resolve) => setImmediate(resolve));
    await enqueuePieceSave('u1', 7, false);
    release();
    await flushing;
    const pending = await pendingPieceSavesFor('u1');
    assert.deepEqual([...pending.entries()], [[7, false]]);
  });

  test('보내는 중인 것은 멈춘 것으로 볼 때까지 다시 보내지 않는다', async () => {
    const start = Date.now();
    await enqueuePieceSave('u1', 7, true, start);
    const never = () => new Promise<void>(() => undefined);
    void flushPendingPieceSaves('u1', never, start);
    for (let i = 0; i < 5; i += 1) await new Promise((resolve) => setImmediate(resolve));
    const soon = recorder();
    await flushPendingPieceSaves('u1', soon.send, start + 1_000);
    assert.deepEqual(soon.calls, []);
    const later = recorder();
    await flushPendingPieceSaves('u1', later.send, start + STALE_SEND_MS);
    assert.deepEqual(later.calls, [{ pieceId: 7, saved: true }]);
  });

  test('너무 많이 실패했거나 너무 오래된 것은 버린다', async () => {
    const start = Date.now();
    await enqueuePieceSave('u1', 7, true, start);
    for (let i = 0; i < MAX_SEND_ATTEMPTS; i += 1) {
      await flushPendingPieceSaves('u1', recorder(true).send, start);
    }
    const last = recorder();
    const result = await flushPendingPieceSaves('u1', last.send, start);
    assert.deepEqual(last.calls, []);
    assert.equal(result.dropped.length, 1);

    await enqueuePieceSave('u1', 8, true, start);
    const old = recorder();
    const aged = await flushPendingPieceSaves('u1', old.send, start + MAX_PENDING_AGE_MS + 1);
    assert.deepEqual(old.calls, []);
    assert.equal(aged.dropped.length, 1);
  });
});

describe('레퍼토리 캐시 반영', () => {
  const groups: FavoriteGroups = {
    concerts: [],
    artists: [],
    composers: [],
    pieces: [],
  };
  const item = (pieceId: number): FavoritePieceItem => ({
    pieceId,
    title: '곡',
    composerId: 1,
    composerName: '작곡가',
    createdAt: '2026-12-05T00:00:00.000Z',
  });

  test('담으면 앞에 넣고 빼면 지운다', () => {
    const added = applyPieceSaved(groups, 7, true, () => item(7));
    assert.deepEqual(
      added?.pieces.map((piece) => piece.pieceId),
      [7]
    );
    const removed = applyPieceSaved(added, 7, false, () => item(7));
    assert.deepEqual(removed?.pieces, []);
  });

  test('이미 그 상태면 같은 묶음을 그대로 돌려준다', () => {
    const added = applyPieceSaved(groups, 7, true, () => item(7));
    assert.equal(
      applyPieceSaved(added, 7, true, () => item(7)),
      added
    );
    assert.equal(
      applyPieceSaved(groups, 7, false, () => item(7)),
      groups
    );
    assert.equal(
      applyPieceSaved(undefined, 7, true, () => item(7)),
      undefined
    );
  });
});

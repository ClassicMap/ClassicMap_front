/// <reference types="node" />
import assert from 'node:assert/strict';
import { afterEach, describe, test } from 'node:test';

import { ApiNoAnswerError, fetchAnswer } from '@/lib/api/answer-retry';

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

const URL_ = 'http://test.local/api/sectors/1/comparison-performances';
const WAITS = { firstMs: 20, secondMs: 40 };

type Answer = (init: RequestInit | undefined) => Promise<Response>;

/** 끊을 때까지 답하지 않는 요청 */
const silent: Answer = (init) =>
  new Promise((_, reject) => {
    init?.signal?.addEventListener('abort', () =>
      reject(new DOMException('The operation was aborted.', 'AbortError'))
    );
  });
const ok: Answer = async () => new Response('[1]', { status: 200 });

/** 차례로 답하게 하고, 받은 요청을 돌려준다 */
function answers(...list: Answer[]): (RequestInit | undefined)[] {
  const seen: (RequestInit | undefined)[] = [];
  globalThis.fetch = (_input, init) => {
    const answer = list[seen.length];
    seen.push(init);
    return answer ? answer(init) : Promise.reject(new Error('부르지 않아야 할 요청'));
  };
  return seen;
}

describe('fetchAnswer', () => {
  test('제때 답하면 한 번만 묻는다', async () => {
    const seen = answers(ok);
    const response = await fetchAnswer(URL_, {}, WAITS);
    assert.deepEqual(await response.json(), [1]);
    assert.equal(seen.length, 1);
  });

  test('첫 답이 늦으면 그 요청을 끊고 다시 묻는다', async () => {
    const seen = answers(silent, ok);
    const headers = { Authorization: 'Bearer x' };
    const response = await fetchAnswer(URL_, { headers }, WAITS);
    assert.equal(response.status, 200);
    assert.equal(seen.length, 2);
    assert.equal(seen[0]?.signal?.aborted, true);
    assert.equal(seen[1]?.signal?.aborted, false);
    assert.equal(seen[1]?.headers, headers);
  });

  test('연결이 끊겨도 다시 묻는다', async () => {
    const seen = answers(() => Promise.reject(new TypeError('Failed to fetch')), ok);
    assert.equal((await fetchAnswer(URL_, {}, WAITS)).status, 200);
    assert.equal(seen.length, 2);
  });

  test('두 번째도 답이 없으면 오류를 던지고 더 묻지 않는다', async () => {
    const seen = answers(silent, silent);
    await assert.rejects(fetchAnswer(URL_, {}, WAITS), ApiNoAnswerError);
    assert.equal(seen.length, 2);
  });

  test('서버가 실패라고 답하면 그 답을 그대로 준다', async () => {
    const seen = answers(async () => new Response(null, { status: 502 }));
    assert.equal((await fetchAnswer(URL_, {}, WAITS)).status, 502);
    assert.equal(seen.length, 1);
  });

  test('답이 오기 시작한 뒤에는 끊지 않는다', async () => {
    const seen = answers(async () => new Response('[2]'));
    const response = await fetchAnswer(URL_, {}, WAITS);
    await new Promise((resolve) => setTimeout(resolve, WAITS.firstMs * 2));
    assert.equal(seen[0]?.signal?.aborted, false);
    assert.deepEqual(await response.json(), [2]);
  });

  test('쓰기 요청은 끊지도 다시 보내지도 않는다', async () => {
    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE', 'post']) {
      const options = { method, body: '{}' };
      const seen = answers(async () => {
        await new Promise((resolve) => setTimeout(resolve, WAITS.firstMs * 2));
        throw new TypeError('Failed to fetch');
      });
      await assert.rejects(fetchAnswer(URL_, options, WAITS), TypeError);
      assert.deepEqual(seen, [options]);
    }
  });

  test('부른 쪽이 그만두면 다시 묻지 않는다', async () => {
    const seen = answers(silent, ok);
    const caller = new AbortController();
    const asked = fetchAnswer(URL_, { signal: caller.signal }, WAITS);
    caller.abort();
    await assert.rejects(asked, { name: 'AbortError' });
    assert.equal(seen.length, 1);
  });
});

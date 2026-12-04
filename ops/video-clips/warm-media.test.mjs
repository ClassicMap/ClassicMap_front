import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import test from 'node:test';

import { classifyCacheStatus, parseArgs, warmOne } from './warm-media.mjs';

test('cf-cache-status 는 HIT·다시·실패로 나눈다', () => {
  assert.equal(classifyCacheStatus('HIT'), 'hit');
  assert.equal(classifyCacheStatus('MISS'), 'retry');
  assert.equal(classifyCacheStatus('EXPIRED'), 'retry');
  assert.equal(classifyCacheStatus('DYNAMIC'), 'fail');
  assert.equal(classifyCacheStatus('BYPASS'), 'fail');
  assert.equal(classifyCacheStatus(null), 'fail');
});

// 앞의 요청 몇 번은 MISS, 그 뒤로 HIT 를 주는 가짜 Cloudflare
async function withFakeEdge(statuses, body, run) {
  const seen = [];
  const server = createServer((request, response) => {
    const status = statuses[Math.min(seen.length, statuses.length - 1)];
    seen.push({ range: request.headers.range ?? null, status });
    const headers = status ? { 'cf-cache-status': status } : {};
    const range = request.headers.range?.match(/^bytes=(\d+)-(\d+)$/);
    if (range) {
      const start = Number(range[1]);
      const end = Number(range[2]);
      response.writeHead(206, {
        ...headers,
        'Content-Range': `bytes ${start}-${end}/${body.length}`,
      });
      response.end(body.subarray(start, end + 1));
      return;
    }
    response.writeHead(200, headers);
    response.end(body);
  });
  await new Promise((resolvePromise) => server.listen(0, '127.0.0.1', resolvePromise));
  try {
    await run(`http://127.0.0.1:${server.address().port}/media/x.mp4`, seen);
  } finally {
    await new Promise((resolvePromise) => server.close(resolvePromise));
  }
}

const body = Buffer.from('전곡 파일 바이트'.repeat(100));
const record = (publicUrl, overrides = {}) => ({
  fileSize: body.length,
  publicUrl,
  sha256: createHash('sha256').update(body).digest('hex'),
  ...overrides,
});
const fast = { intervalMs: 1, sleep: async () => undefined };

test('MISS 면 다시 받고 HIT 와 중간 Range HIT 를 보면 warmedAt 을 돌려준다', async () => {
  await withFakeEdge(['MISS', 'HIT', 'HIT'], body, async (url, seen) => {
    const result = await warmOne(record(url), fast);
    assert.match(result.warmedAt, /^\d{4}-\d{2}-\d{2}T/);
    assert.deepEqual(
      seen.map((entry) => entry.status),
      ['MISS', 'HIT', 'HIT']
    );
    assert.equal(seen[0].range, null);
    assert.match(seen[2].range, /^bytes=\d+-\d+$/);
  });
});

test('캐시되지 않는 응답이나 크기·해시가 다르면 바로 실패한다', async () => {
  await withFakeEdge(['DYNAMIC'], body, async (url) => {
    await assert.rejects(() => warmOne(record(url), fast), /캐시되지 않는/);
  });
  await withFakeEdge([null], body, async (url) => {
    await assert.rejects(() => warmOne(record(url), fast), /캐시되지 않는/);
  });
  await withFakeEdge(['HIT'], body, async (url) => {
    await assert.rejects(() => warmOne(record(url, { fileSize: 1 }), fast), /받은 크기/);
    await assert.rejects(() => warmOne(record(url, { sha256: '0'.repeat(64) }), fast), /sha256/);
  });
});

test('제한 시간 안에 HIT 가 안 되면 실패한다', async () => {
  let clock = 0;
  await withFakeEdge(['MISS'], body, async (url) => {
    await assert.rejects(
      () =>
        warmOne(record(url), {
          intervalMs: 30_000,
          now: () => clock,
          sleep: async (ms) => {
            clock += ms;
          },
          timeoutMs: 100_000,
        }),
      /HIT 가 되지 않았습니다/
    );
  });
});

test('--bundle 이 필요하고 --out 이 없으면 같은 파일에 쓴다', () => {
  assert.throws(() => parseArgs([]), /--bundle/);
  assert.equal(parseArgs(['--bundle', 'a.jsonl']).out, 'a.jsonl');
  assert.throws(() => parseArgs(['--bundle', 'a', '--interval-seconds', '0']), /양수/);
  assert.equal(
    parseArgs(['--bundle', 'a', '--request-timeout-seconds', '60']).requestTimeoutSeconds,
    60
  );
});

test('HIT 기다리는 시간은 첫 전체 GET 이 끝난 뒤부터 센다', async () => {
  let clock = 0;
  await withFakeEdge(['MISS', 'MISS', 'HIT', 'HIT'], body, async (url, seen) => {
    const result = await warmOne(record(url), {
      fetchImpl: async (input, init) => {
        // 첫 전체 GET 은 집 업로드로 9.5분 걸린다
        if (seen.length === 0) {
          clock += 570_000;
        }
        return fetch(input, init);
      },
      intervalMs: 30_000,
      now: () => clock,
      sleep: async (ms) => {
        clock += ms;
      },
      timeoutMs: 120_000,
    });
    assert.ok(result.warmedAt);
    assert.equal(seen.length, 4);
  });
});

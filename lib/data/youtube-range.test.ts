import assert from 'node:assert/strict';
import { test } from 'node:test';

import { parseVideoRange } from '@/lib/api/comparisons';
import { youtubeRange, youtubeWatchUrl } from '@/lib/data/comparison';

// 이어 붙인 원본: 구간은 이은 파일 837~1205초, YouTube 트랙 안에서는 1~369초
const assembled = {
  videoId: 'dMi9AHqKWWs',
  startMs: 837_000,
  endMs: 1_205_000,
  videoStartMs: 1_000,
  videoEndMs: 369_000,
};

test('영상 안 시각이 있으면 YouTube 링크와 재생 범위에 쓴다', () => {
  assert.deepEqual(youtubeRange(assembled), { startMs: 1_000, endMs: 369_000 });
  assert.equal(youtubeWatchUrl(assembled), 'https://www.youtube.com/watch?v=dMi9AHqKWWs&t=1s');
});

test('영상 안 시각이 없으면(옛 서버·옛 저장 세션) 구간 시각을 쓴다', () => {
  const plain = { videoId: 'LUp2u9wI1fY', startMs: 3_000, endMs: 368_000 };
  assert.deepEqual(youtubeRange(plain), { startMs: 3_000, endMs: 368_000 });
  assert.equal(youtubeWatchUrl(plain), 'https://www.youtube.com/watch?v=LUp2u9wI1fY&t=3s');
  assert.equal(youtubeWatchUrl({ startMs: 0, endMs: 1 }), undefined);
});

test('파서는 영상 안 시각이 둘 다 맞을 때만 받는다', () => {
  assert.deepEqual(parseVideoRange(1_000, 369_000), { videoStartMs: 1_000, videoEndMs: 369_000 });
  assert.deepEqual(parseVideoRange(undefined, undefined), {});
  assert.deepEqual(parseVideoRange(null, 369_000), {});
  assert.deepEqual(parseVideoRange('1000', 369_000), {});
  assert.deepEqual(parseVideoRange(-1, 369_000), {});
  assert.deepEqual(parseVideoRange(5_000, 5_000), {});
  assert.deepEqual(parseVideoRange(1.5, 369_000), {});
});

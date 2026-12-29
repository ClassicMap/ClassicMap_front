import assert from 'node:assert/strict';
import { test } from 'node:test';

import { coverSize, focalOffset, SIDE_FOCAL_POINT } from '@/lib/utils/cover-frame';

const BOX = { width: 300, height: 300 };

test('세로로 긴 초상은 폭에 맞추고, 넘치는 높이의 30%만 위에서 자른다', () => {
  const drawn = coverSize({ width: 800, height: 1200 }, BOX);
  assert.deepEqual(drawn, { width: 300, height: 450 });
  // 가운데를 남기면 위가 75 잘린다
  assert.deepEqual(focalOffset(drawn, BOX, SIDE_FOCAL_POINT), { left: 0, top: -45 });
});

test('가로로 긴 그림은 높이에 맞추고 양옆을 똑같이 자른다', () => {
  const drawn = coverSize({ width: 1200, height: 800 }, BOX);
  assert.deepEqual(drawn, { width: 450, height: 300 });
  assert.deepEqual(focalOffset(drawn, BOX, SIDE_FOCAL_POINT), { left: -75, top: 0 });
});

test('서버가 준 배너 초점을 따르고, 읽을 수 없는 값이면 얼굴 높이(50% 22%)로 둔다', () => {
  const drawn = { width: 400, height: 500 };
  assert.deepEqual(focalOffset(drawn, BOX, '100% 50%'), { left: -100, top: -100 });
  assert.deepEqual(focalOffset(drawn, BOX, 'center top'), { left: -50, top: -44 });
});

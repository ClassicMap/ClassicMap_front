import assert from 'node:assert/strict';
import { test } from 'node:test';

import { gridCellStyle, gridRowStyle, gridVisibleWidth } from '@/lib/layout/grid-cells';

test('칸은 줄의 비율, 간격은 칸 양옆 여백과 줄의 음수 여백', () => {
  assert.deepEqual(gridRowStyle(20, 28), { marginHorizontal: -10, rowGap: 28 });
  assert.deepEqual(gridCellStyle(4, 20), { width: '25%', paddingHorizontal: 10 });
  // 재기 전에는 px 칸(간격 몫까지)
  assert.deepEqual(gridCellStyle(0, 20, 150), { width: 170, paddingHorizontal: 10 });
});

test('줄이 양옆으로 넓은 만큼 보이는 폭은 간격 하나를 뺀다', () => {
  assert.equal(gridVisibleWidth(1020, 20), 1000);
  assert.equal(gridVisibleWidth(0, 20), 0);
});

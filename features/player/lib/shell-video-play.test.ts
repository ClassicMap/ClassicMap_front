/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { playShellVideo } from '@/features/player/lib/shell-video-play';

/** <video> 흉내: load 하면 오류가 지워진다 */
function fakeVideo(error: MediaError | null) {
  const calls: string[] = [];
  return {
    calls,
    video: {
      error,
      load() {
        calls.push('load');
        this.error = null;
      },
      play: () => {
        calls.push('play');
        return Promise.resolve();
      },
    },
  };
}

describe('웹 셸 영상 틀기', () => {
  test('실린 영상은 그대로 튼다', async () => {
    const { calls, video } = fakeVideo(null);
    await playShellVideo(video, () => calls.push('막기'));
    assert.deepEqual(calls, ['play']);
  });

  test('못 받은 영상은 위치 받기를 막고 새로 실은 뒤 튼다', async () => {
    const { calls, video } = fakeVideo({ code: 4 } as MediaError);
    await playShellVideo(video, () => calls.push('막기'));
    assert.deepEqual(calls, ['막기', 'load', 'play']);
  });
});

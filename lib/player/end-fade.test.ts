/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { END_FADE_SEC, endFadeGain, enteredEndFade, inEndFadeWindow } from '@/lib/player/end-fade';

describe('곡 끝 페이드', () => {
  test('끝 2초 전부터 0까지 줄인다', () => {
    assert.equal(END_FADE_SEC, 2);
    assert.equal(endFadeGain(100, 150), 1);
    assert.equal(endFadeGain(147.9, 150), 1);
    assert.equal(endFadeGain(148, 150), 1);
    assert.equal(endFadeGain(149, 150), 0.25);
    assert.equal(endFadeGain(150, 150), 0);
    assert.equal(endFadeGain(151, 150), 0);
  });

  test('줄어들기만 한다', () => {
    let last = 1;
    for (let at = 147; at <= 150; at += 0.1) {
      const gain = endFadeGain(at, 150);
      assert.ok(gain <= last, `${at}초에서 커짐`);
      last = gain;
    }
  });

  test('짧거나 길이를 모르는 클립은 줄이지 않는다', () => {
    assert.equal(endFadeGain(5, 6), 1);
    assert.equal(endFadeGain(1, 0), 1);
    assert.equal(endFadeGain(1, Number.NaN), 1);
    assert.equal(inEndFadeWindow(Number.NaN, 150), false);
  });

  test('재생이 이어져 구간에 들어왔을 때만 건다', () => {
    assert.equal(enteredEndFade(147.8, 148.05, 150), true);
    // 이미 구간 안
    assert.equal(enteredEndFade(148.2, 148.45, 150), false);
    // 손으로 끝 근처로 옮김
    assert.equal(enteredEndFade(30, 148.5, 150), false);
    // 뒤로 옮김
    assert.equal(enteredEndFade(149, 148.5, 150), false);
    // 아직 구간 밖
    assert.equal(enteredEndFade(140, 140.25, 150), false);
  });
});

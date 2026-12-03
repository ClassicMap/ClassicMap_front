/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import {
  END_FADE_SEC,
  createEndFade,
  endFadeGain,
  enteredEndFade,
  inEndFadeWindow,
} from '@/lib/player/end-fade';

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

/** 가짜 재생 상태와 타이머. 타이머는 손으로 돌린다 */
function harness() {
  const applied: [number, boolean][] = [];
  const timers = new Map<number, () => void>();
  let nextTimer = 1;
  const env = {
    performanceId: 1,
    attached: true,
    volume: 0.5,
    muted: false,
    position: 0,
    duration: 60,
    playing: true,
    advances: true,
    time: 0,
  };
  const media = {
    get performanceId() {
      return env.performanceId;
    },
    applyVolume: (volume: number, muted: boolean) => {
      applied.push([volume, muted]);
    },
    currentTime: () => env.time,
  };
  const fade = createEndFade<number>({
    media: () => (env.attached ? media : null),
    volume: () => env.volume,
    muted: () => env.muted,
    position: () => env.position,
    duration: () => env.duration,
    playing: () => env.playing,
    advancesAtEnd: () => env.advances,
    setInterval: (tick) => {
      const id = nextTimer++;
      timers.set(id, tick);
      return id;
    },
    clearInterval: (id) => {
      timers.delete(id);
    },
  });
  const tickAll = () => [...timers.values()].forEach((tick) => tick());
  const last = () => applied[applied.length - 1];
  return { env, fade, timers, tickAll, applied, last };
}

describe('끝 페이드 제어', () => {
  test('자연스럽게 들어오면 걸고 타이머로 줄인다', () => {
    const { env, fade, timers, tickAll, last } = harness();
    fade.progress(1, 57.9, 58.1, 60);
    assert.equal(fade.isActive(), true);
    assert.equal(timers.size, 1);
    env.time = 59;
    tickAll();
    assert.deepEqual(last(), [0.5 * 0.25, false]);
  });

  test('멈추면 타이머를 내리고, 다시 틀면 다시 건다', () => {
    const { env, fade, timers, tickAll } = harness();
    fade.progress(1, 57.9, 58.1, 60);
    env.playing = false;
    fade.playingChanged(false);
    assert.equal(timers.size, 0);
    assert.equal(fade.isActive(), true);
    env.playing = true;
    fade.playingChanged(true);
    assert.equal(timers.size, 1);
    // 재생 알림을 놓쳐도 타이머가 멈춤을 보면 스스로 내린다
    env.playing = false;
    tickAll();
    assert.equal(timers.size, 0);
    assert.equal(fade.isTicking(), false);
  });

  test('풀면 사용자 볼륨·음소거로 되돌리고 타이머가 남지 않는다', () => {
    const { env, fade, timers, last } = harness();
    fade.progress(1, 57.9, 58.1, 60);
    env.muted = true;
    fade.stop();
    assert.deepEqual(last(), [0.5, true]);
    assert.equal(timers.size, 0);
    assert.equal(fade.isActive(), false);
  });

  test('넘어가지 않는 상황이 되거나 미디어가 떨어지면 푼다', () => {
    const a = harness();
    a.fade.progress(1, 57.9, 58.1, 60);
    a.env.advances = false;
    a.tickAll();
    assert.equal(a.fade.isActive(), false);
    assert.deepEqual(a.last(), [0.5, false]);

    const b = harness();
    b.fade.progress(1, 57.9, 58.1, 60);
    b.env.attached = false;
    b.tickAll();
    assert.equal(b.fade.isActive(), false);
    assert.equal(b.timers.size, 0);
  });

  test('구간 밖으로 옮기면 푼다', () => {
    const { fade, last } = harness();
    fade.progress(1, 57.9, 58.1, 60);
    fade.progress(1, 58.3, 10, 60);
    assert.equal(fade.isActive(), false);
    assert.deepEqual(last(), [0.5, false]);
  });

  test('멈춘 채로 구간에 들어오거나 넘어가지 않는 상황이면 걸지 않는다', () => {
    const a = harness();
    a.env.playing = false;
    a.fade.progress(1, 57.9, 58.1, 60);
    assert.equal(a.fade.isActive(), false);
    const b = harness();
    b.env.advances = false;
    b.fade.progress(1, 57.9, 58.1, 60);
    assert.equal(b.fade.isActive(), false);
  });

  test('페이드 값보다 크게 올린 볼륨만 사용자가 올린 것으로 본다', () => {
    const { fade } = harness();
    assert.equal(fade.raisedAboveFade(1), false);
    fade.progress(1, 57.9, 59, 60);
    // 59초: 0.5 × 0.25 = 0.125
    assert.equal(fade.raisedAboveFade(0.125), false);
    assert.equal(fade.raisedAboveFade(0.13), false);
    assert.equal(fade.raisedAboveFade(0.3), true);
  });

  test('다른 연주의 미디어가 붙으면 풀고 원래 볼륨을 건다', () => {
    const { env, fade } = harness();
    fade.progress(1, 57.9, 58.1, 60);
    env.performanceId = 2;
    assert.equal(fade.attach(2), 0.5);
    assert.equal(fade.isActive(), false);
  });
});

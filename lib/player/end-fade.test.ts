/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { createEndFade } from '@/lib/player/end-fade';
import { enteredSpan, inSpan, spanGain } from '@/lib/player/play-window';

/** 58~60초를 줄이는 구간(작품 끝 2초 같은) */
const SPAN = { fromSec: 58, toSec: 60 };

describe('줄이는 구간', () => {
  test('구간 처음 1에서 끝 0까지 남은 비율의 제곱으로 줄인다', () => {
    assert.equal(spanGain(30, SPAN), 1);
    assert.equal(spanGain(58, SPAN), 1);
    assert.equal(spanGain(59, SPAN), 0.25);
    assert.equal(spanGain(60, SPAN), 0);
    assert.equal(spanGain(61, SPAN), 1);
    assert.equal(spanGain(59, null), 1);
  });

  test('줄어들기만 한다', () => {
    let last = 1;
    for (let at = 57; at <= 60; at += 0.1) {
      const gain = spanGain(at, SPAN);
      assert.ok(gain <= last, `${at}초에서 커짐`);
      last = gain;
    }
  });

  test('위치를 모르면 구간 밖', () => {
    assert.equal(inSpan(Number.NaN, SPAN), false);
  });

  test('재생이 이어져 구간에 들어왔을 때만 건다', () => {
    assert.equal(enteredSpan(57.8, 58.05, SPAN), true);
    // 이미 구간 안
    assert.equal(enteredSpan(58.2, 58.45, SPAN), false);
    // 손으로 끝 근처로 옮김
    assert.equal(enteredSpan(30, 58.5, SPAN), false);
    // 뒤로 옮김
    assert.equal(enteredSpan(59, 58.5, SPAN), false);
    // 아직 구간 밖
    assert.equal(enteredSpan(50, 50.25, SPAN), false);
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
    playing: true,
    advances: true,
    background: false,
    time: 0,
  };
  const media = {
    get performanceId() {
      return env.performanceId;
    },
    applyVolume: (volume: number, muted: boolean) => {
      applied.push([volume, muted]);
    },
  };
  const fade = createEndFade<number>({
    media: () => (env.attached ? media : null),
    volume: () => env.volume,
    muted: () => env.muted,
    position: () => env.time,
    span: () => SPAN,
    playing: () => env.playing,
    advancesAtEnd: () => env.advances,
    background: () => env.background,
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
    fade.progress(1, 57.9, 58.1);
    assert.equal(fade.isActive(), true);
    assert.equal(timers.size, 1);
    env.time = 59;
    tickAll();
    assert.deepEqual(last(), [0.5 * 0.25, false]);
  });

  test('멈추면 타이머를 내리고, 다시 틀면 다시 건다', () => {
    const { env, fade, timers, tickAll } = harness();
    fade.progress(1, 57.9, 58.1);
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
    fade.progress(1, 57.9, 58.1);
    env.muted = true;
    fade.stop();
    assert.deepEqual(last(), [0.5, true]);
    assert.equal(timers.size, 0);
    assert.equal(fade.isActive(), false);
  });

  test('넘어가지 않는 상황이 되거나 미디어가 떨어지면 푼다', () => {
    const a = harness();
    a.fade.progress(1, 57.9, 58.1);
    a.env.advances = false;
    a.tickAll();
    assert.equal(a.fade.isActive(), false);
    assert.deepEqual(a.last(), [0.5, false]);

    const b = harness();
    b.fade.progress(1, 57.9, 58.1);
    b.env.attached = false;
    b.tickAll();
    assert.equal(b.fade.isActive(), false);
    assert.equal(b.timers.size, 0);
  });

  test('구간 밖으로 옮기면 푼다', () => {
    const { fade, last } = harness();
    fade.progress(1, 57.9, 58.1);
    fade.progress(1, 58.3, 10);
    assert.equal(fade.isActive(), false);
    assert.deepEqual(last(), [0.5, false]);
  });

  test('멈춘 채로 구간에 들어오거나 넘어가지 않는 상황이면 걸지 않는다', () => {
    const a = harness();
    a.env.playing = false;
    a.fade.progress(1, 57.9, 58.1);
    assert.equal(a.fade.isActive(), false);
    const b = harness();
    b.env.advances = false;
    b.fade.progress(1, 57.9, 58.1);
    assert.equal(b.fade.isActive(), false);
  });

  test('페이드 값보다 크게 올린 볼륨만 사용자가 올린 것으로 본다', () => {
    const { fade } = harness();
    assert.equal(fade.raisedAboveFade(1), false);
    fade.progress(1, 57.9, 59);
    // 59초: 0.5 × 0.25 = 0.125
    assert.equal(fade.raisedAboveFade(0.125), false);
    assert.equal(fade.raisedAboveFade(0.13), false);
    assert.equal(fade.raisedAboveFade(0.3), true);
  });

  test('다른 연주의 미디어가 붙으면 풀고 원래 볼륨을 건다', () => {
    const { env, fade } = harness();
    fade.progress(1, 57.9, 58.1);
    env.performanceId = 2;
    assert.equal(fade.attach(2), 0.5);
    assert.equal(fade.isActive(), false);
  });
});

describe('백그라운드 페이드', () => {
  test('타이머 없이 진행 알림마다 줄인다', () => {
    const { env, fade, timers, last } = harness();
    env.background = true;
    fade.progress(1, 57.9, 58.1);
    assert.equal(fade.isActive(), true);
    assert.equal(timers.size, 0);
    fade.progress(1, 58.1, 59);
    assert.deepEqual(last(), [0.5 * 0.25, false]);
    fade.progress(1, 59, 59.75);
    assert.ok((last()?.[0] ?? 1) < 0.01);
  });

  test('앞으로 돌아오면 다시 타이머로 메운다', () => {
    const { env, fade, timers } = harness();
    env.background = true;
    fade.progress(1, 57.9, 58.1);
    env.background = false;
    fade.progress(1, 58.1, 58.35);
    assert.equal(timers.size, 1);
  });

  test('도는 타이머는 백그라운드가 되면 스스로 내린다', () => {
    const { env, fade, timers, tickAll } = harness();
    fade.progress(1, 57.9, 58.1);
    assert.equal(timers.size, 1);
    env.background = true;
    tickAll();
    assert.equal(timers.size, 0);
    assert.equal(fade.isActive(), true);
  });
});

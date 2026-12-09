/// <reference types="node" />
import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, mock, test } from 'node:test';

import AsyncStorage from '@react-native-async-storage/async-storage';
import { loadAppConfig, resetAppConfigForTest } from '@/lib/player/app-config';
import {
  fullMediaEnabled,
  peekFullMediaForTest,
  preloadFullMediaMode,
  resetFullMediaModeForTest,
} from '@/lib/player/full-media-mode';

const KEY = 'classicmap.full-media-mode';
const realFetch = globalThis.fetch;

function serveConfig(body: unknown) {
  globalThis.fetch = async () => new Response(JSON.stringify(body));
}

/** 저장 읽기 → 설정 받기 → 저장까지 끝나게 둔다 */
async function settle() {
  await loadAppConfig();
  for (let i = 0; i < 5; i += 1) await new Promise((resolve) => setImmediate(resolve));
}

beforeEach(async () => {
  resetAppConfigForTest();
  resetFullMediaModeForTest();
  await AsyncStorage.removeItem(KEY);
});

afterEach(() => {
  globalThis.fetch = realFetch;
});

describe('fullMedia 스위치', () => {
  test('저장값이 없으면 off. 받은 on 은 저장만 하고 다음 실행부터', async () => {
    serveConfig({ fullMedia: 'on' });
    assert.equal(fullMediaEnabled(), false);
    await settle();
    assert.equal(fullMediaEnabled(), false);
    assert.equal(await AsyncStorage.getItem(KEY), 'on');
  });

  test('받아 둔 on 은 미리 읽어 두면 이번 실행에 쓴다', async () => {
    await AsyncStorage.setItem(KEY, 'on');
    serveConfig({ fullMedia: 'on' });
    preloadFullMediaMode();
    await settle();
    assert.equal(fullMediaEnabled(), true);
  });

  test('받아 둔 값을 읽기 전에 처음 읽으면 off 로 굳고, 뒤에 on 이 와도 그대로', async () => {
    await AsyncStorage.setItem(KEY, 'on');
    serveConfig({ fullMedia: 'on' });
    assert.equal(fullMediaEnabled(), false);
    await settle();
    assert.equal(fullMediaEnabled(), false);
  });

  test('끄기는 이번 실행에도 바로', async () => {
    await AsyncStorage.setItem(KEY, 'on');
    let release: (value: Response) => void = () => undefined;
    globalThis.fetch = () => new Promise<Response>((resolve) => (release = resolve));
    preloadFullMediaMode();
    for (let i = 0; i < 5; i += 1) await new Promise((resolve) => setImmediate(resolve));
    assert.equal(fullMediaEnabled(), true);
    release(new Response(JSON.stringify({ fullMedia: 'off' })));
    await settle();
    assert.equal(fullMediaEnabled(), false);
    assert.equal(await AsyncStorage.getItem(KEY), 'off');
  });

  test('모르는 값·못 받음은 저장값을 그대로 둔다', async () => {
    await AsyncStorage.setItem(KEY, 'on');
    serveConfig({ fullMedia: 'yes' });
    preloadFullMediaMode();
    await settle();
    assert.equal(fullMediaEnabled(), true);
    assert.equal(await AsyncStorage.getItem(KEY), 'on');
  });
});

describe('설정 받기', () => {
  test('3초 안에 오지 않으면 null', async () => {
    mock.timers.enable({ apis: ['setTimeout'] });
    try {
      globalThis.fetch = (_input: RequestInfo | URL, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(new Error('aborted')));
        });
      const pending = loadAppConfig();
      mock.timers.tick(2999);
      let done = false;
      void pending.then(() => (done = true));
      await new Promise((resolve) => setImmediate(resolve));
      assert.equal(done, false);
      mock.timers.tick(1);
      assert.equal(await pending, null);
    } finally {
      mock.timers.reset();
    }
  });

  test('한 실행에 한 번만 받는다', async () => {
    let calls = 0;
    globalThis.fetch = async () => {
      calls += 1;
      return new Response(JSON.stringify({ nativeVideo: 'clip', fullMedia: 'off' }));
    };
    const [a, b] = await Promise.all([loadAppConfig(), loadAppConfig()]);
    assert.deepEqual(a, { nativeVideo: 'clip', fullMedia: 'off' });
    assert.equal(a, b);
    assert.equal(calls, 1);
  });

  test('엿보기는 굳히지 않는다: 받아 둔 on 을 읽기 전에 엿봐도 뒤에 처음 읽으면 on', async () => {
    await AsyncStorage.setItem(KEY, 'on');
    serveConfig({ fullMedia: 'on' });
    assert.equal(peekFullMediaForTest(), false);
    await settle();
    assert.equal(peekFullMediaForTest(), true);
    assert.equal(fullMediaEnabled(), true);
  });

  test('엿보기는 굳힌 값을 따른다: off 로 굳은 뒤 받아 둔 on 이 와도 off', async () => {
    await AsyncStorage.setItem(KEY, 'on');
    serveConfig({ fullMedia: 'on' });
    assert.equal(fullMediaEnabled(), false);
    await settle();
    assert.equal(peekFullMediaForTest(), false);
  });
});

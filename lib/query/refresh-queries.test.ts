/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { QueryClient, QueryObserver } from '@tanstack/react-query';

import { queryClient as appClient } from '@/lib/query/client';
import { refreshQueries } from '@/lib/query/refresh-queries';

const KEY = ['me', 'ratings'];

/** 앱이 쓰는 기본값(refetchOnMount: false 등) 그대로. 시험이 끝나도 10분 타이머가 남지 않게 gcTime 만 끈다 */
function setup() {
  const client = new QueryClient({
    defaultOptions: {
      queries: { ...appClient.getDefaultOptions().queries, gcTime: Infinity, retry: false },
    },
  });
  const server = { value: '앞 값', requests: 0 };
  const options = {
    queryKey: KEY,
    queryFn: async () => {
      server.requests += 1;
      const { value } = server;
      await tick();
      return value;
    },
  };
  return { client, server, options };
}

const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 1));
/** 나가 있는 요청이 모두 끝날 때까지 */
async function settle(client: QueryClient) {
  do {
    await tick();
  } while (client.isFetching() > 0);
}

/** 화면을 연다. 닫을 때 부를 함수와, 지금 화면에 보이는 값을 읽는 함수를 준다 */
function open(client: QueryClient, options: ReturnType<typeof setup>['options']) {
  const observer = new QueryObserver<string>(client, options);
  const close = observer.subscribe(() => undefined);
  return { observer, close, shown: () => observer.getCurrentResult().data };
}

describe('refreshQueries', () => {
  test('닫힌 화면을 다시 열면 바뀐 값을 받는다', async () => {
    const { client, server, options } = setup();
    const first = open(client, options);
    await settle(client);
    first.close();

    server.value = '새 값';
    await refreshQueries(client, { queryKey: KEY });
    assert.equal(server.requests, 1, '안 보는 화면의 것은 지금 받지 않는다');

    const again = open(client, options);
    await settle(client);
    assert.equal(again.shown(), '새 값');
    again.close();
  });

  test('보고 있는 화면은 앞 값을 보이면서 바로 다시 받는다', async () => {
    const { client, server, options } = setup();
    const screen = open(client, options);
    await settle(client);

    server.value = '새 값';
    const refreshed = refreshQueries(client, { queryKey: KEY });
    assert.equal(screen.shown(), '앞 값');
    await refreshed;
    assert.equal(screen.shown(), '새 값');
    screen.close();
  });

  test('앱의 가려진 탭(구독만 걷힌 화면)도 다시 보일 때 받는다', async () => {
    const { client, server, options } = setup();
    const tab = open(client, options);
    await settle(client);
    tab.close();

    server.value = '새 값';
    await refreshQueries(client, { keepFetching: true });

    // React Activity 는 다시 보일 때 effect 를 모두 다시 돌린다: 구독한 다음 setOptions
    const hide = tab.observer.subscribe(() => undefined);
    tab.observer.setOptions(options);
    await settle(client);
    assert.equal(tab.shown(), '새 값');
    hide();
  });

  test('다른 키는 건드리지 않는다', async () => {
    const { client, options } = setup();
    client.setQueryData(['me', 'favorites'], '담은 것');
    await refreshQueries(client, { queryKey: options.queryKey });
    assert.equal(client.getQueryData(['me', 'favorites']), '담은 것');
    assert.equal(client.getQueryState(['me', 'favorites'])?.isInvalidated, false);
  });

  test('받는 중인 것: 그냥 부르면 앞 값을 들고 오지 못하게 버린다', async () => {
    const { client, options } = setup();
    const screen = open(client, options);
    screen.close();
    await refreshQueries(client, { queryKey: KEY });
    await settle(client);
    assert.equal(client.getQueryData(KEY), undefined);
  });

  test('받는 중인 것: keepFetching 이면 기다리던 쪽이 그대로 받는다', async () => {
    const { client, options } = setup();
    const waiting = client.fetchQuery(options);
    await refreshQueries(client, { keepFetching: true });
    assert.equal(await waiting, '앞 값');
  });
});

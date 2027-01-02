import type { QueryClient, QueryKey } from '@tanstack/react-query';

interface RefreshOptions {
  /** 이 키로 시작하는 쿼리만. 없으면 모두 */
  queryKey?: QueryKey;
  /** 지금 받는 중인 것은 그대로 둔다. 앞 값을 들고 올 걱정이 없을 때만 쓴다 */
  keepFetching?: boolean;
}

/**
 * 값이 바뀐 쿼리를 새로 받게 한다. 화면이 쓰고 있는 것은 지금 다시 받고, 아무 화면도 안 쓰는 것은 지워서
 * 다음에 열 때 받게 한다.
 * invalidateQueries 만으로는 안 쓰는 것에 낡음 표시만 남는다. 이 앱은 refetchOnMount 를 꺼 둬서(./client.ts)
 * 화면을 다시 열어도 받지 않고, 캐시가 지워질 때(10분)까지 앞 값이 나온다
 */
export function refreshQueries(
  client: QueryClient,
  { queryKey, keepFetching = false }: RefreshOptions = {}
): Promise<void> {
  client.removeQueries({
    queryKey,
    fetchStatus: keepFetching ? 'idle' : undefined,
    // 꺼 둔(enabled: false) 채 붙어 있는 화면이 있으면 지우지 않는다. 낡음 표시가 있어 켜질 때 다시 받는다
    predicate: (query) => query.getObserversCount() === 0,
  });
  return client.invalidateQueries({ queryKey });
}

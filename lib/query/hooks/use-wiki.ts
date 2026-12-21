import { queryOptions, useQuery, useQueryClient } from '@tanstack/react-query';

import { WikiAPI, type DocKind } from '@/lib/api/wiki';

export const WIKI_QUERY_KEYS = {
  doc: (kind: DocKind, id: number) => ['wiki', 'doc', kind, id] as const,
};

export function docQueryOptions(kind: DocKind, id: number) {
  return queryOptions({
    queryKey: WIKI_QUERY_KEYS.doc(kind, id),
    queryFn: () => WikiAPI.getDoc(kind, id),
  });
}

/** 위키 문서. `enabled` 가 거짓이면(영어 화면 등) 부르지 않는다 */
export function useDoc(kind: DocKind, id: number | undefined, enabled = true) {
  return useQuery({
    ...docQueryOptions(kind, id ?? 0),
    enabled: enabled && !!id && id > 0,
  });
}

/** 상세 화면을 당겨 새로고침할 때 소개 문서도 다시 읽는다(화면에 떠 있을 때만) */
export function useRefreshDoc(kind: DocKind, id: number) {
  const queryClient = useQueryClient();
  return () =>
    queryClient.invalidateQueries({ queryKey: WIKI_QUERY_KEYS.doc(kind, id), exact: true });
}

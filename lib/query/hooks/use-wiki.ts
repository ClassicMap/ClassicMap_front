import { queryOptions, useQuery, useQueryClient } from '@tanstack/react-query';

import { WikiAPI, type DocKind } from '@/lib/api/wiki';
import type { Locale } from '@/lib/i18n';

export const WIKI_QUERY_KEYS = {
  /** 대상의 모든 언어 문서(새로고침에 쓴다) */
  target: (kind: DocKind, id: number) => ['wiki', 'doc', kind, id] as const,
  doc: (kind: DocKind, id: number, lang: Locale) => ['wiki', 'doc', kind, id, lang] as const,
};

export function docQueryOptions(kind: DocKind, id: number, lang: Locale) {
  return queryOptions({
    queryKey: WIKI_QUERY_KEYS.doc(kind, id, lang),
    queryFn: () => WikiAPI.getDoc(kind, id, lang),
  });
}

/** 그 언어의 위키 문서. `enabled` 가 거짓이면 부르지 않는다 */
export function useDoc(kind: DocKind, id: number | undefined, lang: Locale, enabled = true) {
  return useQuery({
    ...docQueryOptions(kind, id ?? 0, lang),
    enabled: enabled && !!id && id > 0,
  });
}

/** 상세 화면을 당겨 새로고침할 때 소개 문서도 다시 읽는다(화면에 떠 있을 때만) */
export function useRefreshDoc(kind: DocKind, id: number) {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: WIKI_QUERY_KEYS.target(kind, id) });
}

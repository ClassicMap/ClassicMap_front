import { queryOptions, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import {
  isWikiError,
  WikiAPI,
  type BlockKey,
  type ContributorInput,
  type DocBlock,
  type DocKind,
  type DocView,
  type SaveBlockInput,
} from '@/lib/api/wiki';
import { ARTIST_QUERY_KEYS } from '@/lib/query/hooks/use-artists';
import { COMPOSER_QUERY_KEYS } from '@/lib/query/hooks/use-composers';

export const WIKI_QUERY_KEYS = {
  doc: (kind: DocKind, id: number) => ['wiki', 'doc', kind, id] as const,
  revisions: (kind: DocKind, id: number, key: BlockKey) =>
    ['wiki', 'revisions', kind, id, key] as const,
  revision: (revisionId: number) => ['wiki', 'revision', revisionId] as const,
  contributor: (userId: string) => ['wiki', 'contributor', userId] as const,
};

export function docQueryOptions(kind: DocKind, id: number) {
  return queryOptions({
    queryKey: WIKI_QUERY_KEYS.doc(kind, id),
    queryFn: () => WikiAPI.getDoc(kind, id),
  });
}

/**
 * 위키 문서. `enabled` 가 거짓이면(영어 화면 등) 부르지 않는다.
 * `fresh` 면 화면을 열 때마다 다시 읽는다(편집·이력은 남이 방금 고친 판에서 시작해야 한다)
 */
export function useDoc(kind: DocKind, id: number | undefined, enabled = true, fresh = false) {
  return useQuery({
    ...docQueryOptions(kind, id ?? 0),
    enabled: enabled && !!id && id > 0,
    ...(fresh ? { refetchOnMount: 'always' as const } : null),
  });
}

/** 상세 화면을 당겨 새로고침할 때 소개 문서도 다시 읽는다(화면에 떠 있을 때만) */
export function useRefreshDoc(kind: DocKind, id: number) {
  const queryClient = useQueryClient();
  return () =>
    queryClient.invalidateQueries({ queryKey: WIKI_QUERY_KEYS.doc(kind, id), exact: true });
}

export function useRevisions(kind: DocKind, id: number, key: BlockKey | null) {
  return useQuery({
    queryKey: WIKI_QUERY_KEYS.revisions(kind, id, key ?? ''),
    queryFn: () => WikiAPI.getRevisions(kind, id, key ?? ''),
    enabled: id > 0 && !!key,
    // 이력은 남이 방금 고쳤을 수 있어 화면을 열 때마다 다시 읽는다
    staleTime: 0,
    refetchOnMount: 'always',
  });
}

/** 판 본문은 바뀌지 않는다(숨김만 생긴다) */
export function useRevision(revisionId: number | null) {
  return useQuery({
    queryKey: WIKI_QUERY_KEYS.revision(revisionId ?? 0),
    queryFn: () => WikiAPI.getRevision(revisionId ?? 0),
    enabled: !!revisionId && revisionId > 0,
    staleTime: Infinity,
    retry: false,
  });
}

export function useContributor(userId: string | null | undefined) {
  return useQuery({
    queryKey: WIKI_QUERY_KEYS.contributor(userId ?? ''),
    queryFn: () => WikiAPI.getContributor(),
    enabled: !!userId,
    staleTime: 1000 * 60 * 30,
  });
}

export function useSaveContributor(userId: string | null | undefined) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: ContributorInput) => WikiAPI.saveContributor(input),
    onSuccess: (contributor) => {
      if (userId) queryClient.setQueryData(WIKI_QUERY_KEYS.contributor(userId), contributor);
    },
  });
}

/** 저장된 블록을 문서 캐시에 바로 넣고, 상세(소개 글 사본)와 이력은 다시 읽게 한다 */
function useApplyBlock(kind: DocKind, id: number) {
  const queryClient = useQueryClient();
  return (block: DocBlock) => {
    queryClient.setQueryData<DocView>(WIKI_QUERY_KEYS.doc(kind, id), (doc) => {
      if (!doc) return doc;
      const exists = doc.blocks.some((item) => item.key === block.key);
      const blocks = exists
        ? doc.blocks.map((item) => (item.key === block.key ? block : item))
        : [...doc.blocks, block].sort((a, b) => a.position - b.position);
      return { ...doc, blocks };
    });
    queryClient.invalidateQueries({ queryKey: WIKI_QUERY_KEYS.doc(kind, id) });
    queryClient.invalidateQueries({ queryKey: WIKI_QUERY_KEYS.revisions(kind, id, block.key) });
    // 상세 한 건만(['artists', id] 로 시작하는 녹음·공연 목록까지 다시 받지 않게)
    queryClient.invalidateQueries({
      queryKey: kind === 'artists' ? ARTIST_QUERY_KEYS.detail(id) : COMPOSER_QUERY_KEYS.detail(id),
      exact: true,
    });
  };
}

/** 먼저 저장된 판이 있으면(충돌) 문서와 이력을 다시 읽는다 */
function useRefreshOnConflict(kind: DocKind, id: number) {
  const queryClient = useQueryClient();
  return (error: unknown) => {
    if (!isWikiError(error, 'conflict') && !isWikiError(error, 'locked')) return;
    queryClient.invalidateQueries({ queryKey: WIKI_QUERY_KEYS.doc(kind, id) });
    queryClient.invalidateQueries({ queryKey: ['wiki', 'revisions', kind, id] });
  };
}

export function useSaveBlock(kind: DocKind, id: number) {
  const apply = useApplyBlock(kind, id);
  const refresh = useRefreshOnConflict(kind, id);
  return useMutation({
    mutationFn: ({ key, input }: { key: BlockKey | null; input: SaveBlockInput }) =>
      key
        ? WikiAPI.saveBlock(kind, id, key, input)
        : WikiAPI.createSection(kind, id, {
            title: input.title,
            paragraphs: input.paragraphs,
            sources: input.sources,
            summary: input.summary,
          }),
    onSuccess: apply,
    onError: refresh,
  });
}

export function useRevert(kind: DocKind, id: number, key: BlockKey) {
  const apply = useApplyBlock(kind, id);
  const refresh = useRefreshOnConflict(kind, id);
  return useMutation({
    mutationFn: (input: { revisionId: number; baseRevisionId: number; reason: string | null }) =>
      WikiAPI.revert(kind, id, key, input),
    onSuccess: apply,
    onError: refresh,
  });
}

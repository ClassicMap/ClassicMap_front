import { useQuery } from '@tanstack/react-query';
import * as React from 'react';

import { MediaAlignmentAPI } from '@/lib/api/media-alignments';
import { rememberMediaAlignments } from '@/lib/player/media-alignment-cache';

export const MEDIA_ALIGNMENT_QUERY_KEYS = {
  piece: (pieceId: number) => ['pieces', pieceId, 'media-alignments'] as const,
};

/**
 * 작품의 전곡 악장 정렬 지도. 원본 파일로 틀 때(전곡 모드)만 받는다(`enabled`).
 * 받은 지도는 재생 스토어도 쓰게 적어 둔다(연주자 바꾸기). 못 받으면 같은 지점을 악장 안 비율로 맞추므로
 * 다시 시도하지 않는다
 */
export function useMediaAlignments(pieceId: number | undefined, enabled: boolean) {
  const query = useQuery({
    queryKey: MEDIA_ALIGNMENT_QUERY_KEYS.piece(pieceId ?? 0),
    queryFn: () => MediaAlignmentAPI.getPieceAlignments(pieceId ?? 0),
    enabled: enabled && (pieceId ?? 0) > 0,
    staleTime: 30 * 60_000,
    retry: false,
  });
  React.useEffect(() => {
    if (query.data) rememberMediaAlignments(query.data);
  }, [query.data]);
  return query;
}

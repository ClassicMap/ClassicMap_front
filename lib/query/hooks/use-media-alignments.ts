import { useQuery } from '@tanstack/react-query';

import { MediaAlignmentAPI } from '@/lib/api/media-alignments';

export const MEDIA_ALIGNMENT_QUERY_KEYS = {
  piece: (pieceId: number) => ['pieces', pieceId, 'media-alignments'] as const,
};

/**
 * 작품의 전곡 악장 정렬 지도. 원본 파일로 틀 때(전곡 모드)만 받는다(`enabled`).
 * 못 받으면 같은 지점을 악장 안 비율로 맞추므로 다시 시도하지 않는다
 */
export function useMediaAlignments(pieceId: number | undefined, enabled: boolean) {
  return useQuery({
    queryKey: MEDIA_ALIGNMENT_QUERY_KEYS.piece(pieceId ?? 0),
    queryFn: () => MediaAlignmentAPI.getPieceAlignments(pieceId ?? 0),
    enabled: enabled && (pieceId ?? 0) > 0,
    staleTime: 30 * 60_000,
    retry: false,
  });
}

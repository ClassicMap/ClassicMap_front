import { useQuery } from '@tanstack/react-query';
import * as React from 'react';

import { AlbumLinkAPI } from '@/lib/api/album-links';
import type { LinkedAlbum } from '@/types/models';

const ALBUM_LINK_STALE_MS = 10 * 60_000;

export const ALBUM_LINK_QUERY_KEYS = {
  piece: (pieceId: number) => ['pieces', pieceId, 'album-links'] as const,
  recording: (recordingId: number) => ['recordings', recordingId, 'videos'] as const,
};

const NO_LINKS: ReadonlyMap<number, LinkedAlbum> = new Map();

/**
 * 작품의 비교 연주 id → 그 연주가 실린 앨범. 작품마다 한 번 부르고 카드는 이 표에서 찾는다.
 * 받는 중이거나 실패하면 빈 표라 단추만 안 보인다
 */
export function usePieceAlbumLinks(pieceId: number | undefined): ReadonlyMap<number, LinkedAlbum> {
  const id = pieceId ?? 0;
  const query = useQuery({
    queryKey: ALBUM_LINK_QUERY_KEYS.piece(id),
    queryFn: () => AlbumLinkAPI.getPieceLinks(id),
    enabled: id > 0,
    staleTime: ALBUM_LINK_STALE_MS,
  });
  return React.useMemo(
    () =>
      query.data ? new Map(query.data.map((link) => [link.performanceId, link.album])) : NO_LINKS,
    [query.data]
  );
}

/** 이 앨범에 이어진 공개 비교 연주 */
export function useRecordingVideos(recordingId: number | undefined) {
  const id = recordingId ?? 0;
  return useQuery({
    queryKey: ALBUM_LINK_QUERY_KEYS.recording(id),
    queryFn: () => AlbumLinkAPI.getRecordingVideos(id),
    enabled: id > 0,
    staleTime: ALBUM_LINK_STALE_MS,
  });
}

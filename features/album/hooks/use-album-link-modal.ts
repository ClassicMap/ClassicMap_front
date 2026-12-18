import type { RecordingListItem } from '@/lib/api/client';
import { t } from '@/lib/i18n';
import { albumByIdQueryOptions } from '@/lib/query/hooks/use-recordings';
import { Alert } from '@/lib/utils/alert';
import type { LinkedAlbum } from '@/types/models';
import { useQueryClient } from '@tanstack/react-query';
import * as React from 'react';

export interface AlbumLinkModalState {
  /** 열린 앨범. 화면이 `AlbumDetailModal` 에 넘긴다 */
  opened: RecordingListItem | null;
  /** 앨범 정보를 받는 중인 앨범(recordingId) */
  loadingId: number | null;
  open: (album: LinkedAlbum) => void;
  close: () => void;
}

/**
 * 「앨범 보기」 단추가 여는 앨범 창의 상태. 누를 때 앨범 정보를 받고(카드마다 미리 받지 않는다) 창을 연다.
 * 창(`AlbumDetailModal`)은 화면이 누름 자리(Pressable) 바깥에 그린다. 단추 곁에 그리면 웹 포털 안 누름이
 * React 트리를 타고 부모 줄의 onPress 까지 올라가 창을 닫을 때 뒤에서 다른 연주가 재생됐다
 */
export function useAlbumLinkModal(): AlbumLinkModalState {
  const queryClient = useQueryClient();
  const [opened, setOpened] = React.useState<RecordingListItem | null>(null);
  const [loadingId, setLoadingId] = React.useState<number | null>(null);
  const loadingRef = React.useRef(false);

  const open = React.useCallback(
    (album: LinkedAlbum) => {
      if (loadingRef.current) return;
      loadingRef.current = true;
      setLoadingId(album.recordingId);
      queryClient
        .fetchQuery(albumByIdQueryOptions(album.recordingId))
        .then((detail) => {
          if (!detail) throw new Error('앨범이 없습니다.');
          setOpened(detail);
        })
        .catch(() =>
          Alert.alert(
            t('앨범 정보를 불러오지 못했습니다'),
            t('잠시 뒤 다시 눌러 주십시오. 계속 안 되면 앨범 탭에서 앨범 이름으로 찾아 주십시오.')
          )
        )
        .finally(() => {
          loadingRef.current = false;
          setLoadingId(null);
        });
    },
    [queryClient]
  );
  const close = React.useCallback(() => setOpened(null), []);
  return { opened, loadingId, open, close };
}

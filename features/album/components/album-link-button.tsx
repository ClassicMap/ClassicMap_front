import { AlbumDetailModal } from '@/features/album/components/album-detail-modal';
import { Chip } from '@/components/ui/chip';
import { Icon } from '@/components/ui/icon';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import type { RecordingListItem } from '@/lib/api/client';
import { t, useLocale } from '@/lib/i18n';
import { albumByIdQueryOptions } from '@/lib/query/hooks/use-recordings';
import { cn } from '@/lib/utils';
import { Alert } from '@/lib/utils/alert';
import type { LinkedAlbum } from '@/types/models';
import { useQueryClient } from '@tanstack/react-query';
import { ChevronRightIcon, DiscIcon } from 'lucide-react-native';
import * as React from 'react';

/**
 * 비교 영상이 실린 앨범을 여는 「앨범 보기」 단추. 음반 영상은 썸네일이 곧 표지라 표지는 다시 두지 않는다.
 * 누를 때 앨범 정보를 받아 이 화면 위에 앨범 창을 연다(화면을 떠나지 않고, 카드마다 미리 받지 않는다)
 */
export function AlbumLinkButton({ album, className }: { album: LinkedAlbum; className?: string }) {
  useLocale();
  const queryClient = useQueryClient();
  const [opened, setOpened] = React.useState<RecordingListItem | null>(null);
  const [loading, setLoading] = React.useState(false);

  const open = async () => {
    if (loading) return;
    setLoading(true);
    try {
      const detail = await queryClient.fetchQuery(albumByIdQueryOptions(album.recordingId));
      if (!detail) throw new Error('앨범이 없습니다.');
      setOpened(detail);
    } catch {
      Alert.alert(
        t('앨범 정보를 불러오지 못했습니다'),
        t('잠시 뒤 다시 눌러 주십시오. 계속 안 되면 앨범 탭에서 앨범 이름으로 찾아 주십시오.')
      );
    } finally {
      setLoading(false);
    }
  };

  const label = t('이 연주가 실린 앨범: {title}', { title: album.title });
  return (
    <>
      <TooltipProvider delay={300}>
        <Tooltip>
          <TooltipTrigger
            render={
              <Chip
                size="sm"
                label={t('앨범 보기')}
                accessibilityLabel={label}
                accessibilityState={{ busy: loading }}
                onPress={() => void open()}
                leading={<Icon as={DiscIcon} size={14} className="text-primary" />}
                trailing={
                  <Icon as={ChevronRightIcon} size={14} className="-mr-1 text-foreground-subtle" />
                }
                className={cn('self-start', loading && 'opacity-60', className)}
              />
            }
          />
          <TooltipContent>{label}</TooltipContent>
        </Tooltip>
      </TooltipProvider>
      <AlbumDetailModal album={opened} onClose={() => setOpened(null)} />
    </>
  );
}

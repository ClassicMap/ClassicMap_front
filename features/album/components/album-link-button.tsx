import { Chip } from '@/components/ui/chip';
import { Icon } from '@/components/ui/icon';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { t, useLocale } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import type { LinkedAlbum } from '@/types/models';
import { ChevronRightIcon, DiscIcon } from 'lucide-react-native';
import * as React from 'react';

/**
 * 비교 영상이 실린 앨범을 여는 「앨범 보기」 단추. 음반 영상은 썸네일이 곧 표지라 표지는 다시 두지 않는다.
 * 단추만 그 자리에 두고, 창은 화면이 `useAlbumLinkModal` 로 누름 자리 바깥에 그린다
 */
export function AlbumLinkButton({
  album,
  loading = false,
  onOpen,
  className,
}: {
  album: LinkedAlbum;
  /** 앨범 정보를 받는 중 */
  loading?: boolean;
  onOpen: (album: LinkedAlbum) => void;
  className?: string;
}) {
  useLocale();
  const label = t('이 연주가 실린 앨범: {title}', { title: album.title });
  return (
    <TooltipProvider delay={300}>
      <Tooltip>
        <TooltipTrigger
          render={
            <Chip
              size="sm"
              label={t('앨범 보기')}
              accessibilityLabel={label}
              accessibilityState={{ busy: loading }}
              onPress={() => onOpen(album)}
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
  );
}

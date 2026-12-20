import { albumBadge, albumDate } from '@/features/album/components/album-card';
import { AlbumCompareVideos } from '@/features/album/components/album-compare-videos';
import { FavoriteButton } from '@/features/library/components/favorite-button';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { SheetContent } from '@/components/ui/sheet';
import { EntityThumb } from '@/components/shared/entity-thumb';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { ServiceLogoFor } from '@/components/shared/service-logo';
import { useBreakpoint } from '@/hooks/use-breakpoint';
import type { RecordingListItem } from '@/lib/api/client';
import { getArtistCategoryLabel } from '@/lib/design/artist-category';
import { pick, t, useLocale } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { Alert } from '@/lib/utils/alert';
import { goCompare } from '@/lib/navigation/go';
import { type Href, useGlobalSearchParams, usePathname, useRouter } from 'expo-router';
import { ChevronRightIcon, ExternalLinkIcon, XIcon } from 'lucide-react-native';
import * as React from 'react';
import { Linking, Pressable, View } from 'react-native';
import { ScrollView } from '@/components/ui/scroll-view';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

interface ListenLink {
  service: string;
  url: string;
}

/** 들으러 가는 곳. 음원은 각 서비스에서 재생되니 어디로 가는지 이름을 그대로 보여 준다 */
export function albumListenLinks(
  album: Pick<RecordingListItem, 'appleMusicUrl' | 'spotifyUrl' | 'youtubeMusicUrl'>
): ListenLink[] {
  const links: ListenLink[] = [];
  if (album.appleMusicUrl) links.push({ service: 'Apple Music', url: album.appleMusicUrl });
  if (album.spotifyUrl) links.push({ service: 'Spotify', url: album.spotifyUrl });
  if (album.youtubeMusicUrl) links.push({ service: 'YouTube Music', url: album.youtubeMusicUrl });
  return links;
}

function openLink(link: ListenLink) {
  Linking.openURL(link.url).catch(() =>
    Alert.alert(
      t('{service}를 열지 못했어요', { service: link.service }),
      t('잠시 뒤 다시 눌러 주세요. 계속 안 되면 앱에서 앨범 이름으로 찾아 주세요.')
    )
  );
}

interface AlbumDetailModalProps {
  /** 보여 줄 앨범. null 이면 닫힌다 */
  album: RecordingListItem | null;
  onClose: () => void;
}

/**
 * 앨범 정보. 넓은 화면은 가운데 모달, 좁은 화면은 바텀시트.
 * 큰 커버, 연주자, 레이블·발매일·트랙 수, 스트리밍 바로가기, 레퍼토리 담기.
 */
export function AlbumDetailModal({ album, onClose }: AlbumDetailModalProps) {
  useLocale();
  const router = useRouter();
  const { layout } = useBreakpoint();
  const dialog = layout === 'desktop' || layout === 'wide';
  const insets = useSafeAreaInsets();
  // 「비교해서 듣기」 칩이 지금 화면과 같은 작품이면 앱에서 비교 화면을 한 겹 더 쌓지 않는다
  const pathname = usePathname();
  const here = useGlobalSearchParams<{ pieceId?: string }>();
  // 닫히는 움직임 동안에도 내용이 남게 마지막으로 연 앨범을 기억한다
  const [last, setLast] = React.useState<RecordingListItem | null>(album);
  React.useEffect(() => {
    if (album) setLast(album);
  }, [album]);
  const shown = album ?? last;

  if (!shown) return null;

  const badge = albumBadge(shown);
  const links = albumListenLinks(shown);
  const artistName = pick(shown.artistName, shown.artistEnglishName);
  const facts = [
    { label: t('레이블'), value: shown.label },
    { label: badge === '발매 예정' ? t('발매 예정일') : t('발매일'), value: albumDate(shown) },
    {
      label: t('트랙'),
      value: shown.trackCount ? t('track::{count}곡', { count: shown.trackCount }) : null,
    },
    {
      label: t('형태'),
      value: shown.isSingle ? t('싱글') : shown.isCompilation ? t('모음집') : null,
    },
  ].filter((fact): fact is { label: string; value: string } => Boolean(fact.value));

  const coverSize = dialog ? 220 : 168;
  // 폰 시트의 작은 글자는 13
  const small = dialog ? undefined : 'text-label';

  // 넓은 화면은 가운데 상자, 좁은 화면은 아래에서 올라오는 시트. 여닫기·포커스·Esc 는 프리미티브가 맡는다
  const Content = dialog ? DialogContent : SheetContent;
  return (
    <Dialog
      open={album !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}>
      <Content
        aria-label={t('{title} 앨범 정보', { title: shown.title })}
        closeLabel={t('앨범 정보 닫기')}
        className={cn(
          'gap-0 overflow-hidden border-border bg-background p-0',
          dialog
            ? 'rounded-2xl border shadow-2xl shadow-black/40 sm:max-w-[640px]'
            : 'rounded-t-3xl border-t'
        )}
        style={
          dialog ? { maxHeight: '88%' } : { maxHeight: '90%', paddingBottom: insets.bottom + 12 }
        }>
        {!dialog ? (
          <View className="mt-2.5 h-1 w-10 self-center rounded-full bg-border-strong" />
        ) : null}
        <Pressable
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel={t('닫기')}
          hitSlop={8}
          className={cn(
            'absolute z-raised items-center justify-center rounded-full active:bg-surface-2 web:hover:bg-surface-2',
            dialog ? 'right-3 top-3 size-9' : 'right-2.5 top-2.5 size-11 border border-border'
          )}>
          <Icon as={XIcon} size={18} className="text-foreground-muted" />
        </Pressable>

        <ScrollView
          className="shrink"
          contentContainerClassName={cn('p-5', dialog ? 'pt-6' : 'pt-4')}>
          <View className={cn(dialog ? 'flex-row gap-6' : 'items-center')}>
            <EntityThumb
              name={shown.title}
              image={shown.coverUrl}
              shape="square"
              size={coverSize}
            />
            <View className={cn('min-w-0', dialog ? 'flex-1 pt-1' : 'mt-4 w-full')}>
              {badge ? (
                <Badge
                  tone={badge === '발매 예정' ? 'info' : 'accent'}
                  label={t(badge)}
                  className="mb-2"
                />
              ) : null}
              <Text className="pr-8 text-title-3 font-bold text-foreground">{shown.title}</Text>
              <Pressable
                onPress={() => {
                  onClose();
                  router.push(`/artist/${shown.artistId}` as Href);
                }}
                accessibilityRole="link"
                accessibilityLabel={t('{name} 아티스트 보기', { name: artistName })}
                className="-mx-2 mt-3 min-h-11 flex-row items-center gap-2.5 self-start rounded-full py-1 pl-1 pr-2 active:bg-surface-2 web:hover:bg-surface-2">
                <EntityThumb
                  name={artistName}
                  image={shown.artistImageUrl}
                  shape="circle"
                  size={28}
                />
                <View>
                  <Text className="text-body-sm font-semibold text-foreground">{artistName}</Text>
                  {shown.artistCategory ? (
                    <Text variant="caption" className={cn('text-foreground-subtle', small)}>
                      {getArtistCategoryLabel(shown.artistCategory)}
                    </Text>
                  ) : null}
                </View>
                <Icon as={ChevronRightIcon} size={15} className="text-foreground-subtle" />
              </Pressable>

              {facts.length > 0 ? (
                <View className="mt-4 gap-1.5">
                  {facts.map((fact) => (
                    <View key={fact.label} className="flex-row gap-3">
                      <Text variant="caption" className={cn('w-20 text-foreground-subtle', small)}>
                        {fact.label}
                      </Text>
                      <Text
                        variant="caption"
                        className={cn('min-w-0 flex-1 text-foreground', small)}>
                        {fact.value}
                      </Text>
                    </View>
                  ))}
                </View>
              ) : null}

              <FavoriteButton
                kind="recordings"
                id={shown.id}
                name={shown.title}
                variant="labeled"
                className={cn('mt-5 self-start', !dialog && 'px-5')}
              />
            </View>
          </View>

          <View className="mt-6 h-px bg-border" />
          {/* 이 앨범이 쓰인 비교 영상. 이어진 영상이 없으면 이 칸은 없다 */}
          <AlbumCompareVideos
            recordingId={shown.id}
            wide={dialog}
            onNavigate={(href) => {
              onClose();
              goCompare(href, {
                pathname,
                pieceId: Array.isArray(here.pieceId) ? here.pieceId[0] : here.pieceId,
              });
            }}
          />
          <Text
            variant="caption"
            className={cn('mb-2 mt-4 font-semibold text-foreground-subtle', small)}>
            {t('들으러 가기')}
          </Text>
          {links.length === 0 ? (
            <Text variant="caption" className={small}>
              {t(
                '연결된 스트리밍 링크가 아직 없습니다. 쓰는 음악 앱에서 앨범 이름으로 찾아 주세요.'
              )}
            </Text>
          ) : (
            <View className="gap-2">
              {links.map((link) => (
                <Pressable
                  key={link.service}
                  onPress={() => openLink(link)}
                  accessibilityRole="link"
                  accessibilityLabel={t('{service}에서 듣기, 새 창으로 열립니다', {
                    service: link.service,
                  })}
                  className="flex-row items-center gap-3 rounded-xl border border-border px-4 py-3 active:bg-surface-2 web:transition-colors web:hover:border-border-strong web:hover:bg-surface-2">
                  <ServiceLogoFor label={link.service} size={20} />
                  <Text className="min-w-0 flex-1 text-body-sm font-semibold text-foreground">
                    {link.service}
                  </Text>
                  <Text variant="caption" className={cn('text-primary', small)}>
                    {t('듣기')}
                  </Text>
                  <Icon as={ExternalLinkIcon} size={14} className="text-primary" />
                </Pressable>
              ))}
            </View>
          )}
          <Text variant="caption" className={cn('mt-3 text-foreground-subtle', small)}>
            {t(
              '음원은 각 서비스에서 재생됩니다. 앨범 정보는 Apple Music 카탈로그를 기준으로 합니다.'
            )}
          </Text>
        </ScrollView>
      </Content>
    </Dialog>
  );
}

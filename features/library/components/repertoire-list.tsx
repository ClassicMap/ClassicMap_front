import {
  FavoriteButton,
  PerformanceFavoriteButton,
} from '@/features/library/components/favorite-button';
import { Chip } from '@/components/ui/chip';
import { EntityThumb } from '@/components/shared/entity-thumb';
import { Text } from '@/components/ui/text';
import type { FavoriteGroups, FavoriteTargetType } from '@/lib/api/client';
import {
  buildLibraryEntries,
  groupLibraryEntries,
  libraryKindLabel,
  type LibraryEntry,
  type LibraryKind,
} from '@/features/library/lib/library';
import { getLocale, msg, t, useLocale } from '@/lib/i18n';
import { useComposerAvatar } from '@/lib/query/hooks/use-composers';
import * as React from 'react';
import { Pressable, View } from 'react-native';
import { ScrollView } from '@/components/ui/scroll-view';
import { go } from '@/lib/navigation/go';

type Filter = 'all' | LibraryKind;

const FILTERS: Filter[] = ['all', 'composer', 'artist', 'piece', 'performance', 'album', 'concert'];

const FAVORITE_KIND: Record<Exclude<LibraryKind, 'performance'>, FavoriteTargetType> = {
  composer: 'composers',
  artist: 'artists',
  piece: 'pieces',
  album: 'recordings',
  concert: 'concerts',
};

/** 행 부제에 붙이는 종류 이름(단수형) */
const ENTRY_KIND_LABEL: Record<LibraryKind, string> = {
  composer: msg('kind::작곡가'),
  artist: msg('kind::연주자'),
  piece: msg('kind::작품'),
  performance: msg('kind::연주'),
  album: msg('kind::앨범'),
  concert: msg('kind::공연'),
};

function addedDay(createdAt: string): string {
  const date = new Date(createdAt);
  if (Number.isNaN(date.getTime())) return '';
  const day =
    getLocale() === 'en'
      ? date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
      : `${date.getMonth() + 1}.${date.getDate()}`;
  return t('{date} 담음', { date: day });
}

interface RepertoireListProps {
  favorites: FavoriteGroups;
  /** 내 레퍼토리면 행마다 빼기 버튼을 둔다. 남의 공개 프로필에서는 끈다 */
  editable?: boolean;
  /** 표시할 최대 행 수. 넘치면 onShowAll로 전체 보기를 연다 */
  limit?: number;
  onShowAll?: () => void;
  /** 처음 고를 종류 (주소의 ?kind= 등). 바뀌면 따라간다 */
  initialFilter?: LibraryKind;
}

/**
 * 레퍼토리 목록: 종류 칩 + 행 (레퍼토리 탭·마이페이지·공개 프로필이 같이 쓴다).
 * '전체'에서는 작곡가·연주자·작품·연주·앨범·공연 묶음으로 나눠 보여 주고, 묶음 안은 최근에 담은 순서다.
 */
export function RepertoireList({
  favorites,
  editable = false,
  limit,
  onShowAll,
  initialFilter,
}: RepertoireListProps) {
  const { locale } = useLocale();
  const [filter, setFilter] = React.useState<Filter>(initialFilter ?? 'all');
  // 주소의 ?kind= 가 바뀐 때만 칩을 옮긴다. effect 로 두면 앱에서 상세를 보고 돌아올 때(탭이 가려졌다
  // 다시 보이면 effect 가 다시 돈다) 사용자가 고른 칩이 주소의 종류로 되돌아갔다
  const [appliedInitial, setAppliedInitial] = React.useState(initialFilter);
  if (initialFilter !== appliedInitial) {
    setAppliedInitial(initialFilter);
    if (initialFilter) setFilter(initialFilter);
  }
  const entries = React.useMemo(() => buildLibraryEntries(favorites), [favorites, locale]);
  const counts = React.useMemo(() => {
    const map: Record<Filter, number> = {
      all: entries.length,
      composer: 0,
      artist: 0,
      piece: 0,
      performance: 0,
      album: 0,
      concert: 0,
    };
    for (const entry of entries) map[entry.kind] += 1;
    return map;
  }, [entries, locale]);
  const filtered = filter === 'all' ? entries : entries.filter((entry) => entry.kind === filter);
  const visible = limit ? filtered.slice(0, limit) : filtered;

  return (
    <View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerClassName="gap-2">
        {FILTERS.filter((key) => key === 'all' || counts[key] > 0).map((key) => (
          <Chip
            key={key}
            label={key === 'all' ? t('전체') : libraryKindLabel(key)}
            count={counts[key]}
            selected={filter === key}
            onPress={() => setFilter(key)}
          />
        ))}
      </ScrollView>
      {filter === 'all' ? (
        groupLibraryEntries(visible).map((section) => (
          <View key={section.kind} className="mt-5">
            <Pressable
              onPress={() => setFilter(section.kind)}
              accessibilityRole="button"
              accessibilityLabel={t('{label}만 보기', { label: t(section.label) })}
              className="mb-1 flex-row items-baseline gap-2 self-start">
              <Text className="text-body-sm font-semibold text-foreground">{t(section.label)}</Text>
              <Text variant="caption" className="text-foreground-subtle">
                {counts[section.kind]}
              </Text>
            </Pressable>
            {section.entries.map((entry) => (
              <RepertoireRow
                key={entry.key}
                entry={entry}
                grouped
                editable={editable}
                onPress={() => go(entry.href)}
              />
            ))}
          </View>
        ))
      ) : (
        <View className="mt-3">
          {visible.map((entry) => (
            <RepertoireRow
              key={entry.key}
              entry={entry}
              editable={editable}
              onPress={() => go(entry.href)}
            />
          ))}
        </View>
      )}
      {limit && filtered.length > limit && onShowAll ? (
        <Pressable
          onPress={onShowAll}
          accessibilityRole="link"
          className="mt-2 self-start px-1 py-1.5">
          <Text variant="label" className="text-foreground-muted">
            {t('{count}개 모두 보기', { count: filtered.length })}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

interface RepertoireRowProps {
  entry: LibraryEntry;
  editable: boolean;
  onPress: () => void;
  /** 묶음 제목 아래에서는 종류를 다시 적지 않는다 */
  grouped?: boolean;
}

function RepertoireRow({ entry, editable, onPress, grouped = false }: RepertoireRowProps) {
  useLocale();
  const meta =
    grouped || entry.kind === 'composer' || entry.kind === 'artist'
      ? entry.subtitle
      : `${t(ENTRY_KIND_LABEL[entry.kind])} · ${entry.subtitle}`;
  const image = useComposerAvatar(entry.composerId, entry.image);
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="link"
      className="-mx-2 min-h-16 flex-row items-center gap-3 rounded-md px-2 py-2 active:bg-surface-2 web:hover:bg-surface-2">
      <EntityThumb
        name={entry.title}
        image={image}
        shape={entry.shape}
        size={48}
        aspect={entry.kind === 'concert' ? 4 / 3 : 1}
      />
      <View className="min-w-0 flex-1">
        <Text numberOfLines={1} className="text-body font-semibold text-foreground">
          {entry.title}
        </Text>
        <Text variant="caption" numberOfLines={1} className="mt-0.5">
          {[meta, addedDay(entry.createdAt)].filter(Boolean).join(' · ')}
        </Text>
      </View>
      {!editable ? null : entry.kind === 'performance' ? (
        entry.performance ? (
          <PerformanceFavoriteButton target={entry.performance} name={entry.title} />
        ) : null
      ) : (
        <FavoriteButton kind={FAVORITE_KIND[entry.kind]} id={entry.id} name={entry.title} />
      )}
    </Pressable>
  );
}

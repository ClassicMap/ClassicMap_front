import type { FavoriteGroups, FavoritePerformanceItem } from '@/lib/api/client';
import { getArtistCategoryLabel } from '@/lib/design/artist-category';
import { msg, t } from '@/lib/i18n';

export type LibraryKind = 'composer' | 'artist' | 'piece' | 'performance' | 'album' | 'concert';

export interface LibraryEntry {
  key: string;
  /** 즐겨찾기 대상 id (kind별 테이블의 id) */
  id: number;
  kind: LibraryKind;
  title: string;
  subtitle: string;
  image?: string | null;
  /** 작품이면 작곡가. 목록에 초상이 없을 때 작곡가 초상을 찾는 데 쓴다 */
  composerId?: number;
  /** 사람은 원, 콘텐츠는 사각 */
  shape: 'circle' | 'square';
  href: string;
  createdAt: string;
  /** 연주면 담기·빼기에 쓰는 (작품, 원본 영상) 쌍. id 만으로는 가릴 수 없다 */
  performance?: { pieceId: number; sourceId: number };
}

const KIND_LABEL: Record<LibraryKind, string> = {
  composer: msg('작곡가'),
  artist: msg('연주자'),
  piece: msg('작품'),
  performance: msg('연주'),
  album: msg('앨범'),
  concert: msg('공연'),
};

/** 종류 이름(복수형 표기). 묶음 제목 `section.label` 은 한국어 원문 그대로 두고 쓰는 쪽에서 t() 로 옮긴다 */
export function libraryKindLabel(kind: LibraryKind): string {
  return t(KIND_LABEL[kind]);
}

function shortDate(date: string): string {
  const [, month, day] = date.split('-');
  return month && day ? `${Number(month)}.${Number(day)}` : date;
}

/**
 * 담은 연주를 누르면 그 작품 비교 화면에서 그 연주를 고른 채 연다.
 * 내려간 연주는 고를 연주가 없어 작품 비교 화면만 연다
 */
export function performanceHref(item: FavoritePerformanceItem): string {
  const base = `/compare?composerId=${item.composerId}&pieceId=${item.pieceId}`;
  return item.available && item.sectorId && item.performanceId
    ? `${base}&sectorId=${item.sectorId}&performanceId=${item.performanceId}`
    : base;
}

export function getFavoriteCount(favorites: FavoriteGroups): number {
  return (
    favorites.composers.length +
    favorites.artists.length +
    favorites.pieces.length +
    favorites.concerts.length +
    (favorites.recordings?.length ?? 0) +
    (favorites.performances?.length ?? 0)
  );
}

/** 즐겨찾기 묶음(작곡가·연주자·작품·연주·앨범·공연)을 하나의 레퍼토리 목록으로. 최근에 담은 것이 위로 온다. */
export function buildLibraryEntries(favorites: FavoriteGroups): LibraryEntry[] {
  const entries: LibraryEntry[] = [
    ...favorites.composers.map((item) => ({
      key: `composer-${item.composerId}`,
      id: item.composerId,
      kind: 'composer' as const,
      title: item.name,
      // 종류는 묶음 제목이 알려 주니 부제에는 시대를 적는다
      subtitle: item.period ? t(item.period) : t('kind::작곡가'),
      image: item.avatarUrl,
      shape: 'circle' as const,
      href: `/composer/${item.composerId}`,
      createdAt: item.createdAt,
    })),
    ...favorites.artists.map((item) => ({
      key: `artist-${item.artistId}`,
      id: item.artistId,
      kind: 'artist' as const,
      title: item.name,
      subtitle: getArtistCategoryLabel(item.category),
      image: item.imageUrl,
      shape: 'circle' as const,
      href: `/artist/${item.artistId}`,
      createdAt: item.createdAt,
    })),
    ...favorites.pieces.map((item) => ({
      key: `piece-${item.pieceId}`,
      id: item.pieceId,
      kind: 'piece' as const,
      title: item.title,
      subtitle: item.composerName,
      image: item.composerAvatarUrl ?? null,
      composerId: item.composerId,
      shape: 'square' as const,
      href: `/compare?composerId=${item.composerId}&pieceId=${item.pieceId}`,
      createdAt: item.createdAt,
    })),
    ...(favorites.performances ?? []).map((item) => ({
      key: `performance-${item.pieceId}-${item.sourceId}`,
      id: item.sourceId,
      kind: 'performance' as const,
      // 「연주자 · 작품」: 이름 줄은 연주자, 부제는 작품
      title: item.artistName ?? t('연주자 정보 없음'),
      subtitle: item.available ? item.pieceTitle : `${item.pieceTitle} · ${t('내려간 연주')}`,
      image: item.artistImageUrl ?? null,
      shape: 'circle' as const,
      href: performanceHref(item),
      createdAt: item.createdAt,
      performance: { pieceId: item.pieceId, sourceId: item.sourceId },
    })),
    ...(favorites.recordings ?? []).map((item) => ({
      key: `album-${item.recordingId}`,
      id: item.recordingId,
      kind: 'album' as const,
      title: item.title,
      subtitle: item.artistName,
      image: item.coverUrl ?? null,
      shape: 'square' as const,
      href: `/albums?album=${item.recordingId}`,
      createdAt: item.createdAt,
    })),
    ...favorites.concerts.map((item) => ({
      key: `concert-${item.concertId}`,
      id: item.concertId,
      kind: 'concert' as const,
      title: item.title,
      subtitle: [shortDate(item.startDate), item.facilityName].filter(Boolean).join(' '),
      image: item.posterUrl,
      shape: 'square' as const,
      href: `/concert/${item.concertId}`,
      createdAt: item.createdAt,
    })),
  ];
  return entries.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/** 레퍼토리 묶음 순서: 사람(작곡가·연주자) 먼저, 그다음 작품·연주·앨범·공연 */
export const LIBRARY_KIND_ORDER: readonly LibraryKind[] = [
  'composer',
  'artist',
  'piece',
  'performance',
  'album',
  'concert',
];

export interface LibrarySection {
  kind: LibraryKind;
  label: string;
  /** 보여 줄 행 (limit 이 있으면 잘린 것) */
  entries: LibraryEntry[];
  /** 이 묶음 전체 개수 */
  total: number;
}

/**
 * 담은 순서 목록을 종류별 묶음으로 나눈다. 묶음 안에서는 받은 순서(최근에 담은 것 먼저)를 지킨다.
 * perSection 을 주면 묶음마다 그만큼만 남긴다. 빈 묶음은 뺀다.
 */
export function groupLibraryEntries(
  entries: readonly LibraryEntry[],
  perSection?: number
): LibrarySection[] {
  return LIBRARY_KIND_ORDER.map((kind) => {
    const all = entries.filter((entry) => entry.kind === kind);
    return {
      kind,
      label: KIND_LABEL[kind],
      entries: perSection === undefined ? all : all.slice(0, perSection),
      total: all.length,
    };
  }).filter((section) => section.total > 0);
}

export function isLibraryKind(value: string | undefined): value is LibraryKind {
  return value !== undefined && (LIBRARY_KIND_ORDER as readonly string[]).includes(value);
}

/** 종류별로 레퍼토리에 담긴 id. 목록에서 '담긴 것' 표시와 위로 올리기에 쓴다 */
export interface RepertoireIds {
  composers: ReadonlySet<number>;
  artists: ReadonlySet<number>;
  pieces: ReadonlySet<number>;
  concerts: ReadonlySet<number>;
  recordings: ReadonlySet<number>;
}

export const EMPTY_REPERTOIRE_IDS: RepertoireIds = {
  composers: new Set(),
  artists: new Set(),
  pieces: new Set(),
  concerts: new Set(),
  recordings: new Set(),
};

export function toRepertoireIds(favorites: FavoriteGroups | undefined): RepertoireIds {
  if (!favorites) return EMPTY_REPERTOIRE_IDS;
  return {
    composers: new Set(favorites.composers.map((item) => item.composerId)),
    artists: new Set(favorites.artists.map((item) => item.artistId)),
    pieces: new Set(favorites.pieces.map((item) => item.pieceId)),
    concerts: new Set(favorites.concerts.map((item) => item.concertId)),
    recordings: new Set((favorites.recordings ?? []).map((item) => item.recordingId)),
  };
}

/** 레퍼토리에 담긴 것을 앞으로. 나머지 순서는 그대로 둔다 (안정 정렬) */
export function repertoireFirst<T>(items: readonly T[], isInRepertoire: (item: T) => boolean): T[] {
  const picked: T[] = [];
  const rest: T[] = [];
  for (const item of items) (isInRepertoire(item) ? picked : rest).push(item);
  return picked.length === 0 ? [...items] : [...picked, ...rest];
}

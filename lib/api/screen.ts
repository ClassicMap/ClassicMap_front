import { pick } from '@/lib/i18n';
import { API_BASE_URL } from '@/lib/api/client';
import type {
  FeaturedScreenCue,
  PieceScreenCue,
  ScreenCue,
  ScreenCueEvidence,
  ScreenCueListen,
  ScreenCueUsage,
  ScreenOfficialClip,
  ScreenStreamingLinks,
  ScreenTitleDetail,
  ScreenTitleKind,
  ScreenTitlePage,
  ScreenTitleSummary,
  ScreenWork,
  ScreenWorkPage,
} from '@/types/models';

export const SCREEN_TITLE_KINDS: readonly ScreenTitleKind[] = ['MOVIE', 'SERIES', 'ANIME'];
const USAGES: readonly ScreenCueUsage[] = ['SCORE', 'SOURCE', 'PERFORMED', 'TITLES'];
/** YouTube 영상 id 꼴 */
const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function optionalText(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value : null;
}

function optionalNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

/** TMDB 파일 경로("/abc.jpg")만 받는다. 주소는 화면이 크기를 골라 만든다 */
function posterPath(value: unknown): string | null {
  const path = optionalText(value);
  return path && /^\/[A-Za-z0-9._-]+\.(jpg|png|webp)$/.test(path) ? path : null;
}

function oneOf<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === 'string' && (allowed as readonly string[]).includes(value)
    ? (value as T)
    : fallback;
}

/**
 * 곡이 영화에서 어떻게 쓰였는지. null 이나 빠짐은 「쓰임 모름」이라 null 이다.
 * 모르는 값(뒤에 서버가 새 쓰임을 더한 경우 등)도 null 로 두어, 틀린 라벨 대신 라벨을 숨긴다.
 */
export function cueUsage(value: unknown): ScreenCueUsage | null {
  return typeof value === 'string' && (USAGES as readonly string[]).includes(value)
    ? (value as ScreenCueUsage)
    : null;
}

/** 작품 한 줄. 영어판은 영어 제목·작품 정보 줄(creditLineEn)이 있으면 그것을 쓴다 */
export function parseSummary(item: Record<string, unknown>): ScreenTitleSummary {
  return {
    id: Number(item.id),
    slug: text(item.slug),
    kind: oneOf(item.kind, SCREEN_TITLE_KINDS, 'MOVIE'),
    titleKo: pick(text(item.titleKo), optionalText(item.titleEn)),
    titleOriginal: optionalText(item.titleOriginal),
    releaseYear: optionalNumber(item.releaseYear),
    countryCode: optionalText(item.countryCode),
    creditLine: pick(optionalText(item.creditLine), optionalText(item.creditLineEn)) ?? null,
    posterPath: posterPath(item.posterPath),
    cueCount: Number(item.cueCount ?? 0),
  };
}

function parsePage(payload: unknown): ScreenTitlePage {
  if (!isRecord(payload) || !Array.isArray(payload.items)) {
    throw new Error('영화 목록 응답 형식이 올바르지 않습니다.');
  }
  return {
    items: payload.items.filter(isRecord).map(parseSummary),
    hasMore: payload.hasMore === true,
  };
}

/** 장면 클립. match 가 없던 옛 응답은 관련 영상으로 보고 재생하지 않는다 */
function parseClip(value: unknown): ScreenOfficialClip | null {
  if (!isRecord(value) || typeof value.videoId !== 'string' || !VIDEO_ID.test(value.videoId)) {
    return null;
  }
  return {
    videoId: value.videoId,
    startSec: Math.max(0, Math.floor(Number(value.startSec ?? 0)) || 0),
    channel: text(value.channel),
    title: text(value.title),
    match: value.match === 'scene' ? 'scene' : 'related',
  };
}

function parseEvidence(value: unknown): ScreenCueEvidence[] {
  if (!Array.isArray(value)) return [];
  return value.filter(isRecord).flatMap((item) => {
    const grade = item.grade === '1' || item.grade === '2' ? item.grade : null;
    const url = text(item.url);
    if (!grade || !/^https?:\/\//.test(url)) return [];
    return [{ grade, kind: text(item.kind), url, note: text(item.note) }];
  });
}

function parseLinks(value: unknown): ScreenStreamingLinks {
  const links = isRecord(value) ? value : {};
  return {
    appleMusicUrl: optionalText(links.appleMusicUrl),
    spotifyUrl: optionalText(links.spotifyUrl),
    youtubeMusicUrl: optionalText(links.youtubeMusicUrl),
  };
}

function parseListen(value: unknown): ScreenCueListen {
  if (!isRecord(value)) return { kind: 'none' };
  if (value.kind === 'sector' && typeof value.sectorId === 'number') {
    return {
      kind: 'sector',
      sectorId: value.sectorId,
      readyPerformanceCount: Number(value.readyPerformanceCount ?? 0),
    };
  }
  if (value.kind === 'piece') return { kind: 'piece' };
  if (value.kind === 'external') return { kind: 'external', links: parseLinks(value.links) };
  return { kind: 'none' };
}

/** 곡 줄 하나. 장면을 모르는 곡은 sceneNote 가 null 이다(빈 글도 null 로 본다) */
export function parseCue(item: Record<string, unknown>): ScreenCue {
  return {
    id: Number(item.id),
    order: Number(item.order ?? 0),
    episodeLabel: optionalText(item.episodeLabel),
    composerId: optionalNumber(item.composerId),
    composerName: pick(text(item.composerName), optionalText(item.composerNameEn)),
    pieceId: optionalNumber(item.pieceId),
    workTitle: pick(text(item.workTitle), optionalText(item.workTitleEn)),
    partLabel: pick(optionalText(item.partLabel), optionalText(item.partLabelEn)) ?? null,
    usage: cueUsage(item.usage),
    arranged: item.arranged === true,
    approxAtSec: optionalNumber(item.approxAtSec),
    sceneNote: pick(optionalText(item.sceneNote), optionalText(item.sceneNoteEn)) ?? null,
    spoiler: item.spoiler === true,
    officialClip: parseClip(item.officialClip),
    evidence: parseEvidence(item.evidence),
    listen: parseListen(item.listen),
  };
}

/** 연결이 멈추면 끝없이 기다리지 않고 '다시 시도'를 보인다 */
const REQUEST_TIMEOUT_MS = 10_000;

async function get(path: string, failure: string): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const response = await fetch(`${API_BASE_URL}${path}`, { signal: controller.signal });
    if (!response.ok) throw new Error(`${failure} (${response.status})`);
    return await response.json();
  } finally {
    clearTimeout(timer);
  }
}

export const ScreenAPI = {
  async getTitles(
    params: { kind?: ScreenTitleKind; offset?: number; limit?: number } = {}
  ): Promise<ScreenTitlePage> {
    const query = new URLSearchParams();
    if (params.kind) query.append('kind', params.kind);
    if (params.offset) query.append('offset', String(params.offset));
    if (params.limit) query.append('limit', String(params.limit));
    const suffix = query.toString() ? `?${query.toString()}` : '';
    return parsePage(await get(`/screen-titles${suffix}`, '영화 목록을 불러오지 못했습니다.'));
  },

  async search(params: {
    q: string;
    kind?: ScreenTitleKind;
    offset?: number;
    limit?: number;
  }): Promise<ScreenTitlePage> {
    const query = new URLSearchParams({ q: params.q });
    if (params.kind) query.append('kind', params.kind);
    if (params.offset) query.append('offset', String(params.offset));
    if (params.limit) query.append('limit', String(params.limit));
    return parsePage(
      await get(`/screen-titles/search?${query.toString()}`, '영화를 찾지 못했습니다.')
    );
  },

  /** 없거나 공개되지 않은 작품이면 null */
  async getTitle(titleId: number): Promise<ScreenTitleDetail | null> {
    const response = await fetch(`${API_BASE_URL}/screen-titles/${titleId}`);
    if (response.status === 404) return null;
    if (!response.ok) throw new Error(`작품을 불러오지 못했습니다. (${response.status})`);
    const payload: unknown = await response.json();
    if (!isRecord(payload) || !Array.isArray(payload.cues)) {
      throw new Error('작품 응답 형식이 올바르지 않습니다.');
    }
    return { ...parseSummary(payload), cues: payload.cues.filter(isRecord).map(parseCue) };
  },

  async getPieceCues(pieceId: number): Promise<PieceScreenCue[]> {
    const payload = await get(
      `/pieces/${pieceId}/screen-cues`,
      '이 곡이 나온 작품을 불러오지 못했습니다.'
    );
    if (!Array.isArray(payload)) return [];
    return payload.filter(isRecord).map((item) => ({
      cueId: Number(item.cueId),
      titleId: Number(item.titleId),
      titleKo: pick(text(item.titleKo), optionalText(item.titleEn)),
      kind: oneOf(item.kind, SCREEN_TITLE_KINDS, 'MOVIE'),
      releaseYear: optionalNumber(item.releaseYear),
      posterPath: posterPath(item.posterPath),
      partLabel: pick(optionalText(item.partLabel), optionalText(item.partLabelEn)) ?? null,
      episodeLabel: optionalText(item.episodeLabel),
      sectorId: optionalNumber(item.sectorId),
      usage: cueUsage(item.usage),
    }));
  },

  async getWorks(params: { offset?: number; limit?: number } = {}): Promise<ScreenWorkPage> {
    const query = new URLSearchParams();
    if (params.offset) query.append('offset', String(params.offset));
    if (params.limit) query.append('limit', String(params.limit));
    const payload = await get(
      `/screen-works?${query.toString()}`,
      '영화에 나온 곡을 불러오지 못했습니다.'
    );
    if (!isRecord(payload) || !Array.isArray(payload.items)) {
      throw new Error('영화에 나온 곡 응답 형식이 올바르지 않습니다.');
    }
    const items: ScreenWork[] = payload.items.filter(isRecord).map((item) => ({
      composerId: optionalNumber(item.composerId),
      composerName: pick(text(item.composerName), optionalText(item.composerNameEn)),
      pieceId: optionalNumber(item.pieceId),
      workTitle: pick(text(item.workTitle), optionalText(item.workTitleEn)),
      titles: (Array.isArray(item.titles) ? item.titles : []).filter(isRecord).map((title) => ({
        titleId: Number(title.titleId),
        titleKo: pick(text(title.titleKo), optionalText(title.titleEn)),
        kind: oneOf(title.kind, SCREEN_TITLE_KINDS, 'MOVIE'),
        releaseYear: optionalNumber(title.releaseYear),
      })),
    }));
    return { items, hasMore: payload.hasMore === true };
  },

  async getFeaturedCues(limit = 12): Promise<FeaturedScreenCue[]> {
    const payload = await get(
      `/screen-cues/featured?limit=${limit}`,
      '바로 들을 대목을 불러오지 못했습니다.'
    );
    if (!Array.isArray(payload)) return [];
    return payload.filter(isRecord).map((item) => ({
      cueId: Number(item.cueId),
      titleId: Number(item.titleId),
      titleKo: pick(text(item.titleKo), optionalText(item.titleEn)),
      kind: oneOf(item.kind, SCREEN_TITLE_KINDS, 'MOVIE'),
      posterPath: posterPath(item.posterPath),
      composerId: Number(item.composerId),
      composerName: pick(text(item.composerName), optionalText(item.composerNameEn)),
      pieceId: Number(item.pieceId),
      workTitle: pick(text(item.workTitle), optionalText(item.workTitleEn)),
      partLabel: pick(optionalText(item.partLabel), optionalText(item.partLabelEn)) ?? null,
      sectorId: Number(item.sectorId),
    }));
  },
};

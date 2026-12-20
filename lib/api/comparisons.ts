import { bilingual, getLocale, pick, t } from '@/lib/i18n';
import { isPieceGenre, type PieceGenre } from '@/lib/design/genre-palette';
import { API_BASE_URL, authenticatedFetch } from '@/lib/api/client';
import { parseTonality } from '@/lib/api/notation';
import {
  parseMedia,
  parseMediaPartInfo,
  playableRange,
  withinRange,
} from '@/lib/api/comparison-media';
import type {
  ArtistComparisonItem,
  ArtistComparisonPage,
  ComparisonGenreSummary,
  ClipAlignment,
  ClipStatus,
  ComparisonPerformance,
  ComparisonPerformancePage,
  ComparisonPiece,
  ComparisonSector,
  FeaturedPair,
  FeaturedPairFileMoment,
  FeaturedPairMoment,
  FileMoment,
  MediaRange,
  ListeningMoment,
  LoudnessProfile,
  PerformanceCredit,
  PerformanceCreditRole,
  PerformanceListeningNote,
} from '@/types/models';

const CLIP_STATUSES: ReadonlySet<string> = new Set([
  'pending',
  'queued',
  'generating',
  'ready',
  'failed',
  'retired',
]);

const CREDIT_ROLES: ReadonlySet<string> = new Set([
  'soloist',
  'conductor',
  'orchestra',
  'ensemble',
  'accompanist',
  'vocalist',
  'other',
]);

interface ApiComparisonPerformance {
  id: number;
  sourceId: number;
  sectorId: number;
  pieceId: number;
  pieceTitle: string;
  composerId: number;
  composerName: string;
  sectorName: string;
  startMs: number;
  endMs: number;
  clipStatus: ClipStatus;
  clipUrl?: string | null;
  videoId?: string | null;
  credits: ApiPerformanceCredit[];
}

interface ApiPerformanceCredit {
  artistId: number;
  artistName: string;
  imageUrl?: string | null;
  role: PerformanceCreditRole;
  isPrimary: boolean;
  displayOrder: number;
}

interface ApiComparisonPerformancePage {
  items: ApiComparisonPerformance[];
  nextCursor?: string | null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function devWarn(message: string) {
  if (typeof __DEV__ !== 'undefined' && __DEV__) console.warn(message);
}

/**
 * 목록을 항목마다 따로 읽는다. 모양이 틀린 항목(모르는 상태 값, 빠진 칸 …)은 그 항목만 버리고 나머지는 보인다.
 * 서버가 새 값·새 칸을 먼저 내보내도 옛 앱의 목록 전체가 깨지지 않게 하려고 한다.
 * - `parse` 가 null 을 돌려주면 일부러 거른 것(모르는 장르 등)이라 세지 않는다. 오류로 버린 것만 개발 빌드에서 알린다.
 * - 항목이 있었는데 하나도 못 읽었으면 던진다(`whenAllFail: 'throw'`). 서버가 칸 이름을 바꿨을 때 빈 목록으로
 *   성공해 「없어요」로 보이지 않고 오류(다시 시도)로 가게 한다. 곁들이는 줄(얼굴·초상)은 'empty' 로 빈 목록을 받는다
 */
export function parseEach<T>(
  items: readonly unknown[],
  parse: (value: unknown) => T | null,
  label: string,
  { whenAllFail = 'throw' }: { whenAllFail?: 'throw' | 'empty' } = {}
): T[] {
  const parsed: T[] = [];
  let failed = 0;
  for (const item of items) {
    try {
      const value = parse(item);
      if (value !== null) parsed.push(value);
    } catch {
      failed += 1;
    }
  }
  if (failed > 0 && parsed.length === 0 && whenAllFail === 'throw') {
    throw new Error(`${label} 응답을 하나도 읽지 못했습니다. (${failed}개)`);
  }
  if (failed > 0) devWarn(`[api] ${label}: 읽지 못한 항목 ${failed}개를 건너뜀`);
  return parsed;
}

/** 비교 연주 목록을 읽는 동안 건너뛴 크레딧 줄 수. 목록마다 한 번만 알린다 */
let skippedCredits = 0;

function parseComparisons(items: readonly unknown[]): ComparisonPerformance[] {
  skippedCredits = 0;
  try {
    return parseEach(items, parseComparison, 'comparison-performances');
  } finally {
    if (skippedCredits > 0) {
      devWarn(`[api] comparison-performances: 읽지 못한 크레딧 ${skippedCredits}줄을 건너뜀`);
    }
    skippedCredits = 0;
  }
}

/**
 * 연주의 크레딧. 주 연주자가 아닌 줄(`isPrimary: false`)은 모르는 역할이거나 모양이 틀리면 그 줄만 뺀다.
 * 주 연주자 줄이거나 주 연주자인지 알 수 없는 줄을 못 읽으면 연주째 버린다(던진다). 지휘자 같은 다른 이름을
 * 주 연주자로 올려 보이는 것보다 카드 하나가 빠지는 게 낫다. 남는 크레딧이 없어도 보일 이름이 없어 버린다
 */
function parseCredits(values: readonly unknown[]): PerformanceCredit[] {
  const credits: PerformanceCredit[] = [];
  for (const value of values) {
    let credit: PerformanceCredit | null = null;
    try {
      credit = parseCredit(value);
    } catch {
      credit = null;
    }
    if (credit) {
      credits.push(credit);
      continue;
    }
    if (!isRecord(value) || value.isPrimary !== false) {
      throw new Error('비교영상 응답의 주 연주자 크레딧을 읽을 수 없습니다.');
    }
    skippedCredits += 1;
  }
  if (values.length > 0 && credits.length === 0) {
    throw new Error('비교영상 응답에 읽을 수 있는 크레딧이 없습니다.');
  }
  return credits.sort((left, right) => left.displayOrder - right.displayOrder);
}

function requireInteger(value: unknown, field: string): number {
  if (!Number.isInteger(value) || Number(value) <= 0) {
    throw new Error(`비교영상 응답의 ${field} 값이 올바르지 않습니다.`);
  }
  return Number(value);
}

function requireNumber(value: unknown, field: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new Error(`비교영상 응답의 ${field} 값이 올바르지 않습니다.`);
  }
  return value;
}

function requireString(value: unknown, field: string): string {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new Error(`비교영상 응답의 ${field} 값이 올바르지 않습니다.`);
  }
  return value;
}

/** 크레딧 한 줄. 모르는 역할이면 그 줄만 버린다(null) */
function parseCredit(value: unknown): PerformanceCredit | null {
  if (!isRecord(value)) {
    throw new Error('비교영상 크레딧 응답이 객체가 아닙니다.');
  }
  const role = requireString(value.role, 'credits.role');
  if (!CREDIT_ROLES.has(role)) return null;
  if (typeof value.isPrimary !== 'boolean') {
    throw new Error('비교영상 응답의 credits.isPrimary 값이 올바르지 않습니다.');
  }

  const artistName = bilingual(
    requireString(value.artistName, 'credits.artistName'),
    optionalString(value.artistNameEn)
  );
  return {
    names: { artistName },
    artistId: requireInteger(value.artistId, 'credits.artistId'),
    artistName: pick(artistName.ko, artistName.en),
    imageUrl: optionalString(value.imageUrl),
    displayOrder: requireNumber(value.displayOrder, 'credits.displayOrder'),
    isPrimary: value.isPrimary,
    role: role as PerformanceCreditRole,
  };
}

function parseMoment(value: unknown): ListeningMoment | null {
  if (!isRecord(value)) return null;
  const label = optionalString(value.label);
  const offsetMs = value.offsetMs;
  if (!label || typeof offsetMs !== 'number' || !Number.isFinite(offsetMs) || offsetMs < 0)
    return null;
  // 들을 곳 이름(절정·가장 여린 곳 …)은 정해진 낱말이라 사전으로 옮긴다
  return { offsetMs, label: t(`moment::${label}`) };
}

/** 원본 좌표 들을 곳. 모양이 틀린 것은 그 하나만 버린다 */
function parseFileMoment(value: unknown): FileMoment | null {
  if (!isRecord(value)) return null;
  const label = optionalString(value.label);
  const atMs = value.atMs;
  if (!label || typeof atMs !== 'number' || !Number.isInteger(atMs) || atMs < 0) return null;
  return { atMs, label: t(`moment::${label}`) };
}

function fileMoments(value: unknown): FileMoment[] {
  return (Array.isArray(value) ? value : [])
    .map(parseFileMoment)
    .filter((moment): moment is FileMoment => moment !== null);
}

/**
 * 큐레이션 글은 없거나 모양이 틀리면 null 로 둔다. 글 하나 때문에 비교 화면 전체가
 * 깨지지 않게 하려고 한다. 들을 곳은 하나씩 걸러 맞는 것만 남긴다.
 */
function parseNote(value: unknown, playable: MediaRange): PerformanceListeningNote | null {
  if (!isRecord(value)) return null;
  const headline = pick(optionalString(value.headline), optionalString(value.headlineEn));
  const body = pick(optionalString(value.body), optionalString(value.bodyEn));
  if (!headline || !body) return null;
  return {
    headline,
    body,
    moments: (Array.isArray(value.moments) ? value.moments : [])
      .map(parseMoment)
      .filter((moment): moment is ListeningMoment => moment !== null),
    // 이 연주로 들을 수 없는 곳(media 가 없을 때 띠 밖)은 버린다
    fileMoments: withinRange(fileMoments(value.fileMoments), playable),
    facts: noteFacts(value),
  };
}

/** 사실 태그. 영어판이면 영어 태그(factsEn, 한국어와 같은 수일 때만)를 쓴다 */
function noteFacts(value: Record<string, unknown>): string[] {
  const clean = (list: unknown): string[] =>
    (Array.isArray(list) ? list : []).filter(
      (fact): fact is string => typeof fact === 'string' && fact.trim() !== ''
    );
  const facts = clean(value.facts);
  const factsEn = clean(value.factsEn);
  return getLocale() === 'en' && factsEn.length === facts.length && factsEn.length > 0
    ? factsEn
    : facts;
}

function finiteNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

/** 곡선이 없거나 모양이 틀리면 null. 노트처럼 곡선 하나 때문에 화면이 깨지지 않게 한다 */
function parseLoudness(value: unknown): LoudnessProfile | null {
  if (!isRecord(value) || !Array.isArray(value.curveRelDb)) return null;
  const stepMs = finiteNumber(value.stepMs);
  const startRelDb = finiteNumber(value.startRelDb);
  const peakMs = finiteNumber(value.peakMs);
  const peakRatio = finiteNumber(value.peakRatio);
  const rangeDb = finiteNumber(value.rangeDb);
  const curveRelDb = value.curveRelDb.map(finiteNumber);
  if (
    stepMs === null ||
    stepMs <= 0 ||
    startRelDb === null ||
    peakMs === null ||
    peakRatio === null ||
    rangeDb === null ||
    curveRelDb.length < 2 ||
    curveRelDb.some((point) => point === null)
  ) {
    return null;
  }
  return { stepMs, curveRelDb: curveRelDb as number[], startRelDb, peakMs, peakRatio, rangeDb };
}

function parseAlignment(value: unknown): ClipAlignment | null {
  if (!isRecord(value) || !Array.isArray(value.positionsMs)) return null;
  const referencePerformanceId = finiteNumber(value.referencePerformanceId);
  const stepMs = finiteNumber(value.stepMs);
  const positionsMs = value.positionsMs.map(finiteNumber);
  if (
    referencePerformanceId === null ||
    !Number.isInteger(referencePerformanceId) ||
    stepMs === null ||
    stepMs <= 0 ||
    positionsMs.length < 2 ||
    positionsMs.some(
      (point, index) => point === null || (index > 0 && point < (positionsMs[index - 1] ?? 0))
    )
  ) {
    return null;
  }
  return { referencePerformanceId, stepMs, positionsMs: positionsMs as number[] };
}

function parseFeaturedPair(value: unknown): FeaturedPair | null {
  if (!isRecord(value) || !Array.isArray(value.performanceIds) || value.performanceIds.length !== 2)
    return null;
  const [a, b] = value.performanceIds;
  const title = pick(optionalString(value.title), optionalString(value.titleEn));
  const note = pick(optionalString(value.note), optionalString(value.noteEn));
  if (!Number.isInteger(a) || !Number.isInteger(b) || a === b || !title || !note) return null;
  const ids: [number, number] = [Number(a), Number(b)];
  const moments = (Array.isArray(value.moments) ? value.moments : []).flatMap(
    (item): FeaturedPairMoment[] => {
      const moment = parseMoment(item);
      if (!moment || !isRecord(item) || !ids.includes(Number(item.performanceId))) return [];
      return [{ ...moment, performanceId: Number(item.performanceId) }];
    }
  );
  const pairFileMoments = (Array.isArray(value.fileMoments) ? value.fileMoments : []).flatMap(
    (item): FeaturedPairFileMoment[] => {
      const moment = parseFileMoment(item);
      if (!moment || !isRecord(item) || !ids.includes(Number(item.performanceId))) return [];
      return [{ ...moment, performanceId: Number(item.performanceId) }];
    }
  );
  return { performanceIds: ids, title, note, moments, fileMoments: pairFileMoments };
}

function parseComparison(value: unknown): ComparisonPerformance {
  if (!isRecord(value)) {
    throw new Error('비교영상 응답이 객체가 아닙니다.');
  }

  const clipStatus = requireString(value.clipStatus, 'clipStatus');
  if (!CLIP_STATUSES.has(clipStatus)) {
    throw new Error(`지원하지 않는 클립 상태입니다: ${clipStatus}`);
  }
  if (!Array.isArray(value.credits)) {
    throw new Error('비교영상 응답의 credits 값이 배열이 아닙니다.');
  }

  const startMs = requireNumber(value.startMs, 'startMs');
  const endMs = requireNumber(value.endMs, 'endMs');
  // 길이 상한은 두지 않는다. 악장 전체 파일(10분이 넘기도 한다)도 같은 모양으로 온다
  if (startMs < 0 || endMs <= startMs) {
    throw new Error('비교영상 응답의 시작·종료 시간이 올바르지 않습니다.');
  }
  if (value.clipUrl !== undefined && value.clipUrl !== null && typeof value.clipUrl !== 'string') {
    throw new Error('비교영상 응답의 clipUrl 값이 올바르지 않습니다.');
  }
  if (
    value.videoId !== undefined &&
    value.videoId !== null &&
    (typeof value.videoId !== 'string' || !/^[A-Za-z0-9_-]{11}$/.test(value.videoId))
  ) {
    throw new Error('비교영상 응답의 videoId 값이 올바르지 않습니다.');
  }

  const credits = parseCredits(value.credits);
  // 틀리면 null(클립으로 튼다). 연주는 살린다
  const media = parseMedia(value.media);

  const names = {
    pieceTitle: bilingual(
      requireString(value.pieceTitle, 'pieceTitle'),
      optionalString(value.pieceTitleEn)
    ),
    composerName: bilingual(
      requireString(value.composerName, 'composerName'),
      optionalString(value.composerNameEn)
    ),
    sectorName: bilingual(
      requireString(value.sectorName, 'sectorName'),
      optionalString(value.sectorNameEn)
    ),
  };
  return {
    names,
    alignment: parseAlignment(value.alignment),
    clipStatus: clipStatus as ClipStatus,
    clipUrl:
      typeof value.clipUrl === 'string' && value.clipUrl.trim() !== '' ? value.clipUrl : undefined,
    composerId: requireInteger(value.composerId, 'composerId'),
    composerName: pick(names.composerName.ko, names.composerName.en),
    credits,
    endMs,
    id: requireInteger(value.id, 'id'),
    loudness: parseLoudness(value.loudness),
    media,
    note: parseNote(value.note, playableRange({ startMs, endMs, media })),
    pieceId: requireInteger(value.pieceId, 'pieceId'),
    pieceTitle: pick(names.pieceTitle.ko, names.pieceTitle.en),
    sectorId: requireInteger(value.sectorId, 'sectorId'),
    sectorName: pick(names.sectorName.ko, names.sectorName.en),
    sourceId: requireInteger(value.sourceId, 'sourceId'),
    startMs,
    videoId: typeof value.videoId === 'string' ? value.videoId : undefined,
    ...parseVideoRange(value.videoStartMs, value.videoEndMs),
  };
}

function parseArtistComparisonItem(value: unknown): ArtistComparisonItem {
  if (!isRecord(value)) {
    throw new Error('연주자 비교 요약 응답이 객체가 아닙니다.');
  }
  const startMs = requireNumber(value.startMs, 'startMs');
  const endMs = requireNumber(value.endMs, 'endMs');
  if (startMs < 0 || endMs <= startMs) {
    throw new Error('연주자 비교 요약의 시작·종료 시간이 올바르지 않습니다.');
  }
  if (
    value.videoId !== undefined &&
    value.videoId !== null &&
    (typeof value.videoId !== 'string' || !/^[A-Za-z0-9_-]{11}$/.test(value.videoId))
  ) {
    throw new Error('연주자 비교 요약의 videoId 값이 올바르지 않습니다.');
  }
  const names = {
    pieceTitle: bilingual(
      requireString(value.pieceTitle, 'pieceTitle'),
      optionalString(value.pieceTitleEn)
    ),
    composerName: bilingual(
      requireString(value.composerName, 'composerName'),
      optionalString(value.composerNameEn)
    ),
    sectorName: bilingual(
      requireString(value.sectorName, 'sectorName'),
      optionalString(value.sectorNameEn)
    ),
  };
  return {
    names,
    id: requireInteger(value.id, 'id'),
    sectorId: requireInteger(value.sectorId, 'sectorId'),
    pieceId: requireInteger(value.pieceId, 'pieceId'),
    pieceTitle: pick(names.pieceTitle.ko, names.pieceTitle.en),
    composerId: requireInteger(value.composerId, 'composerId'),
    composerName: pick(names.composerName.ko, names.composerName.en),
    sectorName: pick(names.sectorName.ko, names.sectorName.en),
    startMs,
    endMs,
    videoId: typeof value.videoId === 'string' ? value.videoId : undefined,
  };
}

/** 연주자 비교 요약 한 쪽. 모양이 틀린 줄은 그 줄만 뺀다 */
export function parseArtistComparisonPage(payload: unknown): ArtistComparisonPage {
  if (!isRecord(payload) || !Array.isArray(payload.items)) {
    throw new Error('연주자 비교 요약 응답 형식이 올바르지 않습니다.');
  }
  const nextCursor = payload.nextCursor;
  if (nextCursor !== undefined && nextCursor !== null && typeof nextCursor !== 'string') {
    throw new Error('연주자 비교 요약의 nextCursor 값이 올바르지 않습니다.');
  }
  return {
    items: parseEach(payload.items, parseArtistComparisonItem, 'comparison-summary'),
    nextCursor: nextCursor ?? null,
  };
}

/** YouTube 영상 안 시각. 둘 다 맞을 때만 쓰고, 없거나 이상하면 버린다(화면은 startMs 로 돌아간다) */
export function parseVideoRange(
  start: unknown,
  end: unknown
): { videoStartMs?: number; videoEndMs?: number } {
  if (
    typeof start !== 'number' ||
    typeof end !== 'number' ||
    !Number.isInteger(start) ||
    !Number.isInteger(end) ||
    start < 0 ||
    end <= start
  ) {
    return {};
  }
  return { videoStartMs: start, videoEndMs: end };
}

function parsePage(payload: unknown): ComparisonPerformancePage {
  if (Array.isArray(payload)) {
    return {
      items: parseComparisons(payload),
      nextCursor: null,
    };
  }
  if (!isRecord(payload) || !Array.isArray(payload.items)) {
    throw new Error('비교영상 목록 응답 형식이 올바르지 않습니다.');
  }

  const page = payload as unknown as ApiComparisonPerformancePage;
  if (
    page.nextCursor !== undefined &&
    page.nextCursor !== null &&
    typeof page.nextCursor !== 'string'
  ) {
    throw new Error('비교영상 목록의 nextCursor 값이 올바르지 않습니다.');
  }

  return {
    items: parseComparisons(page.items),
    nextCursor: page.nextCursor ?? null,
  };
}

function optionalString(value: unknown): string | null {
  return typeof value === 'string' && value.trim() !== '' ? value : null;
}

function parseSector(value: unknown): ComparisonSector {
  if (!isRecord(value)) {
    throw new Error('비교 섹터 응답이 객체가 아닙니다.');
  }
  const sectorName = bilingual(
    requireString(value.sectorName, 'sector.sectorName'),
    optionalString(value.sectorNameEn)
  );
  return {
    names: { sectorName },
    id: requireInteger(value.id, 'sector.id'),
    pieceId: requireInteger(value.pieceId, 'sector.pieceId'),
    sectorName: pick(sectorName.ko, sectorName.en),
    sectorNameEn: optionalString(value.sectorNameEn),
    sectorType: optionalString(value.sectorType),
    description:
      pick(optionalString(value.description), optionalString(value.descriptionEn)) ?? null,
    displayOrder: typeof value.displayOrder === 'number' ? value.displayOrder : null,
    measureStart: optionalString(value.measureStart),
    measureEnd: optionalString(value.measureEnd),
    readyPerformanceCount: requireNumber(
      value.readyPerformanceCount,
      'sector.readyPerformanceCount'
    ),
    primaryArtistCount: requireNumber(value.primaryArtistCount, 'sector.primaryArtistCount'),
    featuredPair: parseFeaturedPair(value.featuredPair),
    part: parseMediaPartInfo(value.part),
  };
}

export function parsePiece(value: unknown): ComparisonPiece {
  if (!isRecord(value)) {
    throw new Error('비교 작품 응답이 객체가 아닙니다.');
  }
  const performers = Array.isArray(value.performers) ? value.performers : [];
  const names = {
    pieceTitle: bilingual(
      requireString(value.pieceTitle, 'pieceTitle'),
      optionalString(value.pieceTitleEn)
    ),
    composerName: bilingual(
      requireString(value.composerName, 'composerName'),
      optionalString(value.composerNameEn)
    ),
  };
  return {
    names,
    pieceId: requireInteger(value.pieceId, 'pieceId'),
    pieceTitle: pick(names.pieceTitle.ko, names.pieceTitle.en),
    opusNumber: optionalString(value.opusNumber),
    composerId: requireInteger(value.composerId, 'composerId'),
    composerName: pick(names.composerName.ko, names.composerName.en),
    composerAvatarUrl: optionalString(value.composerAvatarUrl),
    sectorCount: requireNumber(value.sectorCount, 'sectorCount'),
    performerCount: requireNumber(value.performerCount, 'performerCount'),
    // 얼굴 줄은 곁들이는 것이라 틀린 사람만 뺀다
    performers: parseEach(
      performers,
      (performer) => {
        if (!isRecord(performer)) return null;
        const artistName = bilingual(
          requireString(performer.artistName, 'performers.artistName'),
          optionalString(performer.artistNameEn)
        );
        return {
          names: { artistName },
          artistId: requireInteger(performer.artistId, 'performers.artistId'),
          artistName: pick(artistName.ko, artistName.en),
          imageUrl: optionalString(performer.imageUrl),
        };
      },
      'performers',
      { whenAllFail: 'empty' }
    ),
    genre: isPieceGenre(value.genre) ? value.genre : null,
    coverVideoId: optionalString(value.coverVideoId),
    tonality: parseTonality(value.tonality),
  };
}

function parseGenreSummary(value: unknown): ComparisonGenreSummary | null {
  if (!isRecord(value) || !isPieceGenre(value.genre)) return null;
  const portraits = Array.isArray(value.portraits) ? value.portraits : [];
  return {
    genre: value.genre,
    pieceCount: requireNumber(value.pieceCount, 'genre.pieceCount'),
    portraits: parseEach(
      portraits,
      (portrait) =>
        isRecord(portrait) && typeof portrait.avatarUrl === 'string' && portrait.avatarUrl
          ? {
              composerId: requireInteger(portrait.composerId, 'genre.portraits.composerId'),
              avatarUrl: portrait.avatarUrl,
            }
          : null,
      'genre.portraits',
      { whenAllFail: 'empty' }
    ),
  };
}

export interface ComparisonPieceQuery {
  composerId?: number;
  genre?: PieceGenre;
  offset?: number;
  limit?: number;
}

/** 비교 작품 한 쪽. `received` 는 서버가 보낸 작품 수(읽지 못해 버린 것까지) */
export interface ComparisonPiecePage {
  items: ComparisonPiece[];
  received: number;
}

export const ComparisonAPI = {
  /** 장르마다 공개 비교 작품 수와 대표 초상. 모르는 장르 키는 건너뛴다 */
  async getGenreSummaries(): Promise<ComparisonGenreSummary[]> {
    const response = await authenticatedFetch(`${API_BASE_URL}/comparison-genres`);
    if (!response.ok) {
      throw new Error(`장르 목록을 불러오지 못했습니다. (${response.status})`);
    }
    const payload: unknown = await response.json();
    if (!Array.isArray(payload)) throw new Error('장르 목록 응답 형식이 올바르지 않습니다.');
    return parseEach(payload, parseGenreSummary, 'comparison-genres');
  },

  /** 비교할 수 있는 작품. 연주자가 많은 작품부터 온다. */
  async getPieces(options: ComparisonPieceQuery = {}): Promise<ComparisonPiece[]> {
    return (await ComparisonAPI.getPiecePage(options)).items;
  },

  /**
   * 비교할 수 있는 작품 한 쪽. 읽지 못해 버린 작품이 있어도 쪽이 끝났는지는 서버가 보낸 수(`received`)로 본다.
   * 받은 작품 수로 보면 하나만 버려도 목록이 거기서 끊긴다
   */
  async getPiecePage(options: ComparisonPieceQuery = {}): Promise<ComparisonPiecePage> {
    const params = new URLSearchParams({
      offset: String(options.offset ?? 0),
      limit: String(options.limit ?? 20),
    });
    if (options.composerId) params.set('composer', String(options.composerId));
    if (options.genre) params.set('genre', options.genre);
    const response = await authenticatedFetch(
      `${API_BASE_URL}/comparison-pieces?${params.toString()}`
    );
    if (!response.ok) {
      throw new Error(`비교할 수 있는 작품을 불러오지 못했습니다. (${response.status})`);
    }
    const payload: unknown = await response.json();
    if (!Array.isArray(payload)) throw new Error('비교 작품 목록 응답 형식이 올바르지 않습니다.');
    return {
      items: parseEach(payload, parsePiece, 'comparison-pieces'),
      received: payload.length,
    };
  },

  /** 작품의 공개 섹터. 작품이 없으면 null, 공개 섹터가 없으면 빈 배열. */
  async getPieceSectors(pieceId: number): Promise<ComparisonSector[] | null> {
    const response = await authenticatedFetch(
      `${API_BASE_URL}/pieces/${pieceId}/comparison-sectors`
    );
    if (response.status === 404) return null;
    if (!response.ok) {
      throw new Error(`비교 구간을 불러오지 못했습니다. (${response.status})`);
    }
    const payload: unknown = await response.json();
    if (!Array.isArray(payload)) throw new Error('비교 구간 응답 형식이 올바르지 않습니다.');
    return parseEach(payload, parseSector, 'comparison-sectors');
  },

  /** 섹터의 공개 연주. 섹터가 없으면 null. */
  async getSectorPerformances(sectorId: number): Promise<ComparisonPerformance[] | null> {
    const response = await authenticatedFetch(
      `${API_BASE_URL}/sectors/${sectorId}/comparison-performances`
    );
    if (response.status === 404) return null;
    if (!response.ok) {
      throw new Error(`구간 연주를 불러오지 못했습니다. (${response.status})`);
    }
    const payload: unknown = await response.json();
    if (!Array.isArray(payload)) throw new Error('구간 연주 응답 형식이 올바르지 않습니다.');
    return parseComparisons(payload);
  },

  async getByArtist(
    artistId: number,
    options: { cursor?: string | null; limit?: number } = {}
  ): Promise<ComparisonPerformancePage> {
    const params = new URLSearchParams({ limit: String(options.limit ?? 10) });
    if (options.cursor) {
      params.set('cursor', options.cursor);
    }

    const response = await authenticatedFetch(
      `${API_BASE_URL}/artists/${artistId}/comparison-performances?${params.toString()}`
    );
    if (response.status === 404 || response.status === 204) {
      return { items: [], nextCursor: null };
    }
    if (!response.ok) {
      throw new Error(`연주 비교 영상을 불러오지 못했습니다. (${response.status})`);
    }

    return parsePage(await response.json());
  },

  /** 연주자 화면·공연 출연자·같은 연주자 이어 듣기가 쓰는 가벼운 목록. 한 쪽 최대 100 */
  async getArtistSummary(
    artistId: number,
    options: { cursor?: string | null; limit?: number } = {}
  ): Promise<ArtistComparisonPage> {
    const params = new URLSearchParams({ limit: String(options.limit ?? 100) });
    if (options.cursor) {
      params.set('cursor', options.cursor);
    }
    const response = await authenticatedFetch(
      `${API_BASE_URL}/artists/${artistId}/comparison-summary?${params.toString()}`
    );
    if (response.status === 404 || response.status === 204) {
      return { items: [], nextCursor: null };
    }
    if (!response.ok) {
      throw new Error(`연주 비교 목록을 불러오지 못했습니다. (${response.status})`);
    }
    return parseArtistComparisonPage(await response.json());
  },
};

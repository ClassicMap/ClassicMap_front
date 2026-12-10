import type {
  ComparisonPerformance,
  FeaturedPair,
  FeaturedPairFileMoment,
  FileMoment,
  MediaFile,
  MediaLoudness,
  MediaPart,
  MediaPartConfidence,
  MediaPartInfo,
  MediaRange,
  PerformanceMedia,
} from '@/types/models';

/**
 * 비교 연주의 `media`(원본 파일 재생 정보)와 구간의 `part` 를 읽는다.
 * 곁들이는 정보라 모양이 틀려도 던지지 않는다. 재생에 쓰는 칸(파일·띠·작품 범위)이 하나라도 틀리면
 * `media` 를 통째로 null 로 두어 지금처럼 클립으로 틀게 한다. 연주는 살린다.
 * 악장 목록은 재생에 없어도 되므로 틀리면 악장만 비운다. 음량 곡선도 틀리면 곡선만 null 이다.
 */

type Fields = Record<string, unknown>;

const CONFIDENCES: readonly MediaPartConfidence[] = ['high', 'medium', 'low'];

function isRecord(value: unknown): value is Fields {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function msValue(value: unknown): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : null;
}

function idValue(value: unknown): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value > 0 ? value : null;
}

function text(value: unknown): string | null {
  return typeof value === 'string' && value.trim() !== '' ? value : null;
}

function parseRange(value: unknown): MediaRange | null {
  if (!isRecord(value)) return null;
  const startMs = msValue(value.startMs);
  const endMs = msValue(value.endMs);
  if (startMs === null || endMs === null || endMs <= startMs) return null;
  return { startMs, endMs };
}

function parseFile(value: unknown): MediaFile | null {
  if (!isRecord(value)) return null;
  const url = text(value.url);
  const range = parseRange({ startMs: value.sourceStartMs, endMs: value.sourceEndMs });
  if (!url || !url.startsWith('https://') || !range) return null;
  const size = value.sizeBytes;
  return {
    url,
    sourceStartMs: range.startMs,
    sourceEndMs: range.endMs,
    sizeBytes: typeof size === 'number' && Number.isInteger(size) && size > 0 ? size : null,
  };
}

/** 악장 이름 칸. 번호·이름은 DB 원문 그대로 둔다 */
export function parseMediaPartInfo(value: unknown): MediaPartInfo | null {
  if (!isRecord(value)) return null;
  const partId = idValue(value.partId);
  if (partId === null) return null;
  const notationPartId = idValue(value.notationPartId);
  return {
    partId,
    ordinal: idValue(value.ordinal),
    number: text(value.number),
    label: text(value.label),
    labelEn: text(value.labelEn),
    ...(notationPartId !== null ? { notationPartId } : {}),
  };
}

function parsePart(value: unknown): MediaPart | null {
  const info = parseMediaPartInfo(value);
  const range = parseRange(value);
  if (!info || !range || !isRecord(value)) return null;
  const confidence = CONFIDENCES.find((item) => item === value.confidence) ?? null;
  return { ...info, ...range, attaccaIn: value.attaccaIn === true, confidence };
}

/** 파일들이 이 범위를 빈틈없이 덮는지(시작 순으로 이어 붙여 본다) */
function covers(files: readonly MediaFile[], range: MediaRange): boolean {
  let reached = range.startMs;
  for (const file of files) {
    if (file.sourceStartMs > reached) return false;
    reached = Math.max(reached, file.sourceEndMs);
    if (reached >= range.endMs) return true;
  }
  return false;
}

/** 악장 목록. 하나라도 틀리거나 시작 순이 아니면 빈 목록(반쯤 맞는 악장 막대를 그리지 않게) */
function parseParts(value: unknown): MediaPart[] {
  if (!Array.isArray(value)) return [];
  const parts: MediaPart[] = [];
  for (const item of value) {
    const part = parsePart(item);
    const previous = parts[parts.length - 1];
    if (!part || (previous && part.startMs < previous.startMs)) return [];
    parts.push(part);
  }
  return parts;
}

function finite(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

/** 원본 파일 음량 곡선. 없거나 모양이 틀리면 null(띠 곡선으로 그린다) */
function parseMediaLoudness(value: unknown): MediaLoudness | null {
  if (!isRecord(value) || !Array.isArray(value.curveRelDb)) return null;
  const stepMs = finite(value.stepMs);
  const startMs = finite(value.startMs);
  const curveRelDb = value.curveRelDb.map(finite);
  if (stepMs === null || stepMs <= 0 || startMs === null || startMs < 0) return null;
  if (curveRelDb.length < 2 || curveRelDb.some((point) => point === null)) return null;
  return { stepMs, startMs, curveRelDb: curveRelDb as number[] };
}

/**
 * 연주의 `media`. 없거나 모양이 틀리면 null.
 * 재생에 쓰는 칸을 확인한다: 파일이 시작 순으로 작품 범위를 빈틈없이 덮고, 띠가 작품 범위 안이며,
 * 주소는 https 다(백엔드 적재기가 https 만 받는다)
 */
export function parseMedia(value: unknown): PerformanceMedia | null {
  if (!isRecord(value) || !Array.isArray(value.files) || value.files.length === 0) return null;
  const profile = text(value.profile);
  const highlight = parseRange(value.highlight);
  const work = parseRange(value.work);
  if (!profile || !highlight || !work) return null;
  if (highlight.startMs < work.startMs || highlight.endMs > work.endMs) return null;

  const files: MediaFile[] = [];
  for (const item of value.files) {
    const file = parseFile(item);
    const previous = files[files.length - 1];
    if (!file || (previous && file.sourceStartMs < previous.sourceStartMs)) return null;
    files.push(file);
  }
  if (!covers(files, work)) return null;

  return {
    profile,
    files,
    highlight,
    work,
    part: value.part === null || value.part === undefined ? null : parsePart(value.part),
    parts: parseParts(value.parts),
    loudness: parseMediaLoudness(value.loudness),
  };
}

/** 이 연주로 들을 수 있는 원본 좌표 범위: `media` 가 있으면 작품 범위, 없으면 띠(클립) */
export function playableRange(
  performance: Pick<ComparisonPerformance, 'startMs' | 'endMs' | 'media'>
): MediaRange {
  return performance.media?.work ?? { startMs: performance.startMs, endMs: performance.endMs };
}

/** 들을 수 있는 범위 안의 원본 좌표 들을 곳만 남긴다(끝 포함, 백엔드 `contains` 와 같다) */
export function withinRange<T extends FileMoment>(moments: readonly T[], range: MediaRange): T[] {
  return moments.filter((moment) => range.startMs <= moment.atMs && moment.atMs <= range.endMs);
}

/**
 * 추천 비교에서 이 연주의 원본 좌표 들을 곳. 구간 응답에는 연주의 띠·`media` 가 없어 읽을 때 거르지 못하므로
 * 연주와 함께 쓰는 곳에서 이것으로 거른다(`media` 가 없으면 띠 밖 것은 버린다)
 */
export function pairFileMomentsFor(
  pair: Pick<FeaturedPair, 'fileMoments'>,
  performance: Pick<ComparisonPerformance, 'id' | 'startMs' | 'endMs' | 'media'>
): FeaturedPairFileMoment[] {
  return withinRange(
    pair.fileMoments.filter((moment) => moment.performanceId === performance.id),
    playableRange(performance)
  );
}

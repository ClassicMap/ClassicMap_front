import { sameMoment } from '@/lib/player/focus-align';
import {
  alignedMoment,
  type AlignedWindow,
  sharedPart,
  WORK_PART_ID,
} from '@/lib/player/media-alignment';
import type { ClipAlignment, MediaAlignmentSet, MediaPart, PerformanceMedia } from '@/types/models';

/**
 * 재생 창(설계 4-1~4-3). 이번 재생이 어디서 끝나는지와 끝에서 소리를 어떻게 줄이는지를 정한다.
 * 시각은 모두 원본 좌표 초다. 재생 스토어가 고를 때 창을 정하고, 진행 알림마다 여기 함수로 판정한다.
 */

/** 원본 파일 재생 정보 가운데 트랙에 싣는 것. 스위치는 읽지 않는다(고를 때 스토어가 읽는다) */
export interface TrackMedia {
  files: { url: string; sourceStartMs: number; sourceEndMs: number }[];
  /** 하이라이트 띠. 지금은 연주의 startMs·endMs 와 같다 */
  band: { startMs: number; endMs: number };
  work: { startMs: number; endMs: number };
  part: MediaPart | null;
  parts: MediaPart[];
}

/**
 * 재생을 시작한 길.
 * - slot: 비교 화면에서 연주 카드·재생을 눌렀다. 띠에서 시작해 작품 끝까지 간다
 * - list: 대기열·재생 목록·자동 재생. 「자동 재생 범위」 설정을 따른다
 */
export type PlayPath = 'slot' | 'list';

/** 대기열·재생 목록·자동 재생이 어디까지 트는지. 하이라이트만(기본)이면 띠 끝에서 다음 곡 */
export type AutoplayRange = 'highlight' | 'full';

/** 원본 좌표 범위(초) */
export interface SecRange {
  fromSec: number;
  toSec: number;
}

/** 이번 재생이 끝나는 곳. band 면 띠 끝(+여운), work 면 작품 끝 */
export interface PlayWindow extends SecRange {
  kind: 'band' | 'work';
}

/** 지금 트랙을 무엇으로 트는지. 스토어가 고를 때 정하고 곡이 끝날 때까지 바꾸지 않는다 */
export interface PlaySource {
  kind: 'clip' | 'file';
  /** 미디어 주소. 클립이면 clipUrl(YouTube 방식은 쓰지 않는다) */
  url: string | null;
  /** 미디어 0초가 원본의 몇 초인지 */
  offsetSec: number;
  /** 하이라이트 띠(원본 좌표) */
  band: SecRange;
  window: PlayWindow;
  /** 재생을 시작한 길(같은 곡에서 연주자만 바꾸면 이어 받는다) */
  path: PlayPath;
}

/** 원본 파일로 띠 끝에서 넘길 때 띠 끝 뒤로 더 트는 여운. 맺는 화음이 다 울리게 이 동안 줄인다 */
export const BAND_TAIL_SEC = 1.5;
/** 작품 끝에서 줄이는 길이 */
export const WORK_FADE_SEC = 2;
/** 클립(옛 방식) 끝에서 줄이는 길이. 0단계 #98 운영 값 그대로다(`fullMedia` 스위치를 끈 동안 운영 체감을 바꾸지 않는다) */
export const CLIP_FADE_SEC = 2;
/**
 * `fullMedia` 스위치를 켠 동안 클립 끝에서 줄이는 길이. 클립 끝이 맺는 화음 바로 뒤라 짧게 해 본다.
 * 2초와 들어 비교해 정한다(F3)
 */
export const CLIP_FADE_FULL_MEDIA_SEC = 0.8;
/** 이보다 짧은 클립은 줄이지 않는다 */
export const CLIP_FADE_MIN_SEC = 8;
/** 저장 위치가 창 끝에서 이만큼 안쪽이 아니면 이어 듣지 않는다 */
export const START_GUARD_SEC = 3;
/** 위치가 한 번에 이보다 많이 움직였으면 재생이 아니라 옮긴 것으로 본다 */
export const NATURAL_STEP_SEC = 2;

/** 응답의 media 를 트랙에 실을 모양으로 */
export function trackMediaFrom(media: PerformanceMedia | null): TrackMedia | null {
  if (!media) return null;
  return {
    files: media.files.map((file) => ({
      url: file.url,
      sourceStartMs: file.sourceStartMs,
      sourceEndMs: file.sourceEndMs,
    })),
    band: media.highlight,
    work: media.work,
    part: media.part,
    parts: media.parts,
  };
}

function isRange(value: unknown): value is { startMs: number; endMs: number } {
  if (!value || typeof value !== 'object') return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record.startMs === 'number' &&
    typeof record.endMs === 'number' &&
    record.endMs > record.startMs
  );
}

/** 세션에서 읽은 트랙의 media. 모양이 틀리면 null(클립으로 튼다) */
export function parseTrackMedia(value: unknown): TrackMedia | null {
  if (!value || typeof value !== 'object') return null;
  const record = value as Record<string, unknown>;
  if (
    !isRange(record.work) ||
    !isRange(record.band) ||
    !Array.isArray(record.files) ||
    record.files.length === 0
  )
    return null;
  const files = record.files.filter(
    (file): file is TrackMedia['files'][number] =>
      Boolean(file) &&
      typeof (file as Record<string, unknown>).url === 'string' &&
      typeof (file as Record<string, unknown>).sourceStartMs === 'number' &&
      typeof (file as Record<string, unknown>).sourceEndMs === 'number'
  );
  if (files.length !== record.files.length) return null;
  return {
    files,
    band: { startMs: record.band.startMs, endMs: record.band.endMs },
    work: { startMs: record.work.startMs, endMs: record.work.endMs },
    part: (record.part as MediaPart | null) ?? null,
    parts: Array.isArray(record.parts) ? (record.parts as MediaPart[]) : [],
  };
}

/**
 * 이 창을 덮는 파일 하나. 지금은 파일 하나로 창 전체를 틀 수 있을 때만 원본 파일로 튼다
 * (여러 파일을 이어 트는 것은 아직 없다). 없으면 null(클립으로 튼다)
 */
export function fileCovering(
  media: TrackMedia,
  range: SecRange
): TrackMedia['files'][number] | null {
  return (
    media.files.find(
      (file) => file.sourceStartMs / 1000 <= range.fromSec && range.toSec <= file.sourceEndMs / 1000
    ) ?? null
  );
}

/** 시작한 길과 설정으로 창을 정한다 */
export function windowFor(
  path: PlayPath,
  range: AutoplayRange,
  band: SecRange,
  work: SecRange
): PlayWindow {
  if (path === 'list' && range === 'highlight') {
    return {
      fromSec: band.fromSec,
      toSec: Math.min(band.toSec + BAND_TAIL_SEC, work.toSec),
      kind: 'band',
    };
  }
  return { fromSec: work.fromSec, toSec: work.toSec, kind: 'work' };
}

/** 띠 창을 작품 끝까지 늘린다(띠 끝 뒤로 옮기거나 「계속 듣기」) */
export function extendedWindow(window: PlayWindow, work: SecRange): PlayWindow {
  return window.kind === 'work'
    ? window
    : { fromSec: window.fromSec, toSec: work.toSec, kind: 'work' };
}

/** 띠 끝 몇 초 전부터 「계속 듣기」를 띄울지 */
export const CONTINUE_LEAD_SEC = 3;
/** 띠 창 끝 뒤에 작품이 이만큼(초) 넘게 남아야 「계속 듣기」를 띄운다(띠가 작품 끝에 붙으면 늘릴 게 없다) */
export const CONTINUE_MIN_REST_SEC = 5;

/**
 * 「계속 듣기」를 띄울지: 원본 파일을 띠 창(대기열·자동 재생의 하이라이트만)으로 듣다 띠 끝 3초 전부터 창 끝까지.
 * 클립 창도 kind 가 band 라 원본 파일인지 꼭 본다. 같은 파일이 작품 끝까지 덮어야 늘릴 수 있고,
 * 창 끝 뒤에 작품이 5초 넘게 남아야 한다(피날레 마지막 마디처럼 띠가 작품 끝에 붙으면 눌러도 같은 자리에서 끝난다)
 */
export function continueOffered(
  source: PlaySource | null,
  sourceSec: number,
  media: TrackMedia | null | undefined
): boolean {
  if (!source || source.kind !== 'file' || source.window.kind !== 'band' || !media) return false;
  if (!Number.isFinite(sourceSec)) return false;
  if (sourceSec < source.band.toSec - CONTINUE_LEAD_SEC || sourceSec >= source.window.toSec)
    return false;
  const workEnd = media.work.endMs / 1000;
  if (workEnd - source.window.toSec < CONTINUE_MIN_REST_SEC) return false;
  const extended = { fromSec: source.window.fromSec, toSec: workEnd };
  return fileCovering(media, extended)?.url === source.url;
}

/** 저장 위치가 이 창에서 이어 들을 만한 곳인지(창 끝 3초 전까지) */
export function resumableIn(sourceSec: number | undefined, window: SecRange): boolean {
  return (
    sourceSec !== undefined &&
    Number.isFinite(sourceSec) &&
    sourceSec >= window.fromSec &&
    sourceSec < window.toSec - START_GUARD_SEC
  );
}

/**
 * 어디서 시작할지(원본 좌표 초). 시작 위치 가드(설계 4-1):
 * - 비교 화면(slot): 저장 위치가 작품 창 안이면 거기, 아니면 띠 시작
 * - 띠 창: 띠 시작. 작품 창(「전곡」): 작품 시작
 */
export function startFor(
  path: PlayPath,
  window: PlayWindow,
  band: SecRange,
  savedSec: number | undefined
): number {
  if (path === 'slot') return resumableIn(savedSec, window) ? (savedSec as number) : band.fromSec;
  return window.kind === 'band' ? band.fromSec : window.fromSec;
}

/**
 * 창 끝을 이번 진행 알림에서 자연 재생으로 넘었는지. 직전 < 끝 ≤ 이번이고 한 번에 2초 넘게 움직이지 않았을 때만.
 * 이어 듣기 위치가 이미 창 끝 뒤이거나 사용자가 끝 너머로 옮긴 것은 아니다
 */
export function crossedEnd(previousSec: number, currentSec: number, endSec: number): boolean {
  const step = currentSec - previousSec;
  return previousSec < endSec && endSec <= currentSec && step > 0 && step <= NATURAL_STEP_SEC;
}

/** 클립 끝 페이드 길이. 시험 빌드의 `?clipFade=` 가 있으면 그 값, 없으면 `fullMedia` 스위치를 켠 동안만 짧게 */
export function clipFadeSecFor(fullMedia: boolean, override: number | null = null): number {
  if (override !== null) return override;
  return fullMedia ? CLIP_FADE_FULL_MEDIA_SEC : CLIP_FADE_SEC;
}

/**
 * 끝에서 소리를 줄이는 구간(원본 좌표 초). 없으면 null.
 * - 클립: 클립 끝 `clipFadeSec`(기본 2초, `clipFadeSecFor`). 8초보다 짧은 클립은 줄이지 않는다
 * - 원본 파일 띠 창: 띠 끝부터 여운(1.5초) 끝까지. 맺는 화음은 그대로 울린다
 * - 원본 파일 작품 창: 작품 끝 2초
 */
export function fadeSpan(
  source: PlaySource,
  mediaDurationSec: number,
  clipFadeSec: number = CLIP_FADE_SEC
): SecRange | null {
  if (source.kind === 'clip') {
    const length =
      mediaDurationSec > 0 ? mediaDurationSec : source.band.toSec - source.band.fromSec;
    if (!(length >= CLIP_FADE_MIN_SEC) || !(clipFadeSec > 0)) return null;
    const end = source.offsetSec + length;
    return { fromSec: end - clipFadeSec, toSec: end };
  }
  const { window, band } = source;
  if (window.kind === 'band' && window.toSec - band.toSec >= 0.5)
    return { fromSec: band.toSec, toSec: window.toSec };
  return { fromSec: window.toSec - WORK_FADE_SEC, toSec: window.toSec };
}

export function inSpan(sec: number, span: SecRange | null): boolean {
  return span !== null && Number.isFinite(sec) && sec >= span.fromSec && sec < span.toSec + 0.05;
}

/** 줄이는 구간 안의 소리 배율(0~1). 남은 비율의 제곱으로 줄인다. 구간 밖이면 1 */
export function spanGain(sec: number, span: SecRange | null): number {
  if (!span || !inSpan(sec, span)) return 1;
  const length = span.toSec - span.fromSec;
  if (!(length > 0)) return 1;
  const ratio = Math.max(0, Math.min(1, (span.toSec - sec) / length));
  return ratio * ratio;
}

/** 이번 진행 알림에서 줄이는 구간에 자연 재생으로 들어왔는지 */
export function enteredSpan(
  previousSec: number,
  currentSec: number,
  span: SecRange | null
): boolean {
  if (!span || !inSpan(currentSec, span) || inSpan(previousSec, span)) return false;
  const step = currentSec - previousSec;
  return step > 0 && step <= NATURAL_STEP_SEC;
}

/** 띠 안 위치(띠 시작부터 초). 띠 밖이면 null. 들은 기록(finish·skip)을 띠 기준으로 센다 */
export function bandOffset(sourceSec: number, band: SecRange): number | null {
  if (!Number.isFinite(sourceSec) || sourceSec < band.fromSec || sourceSec > band.toSec)
    return null;
  return sourceSec - band.fromSec;
}

/** 「같은 지점」을 찾을 때 보는 한 연주 */
export interface MomentSide {
  id: number;
  /** 하이라이트 띠(원본 좌표) */
  band: SecRange;
  /** 클립 길이(초). 미디어가 알린 길이가 있으면 그 값 */
  clipLengthSec: number;
  /** 같은 구간 기준 연주에 맞춘 클립 정렬 지도 */
  alignment: ClipAlignment | null;
  /** 원본 파일 정보가 없으면 null(띠만 틀 수 있다) */
  work: SecRange | null;
  parts: readonly MediaPart[];
  /** 원본 id. 전곡 악장 정렬 지도에서 이 연주를 찾는다 */
  sourceId?: number;
}

function partRange(part: MediaPart): SecRange {
  return { fromSec: part.startMs / 1000, toSec: part.endMs / 1000 };
}

function within(sec: number, range: SecRange): boolean {
  return sec >= range.fromSec && sec < range.toSec;
}

/** range 안 비율을 다른 range 로 옮긴다 */
function carryRatio(sec: number, from: SecRange, to: SecRange): number {
  const length = from.toSec - from.fromSec;
  const ratio = length > 0 ? Math.max(0, Math.min(1, (sec - from.fromSec) / length)) : 0;
  return to.fromSec + ratio * (to.toSec - to.fromSec);
}

/**
 * `from` 의 원본 위치(초)와 같은 대목인 `to` 의 원본 위치(설계 4-6). 못 찾으면 null(띠 시작에서 튼다).
 * 1·2. 두 연주 모두 원본 파일이고 같은 악장이 전곡 악장 정렬 지도에 있으면 지도로(무효 구간 안이면 악장 안 비율).
 *    악장 없는 단악장 곡은 작품 단위 지도로(무효 구간 안이면 작품 안 비율).
 *    기준에만 있는 반복 때문에 여러 판에 걸리면 첫째 판으로 간다(사용자 결정 C1)
 * 3. 지금 위치가 띠 안이면 클립 정렬 지도(없으면 띠 안 비율). 클립 지도에 띠 시작만 더하면 원본 좌표다
 * 4. 그 밖이면 비율: 두 연주 모두 악장이 있으면 같은 악장 안 비율, 아니면 작품(WORK) 안 비율
 */
export function sameSourceMoment(
  fromSec: number,
  from: MomentSide,
  to: MomentSide,
  alignments?: MediaAlignmentSet | null
): number | null {
  if (!Number.isFinite(fromSec)) return null;
  const mapped = movementMoment(fromSec, from, to, alignments);
  if (mapped !== null) return mapped;
  if (within(fromSec, from.band)) {
    const clip = sameMoment(
      fromSec - from.band.fromSec,
      { id: from.id, lengthSec: from.clipLengthSec, alignment: from.alignment },
      { id: to.id, lengthSec: to.clipLengthSec, alignment: to.alignment }
    );
    return to.band.fromSec + clip;
  }
  if (!from.work || !to.work) return null;
  if (from.parts.length && to.parts.length) {
    const part = from.parts.find((item) => within(fromSec, partRange(item)));
    const match =
      part &&
      (to.parts.find((item) => item.partId === part.partId) ??
        (part.ordinal !== null
          ? to.parts.find((item) => item.ordinal === part.ordinal)
          : undefined));
    if (part && match) return carryRatio(fromSec, partRange(part), partRange(match));
  }
  if (!within(fromSec, from.work)) return null;
  return carryRatio(fromSec, from.work, to.work);
}

/** 악장 없는 단악장 곡이면 작품 전체를 악장 하나처럼 맞출 창 */
function workWindowOf(side: MomentSide, sourceId: number): AlignedWindow | null {
  if (side.parts.length > 0 || !side.work) return null;
  return {
    sourceId,
    partId: WORK_PART_ID,
    range: { startMs: side.work.fromSec * 1000, endMs: side.work.toSec * 1000 },
  };
}

/**
 * 전곡 정렬 지도로 찾은 같은 지점(원본 초). 다악장은 같은 악장 지도, 악장 없는 단악장 곡은 작품 단위 지도로 맞춘다.
 * 두 연주가 같은 지도에 없으면 null
 */
function movementMoment(
  fromSec: number,
  from: MomentSide,
  to: MomentSide,
  alignments: MediaAlignmentSet | null | undefined
): number | null {
  if (!alignments || from.sourceId === undefined || to.sourceId === undefined) return null;
  const windows = movementWindowsOf(fromSec, from, from.sourceId, to, to.sourceId);
  if (!windows) return null;
  const [fromWindow, toWindow] = windows;
  if (!sharedPart(alignments, fromWindow, toWindow)) return null;
  return alignedMoment(alignments, fromWindow, fromSec * 1000, toWindow).ms / 1000;
}

/** 지금 위치가 든 악장(단악장 곡이면 작품 전체)과 상대의 같은 악장 창. 못 찾으면 null */
function movementWindowsOf(
  fromSec: number,
  from: MomentSide,
  fromSourceId: number,
  to: MomentSide,
  toSourceId: number
): [AlignedWindow, AlignedWindow] | null {
  const fromWork = workWindowOf(from, fromSourceId);
  const toWork = workWindowOf(to, toSourceId);
  if (fromWork && toWork)
    return from.work && within(fromSec, from.work) ? [fromWork, toWork] : null;
  const part = from.parts.find((item) => within(fromSec, partRange(item)));
  const match = part && to.parts.find((item) => item.partId === part.partId);
  if (!part || !match) return null;
  return [
    { sourceId: fromSourceId, partId: part.partId, range: part },
    { sourceId: toSourceId, partId: match.partId, range: match },
  ];
}

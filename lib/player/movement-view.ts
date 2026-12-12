import type { SecRange, TrackMedia } from '@/lib/player/play-window';
import type { FileMoment, MediaPart } from '@/types/models';

/**
 * 원본 파일로 들을 때 재생 막대가 그리는 것(설계 F3). 막대는 지금 악장 하나를 처음부터 끝까지 그린다.
 * 스토어 좌표(`progress` 는 재생 창 기준)는 건드리지 않고 원본 좌표 초(`sourceSec`)에서 따로 셈한다.
 */

/** 악장 사이 빈틈(박수·조율)은 앞 악장에 붙인다. 막대는 끝에 머물고 시간도 그 악장 길이에서 멈춘다 */
export function partAt(parts: readonly MediaPart[], sourceMs: number): MediaPart | null {
  let found: MediaPart | null = null;
  for (const part of parts) {
    if (part.startMs <= sourceMs) found = part;
    else break;
  }
  return found ?? parts[0] ?? null;
}

/** 원본 시각 순서로 고른 악장들. 범위가 이상한 줄은 버린다 */
export function sortedParts(media: Pick<TrackMedia, 'parts'>): MediaPart[] {
  return media.parts
    .filter((part) => Number.isFinite(part.startMs) && part.endMs > part.startMs)
    .slice()
    .sort((a, b) => a.startMs - b.startMs);
}

export interface MovementRange extends SecRange {
  /** 악장 정보가 없으면 null(작품 전체를 그린다) */
  part: MediaPart | null;
  /** 끝을 점선으로: 다음 악장이 쉼 없이 들어오거나 경계가 대략이다 */
  roughEnd: boolean;
}

/** 막대가 그릴 범위. 지금 위치가 든 악장, 악장을 모르면 작품 전체 */
export function movementRange(media: TrackMedia, sourceSec: number): MovementRange {
  const parts = sortedParts(media);
  const part = partAt(parts, sourceSec * 1000);
  if (!part)
    return {
      fromSec: media.work.startMs / 1000,
      toSec: media.work.endMs / 1000,
      part: null,
      roughEnd: false,
    };
  const next = parts[parts.indexOf(part) + 1];
  return {
    fromSec: part.startMs / 1000,
    toSec: part.endMs / 1000,
    part,
    roughEnd: Boolean(next?.attaccaIn) || part.confidence === 'low',
  };
}

const clamp01 = (value: number) => Math.max(0, Math.min(1, value));

/** 범위 안 위치(0~1) */
export function fractionIn(range: SecRange, sourceSec: number): number {
  const length = range.toSec - range.fromSec;
  return length > 0 ? clamp01((sourceSec - range.fromSec) / length) : 0;
}

/** 범위 안에서 겹치는 부분(0~1 의 왼쪽·너비). 안 겹치면 null(띠는 그 띠가 든 악장에만 그린다) */
export function spanIn(range: SecRange, span: SecRange): { left: number; width: number } | null {
  const from = Math.max(range.fromSec, span.fromSec);
  const to = Math.min(range.toSec, span.toSec);
  const length = range.toSec - range.fromSec;
  if (length <= 0 || to <= from) return null;
  return { left: (from - range.fromSec) / length, width: (to - from) / length };
}

/** 들을 곳 안내가 켜지는 때: 그 지점 1초 전부터 */
export const GUIDE_LEAD_MS = 1_000;
/** 안내가 가장 오래 남는 시간 */
export const GUIDE_HOLD_MS = 12_000;

/**
 * 지금 들을 곳. 지점 1초 전부터 다음 지점이 켜지기 직전까지, 길어야 12초 켠다.
 * `moments` 는 원본 시각 순서여야 한다(`mergeFileMoments`)
 */
export function activeMoment(moments: readonly FileMoment[], sourceMs: number): FileMoment | null {
  for (let index = moments.length - 1; index >= 0; index -= 1) {
    const moment = moments[index];
    const from = moment.atMs - GUIDE_LEAD_MS;
    if (sourceMs < from) continue;
    const next = moments[index + 1];
    const until = Math.min(
      moment.atMs + GUIDE_HOLD_MS,
      next ? next.atMs - GUIDE_LEAD_MS : Infinity
    );
    return sourceMs < until ? moment : null;
  }
  return null;
}

/** 여러 구간 노트의 들을 곳을 한 줄로: 원본 시각 순서, 같은 시각은 하나만 */
export function mergeFileMoments(lists: readonly (readonly FileMoment[])[]): FileMoment[] {
  const byAt = new Map<number, FileMoment>();
  for (const list of lists)
    for (const moment of list) if (!byAt.has(moment.atMs)) byAt.set(moment.atMs, moment);
  return [...byAt.values()].sort((a, b) => a.atMs - b.atMs);
}

/**
 * 노트의 들을 곳(띠 기준 ms)을 그 지점이 든 악장 처음부터 잰 ms 로. 악장을 모르면 띠 기준 그대로
 */
export function movementOffsetMs(
  media: (Pick<TrackMedia, 'parts'> & Partial<Pick<TrackMedia, 'work'>>) | null | undefined,
  bandStartMs: number,
  offsetMs: number
): number {
  if (!media) return offsetMs;
  const atMs = bandStartMs + offsetMs;
  const part = partAt(sortedParts(media), atMs);
  if (part) return Math.max(0, atMs - part.startMs);
  // 악장이 없으면 막대가 작품 전체를 그리므로(movementRange) 작품 처음부터 잰다
  return media.work ? Math.max(0, atMs - media.work.startMs) : offsetMs;
}

/** 칩 글자: 악장 번호(I·II…). 없으면 몇 번째인지 */
export function partNumber(part: MediaPart, index: number): string {
  return part.number?.trim() || String(part.ordinal ?? index + 1);
}

import type { SecRange, TrackMedia } from '@/lib/player/play-window';
import type { MediaPart } from '@/types/models';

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

/** 악장의 이만큼을 덮으면 하이라이트가 아니라 그 악장(작품) 전체다. 지금 데이터는 절반 아래와 8할 위로 갈린다 */
const WHOLE_SHARE = 0.75;

/** 띠가 악장(악장 정보가 없으면 `whole`)의 일부만 덮는 하이라이트인지. 전곡·악장 전체 구간이면 false */
export function isHighlightBand(
  parts: readonly MediaPart[],
  whole: SecRange,
  band: SecRange
): boolean {
  const part = partAt(parts, ((band.fromSec + band.toSec) / 2) * 1000);
  const span = spanIn(
    part ? { fromSec: part.startMs / 1000, toSec: part.endMs / 1000 } : whole,
    band
  );
  return span !== null && span.width < WHOLE_SHARE;
}

/** 지금 위치가 든 띠. 시작 `leadSec` 전부터 든 것으로 보고, 겹치면 늦게 시작하는 쪽(막 들어온 띠) */
export function bandAt<T extends SecRange>(
  bands: readonly T[],
  sourceSec: number,
  leadSec = 0
): T | null {
  let found: T | null = null;
  for (const band of bands) {
    if (sourceSec < band.fromSec - leadSec || sourceSec >= band.toSec) continue;
    if (!found || band.fromSec > found.fromSec) found = band;
  }
  return found;
}

/** 칩 글자: 악장 번호(I·II…). 없으면 몇 번째인지 */
export function partNumber(part: MediaPart, index: number): string {
  return part.number?.trim() || String(part.ordinal ?? index + 1);
}

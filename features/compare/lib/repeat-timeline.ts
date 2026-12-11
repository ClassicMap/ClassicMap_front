import type { FollowSide, FollowWindows } from '@/features/compare/lib/focus-follow';
import { positionOf, repeatJumps, sharedPart } from '@/lib/player/media-alignment';
import type { MediaAlignmentSet } from '@/types/models';

/**
 * 전곡 1:1 동시 재생에서 반복 없는 연주의 늘인 시간축.
 *
 * 상대만 제시부를 반복하면 반복 없는 쪽도 되감아 같이 한 번 더 듣는다(C2). 그 쪽 재생바는 되감아 다시 듣는 구간을
 * 한 번 더 끼워 넣은 가상 시간축으로 그린다: 첫째 판 → (끼운 구간: 같은 자리를 다시) → 나머지.
 * 초는 모두 창(악장) 안 초다. "실제"는 영상 위치, "가상"은 늘인 바 위 위치
 */

/** 늘인 시간축의 한 토막: 실제 [startSec, endSec] 를 가상 `virtualStartSec` 부터 그린다 */
export interface TimelinePiece {
  startSec: number;
  endSec: number;
  virtualStartSec: number;
  /** 이 토막(판)을 고르는 기준 시각(ms). 첫 토막은 null(첫째 판) */
  passReferenceMs: number | null;
}

export interface SecRange {
  startSec: number;
  endSec: number;
}

export interface RepeatTimeline {
  /** 늘인 길이(초) */
  lengthSec: number;
  pieces: TimelinePiece[];
  /** 끼워 넣은 구간(되감아 한 번 더 듣는 곳), 가상 초 */
  inserted: SecRange[];
}

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
const otherOf = (side: FollowSide): FollowSide => (side === 'a' ? 'b' : 'a');

/** `side` 가 반복을 접었고 상대는 반복하면 늘인 시간축, 아니면 null. `lengthSec` 은 창 길이 */
export function repeatTimelineOf(
  set: MediaAlignmentSet | null | undefined,
  windows: FollowWindows,
  side: FollowSide,
  lengthSec: number
): RepeatTimeline | null {
  const window = windows[side];
  const jumps = repeatJumps(set, window, windows[otherOf(side)]);
  if (jumps.length === 0 || !(lengthSec > 0)) return null;
  const local = (ms: number) => clamp(ms / 1000 - window.startSec, 0, lengthSec);
  const pieces: TimelinePiece[] = [];
  const inserted: SecRange[] = [];
  let start = 0;
  let passReferenceMs: number | null = null;
  let virtual = 0;
  for (const jump of jumps) {
    const end = local(jump.fromEndMs);
    const next = local(jump.toMs);
    if (end <= start || next >= end) continue;
    pieces.push({ startSec: start, endSec: end, virtualStartSec: virtual, passReferenceMs });
    virtual += end - start;
    // 다음 토막 앞머리 [next, end] 가 한 번 더 듣는 곳
    inserted.push({ startSec: virtual, endSec: virtual + (end - next) });
    start = next;
    passReferenceMs = jump.referenceMs;
  }
  if (pieces.length === 0) return null;
  pieces.push({ startSec: start, endSec: lengthSec, virtualStartSec: virtual, passReferenceMs });
  return { lengthSec: virtual + (lengthSec - start), pieces, inserted };
}

/** 이 기준 시각이 든 토막. 기준 시각을 모르면 첫 토막 */
export function pieceAt(timeline: RepeatTimeline, referenceMs: number | null): number {
  if (referenceMs === null) return 0;
  let found = 0;
  timeline.pieces.forEach((piece, index) => {
    if (piece.passReferenceMs !== null && piece.passReferenceMs <= referenceMs) found = index;
  });
  return found;
}

/** 실제 위치(`piece` 토막 안)의 가상 위치 */
export function toVirtual(timeline: RepeatTimeline, seconds: number, piece: number): number {
  const at = timeline.pieces[clamp(piece, 0, timeline.pieces.length - 1)];
  return at.virtualStartSec + clamp(seconds, at.startSec, at.endSec) - at.startSec;
}

/**
 * 실제 위치의 가상 위치. `preferred` 토막(지금 판)에 들면 그 토막으로, 아니면 그 위치가 든 첫 토막(첫째 판)으로
 */
export function virtualAt(timeline: RepeatTimeline, seconds: number, preferred = 0): number {
  const holds = (index: number) => {
    const piece = timeline.pieces[index];
    return piece !== undefined && seconds >= piece.startSec && seconds <= piece.endSec;
  };
  const index = holds(preferred) ? preferred : timeline.pieces.findIndex((_, at) => holds(at));
  return toVirtual(timeline, seconds, index >= 0 ? index : timeline.pieces.length - 1);
}

/**
 * 가상 위치의 실제 위치와 그 토막. `nearReferenceMs` 는 그 판을 고를 때 쓸 기준 시각 어림(첫 토막은 null, 첫째 판).
 * 판 시작 기준 시각만 주면 둘째 판 뒤쪽은 첫째 판 후보가 더 가까워 첫째 판으로 잘못 간다. 그래서 판 시작에서
 * 들어간 만큼 더한다(두 판 후보는 반복 길이만큼 떨어져 있어 빠르기가 조금 달라도 이 판 후보가 가깝다)
 */
export function fromVirtual(
  timeline: RepeatTimeline,
  virtualSec: number
): { seconds: number; piece: number; nearReferenceMs: number | null } {
  const v = clamp(virtualSec, 0, timeline.lengthSec);
  let piece = 0;
  timeline.pieces.forEach((item, index) => {
    if (item.virtualStartSec <= v) piece = index;
  });
  const at = timeline.pieces[piece];
  const seconds = Math.min(at.endSec, at.startSec + v - at.virtualStartSec);
  const nearReferenceMs =
    at.passReferenceMs === null ? null : at.passReferenceMs + (seconds - at.startSec) * 1000;
  return { seconds, piece, nearReferenceMs };
}

/** 반복하는 쪽의 한 반복: 첫째 판(도돌이표 ‖: … :‖ 자리)과 상대가 되감아 같이 듣는 둘째 판, 실제 초 */
export interface RepeatPasses {
  first: SecRange;
  second: SecRange;
}

/** 반복하는 쪽(`side`)의 반복들. 상대가 반복을 접지 않았으면(늘인 시간축이 없으면) 빈 배열 */
export function repeatPassesOf(
  set: MediaAlignmentSet | null | undefined,
  windows: FollowWindows,
  side: FollowSide
): RepeatPasses[] {
  const folded = windows[otherOf(side)];
  const window = windows[side];
  const length = (window.range.endMs - window.range.startMs) / 1000;
  const part = sharedPart(set, folded, window);
  if (!set || !part) return [];
  const local = (referenceMs: number): number | null => {
    const ms = positionOf(set, part, window.sourceId, referenceMs);
    return ms === null ? null : clamp(ms / 1000 - window.startSec, 0, length);
  };
  return repeatJumps(set, folded, window).flatMap((jump) => {
    // 접은 쪽이 되감긴 판에서 [첫 점, 앞 판 끝] 을 다시 듣는 동안 이 쪽이 지나는 곳이 둘째 판
    const firstStart = local(jump.firstPassReferenceMs);
    const secondStart = local(jump.referenceMs);
    const secondEnd = local(jump.replayEndReferenceMs);
    if (firstStart === null || secondStart === null || secondEnd === null) return [];
    if (!(secondStart > firstStart && secondEnd > secondStart)) return [];
    return [
      {
        first: { startSec: firstStart, endSec: secondStart },
        second: { startSec: secondStart, endSec: secondEnd },
      },
    ];
  });
}

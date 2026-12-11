import { alignedMoment, type AlignedWindow, sharedPart } from '@/lib/player/media-alignment';
import type { ClipAlignment, MediaAlignmentSet } from '@/types/models';

/**
 * 전곡 1:1 동시 재생에서 따라가는 쪽 자리 셈. 초는 모두 창(악장) 안 초다.
 *
 * 손으로 맞춘 어긋남(`offset`)은 "B 가 A 의 같은 지점보다 이만큼 앞"이다. 같은 지점은 정렬 지도로 찾고, 한 원본 시각이
 * 여러 판(반복)에 걸리면 직전 기준 시각(`near`)에 가까운 판을 고른다. 어긋남을 잴 때와 붙일 때 같은 판을 써야
 * 한다(다른 판으로 재면 반복 한 번 길이만큼 어긋남이 생긴다)
 */

export type FollowSide = 'a' | 'b';

export interface FollowWindow extends AlignedWindow {
  /** 창 시작의 원본 초 */
  startSec: number;
}

export type FollowWindows = Record<FollowSide, FollowWindow>;

export interface FollowMoment {
  seconds: number;
  /** 지도로 맞췄으면 그 기준 시각(ms), 비율로 맞췄으면 null */
  referenceMs: number | null;
}

/** `from` 창 안 `seconds` 와 같은 지점인 `to` 창 안 초. `near` 가 없으면 첫째 판(C1) */
export function windowMomentOf(
  set: MediaAlignmentSet | null | undefined,
  windows: FollowWindows,
  from: FollowSide,
  to: FollowSide,
  seconds: number,
  near?: number | null
): FollowMoment {
  const moment = alignedMoment(
    set,
    windows[from],
    (windows[from].startSec + seconds) * 1000,
    windows[to],
    near
  );
  return { seconds: moment.ms / 1000 - windows[to].startSec, referenceMs: moment.referenceMs };
}

/** 소리 나는 쪽(`lead`)이 `leadSec` 일 때 따라가는 쪽이 있어야 할 자리 */
export function followTargetOf(
  set: MediaAlignmentSet | null | undefined,
  windows: FollowWindows,
  lead: FollowSide,
  leadSec: number,
  offset: number,
  near: number | null
): FollowMoment {
  if (lead === 'a') {
    const moment = windowMomentOf(set, windows, 'a', 'b', leadSec, near);
    return { ...moment, seconds: moment.seconds + offset };
  }
  return windowMomentOf(set, windows, 'b', 'a', leadSec - offset, near);
}

/** 두 원본의 판(조각)마다 시작 기준 시각. 판을 골라 볼 후보 */
function passStarts(set: MediaAlignmentSet | null | undefined, windows: FollowWindows): number[] {
  const part = sharedPart(set, windows.a, windows.b);
  if (!part) return [];
  const starts = new Set<number>();
  for (const window of [windows.a, windows.b]) {
    const source = part.sources.find((item) => item.sourceId === window.sourceId);
    source?.runs.forEach((run) => starts.add(run.referenceStartMs));
  }
  return [...starts];
}

/**
 * 동시 재생에서 따라가는 쪽(`moved`)을 손으로 `seconds` 로 옮겼다. 그 자리를 붙여 갈 판(기준 시각)과 어긋남.
 * 판은 남는 어긋남이 가장 작은 쪽을 고른다(옮긴 자리가 다른 판이면 그 판으로 넘어간다). `passes` 를 주면 그 판들
 * 가운데서만 고른다(늘인 바에서 고른 토막의 판)
 */
export function handOffsetOf(
  set: MediaAlignmentSet | null | undefined,
  windows: FollowWindows,
  moved: FollowSide,
  seconds: number,
  leadSec: number,
  near: number | null,
  passes?: (number | null)[]
): { offset: number; referenceMs: number | null } {
  const candidates = passes ?? [near, ...passStarts(set, windows)];
  let best: { offset: number; referenceMs: number | null } | null = null;
  for (const candidate of candidates) {
    // 어긋남은 늘 A→B 쪽으로 잰다: B = A 의 같은 지점 + offset. 적는 기준 시각은 그 같은 지점의 것
    const moment = windowMomentOf(
      set,
      windows,
      'a',
      'b',
      moved === 'b' ? leadSec : seconds,
      candidate
    );
    const offset = moved === 'b' ? seconds - moment.seconds : leadSec - moment.seconds;
    if (!best || Math.abs(offset) < Math.abs(best.offset) - 0.001)
      best = { offset, referenceMs: moment.referenceMs };
  }
  return best ?? { offset: 0, referenceMs: near };
}

/**
 * 듣지 않는 쪽 바·± 를 잠글지. 두 연주가 같은 정렬 지도에 올라 있을 때만 잠근다(손으로 옮기면 지도로 맞춘 자리가 손
 * 어긋남으로 남아 벌어진 채 따라간다). 지도가 없으면 길이 비율로만 맞추므로 손 보정이 중간 어긋남을 고치는 유일한 길이다.
 * 전곡이면 악장 지도(`windows`·`set`), 클립이면 두 클립 지도의 기준이 같은지로 본다
 */
export function sideLockedOf(
  windows: Record<FollowSide, AlignedWindow> | null,
  set: MediaAlignmentSet | null | undefined,
  clips: Record<FollowSide, ClipAlignment | null>
): boolean {
  if (windows) return sharedPart(set, windows.a, windows.b) !== null;
  return Boolean(
    clips.a && clips.b && clips.a.referencePerformanceId === clips.b.referencePerformanceId
  );
}

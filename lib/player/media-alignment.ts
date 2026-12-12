import type {
  MediaAlignmentPart,
  MediaAlignmentRun,
  MediaAlignmentSet,
  MediaRange,
} from '@/types/models';

/**
 * 전곡 악장 정렬 지도로 두 원본의 같은 지점을 찾는다. 시각은 모두 원본 좌표 ms 다.
 *
 * 한 원본 시각 → 기준 시각(거꾸로) → 다른 원본 시각(그대로). 기준 원본은 지도에 없고 그대로다.
 * 기준에만 있는 반복은 이 원본 지도가 조각(run) 여러 개로 오고, 반복 없는 원본의 제시부는 여러 조각에 걸린다.
 * - 연주자 바꾸기(사용자 결정 C1): 여러 조각에 걸리면 첫 조각(첫째 판)으로 간다.
 * - 동시 재생: 직전 기준 시각(`nearReferenceMs`)에 가장 가까운 조각을 골라 같은 판을 잇는다.
 *   한쪽만 반복하면 반복 없는 쪽도 되감는다(C2, `repeatRewind`).
 * 지도가 없거나 기준 시각이 무효 구간 안이면 악장 안 비율로 맞춘다.
 * 악장이 없는 단악장 곡은 작품 전체(WORK)를 악장 하나처럼 다룬다: 창의 `partId` 를 `WORK_PART_ID` 로 두면
 * 작품 단위 지도(`set.work`)를 쓴다
 */

/** 단악장 곡에서 작품 전체를 악장 하나처럼 가리키는 악장 id. 진짜 악장 id 는 1부터라 겹치지 않는다 */
export const WORK_PART_ID = 0;

/** 같은 지점을 찾을 한쪽: 원본, 악장, 이 원본에서 그 악장 범위 */
export interface AlignedWindow {
  sourceId: number;
  partId: number;
  range: MediaRange;
}

/** 찾은 지점. `referenceMs` 는 지도로 맞췄을 때의 기준 시각(비율로 맞췄으면 null) */
export interface AlignedMoment {
  ms: number;
  referenceMs: number | null;
}

/** 뒤로 이만큼 넘게 뛰어야 반복으로 본다 */
const JUMP_BACK_MS = 1000;
/** 조각 끝을 넘은 지 이만큼 안이어야 반복 경계에 재생으로 닿은 것으로 본다 */
const REWIND_WINDOW_MS = 1500;

function clamp(value: number, low: number, high: number): number {
  return Math.min(high, Math.max(low, value));
}

function lastOf(run: MediaAlignmentRun): number {
  return run.positionsMs[run.positionsMs.length - 1];
}

function runEndReference(run: MediaAlignmentRun, stepMs: number): number {
  return run.referenceStartMs + (run.positionsMs.length - 1) * stepMs;
}

/** 범위 안 비율을 그대로 옮긴다 */
export function carryRangeRatio(ms: number, from: MediaRange, to: MediaRange): number {
  const span = from.endMs - from.startMs;
  const ratio = span > 0 ? clamp((ms - from.startMs) / span, 0, 1) : 0;
  return to.startMs + ratio * (to.endMs - to.startMs);
}

/** 이 악장에서 이 원본의 조각들. 기준 원본이면 null(그대로), 지도가 없으면 undefined */
function runsOf(
  part: MediaAlignmentPart,
  sourceId: number
): MediaAlignmentRun[] | null | undefined {
  if (sourceId === part.referenceSourceId) return null;
  return part.sources.find((source) => source.sourceId === sourceId)?.runs;
}

/** 조각 안에서 이 원본 시각의 기준 시각. 같은 값이 이어지면 가운데로 */
function referenceInRun(run: MediaAlignmentRun, stepMs: number, ms: number): number {
  const positions = run.positionsMs;
  const last = positions.length - 1;
  if (ms <= positions[0]) return run.referenceStartMs;
  if (ms >= positions[last]) return run.referenceStartMs + last * stepMs;
  let low = 0;
  let high = last;
  while (high - low > 1) {
    const middle = (low + high) >> 1;
    if (positions[middle] <= ms) low = middle;
    else high = middle;
  }
  const span = positions[high] - positions[low];
  const index = span > 0 ? low + (ms - positions[low]) / span : (low + high) / 2;
  return run.referenceStartMs + index * stepMs;
}

/**
 * 이 원본 시각의 기준 시각. 여러 조각에 걸리면 `nearReferenceMs` 에 가장 가까운 조각, 없으면 첫 조각(C1).
 * 지도가 없으면 null
 */
export function referenceOf(
  set: MediaAlignmentSet,
  part: MediaAlignmentPart,
  sourceId: number,
  ms: number,
  nearReferenceMs?: number | null
): number | null {
  const runs = runsOf(part, sourceId);
  if (runs === null) return clamp(ms, part.referenceStartMs, part.referenceEndMs);
  if (!runs || runs.length === 0 || !(set.stepMs > 0)) return null;
  const candidates = runs
    .filter((run) => ms >= run.positionsMs[0] && ms <= lastOf(run))
    .map((run) => referenceInRun(run, set.stepMs, ms));
  if (candidates.length > 0) {
    if (nearReferenceMs === undefined || nearReferenceMs === null) return candidates[0];
    return candidates.reduce((best, value) =>
      Math.abs(value - nearReferenceMs) < Math.abs(best - nearReferenceMs) ? value : best
    );
  }
  // 어느 조각에도 없다(조각 앞뒤·틈): 가장 가까운 조각 끝으로
  let best: { distance: number; reference: number } | null = null;
  for (const run of runs) {
    const before = run.positionsMs[0] - ms;
    const after = ms - lastOf(run);
    const distance = Math.max(before, after);
    const reference = before > 0 ? run.referenceStartMs : runEndReference(run, set.stepMs);
    if (!best || distance < best.distance) best = { distance, reference };
  }
  return best?.reference ?? null;
}

/** 기준 시각의 이 원본 시각. 지도가 없으면 null */
export function positionOf(
  set: MediaAlignmentSet,
  part: MediaAlignmentPart,
  sourceId: number,
  referenceMs: number
): number | null {
  const runs = runsOf(part, sourceId);
  if (runs === null) return clamp(referenceMs, part.referenceStartMs, part.referenceEndMs);
  if (!runs || runs.length === 0 || !(set.stepMs > 0)) return null;
  // 기준 시각이 든 조각: 시작이 그 시각 이하인 마지막 조각
  const run = [...runs].reverse().find((item) => item.referenceStartMs <= referenceMs) ?? runs[0];
  const positions = run.positionsMs;
  const index = clamp((referenceMs - run.referenceStartMs) / set.stepMs, 0, positions.length - 1);
  const low = Math.floor(index);
  const high = Math.min(positions.length - 1, low + 1);
  return positions[low] + (positions[high] - positions[low]) * (index - low);
}

function invalidAt(part: MediaAlignmentPart, sourceId: number, referenceMs: number): boolean {
  const source = part.sources.find((item) => item.sourceId === sourceId);
  return Boolean(
    source?.invalid.some(
      (gap) => referenceMs >= gap.referenceStartMs && referenceMs <= gap.referenceEndMs
    )
  );
}

/** 두 쪽이 같은 악장 지도에 올라 있으면 그 악장 */
export function sharedPart(
  set: MediaAlignmentSet | null | undefined,
  from: AlignedWindow,
  to: AlignedWindow
): MediaAlignmentPart | null {
  if (!set || from.partId !== to.partId) return null;
  const part =
    from.partId === WORK_PART_ID ? set.work : set.parts.find((item) => item.partId === from.partId);
  if (!part) return null;
  return runsOf(part, from.sourceId) !== undefined && runsOf(part, to.sourceId) !== undefined
    ? part
    : null;
}

/**
 * `from` 원본 `ms` 와 같은 지점인 `to` 원본 시각. 지도로 못 맞추면(지도 없음·무효 구간) 악장 안 비율.
 * 결과는 `to` 악장 범위 안으로 자른다
 */
export function alignedMoment(
  set: MediaAlignmentSet | null | undefined,
  from: AlignedWindow,
  ms: number,
  to: AlignedWindow,
  nearReferenceMs?: number | null
): AlignedMoment {
  const ratio = (): AlignedMoment => ({
    ms: carryRangeRatio(ms, from.range, to.range),
    referenceMs: null,
  });
  const part = sharedPart(set, from, to);
  if (!set || !part) return ratio();
  const referenceMs = referenceOf(set, part, from.sourceId, ms, nearReferenceMs);
  if (referenceMs === null) return ratio();
  if (invalidAt(part, from.sourceId, referenceMs) || invalidAt(part, to.sourceId, referenceMs))
    return { ...ratio(), referenceMs };
  const target = positionOf(set, part, to.sourceId, referenceMs);
  if (target === null) return ratio();
  return { ms: clamp(target, to.range.startMs, to.range.endMs), referenceMs };
}

/** 한쪽만 반복하는 경계: 이 원본(`lead`)은 `fromIndex` 조각 끝에서 다음 조각으로 뒤로 뛰고, 상대는 뛰지 않는다 */
export interface RepeatJump {
  /** 뒤로 뛰기 전 조각 */
  fromIndex: number;
  /** 뒤로 뛰기 전 조각의 마지막 원본 시각 */
  fromEndMs: number;
  /** 다음 조각(되감긴 판)의 첫 원본 시각 */
  toMs: number;
  /** 다음 조각의 시작 기준 시각 */
  referenceMs: number;
  /** 되감긴 판이 앞 판 끝(`fromEndMs`)에 다시 닿는 기준 시각. 여기까지가 한 번 더 듣는 곳 */
  replayEndReferenceMs: number;
  /** 한 번 더 듣는 곳의 첫째 판 시작 기준 시각(앞 조각에서 `toMs` 자리) */
  firstPassReferenceMs: number;
}

/**
 * `lead` 원본이 반복을 접어(조각이 뒤로 뛰어) 상대(`follow`)만 반복하는 경계들. 둘 다 접었으면 그 경계는 없다
 */
export function repeatJumps(
  set: MediaAlignmentSet | null | undefined,
  lead: AlignedWindow,
  follow: AlignedWindow
): RepeatJump[] {
  const part = set ? sharedPart(set, lead, follow) : null;
  if (!set || !part) return [];
  const runs = runsOf(part, lead.sourceId);
  if (!runs || runs.length < 2) return [];
  const jumps: RepeatJump[] = [];
  runs.forEach((current, index) => {
    const next = runs[index + 1];
    if (!next || next.positionsMs[0] > lastOf(current) - JUMP_BACK_MS) return;
    const before = positionOf(set, part, follow.sourceId, next.referenceStartMs - set.stepMs);
    const after = positionOf(set, part, follow.sourceId, next.referenceStartMs);
    if (before === null || after === null || after < before - JUMP_BACK_MS) return;
    jumps.push({
      fromIndex: index,
      fromEndMs: lastOf(current),
      toMs: next.positionsMs[0],
      referenceMs: next.referenceStartMs,
      replayEndReferenceMs: referenceInRun(next, set.stepMs, lastOf(current)),
      firstPassReferenceMs: referenceInRun(current, set.stepMs, next.positionsMs[0]),
    });
  });
  return jumps;
}

/**
 * 동시 재생에서 한쪽만 반복할 때(C2): 듣는 쪽(`lead`)이 반복 없는 연주라 지금 조각 끝에 닿았고, 다음 조각이
 * 뒤로 뛰는데(기준에만 있는 반복) 따라가는 쪽은 그 자리에서 뒤로 뛰지 않으면(따라가는 쪽은 실제로 반복한다)
 * 듣는 쪽도 다음 조각 첫 점으로 되감는다. 둘 다 반복을 접었으면 되감지 않는다(그대로 다음 판으로 넘어간다).
 * `referenceMs` 는 직전 기준 시각이다
 */
export function repeatRewind(
  set: MediaAlignmentSet | null | undefined,
  lead: AlignedWindow,
  leadMs: number,
  follow: AlignedWindow,
  referenceMs: number
): AlignedMoment | null {
  const part = set ? sharedPart(set, lead, follow) : null;
  const runs = part ? runsOf(part, lead.sourceId) : null;
  if (!runs || runs.length < 2) return null;
  const index = runs.reduce(
    (found, run, at) => (run.referenceStartMs <= referenceMs ? at : found),
    0
  );
  const jump = repeatJumps(set, lead, follow).find((item) => item.fromIndex === index);
  // 조각 끝을 막 넘었을 때만(재생으로 닿았을 때). 손으로 멀리 옮긴 자리는 되감지 않는다
  if (!jump || leadMs < jump.fromEndMs || leadMs > jump.fromEndMs + REWIND_WINDOW_MS) return null;
  return { ms: jump.toMs, referenceMs: jump.referenceMs };
}

import type { FavoritePerformanceItem } from '@/lib/api/client';
import AsyncStorage from '@react-native-async-storage/async-storage';

/**
 * 잠금 화면·알림 재생 카드의 하트(레퍼토리에 「이 연주」 담기·빼기)를 서버에 보내기 전에 적어 두는 대기열.
 * 「이 연주」는 (작품, 원본 영상) 쌍이다(/me/favorites/performances).
 * 안드로이드는 앱이 뒤에 있으면 JS 타이머가 멈춰 요청이 끝나지 않을 수 있다. 그래서 누르면 먼저 기기에 적고,
 * 보내서 끝나면 지운다. 앱이 앞으로 오거나 다음에 켜질 때 남은 것을 다시 보낸다.
 * - 같은 사람·같은 연주는 마지막으로 누른 것만 남긴다.
 * - 보내는 사람과 적은 사람이 다르면 보내지 않고 버린다(다른 계정 토큰으로 나가지 않게).
 * - 서버의 담기(ON DUPLICATE KEY)·빼기(DELETE)는 여러 번 보내도 같은 결과라 다시 보내도 된다.
 * 화면·네이티브에 기대지 않는다. 보내는 함수는 부르는 쪽이 넘긴다(features/player/components/now-playing-actions.tsx)
 */

export const PENDING_PERFORMANCE_SAVES_KEY = 'classicmap.pending-performance-saves';

/** 이만큼 보내도 끝나지 않으면 버린다 */
export const MAX_SEND_ATTEMPTS = 5;
/** 이보다 오래된 것은 버린다 */
export const MAX_PENDING_AGE_MS = 7 * 24 * 60 * 60 * 1000;
/** 보낸 뒤 이 시간이 지나도 답이 없으면 멈춘 것으로 보고 다시 보낸다(뒤에서 멈춘 요청) */
export const STALE_SEND_MS = 15_000;

/** 담을 「이 연주」 */
export interface PerformanceSaveTarget {
  pieceId: number;
  sourceId: number;
}

export interface PendingPerformanceSave {
  /** Clerk 사용자 id. 이 사람이 로그인해 있을 때만 보낸다 */
  userId: string;
  pieceId: number;
  sourceId: number;
  /** true 면 담기, false 면 빼기 */
  saved: boolean;
  /** 누를 때마다 새로 붙는 번호. 늦게 끝난 옛 요청이 새로 누른 것을 지우지 않게 비교한다 */
  seq: number;
  /** 적은 시각(ms) */
  createdAt: number;
  attempts: number;
}

/**
 * 다시 보내도 소용없는 실패. 보내는 함수가 이것을 던지면 다시 보내지 않고 바로 버린다
 * (비교 화면에 없는 연주 404, 잘못된 요청 400, 로그인이 풀림 401)
 */
export class RejectedSaveError extends Error {
  readonly status: number;

  constructor(status: number) {
    super(`save rejected (${status})`);
    this.status = status;
    this.name = 'RejectedSaveError';
  }
}

/** 이 상태 코드면 다시 보내지 않는다. 다시 보내는 것은 네트워크 오류와 5xx 뿐이다 */
export function isFinalSaveStatus(status: number): boolean {
  return status === 400 || status === 401 || status === 404;
}

export interface FlushResult {
  /** 서버에 반영되어 지운 것 */
  sent: PendingPerformanceSave[];
  /** 너무 오래됐거나 너무 많이 실패했거나 다른 사람 것이라 버린 것 */
  dropped: PendingPerformanceSave[];
  /** 서버가 받지 않아(RejectedSaveError) 버린 것. 화면에 먼저 반영한 상태를 되돌려야 한다 */
  rejected: PendingPerformanceSave[];
}

let entries: PendingPerformanceSave[] | null = null;
let lastSeq = 0;
/** 지금 보내는 중인 seq 와 보낸 시각 */
const inflight = new Map<number, number>();
/** 기기 저장 읽기·쓰기를 한 줄로 세운다 */
let chain: Promise<unknown> = Promise.resolve();

function serial<T>(task: () => Promise<T>): Promise<T> {
  const run = chain.then(task, task);
  chain = run.catch(() => undefined);
  return run;
}

function isEntry(value: unknown): value is PendingPerformanceSave {
  if (typeof value !== 'object' || value === null) return false;
  const entry = value as Record<string, unknown>;
  return (
    typeof entry.userId === 'string' &&
    typeof entry.pieceId === 'number' &&
    typeof entry.sourceId === 'number' &&
    typeof entry.saved === 'boolean' &&
    typeof entry.seq === 'number' &&
    typeof entry.createdAt === 'number' &&
    typeof entry.attempts === 'number'
  );
}

async function load(): Promise<PendingPerformanceSave[]> {
  if (entries) return entries;
  let loaded: PendingPerformanceSave[] = [];
  try {
    const raw = await AsyncStorage.getItem(PENDING_PERFORMANCE_SAVES_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    if (Array.isArray(parsed)) loaded = parsed.filter(isEntry);
  } catch {
    loaded = [];
  }
  // 읽는 사이에 누른 것이 있으면 그것이 더 새것이다
  entries = entries ?? loaded;
  for (const entry of entries) lastSeq = Math.max(lastSeq, entry.seq);
  return entries;
}

async function persist(next: PendingPerformanceSave[]): Promise<void> {
  entries = next;
  try {
    if (next.length === 0) await AsyncStorage.removeItem(PENDING_PERFORMANCE_SAVES_KEY);
    else await AsyncStorage.setItem(PENDING_PERFORMANCE_SAVES_KEY, JSON.stringify(next));
  } catch {
    // 기기에 못 적어도 메모리에는 남아 이번 실행 동안은 다시 보낸다
  }
}

function nextSeq(): number {
  lastSeq = Math.max(lastSeq + 1, Date.now());
  return lastSeq;
}

/** 대기열·맵에서 연주를 가리키는 키 */
export function performanceSaveKey({ pieceId, sourceId }: PerformanceSaveTarget): string {
  return `${pieceId}:${sourceId}`;
}

function sameTarget(a: PerformanceSaveTarget, b: PerformanceSaveTarget): boolean {
  return a.pieceId === b.pieceId && a.sourceId === b.sourceId;
}

/** 이 사람이 아직 서버에 반영하지 못한 하트. performanceSaveKey → 담김 여부 */
export function pendingPerformanceSavesFor(userId: string): Promise<Map<string, boolean>> {
  return serial(async () => {
    const list = await load();
    return new Map(
      list
        .filter((entry) => entry.userId === userId)
        .map((entry) => [performanceSaveKey(entry), entry.saved])
    );
  });
}

/** 하트 누름을 적는다. 같은 사람·같은 연주의 앞선 것은 지운다 */
export function enqueuePerformanceSave(
  userId: string,
  target: PerformanceSaveTarget,
  saved: boolean,
  now: number = Date.now()
): Promise<PendingPerformanceSave> {
  return serial(async () => {
    const list = await load();
    const entry: PendingPerformanceSave = {
      userId,
      pieceId: target.pieceId,
      sourceId: target.sourceId,
      saved,
      seq: nextSeq(),
      createdAt: now,
      attempts: 0,
    };
    await persist([
      ...list.filter((item) => item.userId !== userId || !sameTarget(item, target)),
      entry,
    ]);
    return entry;
  });
}

/**
 * 이 사람의 남은 하트를 보낸다. 끝난 것은 지우고, 다른 사람 것·너무 오래된 것·너무 많이 실패한 것은 버린다.
 * 보내는 중인 것은 STALE_SEND_MS 가 지나기 전에는 다시 보내지 않는다(그 뒤에는 멈춘 것으로 보고 다시 보낸다).
 * 보내는 함수가 RejectedSaveError 를 던지면 다시 보내지 않고 rejected 로 돌려준다
 */
export async function flushPendingPerformanceSaves(
  userId: string,
  send: (target: PerformanceSaveTarget, saved: boolean) => Promise<void>,
  now: number = Date.now()
): Promise<FlushResult> {
  const dropped: PendingPerformanceSave[] = [];
  const toSend = await serial(async () => {
    const list = await load();
    const keep: PendingPerformanceSave[] = [];
    const ready: PendingPerformanceSave[] = [];
    for (const entry of list) {
      if (
        entry.userId !== userId ||
        entry.attempts >= MAX_SEND_ATTEMPTS ||
        now - entry.createdAt > MAX_PENDING_AGE_MS
      ) {
        dropped.push(entry);
        continue;
      }
      const startedAt = inflight.get(entry.seq);
      if (startedAt === undefined || now - startedAt >= STALE_SEND_MS) {
        const sending = { ...entry, attempts: entry.attempts + 1 };
        ready.push(sending);
        keep.push(sending);
      } else {
        keep.push(entry);
      }
    }
    if (dropped.length > 0 || ready.length > 0) await persist(keep);
    return ready;
  });

  const results = await Promise.all(
    toSend.map(async (entry) => {
      inflight.set(entry.seq, now);
      try {
        await send({ pieceId: entry.pieceId, sourceId: entry.sourceId }, entry.saved);
        return { entry, ok: true, rejected: false };
      } catch (error) {
        return { entry, ok: false, rejected: error instanceof RejectedSaveError };
      } finally {
        inflight.delete(entry.seq);
      }
    })
  );
  const sent = results.filter((r) => r.ok).map((r) => r.entry);
  const rejected = results.filter((r) => r.rejected).map((r) => r.entry);
  const doneSeqs = new Set([...sent, ...rejected].map((entry) => entry.seq));
  if (doneSeqs.size > 0) {
    await serial(async () => {
      const list = await load();
      // 보내는 사이에 다시 누른 것(seq 가 다름)은 남긴다
      await persist(list.filter((entry) => !doneSeqs.has(entry.seq)));
    });
  }
  return { sent, dropped, rejected };
}

/**
 * 담은 연주 캐시(/me/favorites/performances)에 담기·빼기를 바로 반영한 새 목록. 이미 그 상태면 그대로 돌려준다.
 * 담을 때 목록 줄에 그릴 정보는 부르는 쪽이 아는 만큼 넘긴다(서버 목록을 다시 받으면 바뀐다)
 */
export function applyPerformanceSaved(
  items: FavoritePerformanceItem[] | undefined,
  target: PerformanceSaveTarget,
  saved: boolean,
  item: () => FavoritePerformanceItem
): FavoritePerformanceItem[] | undefined {
  if (!items) return items;
  const has = items.some((entry) => sameTarget(entry, target));
  if (has === saved) return items;
  return saved ? [item(), ...items] : items.filter((entry) => !sameTarget(entry, target));
}

export function resetPendingPerformanceSavesForTest(): void {
  entries = null;
  lastSeq = 0;
  inflight.clear();
  chain = Promise.resolve();
}

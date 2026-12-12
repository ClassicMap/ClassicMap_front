import { API_BASE_URL, authenticatedFetch } from '@/lib/api/client';
import { WORK_PART_ID } from '@/lib/player/media-alignment';
import type {
  MediaAlignmentGap,
  MediaAlignmentPart,
  MediaAlignmentRun,
  MediaAlignmentSet,
  MediaAlignmentSource,
} from '@/types/models';

/**
 * 전곡 악장 정렬 지도(`GET /pieces/{id}/media-alignments`)를 읽는다.
 * 같은 지점을 맞추는 데 곁들이는 값이라(없으면 악장 안 비율로 맞춘다) 모양이 틀린 원본·악장은 던지지 않고 뺀다
 */

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isMs(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

function isId(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0;
}

function parseRun(value: unknown): MediaAlignmentRun | null {
  if (!isRecord(value) || !isMs(value.referenceStartMs)) return null;
  const positions = value.positionsMs;
  if (!Array.isArray(positions) || positions.length === 0 || !positions.every(isMs)) return null;
  // 조각 안에서는 줄지 않아야 거꾸로 찾을 수 있다
  for (let index = 1; index < positions.length; index += 1) {
    if (positions[index] < positions[index - 1]) return null;
  }
  return { referenceStartMs: value.referenceStartMs, positionsMs: positions };
}

function parseGap(value: unknown): MediaAlignmentGap | null {
  if (!isRecord(value) || !isMs(value.referenceStartMs) || !isMs(value.referenceEndMs)) return null;
  if (value.referenceEndMs < value.referenceStartMs) return null;
  return { referenceStartMs: value.referenceStartMs, referenceEndMs: value.referenceEndMs };
}

function parseSource(value: unknown): MediaAlignmentSource | null {
  if (!isRecord(value) || !isId(value.sourceId)) return null;
  if (!Array.isArray(value.runs) || value.runs.length === 0) return null;
  const runs = value.runs.map(parseRun);
  if (runs.some((run) => run === null)) return null;
  const sorted = (runs as MediaAlignmentRun[]).sort(
    (left, right) => left.referenceStartMs - right.referenceStartMs
  );
  // 무효 구간을 못 읽으면 지도를 믿을 곳을 모르니 원본째 뺀다
  const invalid = Array.isArray(value.invalid) ? value.invalid.map(parseGap) : [null];
  if (invalid.some((gap) => gap === null)) return null;
  return { sourceId: value.sourceId, runs: sorted, invalid: invalid as MediaAlignmentGap[] };
}

function parsePart(value: unknown): MediaAlignmentPart | null {
  if (!isRecord(value) || !isId(value.partId)) return null;
  return parseUnit(value, value.partId);
}

/** 악장 하나 또는 작품 전체(`work`, 악장 id 자리는 `WORK_PART_ID`)의 지도 */
function parseUnit(value: Record<string, unknown>, partId: number): MediaAlignmentPart | null {
  if (!isId(value.referenceSourceId)) return null;
  const { referenceStartMs, referenceEndMs } = value;
  if (!isMs(referenceStartMs) || !isMs(referenceEndMs) || referenceEndMs <= referenceStartMs)
    return null;
  const sources = (Array.isArray(value.sources) ? value.sources : [])
    .map(parseSource)
    .filter((source): source is MediaAlignmentSource => source !== null);
  if (sources.length === 0) return null;
  return {
    partId,
    referenceSourceId: value.referenceSourceId,
    referenceStartMs,
    referenceEndMs,
    sources,
  };
}

/**
 * 응답 하나를 읽는다. 간격을 모르거나 읽을 악장이 없으면 빈 지도(악장 안 비율로 맞춘다).
 * 단악장 곡은 악장 대신 작품 단위 지도(`work`)가 온다. 악장 지도가 있으면 `work` 는 보지 않는다
 */
export function parseMediaAlignments(value: unknown, pieceId: number): MediaAlignmentSet {
  const empty: MediaAlignmentSet = { pieceId, stepMs: 0, parts: [] };
  if (!isRecord(value)) return empty;
  const { stepMs } = value;
  if (typeof stepMs !== 'number' || !Number.isInteger(stepMs) || stepMs <= 0) return empty;
  const parts = (Array.isArray(value.parts) ? value.parts : [])
    .map(parsePart)
    .filter((part): part is MediaAlignmentPart => part !== null);
  const work =
    parts.length === 0 && isRecord(value.work) ? parseUnit(value.work, WORK_PART_ID) : null;
  return work ? { pieceId, stepMs, parts, work } : { pieceId, stepMs, parts };
}

export const MediaAlignmentAPI = {
  /** 작품의 전곡 악장 정렬 지도. 작품이 없거나(404) 지도가 없으면 빈 지도 */
  async getPieceAlignments(pieceId: number): Promise<MediaAlignmentSet> {
    const response = await authenticatedFetch(`${API_BASE_URL}/pieces/${pieceId}/media-alignments`);
    if (response.status === 404) return { pieceId, stepMs: 0, parts: [] };
    if (!response.ok) {
      throw new Error(`정렬 지도를 불러오지 못했습니다. (${response.status})`);
    }
    return parseMediaAlignments(await response.json(), pieceId);
  },
};

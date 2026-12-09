/**
 * 재생 위치 좌표. 재생 스토어는 연주별 위치·세션을 원본 좌표(원본 영상 처음부터 잰 초)로 둔다.
 * 클립은 원본의 `startMs` 부터 잘라 낸 파일이라 클립 초 = 원본 초 − startMs/1000 이다.
 * 미디어 손잡이·1:1 화면은 자기가 트는 파일의 초로 말하고, 바꾸기는 여기 함수로 한다.
 * 위치가 없으면(지운 것) 「처음부터」다. 0 같은 숫자로 처음을 나타내지 않는다(원본 0초는 띠 시작이 아니다).
 */

/** 끝에서 이만큼 안쪽이면 다 들은 것으로 보고 다음에는 처음부터 */
export const END_MARGIN_SEC = 0.75;

/** 원본 좌표의 띠(클립) 범위를 가진 연주 */
export interface BandSource {
  startMs: number;
  endMs: number;
}

/** 클립 파일 0초가 원본의 몇 초인지 */
export function clipOffsetSec(band: BandSource): number {
  return band.startMs / 1000;
}

/** 클립 길이(초) */
export function clipLengthSec(band: BandSource): number {
  return Math.max(0, (band.endMs - band.startMs) / 1000);
}

/**
 * 이 길이의 미디어에서 이어 들을 위치(미디어 초). 처음이거나 끝 근처면 null(처음부터).
 * 길이를 모르면(0) 앞쪽만 본다
 */
export function resumableSeconds(seconds: number, lengthSec: number): number | null {
  if (!Number.isFinite(seconds) || seconds <= 0) return null;
  if (lengthSec > 0 && seconds >= lengthSec - END_MARGIN_SEC) return null;
  return seconds;
}

/**
 * 원본 좌표 위치를 이 연주의 클립 초로. 위치가 없거나 띠 밖(이어 듣다 띠를 벗어났거나 끝 근처)이면 0(띠 시작).
 * 1:1 처럼 클립만 트는 화면이 쓴다
 */
export function clipSecondsAt(sourceSec: number | undefined, band: BandSource): number {
  if (sourceSec === undefined) return 0;
  return resumableSeconds(sourceSec - clipOffsetSec(band), clipLengthSec(band)) ?? 0;
}

/**
 * 원본 좌표 위치를 이 연주의 클립 초로 그대로 바꾼다. 위치가 없거나 띠 앞이면 0(띠 시작).
 * 끝 근처를 처음으로 돌리지 않는다: 1:1 넘겨받기·네이티브 1:1 처럼 실제 미디어 길이로 직접 가리는 곳이 쓴다
 * (띠의 명목 길이는 실제 파일 길이와 조금 다를 수 있다)
 */
export function clipSecondsOf(sourceSec: number | undefined, band: BandSource): number {
  if (sourceSec === undefined) return 0;
  const clipSec = sourceSec - clipOffsetSec(band);
  return Number.isFinite(clipSec) && clipSec > 0 ? clipSec : 0;
}

/**
 * 클립 초를 원본 좌표로. 처음이면 null(위치를 지운다).
 * 길이를 주면 그 길이의 끝 근처도 null 이다. 길이를 안 주면 끝은 보지 않는다(1:1 에서 손으로 옮긴 자리는 그대로 둔다)
 */
export function sourceSecondsAt(
  clipSec: number,
  band: BandSource,
  lengthSec?: number
): number | null {
  const resumable = resumableSeconds(clipSec, lengthSec ?? 0);
  return resumable === null ? null : clipOffsetSec(band) + resumable;
}

/** 세션 v1 에서 위치를 옮길 때 보는 트랙 모양 */
interface TrackLike {
  performanceId: number;
  startMs: number;
}

function trackLike(value: unknown): TrackLike | null {
  if (!value || typeof value !== 'object') return null;
  const record = value as Record<string, unknown>;
  return typeof record.performanceId === 'number' && typeof record.startMs === 'number'
    ? { performanceId: record.performanceId, startMs: record.startMs }
    : null;
}

/**
 * 세션 v1(위치가 클립 초)을 v2(원본 좌표)로 옮긴다. 지금 곡·들은 곡·미룬 곡 트랙에서 `startMs` 를 아는 연주의
 * 위치만 `위치 + startMs/1000` 으로 바꾸고, 모르는 연주의 위치는 버린다. 나머지 칸은 그대로 둔다.
 * 읽을 수 없으면 null
 */
export function migrateSessionV1(raw: string | null): string | null {
  if (!raw) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
  const record = parsed as Record<string, unknown>;
  const starts = new Map<number, number>();
  const learn = (value: unknown) => {
    const track = trackLike(value);
    if (track) starts.set(track.performanceId, track.startMs);
  };
  learn(record.current);
  for (const list of [record.history, record.forward]) {
    if (!Array.isArray(list)) continue;
    for (const entry of list) {
      if (entry && typeof entry === 'object') learn((entry as Record<string, unknown>).track);
    }
  }
  const positions = (Array.isArray(record.positions) ? record.positions : []).flatMap(
    (entry): [number, number][] => {
      if (!Array.isArray(entry) || entry.length !== 2) return [];
      const [id, seconds] = entry as unknown[];
      if (typeof id !== 'number' || typeof seconds !== 'number' || !Number.isFinite(seconds))
        return [];
      const startMs = starts.get(id);
      // 처음(0초)은 위치 없음과 같다
      if (startMs === undefined || seconds <= 0) return [];
      return [[id, Math.round((startMs / 1000 + seconds) * 10) / 10]];
    }
  );
  return JSON.stringify({ ...record, positions });
}

import { fileMediaOf, shownRangeMs } from '@/lib/data/shown-length';
import type {
  ComparisonPerformance,
  LoudnessProfile,
  MediaRange,
  PerformanceMedia,
} from '@/types/models';

/** 곡선 점 수 상한. 악장 하나(수십 분)도 띠 곡선(약 120점)과 비슷한 굵기로 그린다 */
const MAX_POINTS = 240;
/** 처음 이만큼의 평균이 `startRelDb` 다(띠 곡선과 같다) */
const START_WINDOW_MS = 5_000;

/** 악장(또는 작품) 범위로 자른 원본 음량 곡선과 그 범위(원본 좌표 ms) */
export interface MovementCurve {
  profile: LoudnessProfile;
  range: MediaRange;
}

/**
 * 원본 파일 음량 곡선을 카드가 보여 주는 범위(띠가 든 악장, 모르면 작품)로 잘라 그 안에서 다시
 * 가장 센 곳을 0dB 로 맞춘다. 점은 범위 처음과 끝을 잇는 고른 간격이라 진행률 = 범위 안 비율이다.
 * 곡선이 없거나 범위를 다 덮지 못하면 null(띠 곡선을 그린다)
 */
export function movementCurve(
  media: Pick<PerformanceMedia, 'loudness' | 'part' | 'work'>,
  maxPoints = MAX_POINTS
): MovementCurve | null {
  const loudness = media.loudness;
  if (!loudness) return null;
  const { startMs: rangeStartMs, endMs: rangeEndMs } = shownRangeMs(media);
  const range = { startMs: rangeStartMs, endMs: rangeEndMs };
  const { stepMs, startMs, curveRelDb: source } = loudness;
  const lastMs = startMs + (source.length - 1) * stepMs;
  // 곡선 끝 한 칸 안은 덮은 것으로 본다(점 간격만큼 어긋날 수 있다)
  if (startMs > range.startMs + stepMs || lastMs < range.endMs - stepMs) return null;
  const length = range.endMs - range.startMs;
  const count = Math.max(2, Math.min(maxPoints, Math.floor(length / stepMs) + 1));
  const gap = length / (count - 1);

  const at = (ms: number) => {
    const position = Math.min(source.length - 1, Math.max(0, (ms - startMs) / stepMs));
    const lower = Math.floor(position);
    const upper = Math.min(source.length - 1, lower + 1);
    return source[lower] + (source[upper] - source[lower]) * (position - lower);
  };
  // 점마다 그 칸에 드는 원래 점들의 평균(없으면 사이 값). 줄여도 짧게 튄 값에 끌리지 않는다
  const raw = Array.from({ length: count }, (_, index) => {
    const center = range.startMs + index * gap;
    const from = Math.ceil((center - gap / 2 - startMs) / stepMs);
    const to = Math.floor((center + gap / 2 - startMs) / stepMs);
    let sum = 0;
    let seen = 0;
    for (let point = Math.max(0, from); point <= Math.min(source.length - 1, to); point += 1) {
      sum += source[point];
      seen += 1;
    }
    return seen > 0 ? sum / seen : at(center);
  });

  const peak = Math.max(...raw);
  const curveRelDb = raw.map((value) => round(value - peak));
  const peakIndex = curveRelDb.indexOf(0);
  const startPoints = curveRelDb.filter((_, index) => index * gap < START_WINDOW_MS);
  const sorted = [...curveRelDb].sort((left, right) => left - right);
  const quantile = (q: number) => sorted[Math.floor((sorted.length - 1) * q)];
  return {
    range,
    profile: {
      stepMs: gap,
      curveRelDb,
      startRelDb: round(startPoints.reduce((sum, value) => sum + value, 0) / startPoints.length),
      peakMs: Math.round(peakIndex * gap),
      peakRatio: count > 1 ? peakIndex / (count - 1) : 0,
      rangeDb: round(quantile(0.9) - quantile(0.1)),
    },
  };
}

function round(value: number): number {
  return Math.round(value * 100) / 100;
}

/** 원본 좌표 ms 의 범위 안 진행률(0~1). 범위 밖이면 undefined */
export function ratioIn(range: MediaRange, sourceMs: number): number | undefined {
  const length = range.endMs - range.startMs;
  if (length <= 0 || sourceMs < range.startMs || sourceMs > range.endMs) return undefined;
  return (sourceMs - range.startMs) / length;
}

const cache = new WeakMap<PerformanceMedia, MovementCurve | null>();

/**
 * 이 연주 카드에 그릴 악장 곡선. 원본 파일로 트는 연주(`fileMediaOf`)이고 원본 곡선이 범위를 덮을 때만.
 * 아니면 null(띠 곡선). 같은 `media` 는 한 번만 계산한다
 */
export function movementCurveOf(
  performance: Pick<ComparisonPerformance, 'media'>,
  fileShown: boolean
): MovementCurve | null {
  const media = fileMediaOf(performance, fileShown);
  if (!media?.loudness) return null;
  if (!cache.has(media)) cache.set(media, movementCurve(media));
  return cache.get(media) ?? null;
}

/**
 * 한 구간 화면에서 악장 곡선을 그릴지. 곡선이 있는 연주(띠 곡선이나 원본 곡선)가 모두 악장 곡선을
 * 그릴 수 있을 때만 true. 하나라도 못 그리면 전부 띠 곡선을 그린다(길이·눈금이 섞이면 견줄 수 없다)
 */
export function movementCurvesShown(
  performances: readonly Pick<ComparisonPerformance, 'media' | 'loudness'>[],
  fileShown: boolean
): boolean {
  if (!fileShown) return false;
  const drawn = performances.filter(
    (performance) => performance.loudness || movementCurveOf(performance, true)
  );
  return (
    drawn.length > 0 && drawn.every((performance) => movementCurveOf(performance, true) !== null)
  );
}

/**
 * 이 카드에 그릴 곡선. `movement`(그 화면의 `movementCurvesShown`)이면 악장 곡선, 아니면 띠 곡선.
 * 같은 화면의 눈금(`sharedFloorDb`)도 이것으로 맞춘다
 */
export function drawnLoudnessOf(
  performance: Pick<ComparisonPerformance, 'media' | 'loudness'>,
  movement: boolean
): LoudnessProfile | null {
  return (movement ? movementCurveOf(performance, true)?.profile : null) ?? performance.loudness;
}

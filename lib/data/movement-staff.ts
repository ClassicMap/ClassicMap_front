import type { MediaPart, MediaRange, PerformanceMedia } from '@/types/models';

/** 오선 위 악장 한 칸 */
export interface MovementCell {
  partId: number;
  /** 작품 왼쪽 끝에서의 위치·폭(%) */
  leftPercent: number;
  widthPercent: number;
  /** 이 악장을 누르면 고를 구간(기준 연주가 친 구간 먼저). 이 악장에 구간이 없으면 null */
  sectorId: number | null;
}

/** 악장 안에 옅게 남기는 구간 띠(누르면 그 구간) */
export interface MovementBand {
  sectorId: number;
  leftPercent: number;
  widthPercent: number;
  /** 원본 파일 기준 띠 범위(ms). 툴팁에 「비교 구간 m:ss–m:ss」로 적는다 */
  startMs: number;
  endMs: number;
}

export interface MovementStaffLayout {
  cells: MovementCell[];
  bands: MovementBand[];
  /** 칠할 악장: 작품 창으로 듣는 중이면 지금 악장, 아니면 고른 구간이 든 악장. 모르면 null */
  activePartId: number | null;
  /** 고른 구간이 든 악장. 모르면 null */
  selectedPartId: number | null;
}

export interface MovementStaffSector {
  id: number;
  /** 구간이 걸린 최상위 악장 */
  partId: number | null;
  /** 기준 연주와 같은 원본에서 이 구간의 띠. 그 원본에 이 구간이 없으면 null */
  band: MediaRange | null;
}

/**
 * 전곡 모드 오선: 기준 연주의 원본 좌표로 작품 전체를 놓고 악장마다 칸을 그린다.
 * 구간은 악장 id 로 칸에 붙이고(모르면 띠가 든 칸), 띠는 그 칸 안에 옅게 남긴다.
 * `playingPartId`(작품 창으로 듣는 중인 악장)가 이 원본의 악장이면 그 칸을 칠한다.
 * 악장이 둘 미만이면 null(지금처럼 띠만 그린다)
 */
export function placeMovements(
  media: Pick<PerformanceMedia, 'work' | 'parts'>,
  sectors: readonly MovementStaffSector[],
  activeSectorId: number | undefined,
  playingPartId: number | null = null
): MovementStaffLayout | null {
  const { work, parts } = media;
  const total = work.endMs - work.startMs;
  if (parts.length < 2 || total <= 0) return null;
  const percent = (ms: number) => ((ms - work.startMs) / total) * 100;
  const inside = (range: MediaRange, band: MediaRange) =>
    band.startMs >= range.startMs && band.startMs < range.endMs;
  const partOf = (sector: MovementStaffSector): number | null => {
    if (sector.partId !== null && parts.some((part) => part.partId === sector.partId))
      return sector.partId;
    const band = sector.band;
    return band ? (parts.find((part) => inside(part, band))?.partId ?? null) : null;
  };

  const cells = parts.map((part) => {
    const start = Math.max(part.startMs, work.startMs);
    const end = Math.min(part.endMs, work.endMs);
    // 같은 악장이 판에 따라 구간 둘로 나뉘면(카덴차 두 판) 기준 연주가 친 구간을 칸에 올린다.
    // 첫 구간을 그대로 쓰면 이 연주에 없는 판의 이름이 칸에 붙고, 누르면 이 연주자가 빠진 구간이 열린다
    const inPart = sectors.filter((sector) => partOf(sector) === part.partId);
    return {
      partId: part.partId,
      leftPercent: percent(start),
      widthPercent: Math.max(0, percent(end) - percent(start)),
      sectorId: (inPart.find((sector) => sector.band !== null) ?? inPart[0])?.id ?? null,
    };
  });
  const bands = sectors.flatMap((sector) => {
    const band = sector.band;
    if (!band || band.endMs <= band.startMs || !inside(work, band)) return [];
    const end = Math.min(band.endMs, work.endMs);
    return [
      {
        sectorId: sector.id,
        leftPercent: percent(band.startMs),
        widthPercent: percent(end) - percent(band.startMs),
        startMs: band.startMs,
        endMs: end,
      },
    ];
  });
  const active = sectors.find((sector) => sector.id === activeSectorId);
  const selectedPartId = active ? partOf(active) : null;
  const playing = parts.some((part) => part.partId === playingPartId) ? playingPartId : null;
  return { cells, bands, activePartId: playing ?? selectedPartId, selectedPartId };
}

/**
 * 원본 좌표 ms 가 든 악장 id. 악장 사이 쉼은 앞 악장으로 본다. 첫 악장 앞이거나 악장을 모르면 null
 */
export function partAt(
  parts: readonly Pick<MediaPart, 'partId' | 'startMs'>[],
  sourceMs: number
): number | null {
  let found: number | null = null;
  for (const part of parts) {
    if (part.startMs > sourceMs) break;
    found = part.partId;
  }
  return found;
}

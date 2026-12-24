/**
 * 구간 오선에 무엇을 어디에 올릴지 정한다. 칩 줄을 없앤 뒤에는 모든 구간이
 * 오선 칸·칸 안 띠·[전곡] 버튼·「오선 밖」 칩 중 하나로 반드시 닿아야 한다.
 */

import type { MovementBand, MovementStaffLayout } from '@/lib/data/movement-staff';
import { placeSections } from '@/features/compare/lib/section-timeline';

/** 누르면 구간을 고르는 오선 칸. 전곡 모드는 악장 칸, 발췌 오선은 구간 블록 */
export interface StaffBlock {
  key: string;
  sectorId: number;
  /** 칸이 든 최상위 악장. 모르면 null */
  partId: number | null;
  leftPercent: number;
  widthPercent: number;
}

/** 악장 구역. 빠르기말과 겹세로줄, 조·박자 바뀜을 여기에 붙인다 */
export interface StaffMovement {
  /** 최상위 악장. 빠르기말을 여기서 찾는다 */
  partId: number;
  /** 조·박자를 찾을 악장. 구간이 하위 악장(레퀴엠 Sequenz 안 Lacrimosa)에 걸리면 그 하위 악장 */
  notationPartId: number;
  leftPercent: number;
  widthPercent: number;
}

export interface StaffModel {
  kind: 'movements' | 'excerpts';
  blocks: StaffBlock[];
  /** 악장 칸 시간 축 위 구간 범위(전곡 모드만) */
  bands: MovementBand[];
  /** 시간 순 악장 구역. 첫 구역은 0% 에서 시작한다. 악장을 모르면 빈 목록 */
  movements: StaffMovement[];
  /** 칠할 칸(작품 창으로 듣는 중이면 지금 악장) */
  activeKey: string | null;
  /** 고른 구간의 칸 */
  selectedKey: string | null;
  /** 오선에 못 올린 구간(다른 영상에서 온 구간 등). 전곡 구간은 빼고 받은 순서대로 */
  offStaff: number[];
  /** 축을 기준 연주가 아닌 다른 연주에서 빌렸다. 띠의 시각은 그 연주의 것이라 글로 적지 않는다 */
  borrowedAxis?: boolean;
}

export interface StaffSector {
  id: number;
  partId: number | null;
  whole: boolean;
}

function offStaffOf(sectors: readonly StaffSector[], reachable: ReadonlySet<number>): number[] {
  return sectors.filter((sector) => !sector.whole && !reachable.has(sector.id)).map((s) => s.id);
}

/**
 * 전곡 모드: 악장마다 칸 하나. 칸을 누르면 기준 연주가 친 그 악장의 첫 구간(고른 구간이 든 칸이면 그 구간)을 고르고,
 * 같은 악장의 다른 구간은 칸 안 띠로 고른다. 띠도 칸도 없는 구간은 오선 밖으로 보낸다
 */
export function movementModel(
  layout: MovementStaffLayout,
  sectors: readonly StaffSector[],
  activeSectorId: number | undefined
): StaffModel {
  const blocks = layout.cells.flatMap((cell) => {
    const selected = cell.partId === layout.selectedPartId && activeSectorId !== undefined;
    const sectorId = selected ? activeSectorId : cell.sectorId;
    if (sectorId === null) return [];
    return [
      {
        key: `part-${cell.partId}`,
        sectorId,
        partId: cell.partId,
        leftPercent: cell.leftPercent,
        widthPercent: cell.widthPercent,
      },
    ];
  });
  const reachable = new Set<number>([
    ...layout.cells.flatMap((cell) => (cell.sectorId === null ? [] : [cell.sectorId])),
    ...layout.bands.map((band) => band.sectorId),
  ]);
  const keyOf = (partId: number | null) =>
    partId !== null && blocks.some((block) => block.partId === partId) ? `part-${partId}` : null;
  return {
    kind: 'movements',
    blocks,
    bands: layout.bands,
    movements: layout.cells.map(({ partId, leftPercent, widthPercent }) => ({
      partId,
      notationPartId: partId,
      leftPercent,
      widthPercent,
    })),
    activeKey: keyOf(layout.activePartId),
    selectedKey: keyOf(layout.selectedPartId),
    offStaff: offStaffOf(sectors, reachable),
  };
}

export interface StaffClip {
  sectorId: number;
  partId: number | null;
  /** 조·박자를 찾을 악장. 없으면 partId */
  notationPartId?: number | null;
  startMs: number;
  endMs: number;
}

/**
 * 발췌 오선: 같은 원본 영상 안의 구간을 실제 시각으로 놓는다(설계 문서 4.7.5).
 * 악장 경계는 백엔드에 없어(B24) 앞 악장 마지막 구간 끝과 다음 악장 첫 구간 시작의 중간으로 잡는다.
 * 구간이 하나뿐인 작품은 위치를 잴 축이 없어(축 길이 = 그 구간 끝) 오선 전체를 칸 하나로 둔다.
 * 구간이 여럿인데 한 영상에 하나만 실리면 오선이 말해 줄 것이 없어 null(칩 줄)이다.
 * 블록이 하나도 없으면 null(칩 줄로 되돌린다). 전곡 구간만 있으면 블록 없이 오선만 둔다
 */
export function excerptModel(
  clips: readonly StaffClip[],
  sectors: readonly StaffSector[],
  activeSectorId: number | undefined
): StaffModel | null {
  const sorted = [...clips]
    .filter((clip) => Number.isFinite(clip.startMs) && clip.endMs > clip.startMs)
    .sort((a, b) => a.startMs - b.startMs);
  const hasWhole = sectors.some((sector) => sector.whole);
  const excerpts = sectors.filter((sector) => !sector.whole).length;
  if (sorted.length === 0 && !hasWhole) return null;
  if (sorted.length === 1 && excerpts > 1) return null;
  const placements =
    sorted.length === 1
      ? [{ leftPercent: 0, widthPercent: 100 }]
      : placeSections(sorted).map(({ leftPercent, widthPercent }) => ({
          leftPercent,
          widthPercent,
        }));
  if (placements.length !== sorted.length) return null;
  const blocks = sorted.map((clip, index) => ({
    key: `sector-${clip.sectorId}`,
    sectorId: clip.sectorId,
    partId: clip.partId,
    ...placements[index],
  }));

  // 구역은 조·박자를 찾을 악장마다 나눈다. 같은 최상위 악장 안 하위 악장(Confutatis → Lacrimosa)도
  // 조·박자가 바뀌니 겹세로줄로 가른다
  const movements: StaffMovement[] = [];
  if (blocks.length > 0 && sorted.every((clip) => clip.partId !== null)) {
    sorted.forEach((clip, index) => {
      const partId = clip.partId as number;
      const notationPartId = clip.notationPartId ?? partId;
      const last = movements.at(-1);
      if (last && last.notationPartId === notationPartId) return;
      const prev = blocks[index - 1];
      const block = blocks[index];
      const start = prev ? (prev.leftPercent + prev.widthPercent + block.leftPercent) / 2 : 0;
      if (last) last.widthPercent = start - last.leftPercent;
      movements.push({ partId, notationPartId, leftPercent: start, widthPercent: 100 - start });
    });
  }

  const selected = blocks.find((block) => block.sectorId === activeSectorId);
  return {
    kind: 'excerpts',
    blocks,
    bands: [],
    movements,
    activeKey: selected?.key ?? null,
    selectedKey: selected?.key ?? null,
    offStaff: offStaffOf(sectors, new Set(blocks.map((block) => block.sectorId))),
  };
}

/**
 * 악장 칸 = [조표·박자표 자리][시간 축 자리]. 칸 전체 좌표로 놓인 구간을 시간 축 자리(글리프 뒤 남는 폭)에
 * 같은 비율로 다시 놓는다. 칸 시작은 그 악장 0초, 칸 끝은 악장 끝이 된다. 단위는 px
 */
export function insetSpan(
  span: { left: number; width: number },
  cell: { left: number; width: number },
  inset: number
): { left: number; width: number } {
  if (cell.width <= 0 || inset <= 0) return span;
  const room = Math.max(0, cell.width - inset);
  const scale = room / cell.width;
  return {
    left: cell.left + inset + (span.left - cell.left) * scale,
    width: span.width * scale,
  };
}

/**
 * [left, right] 에서 글리프 자리(겹세로줄 뒤 조표·박자표)를 뺀 칠할 조각들. 글리프 밑에는 칠하지 않는다.
 * 3px 보다 좁은 조각은 버린다. 단위는 px
 */
export function paintSpans(
  left: number,
  right: number,
  glyphs: readonly { left: number; right: number }[]
): { left: number; width: number }[] {
  let pieces = [{ left, right }];
  for (const glyph of glyphs) {
    pieces = pieces.flatMap((piece) => {
      if (glyph.right <= piece.left || glyph.left >= piece.right) return [piece];
      return [
        { left: piece.left, right: Math.min(piece.right, glyph.left) },
        { left: Math.max(piece.left, glyph.right), right: piece.right },
      ];
    });
  }
  return pieces
    .filter((piece) => piece.right - piece.left >= 3)
    .map((piece) => ({ left: piece.left, width: piece.right - piece.left }));
}

export interface LabelSlot {
  key: string;
  /** 라벨 왼쪽 끝(px). alignEnd 면 오른쪽 끝 */
  edge: number;
  alignEnd: boolean;
  maxWidth: number;
}

/**
 * 칸 아래 이름 자리. 칸마다 다음 칸 시작까지 쓰고, 좁아서 안 들어가면 뺀다.
 * 고른 칸은 늘 적고(좁으면 옆으로 넓혀) 그 자리와 겹치는 다른 이름은 뺀다.
 * 오른쪽 끝을 넘으면 칸 오른쪽 끝에 맞춘다(오선 끝의 좁은 칸도 앞 이름과 안 겹치면 그렇게 적는다)
 */
export function labelSlots(
  blocks: readonly { key: string; left: number; width: number; selected: boolean }[],
  total: number,
  {
    min = 48,
    selectedMin = 120,
    endWidth = 96,
    cap = 160,
    pad = 10,
  }: {
    min?: number;
    selectedMin?: number;
    endWidth?: number;
    /** 이름은 이보다 길게 잡지 않는다(뒤 칸 이름 자리를 남긴다) */
    cap?: number;
    pad?: number;
  } = {}
): LabelSlot[] {
  const sorted = [...blocks].sort((a, b) => a.left - b.left);
  type Span = { key: string; from: number; to: number; alignEnd: boolean };
  let prev: { span: Span | null; selected: boolean; to: number } = {
    span: null,
    selected: false,
    to: 0,
  };
  const spans = sorted.map((block, index) => {
    const next = sorted[index + 1]?.left ?? total;
    const room = Math.min(next - block.left - pad, cap);
    const right = Math.min(total, block.left + block.width);
    let span: Span | null;
    if (!block.selected) {
      // 칸 오른쪽이 좁으면(오선 끝 칸) 칸 오른쪽 끝에 맞춰 적는다. 앞 이름이 거기까지 오면
      // 앞 이름을 줄여 자리를 내고(그래도 min 이상일 때), 안 되면 뺀다
      const end: Span = { key: block.key, from: right - endWidth, to: right, alignEnd: true };
      const before = prev.span;
      const shrinkTo = end.from - pad;
      const fits =
        end.from >= 0 &&
        (end.from >= prev.to + pad ||
          (before !== null &&
            !prev.selected &&
            !before.alignEnd &&
            shrinkTo - before.from >= min &&
            end.from >= before.from));
      span =
        room >= min
          ? { key: block.key, from: block.left, to: block.left + room, alignEnd: false }
          : fits
            ? end
            : null;
      if (span === end && before && end.from < prev.to + pad) before.to = shrinkTo;
    } else {
      const width = Math.max(room, Math.min(selectedMin, total));
      span =
        block.left + width <= total
          ? { key: block.key, from: block.left, to: block.left + width, alignEnd: false }
          : { key: block.key, from: Math.max(0, right - width), to: right, alignEnd: true };
    }
    prev = { span, selected: block.selected, to: span ? span.to : Math.max(prev.to, right) };
    return span;
  });
  const chosen = spans.find((span, index) => span !== null && sorted[index].selected);
  return spans.flatMap((span) => {
    if (!span) return [];
    if (chosen && span !== chosen && span.from < chosen.to && chosen.from < span.to) return [];
    return [
      {
        key: span.key,
        edge: span.alignEnd ? total - span.to : span.from,
        alignEnd: span.alignEnd,
        maxWidth: span.to - span.from,
      },
    ];
  });
}

/** ‹ › 로 넘길 구간 차례: 전곡 구간을 뺀 구간을 받은 순서대로. 전곡을 고른 중이면 › 는 첫 구간으로 */
export function stepSector(
  order: readonly number[],
  activeSectorId: number | undefined,
  direction: 1 | -1
): number | undefined {
  if (order.length === 0) return undefined;
  const index = activeSectorId === undefined ? -1 : order.indexOf(activeSectorId);
  if (index < 0) return direction > 0 ? order[0] : order[order.length - 1];
  return order[(index + direction + order.length) % order.length];
}

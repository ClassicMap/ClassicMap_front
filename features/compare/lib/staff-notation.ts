/**
 * 오선 머리(음자리표·조표·박자표)와 악장이 바뀌는 자리의 조·박자 표시를 놓는다.
 *
 * 좌표는 px 이고 y 는 오선 맨 위 줄이 0, 아래로 커진다(`keySignatureOffsets` 와 같다).
 * 글리프 폭은 Bravura 의 진행 폭(1000 단위 em, 오선 한 칸 = 250)에서 옮겼다.
 * 선은 여기서 긋지 않는다. 다섯 줄과 세로줄은 오선 한 곳에서만 긋는다(부록 D-15).
 */

import { t } from '@/lib/i18n';
import type { MediaPartInfo, Meter, Tonality } from '@/types/models';
import {
  type KeySignature,
  type SmuflGlyph,
  keySignature,
  keySignatureOffsets,
} from '@/features/compare/lib/smufl';

export interface PlacedGlyph {
  glyph: SmuflGlyph;
  /** 글리프 왼쪽 끝(px) */
  x: number;
  /** 글리프 기준선(px). 오선 맨 위 줄이 0 */
  y: number;
}

export interface GlyphRun {
  glyphs: PlacedGlyph[];
  /** 차지하는 폭(px). 뒤에 오는 칸·글리프가 여기서 시작한다 */
  width: number;
}

/** 오선 한 칸(staff space) 단위의 진행 폭 */
const ADVANCE: Partial<Record<SmuflGlyph, number>> = {
  gClef: 2.684,
  accidentalFlat: 0.904,
  accidentalNatural: 0.672,
  accidentalSharp: 0.996,
  timeSigCommon: 1.696,
  timeSigCutCommon: 1.668,
  timeSig0: 1.88,
  timeSig1: 1.336,
  timeSig2: 1.784,
  timeSig3: 1.684,
  timeSig4: 1.88,
  timeSig5: 1.612,
  timeSig6: 1.736,
  timeSig7: 1.764,
  timeSig8: 1.744,
  timeSig9: 1.736,
};

const DIGITS: readonly SmuflGlyph[] = [
  'timeSig0',
  'timeSig1',
  'timeSig2',
  'timeSig3',
  'timeSig4',
  'timeSig5',
  'timeSig6',
  'timeSig7',
  'timeSig8',
  'timeSig9',
];

/** 조표 사이 틈, 묶음 사이 틈(오선 한 칸 단위) */
const ACCIDENTAL_GAP = 0.35;
const GROUP_GAP = 0.7;

function advance(glyph: SmuflGlyph, gap: number): number {
  return (ADVANCE[glyph] ?? 1) * gap;
}

/** 조성에서 조표. 모르는 조면 null */
export function keyOf(tonality: Tonality | null | undefined): KeySignature | null {
  return tonality ? keySignature(tonality.tonic, tonality.mode) : null;
}

/** 조표가 같은가. 둘 다 조표가 없으면(C장조·A단조) 같다 */
export function sameKey(a: KeySignature, b: KeySignature): boolean {
  return a.count === b.count && (a.count === 0 || a.accidental === b.accidental);
}

export function sameMeter(a: Meter, b: Meter): boolean {
  return a.beats === b.beats && a.unit === b.unit && a.symbol === b.symbol;
}

function accidentals(
  glyph: SmuflGlyph,
  ys: readonly number[],
  x0: number,
  gap: number
): GlyphRun & { end: number } {
  let x = x0;
  const glyphs = ys.map((y) => {
    const placed = { glyph, x, y };
    x += advance(glyph, gap) + ACCIDENTAL_GAP * gap;
    return placed;
  });
  const end = ys.length > 0 ? x - ACCIDENTAL_GAP * gap : x0;
  return { glyphs, width: end - x0, end };
}

function keyGlyphs(key: KeySignature, x0: number, gap: number) {
  const glyph: SmuflGlyph = key.accidental === 'flat' ? 'accidentalFlat' : 'accidentalSharp';
  return accidentals(glyph, keySignatureOffsets(key, gap), x0, gap);
}

/** 박자표. 기호 박자는 가운데 줄에, 숫자 박자는 위 숫자를 둘째 줄·아래 숫자를 넷째 줄에 둔다 */
function meterGlyphs(meter: Meter, x0: number, gap: number): GlyphRun & { end: number } {
  if (meter.symbol) {
    const glyph: SmuflGlyph = meter.symbol === 'common' ? 'timeSigCommon' : 'timeSigCutCommon';
    return {
      glyphs: [{ glyph, x: x0, y: gap * 2 }],
      width: advance(glyph, gap),
      end: x0 + advance(glyph, gap),
    };
  }
  const rows = [String(meter.beats), String(meter.unit)].map((digits) =>
    digits.split('').map((digit) => DIGITS[Number(digit)])
  );
  const widths = rows.map((row) => row.reduce((sum, glyph) => sum + advance(glyph, gap), 0));
  const width = Math.max(...widths);
  const glyphs = rows.flatMap((row, index) => {
    let x = x0 + (width - widths[index]) / 2;
    return row.map((glyph) => {
      const placed = { glyph, x, y: index === 0 ? gap : gap * 3 };
      x += advance(glyph, gap);
      return placed;
    });
  });
  return { glyphs, width, end: x0 + width };
}

/**
 * 오선 머리: 높은음자리표, 조표, 박자표. 조표·박자표는 모르면 뺀다.
 * 돌려준 폭 뒤에서 칸이 시작한다
 */
export function staffHead(
  key: KeySignature | null,
  meter: Meter | null,
  gap: number,
  left = 4
): GlyphRun {
  const glyphs: PlacedGlyph[] = [{ glyph: 'gClef', x: left, y: gap * 3 }];
  let end = left + advance('gClef', gap);
  if (key && key.count > 0) {
    const run = keyGlyphs(key, end + 0.8 * gap, gap);
    glyphs.push(...run.glyphs);
    end = run.end;
  }
  if (meter) {
    const run = meterGlyphs(meter, end + GROUP_GAP * gap, gap);
    glyphs.push(...run.glyphs);
    end = run.end;
  }
  return { glyphs, width: end + 1.1 * gap };
}

/**
 * 악장이 바뀌는 자리(겹세로줄 바로 뒤)의 조·박자 표시. x 는 겹세로줄 오른쪽에서 잰다.
 *
 * 조표가 바뀌면 새 조표를 적는다. 앞 조표에서 빠지는 표(♯↔♭ 이 바뀌면 앞 조표 전부)는 새 조표 앞에
 * 제자리표로 풀고, 새 조표가 없으면(C장조·A단조) 제자리표만 남는다.
 * 박자는 바뀔 때만 적는다. 앞뒤 중 하나라도 모르면 그 표시는 하지 않는다.
 */
export function movementChange(
  from: { key: KeySignature | null; meter: Meter | null },
  to: { key: KeySignature | null; meter: Meter | null },
  gap: number
): GlyphRun {
  const glyphs: PlacedGlyph[] = [];
  let end = 0;
  const start = () => (glyphs.length === 0 ? 0.6 * gap : end + GROUP_GAP * gap);
  if (from.key && to.key && !sameKey(from.key, to.key)) {
    const keep =
      to.key.count > 0 && to.key.accidental === from.key.accidental
        ? Math.min(to.key.count, from.key.count)
        : 0;
    const cancelled = keySignatureOffsets(from.key, gap).slice(keep);
    if (cancelled.length > 0) {
      const run = accidentals('accidentalNatural', cancelled, start(), gap);
      glyphs.push(...run.glyphs);
      end = run.end;
    }
    if (to.key.count > 0) {
      const run = keyGlyphs(to.key, start(), gap);
      glyphs.push(...run.glyphs);
      end = run.end;
    }
  }
  if (from.meter && to.meter && !sameMeter(from.meter, to.meter)) {
    const run = meterGlyphs(to.meter, start(), gap);
    glyphs.push(...run.glyphs);
    end = run.end;
  }
  return { glyphs, width: glyphs.length > 0 ? end + 0.4 * gap : 0 };
}

/** 사람이 읽는 조 이름: 「C단조」「A♭장조」, 영어판 「C minor」 */
export function tonalityLabel(tonality: Tonality): string {
  const [letter, sign] = [tonality.tonic.slice(0, 1), tonality.tonic.slice(1)];
  const tonic = letter + (sign === '#' ? '♯' : sign === 'b' ? '♭' : '');
  return tonality.mode === 'major' ? t('{tonic}장조', { tonic }) : t('{tonic}단조', { tonic });
}

/** 사람이 읽는 박자: 「2/4」. 기호 박자도 숫자로 적는다 */
export function meterLabel(meter: Meter): string {
  return `${meter.beats}/${meter.unit}`;
}

export interface MovementNotation {
  tonality: Tonality | null;
  meter: Meter | null;
}

export interface SignatureState {
  key: KeySignature | null;
  meter: Meter | null;
}

/**
 * 오선 머리와 악장마다 쓸 조표·박자. 오선에 그리는 악장 모두의 조를 알 때만 악장 조표를 쓴다.
 * 일부만 알면 머리에 조표가 없는 앞 악장이 C장조로 읽히기 때문이다. 그때는 작품 조성만 머리에 둔다.
 * 박자도 모두 알 때만 쓴다
 */
export function staffSignatures(
  movements: readonly MovementNotation[],
  pieceTonality: Tonality | null | undefined
): { head: SignatureState; movements: SignatureState[] } {
  const keys = movements.map((movement) => keyOf(movement.tonality));
  const allKeys = keys.length > 0 && keys.every((key) => key !== null);
  const allMeters = movements.length > 0 && movements.every((movement) => movement.meter !== null);
  const states = movements.map((movement, index) => ({
    key: allKeys ? keys[index] : null,
    meter: allMeters ? movement.meter : null,
  }));
  return {
    head: {
      key: allKeys ? keys[0] : keyOf(pieceTonality),
      meter: allMeters ? movements[0].meter : null,
    },
    movements: states,
  };
}

/**
 * 빠르기말: 악보 머리처럼 두 언어 모두 원어로 쓴다. 영어 이름(`labelEn`)에서 앞에 붙은 악장 번호
 * (「III. 」)만 뗀다(운명 III 「Scherzo. Allegro」). 영어 이름이 없으면 한글이 없는 `label` 만 쓴다.
 * 악장 번호(`number`)가 없으면 빠르기말로 쓰지 않는다
 */
export function tempoOf(
  part: Pick<MediaPartInfo, 'number' | 'label' | 'labelEn'> | null | undefined
): string | null {
  // 악장 번호가 없는 칸은 묶음 안 곡(전주곡 7번 「A장조」 같은 곡 이름)이라 빠르기말이 아니다
  if (!part?.number) return null;
  const prefix = `${part.number}. `;
  const english = part.labelEn?.trim();
  if (english)
    return english.startsWith(prefix) ? english.slice(prefix.length).trim() || null : english;
  const label = part.label?.trim();
  return label && !/[\uAC00-\uD7A3]/.test(label) ? label : null;
}

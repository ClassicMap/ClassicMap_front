import type { Meter, Tonality } from '@/types/models';

/**
 * 작품·악장의 조성과 박자를 읽는다. 오선 머리에 곁들이는 값이라 모양이 틀려도 던지지 않고 null 로 둔다.
 * 응답에 칸이 아직 없는 옛 서버·옛 캐시도 null 이다.
 */

const TONIC = /^[A-G](#|b)?$/;
const UNITS = new Set([1, 2, 4, 8, 16, 32]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function parseTonality(value: unknown): Tonality | null {
  if (!isRecord(value)) return null;
  const { tonic, mode } = value;
  if (typeof tonic !== 'string' || !TONIC.test(tonic)) return null;
  if (mode !== 'major' && mode !== 'minor') return null;
  return { tonic, mode };
}

export function parseMeter(value: unknown): Meter | null {
  if (!isRecord(value)) return null;
  const { beats, unit, symbol } = value;
  if (typeof beats !== 'number' || !Number.isInteger(beats) || beats < 1 || beats > 32) return null;
  if (typeof unit !== 'number' || !UNITS.has(unit)) return null;
  return { beats, unit, symbol: symbol === 'common' || symbol === 'cut' ? symbol : null };
}

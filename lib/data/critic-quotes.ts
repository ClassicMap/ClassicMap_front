import type { CriticQuote } from '@/types/models';

const TARGET_TYPES: ReadonlySet<string> = new Set(['piece', 'sector', 'composer', 'artist']);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function text(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value : null;
}

function positiveInt(value: unknown): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value > 0 ? value : null;
}

/** 인용 한 줄. 인용문·저자 표기·원문 주소 가운데 하나라도 없으면 버린다(출처 없는 인용은 보이지 않는다) */
export function parseCriticQuote(value: unknown): CriticQuote | null {
  if (!isRecord(value)) return null;
  const id = positiveInt(value.id);
  const targetId = positiveInt(value.targetId);
  const targetType = typeof value.targetType === 'string' ? value.targetType : '';
  const quote = text(value.quoteText);
  const authorCredit = text(value.authorCredit);
  const sourceUrl = text(value.sourceUrl);
  const sourceName = text(value.sourceName);
  if (
    id === null ||
    targetId === null ||
    !TARGET_TYPES.has(targetType) ||
    !quote ||
    !authorCredit ||
    !sourceUrl ||
    !/^https:\/\//.test(sourceUrl) ||
    !sourceName
  ) {
    return null;
  }
  return {
    id,
    targetType: targetType as CriticQuote['targetType'],
    targetId,
    pieceId: positiveInt(value.pieceId),
    workTitle: text(value.workTitle),
    recordingLabel: text(value.recordingLabel),
    text: quote,
    locale: text(value.locale) ?? 'ko',
    authorCredit,
    sourceName,
    sourceTitle: text(value.sourceTitle) ?? '',
    sourceUrl,
  };
}

/** 응답의 quotes 칸. 옛 응답처럼 칸이 없거나 배열이 아니면 빈 배열 */
export function parseCriticQuotes(value: unknown): CriticQuote[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    const parsed = parseCriticQuote(item);
    return parsed ? [parsed] : [];
  });
}

/** 구간 안내에 붙일 인용: 그 구간 것 먼저, 그다음 작품 전체 것 */
export function quotesForSector(
  quotes: readonly CriticQuote[],
  pieceId: number,
  sectorId: number
): CriticQuote[] {
  return [
    ...quotes.filter((quote) => quote.targetType === 'sector' && quote.targetId === sectorId),
    ...quotes.filter((quote) => quote.targetType === 'piece' && quote.targetId === pieceId),
  ];
}

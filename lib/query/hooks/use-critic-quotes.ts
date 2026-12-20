import { useQuery } from '@tanstack/react-query';

import { CriticQuoteAPI } from '@/lib/api/critic-quotes';
import type { CriticQuote } from '@/types/models';

const QUOTE_STALE_MS = 30 * 60_000;
const NO_QUOTES: readonly CriticQuote[] = [];

export const CRITIC_QUOTE_QUERY_KEYS = {
  piece: (pieceId: number) => ['pieces', pieceId, 'critic-quotes'] as const,
};

/** 작품과 그 구간의 인용. 받는 중이거나 실패하면 빈 목록이라 인용 칸만 안 보인다 */
export function usePieceCriticQuotes(pieceId: number | undefined): readonly CriticQuote[] {
  const id = pieceId ?? 0;
  const query = useQuery({
    queryKey: CRITIC_QUOTE_QUERY_KEYS.piece(id),
    queryFn: () => CriticQuoteAPI.getPieceQuotes(id),
    enabled: id > 0,
    staleTime: QUOTE_STALE_MS,
  });
  return query.data ?? NO_QUOTES;
}

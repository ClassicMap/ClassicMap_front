import { API_BASE_URL, authenticatedFetch } from '@/lib/api/client';
import { parseCriticQuotes } from '@/lib/data/critic-quotes';
import type { CriticQuote } from '@/types/models';

/** 허락받은 평론·해설 인용. 곁들이는 글이라 못 읽은 줄은 버리고, 없으면 빈 목록이다 */
export const CriticQuoteAPI = {
  /** 작품 자체(targetType piece)와 그 작품 구간(sector)에 붙은 인용 */
  async getPieceQuotes(pieceId: number): Promise<CriticQuote[]> {
    const response = await authenticatedFetch(`${API_BASE_URL}/pieces/${pieceId}/critic-quotes`);
    if (response.status === 404) return [];
    if (!response.ok) throw new Error(`해설 인용을 불러오지 못했습니다. (${response.status})`);
    return parseCriticQuotes(await response.json());
  },
};

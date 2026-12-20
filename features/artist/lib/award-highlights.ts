import { shownRanking } from '@/features/artist/lib/award-display';
import { rankingOrder } from '@/features/artist/lib/award-groups';
import { type Locale, t } from '@/lib/i18n';
import type { ArtistAward } from '@/types/models';

/** 연주자 머리에 세우는 대표 수상 하나 */
export interface AwardHighlight {
  key: string;
  /** 화면 언어로 고른 상 이름 */
  name: string;
  award: ArtistAward;
  /** 콩쿠르 순위(1이 우승). 콩쿠르가 아니거나 순위를 못 읽으면 null */
  rank: number | null;
}

const COMPETITION = 'Competition';

function yearNumber(year: string): number {
  const match = year.trim().match(/^(\d{4})/);
  return match ? Number(match[1]) : -Infinity;
}

function rankOf(award: ArtistAward): number | null {
  return award.awardType === COMPETITION ? rankingOrder(award.ranking) : null;
}

/** 순위를 읽은 콩쿠르 → 순위를 못 읽은 콩쿠르(결선 등) → 그 밖의 상 */
function tier(award: ArtistAward): number {
  if (award.awardType !== COMPETITION) return 2;
  return rankOf(award) === null ? 1 : 0;
}

function compare(a: ArtistAward, b: ArtistAward): number {
  const tierDiff = tier(a) - tier(b);
  if (tierDiff !== 0) return tierDiff;
  if (tier(a) === 2) {
    // 콩쿠르가 아닌 상은 최근 것이 앞
    return yearNumber(b.year) - yearNumber(a.year) || a.displayOrder - b.displayOrder;
  }
  return (
    (rankOf(a) ?? 0) - (rankOf(b) ?? 0) ||
    a.displayOrder - b.displayOrder ||
    yearNumber(b.year) - yearNumber(a.year)
  );
}

/**
 * 머리에 세울 대표 수상을 고른다. 같은 상은 가장 좋은 한 줄만 남긴다.
 * 순서: 콩쿠르 순위(1위·그랑프리가 1) → 서버가 정한 상의 무게(displayOrder) → 최근.
 * 콩쿠르가 모자라면 순위를 못 읽은 콩쿠르, 그다음 다른 상(최근 순)으로 채운다.
 */
export function pickAwardHighlights(awards: readonly ArtistAward[], limit = 3): AwardHighlight[] {
  const best = new Map<string, ArtistAward>();
  for (const award of awards) {
    const key = (award.awardNameKo ?? award.awardName).trim();
    const current = best.get(key);
    if (!current || compare(award, current) < 0) best.set(key, award);
  }
  return [...best.entries()]
    .sort(([, a], [, b]) => compare(a, b))
    .slice(0, limit)
    .map(([key, award]) => ({ key, name: award.awardName, award, rank: rankOf(award) }));
}

/** 배지 둘째 줄: 「2015 우승」「2011 3위」「2023 수상」 */
export function awardHighlightResult(highlight: AwardHighlight, locale: Locale): string {
  const { award, rank } = highlight;
  const year = award.year.trim();
  let result: string;
  if (rank === 1 && /grand prix/i.test(award.ranking ?? '')) result = t('그랑프리');
  else if (rank === 1) result = t('우승');
  else result = shownRanking(award.ranking, award.awardType, locale) ?? t('수상');
  return year ? `${year} ${result}` : result;
}

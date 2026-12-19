import type { ArtistAward } from '@/types/models';

/** 같은 상의 수상 줄 묶음. 화면은 이 순서대로 그린다 */
export interface AwardGroup {
  key: string;
  /** 화면 언어로 고른 상 이름 */
  name: string;
  awardType?: string;
  /** 연도 내림차순 */
  awards: ArtistAward[];
  /** 숫자로 읽히는 해 중 가장 이른 해와 늦은 해. 하나도 없으면 null */
  yearRange: { from: string; to: string } | null;
  /** 콩쿠르에서 가장 높은 결과의 원문. 순위를 읽을 수 없으면 null */
  bestRanking: string | null;
}

/**
 * ranking 원문을 비교용 순위 숫자로 읽는다(작을수록 높다). 화면에는 원문을 그대로 쓴다.
 * 「Grand Prix」는 1위와 같은 급으로 본다. 읽을 수 없는 값(Finalist, Laureate 등)은 null.
 */
export function rankingOrder(ranking: string | undefined | null): number | null {
  if (!ranking) return null;
  const text = ranking.trim();
  if (/grand prix/i.test(text)) return 1;
  const ordinal = text.match(/(\d+)\s*(?:st|nd|rd|th)\s*(?:prize|place)/i);
  if (ordinal) return Number(ordinal[1]);
  const korean = text.match(/(\d+)\s*위/);
  if (korean) return Number(korean[1]);
  if (/gold medal/i.test(text)) return 1;
  if (/silver medal/i.test(text)) return 2;
  if (/bronze medal/i.test(text)) return 3;
  if (/\bwinner\b/i.test(text)) return 1;
  return null;
}

function yearNumber(year: string): number | null {
  const match = year.trim().match(/^(\d{4})/);
  return match ? Number(match[1]) : null;
}

function compareYearDesc(a: ArtistAward, b: ArtistAward): number {
  const ya = yearNumber(a.year);
  const yb = yearNumber(b.year);
  if (ya !== null && yb !== null && ya !== yb) return yb - ya;
  if (ya === null && yb !== null) return 1;
  if (ya !== null && yb === null) return -1;
  return b.year.localeCompare(a.year) || a.id - b.id;
}

function yearRange(awards: ArtistAward[]): AwardGroup['yearRange'] {
  const years = awards
    .map((award) => yearNumber(award.year))
    .filter((y): y is number => y !== null);
  if (years.length === 0) return null;
  return { from: String(Math.min(...years)), to: String(Math.max(...years)) };
}

function bestRanking(awards: ArtistAward[]): string | null {
  let best: { order: number; text: string } | null = null;
  for (const award of awards) {
    const order = rankingOrder(award.ranking);
    if (order === null || !award.ranking) continue;
    if (!best || order < best.order) best = { order, text: award.ranking };
  }
  return best?.text ?? null;
}

/**
 * 수상 줄을 상별로 묶는다. 묶음 순서는 displayOrder(같은 상은 값이 하나), 같으면 응답 순서.
 * 같은 상인지는 한국어 원래 이름으로 가린다(영어판에서 고른 이름이 겹쳐도 섞이지 않게).
 */
export function groupAwards(awards: readonly ArtistAward[]): AwardGroup[] {
  const groups = new Map<string, { first: number; order: number; awards: ArtistAward[] }>();
  awards.forEach((award, index) => {
    const key = (award.awardNameKo ?? award.awardName).trim();
    const group = groups.get(key);
    if (group) {
      group.awards.push(award);
      group.order = Math.min(group.order, award.displayOrder);
    } else {
      groups.set(key, { first: index, order: award.displayOrder, awards: [award] });
    }
  });
  return [...groups.entries()]
    .sort(([, a], [, b]) => a.order - b.order || a.first - b.first)
    .map(([key, group]) => {
      const sorted = [...group.awards].sort(compareYearDesc);
      const head = sorted[0];
      const competition = group.awards.some((award) => award.awardType === 'Competition');
      return {
        key,
        name: head.awardName,
        awardType: head.awardType,
        awards: sorted,
        yearRange: yearRange(sorted),
        bestRanking: competition ? bestRanking(sorted) : null,
      };
    });
}

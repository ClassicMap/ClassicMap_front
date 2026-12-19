import type { Locale } from '@/lib/i18n';
import type { ArtistAward } from '@/types/models';

/** 콩쿠르가 아닌 상에서 받았다는 뜻뿐인 결과. 줄에 적지 않는다 */
const PLAIN_RESULT = /^\s*(winner|recipient)\s*$/i;

/**
 * 콩쿠르 순위 원문을 한국어 표시로 옮긴다. 데이터는 그대로 두고 보이는 글자만 바꾼다.
 * 괄호 안 덧말(「공동」 등)은 순위를 거기서 읽지 않았으면 뒤에 붙인다. 못 읽는 값은 원문 그대로.
 */
function koreanCompetitionRanking(ranking: string): string {
  const text = ranking.trim();
  const paren = text.match(/\(([^)]*)\)/)?.[1]?.trim();
  const withNote = (label: string) => (paren && paren !== label ? `${label} (${paren})` : label);

  if (/grand prix/i.test(text)) return withNote('그랑프리');
  const ordinal = text.match(/(\d+)\s*(?:st|nd|rd|th)\s*(?:prize|place)/i);
  if (ordinal) return withNote(`${Number(ordinal[1])}위`);
  const korean = text.match(/(\d+)\s*위/);
  if (korean) return `${Number(korean[1])}위`;
  if (/gold medal|\bwinner\b/i.test(text)) return withNote('1위');
  if (/silver medal/i.test(text)) return withNote('2위');
  if (/bronze medal/i.test(text)) return withNote('3위');
  if (/finalist/i.test(text)) return withNote('결선');
  if (/laureate/i.test(text)) return withNote('입상');
  return text;
}

/** 화면에 적을 결과. 콩쿠르가 아닌 상의 Winner·Recipient 는 null, 콩쿠르 순위는 한국어판에서만 옮긴다 */
export function shownRanking(
  ranking: string | undefined | null,
  awardType: string | undefined,
  locale: Locale
): string | null {
  if (!ranking || !ranking.trim()) return null;
  const competition = awardType === 'Competition';
  if (!competition) return PLAIN_RESULT.test(ranking) ? null : ranking.trim();
  return locale === 'ko' ? koreanCompetitionRanking(ranking) : ranking.trim();
}

function normalized(text: string): string {
  return text.replace(/\s+/g, '').toLowerCase();
}

/** 부문이 상 이름에 이미 들어 있으면(「그래미 평생 공로상」의 「평생 공로상」) 적지 않는다 */
export function shownCategory(award: ArtistAward): string | null {
  const category = award.category?.trim();
  if (!category) return null;
  const key = normalized(category);
  const names = [award.awardName, award.awardNameKo].filter((name): name is string =>
    Boolean(name)
  );
  return names.some((name) => normalized(name).includes(key)) ? null : category;
}

/** 글자·숫자 없이 기호(「—」「-」)뿐인 notes 는 숨긴다 */
export function shownNotes(notes: string | undefined | null): string | null {
  const text = notes?.trim();
  if (!text || !/[\p{L}\p{N}]/u.test(text)) return null;
  return text;
}

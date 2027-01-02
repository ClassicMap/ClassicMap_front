import { bilingual, pick, type NameSidecar } from '@/lib/i18n';
import type { ArtistAward } from '@/types/models';

/** `GET /artists/{id}` 의 awards 한 줄. evidenceUrl·verifiedAt·categoryEn 은 새 백엔드부터 온다 */
export interface APIArtistAward {
  id: number;
  artistId: number;
  year: string;
  awardName: string;
  awardNameEn?: string | null;
  awardType?: string | null;
  organization?: string | null;
  category?: string | null;
  categoryEn?: string | null;
  ranking?: string | null;
  source?: string | null;
  notes?: string | null;
  evidenceUrl?: string | null;
  verifiedAt?: string | null;
  displayOrder: number;
}

function optionalText(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value : undefined;
}

/** 출처 주소는 http(s) 만 받는다. 다른 스킴은 화면에서 열지 않게 버린다 */
function webUrl(value: unknown): string | undefined {
  const url = optionalText(value)?.trim();
  return url && /^https?:\/\/\S+$/i.test(url) ? url : undefined;
}

function isoDate(value: unknown): string | undefined {
  const text = optionalText(value)?.trim();
  return text && /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : undefined;
}

/** 칸이 없는 옛 응답은 undefined, 칸은 있는데 비었으면 null */
function englishCategory(award: APIArtistAward): string | null | undefined {
  if (!('categoryEn' in award)) return undefined;
  return optionalText(award.categoryEn) ?? null;
}

/** 수상 한 줄. 상 이름은 화면 언어로 고르고, 부문은 두 언어를 모두 두어 화면이 고른다 */
export function parseArtistAward(award: APIArtistAward): ArtistAward {
  return {
    id: award.id,
    artistId: award.artistId,
    year: award.year,
    awardName: pick(award.awardName, award.awardNameEn),
    awardNameKo: award.awardName,
    awardType: award.awardType ?? undefined,
    organization: award.organization ?? undefined,
    category: award.category ?? undefined,
    categoryEn: englishCategory(award),
    ranking: award.ranking ?? undefined,
    source: award.source ?? undefined,
    notes: award.notes ?? undefined,
    evidenceUrl: webUrl(award.evidenceUrl),
    verifiedAt: isoDate(award.verifiedAt),
    displayOrder: award.displayOrder,
  };
}

/** 작곡가·연주자 응답에서 두 언어로 오는 글 칸 */
interface PersonTexts {
  name: string;
  englishName?: string | null;
  bio?: string | null;
  bioEn?: string | null;
  style?: string | null;
  styleEn?: string | null;
  influence?: string | null;
  influenceEn?: string | null;
}

/** 화면에는 지금 언어로 고른 값을 보이므로, 관리자 폼이 고칠 한국어 원문을 영어와 함께 남긴다 */
export function personNames(api: PersonTexts): NameSidecar {
  return {
    name: bilingual(api.name, api.englishName),
    bio: bilingual(api.bio ?? '', api.bioEn),
    style: bilingual(api.style ?? '', api.styleEn),
    influence: bilingual(api.influence ?? '', api.influenceEn),
  };
}

/**
 * 국적 코드(ISO 3166-1 alpha-2) 목록. 대표 국적이 첫째라 순서를 지킨다.
 * 대문자 두 글자로 맞추고, 겹치거나 두 글자가 아닌 값은 뺀다. 칸이 없는 옛 응답은 빈 배열.
 */
export function parseNationalities(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const codes: string[] = [];
  for (const item of value) {
    if (typeof item !== 'string') continue;
    const code = item.trim().toUpperCase();
    if (/^[A-Z]{2}$/.test(code) && !codes.includes(code)) codes.push(code);
  }
  return codes;
}

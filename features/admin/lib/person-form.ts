import type { NameSidecar } from '@/lib/i18n';
import type { Artist } from '@/types/models';

/** 폼 값은 한국어 칸에 저장된다. 화면 언어로 고른 값을 넣으면 영어 화면에서 저장할 때 한국어 글이 영어로 덮인다 */
export function koreanText<K extends string>(
  item: { names?: NameSidecar } & Partial<Record<K, string>>,
  field: K
): string {
  return item.names?.[field]?.ko ?? item[field] ?? '';
}

/** 응답의 분류는 묶음 코드다(소프라노도 vocalist). 안 고친 값을 보내면 저장된 원래 분류가 묶음 코드로 덮인다 */
export function changedCategory(
  artist: Pick<Artist, 'category'>,
  category: string
): string | undefined {
  return category === artist.category ? undefined : category;
}

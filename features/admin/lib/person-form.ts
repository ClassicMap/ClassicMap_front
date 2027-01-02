import type { NameSidecar } from '@/lib/i18n';

/** 폼 값은 한국어 칸에 저장된다. 화면 언어로 고른 값을 넣으면 영어 화면에서 저장할 때 한국어 글이 영어로 덮인다 */
export function koreanText<K extends string>(
  item: { names?: NameSidecar } & Partial<Record<K, string>>,
  field: K
): string {
  return item.names?.[field]?.ko ?? item[field] ?? '';
}

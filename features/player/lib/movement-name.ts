import { t } from '@/lib/i18n';
import type { MediaPart } from '@/types/models';

/**
 * 악장 이름. 한국어는 「3악장 스케르초. Allegro」, 영어는 `labelEn`(「III. Scherzo. Allegro」처럼 번호가 이미 붙어 있다)
 */
export function movementName(part: MediaPart, locale: string): string {
  const numbered = part.ordinal !== null ? t('{n}악장', { n: part.ordinal }) : null;
  if (locale === 'en') return part.labelEn?.trim() || numbered || part.label?.trim() || '';
  return [numbered, part.label?.trim()].filter(Boolean).join(' ');
}

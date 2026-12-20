import type { DocAuthor, DocBlock } from '@/lib/api/wiki';
import { t } from '@/lib/i18n';

/** 나라 코드(KR) → 국기 그림 문자. 두 글자 영문이 아니면 빈 글 */
export function flagEmoji(countryCode: string | null | undefined): string {
  if (!countryCode || !/^[A-Za-z]{2}$/.test(countryCode)) return '';
  const base = 0x1f1e6;
  return String.fromCodePoint(
    ...countryCode
      .toUpperCase()
      .split('')
      .map((char) => base + char.charCodeAt(0) - 65)
  );
}

/** 판 쓴 사람 이름. 국기는 따로 붙인다 */
export function authorName(author: DocAuthor): string {
  switch (author.kind) {
    case 'user':
      return author.nickname ?? t('알 수 없는 사용자');
    case 'deleted':
      return t('탈퇴한 사용자');
    case 'hidden':
      return t('숨긴 판');
    default:
      return t('AI 기본 글');
  }
}

/** 「방금」「3분 전」「2일 전」, 일주일이 넘으면 날짜 */
export function relativeTime(iso: string | null | undefined, now: Date = new Date()): string {
  if (!iso) return '';
  const time = new Date(iso);
  if (Number.isNaN(time.getTime())) return '';
  const seconds = Math.max(0, Math.round((now.getTime() - time.getTime()) / 1000));
  if (seconds < 60) return t('방금');
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return t('{count}분 전', { count: minutes });
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return t('{count}시간 전', { count: hours });
  const days = Math.floor(hours / 24);
  if (days < 7) return t('{count}일 전', { count: days });
  const month = time.getMonth() + 1;
  const day = time.getDate();
  return time.getFullYear() === now.getFullYear()
    ? t('{month}월 {day}일', { month, day })
    : t('{year}년 {month}월 {day}일', { year: time.getFullYear(), month, day });
}

/** 블록 이름. 첫 요약은 「요약」 */
export function blockLabel(block: Pick<DocBlock, 'key' | 'title'>): string {
  return block.key === 'lead' ? t('요약') : (block.title ?? block.key);
}

/** 사람이 마지막으로 고친 블록(AI 기본 글만 있으면 null) */
export function lastHumanEdit(blocks: readonly DocBlock[]): DocBlock | null {
  let latest: DocBlock | null = null;
  for (const block of blocks) {
    if (block.author.kind === 'ai' || !block.updatedAt) continue;
    if (!latest || Date.parse(latest.updatedAt ?? '') < Date.parse(block.updatedAt)) latest = block;
  }
  return latest;
}

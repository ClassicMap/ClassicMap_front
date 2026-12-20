import type { BioSource } from '@/types/models';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function text(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function httpsUrl(value: unknown): string | null {
  const url = text(value);
  return url && /^https:\/\//.test(url) ? url : null;
}

/** 소개 글 출처 한 줄. 문서 이름·주소·라이선스 가운데 하나라도 없으면 밝힐 수 없으므로 버린다 */
export function parseBioSource(value: unknown): BioSource | null {
  if (!isRecord(value)) return null;
  const sourceName = text(value.sourceName);
  const title = text(value.title);
  const url = httpsUrl(value.url);
  const license = text(value.license);
  const licenseUrl = httpsUrl(value.licenseUrl);
  if (!sourceName || !title || !url || !license || !licenseUrl) return null;
  return {
    sourceName,
    language: text(value.language) ?? '',
    title,
    url,
    revisionUrl: httpsUrl(value.revisionUrl) ?? undefined,
    license,
    licenseUrl,
  };
}

/** 응답의 bioSources 칸. 옛 응답처럼 칸이 없거나 배열이 아니면 빈 배열 */
export function parseBioSources(value: unknown): BioSource[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    const parsed = parseBioSource(item);
    return parsed ? [parsed] : [];
  });
}

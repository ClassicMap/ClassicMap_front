import { API_BASE_URL, ApiStatusError, authenticatedFetch } from '@/lib/api/client';
import type { Locale } from '@/lib/i18n';

/** 위키 문서 대상. 주소의 `artists`·`composers` 와 같다 */
export type DocKind = 'artists' | 'composers';

/** `lead`(소개 첫 요약) 또는 서버가 만든 칸 키 `s1, s2…` */
export type BlockKey = string;

export const LEAD_KEY = 'lead';

export interface DocSource {
  url: string;
  title: string;
}

export interface DocParagraph {
  text: string;
  /** 이 문단의 근거. 블록 `sources` 의 자리 번호 */
  sources: number[];
}

/** 판을 쓴 사람. `ai` 는 처음 채운 글, `deleted` 는 탈퇴한 사용자, `hidden` 은 운영자가 숨긴 판 */
export interface DocAuthor {
  kind: 'user' | 'ai' | 'deleted' | 'hidden';
  userId: number | null;
  nickname: string | null;
  /** 국기를 숨긴 사람이면 없다 */
  countryCode: string | null;
}

export interface DocBlock {
  key: BlockKey;
  position: number;
  title: string | null;
  /** 아직 판이 없는 옛 소개 글이면 없다 */
  revisionId: number | null;
  revNo: number;
  revisionCount: number;
  paragraphs: DocParagraph[];
  sources: DocSource[];
  author: DocAuthor;
  updatedAt: string | null;
  locked: boolean;
}

export interface DocView {
  kind: DocKind;
  targetId: number;
  blocks: DocBlock[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function optionalText(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null;
}

function int(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.trunc(value) : fallback;
}

function optionalId(value: unknown): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value > 0 ? value : null;
}

const AUTHOR_KINDS = new Set<DocAuthor['kind']>(['user', 'ai', 'deleted', 'hidden']);

function parseAuthor(value: unknown): DocAuthor {
  const record = isRecord(value) ? value : {};
  const kind = AUTHOR_KINDS.has(record.kind as DocAuthor['kind'])
    ? (record.kind as DocAuthor['kind'])
    : 'ai';
  return {
    kind,
    userId: optionalId(record.userId),
    nickname: optionalText(record.nickname),
    countryCode: optionalText(record.countryCode),
  };
}

/** 근거 주소는 http(s) 만 연다(서버도 막지만 javascript: 같은 주소가 섞여도 누를 수 없게) */
function safeUrl(value: unknown): string {
  const url = text(value).trim();
  return /^https?:\/\//i.test(url) ? url : '';
}

function parseSources(value: unknown): DocSource[] {
  if (!Array.isArray(value)) return [];
  // 자리 번호가 문단의 근거 번호라 빼지 않고 주소만 비운다
  return value.filter(isRecord).map((source) => ({
    url: safeUrl(source.url),
    title: text(source.title) || text(source.url),
  }));
}

function parseParagraphs(value: unknown, sourceCount: number): DocParagraph[] {
  if (!Array.isArray(value)) return [];
  return value.filter(isRecord).map((paragraph) => ({
    text: text(paragraph.text),
    sources: Array.isArray(paragraph.sources)
      ? paragraph.sources.filter(
          (index): index is number =>
            typeof index === 'number' &&
            Number.isInteger(index) &&
            index >= 0 &&
            index < sourceCount
        )
      : [],
  }));
}

export function parseBlock(value: unknown): DocBlock {
  if (!isRecord(value)) throw new Error('블록이 아닙니다.');
  const sources = parseSources(value.sources);
  return {
    key: text(value.key),
    position: int(value.position),
    title: optionalText(value.title),
    revisionId: optionalId(value.revisionId),
    revNo: int(value.revNo),
    revisionCount: int(value.revisionCount),
    paragraphs: parseParagraphs(value.paragraphs, sources.length),
    sources,
    author: parseAuthor(value.author),
    updatedAt: optionalText(value.updatedAt),
    locked: value.locked === true,
  };
}

export function parseDoc(kind: DocKind, value: unknown): DocView {
  if (!isRecord(value)) throw new Error('문서가 아닙니다.');
  const blocks = Array.isArray(value.blocks) ? value.blocks.map(parseBlock) : [];
  return { kind, targetId: int(value.targetId), blocks };
}

export const WikiAPI = {
  /**
   * 상세 소개 문서(읽기만). 문서는 언어마다 따로 있다. 그 언어 첫 요약이 아직 없으면 서버가
   * 같은 언어의 상세 소개 글(`bio`·`bio_en`)을 대신 준다
   */
  async getDoc(kind: DocKind, id: number, lang: Locale): Promise<DocView> {
    const response = await authenticatedFetch(`${API_BASE_URL}/${kind}/${id}/doc?lang=${lang}`);
    if (!response.ok) throw new ApiStatusError(response.status);
    return parseDoc(kind, await response.json());
  },
};

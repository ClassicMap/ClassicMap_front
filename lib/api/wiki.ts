import { API_BASE_URL, authenticatedFetch } from '@/lib/api/client';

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
  /** 아직 판이 없는 옛 소개 글이면 없다. 저장할 때 `baseRevisionId` 로 그대로 보낸다 */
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

export interface RevisionSummary {
  id: number;
  revNo: number;
  kind: 'seed' | 'create' | 'edit' | 'revert';
  revertedToRevisionId: number | null;
  hidden: boolean;
  hiddenReason: string | null;
  summary: string | null;
  charsAdded: number;
  charsRemoved: number;
  author: DocAuthor;
  createdAt: string;
  current: boolean;
}

export interface RevisionView {
  id: number;
  blockKey: BlockKey;
  revNo: number;
  kind: RevisionSummary['kind'];
  title: string | null;
  paragraphs: DocParagraph[];
  sources: DocSource[];
  summary: string | null;
  author: DocAuthor;
  createdAt: string;
}

export interface Contributor {
  nickname: string;
  countryCode: string;
  showFlag: boolean;
  termsVersion: string;
  /** 지금 약관에 동의했는지. 아니면 다시 동의해야 고칠 수 있다 */
  termsCurrent: boolean;
}

/** 서버 약관 판. 바뀌면 백엔드 `TERMS_VERSION` 과 함께 바꾼다 */
export const WIKI_TERMS_VERSION = '2026-12-21';

/** 서버와 같은 한도(백엔드 `wiki/model.rs`). 저장 전에 화면에서 먼저 알린다 */
export const WIKI_LIMITS = {
  paragraphChars: 2000,
  paragraphs: 30,
  sources: 20,
  sectionTitleChars: 30,
  summaryChars: 200,
  sourceTitleChars: 200,
  urlChars: 512,
  reasonChars: 200,
  /** 소개 첫 요약은 옛 bio 칸(65,535바이트)에도 쓰인다 */
  leadBytes: 65_535,
} as const;

export type WikiErrorCode =
  | 'not_found'
  | 'needs_profile'
  | 'terms_outdated'
  | 'rate_limited'
  | 'locked'
  | 'conflict'
  | 'invalid'
  | 'nickname_taken'
  | 'unauthorized'
  | 'forbidden'
  | 'network'
  | 'server_error';

/** 저장이 거절된 까닭. 화면은 `code` 로 갈라 다음 행동을 보여 준다 */
export class WikiApiError extends Error {
  readonly code: WikiErrorCode;
  readonly status: number;
  /** `conflict` 일 때 지금 블록(먼저 저장된 판) */
  readonly current: DocBlock | null;

  constructor(code: WikiErrorCode, status: number, message: string, current: DocBlock | null) {
    super(message);
    this.name = 'WikiApiError';
    this.code = code;
    this.status = status;
    this.current = current;
  }
}

export function isWikiError(error: unknown, code?: WikiErrorCode): error is WikiApiError {
  return error instanceof WikiApiError && (code === undefined || error.code === code);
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
const REVISION_KINDS = new Set<RevisionSummary['kind']>(['seed', 'create', 'edit', 'revert']);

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

function parseKind(value: unknown): RevisionSummary['kind'] {
  return REVISION_KINDS.has(value as RevisionSummary['kind'])
    ? (value as RevisionSummary['kind'])
    : 'edit';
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

export function parseRevisionSummary(value: unknown): RevisionSummary {
  if (!isRecord(value)) throw new Error('판이 아닙니다.');
  return {
    id: int(value.id),
    revNo: int(value.revNo),
    kind: parseKind(value.kind),
    revertedToRevisionId: optionalId(value.revertedToRevisionId),
    hidden: value.hidden === true,
    hiddenReason: optionalText(value.hiddenReason),
    summary: optionalText(value.summary),
    charsAdded: int(value.charsAdded),
    charsRemoved: int(value.charsRemoved),
    author: parseAuthor(value.author),
    createdAt: text(value.createdAt),
    current: value.current === true,
  };
}

export function parseRevision(value: unknown): RevisionView {
  if (!isRecord(value)) throw new Error('판이 아닙니다.');
  const sources = parseSources(value.sources);
  return {
    id: int(value.id),
    blockKey: text(value.blockKey),
    revNo: int(value.revNo),
    kind: parseKind(value.kind),
    title: optionalText(value.title),
    paragraphs: parseParagraphs(value.paragraphs, sources.length),
    sources,
    summary: optionalText(value.summary),
    author: parseAuthor(value.author),
    createdAt: text(value.createdAt),
  };
}

function parseContributor(value: unknown): Contributor | null {
  if (!isRecord(value)) return null;
  return {
    nickname: text(value.nickname),
    countryCode: text(value.countryCode),
    showFlag: value.showFlag !== false,
    termsVersion: text(value.termsVersion),
    termsCurrent: value.termsCurrent === true,
  };
}

const ERROR_CODES = new Set<WikiErrorCode>([
  'not_found',
  'needs_profile',
  'terms_outdated',
  'rate_limited',
  'locked',
  'conflict',
  'invalid',
  'nickname_taken',
]);

/** 응답 본문의 `code`·`message`·`current` 를 읽는다. 본문이 없으면 상태 코드로 가른다 */
async function toWikiError(response: Response): Promise<WikiApiError> {
  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    body = null;
  }
  const record = isRecord(body) ? body : {};
  const statusCode: WikiErrorCode =
    response.status === 401
      ? 'unauthorized'
      : response.status === 403
        ? 'forbidden'
        : response.status === 404
          ? 'not_found'
          : 'server_error';
  const code = ERROR_CODES.has(record.code as WikiErrorCode)
    ? (record.code as WikiErrorCode)
    : statusCode;
  let current: DocBlock | null = null;
  if (code === 'conflict' && isRecord(record.current)) {
    try {
      current = parseBlock(record.current);
    } catch {
      current = null;
    }
  }
  return new WikiApiError(code, response.status, text(record.message), current);
}

async function request(path: string, init?: RequestInit): Promise<Response> {
  let response: Response;
  try {
    response = await authenticatedFetch(`${API_BASE_URL}${path}`, init);
  } catch {
    throw new WikiApiError('network', 0, '', null);
  }
  if (!response.ok) throw await toWikiError(response);
  return response;
}

async function requestJson(path: string, init?: RequestInit): Promise<unknown> {
  const response = await request(path, init);
  return response.status === 204 ? null : response.json();
}

export interface SaveBlockInput {
  /** 고치기 시작한 판. 아직 판이 없는 블록이면 null */
  baseRevisionId: number | null;
  title: string | null;
  paragraphs: DocParagraph[];
  sources: DocSource[];
  summary: string | null;
}

export interface ContributorInput {
  nickname: string;
  countryCode: string;
  showFlag: boolean;
}

export const WikiAPI = {
  async getDoc(kind: DocKind, id: number): Promise<DocView> {
    return parseDoc(kind, await requestJson(`/${kind}/${id}/doc`));
  },

  async saveBlock(
    kind: DocKind,
    id: number,
    key: BlockKey,
    input: SaveBlockInput
  ): Promise<DocBlock> {
    return parseBlock(
      await requestJson(`/${kind}/${id}/doc/blocks/${encodeURIComponent(key)}`, {
        method: 'PUT',
        body: JSON.stringify(input),
      })
    );
  },

  async createSection(
    kind: DocKind,
    id: number,
    input: Omit<SaveBlockInput, 'baseRevisionId'>
  ): Promise<DocBlock> {
    return parseBlock(
      await requestJson(`/${kind}/${id}/doc/blocks`, {
        method: 'POST',
        body: JSON.stringify({ ...input, baseRevisionId: null }),
      })
    );
  },

  async getRevisions(kind: DocKind, id: number, key: BlockKey): Promise<RevisionSummary[]> {
    const value = await requestJson(
      `/${kind}/${id}/doc/blocks/${encodeURIComponent(key)}/revisions`
    );
    return Array.isArray(value) ? value.map(parseRevisionSummary) : [];
  },

  async getRevision(revisionId: number): Promise<RevisionView> {
    return parseRevision(await requestJson(`/doc-revisions/${revisionId}`));
  },

  async revert(
    kind: DocKind,
    id: number,
    key: BlockKey,
    input: { revisionId: number; baseRevisionId: number; reason: string | null }
  ): Promise<DocBlock> {
    return parseBlock(
      await requestJson(`/${kind}/${id}/doc/blocks/${encodeURIComponent(key)}/revert`, {
        method: 'POST',
        body: JSON.stringify(input),
      })
    );
  },

  async hideRevision(revisionId: number, reason: string): Promise<void> {
    await request(`/admin/doc-revisions/${revisionId}/hide`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    });
  },

  async getContributor(): Promise<Contributor | null> {
    return parseContributor(await requestJson('/me/contributor'));
  },

  async saveContributor(input: ContributorInput): Promise<Contributor> {
    const value = parseContributor(
      await requestJson('/me/contributor', {
        method: 'PUT',
        body: JSON.stringify({ ...input, termsVersion: WIKI_TERMS_VERSION }),
      })
    );
    if (!value) throw new WikiApiError('server_error', 200, '', null);
    return value;
  },
};

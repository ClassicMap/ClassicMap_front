import { LEAD_KEY, WIKI_LIMITS, type DocBlock, type DocSource } from '@/lib/api/wiki';

/** 편집 중인 문단. `baseIndex` 는 고치기 시작한 판의 몇째 문단이었는지(새 문단이면 null) */
export interface DraftParagraph {
  id: string;
  text: string;
  sources: number[];
  baseIndex: number | null;
}

export interface Draft {
  title: string;
  paragraphs: DraftParagraph[];
  sources: DocSource[];
  summary: string;
}

let nextId = 0;
function newId(): string {
  nextId += 1;
  return `p${nextId}`;
}

export function emptyParagraph(): DraftParagraph {
  return { id: newId(), text: '', sources: [], baseIndex: null };
}

export function draftFromBlock(block: DocBlock | null): Draft {
  if (!block) return { title: '', paragraphs: [emptyParagraph()], sources: [], summary: '' };
  const paragraphs = block.paragraphs.map((paragraph, index) => ({
    id: newId(),
    text: paragraph.text,
    sources: [...paragraph.sources],
    baseIndex: index,
  }));
  return {
    title: block.title ?? '',
    paragraphs: paragraphs.length > 0 ? paragraphs : [emptyParagraph()],
    sources: block.sources.map((source) => ({ ...source })),
    summary: '',
  };
}

/** 주소 비교용: 끝의 `/`·`#…` 를 떼고 http/https 를 같게 본다 */
export function sourceKey(url: string): string {
  return url
    .trim()
    .replace(/#.*$/, '')
    .replace(/\/+$/, '')
    .replace(/^https?:\/\//i, '')
    .toLowerCase();
}

export type UrlProblem = 'empty' | 'scheme' | 'too_long' | 'malformed';

/** 서버와 같은 규칙: http(s) 주소, 512자 이하. 앞뒤 빈칸은 뗀다 */
export function checkSourceUrl(raw: string): { url: string } | { problem: UrlProblem } {
  const url = raw.trim();
  if (!url) return { problem: 'empty' };
  if (!/^https?:\/\//i.test(url)) return { problem: 'scheme' };
  if (url.length > WIKI_LIMITS.urlChars) return { problem: 'too_long' };
  if (!/^https?:\/\/[^\s/?#]+\.[^\s/?#]+/i.test(url) || /\s/.test(url)) {
    return { problem: 'malformed' };
  }
  return { url };
}

/** 주소에서 근거 이름 기본값을 만든다(위키백과 문서면 문서 이름, 아니면 사이트 이름) */
export function defaultSourceTitle(url: string): string {
  const match = /^https?:\/\/([^/?#]+)([^?#]*)/i.exec(url.trim());
  if (!match) return url.trim();
  const host = match[1]
    .replace(/^www\./i, '')
    .replace(/^m\./i, '')
    .replace(/\.m\.wikipedia\.org$/i, '.wikipedia.org');
  const wiki = /^([a-z-]+)\.wikipedia\.org$/i.exec(host);
  if (wiki && match[2].startsWith('/wiki/')) {
    let name = match[2].slice('/wiki/'.length);
    try {
      name = decodeURIComponent(name);
    } catch {
      // 잘못 인코딩된 주소면 그대로 쓴다
    }
    return `위키백과 「${name.replace(/_/g, ' ')}」`;
  }
  return host;
}

/** 문단에 근거를 붙인다. 이미 블록에 있는 주소면 그 번호를 다시 쓴다 */
export function attachSource(draft: Draft, paragraphId: string, source: DocSource): Draft {
  const key = sourceKey(source.url);
  let index = draft.sources.findIndex((item) => sourceKey(item.url) === key);
  let sources = draft.sources;
  if (index < 0) {
    sources = [...draft.sources, { url: source.url.trim(), title: source.title.trim() }];
    index = sources.length - 1;
  }
  return {
    ...draft,
    sources,
    paragraphs: draft.paragraphs.map((paragraph) =>
      paragraph.id === paragraphId && !paragraph.sources.includes(index)
        ? { ...paragraph, sources: [...paragraph.sources, index] }
        : paragraph
    ),
  };
}

/** 근거 목록에서 아무 문단도 가리키지 않는 근거를 빼고, 문단의 번호를 새 자리로 옮긴다 */
function pruneSources(draft: Draft, candidates: readonly number[]): Draft {
  const used = new Set(draft.paragraphs.flatMap((paragraph) => paragraph.sources));
  const drop = new Set(candidates.filter((index) => !used.has(index)));
  if (drop.size === 0) return draft;
  const remap = new Map<number, number>();
  const sources: DocSource[] = [];
  draft.sources.forEach((source, index) => {
    if (drop.has(index)) return;
    remap.set(index, sources.length);
    sources.push(source);
  });
  return {
    ...draft,
    sources,
    paragraphs: draft.paragraphs.map((paragraph) => ({
      ...paragraph,
      sources: paragraph.sources.flatMap((index) => {
        const next = remap.get(index);
        return next === undefined ? [] : [next];
      }),
    })),
  };
}

/** 문단에서 근거 하나를 뗀다. 다른 문단도 쓰지 않으면 목록에서도 빠진다 */
export function detachSource(draft: Draft, paragraphId: string, index: number): Draft {
  const next: Draft = {
    ...draft,
    paragraphs: draft.paragraphs.map((paragraph) =>
      paragraph.id === paragraphId
        ? { ...paragraph, sources: paragraph.sources.filter((item) => item !== index) }
        : paragraph
    ),
  };
  return pruneSources(next, [index]);
}

export function updateParagraphText(draft: Draft, paragraphId: string, text: string): Draft {
  return {
    ...draft,
    paragraphs: draft.paragraphs.map((paragraph) =>
      paragraph.id === paragraphId ? { ...paragraph, text } : paragraph
    ),
  };
}

/** 문단 뒤에 빈 문단을 넣는다. `afterId` 가 없으면 맨 끝 */
export function insertParagraph(draft: Draft, afterId?: string): { draft: Draft; id: string } {
  const paragraph = emptyParagraph();
  const at = afterId ? draft.paragraphs.findIndex((item) => item.id === afterId) : -1;
  const paragraphs = [...draft.paragraphs];
  paragraphs.splice(at < 0 ? paragraphs.length : at + 1, 0, paragraph);
  return { draft: { ...draft, paragraphs }, id: paragraph.id };
}

/** 문단을 지운다. 마지막 하나면 비운다. 그 문단만 쓰던 근거는 목록에서도 빠진다 */
export function removeParagraph(draft: Draft, paragraphId: string): Draft {
  const target = draft.paragraphs.find((paragraph) => paragraph.id === paragraphId);
  if (!target) return draft;
  const rest = draft.paragraphs.filter((paragraph) => paragraph.id !== paragraphId);
  const next = { ...draft, paragraphs: rest.length > 0 ? rest : [emptyParagraph()] };
  return pruneSources(next, target.sources);
}

export function moveParagraph(draft: Draft, paragraphId: string, delta: -1 | 1): Draft {
  const from = draft.paragraphs.findIndex((paragraph) => paragraph.id === paragraphId);
  const to = from + delta;
  if (from < 0 || to < 0 || to >= draft.paragraphs.length) return draft;
  const paragraphs = [...draft.paragraphs];
  const [moved] = paragraphs.splice(from, 1);
  paragraphs.splice(to, 0, moved);
  return { ...draft, paragraphs };
}

/** 문단 줄바꿈 두 번은 문단을 나눈 것으로 본다(붙여 넣은 긴 글). 첫 조각만 이 문단에 남긴다 */
export function splitPastedParagraphs(text: string): string[] {
  return text
    .replace(/\r\n?/g, '\n')
    .split(/\n\s*\n/)
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
}

/** 빈 줄 개수(문단 나눔 표시) */
export function blankLineBreaks(text: string): number {
  return text.replace(/\r\n?/g, '\n').match(/\n\s*\n/g)?.length ?? 0;
}

/**
 * 빈 줄로 나뉜 문단을 여러 문단으로 나눈다. 첫 조각은 원래 문단(근거 포함)을 잇고, 나머지는 새 문단이다.
 * `paragraphId` 를 주면 그 문단만 본다
 */
export function splitBlankLines(draft: Draft, paragraphId?: string): Draft {
  let next = draft;
  for (const paragraph of draft.paragraphs) {
    if (paragraphId && paragraph.id !== paragraphId) continue;
    if (blankLineBreaks(paragraph.text.trim()) === 0) continue;
    const parts = splitPastedParagraphs(paragraph.text);
    if (parts.length < 2) continue;
    next = updateParagraphText(next, paragraph.id, parts[0]);
    let after = paragraph.id;
    for (const part of parts.slice(1)) {
      const inserted = insertParagraph(next, after);
      next = updateParagraphText(inserted.draft, inserted.id, part);
      after = inserted.id;
    }
  }
  return next;
}

export type DraftProblem =
  | { kind: 'empty' }
  | { kind: 'title_missing' }
  | { kind: 'title_too_long' }
  | { kind: 'too_many_paragraphs' }
  | { kind: 'paragraph_too_long'; paragraphId: string; length: number }
  | { kind: 'too_many_sources' }
  | { kind: 'summary_too_long' }
  | { kind: 'lead_too_long' };

function utf8Bytes(text: string): number {
  let bytes = 0;
  for (const char of text) {
    const code = char.codePointAt(0) ?? 0;
    bytes += code < 0x80 ? 1 : code < 0x800 ? 2 : code < 0x10000 ? 3 : 4;
  }
  return bytes;
}

/** 글자 수는 서버처럼 유니코드 글자(code point)로 센다 */
export function charCount(text: string): number {
  return Array.from(text).length;
}

/** 저장 전에 서버 한도를 먼저 본다. 첫 문제 하나만 돌려준다 */
export function checkDraft(draft: Draft, blockKey: string | null): DraftProblem | null {
  const isLead = blockKey === LEAD_KEY;
  const filled = draft.paragraphs.filter((paragraph) => paragraph.text.trim().length > 0);
  if (!isLead) {
    const title = draft.title.trim();
    if (!title) return { kind: 'title_missing' };
    if (charCount(title) > WIKI_LIMITS.sectionTitleChars) return { kind: 'title_too_long' };
  }
  if (filled.length === 0) return { kind: 'empty' };
  if (filled.length > WIKI_LIMITS.paragraphs) return { kind: 'too_many_paragraphs' };
  for (const paragraph of filled) {
    const length = charCount(paragraph.text.trim());
    if (length > WIKI_LIMITS.paragraphChars) {
      return { kind: 'paragraph_too_long', paragraphId: paragraph.id, length };
    }
  }
  if (draft.sources.length > WIKI_LIMITS.sources) return { kind: 'too_many_sources' };
  if (charCount(draft.summary.trim()) > WIKI_LIMITS.summaryChars) {
    return { kind: 'summary_too_long' };
  }
  if (
    isLead &&
    utf8Bytes(filled.map((paragraph) => paragraph.text.trim()).join('\n\n')) > WIKI_LIMITS.leadBytes
  ) {
    return { kind: 'lead_too_long' };
  }
  return null;
}

/** 서버로 보낼 모양. 빈 문단은 빼고, 빈 문단만 쓰던 근거는 목록에서도 뺀다 */
export function draftPayload(draft: Draft, blockKey: string | null) {
  const allSources = draft.paragraphs.flatMap((paragraph) => paragraph.sources);
  const kept = pruneSources(
    {
      ...draft,
      paragraphs: draft.paragraphs.filter((paragraph) => paragraph.text.trim().length > 0),
    },
    [...new Set(allSources)]
  );
  return {
    title: blockKey === LEAD_KEY ? null : draft.title.trim(),
    paragraphs: kept.paragraphs.map((paragraph) => ({
      text: paragraph.text.trim(),
      sources: [...paragraph.sources].sort((a, b) => a - b),
    })),
    sources: kept.sources,
    summary: draft.summary.trim() || null,
  };
}

/** 고치기 시작한 판과 견줘 바뀐 것이 있는가(요약 한 줄은 보지 않는다) */
export function draftChanged(draft: Draft, base: DocBlock | null): boolean {
  const payload = draftPayload(draft, base?.key ?? null);
  if (!base) return payload.paragraphs.length > 0 || draft.title.trim().length > 0;
  if (base.key !== LEAD_KEY && payload.title !== (base.title ?? '')) return true;
  if (payload.paragraphs.length !== base.paragraphs.length) return true;
  if (payload.sources.length !== base.sources.length) return true;
  const sameSources = payload.sources.every(
    (source, index) =>
      source.url === base.sources[index].url && source.title === base.sources[index].title
  );
  if (!sameSources) return true;
  return payload.paragraphs.some((paragraph, index) => {
    const before = base.paragraphs[index];
    return (
      paragraph.text !== before.text ||
      paragraph.sources.join(',') !== [...before.sources].sort((a, b) => a - b).join(',')
    );
  });
}

/** 편집 화면의 문단 표시: 손대지 않음·고침·새 문단 */
export function paragraphState(
  paragraph: DraftParagraph,
  base: DocBlock | null
): 'same' | 'edited' | 'new' {
  if (paragraph.baseIndex === null || !base) return 'new';
  const before = base.paragraphs[paragraph.baseIndex];
  if (!before) return 'new';
  return before.text === paragraph.text.trim() ? 'same' : 'edited';
}

import type { BlockKey, DocKind } from '@/lib/api/wiki';

interface DocTarget {
  kind: DocKind;
  id: number;
  /** 머리에 보일 인물 이름 */
  name: string;
}

function query(params: Record<string, string>): string {
  return Object.entries(params)
    .map(([key, value]) => `${key}=${encodeURIComponent(value)}`)
    .join('&');
}

/** 편집 화면 주소. `block` 이 null 이면 새 칸 만들기 */
export function wikiEditHref({ kind, id, name, block }: DocTarget & { block: BlockKey | null }) {
  return `/doc-edit?${query({ kind, id: String(id), name, block: block ?? 'new' })}`;
}

export function wikiHistoryHref({ kind, id, name, block }: DocTarget & { block: BlockKey }) {
  return `/doc-history?${query({ kind, id: String(id), name, block })}`;
}

/** 주소 값 읽기. 모르는 값이면 null */
export function parseDocTarget(params: {
  kind?: string | string[];
  id?: string | string[];
  name?: string | string[];
  block?: string | string[];
}): (DocTarget & { block: BlockKey | null }) | null {
  const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);
  const kind = one(params.kind);
  const id = Number(one(params.id));
  const block = one(params.block);
  if ((kind !== 'artists' && kind !== 'composers') || !Number.isInteger(id) || id <= 0) {
    return null;
  }
  if (!block || !(block === 'new' || block === 'lead' || /^s\d+$/.test(block))) return null;
  return {
    kind,
    id,
    name: one(params.name) ?? '',
    block: block === 'new' ? null : block,
  };
}

/** 편집·이력에서 돌아갈 상세 화면 */
export function detailHref(kind: DocKind, id: number): string {
  return kind === 'artists' ? `/artist/${id}` : `/composer/${id}`;
}

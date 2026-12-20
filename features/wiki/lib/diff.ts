/** 두 판의 문단 비교. 문단 단위로 맞추고, 바뀐 문단은 낱말 단위로 다른 곳을 짚는다 */

export interface DiffPart {
  text: string;
  /** same: 양쪽에 다 있음, removed: 앞 판에만, added: 뒤 판에만 */
  kind: 'same' | 'removed' | 'added';
}

export type DiffRow =
  | { kind: 'same'; text: string }
  | { kind: 'removed'; text: string }
  | { kind: 'added'; text: string }
  | { kind: 'changed'; before: string; after: string; parts: DiffPart[] };

/** 최장 공통 부분열로 두 목록을 맞춘다. 길이가 커지면(문단 수천 개) 쓰지 않는다 */
function lcsPairs<T>(a: readonly T[], b: readonly T[], equal: (x: T, y: T) => boolean) {
  const n = a.length;
  const m = b.length;
  const table: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i -= 1) {
    for (let j = m - 1; j >= 0; j -= 1) {
      table[i][j] = equal(a[i], b[j])
        ? table[i + 1][j + 1] + 1
        : Math.max(table[i + 1][j], table[i][j + 1]);
    }
  }
  const ops: (
    | { op: 'same'; i: number; j: number }
    | { op: 'del'; i: number }
    | { op: 'ins'; j: number }
  )[] = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (equal(a[i], b[j])) {
      ops.push({ op: 'same', i, j });
      i += 1;
      j += 1;
    } else if (table[i + 1][j] >= table[i][j + 1]) {
      ops.push({ op: 'del', i });
      i += 1;
    } else {
      ops.push({ op: 'ins', j });
      j += 1;
    }
  }
  while (i < n) ops.push({ op: 'del', i: i++ });
  while (j < m) ops.push({ op: 'ins', j: j++ });
  return ops;
}

/** 낱말과 그 뒤 빈칸·문장부호를 한 조각으로 나눈다(한국어는 띄어쓰기 단위) */
export function tokenize(text: string): string[] {
  return text.match(/\s+|[^\s]+/g) ?? [];
}

const WORD_DIFF_LIMIT = 400;

export function wordDiff(before: string, after: string): DiffPart[] {
  const a = tokenize(before);
  const b = tokenize(after);
  if (a.length > WORD_DIFF_LIMIT || b.length > WORD_DIFF_LIMIT) {
    return [
      { text: before, kind: 'removed' },
      { text: after, kind: 'added' },
    ];
  }
  const parts: DiffPart[] = [];
  const push = (text: string, kind: DiffPart['kind']) => {
    const last = parts[parts.length - 1];
    if (last && last.kind === kind) last.text += text;
    else parts.push({ text, kind });
  };
  for (const op of lcsPairs(a, b, (x, y) => x === y)) {
    if (op.op === 'same') push(a[op.i], 'same');
    else if (op.op === 'del') push(a[op.i], 'removed');
    else push(b[op.j], 'added');
  }
  return parts;
}

/** 낱말 기준으로 반 넘게 같으면 같은 문단을 고친 것으로 본다 */
function similar(before: string, after: string): boolean {
  const a = tokenize(before).filter((token) => token.trim());
  const b = tokenize(after).filter((token) => token.trim());
  if (a.length === 0 || b.length === 0) return false;
  if (a.length > WORD_DIFF_LIMIT || b.length > WORD_DIFF_LIMIT) return false;
  const same = lcsPairs(a, b, (x, y) => x === y).filter((op) => op.op === 'same').length;
  return same / Math.max(a.length, b.length) >= 0.5;
}

const PARAGRAPH_LIMIT = 200;

export function diffParagraphs(before: readonly string[], after: readonly string[]): DiffRow[] {
  if (before.length > PARAGRAPH_LIMIT || after.length > PARAGRAPH_LIMIT) {
    return [
      ...before.map((text) => ({ kind: 'removed' as const, text })),
      ...after.map((text) => ({ kind: 'added' as const, text })),
    ];
  }
  const rows: DiffRow[] = [];
  const ops = lcsPairs(before, after, (x, y) => x === y);
  // 지운 문단 묶음과 넣은 문단 묶음이 이어지면, 비슷한 것끼리 '고침' 으로 짝짓는다
  let removed: string[] = [];
  let added: string[] = [];
  const flush = () => {
    let ai = 0;
    for (const text of removed) {
      const match = added.findIndex((candidate, index) => index >= ai && similar(text, candidate));
      if (match >= 0) {
        for (; ai < match; ai += 1) rows.push({ kind: 'added', text: added[ai] });
        rows.push({
          kind: 'changed',
          before: text,
          after: added[match],
          parts: wordDiff(text, added[match]),
        });
        ai = match + 1;
      } else {
        rows.push({ kind: 'removed', text });
      }
    }
    for (; ai < added.length; ai += 1) rows.push({ kind: 'added', text: added[ai] });
    removed = [];
    added = [];
  };
  for (const op of ops) {
    if (op.op === 'same') {
      flush();
      rows.push({ kind: 'same', text: before[op.i] });
    } else if (op.op === 'del') {
      removed.push(before[op.i]);
    } else {
      added.push(after[op.j]);
    }
  }
  flush();
  return rows;
}

/** 바뀐 문단 수(같음 제외) */
export function changedCount(rows: readonly DiffRow[]): number {
  return rows.filter((row) => row.kind !== 'same').length;
}

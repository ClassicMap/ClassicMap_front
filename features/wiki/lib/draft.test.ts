import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  attachSource,
  blankLineBreaks,
  checkDraft,
  checkSourceUrl,
  defaultSourceTitle,
  detachSource,
  draftChanged,
  draftFromBlock,
  draftPayload,
  paragraphState,
  removeParagraph,
  splitBlankLines,
  updateParagraphText,
} from '@/features/wiki/lib/draft';
import type { DocBlock } from '@/lib/api/wiki';

function block(fields: Partial<DocBlock> = {}): DocBlock {
  return {
    key: 'lead',
    position: 0,
    title: null,
    revisionId: 7,
    revNo: 2,
    revisionCount: 2,
    paragraphs: [
      { text: '첫 문단이다.', sources: [0] },
      { text: '둘째 문단이다.', sources: [0, 1] },
      { text: '셋째 문단이다.', sources: [] },
    ],
    sources: [
      { url: 'https://ko.wikipedia.org/wiki/A', title: '위키백과 「A」' },
      { url: 'https://example.org/b', title: 'example.org' },
    ],
    author: { kind: 'user', userId: 1, nickname: 'a', countryCode: 'KR' },
    updatedAt: '2026-12-21T00:00:00Z',
    locked: false,
    ...fields,
  };
}

test('판을 그대로 옮긴 초안은 바뀐 것이 없다', () => {
  const base = block();
  const draft = draftFromBlock(base);
  assert.equal(draftChanged(draft, base), false);
  assert.deepEqual(draftPayload(draft, 'lead').paragraphs, base.paragraphs);
  assert.equal(draftPayload(draft, 'lead').title, null);
});

test('근거를 떼면 아무도 안 쓰는 근거는 목록에서 빠지고 번호가 당겨진다', () => {
  const draft = draftFromBlock(block());
  const second = draft.paragraphs[1].id;
  const first = draft.paragraphs[0].id;
  // 0번은 첫 문단도 쓰므로 남는다
  const a = detachSource(draft, second, 0);
  assert.equal(a.sources.length, 2);
  assert.deepEqual(a.paragraphs[1].sources, [1]);
  // 0번을 첫 문단에서도 떼면 빠지고 1번이 0번이 된다
  const b = detachSource(a, first, 0);
  assert.equal(b.sources.length, 1);
  assert.equal(b.sources[0].url, 'https://example.org/b');
  assert.deepEqual(b.paragraphs[1].sources, [0]);
  assert.deepEqual(b.paragraphs[0].sources, []);
});

test('같은 주소를 다시 붙이면 있던 번호를 쓴다', () => {
  const draft = draftFromBlock(block());
  const third = draft.paragraphs[2].id;
  const next = attachSource(draft, third, { url: 'https://example.org/b/', title: '다른 이름' });
  assert.equal(next.sources.length, 2);
  assert.deepEqual(next.paragraphs[2].sources, [1]);
  const added = attachSource(next, third, { url: ' https://new.example/c ', title: ' 새 근거 ' });
  assert.equal(added.sources.length, 3);
  assert.deepEqual(added.sources[2], { url: 'https://new.example/c', title: '새 근거' });
  assert.deepEqual(added.paragraphs[2].sources, [1, 2]);
});

test('문단을 지우면 그 문단만 쓰던 근거도 빠진다', () => {
  const draft = draftFromBlock(block());
  const next = removeParagraph(draft, draft.paragraphs[1].id);
  assert.equal(next.paragraphs.length, 2);
  assert.equal(next.sources.length, 1);
  assert.deepEqual(next.paragraphs[0].sources, [0]);
});

test('빈 문단은 보내지 않고, 빈 문단만 쓰던 근거도 뺀다', () => {
  let draft = draftFromBlock(block());
  draft = updateParagraphText(draft, draft.paragraphs[1].id, '   ');
  const payload = draftPayload(draft, 'lead');
  assert.equal(payload.paragraphs.length, 2);
  assert.equal(payload.sources.length, 1);
  assert.deepEqual(payload.paragraphs[0].sources, [0]);
  assert.equal(draftChanged(draft, block()), true);
});

test('문단 상태: 손대지 않음·고침·새 문단', () => {
  const base = block();
  let draft = draftFromBlock(base);
  draft = updateParagraphText(draft, draft.paragraphs[0].id, '첫 문단을 고쳤다.');
  assert.equal(paragraphState(draft.paragraphs[0], base), 'edited');
  assert.equal(paragraphState(draft.paragraphs[1], base), 'same');
  assert.equal(paragraphState({ id: 'x', text: 'a', sources: [], baseIndex: null }, base), 'new');
});

test('저장 전 검사: 칸 이름, 빈 글, 문단 길이', () => {
  const empty = draftFromBlock(null);
  assert.deepEqual(checkDraft(empty, null), { kind: 'title_missing' });
  assert.deepEqual(checkDraft({ ...empty, title: '활동' }, null), { kind: 'empty' });
  assert.deepEqual(checkDraft({ ...empty, title: '가'.repeat(31) }, null), {
    kind: 'title_too_long',
  });
  const long = draftFromBlock(block());
  const tooLong = updateParagraphText(long, long.paragraphs[0].id, '가'.repeat(2001));
  const problem = checkDraft(tooLong, 'lead');
  assert.equal(problem?.kind, 'paragraph_too_long');
  assert.equal(checkDraft(long, 'lead'), null);
});

test('주소 검사와 근거 이름 기본값', () => {
  assert.deepEqual(checkSourceUrl(''), { problem: 'empty' });
  assert.deepEqual(checkSourceUrl('ftp://a.b/c'), { problem: 'scheme' });
  assert.deepEqual(checkSourceUrl('example.org/a'), { problem: 'scheme' });
  assert.deepEqual(checkSourceUrl('https://localhost'), { problem: 'malformed' });
  assert.deepEqual(checkSourceUrl(' https://a.org/x '), { url: 'https://a.org/x' });
  assert.equal(
    defaultSourceTitle('https://ko.m.wikipedia.org/wiki/%EC%A1%B0%EC%84%B1%EC%A7%84'),
    '위키백과 「조성진」'
  );
  assert.equal(defaultSourceTitle('https://www.carnegiehall.org/x'), 'carnegiehall.org');
});

test('섹션 제목만 바꿔도 바뀐 것으로 본다', () => {
  const base = block({ key: 's1', title: '활동' });
  const draft = { ...draftFromBlock(base), title: '활동과 무대' };
  assert.equal(draftChanged(draft, base), true);
});

test('빈 줄은 붙여 넣을 때·떠날 때 문단으로 나뉘고 첫 조각이 근거를 잇는다', () => {
  const base = draftFromBlock(null);
  const id = base.paragraphs[0].id;
  const typed = updateParagraphText(base, id, 'abc\n\ndef\n \nghi');
  assert.equal(blankLineBreaks(typed.paragraphs[0].text), 2);
  const withSource = { ...typed, paragraphs: [{ ...typed.paragraphs[0], sources: [0] }] };
  const split = splitBlankLines(withSource);
  assert.deepEqual(
    split.paragraphs.map((paragraph) => paragraph.text),
    ['abc', 'def', 'ghi']
  );
  assert.equal(split.paragraphs[0].id, id);
  assert.deepEqual(split.paragraphs[0].sources, [0]);
  assert.deepEqual(split.paragraphs[1].sources, []);
  // 빈 줄이 없으면 그대로(같은 객체)
  assert.equal(splitBlankLines(base), base);
});

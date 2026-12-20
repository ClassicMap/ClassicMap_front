/// <reference types="node" />
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { parseCriticQuote, parseCriticQuotes } from '@/lib/data/critic-quotes';

const row = {
  id: 7,
  targetType: 'artist',
  targetId: 422,
  pieceId: null,
  workTitle: 'R. 슈트라우스, 알프스 교향곡',
  recordingLabel: '카라얀 지휘/베를린 필(DG, 1980)',
  quoteText: '인용문.',
  locale: 'ko',
  authorName: '류태형',
  authorCredit: '류태형(음악칼럼니스트, 대원문화재단 사무국장)',
  sourceName: '네이버 지식백과 「클래식 명곡 명연주」',
  sourceTitle: 'R. 슈트라우스, 알프스 교향곡',
  sourceUrl: 'https://terms.naver.com/x',
};

test('인용 한 줄을 읽는다', () => {
  const quote = parseCriticQuote(row);
  assert.ok(quote);
  assert.equal(quote.text, '인용문.');
  assert.equal(quote.recordingLabel, '카라얀 지휘/베를린 필(DG, 1980)');
  assert.equal(quote.pieceId, null);
});

test('출처가 없거나 https 가 아닌 인용은 버린다', () => {
  assert.equal(parseCriticQuote({ ...row, sourceUrl: '' }), null);
  assert.equal(parseCriticQuote({ ...row, sourceUrl: 'javascript:alert(1)' }), null);
  assert.equal(parseCriticQuote({ ...row, authorCredit: ' ' }), null);
  assert.equal(parseCriticQuote({ ...row, targetType: 'concert' }), null);
});

test('옛 응답처럼 칸이 없으면 빈 배열이다', () => {
  assert.deepEqual(parseCriticQuotes(undefined), []);
  assert.equal(parseCriticQuotes([row, { id: 'x' }]).length, 1);
});

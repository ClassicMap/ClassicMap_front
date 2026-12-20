/// <reference types="node" />
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { parseBioSource, parseBioSources } from '@/lib/data/bio-sources';

const row = {
  sourceName: 'Wikipedia',
  language: 'en',
  title: 'Alfred Brendel',
  url: 'https://en.wikipedia.org/wiki/Alfred_Brendel',
  revisionUrl: 'https://en.wikipedia.org/w/index.php?oldid=1388199052',
  license: 'CC BY-SA 4.0',
  licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/',
};

test('소개 글 출처 한 줄을 읽는다', () => {
  const source = parseBioSource(row);
  assert.ok(source);
  assert.equal(source.title, 'Alfred Brendel');
  assert.equal(source.language, 'en');
  assert.equal(source.revisionUrl, row.revisionUrl);
});

test('문서 주소·라이선스가 없거나 https 가 아니면 버린다', () => {
  assert.equal(parseBioSource({ ...row, url: 'javascript:alert(1)' }), null);
  assert.equal(parseBioSource({ ...row, license: ' ' }), null);
  assert.equal(parseBioSource({ ...row, licenseUrl: undefined }), null);
  assert.equal(parseBioSource({ ...row, revisionUrl: 'http://x' })?.revisionUrl, undefined);
});

test('옛 응답처럼 칸이 없으면 빈 배열이다', () => {
  assert.deepEqual(parseBioSources(undefined), []);
  assert.equal(parseBioSources([row, { title: 'x' }]).length, 1);
});

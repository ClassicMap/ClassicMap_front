import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseMeter, parseTonality } from '@/lib/api/notation';

test('조성: 음이름·장단조가 맞으면 그대로', () => {
  assert.deepEqual(parseTonality({ tonic: 'C', mode: 'minor' }), { tonic: 'C', mode: 'minor' });
  assert.deepEqual(parseTonality({ tonic: 'Ab', mode: 'major' }), { tonic: 'Ab', mode: 'major' });
  assert.deepEqual(parseTonality({ tonic: 'F#', mode: 'minor' }), { tonic: 'F#', mode: 'minor' });
});

test('조성: 없거나 모양이 틀리면 null', () => {
  for (const value of [
    undefined,
    null,
    'C minor',
    { tonic: 'H', mode: 'major' },
    { tonic: 'A♭', mode: 'major' },
    { tonic: 'C', mode: 'dorian' },
    { tonic: 'c', mode: 'minor' },
    [],
  ]) {
    assert.equal(parseTonality(value), null);
  }
});

test('박자: 숫자 박자와 기호 박자', () => {
  assert.deepEqual(parseMeter({ beats: 2, unit: 4, symbol: null }), {
    beats: 2,
    unit: 4,
    symbol: null,
  });
  assert.deepEqual(parseMeter({ beats: 4, unit: 4, symbol: 'common' }), {
    beats: 4,
    unit: 4,
    symbol: 'common',
  });
  // 모르는 기호는 숫자로 적는다
  assert.deepEqual(parseMeter({ beats: 12, unit: 8, symbol: 'odd' }), {
    beats: 12,
    unit: 8,
    symbol: null,
  });
});

test('박자: 없거나 모양이 틀리면 null', () => {
  for (const value of [
    undefined,
    null,
    { beats: 0, unit: 4 },
    { beats: 3, unit: 3 },
    { beats: 2.5, unit: 4 },
    { beats: '3', unit: 4 },
  ]) {
    assert.equal(parseMeter(value), null);
  }
});

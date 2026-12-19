/// <reference types="node" />
import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  countryCodes,
  countryName,
  countryNameKo,
  nationalityLine,
} from '@/features/artist/lib/nationalities';
import { COMMON } from '@/lib/i18n/en/common';

test('국적 코드가 있으면 나라 이름을 대표 국적부터 잇는다', () => {
  assert.equal(nationalityLine({ nationality: 'South Korea', nationalities: ['KR'] }), '대한민국');
  assert.equal(
    nationalityLine({ nationality: '러시아/이스라엘', nationalities: ['RU', 'IL'] }),
    '러시아/이스라엘'
  );
});

test('표에 없는 코드는 코드 그대로', () => {
  assert.equal(countryName('ZZ'), 'ZZ');
  assert.equal(nationalityLine({ nationality: '', nationalities: ['KR', 'ZZ'] }), '대한민국/ZZ');
});

test('국적 코드가 없으면(옛 응답·저장된 캐시) 예전처럼 nationality', () => {
  assert.equal(nationalityLine({ nationality: '아르헨티나', nationalities: [] }), '아르헨티나');
  assert.equal(nationalityLine({ nationality: 'South Korea' }), 'South Korea');
  assert.equal(nationalityLine({ nationality: '' }), null);
});

test('표의 나라는 모두 영어 이름이 사전에 있다', () => {
  for (const code of countryCodes()) {
    const ko = countryNameKo(code);
    assert.ok(ko, code);
    assert.ok(COMMON[ko], `${code} ${ko} 의 영어 이름이 COMMON 에 없습니다`);
  }
  assert.equal(COMMON[countryNameKo('KR') ?? ''], 'South Korea');
  assert.equal(COMMON[countryNameKo('GB') ?? ''], 'United Kingdom');
  assert.equal(COMMON[countryNameKo('TR') ?? ''], 'Türkiye');
});

/** 백엔드 국적 대응표(back #211, 2026-12-19 migration 0009·0011)가 내는 코드 전부 */
const BACKEND_CODES = (
  'AM AR AT AU BE BG BR CA CH CL CN CO CU CZ DE EE ES FI FR GB GE GR HK HU IE IL IN IR IS IT ' +
  'JP KR LV MX NL NO NP NZ PE PK PL PT RO RS RU SE SG SK TR TW UA US VE ZA'
).split(' ');

test('백엔드가 내는 국적 코드는 모두 표에 있다(코드 그대로 보이는 나라 0)', () => {
  assert.equal(BACKEND_CODES.length, 54);
  const missing = BACKEND_CODES.filter((code) => countryNameKo(code) === null);
  assert.deepEqual(missing, []);
  assert.equal(countryName('TW'), '대만');
  assert.equal(countryName('HK'), '홍콩');
  assert.equal(COMMON[countryNameKo('TW') ?? ''], 'Taiwan');
  assert.equal(COMMON[countryNameKo('HK') ?? ''], 'Hong Kong');
});

/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { changedCategory, koreanText } from '@/features/admin/lib/person-form';
import { personNames } from '@/lib/api/artist-fields';

const RESPONSE = {
  name: '클라라 슈만',
  englishName: 'Clara Schumann',
  bio: '한국어 소개',
  bioEn: 'English bio',
  style: '한국어 스타일',
  styleEn: 'English style',
  influence: '한국어 영향',
  influenceEn: 'English influence',
};

/** 영어 화면이 들고 있는 값: 보이는 칸은 영어로 골랐고 names 에 두 언어가 있다 */
const ON_ENGLISH_SCREEN = {
  name: RESPONSE.englishName,
  bio: RESPONSE.bioEn,
  style: RESPONSE.styleEn,
  influence: RESPONSE.influenceEn,
  names: personNames(RESPONSE),
};

describe('koreanText', () => {
  test('영어 화면에서 열어도 폼은 한국어 원문으로 채운다', () => {
    assert.equal(koreanText(ON_ENGLISH_SCREEN, 'name'), '클라라 슈만');
    assert.equal(koreanText(ON_ENGLISH_SCREEN, 'bio'), '한국어 소개');
    assert.equal(koreanText(ON_ENGLISH_SCREEN, 'style'), '한국어 스타일');
    assert.equal(koreanText(ON_ENGLISH_SCREEN, 'influence'), '한국어 영향');
  });

  test('한국어 글이 없고 영어 글만 있으면 영어로 채우지 않고 비워 둔다', () => {
    const item = { bio: 'English bio', names: personNames({ ...RESPONSE, bio: null }) };
    assert.equal(koreanText(item, 'bio'), '');
  });

  test('두 언어를 함께 받지 않은 값(목 데이터)은 그대로 쓰고, 없으면 비운다', () => {
    const mock: { name: string; bio?: string } = { name: '바흐' };
    assert.equal(koreanText(mock, 'name'), '바흐');
    assert.equal(koreanText(mock, 'bio'), '');
  });
});

describe('changedCategory', () => {
  test('분류를 안 건드리면 저장 요청에 싣지 않는다', () => {
    const category = changedCategory({ category: 'vocalist' }, 'vocalist');
    assert.equal(JSON.stringify({ tier: 'A', category }), '{"tier":"A"}');
  });

  test('사람이 바꾼 분류는 그대로 보낸다', () => {
    assert.equal(changedCategory({ category: 'vocalist' }, 'conductor'), 'conductor');
  });
});

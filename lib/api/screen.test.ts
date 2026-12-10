/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { noListenText } from '@/features/film/lib/labels';
import { cueUsage, parseCue } from '@/lib/api/screen';

function cue(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: 150,
    order: 1,
    composerName: '하이든',
    workTitle: '트럼펫 협주곡',
    usage: 'SOURCE',
    sceneNote: '참가자들이 자는 숙소에 아침마다 기상 음악으로 틀어요.',
    sceneNoteEn: null,
    evidence: [],
    listen: { kind: 'none' },
    ...overrides,
  };
}

describe('parseCue', () => {
  test('장면 글이 있으면 그대로 둔다', () => {
    assert.equal(
      parseCue(cue()).sceneNote,
      '참가자들이 자는 숙소에 아침마다 기상 음악으로 틀어요.'
    );
  });

  test('장면을 모르는 곡은 sceneNote 가 null 이다', () => {
    assert.equal(parseCue(cue({ sceneNote: null })).sceneNote, null);
    assert.equal(parseCue(cue({ sceneNote: undefined })).sceneNote, null);
    assert.equal(parseCue(cue({ sceneNote: '  ' })).sceneNote, null);
  });
});

describe('cueUsage', () => {
  test('아는 쓰임은 그대로 둔다', () => {
    assert.equal(parseCue(cue()).usage, 'SOURCE');
    for (const usage of ['SCORE', 'SOURCE', 'PERFORMED', 'TITLES']) {
      assert.equal(cueUsage(usage), usage);
    }
  });

  test('쓰임을 모르면 null 이다(배경음악으로 채우지 않는다)', () => {
    assert.equal(parseCue(cue({ usage: null })).usage, null);
    assert.equal(parseCue(cue({ usage: undefined })).usage, null);
  });

  test('모르는 값도 틀린 라벨 대신 null 이다', () => {
    assert.equal(cueUsage('DIEGETIC'), null);
    assert.equal(cueUsage('score'), null);
    assert.equal(cueUsage(''), null);
    assert.equal(cueUsage(3), null);
  });
});

describe('noListenText', () => {
  test('카탈로그 작품에 이어진 곡은 들을 곳만 없다고 한다', () => {
    assert.equal(noListenText({ pieceId: 26558 }), '아직 들을 곳이 없어요.');
  });

  test('카탈로그 밖 곡은 ClassicMap 에 없다고 한다', () => {
    assert.equal(noListenText({ pieceId: null }), '아직 ClassicMap에 없는 곡이에요.');
  });
});

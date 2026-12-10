/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { parseCue } from '@/lib/api/screen';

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

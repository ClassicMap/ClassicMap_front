import assert from 'node:assert/strict';
import { test } from 'node:test';

import { shownCategory, shownNotes, shownRanking } from '@/features/artist/lib/award-display';
import type { ArtistAward } from '@/types/models';

const COMPETITION = 'Competition';

test('콩쿠르 순위는 한국어판에서 옮긴다', () => {
  const ko = (ranking: string) => shownRanking(ranking, COMPETITION, 'ko');
  assert.equal(ko('1st Prize / Winner'), '1위');
  assert.equal(ko('1st Prize'), '1위');
  assert.equal(ko('1st Place'), '1위');
  assert.equal(ko('2nd Prize'), '2위');
  assert.equal(ko('6th Prize'), '6위');
  assert.equal(ko('Winner'), '1위');
  assert.equal(ko('Gold Medal / Winner'), '1위');
  assert.equal(ko('Silver Medal / 2nd Prize'), '2위');
  assert.equal(ko('Grand Prix'), '그랑프리');
  assert.equal(ko('Finalist'), '결선');
  assert.equal(ko('Laureate'), '입상');
  assert.equal(ko('Laureate / 3rd Prize'), '3위');
});

test('괄호 덧말은 남기고, 순위를 괄호에서 읽었으면 덧붙이지 않는다', () => {
  const ko = (ranking: string) => shownRanking(ranking, COMPETITION, 'ko');
  assert.equal(ko('3rd Prize (공동)'), '3위 (공동)');
  assert.equal(ko('Gold Medal / 1st Prize (공동)'), '1위 (공동)');
  assert.equal(ko('2nd Prize (공동, 1위 없음)'), '2위 (공동, 1위 없음)');
  assert.equal(ko('4th Prize (입상)'), '4위 (입상)');
  assert.equal(ko('Laureate (입상)'), '입상');
  assert.equal(ko('Laureate (4위)'), '4위');
});

test('못 읽는 콩쿠르 순위와 영어판은 원문 그대로', () => {
  assert.equal(shownRanking('Selected', COMPETITION, 'ko'), 'Selected');
  assert.equal(shownRanking('선정', COMPETITION, 'ko'), '선정');
  assert.equal(shownRanking('1st Prize / Winner', COMPETITION, 'en'), '1st Prize / Winner');
  assert.equal(shownRanking('Grand Prix', COMPETITION, 'en'), 'Grand Prix');
});

test('콩쿠르가 아닌 상은 Winner·Recipient 를 빼고 나머지는 원문', () => {
  assert.equal(shownRanking('Winner', 'Industry Award', 'ko'), null);
  assert.equal(shownRanking('Recipient', 'Honor', 'en'), null);
  assert.equal(shownRanking('Winner', undefined, 'ko'), null);
  assert.equal(shownRanking('Appointed', 'Honor', 'ko'), 'Appointed');
  assert.equal(shownRanking(undefined, COMPETITION, 'ko'), null);
});

function award(fields: Partial<ArtistAward>): ArtistAward {
  return { id: 1, artistId: 1, year: '2000', awardName: '상', displayOrder: 0, ...fields };
}

test('부문이 상 이름에 들어 있으면 뺀다', () => {
  assert.equal(
    shownCategory(award({ awardName: '그래미 평생 공로상', category: '평생 공로상' })),
    null
  );
  assert.equal(
    shownCategory(
      award({
        awardName: 'Grammy Lifetime Achievement Award',
        awardNameKo: '그래미 평생 공로상',
        category: '평생 공로상',
      })
    ),
    null
  );
  assert.equal(
    shownCategory(award({ awardName: '그래미상', category: '최우수 오페라 레코딩' })),
    '최우수 오페라 레코딩'
  );
  assert.equal(shownCategory(award({ category: '  ' })), null);
});

test('기호뿐인 notes 는 숨긴다', () => {
  assert.equal(shownNotes('—'), null);
  assert.equal(shownNotes(' - '), null);
  assert.equal(shownNotes('–·'), null);
  assert.equal(shownNotes(undefined), null);
  assert.equal(shownNotes('Prokofiev For Two'), 'Prokofiev For Two');
  assert.equal(shownNotes('3'), '3');
});

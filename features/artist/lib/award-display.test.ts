import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  awardSource,
  shownCategory,
  shownNotes,
  shownRanking,
} from '@/features/artist/lib/award-display';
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
    shownCategory(award({ awardName: '그래미 평생 공로상', category: '평생 공로상' }), 'ko'),
    null
  );
  assert.equal(
    shownCategory(
      award({
        awardName: 'Grammy Lifetime Achievement Award',
        awardNameKo: '그래미 평생 공로상',
        category: '평생 공로상',
      }),
      'ko'
    ),
    null
  );
  assert.equal(
    shownCategory(award({ awardName: '그래미상', category: '최우수 오페라 레코딩' }), 'ko'),
    '최우수 오페라 레코딩'
  );
  assert.equal(shownCategory(award({ category: '  ' }), 'ko'), null);
});

test('영어판은 categoryEn 을 쓰고, 칸이 없는 옛 응답이면 원래 부문, null 이면 숨김', () => {
  const grammy = award({
    awardName: 'Grammy Award',
    awardNameKo: '그래미상',
    category: '최우수 실내악 퍼포먼스',
    categoryEn: 'Best Chamber Music Performance',
  });
  assert.equal(shownCategory(grammy, 'en'), 'Best Chamber Music Performance');
  assert.equal(shownCategory(grammy, 'ko'), '최우수 실내악 퍼포먼스');
  assert.equal(shownCategory({ ...grammy, categoryEn: undefined }, 'en'), '최우수 실내악 퍼포먼스');
  assert.equal(shownCategory({ ...grammy, categoryEn: null }, 'en'), null);
  assert.equal(shownCategory({ ...grammy, categoryEn: '  ' }, 'en'), null);
  assert.equal(shownCategory({ ...grammy, categoryEn: null }, 'ko'), '최우수 실내악 퍼포먼스');
});

test('영어판의 부문 빼기는 categoryEn 을 영어 상 이름과 견준다', () => {
  const chopin = award({
    awardName: 'International Chopin Piano Competition',
    awardNameKo: '쇼팽 국제 피아노 콩쿠르',
    category: '피아노',
    categoryEn: 'Piano',
  });
  assert.equal(shownCategory(chopin, 'en'), null);
  assert.equal(shownCategory(chopin, 'ko'), null);
  const opus = award({
    awardName: 'Opus Klassik Award',
    awardNameKo: '오푸스 클래식 어워드',
    category: '평생 공로상',
    categoryEn: 'Lifetime Achievement',
  });
  assert.equal(shownCategory(opus, 'en'), 'Lifetime Achievement');
  assert.equal(
    shownCategory({ ...opus, awardName: 'Opus Klassik Lifetime Achievement' }, 'en'),
    null
  );
});

test('출처 링크는 근거 주소가 있는 줄에만, 이름에 상과 연도를 넣는다', () => {
  assert.equal(awardSource(award({}), '그래미상'), null);
  assert.equal(awardSource(award({ evidenceUrl: '  ' }), '그래미상'), null);
  assert.deepEqual(awardSource(award({ evidenceUrl: 'https://www.grammy.com/x' }), '그래미상'), {
    url: 'https://www.grammy.com/x',
    label: '그래미상 2000 수상 출처',
  });
  assert.deepEqual(
    awardSource(award({ year: ' ', evidenceUrl: 'https://example.org/a' }), '케네디 센터 명예상'),
    { url: 'https://example.org/a', label: '케네디 센터 명예상 수상 출처' }
  );
});

test('기호뿐인 notes 는 숨긴다', () => {
  assert.equal(shownNotes('—'), null);
  assert.equal(shownNotes(' - '), null);
  assert.equal(shownNotes('–·'), null);
  assert.equal(shownNotes(undefined), null);
  assert.equal(shownNotes('Prokofiev For Two'), 'Prokofiev For Two');
  assert.equal(shownNotes('3'), '3');
});

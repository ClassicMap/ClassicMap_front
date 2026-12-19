import assert from 'node:assert/strict';
import { test } from 'node:test';

import { groupAwards, rankingOrder } from '@/features/artist/lib/award-groups';
import type { ArtistAward } from '@/types/models';

let nextId = 1;
function award(
  fields: Partial<ArtistAward> & Pick<ArtistAward, 'year' | 'awardName'>
): ArtistAward {
  return { id: nextId++, artistId: 1, displayOrder: 0, ...fields };
}

test('ranking 원문을 순위 숫자로 읽는다', () => {
  assert.equal(rankingOrder('1st Prize / Winner'), 1);
  assert.equal(rankingOrder('2nd Prize'), 2);
  assert.equal(rankingOrder('3rd Prize (공동)'), 3);
  assert.equal(rankingOrder('2nd Prize (공동, 1위 없음)'), 2);
  assert.equal(rankingOrder('Silver Medal / 2nd Prize'), 2);
  assert.equal(rankingOrder('Gold Medal / Winner'), 1);
  assert.equal(rankingOrder('Gold Medal / 1st Prize (공동)'), 1);
  assert.equal(rankingOrder('Laureate (4위)'), 4);
  assert.equal(rankingOrder('Laureate / 3rd Prize'), 3);
  assert.equal(rankingOrder('1st Place'), 1);
  assert.equal(rankingOrder('Grand Prix'), 1);
  assert.equal(rankingOrder('Winner'), 1);
  assert.equal(rankingOrder('Finalist'), null);
  assert.equal(rankingOrder('Laureate (입상)'), null);
  assert.equal(rankingOrder('Recipient'), null);
  assert.equal(rankingOrder(undefined), null);
});

test('같은 상끼리 묶고 displayOrder 순, 같으면 응답 순서', () => {
  const groups = groupAwards([
    award({ year: '2019', awardName: '대원음악상', displayOrder: 500 }),
    award({ year: '1998', awardName: '그래미상', displayOrder: 260 }),
    award({ year: '2015', awardName: '쇼팽', displayOrder: 10, awardType: 'Competition' }),
    award({ year: '1962', awardName: '그래미상', displayOrder: 260 }),
    award({ year: '2001', awardName: '호암상', displayOrder: 500 }),
  ]);
  assert.deepEqual(
    groups.map((group) => [group.key, group.awards.length]),
    [
      ['쇼팽', 1],
      ['그래미상', 2],
      ['대원음악상', 1],
      ['호암상', 1],
    ]
  );
});

test('영어판에서도 한국어 원래 이름으로 묶고, 보이는 이름은 고른 이름', () => {
  const groups = groupAwards([
    award({ year: '2020', awardName: 'Grammy Award', awardNameKo: '그래미상' }),
    award({ year: '2010', awardName: 'Grammy Award', awardNameKo: '그래미상' }),
  ]);
  assert.equal(groups.length, 1);
  assert.equal(groups[0].key, '그래미상');
  assert.equal(groups[0].name, 'Grammy Award');
});

test('묶음 안은 연도 내림차순, 범위는 가장 이른 해–늦은 해', () => {
  const [group] = groupAwards([
    award({ year: '1989', awardName: '그래미상' }),
    award({ year: '1998', awardName: '그래미상' }),
    award({ year: '1962', awardName: '그래미상' }),
    award({ year: '1989', awardName: '그래미상' }),
  ]);
  assert.deepEqual(
    group.awards.map((item) => item.year),
    ['1998', '1989', '1989', '1962']
  );
  assert.deepEqual(group.yearRange, { from: '1962', to: '1998' });
});

test('숫자로 읽히지 않는 해는 범위에서 빼고 뒤로', () => {
  const [group] = groupAwards([
    award({ year: '미상', awardName: '상' }),
    award({ year: '2001', awardName: '상' }),
  ]);
  assert.deepEqual(
    group.awards.map((item) => item.year),
    ['2001', '미상']
  );
  assert.deepEqual(group.yearRange, { from: '2001', to: '2001' });
  const [unknown] = groupAwards([award({ year: '미상', awardName: '상' })]);
  assert.equal(unknown.yearRange, null);
});

test('콩쿠르만 최고 결과를 원문 그대로 고른다', () => {
  const [chopin] = groupAwards([
    award({ year: '2010', awardName: '쇼팽', awardType: 'Competition', ranking: '3rd Prize' }),
    award({ year: '2015', awardName: '쇼팽', awardType: 'Competition', ranking: 'Grand Prix' }),
    award({ year: '2005', awardName: '쇼팽', awardType: 'Competition', ranking: 'Finalist' }),
  ]);
  assert.equal(chopin.bestRanking, 'Grand Prix');

  const [unreadable] = groupAwards([
    award({ year: '2010', awardName: '콩쿠르', awardType: 'Competition', ranking: 'Finalist' }),
    award({ year: '2011', awardName: '콩쿠르', awardType: 'Competition' }),
  ]);
  assert.equal(unreadable.bestRanking, null);

  const [grammy] = groupAwards([
    award({ year: '2010', awardName: '그래미상', awardType: 'Industry Award', ranking: 'Winner' }),
  ]);
  assert.equal(grammy.bestRanking, null);
});

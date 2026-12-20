import assert from 'node:assert/strict';
import { test } from 'node:test';

import { awardHighlightResult, pickAwardHighlights } from '@/features/artist/lib/award-highlights';
import type { ArtistAward } from '@/types/models';

let nextId = 1;
function award(
  fields: Partial<ArtistAward> & Pick<ArtistAward, 'awardName' | 'year'>
): ArtistAward {
  return {
    id: nextId++,
    artistId: 1,
    awardType: 'Competition',
    displayOrder: 100,
    ...fields,
  } as ArtistAward;
}

// 조성진(운영 186)의 수상 줄
const CHO: ArtistAward[] = [
  award({
    awardName: '쇼팽 국제 피아노 콩쿠르',
    year: '2015',
    ranking: '1st Prize / Winner',
    displayOrder: 10,
  }),
  award({
    awardName: '차이콥스키 국제 콩쿠르',
    year: '2011',
    ranking: '3rd Prize',
    displayOrder: 20,
  }),
  award({
    awardName: '루빈슈타인 국제 피아노 마스터 콩쿠르',
    year: '2014',
    ranking: '3rd Prize',
    displayOrder: 60,
  }),
  award({
    awardName: '하마마쓰 국제 피아노 콩쿠르',
    year: '2009',
    ranking: '1st Prize / Winner',
    displayOrder: 170,
  }),
  award({
    awardName: '오푸스 클래식 어워드',
    year: '2025',
    ranking: 'Winner',
    awardType: 'Industry Award',
    displayOrder: 300,
  }),
  award({
    awardName: '호암상',
    year: '2023',
    ranking: 'Winner',
    awardType: 'Honor',
    displayOrder: 490,
  }),
];

test('콩쿠르 순위 → 상의 무게 → 최근 순으로 셋을 고른다', () => {
  const picked = pickAwardHighlights(CHO);
  assert.deepEqual(
    picked.map((item) => item.name),
    ['쇼팽 국제 피아노 콩쿠르', '하마마쓰 국제 피아노 콩쿠르', '차이콥스키 국제 콩쿠르']
  );
  assert.deepEqual(
    picked.map((item) => awardHighlightResult(item, 'ko')),
    ['2015 우승', '2009 우승', '2011 3위']
  );
  assert.deepEqual(
    picked.map((item) => item.rank),
    [1, 1, 3]
  );
});

test('Winner 만 적힌 콩쿠르가 아닌 상은 콩쿠르 뒤에 최근 순으로 채운다', () => {
  const picked = pickAwardHighlights([CHO[0], CHO[4], CHO[5]]);
  assert.deepEqual(
    picked.map((item) => item.name),
    ['쇼팽 국제 피아노 콩쿠르', '오푸스 클래식 어워드', '호암상']
  );
  assert.equal(picked[1].rank, null);
  assert.equal(awardHighlightResult(picked[1], 'ko'), '2025 수상');
});

test('같은 상은 가장 좋은 결과 하나만, 결선은 순위 읽은 콩쿠르 뒤', () => {
  const picked = pickAwardHighlights([
    award({
      awardName: '퀸 엘리자베스 콩쿠르',
      year: '2010',
      ranking: 'Finalist',
      displayOrder: 5,
    }),
    award({ awardName: '리즈 콩쿠르', year: '2012', ranking: '2nd Prize' }),
    award({ awardName: '리즈 콩쿠르', year: '2015', ranking: '1st Prize' }),
    award({ awardName: '롱티보 콩쿠르', year: '2001', ranking: 'Grand Prix' }),
  ]);
  assert.deepEqual(
    picked.map((item) => [item.name, item.award.year]),
    [
      ['리즈 콩쿠르', '2015'],
      ['롱티보 콩쿠르', '2001'],
      ['퀸 엘리자베스 콩쿠르', '2010'],
    ]
  );
  assert.equal(awardHighlightResult(picked[1], 'ko'), '2001 그랑프리');
  assert.equal(awardHighlightResult(picked[2], 'ko'), '2010 결선');
});

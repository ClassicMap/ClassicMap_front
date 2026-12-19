/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { type APIArtistAward, parseArtistAward, parseNationalities } from '@/lib/api/artist-fields';

const OLD_AWARD: APIArtistAward = {
  id: 383,
  artistId: 204,
  year: '2006',
  awardName: '그래미상',
  awardNameEn: 'Grammy Award',
  awardType: 'Industry Award',
  organization: null,
  category: '최우수 기악 솔로 퍼포먼스',
  ranking: 'Winner',
  source: 'Wikipedia list',
  notes: null,
  displayOrder: 260,
};

describe('parseArtistAward', () => {
  test('옛 응답(새 칸 없음)은 지금과 같게 읽는다', () => {
    const award = parseArtistAward(OLD_AWARD);
    assert.deepEqual(award, {
      id: 383,
      artistId: 204,
      year: '2006',
      awardName: '그래미상',
      awardNameKo: '그래미상',
      awardType: 'Industry Award',
      organization: undefined,
      category: '최우수 기악 솔로 퍼포먼스',
      categoryEn: undefined,
      ranking: 'Winner',
      source: 'Wikipedia list',
      notes: undefined,
      evidenceUrl: undefined,
      verifiedAt: undefined,
      displayOrder: 260,
    });
  });

  test('새 응답의 출처·확인일·영어 부문을 읽는다', () => {
    const award = parseArtistAward({
      ...OLD_AWARD,
      evidenceUrl: 'https://www.grammy.com/artists/martha-argerich/11218',
      verifiedAt: '2026-12-18',
      categoryEn: 'Best Instrumental Soloist Performance',
    });
    assert.equal(award.evidenceUrl, 'https://www.grammy.com/artists/martha-argerich/11218');
    assert.equal(award.verifiedAt, '2026-12-18');
    assert.equal(award.categoryEn, 'Best Instrumental Soloist Performance');
    assert.equal(award.category, '최우수 기악 솔로 퍼포먼스');
  });

  test('출처·확인일의 null·빈 값은 없는 것으로, categoryEn 은 칸이 있으면 null 로 남기고, http(s) 가 아닌 주소와 날짜 꼴이 아닌 값은 버린다', () => {
    const nulls = parseArtistAward({
      ...OLD_AWARD,
      evidenceUrl: null,
      verifiedAt: null,
      categoryEn: ' ',
    });
    assert.equal(nulls.evidenceUrl, undefined);
    assert.equal(nulls.verifiedAt, undefined);
    assert.equal(nulls.categoryEn, null);
    assert.equal(parseArtistAward({ ...OLD_AWARD, categoryEn: null }).categoryEn, null);
    assert.equal('categoryEn' in OLD_AWARD, false);
    for (const evidenceUrl of ['javascript:alert(1)', 'ftp://x.org/a', '//x.org/a', 'www.x.org']) {
      assert.equal(parseArtistAward({ ...OLD_AWARD, evidenceUrl }).evidenceUrl, undefined);
    }
    assert.equal(
      parseArtistAward({ ...OLD_AWARD, evidenceUrl: ' HTTP://x.org/a ' }).evidenceUrl,
      'HTTP://x.org/a'
    );
    assert.equal(parseArtistAward({ ...OLD_AWARD, verifiedAt: '2026-12' }).verifiedAt, undefined);
  });
});

describe('parseNationalities', () => {
  test('칸이 없거나 배열이 아니면 빈 배열', () => {
    assert.deepEqual(parseNationalities(undefined), []);
    assert.deepEqual(parseNationalities(null), []);
    assert.deepEqual(parseNationalities('KR'), []);
    assert.deepEqual(parseNationalities([]), []);
  });

  test('순서를 지키고 대문자로 맞추며 겹침·잘못된 값을 뺀다', () => {
    assert.deepEqual(parseNationalities(['KR', 'jp', ' de ', 'KR', 'KOR', '', 7, null]), [
      'KR',
      'JP',
      'DE',
    ]);
  });
});

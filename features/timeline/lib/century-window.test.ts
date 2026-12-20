import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  centuryForRange,
  centuryWindow,
  clampYear,
  composersInCentury,
  lifeAt,
} from '@/features/timeline/lib/century-window';

const NOW = 2026;

test('세기 창은 앞뒤 10년을 더 그리고 고를 수 있는 해는 세기 안이다', () => {
  const window = centuryWindow(1800, NOW);
  assert.deepEqual(
    [window.from, window.to, window.minYear, window.maxYear],
    [1790, 1910, 1800, 1899]
  );
  assert.equal(window.defaultYear, 1827);
  assert.equal(clampYear(window, 1795), 1800);
  assert.equal(clampYear(window, 1905), 1899);
});

test('21세기는 올해까지만 고르고 앞쪽을 넓게 그린다', () => {
  const window = centuryWindow(2000, NOW);
  assert.equal(window.maxYear, NOW);
  assert.equal(window.from, 1940);
  assert.ok(window.to > NOW);
});

test('세기 안에 살았고 세기가 끝나기 전에 성인이 된 사람을 태어난 순으로 둔다', () => {
  const people = [
    { name: '쇼팽', birthYear: 1810, deathYear: 1849 },
    { name: '모차르트', birthYear: 1756, deathYear: 1791 },
    { name: '하이든', birthYear: 1732, deathYear: 1809 },
    { name: '버르토크', birthYear: 1881, deathYear: 1945 },
    { name: '스트라빈스키', birthYear: 1882, deathYear: 1971 },
    { name: '생존', birthYear: 1937, deathYear: null },
  ];
  const names = composersInCentury(people, centuryWindow(1800, NOW), NOW).map((p) => p.name);
  assert.deepEqual(names, ['하이든', '쇼팽', '버르토크']);
  const later = composersInCentury(people, centuryWindow(2000, NOW), NOW).map((p) => p.name);
  assert.deepEqual(later, ['생존']);
});

test('그해 나이와 사망을 센다. 살아 있는 사람은 사망이 붙지 않는다', () => {
  assert.deepEqual(lifeAt({ birthYear: 1770, deathYear: 1827 }, 1827, NOW), {
    alive: true,
    age: 57,
    died: true,
  });
  assert.equal(lifeAt({ birthYear: 1732, deathYear: 1809 }, 1827, NOW).alive, false);
  assert.deepEqual(lifeAt({ birthYear: 1937, deathYear: null }, NOW, NOW), {
    alive: true,
    age: NOW - 1937,
    died: false,
  });
});

test('시대 한가운데가 든 세기를 연다', () => {
  assert.equal(centuryForRange(1600, 1750), 1600);
  assert.equal(centuryForRange(1730, 1820), 1700);
  assert.equal(centuryForRange(1800, 1910), 1800);
  assert.equal(centuryForRange(1890, NOW), 1900);
  assert.equal(centuryForRange(500, 1400), 1600);
});

import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  keyOf,
  meterLabel,
  movementChange,
  staffHead,
  staffSignatures,
  tempoOf,
  tonalityLabel,
} from '@/features/compare/lib/staff-notation';
import type { Meter, Tonality } from '@/types/models';

const G = 8;
const tonal = (tonic: string, mode: Tonality['mode']): Tonality => ({ tonic, mode });
const meter = (beats: number, unit: number, symbol: Meter['symbol'] = null): Meter => ({
  beats,
  unit,
  symbol,
});
/** 운명 교향곡 악장(박자는 시험용) */
const fate = [
  { key: keyOf(tonal('C', 'minor')), meter: meter(2, 4) },
  { key: keyOf(tonal('Ab', 'major')), meter: meter(3, 8) },
  { key: keyOf(tonal('C', 'minor')), meter: meter(3, 4) },
  { key: keyOf(tonal('C', 'major')), meter: meter(4, 4, 'common') },
];
const names = (run: { glyphs: { glyph: string }[] }) => run.glyphs.map((g) => g.glyph);

test('머리: 음자리표 + 조표 + 박자표, 모르면 음자리표만', () => {
  const head = staffHead(fate[0].key, fate[0].meter, G);
  assert.deepEqual(names(head), [
    'gClef',
    'accidentalFlat',
    'accidentalFlat',
    'accidentalFlat',
    'timeSig2',
    'timeSig4',
  ]);
  // 높은음자리표는 G선(아래서 둘째 줄), 첫 ♭ 은 가운데 줄(B), 박자 숫자는 둘째·넷째 줄
  assert.equal(head.glyphs[0].y, G * 3);
  assert.equal(head.glyphs[1].y, G * 2);
  assert.deepEqual(
    head.glyphs.slice(4).map((g) => g.y),
    [G, G * 3]
  );
  // 글리프는 왼쪽에서 오른쪽으로 겹치지 않게 놓인다
  for (let i = 1; i < head.glyphs.length - 1; i += 1) {
    assert.ok(head.glyphs[i].x > head.glyphs[i - 1].x);
  }
  assert.ok(head.width > head.glyphs.at(-1)!.x);

  const bare = staffHead(null, null, G);
  assert.deepEqual(names(bare), ['gClef']);
  assert.ok(bare.width < head.width);
});

test('조가 바뀌면 새 조표, 늘면 그대로 더한다(3♭ → 4♭)', () => {
  assert.deepEqual(names(movementChange(fate[0], fate[1], G)), [
    'accidentalFlat',
    'accidentalFlat',
    'accidentalFlat',
    'accidentalFlat',
    'timeSig3',
    'timeSig8',
  ]);
});

test('조표가 줄면 빠지는 표를 제자리표로 풀고 새 조표를 적는다(4♭ → 3♭)', () => {
  const run = movementChange(fate[1], fate[2], G);
  assert.deepEqual(names(run), [
    'accidentalNatural',
    'accidentalFlat',
    'accidentalFlat',
    'accidentalFlat',
    'timeSig3',
    'timeSig4',
  ]);
  // 제자리표는 빠지는 D♭ 자리
  assert.equal(run.glyphs[0].y, 4 * G - 3 * G);
});

test('조표가 0개면 제자리표만(3♭ → C장조), 기호 박자는 가운데 줄', () => {
  const run = movementChange(fate[2], fate[3], G);
  assert.deepEqual(names(run), [
    'accidentalNatural',
    'accidentalNatural',
    'accidentalNatural',
    'timeSigCommon',
  ]);
  assert.equal(run.glyphs.at(-1)!.y, G * 2);
});

test('♯ ↔ ♭ 이 바뀌면 앞 조표를 모두 풀고 새 조표', () => {
  const run = movementChange(
    { key: keyOf(tonal('D', 'major')), meter: null },
    { key: keyOf(tonal('F', 'major')), meter: null },
    G
  );
  assert.deepEqual(names(run), ['accidentalNatural', 'accidentalNatural', 'accidentalFlat']);
});

test('조표가 같으면(관계조 포함) 아무것도 안 적고, 모르는 쪽이 있으면 적지 않는다', () => {
  const same = movementChange(
    { key: keyOf(tonal('C', 'minor')), meter: meter(2, 4) },
    { key: keyOf(tonal('Eb', 'major')), meter: meter(2, 4) },
    G
  );
  assert.deepEqual(same, { glyphs: [], width: 0 });
  const unknown = movementChange(
    { key: null, meter: null },
    { key: keyOf(tonal('C', 'major')), meter: meter(3, 4) },
    G
  );
  assert.deepEqual(unknown.glyphs, []);
});

test('두 자리 박자는 숫자를 나란히, 위아래 가운데 맞춤', () => {
  const run = movementChange(
    { key: null, meter: meter(3, 4) },
    { key: null, meter: meter(12, 8) },
    G
  );
  assert.deepEqual(names(run), ['timeSig1', 'timeSig2', 'timeSig8']);
  const [one, two, eight] = run.glyphs;
  assert.ok(two.x > one.x);
  assert.ok(eight.x > one.x && eight.x < two.x + 1);
});

test('조·박자 이름', () => {
  assert.equal(tonalityLabel(tonal('Ab', 'major')), 'A♭장조');
  assert.equal(tonalityLabel(tonal('C', 'minor')), 'C단조');
  assert.equal(tonalityLabel(tonal('F#', 'minor')), 'F♯단조');
  assert.equal(tonalityLabel(tonal('B', 'major')), 'B장조');
  assert.equal(meterLabel(meter(3, 8)), '3/8');
  assert.equal(meterLabel(meter(4, 4, 'common')), '4/4');
});

test('악장 조를 다 알면 첫 악장 조가 머리, 일부만 알면 작품 조만 머리에 둔다', () => {
  const all = staffSignatures(
    [
      { tonality: tonal('C', 'minor'), meter: meter(2, 4) },
      { tonality: tonal('Ab', 'major'), meter: meter(3, 8) },
    ],
    tonal('C', 'minor')
  );
  assert.deepEqual(all.head, { key: { accidental: 'flat', count: 3 }, meter: meter(2, 4) });
  assert.deepEqual(
    all.movements.map((m) => m.key?.count),
    [3, 4]
  );

  const partial = staffSignatures(
    [
      { tonality: null, meter: meter(2, 4) },
      { tonality: tonal('Ab', 'major'), meter: null },
    ],
    tonal('C', 'minor')
  );
  assert.deepEqual(partial.head, { key: { accidental: 'flat', count: 3 }, meter: null });
  assert.deepEqual(
    partial.movements.map((m) => [m.key, m.meter]),
    [
      [null, null],
      [null, null],
    ]
  );

  const none = staffSignatures([], null);
  assert.deepEqual(none.head, { key: null, meter: null });
});

test('빠르기말: 두 언어 모두 labelEn 에서 같은 악장 번호만 뗀 원어', () => {
  const part = { number: 'III', label: '스케르초. Allegro', labelEn: 'III. Scherzo. Allegro' };
  // 두 언어 모두 원어(영어 이름에서 악장 번호만 뗀 값)
  assert.equal(tempoOf(part), 'Scherzo. Allegro');
  assert.equal(tempoOf({ ...part, number: 'II' }), 'III. Scherzo. Allegro');
  // 영어 이름이 없으면 한글이 없는 이름만 쓴다
  assert.equal(tempoOf({ ...part, labelEn: null }), null);
  assert.equal(
    tempoOf({ number: 'II', label: 'Intermezzo: Adagio', labelEn: null }),
    'Intermezzo: Adagio'
  );
  assert.equal(tempoOf({ number: 'I', label: '  ', labelEn: null }), null);
  // 번호 없는 칸(묶음 안 곡 이름)은 빠르기말이 아니다
  assert.equal(tempoOf({ number: null, label: 'A장조', labelEn: 'No. 7 in A major' }), null);
  assert.equal(tempoOf(null), null);
});

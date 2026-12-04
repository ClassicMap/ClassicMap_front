#!/usr/bin/env node
// 운영 비교 API 응답을 받아 호환 시험(lib/api/compat/compat.test.ts)의 스냅샷으로 적는다.
// 사용: node scripts/test/snapshot-comparisons.mjs [API 주소, 기본 운영]
// 다악장 작품 둘(베토벤 5·9번)의 구간·연주, 카탈로그 첫 쪽, 장르, 연주자 한 명의 첫 쪽을 받는다.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const API = (process.argv[2] ?? 'https://api.kang1027.com/classicmap/api').replace(/\/$/, '');
const OUT = path.join(ROOT, 'lib/api/compat/fixtures/production.json');
const PIECES = [75, 76];
const ARTIST = 220;

async function get(pathname) {
  const response = await fetch(`${API}${pathname}`, { headers: { accept: 'application/json' } });
  if (!response.ok) throw new Error(`${pathname}: ${response.status}`);
  return response.json();
}

const responses = {};
for (const pathname of ['/comparison-genres', '/comparison-pieces?offset=0&limit=24']) {
  responses[pathname] = await get(pathname);
}
for (const pieceId of PIECES) {
  const sectorsPath = `/pieces/${pieceId}/comparison-sectors`;
  const sectors = await get(sectorsPath);
  responses[sectorsPath] = sectors;
  for (const sector of sectors) {
    const performancesPath = `/sectors/${sector.id}/comparison-performances`;
    responses[performancesPath] = await get(performancesPath);
  }
}
const artistPath = `/artists/${ARTIST}/comparison-performances?limit=10`;
responses[artistPath] = await get(artistPath);

fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, `${JSON.stringify({ takenAt: new Date().toISOString(), responses })}\n`);
console.log(`${Object.keys(responses).length}개 응답 → ${path.relative(ROOT, OUT)}`);

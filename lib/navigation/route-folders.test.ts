/// <reference types="node" />
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));

/** 묶음 괄호 `(auth)` 는 주소에 없다 */
const address = (segments: string[]) =>
  segments.filter((segment) => !/^\(.*\)$/.test(segment)).join('/');

/** app/ 을 훑어 화면 주소와 폴더 주소를 모은다. 정적 export 는 이 모양 그대로 파일과 폴더를 만든다 */
function collect(segments: string[], screens: Set<string>, folders: Set<string>) {
  for (const entry of readdirSync(`${ROOT}app/${segments.join('/')}`, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      const inside = [...segments, entry.name];
      folders.add(address(inside));
      collect(inside, screens, folders);
    } else if (/\.tsx?$/.test(entry.name) && !/^[_+]/.test(entry.name)) {
      const name = entry.name.replace(/(\.(web|native|ios|android))?\.tsx?$/, '');
      screens.add(address(name === 'index' ? segments : [...segments, name]));
    }
  }
}

test('화면 주소와 이름이 같은 폴더가 없다', () => {
  // 있으면 nginx 가 그 주소를 폴더로 보고 /classicmap 을 뺀 `/주소/` 로 돌려보내, 바로 열거나 새로고침하면 사이트 밖으로 나간다
  const screens = new Set<string>();
  const folders = new Set<string>();
  collect([], screens, folders);
  for (const entry of readdirSync(`${ROOT}public`, { withFileTypes: true })) {
    if (entry.isDirectory()) folders.add(entry.name);
  }
  assert.ok(screens.has('sign-up') && folders.has('composer'), '화면을 못 읽었다');
  const clashes = [...screens].filter((screen) => screen !== '' && folders.has(screen));
  assert.deepEqual(clashes, []);
});

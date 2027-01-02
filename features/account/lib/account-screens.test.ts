/// <reference types="node" />
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const read = (file: string) => readFileSync(`${ROOT}${file}`, 'utf8');

// 시험 고리는 .tsx 를 그리지 못해 화면 코드의 글을 읽어 확인한다
const SIGNED_IN_ONLY = [
  'app/change-password.tsx',
  'app/edit-profile.tsx',
  'app/delete-account.tsx',
  'app/my-page.tsx',
  'features/account/components/settings-screen.tsx',
];

for (const file of SIGNED_IN_ONLY) {
  test(`${file}: 로그아웃 상태면 로그인 화면으로 돌린다`, () => {
    assert.match(
      read(file),
      /if \(!\w*loading && !isSignedIn\)[\s\S]{0,400}?<Redirect href="\/\(auth\)\/sign-in" \/>/i
    );
  });
}

test('로그인 계정을 고치는 호출을 `await user?.` 로 하지 않는다', () => {
  // 계정이 없으면 아무 일도 안 하고 끝나서, 안 바뀌었는데 「바꿨어요」가 뜬다
  const files = ['app', 'features', 'components'].flatMap((folder) =>
    readdirSync(`${ROOT}${folder}`, { recursive: true, encoding: 'utf8' })
      .filter((file) => file.endsWith('.tsx'))
      .map((file) => `${folder}/${file}`)
  );
  assert.ok(files.length > 100, '화면을 못 찾았다');
  const silent = files.filter((file) => /await user\?\./.test(read(file)));
  assert.deepEqual(silent, []);
});

test('표시 이름 칸에 이메일을 미리 채우지 않는다', () => {
  // 소개만 고쳐 저장해도 함께 저장돼, 로그인 없이 열리는 공개 프로필에 이메일이 드러난다
  const filled = /defaultName=\{([\s\S]*?)\}\n/.exec(
    read('features/account/components/settings-screen.tsx')
  );
  assert.ok(filled, '표시 이름 기본값을 못 찾았다');
  assert.doesNotMatch(filled[1], /email/i);
});

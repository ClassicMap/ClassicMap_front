// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  {
    // 노드에서 도는 운영 스크립트
    files: ['ops/**/*.mjs', 'scripts/**/*.mjs'],
    languageOptions: { globals: { Buffer: 'readonly' } },
  },
  {
    // eslint-config-expo 58 이 켠 React Compiler 규칙. 지금 코드는 컴파일러를 쓰지 않고 이 규칙에 맞춰 짜이지 않아
    // 오류 대신 경고로 둔다(SDK 업그레이드에서 동작을 바꾸지 않으려고). 컴파일러를 켤 때 하나씩 고친다
    rules: {
      'react-hooks/refs': 'warn',
      'react-hooks/set-state-in-effect': 'warn',
      'react-hooks/immutability': 'warn',
      'react-hooks/purity': 'warn',
    },
  },
  {
    ignores: ['dist/*', 'dist-*/*', '.expo/*', 'ios/*', 'android/*', 'public/*', 'assets/*'],
  },
]);

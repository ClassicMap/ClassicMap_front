// node --test 로 lib 의 TypeScript 를 그대로 돌리기 위한 해석 고리.
// `@/…` 별칭을 파일로 풀고, React Native·Clerk 를 끌어오는 모듈(문구 사전·API 클라이언트·AsyncStorage·React Native)은 stubs/ 로 바꾼다.
// Node 22.18+ 의 타입 지우기(type stripping)에 기대므로 테스트 대상은 enum 같은 TS 전용 문법이 없는 .ts 여야 한다.
import { existsSync } from 'node:fs';
import { registerHooks } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const STUBS = {
  '@/lib/i18n': 'scripts/test/stubs/i18n.mjs',
  '@/lib/api/client': 'scripts/test/stubs/api-client.mjs',
  '@react-native-async-storage/async-storage': 'scripts/test/stubs/async-storage.mjs',
  'react-native': 'scripts/test/stubs/react-native.mjs',
};

registerHooks({
  resolve(specifier, context, nextResolve) {
    const stub = STUBS[specifier];
    if (stub) return { url: pathToFileURL(path.join(ROOT, stub)).href, shortCircuit: true };
    if (specifier.startsWith('@/')) {
      const base = path.join(ROOT, specifier.slice(2));
      for (const candidate of [`${base}.ts`, path.join(base, 'index.ts')]) {
        if (existsSync(candidate)) {
          return { url: pathToFileURL(candidate).href, shortCircuit: true };
        }
      }
      throw new Error(`테스트에서 풀 수 없는 모듈: ${specifier} (스텁이 필요하면 STUBS 에 더한다)`);
    }
    return nextResolve(specifier, context);
  },
  // 저장소 package.json 에 "type" 이 없어 .ts 를 CommonJS 로 먼저 읽으려 한다. 모두 ES 모듈로 쓴다
  load(url, context, nextLoad) {
    if (url.endsWith('.ts') && !url.includes('/node_modules/')) {
      return nextLoad(url, { ...context, format: 'module-typescript' });
    }
    return nextLoad(url, context);
  },
});

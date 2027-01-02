/// <reference types="node" />
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

interface Manifest {
  expo: { autolinking: { android: { buildFromSource: string[] } } };
}

const ROOT = new URL('../../', import.meta.url);

// expo-video 를 올리며 패치를 다시 만들 때 이 줄이 빠지면, 이어폰을 뽑아도 스피커로 계속 나온다
test('안드로이드 expo-video 패치가 이어폰 분리 때 멈춤을 켠다', () => {
  const files = readdirSync(new URL('patches/', ROOT));
  const names = files.filter((file) => file.startsWith('expo-video+'));
  assert.equal(names.length, 1);
  const patch = readFileSync(new URL(`patches/${names[0]}`, ROOT), 'utf8');
  assert.match(patch, /^\+\s+setHandleAudioBecomingNoisy\(true\)$/m);
});

test('패치가 빌드에 들어가게 안드로이드 expo-video 를 소스로 짓는다', () => {
  const manifest: Manifest = JSON.parse(readFileSync(new URL('package.json', ROOT), 'utf8'));
  assert.ok(manifest.expo.autolinking.android.buildFromSource.includes('expo-video'));
});

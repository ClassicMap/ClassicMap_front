/// <reference types="node" />
import assert from 'node:assert/strict';
import { test } from 'node:test';

import appConfig from '../../app.config.js';

test('iOS 앱이 한국어와 영어를 지원 언어로 적는다', () => {
  // 빠지면 iOS 가 영어 앱으로 보고, 한국어 아이폰에서도 첫 화면이 영어로 뜬다
  const languages: readonly string[] = appConfig.expo.ios.infoPlist.CFBundleLocalizations;
  assert.deepEqual([...languages].sort(), ['en', 'ko']);
});

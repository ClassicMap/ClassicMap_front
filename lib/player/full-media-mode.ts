import AsyncStorage from '@react-native-async-storage/async-storage';
import { loadAppConfig } from '@/lib/player/app-config';
import { playerLab } from '@/lib/player/player-lab';
import * as React from 'react';

/**
 * 비교 연주를 원본 파일(`media`)로 틀지, 지금처럼 클립으로 틀지(원격 끄기 스위치).
 * - on: `media` 가 있는 연주는 원본 파일로 튼다
 * - off: `media` 를 무시하고 클립으로 튼다(기본)
 *
 * 웹에 올린 `public/app-config.json` 의 `fullMedia` 로 바꾼다. 스토어 앱은 이 스위치가 유일한 되돌리기라
 * 앱 업데이트 없이 끌 수 있어야 한다. 규칙(앱·웹 같다):
 * - 이번 실행의 값은 처음 읽는 순간 굳힌다. 그때 받아 둔 값을 아직 못 읽었으면 off 로 굳힌다.
 *   한 실행 안에서 off 가 on 으로 바뀌지는 않는다
 * - 켜기는 다음 실행부터: 받은 값이 on 이면 저장만 한다
 * - 끄기는 바로: 받은 값이 off 면 저장하고 이번 실행도 off 로 내린다. 이미 원본으로 틀고 있는 곡은
 *   그 곡이 끝날 때까지 둬도 된다(재생 쪽이 정한다)
 */
export type FullMediaMode = 'on' | 'off';

const STORAGE_KEY = 'classicmap.full-media-mode';

/**
 * 시험용 덮어쓰기. 원격 값·저장값을 보지 않고 이 값을 쓴다. 운영 빌드에는 주지 않는다
 * - 빌드할 때 `EXPO_PUBLIC_FULL_MEDIA=on`(또는 off): 로컬 web export·개발 빌드
 * - 개발 빌드(또는 `EXPO_PUBLIC_PLAYER_LAB=1` 빌드) 웹 주소의 `?fullMedia=1`(lib/player/player-lab.ts)
 */
const FORCED: FullMediaMode | null = (() => {
  const value = process.env.EXPO_PUBLIC_FULL_MEDIA;
  if (value === 'on' || value === 'off') return value;
  return playerLab.fullMedia;
})();

/** 받아 둔 값(지난 실행에 저장). 아직 못 읽었으면 null */
let saved: FullMediaMode | null = null;
/** 이번 실행에 굳힌 값. 아직 아무도 읽지 않았으면 null */
let fixed: FullMediaMode | null = null;
const listeners = new Set<() => void>();

function isMode(value: unknown): value is FullMediaMode {
  return value === 'on' || value === 'off';
}

function notify() {
  listeners.forEach((listener) => listener());
}

function turnOff() {
  saved = 'off';
  if (fixed === 'on') fixed = 'off';
  // 굳히기 전이어도 엿본 값(받아 둔 on)이 바뀌니 알린다
  notify();
}

async function refresh() {
  const next = (await loadAppConfig())?.fullMedia;
  if (!isMode(next)) return;
  if (next === 'off') turnOff();
  await AsyncStorage.setItem(STORAGE_KEY, next).catch(() => undefined);
}

let started = false;
function start() {
  if (started) return;
  started = true;
  void AsyncStorage.getItem(STORAGE_KEY)
    .then((value) => {
      // 그새 받은 off 가 있으면 그대로 둔다
      if (saved === null && isMode(value)) {
        saved = value;
        notify();
      }
    })
    .catch(() => undefined)
    .finally(() => void refresh());
}

/** 앱을 켤 때 불러 받아 둔 값을 미리 읽어 둔다(처음 읽는 순간 off 로 굳는 일을 줄인다) */
export function preloadFullMediaMode() {
  start();
}

function current(): FullMediaMode {
  if (FORCED) return FORCED;
  start();
  fixed ??= saved ?? 'off';
  return fixed;
}

/** 이번 실행에서 원본 파일로 틀지. 재생 스토어처럼 훅 밖에서 읽는 곳 */
export function fullMediaEnabled(): boolean {
  return current() === 'on';
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** 이번 실행의 값. 끄기를 받으면 다시 그린다 */
export function useFullMediaMode(): FullMediaMode {
  return React.useSyncExternalStore(subscribe, current, () => 'off');
}

/**
 * 굳히지 않고 엿본 값. 굳힌 값이 있으면 그것, 아니면 받아 둔 값(굳힐 때 쓸 값)이다.
 * 화면에서 스위치를 켰을 때만 보일 것을 가릴 때 쓴다. `useFullMediaMode` 는 처음 읽는 순간 굳혀
 * 앱을 막 켠 화면이 그리다 off 로 굳힐 수 있다
 */
function peek(): boolean {
  if (FORCED) return FORCED === 'on';
  start();
  return (fixed ?? saved) === 'on';
}

/** 이번 실행에 원본 파일로 틀 것 같은지(굳히지 않는다). 받아 둔 값을 읽거나 끄기를 받으면 다시 그린다 */
export function useFullMediaShown(): boolean {
  return React.useSyncExternalStore(subscribe, peek, () => false);
}

/** 시험용: 굳히지 않고 엿본 값 */
export function peekFullMediaForTest(): boolean {
  return peek();
}

/** 시험용: 모듈 상태를 처음으로 되돌린다 */
export function resetFullMediaModeForTest() {
  saved = null;
  fixed = null;
  started = false;
  listeners.clear();
}

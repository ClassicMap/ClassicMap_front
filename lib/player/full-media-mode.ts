import AsyncStorage from '@react-native-async-storage/async-storage';
import { loadAppConfig } from '@/lib/player/app-config';
import * as React from 'react';
import { Platform } from 'react-native';

/**
 * 비교 연주를 원본 파일(`media`)로 틀지, 지금처럼 클립으로 틀지(원격 끄기 스위치).
 * - on: `media` 가 있는 연주는 원본 파일로 튼다
 * - off: `media` 를 무시하고 클립으로 튼다(기본)
 *
 * 웹에 올린 `public/app-config.json` 의 `fullMedia` 로 바꾼다. 스토어 앱은 이 스위치가 유일한 되돌리기라
 * 앱 업데이트 없이 끌 수 있어야 한다. 실행 중에는 바꾸지 않는다(재생 중에 소스가 바뀌지 않게).
 * - 앱: 받아 둔 값을 이번 실행에 쓰고, 새 값은 다음 실행부터 쓴다(`nativeVideo` 와 같다)
 * - 웹: 페이지를 열 때 받은 값을 쓴다. 받기 전과 받지 못했을 때는 off
 */
export type FullMediaMode = 'on' | 'off';

const DEFAULT_MODE: FullMediaMode = 'off';
const STORAGE_KEY = 'classicmap.full-media-mode';

let mode: FullMediaMode | null = null;
const listeners = new Set<() => void>();

function isMode(value: unknown): value is FullMediaMode {
  return value === 'on' || value === 'off';
}

function settle(next: FullMediaMode) {
  if (mode !== null) return;
  mode = next;
  listeners.forEach((listener) => listener());
}

async function refreshSaved() {
  const next = (await loadAppConfig())?.fullMedia;
  if (isMode(next)) await AsyncStorage.setItem(STORAGE_KEY, next).catch(() => undefined);
}

let started = false;
function start() {
  if (started) return;
  started = true;
  if (Platform.OS === 'web') {
    void loadAppConfig().then((config) => {
      const next = config?.fullMedia;
      settle(isMode(next) ? next : DEFAULT_MODE);
    });
    return;
  }
  void AsyncStorage.getItem(STORAGE_KEY)
    .then((saved) => settle(isMode(saved) ? saved : DEFAULT_MODE))
    .catch(() => settle(DEFAULT_MODE))
    .finally(() => void refreshSaved());
}

function subscribe(listener: () => void) {
  start();
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** 이번 실행에서 원본 파일로 틀지. 값을 정하기 전에는 off 로 본다(재생 스토어처럼 훅 밖에서 읽는 곳) */
export function fullMediaEnabled(): boolean {
  start();
  return mode === 'on';
}

/** 이번 실행의 스위치 값. 정하기 전(켠 직후 잠깐)은 null */
export function useFullMediaMode(): FullMediaMode | null {
  return React.useSyncExternalStore(
    subscribe,
    () => mode,
    () => null
  );
}

import AsyncStorage from '@react-native-async-storage/async-storage';
import * as React from 'react';
import { Platform } from 'react-native';

/**
 * 앱 비교 영상을 무엇으로 틀지.
 * - clip: 우리 클립 서버의 mp4 를 expo-video 로 튼다(기본)
 * - youtube: 예전처럼 YouTube 임베드를 루트에 띄운다(되돌리기용)
 *
 * 스토어 심사나 삭제 요청으로 클립을 앱에서 못 쓰게 되면, 앱 업데이트 없이 웹에 올린 설정 파일
 * (`public/app-config.json` 의 `nativeVideo`)만 바꿔 되돌린다. 실행 중에는 바꾸지 않고, 받아 둔 값을
 * 다음 실행부터 쓴다(재생 중에 플레이어가 바뀌지 않게).
 */
export type NativeVideoMode = 'clip' | 'youtube';

const DEFAULT_MODE: NativeVideoMode = 'clip';
const STORAGE_KEY = 'classicmap.native-video-mode';
const CONFIG_URL = 'https://kang1027.com/classicmap/app-config.json';

let mode: NativeVideoMode | null = null;
const listeners = new Set<() => void>();

function isMode(value: unknown): value is NativeVideoMode {
  return value === 'clip' || value === 'youtube';
}

function settle(next: NativeVideoMode) {
  if (mode !== null) return;
  mode = next;
  listeners.forEach((listener) => listener());
}

/** 다음 실행에 쓸 값을 받아 둔다. 실패하면 지금 값을 그대로 둔다 */
async function refreshSaved() {
  try {
    // 앞단 캐시를 건너뛰어 바꾼 값이 바로 닿게 한다
    const response = await fetch(`${CONFIG_URL}?t=${Date.now()}`, { cache: 'no-store' });
    if (!response.ok) return;
    const body: unknown = await response.json();
    const next =
      body && typeof body === 'object' ? (body as { nativeVideo?: unknown }).nativeVideo : null;
    if (isMode(next)) await AsyncStorage.setItem(STORAGE_KEY, next);
  } catch {
    // 오프라인이면 다음 기회에
  }
}

let started = false;
function start() {
  if (started) return;
  started = true;
  // 웹은 늘 클립(<video>)이라 설정을 읽지 않는다
  if (Platform.OS === 'web') {
    settle(DEFAULT_MODE);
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

/** 이번 실행에서 쓸 방식. 저장된 값을 읽기 전(앱을 켠 직후 잠깐)은 null */
export function useNativeVideoMode(): NativeVideoMode | null {
  return React.useSyncExternalStore(
    subscribe,
    () => mode,
    () => null
  );
}

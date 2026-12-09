// 시험용 React Native: 재생 스토어가 쓰는 Platform·AppState 만 둔다. 기본은 네이티브(iOS)로 보고 저장소는 AsyncStorage 스텁을 쓴다.
// 웹으로 볼 시험은 스토어를 읽기 전에 globalThis.__TEST_PLATFORM_OS = 'web' 을 둔다
const OS = globalThis.__TEST_PLATFORM_OS ?? 'ios';
export const Platform = {
  OS,
  select(options) {
    return (OS === 'web' ? options.web : (options.ios ?? options.native)) ?? options.default;
  },
};

// 시험이 앱 상태 바뀜을 흉내 낼 수 있게 구독을 모아 둔다: currentState 를 바꾸고 __emit(next) 를 부른다
const appStateListeners = new Set();
export const AppState = {
  currentState: 'active',
  addEventListener(type, listener) {
    if (type !== 'change') return { remove() {} };
    appStateListeners.add(listener);
    return { remove: () => appStateListeners.delete(listener) };
  },
  __emit(next) {
    AppState.currentState = next;
    for (const listener of appStateListeners) listener(next);
  },
};

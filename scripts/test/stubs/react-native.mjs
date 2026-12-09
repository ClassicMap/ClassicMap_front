// 시험용 React Native: 재생 스토어가 쓰는 Platform·AppState 만 둔다. 네이티브(iOS)로 보고 저장소는 AsyncStorage 스텁을 쓴다
export const Platform = {
  OS: 'ios',
  select(options) {
    return options.ios ?? options.native ?? options.default;
  },
};

export const AppState = {
  currentState: 'active',
  addEventListener() {
    return { remove() {} };
  },
};

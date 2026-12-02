import { ScrollView as RNScrollView } from 'react-native';

/** 웹은 브라우저 스크롤 그대로 둔다. 앱 기본값은 scroll-view.tsx */
export const ScrollView = RNScrollView;
// eslint-disable-next-line @typescript-eslint/no-redeclare -- 컴포넌트와 ref 타입을 RN 처럼 같은 이름으로 낸다
export type ScrollView = RNScrollView;

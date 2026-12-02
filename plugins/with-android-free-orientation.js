/**
 * 안드로이드만 화면 방향 고정을 푼다. iOS 는 그대로 세로 고정(`orientation: 'portrait'`)이다.
 *
 * Android 16 부터 큰 화면(태블릿·폴더블, 폭 600dp 이상)에서는 앱의 방향 고정을 시스템이 무시한다.
 * Play 콘솔도 MainActivity 의 screenOrientation 을 빼라고 권한다. 그래서 폰도 가로로 돌 수 있게 두고,
 * 접거나 창 크기가 바뀔 때 액티비티를 다시 만들지 않게(재생이 끊기지 않게) configChanges 를 넓힌다.
 */
const { AndroidConfig, withAndroidManifest } = require('expo/config-plugins');

const EXTRA_CONFIG_CHANGES = ['orientation', 'screenSize', 'smallestScreenSize', 'screenLayout'];

module.exports = function withAndroidFreeOrientation(config) {
  return withAndroidManifest(config, (next) => {
    const activity = AndroidConfig.Manifest.getMainActivityOrThrow(next.modResults);
    delete activity.$['android:screenOrientation'];
    const current = (activity.$['android:configChanges'] ?? '').split('|').filter(Boolean);
    const merged = [...current, ...EXTRA_CONFIG_CHANGES.filter((item) => !current.includes(item))];
    activity.$['android:configChanges'] = merged.join('|');
    return next;
  });
};

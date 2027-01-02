import 'dotenv/config';

export default {
  expo: {
    name: '클래식맵',
    slug: 'ClassicMap_front',
    version: '1.4.2',
    orientation: 'portrait',
    icon: './assets/images/icon.png',
    scheme: 'classicmap-front',
    userInterfaceStyle: 'automatic',
    assetBundlePatterns: ['**/*'],
    ios: {
      supportsTablet: true,
      bundleIdentifier: 'com.kang1027.classicmap',
      buildNumber: '1',
      infoPlist: {
        // iOS 는 앱이 지원한다고 적은 언어 안에서만 기기 언어를 알려 준다.
        // 안 적으면 영어 앱으로 봐서, 한국어 아이폰도 en-KR 로 읽혀 영어 화면이 뜬다(lib/i18n detectLocale)
        CFBundleLocalizations: ['ko', 'en'],
        ITSAppUsesNonExemptEncryption: false,
        NSAppTransportSecurity: {
          NSAllowsArbitraryLoads: true,
        },
      },
    },
    android: {
      adaptiveIcon: {
        foregroundImage: './assets/images/adaptive-icon.png',
        backgroundColor: '#ffffff',
      },
      package: 'com.kang1027.classicmap',
      usesCleartextTraffic: true,
      permissions: [],
    },
    web: {
      bundler: 'metro',
      output: 'static',
      favicon: './assets/images/icon.png',
    },
    plugins: [
      // 웹은 SDK 57 처럼 한 번들로 미리 그린다(SDK 58 기본인 라우트별 비동기 번들은 정적 HTML 에 본문이 빠진다)
      ['expo-router', { asyncRoutes: { web: false } }],
      // SDK 58 부터 최상위 splash 를 읽지 않는다(플러그인으로 옮김). SDK 54 prebuild 와 같은 모양으로 둔다:
      // iOS 는 전체 화면 그림(414×736 안에 contain), 안드로이드는 200dp
      [
        'expo-splash-screen',
        {
          image: './assets/images/splash.png',
          resizeMode: 'contain',
          backgroundColor: '#ffffff',
          imageWidth: 200,
          enableFullScreenImage_legacy: true,
        },
      ],
      'expo-secure-store',
      'expo-web-browser',
      ['expo-image-picker', { cameraPermission: false, microphonePermission: false }],
      [
        'expo-build-properties',
        {
          // Play 가 DEX 난독화 비율이 기준(25%) 미만이라고 경고해서 릴리스 빌드에 R8 을 켠다
          android: {
            enableMinifyInReleaseBuilds: true,
            enableShrinkResourcesInReleaseBuilds: true,
          },
        },
      ],
      // 화면을 끄거나 앱을 내려도 듣던 연주를 잇는다(iOS 백그라운드 오디오, 안드로이드 미디어 재생 서비스)
      ['expo-video', { supportsBackgroundPlayback: true }],
      './plugins/with-android-free-orientation',
    ],
    experiments: {
      baseUrl: '/classicmap',
      typedRoutes: true,
    },
    extra: {
      router: {},
      eas: {
        projectId: '0a9c2f70-6f6f-4729-a934-d10b39d89833',
      },
      // 환경 변수를 명시적으로 extra에 포함
      clerkPublishableKey: process.env.EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY,
      apiUrl: process.env.EXPO_PUBLIC_API_URL,
    },
  },
};

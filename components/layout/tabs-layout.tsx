import { Tabs } from 'expo-router';
import { BookmarkIcon, CompassIcon, HomeIcon } from 'lucide-react-native';
import { useChromeHeaderOptions } from '@/components/layout/chrome-header';
import { Icon } from '@/components/ui/icon';
import { CompareIcon, TicketIcon } from '@/components/shared/icons';
import { THEME } from '@/lib/theme';
import { t, useLocale } from '@/lib/i18n';
import { useColorScheme } from 'nativewind';
import { BlurView } from 'expo-blur';
import { Platform, StyleSheet, Text } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { sideInsetScreenLayout } from '@/components/layout/side-inset-layout';
import { useShortWindow } from '@/hooks/use-app-window';
import { TAB_CHROME_TRANSLUCENT } from '@/hooks/use-tab-chrome';
import { APP_TAB_BAR, bottomTabPadding } from '@/lib/layout/app-tab-bar';
import { runRouteTransition } from '@/lib/navigation/view-transition';
import { haptics } from '@/lib/haptics';

/**
 * 모바일 탭 구성: 홈 · 둘러보기 · 비교 · 공연 · 레퍼토리.
 * 아티스트·타임라인·앨범은 탭이 아니라 루트 스택 화면이다(app/artists.tsx …). 둘러보기·상단 메뉴에서 들어간다.
 */
export function TabsLayout({ hideChrome = false }: { hideChrome?: boolean }) {
  useLocale();
  const { colorScheme } = useColorScheme();
  const scheme = colorScheme === 'dark' ? 'dark' : 'light';
  const colors = THEME[scheme];
  const insets = useSafeAreaInsets();
  const bottomPadding = bottomTabPadding(insets.bottom);
  // 가로로 눕힌 폰은 높이가 낮아 아래 탭바 대신 왼쪽 레일을 둔다(안드로이드만, lib/layout/app-tab-bar.ts)
  const rail = useShortWindow();
  const translucent = TAB_CHROME_TRANSLUCENT;
  const blurTint = scheme === 'dark' ? 'systemChromeMaterialDark' : 'systemChromeMaterialLight';
  const header = useChromeHeaderOptions();

  return (
    <Tabs
      // 앱: 가려진 탭은 React Activity 로 숨긴다(SDK 58 에서 freezeOnBlur 를 대신한다). 화면 상태와 스크롤은
      // 남지만 effect 는 정리됐다가 다시 보일 때 다시 돈다. 플레이어·재생 바는 탭 밖(루트)에 있어 영향이 없다
      activityEnabled={Platform.OS !== 'web'}
      // 가로 폰의 좌우 안전 영역(컷아웃·3버튼 내비). 레일이 왼쪽 안전 영역을 맡는다
      screenLayout={sideInsetScreenLayout({ skipLeft: rail })}
      // 데스크톱 웹은 셸(SideNav·TopBar)이 크롬을 맡으므로 탭바·헤더를 숨긴다.
      tabBar={hideChrome ? () => null : undefined}
      // 모바일 웹: 탭바 이동은 expo-router 를 거치지 않으므로 여기서 화면 전환으로 감싼다.
      // 앱: 탭을 누를 때마다 가벼운 손끝 신호를 준다(보고 있는 탭을 다시 누르면 맨 위로 간다)
      screenListeners={
        Platform.OS === 'web'
          ? ({ navigation, route }) => ({
              tabPress: (event) => {
                if (navigation.isFocused()) return;
                event.preventDefault();
                runRouteTransition(() => navigation.navigate(route.name, route.params));
              },
            })
          : () => ({
              tabPress: () => haptics.select(),
            })
      }
      screenOptions={{
        ...header,
        headerShown: !hideChrome,
        sceneStyle: hideChrome ? { backgroundColor: 'transparent' } : undefined,
        tabBarActiveTintColor: colors.foreground,
        tabBarInactiveTintColor: colors.foregroundSubtle,
        // 레일이 왼쪽 안전 영역을 맡으니 머리는 다시 비우지 않는다
        headerLeftContainerStyle: rail ? { marginStart: 0 } : undefined,
        tabBarPosition: rail ? 'left' : 'bottom',
        tabBarVariant: rail ? 'material' : 'uikit',
        // 레일은 아이콘 아래 글자(머티리얼 내비게이션 레일). 아래 탭바는 라이브러리 기본(넓으면 옆 글자)
        tabBarLabelPosition: rail ? 'below-icon' : undefined,
        // 레일은 스크롤되지 않는다. 칸 사이 기본 여백(12dp)이면 높이 360dp 폰에서 마지막 탭이 잘려서 없앤다
        tabBarItemStyle: rail ? { marginVertical: 0 } : undefined,
        // 레일 글자는 기기 글자 크기를 따르되 상한을 둔다. 그대로 키우면 좁은 칸에서 'Repertoire' 가 잘렸다
        tabBarLabel: rail
          ? ({ color, children }) => (
              <Text
                numberOfLines={1}
                maxFontSizeMultiplier={APP_TAB_BAR.railLabelMaxScale}
                style={[styles.railLabel, { color }]}>
                {children}
              </Text>
            )
          : undefined,
        // iOS 26: 탭바를 콘텐츠 위에 띄우고 뒤를 흐린다. 안드로이드·웹은 불투명 + 윗선 (설계 5.4)
        tabBarStyle: rail
          ? {
              backgroundColor: colors.surface1,
              borderColor: colors.border,
              elevation: 0,
              width: APP_TAB_BAR.railWidth + insets.left,
              paddingStart: insets.left,
              paddingEnd: 0,
            }
          : {
              backgroundColor: translucent ? 'transparent' : colors.surface1,
              borderTopColor: colors.border,
              borderTopWidth: StyleSheet.hairlineWidth,
              elevation: 0,
              paddingTop: 8,
              paddingBottom: bottomPadding,
              height: APP_TAB_BAR.height + bottomPadding,
              ...(translucent ? { position: 'absolute' as const } : null),
            },
        tabBarBackground: translucent
          ? () => <BlurView tint={blurTint} intensity={80} style={StyleSheet.absoluteFill} />
          : undefined,
      }}>
      <Tabs.Screen
        name="home"
        options={{
          title: t('홈'),
          tabBarIcon: ({ color }) => <Icon as={HomeIcon} color={color} size={24} />,
        }}
      />
      <Tabs.Screen
        name="search"
        options={{
          // 탭바 5칸을 지키려고 검색 탭이 아티스트·시대·앨범 입구를 겸한다 (기획 C)
          title: t('둘러보기'),
          tabBarIcon: ({ color }) => <Icon as={CompassIcon} color={color} size={24} />,
        }}
      />
      <Tabs.Screen
        name="compare"
        options={{
          title: t('비교'),
          tabBarIcon: ({ color }) => <CompareIcon color={color} size={24} />,
        }}
      />
      <Tabs.Screen
        name="concerts"
        options={{
          title: t('공연'),
          tabBarIcon: ({ color }) => <TicketIcon color={color} size={24} />,
        }}
      />
      <Tabs.Screen
        name="library"
        options={{
          title: t('레퍼토리'),
          tabBarIcon: ({ color }) => <Icon as={BookmarkIcon} color={color} size={24} />,
        }}
      />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  // 라이브러리 아이콘 아래 글자(labelBeneath)와 같은 크기·굵기
  railLabel: { fontSize: 10, fontWeight: '500', textAlign: 'center' },
});

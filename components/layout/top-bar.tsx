import { BrandLogo } from '@/components/shared/brand-logo';
import {
  type ClassicIconProps,
  CompareIcon,
  PerformerKindIcon,
  TicketIcon,
} from '@/components/shared/icons';
import { Icon } from '@/components/ui/icon';
import { Kbd, modKeyLabel } from '@/components/ui/kbd';
import { Text } from '@/components/ui/text';
import { UserMenu } from '@/features/auth/components/user-menu';
import { useCommandPalette } from '@/features/search/components/command-palette-context';
import { msg, t, useLocale } from '@/lib/i18n';
import { SHELL } from '@/lib/layout/shell-layout';
import { createPrefetchHandlers, type PrefetchTarget } from '@/lib/navigation/prefetch';
import { cn } from '@/lib/utils';
import { useQueryClient } from '@tanstack/react-query';
import { type Href, Link, usePathname } from 'expo-router';
import { DiscIcon, HomeIcon, MoonStarIcon, SearchIcon, SunIcon } from 'lucide-react-native';
import { useColorScheme } from 'nativewind';
import * as React from 'react';
import { Pressable, View } from 'react-native';

interface NavItem {
  label: string;
  href: Href;
  /** 이 경로들 중 하나로 시작하면 활성 */
  match: readonly string[];
  /** 호버하면 미리 받을 첫 화면 데이터 */
  prefetch?: PrefetchTarget;
  renderIcon: (props: ClassicIconProps) => React.ReactNode;
}

const NAV_ITEMS: NavItem[] = [
  {
    label: msg('홈'),
    href: '/home',
    match: ['/home'],
    renderIcon: (p) => <Icon as={HomeIcon} {...p} />,
  },
  {
    label: msg('비교'),
    href: '/compare',
    match: ['/compare'],
    prefetch: { kind: 'compare-catalog' },
    renderIcon: (p) => <CompareIcon {...p} />,
  },
  {
    label: msg('아티스트'),
    href: '/artists',
    match: ['/artists', '/timeline', '/composer', '/artist/'],
    renderIcon: (p) => <PerformerKindIcon {...p} />,
  },
  {
    label: msg('앨범'),
    href: '/albums',
    match: ['/albums'],
    renderIcon: (p) => <Icon as={DiscIcon} {...p} />,
  },
  {
    label: msg('공연'),
    href: '/concerts',
    match: ['/concert'],
    renderIcon: (p) => <TicketIcon {...p} />,
  },
];

function RoundButton({
  label,
  onPress,
  children,
}: {
  label: string;
  onPress: () => void;
  children: React.ReactNode;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      className="size-9 items-center justify-center rounded-full hover:bg-surface-2">
      {children}
    </Pressable>
  );
}

function NavLink({ item, active }: { item: NavItem; active: boolean }) {
  const queryClient = useQueryClient();
  const label = t(item.label);
  const handlers = active ? undefined : createPrefetchHandlers(queryClient, item.prefetch ?? null);
  return (
    <Link href={item.href} asChild>
      <Pressable
        {...handlers}
        accessibilityRole="link"
        accessibilityLabel={label}
        aria-current={active ? 'page' : undefined}
        className={cn(
          'h-9 flex-row items-center gap-2 rounded-md px-3 transition-colors duration-instant',
          active ? 'bg-surface-2' : 'hover:bg-surface-2/60'
        )}>
        {item.renderIcon({
          size: 18,
          className: active ? 'text-foreground' : 'text-foreground-muted',
        })}
        <Text
          numberOfLines={1}
          className={cn(
            'text-[13.5px] font-semibold',
            active ? 'text-foreground' : 'text-foreground-muted'
          )}>
          {label}
        </Text>
      </Pressable>
    </Link>
  );
}

/**
 * 넓은 웹 창의 상단 메뉴. 셸 맨 위, 본문 패널 바깥 배경 위에 화면 폭 전체로 깔린다.
 * 로고 · 주 메뉴 · 검색 · 언어 · 테마 · 계정 순서다(레퍼토리는 마이페이지로 옮겼다)
 */
export function TopBar() {
  useLocale();
  const pathname = usePathname();
  const { setOpen } = useCommandPalette();
  const { colorScheme, toggleColorScheme } = useColorScheme();
  const { locale, setLocale } = useLocale();

  return (
    <View
      role="banner"
      className="shrink-0 flex-row items-center gap-6 px-3"
      style={{ height: SHELL.topBarHeight }}>
      <Link href="/home" asChild>
        <Pressable
          accessibilityRole="link"
          accessibilityLabel={t('홈으로')}
          className="shrink-0 flex-row items-center gap-2.5">
          <BrandLogo size={28} />
          <Text className="text-[15px] font-bold tracking-tight">ClassicMap</Text>
        </Pressable>
      </Link>

      <View role="navigation" aria-label={t('주 메뉴')} className="flex-row items-center gap-1">
        {NAV_ITEMS.map((item) => (
          <NavLink
            key={item.label}
            item={item}
            active={item.match.some((prefix) => pathname.startsWith(prefix))}
          />
        ))}
      </View>

      <View
        className="flex-row items-center justify-end gap-1.5"
        style={{ flexGrow: 1, flexShrink: 1, flexBasis: 0, minWidth: 0 }}>
        <Pressable
          accessibilityRole="search"
          accessibilityLabel={t('검색 열기')}
          onPress={() => setOpen(true)}
          className="mr-2 h-10 flex-row items-center gap-2.5 rounded-full border border-transparent bg-surface-2 px-4 transition-colors duration-instant hover:border-border-strong"
          style={{ flexGrow: 1, flexShrink: 1, flexBasis: 0, minWidth: 140, maxWidth: 320 }}>
          <Icon as={SearchIcon} size={16} className="text-foreground-subtle" />
          <Text numberOfLines={1} className="flex-1 text-body-sm text-foreground-subtle">
            {t('작곡가, 연주자, 작품 검색')}
          </Text>
          <Kbd>{`${modKeyLabel()}K`}</Kbd>
        </Pressable>
        {/* 로그인하지 않아도 언어를 바꿀 수 있게. 바꿀 언어의 이름을 보인다 */}
        <RoundButton
          label={locale === 'ko' ? t('영어로 보기') : t('한국어로 보기')}
          onPress={() => setLocale(locale === 'ko' ? 'en' : 'ko')}>
          <Text className="text-[11px] font-semibold text-foreground-muted">
            {locale === 'ko' ? 'EN' : '한'}
          </Text>
        </RoundButton>
        <RoundButton
          label={colorScheme === 'dark' ? t('라이트 모드로 전환') : t('다크 모드로 전환')}
          onPress={toggleColorScheme}>
          <Icon
            as={colorScheme === 'dark' ? SunIcon : MoonStarIcon}
            size={16}
            className="text-foreground-muted"
          />
        </RoundButton>
        <UserMenu />
      </View>
    </View>
  );
}

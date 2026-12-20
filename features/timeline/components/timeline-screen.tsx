import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Icon } from '@/components/ui/icon';
import { ScrollView } from '@/components/ui/scroll-view';
import { Skeleton } from '@/components/ui/skeleton';
import { Text } from '@/components/ui/text';
import { ComposerFormModal } from '@/features/admin/components/composer-form-modal';
import {
  AgeBadge,
  ageLabel,
  PhoneLifeRow,
  WIDE_ROW_HEIGHT,
  WideLifeRow,
} from '@/features/timeline/components/life-rows';
import {
  RULER_HEIGHT,
  RULER_TICK_BOTTOM,
  YearRuler,
} from '@/features/timeline/components/year-ruler';
import {
  CENTURIES,
  centuryForRange,
  centuryWindow,
  clampYear,
  composersInCentury,
  lifeAt,
  type CenturyWindow,
} from '@/features/timeline/lib/century-window';
import { useAuth } from '@/hooks/use-auth';
import { useBreakpoint } from '@/hooks/use-breakpoint';
import { useTabScrollInsets } from '@/hooks/use-tab-chrome';
import { PERIODS } from '@/lib/data/periods';
import { getEraForeground } from '@/lib/design/era-palette';
import type { ColorScheme } from '@/lib/design/tokens';
import { msg, t, useLocale } from '@/lib/i18n';
import { useAllComposers } from '@/lib/query/hooks/use-composers';
import { YearWorks } from '@/features/timeline/components/year-works';
import { cn } from '@/lib/utils';
import type { Composer } from '@/types/models';
import { type Href, useLocalSearchParams, useRouter } from 'expo-router';
import { AlertCircleIcon, PlusIcon, UsersIcon } from 'lucide-react-native';
import { useColorScheme } from 'nativewind';
import * as React from 'react';
import { type LayoutChangeEvent, Pressable, View } from 'react-native';

const CENTURY_LABELS: Record<number, string> = {
  1600: msg('17세기'),
  1700: msg('18세기'),
  1800: msg('19세기'),
  1900: msg('20세기'),
  2000: msg('21세기'),
};

const STEPS = [
  { delta: -10, label: '−10', a11y: msg('10년 전') },
  { delta: -1, label: '−1', a11y: msg('1년 전') },
  { delta: 1, label: '+1', a11y: msg('1년 뒤') },
  { delta: 10, label: '+10', a11y: msg('10년 뒤') },
] as const;

const DEFAULT_CENTURY = 1800;

/** 타임라인에 올리는 작곡가: 대표(S)·주요(A). 연도를 모르는 사람은 뺀다 */
function isListed(composer: Composer): boolean {
  return (
    (composer.tier === 'S' || composer.tier === 'A') &&
    Number.isFinite(composer.birthYear) &&
    composer.birthYear > 0
  );
}

/** 홈·아티스트에서 시대를 골라 들어오면(?era=romantic) 그 시대 한가운데가 든 세기를 연다 */
function centuryForEraParam(eraId: string | undefined): number | null {
  const era = PERIODS.find((item) => item.id === eraId);
  return era ? centuryForRange(era.startYear, era.endYear) : null;
}

export function TimelineScreen() {
  useLocale();
  const scrollInsets = useTabScrollInsets();
  const router = useRouter();
  const { era: eraParam } = useLocalSearchParams<{ era?: string }>();
  const { canEdit } = useAuth();
  const { layout } = useBreakpoint();
  const wide = layout === 'desktop' || layout === 'wide';
  const { colorScheme } = useColorScheme();
  const scheme: ColorScheme = colorScheme === 'dark' ? 'dark' : 'light';
  const currentYear = new Date().getFullYear();

  const [century, setCentury] = React.useState(
    () => centuryForEraParam(eraParam) ?? DEFAULT_CENTURY
  );
  // 세기마다 고른 해를 따로 기억한다. 탭을 오가도 그 세기에서 보던 해로 돌아온다
  const [years, setYears] = React.useState<Readonly<Record<number, number>>>({});
  const [chartWidth, setChartWidth] = React.useState(0);
  const [showForm, setShowForm] = React.useState(false);

  // 이미 열린 타임라인에 다른 시대로 다시 들어오면 그 세기로 옮긴다
  const [appliedEra, setAppliedEra] = React.useState(eraParam);
  if (eraParam !== appliedEra) {
    setAppliedEra(eraParam);
    const next = centuryForEraParam(eraParam);
    if (next !== null) setCentury(next);
  }

  const composersQuery = useAllComposers();
  const listed = React.useMemo(
    () => (composersQuery.data ?? []).filter(isListed),
    [composersQuery.data]
  );
  const composerById = React.useMemo(
    () => new Map(listed.map((composer) => [composer.id, composer] as const)),
    [listed]
  );
  const window = React.useMemo(() => centuryWindow(century, currentYear), [century, currentYear]);
  const year = clampYear(window, years[century] ?? window.defaultYear);
  const rows = React.useMemo(
    () => composersInCentury(listed, window, currentYear),
    [listed, window, currentYear]
  );
  const lives = rows.map((composer) => lifeAt(composer, year, currentYear));
  const aliveCount = lives.filter((life) => life.alive).length;

  const setYear = React.useCallback(
    (next: number) => setYears((previous) => ({ ...previous, [century]: clampYear(window, next) })),
    [century, window]
  );
  const openComposer = React.useCallback(
    (id: number) => router.push(`/composer/${id}` as Href),
    [router]
  );

  const eraNames = React.useMemo(() => {
    const present = new Set<string>(rows.map((composer) => composer.period));
    return PERIODS.filter((era) => present.has(era.name)).map((era) => era.name);
  }, [rows]);

  const x = (value: number) => ((value - window.from) * chartWidth) / (window.to - window.from);

  const tabs = (
    <View
      accessibilityRole="tablist"
      className={cn('flex-row', wide ? 'gap-7' : 'gap-5 border-b border-border')}>
      {CENTURIES.map((item) => {
        const selected = item === century;
        return (
          <Pressable
            key={item}
            accessibilityRole="tab"
            aria-selected={selected}
            onPress={() => setCentury(item)}
            className={cn(
              '-mb-px h-11 min-w-11 items-center justify-center border-b-2',
              selected ? 'border-foreground' : 'border-transparent'
            )}>
            <Text
              className={cn(
                'text-body',
                selected ? 'font-semibold text-foreground' : 'font-medium text-foreground-muted'
              )}>
              {t(CENTURY_LABELS[item])}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );

  const legend = (
    <View className={cn('flex-row flex-wrap items-center', wide ? 'gap-x-4' : 'gap-x-3 gap-y-1')}>
      {eraNames.map((name) => (
        <View key={name} className="flex-row items-center gap-1.5">
          <View
            className={cn('rounded-full', wide ? 'size-2.5' : 'size-2')}
            style={{ backgroundColor: getEraForeground(name, scheme) }}
          />
          <Text className={cn('text-foreground-muted', wide ? 'text-[12.5px]' : 'text-caption')}>
            {t(name)}
          </Text>
        </View>
      ))}
    </View>
  );

  const addButton = canEdit ? (
    <Button variant="outline" size="sm" onPress={() => setShowForm(true)}>
      <Icon as={PlusIcon} size={14} className="text-foreground" />
      <Text>{t('작곡가 추가')}</Text>
    </Button>
  ) : null;

  const stepButtons = (
    <View className={cn('flex-row gap-1.5', !wide && 'mt-3.5')}>
      {STEPS.map((step) => {
        const target = clampYear(window, year + step.delta);
        const disabled = target === year;
        return (
          <Pressable
            key={step.delta}
            accessibilityRole="button"
            accessibilityLabel={t(step.a11y)}
            accessibilityState={{ disabled }}
            disabled={disabled}
            onPress={() => setYear(target)}
            className={cn(
              'items-center justify-center rounded-full bg-surface-2 web:hover:bg-surface-3',
              wide ? 'h-9 min-w-11 px-3' : 'h-11 flex-1',
              disabled && 'opacity-40'
            )}>
            <Text
              className={cn(
                'font-semibold tabular-nums text-foreground',
                wide ? 'text-label' : 'text-body-sm'
              )}>
              {step.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );

  const yearHeader = (
    <View className="flex-row items-baseline gap-3">
      <Text
        accessibilityLiveRegion="polite"
        className={cn(
          'font-bold tabular-nums text-foreground',
          wide
            ? 'text-[64px] leading-[64px] tracking-[-2px]'
            : 'text-[52px] leading-[56px] tracking-[-1.6px]'
        )}>
        {year}
      </Text>
      <Text className={cn('text-foreground-muted', wide ? 'text-body' : 'text-body-sm')}>
        {t('timeline::{count}명', { count: aliveCount })}
      </Text>
    </View>
  );

  const chart = composersQuery.isLoading ? (
    <ChartSkeleton wide={wide} />
  ) : composersQuery.isError ? (
    <EmptyState
      icon={AlertCircleIcon}
      tone="error"
      title={t('작곡가를 불러오지 못했습니다')}
      description={t('연결이 잠시 끊겼을 수 있습니다. 다시 시도해 주세요.')}
      action={{ label: t('다시 시도'), onPress: () => composersQuery.refetch() }}
    />
  ) : rows.length === 0 ? (
    <EmptyState
      icon={UsersIcon}
      title={t('이 세기에 보여 줄 작곡가가 아직 없습니다')}
      description={t('다른 세기를 골라 주세요.')}
      action={{ label: t('19세기 보기'), onPress: () => setCentury(DEFAULT_CENTURY) }}
    />
  ) : chartWidth > 0 ? (
    <>
      <YearRuler window={window} width={chartWidth} year={year} onYearChange={setYear} />
      {wide ? (
        <WideRows
          rows={rows}
          lives={lives}
          window={window}
          width={chartWidth}
          currentYear={currentYear}
          markerX={x(year)}
          scheme={scheme}
          onOpen={openComposer}
        />
      ) : (
        <View className="mt-1.5">
          {rows.map((composer, index) => (
            <PhoneLifeRow
              key={composer.id}
              composer={composer}
              window={window}
              width={chartWidth}
              currentYear={currentYear}
              life={lives[index]}
              scheme={scheme}
              markerX={x(year)}
              onOpen={openComposer}
            />
          ))}
        </View>
      )}
    </>
  ) : null;

  return (
    <View className="flex-1 bg-background web:bg-surface-1">
      <ScrollView
        {...scrollInsets}
        contentContainerClassName={cn('pb-40', wide ? 'px-10 pt-7' : 'px-5 pt-3')}>
        <Text
          role="heading"
          className={cn(
            'font-bold text-foreground',
            wide
              ? 'text-[34px] leading-10 tracking-[-0.8px]'
              : 'text-[28px] leading-[34px] tracking-[-0.6px]'
          )}>
          {t('타임라인')}
        </Text>
        <Text
          className={cn('text-foreground-muted', wide ? 'mt-2 text-body' : 'mt-1.5 text-body-sm')}>
          {t('막대 하나가 작곡가 한 명의 생애입니다.')}
        </Text>

        {wide ? (
          <View className="mt-6 flex-row items-end justify-between gap-6 border-b border-border">
            {tabs}
            <View className="mb-3 flex-row items-center gap-4">
              {legend}
              {addButton}
            </View>
          </View>
        ) : (
          <>
            <View className="mt-5">{tabs}</View>
            <View className="mt-3 flex-row flex-wrap items-center justify-between gap-3">
              {legend}
              {addButton}
            </View>
          </>
        )}

        {wide ? (
          <View className="mt-7 flex-row items-end justify-between gap-6">
            {yearHeader}
            {stepButtons}
          </View>
        ) : (
          <View className="mt-5">
            {yearHeader}
            {stepButtons}
          </View>
        )}

        <YearWorks
          year={year}
          composers={composerById}
          wide={wide}
          className={wide ? 'mt-4' : 'mt-3'}
        />

        <View
          className={wide ? 'mt-5' : 'mt-3.5'}
          onLayout={(event: LayoutChangeEvent) =>
            setChartWidth(Math.floor(event.nativeEvent.layout.width))
          }>
          {chart}
        </View>
      </ScrollView>

      <ComposerFormModal
        visible={showForm}
        onClose={() => setShowForm(false)}
        onSuccess={() => {
          setShowForm(false);
          void composersQuery.refetch();
        }}
      />
    </View>
  );
}

/** 넓은 화면 줄 목록 + 고른 해의 세로선·나이 배지 한 겹 */
function WideRows({
  rows,
  lives,
  window,
  width,
  currentYear,
  markerX,
  scheme,
  onOpen,
}: {
  rows: readonly Composer[];
  lives: readonly ReturnType<typeof lifeAt>[];
  window: CenturyWindow;
  width: number;
  currentYear: number;
  markerX: number;
  scheme: ColorScheme;
  onOpen: (id: number) => void;
}) {
  return (
    <View className="relative">
      {rows.map((composer, index) => (
        <WideLifeRow
          key={composer.id}
          composer={composer}
          window={window}
          width={width}
          currentYear={currentYear}
          alive={lives[index].alive}
          scheme={scheme}
          onOpen={onOpen}
        />
      ))}
      <View pointerEvents="none" className="absolute inset-0">
        <View
          className="absolute bottom-0 w-0.5 bg-foreground opacity-85"
          style={{ left: markerX - 1, top: -(RULER_HEIGHT - RULER_TICK_BOTTOM) + 6 }}
        />
        {lives.map((life, index) =>
          life.alive ? (
            <View
              key={rows[index].id}
              className="absolute w-32 items-center"
              style={{ left: markerX - 64, top: index * WIDE_ROW_HEIGHT + 9 }}>
              <AgeBadge label={ageLabel(life)} />
            </View>
          ) : null
        )}
      </View>
    </View>
  );
}

function ChartSkeleton({ wide }: { wide: boolean }) {
  return (
    <View className="gap-3">
      <Skeleton className="h-8 w-full rounded-md" />
      {Array.from({ length: 10 }, (_, index) => (
        <View
          key={index}
          style={{ marginLeft: `${(index * 7) % 50}%`, width: `${30 + ((index * 13) % 40)}%` }}>
          <Skeleton className={cn('rounded-full', wide ? 'h-8' : 'h-10')} />
        </View>
      ))}
    </View>
  );
}

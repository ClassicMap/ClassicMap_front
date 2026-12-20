import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { NotationGlyph } from '@/features/compare/components/notation-glyph';
import type { RepeatPasses, SecRange } from '@/features/compare/lib/repeat-timeline';
import { clipClock } from '@/lib/data/comparison';
import { THEME } from '@/lib/theme';
import { t, useLocale } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { InfoIcon } from 'lucide-react-native';
import { useColorScheme } from 'nativewind';
import * as React from 'react';
import { Platform, Pressable, View } from 'react-native';

/**
 * 전곡 1:1 동시 재생에서 한쪽만 반복할 때 재생바 위 표시.
 * - 반복 없는 쪽: 늘인 바에 끼운 구간(반복 맞춤)을 진한 띠로, 양 끝에 도돌이표 ‖: :‖
 * - 반복하는 쪽: 첫째 판 시작·끝에 도돌이표, 상대가 되감아 같이 듣는 둘째 판을 옅은 띠로
 * 웹은 띠·도돌이표에 마우스를 올리면 설명이 뜬다. 앱(터치)은 바 아래 한 줄의 ⓘ 를 눌러 펼친다
 */

/** 오선 한 칸(px). 도돌이표 높이는 네 칸이라 16px, 바 위로 살짝 튀어나온다 */
const SIGN_SPACE = 4;
const SIGN_HEIGHT = SIGN_SPACE * 4;
/** Bravura repeatLeft·repeatRight 의 폭(오선 칸) */
const SIGN_WIDTH = SIGN_SPACE * 1.46;
/** 도돌이표 밑을 바 아래로 이만큼 내린다 */
const SIGN_DROP = 3;
/** 깔리는 줄의 높이(px). 띠·도돌이표는 이 줄을 기준으로 놓는다 */
const TRACK_HEIGHT = 4;

export const skippedRepeatText = () =>
  t('이 연주는 반복을 건너뛰었습니다. 상대 연주에 맞춰 같은 부분을 한 번 더 들려줍니다');
/** 음량 곡선처럼 두 연주를 한 판에 그릴 때: 어느 연주가 반복을 건너뛰었는지 이름을 붙인다 */
export const skippedRepeatOf = (name: string) =>
  t('{name} 연주는 반복을 건너뛰었습니다. 상대 연주에 맞춰 같은 부분을 한 번 더 들려줍니다', {
    name,
  });
export const takenRepeatText = () => t('이 연주는 악보대로 이 부분을 한 번 더 반복합니다');

const percent = (value: number) => `${Math.max(0, Math.min(1, value)) * 100}%`;

/** 웹: 올리면 `text` 가 뜨는 자리. 앱: 그냥 자리(설명은 바 아래 ⓘ) */
export function RepeatHint({ text, element }: { text: string; element: React.ReactElement }) {
  if (Platform.OS !== 'web') return element;
  return (
    <Tooltip>
      <TooltipTrigger render={element} />
      <TooltipContent className="max-w-[260px] whitespace-normal leading-[18px]">
        {text}
      </TooltipContent>
    </Tooltip>
  );
}

function RepeatSign({ kind, at, color }: { kind: 'start' | 'end'; at: number; color: string }) {
  return (
    <View
      pointerEvents="none"
      style={{
        position: 'absolute',
        left: percent(at),
        marginLeft: kind === 'start' ? 0 : -SIGN_WIDTH,
        bottom: 0,
        width: SIGN_WIDTH,
        height: SIGN_HEIGHT,
        overflow: 'visible',
      }}>
      <NotationGlyph
        glyph={kind === 'start' ? 'repeatLeft' : 'repeatRight'}
        lineSpacing={SIGN_SPACE}
        color={color}
        style={{ position: 'absolute', left: 0, top: 0 }}
      />
    </View>
  );
}

/**
 * 바(높이 몇 px 의 줄) 안에 absolute 로 깐다. 띠 위나 도돌이표 위에 올리면 설명이 뜨고, 누르면 바가 그대로 받는다
 */
export function RepeatMarks({
  duration,
  inserted = [],
  passes = [],
}: {
  /** 바 길이(초) */
  duration: number;
  /** 반복 없는 쪽: 끼운 구간(바 위 초) */
  inserted?: SecRange[];
  /** 반복하는 쪽: 첫째·둘째 판(바 위 초) */
  passes?: RepeatPasses[];
}) {
  useLocale();
  const { colorScheme } = useColorScheme();
  const color = THEME[colorScheme === 'dark' ? 'dark' : 'light'].info;
  if (!(duration > 0) || (inserted.length === 0 && passes.length === 0)) return null;
  const ratio = (seconds: number) => seconds / duration;
  // 도돌이표까지 올리면 설명이 뜨게, 띠 자리는 도돌이표 높이만큼 위로 늘린다
  const zone = (range: SecRange, className: string) => ({
    className: cn('absolute rounded-sm', className),
    style: {
      left: percent(ratio(range.startSec)),
      width: percent(ratio(range.endSec - range.startSec)),
      top: -(SIGN_HEIGHT - SIGN_DROP - TRACK_HEIGHT),
      bottom: -SIGN_DROP,
    },
  });
  return (
    <>
      {inserted.map((range) => (
        <RepeatHint
          key={`in-${range.startSec}`}
          text={skippedRepeatText()}
          element={
            <View accessibilityLabel={skippedRepeatText()} {...zone(range, '')}>
              <View className="absolute bottom-px left-0 right-0 h-2 rounded-sm bg-info/60" />
              <RepeatSign kind="start" at={0} color={color} />
              <RepeatSign kind="end" at={1} color={color} />
            </View>
          }
        />
      ))}
      {passes.map((pass) => (
        <React.Fragment key={`pass-${pass.first.startSec}`}>
          <RepeatHint
            text={takenRepeatText()}
            element={
              <View accessibilityLabel={takenRepeatText()} {...zone(pass.second, '')}>
                <View className="absolute bottom-px left-0 right-0 h-2 rounded-sm bg-info/20" />
              </View>
            }
          />
          {(['start', 'end'] as const).map((kind) => {
            const at = kind === 'start' ? pass.first.startSec : pass.first.endSec;
            return (
              <RepeatHint
                key={kind}
                text={takenRepeatText()}
                element={
                  <View
                    accessibilityLabel={takenRepeatText()}
                    style={{
                      position: 'absolute',
                      left: percent(ratio(at)),
                      marginLeft: kind === 'start' ? -2 : -SIGN_WIDTH - 2,
                      width: SIGN_WIDTH + 4,
                      bottom: -SIGN_DROP,
                      height: SIGN_HEIGHT,
                    }}>
                    <RepeatSign kind={kind} at={kind === 'start' ? 0 : 1} color={color} />
                  </View>
                }
              />
            );
          })}
        </React.Fragment>
      ))}
    </>
  );
}

/** 띠·도돌이표를 품은 바에 씌운다: 설명이 바로 뜨게 */
export function RepeatHintProvider({ children }: { children: React.ReactNode }) {
  return <TooltipProvider delay={120}>{children}</TooltipProvider>;
}

/**
 * 바 아래 한 줄. 반복 없는 쪽은 끼운 구간(반복 맞춤), 반복하는 쪽은 둘째 판. 자세한 설명은 웹은 올리면, 앱은 ⓘ 로 펼친다
 */
export function RepeatLegend({
  range,
  kind,
  touch = false,
}: {
  range: SecRange;
  kind: 'inserted' | 'replaying' | 'repeated';
  /** 좁은 화면: 글을 13px 로 */
  touch?: boolean;
}) {
  useLocale();
  const [open, setOpen] = React.useState(false);
  const span = `${clipClock(range.startSec * 1000)}–${clipClock(range.endSec * 1000)}`;
  const detail = kind === 'repeated' ? takenRepeatText() : skippedRepeatText();
  const line = (
    <View className="flex-row items-center justify-center gap-1.5">
      <View
        className={cn('h-1.5 w-3 rounded-full', kind === 'repeated' ? 'bg-info/30' : 'bg-info')}
      />
      <Text
        variant="caption"
        numberOfLines={1}
        className={cn(
          'shrink',
          touch && 'text-label',
          kind === 'replaying' && 'font-semibold text-info'
        )}>
        {kind === 'replaying'
          ? t('반복 맞춤 {span} · 다시 듣는 중', { span })
          : kind === 'inserted'
            ? t('반복 맞춤 {span}', { span })
            : t('반복 둘째 판 {span}', { span })}
      </Text>
      {Platform.OS === 'web' ? null : (
        <Pressable
          onPress={() => setOpen((value) => !value)}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel={t('반복 설명 보기')}>
          <Icon as={InfoIcon} size={13} className="text-foreground-subtle" />
        </Pressable>
      )}
    </View>
  );
  if (Platform.OS === 'web') return <RepeatHint text={detail} element={<View>{line}</View>} />;
  return (
    <View className="gap-1">
      {line}
      {open ? (
        <Text variant="caption" className="text-center text-foreground-muted">
          {detail}
        </Text>
      ) : null}
    </View>
  );
}

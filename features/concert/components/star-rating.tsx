import {
  MAX_RATING,
  RATING_STEP,
  ratingForKey,
  stepForAction,
  stepRating,
} from '@/features/concert/lib/rating-step';
import { t, useLocale } from '@/lib/i18n';
import { type AccessibilityActionEvent, Platform, TouchableOpacity, View } from 'react-native';
import { Icon } from '@/components/ui/icon';
import { StarIcon } from 'lucide-react-native';
import * as React from 'react';

interface StarRatingProps {
  rating: number;
  onRatingChange?: (rating: number) => void;
  readonly?: boolean;
  size?: number;
}

/** 글쇠·스크린리더로 한 칸씩 옮길 때, 손을 멈추고 이만큼 지나면 저장한다 */
const SAVE_DELAY_MS = 800;

/**
 * 별 다섯 개. 누르면 바로 저장한다. 별 열 칸은 스크린리더가 구별할 수 없어서, 키보드와 스크린리더에는
 * 묶음 전체를 조절할 수 있는 값 하나로 보인다(웹 화살표·Home·End, 앱 위아래로 쓸기)
 */
export function StarRating({
  rating,
  onRatingChange,
  readonly = false,
  size = 32,
}: StarRatingProps) {
  useLocale();
  // 한 칸씩 옮기는 동안 보이는 값. 칸마다 저장하지 않고 멈추면 한 번만 저장한다
  const [draft, setDraft] = React.useState<number | null>(null);
  const pending = React.useRef<{ value: number; save: (rating: number) => void } | null>(null);
  const timer = React.useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const shown = draft ?? rating;
  const editable = !readonly && onRatingChange !== undefined;

  const flush = React.useCallback(() => {
    clearTimeout(timer.current);
    const waiting = pending.current;
    pending.current = null;
    setDraft(null);
    waiting?.save(waiting.value);
  }, []);
  // 저장을 기다리는 사이에 화면을 떠나도 고른 값은 남긴다
  React.useEffect(() => flush, [flush]);

  const currentRating = () => pending.current?.value ?? rating;
  const moveTo = (next: number) => {
    if (!onRatingChange || next === currentRating()) return;
    // 기다리는 사이 화면이 다른 공연으로 바뀌어도 고른 공연에 저장되게, 그때의 저장 함수를 함께 둔다
    pending.current = { value: next, save: onRatingChange };
    setDraft(next);
    clearTimeout(timer.current);
    timer.current = setTimeout(flush, SAVE_DELAY_MS);
  };

  const getStarFill = (starIndex: number) => {
    const fullStars = Math.floor(shown);
    const hasHalfStar = shown % 1 >= 0.5;

    if (starIndex < fullStars) {
      return 'full';
    } else if (starIndex === fullStars && hasHalfStar) {
      return 'half';
    }
    return 'empty';
  };

  const handlePress = (starIndex: number, isHalf: boolean) => {
    if (readonly || !onRatingChange) return;
    const newRating = starIndex + (isHalf ? 0.5 : 1);
    pending.current = null;
    flush();
    onRatingChange(newRating);
  };

  const keyProps =
    Platform.OS === 'web'
      ? {
          tabIndex: 0 as const,
          onBlur: flush,
          onKeyDown: (event: { nativeEvent: unknown; preventDefault: () => void }) => {
            const { key, altKey, ctrlKey, metaKey, shiftKey } = event.nativeEvent as KeyboardEvent;
            if (altKey || ctrlKey || metaKey || shiftKey) return;
            const next = ratingForKey(currentRating(), key);
            if (next === null) return;
            event.preventDefault();
            moveTo(next);
          },
        }
      : null;
  // 값은 정수만 받는 플랫폼이 있어 칸 수로 넘기고, 읽는 말은 valuetext 로 준다
  const sliderProps = editable
    ? {
        accessible: true,
        accessibilityRole: 'adjustable' as const,
        accessibilityLabel: t('내 별점'),
        'aria-valuemin': 0,
        'aria-valuemax': MAX_RATING / RATING_STEP,
        'aria-valuenow': Math.round(shown / RATING_STEP),
        'aria-valuetext': shown > 0 ? t('별점 {count}점', { count: shown }) : t('별점 없음'),
        accessibilityActions: [
          { name: 'increment' },
          { name: 'decrement' },
          ...(Platform.OS === 'android' ? [{ name: 'activate' }] : []),
        ],
        // 두 번 두드리기를 받아 두지 않으면 스크린리더가 묶음 한가운데를 누른 것으로 쳐서, 고르지 않은 별점이 저장된다.
        // iOS 는 onAccessibilityTap, Android 는 activate 로 온다
        onAccessibilityTap: () => {},
        onAccessibilityAction: ({ nativeEvent }: AccessibilityActionEvent) => {
          const direction = stepForAction(nativeEvent.actionName);
          if (direction) moveTo(stepRating(currentRating(), direction));
        },
        ...keyProps,
      }
    : null;

  return (
    <View className="flex-row gap-1" {...sliderProps}>
      {[0, 1, 2, 3, 4].map((index) => {
        const fill = getStarFill(index);

        return (
          <View key={index} className="relative" aria-hidden={editable ? true : undefined}>
            {/* Empty star background */}
            <Icon
              as={StarIcon}
              size={size}
              className="text-gray-300"
              fill="transparent"
              strokeWidth={2}
            />

            {/* Filled star overlay */}
            {fill !== 'empty' && (
              <View
                className="absolute left-0 top-0 overflow-hidden"
                style={{ width: fill === 'half' ? '50%' : '100%' }}>
                <Icon
                  as={StarIcon}
                  size={size}
                  className="text-amber-500"
                  fill="#f59e0b"
                  strokeWidth={2}
                />
              </View>
            )}

            {/* Clickable areas for half and full star */}
            {!readonly && onRatingChange && (
              <>
                {/* Left half */}
                <TouchableOpacity
                  focusable={Platform.OS !== 'web'}
                  onPress={() => handlePress(index, true)}
                  style={{
                    position: 'absolute',
                    top: 0,
                    left: 0,
                    width: '50%',
                    height: '100%',
                  }}
                  activeOpacity={0.7}
                />
                {/* Right half */}
                <TouchableOpacity
                  focusable={Platform.OS !== 'web'}
                  onPress={() => handlePress(index, false)}
                  style={{
                    position: 'absolute',
                    top: 0,
                    right: 0,
                    width: '50%',
                    height: '100%',
                  }}
                  activeOpacity={0.7}
                />
              </>
            )}
          </View>
        );
      })}
    </View>
  );
}

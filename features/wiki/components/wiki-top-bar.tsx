import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { t, useLocale } from '@/lib/i18n';
import { ArrowLeftIcon, XIcon } from 'lucide-react-native';
import * as React from 'react';
import { Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

/** 편집·이력 화면 머리: 닫기(또는 뒤로), 인물 이름과 화면 이름, 오른쪽 단추 */
export function WikiTopBar({
  overline,
  title,
  onClose,
  back,
  actions,
}: {
  overline: string;
  title: string;
  onClose: () => void;
  /** 닫기 X 대신 뒤로 화살표 */
  back?: boolean;
  actions?: React.ReactNode;
}) {
  useLocale();
  const insets = useSafeAreaInsets();
  return (
    <View
      style={{ paddingTop: insets.top }}
      className="border-b border-border bg-background web:bg-surface-1">
      <View className="min-h-16 flex-row items-center gap-2 px-2 py-2 sm:px-5">
        <Pressable
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel={back ? t('뒤로') : t('닫기')}
          className="native:active:bg-surface-2 size-11 items-center justify-center rounded-full web:hover:bg-surface-2">
          <Icon as={back ? ArrowLeftIcon : XIcon} size={20} className="text-foreground" />
        </Pressable>
        <View className="min-w-0 flex-1">
          {overline ? (
            <Text variant="micro" numberOfLines={1}>
              {overline}
            </Text>
          ) : null}
          <Text variant="headline" numberOfLines={1} accessibilityRole="header">
            {title}
          </Text>
        </View>
        {actions}
      </View>
    </View>
  );
}

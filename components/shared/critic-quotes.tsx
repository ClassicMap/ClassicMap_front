import { Icon } from '@/components/ui/icon';
import { MoreLink } from '@/components/ui/more-link';
import { Text } from '@/components/ui/text';
import { t, useLocale } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import type { CriticQuote } from '@/types/models';
import { ExternalLinkIcon } from 'lucide-react-native';
import * as React from 'react';
import { Linking, Pressable, View } from 'react-native';

/** 화면 언어와 같은 원문 인용만 고른다. 허락은 원문 언어 인용에 대한 것이라 번역해 보이지 않는다 */
export function useShownQuotes(quotes: readonly CriticQuote[] | undefined): CriticQuote[] {
  const { locale } = useLocale();
  return React.useMemo(
    () => (quotes ?? []).filter((quote) => quote.locale === locale),
    [quotes, locale]
  );
}

/** 인용 아래 출처 줄: 저자 표기(저자가 정한 그대로) · 출처 「항목」. 누르면 원문이 열린다 */
function QuoteSource({ quote }: { quote: CriticQuote }) {
  const source = quote.sourceTitle
    ? `${quote.sourceName} 「${quote.sourceTitle}」`
    : quote.sourceName;
  return (
    <Pressable
      onPress={() => void Linking.openURL(quote.sourceUrl).catch(() => undefined)}
      accessibilityRole="link"
      accessibilityLabel={t('원문 보기: {source}', { source })}
      className="native:active:opacity-60 flex-row flex-wrap items-center gap-x-1 self-start web:hover:opacity-80">
      <Text variant="caption" className="text-label text-foreground-muted">
        {`— ${quote.authorCredit}`}
      </Text>
      {/* 출처와 링크 아이콘을 한 덩이로 묶어 아이콘만 다음 줄로 떨어지지 않게 한다 */}
      <View className="min-w-0 shrink flex-row items-end gap-1">
        <Text variant="caption" className="shrink text-label text-foreground-subtle">
          {`· ${source}`}
        </Text>
        <Icon as={ExternalLinkIcon} size={11} className="mb-0.5 text-foreground-subtle" />
      </View>
    </Pressable>
  );
}

/** 인용 한 개. 연주자 인용은 어느 작품의 어느 음반 평인지 위에 적는다 */
export function CriticQuoteItem({
  quote,
  showRecording = false,
  className,
}: {
  quote: CriticQuote;
  showRecording?: boolean;
  className?: string;
}) {
  const context = showRecording
    ? [quote.workTitle, quote.recordingLabel].filter(Boolean).join(' · ')
    : '';
  return (
    <View className={cn('gap-1.5 border-l-2 border-border-strong pl-3', className)}>
      {context ? (
        <Text variant="caption" className="font-semibold text-foreground-muted">
          {context}
        </Text>
      ) : null}
      <Text className="max-w-[72ch] text-body-sm text-foreground">{quote.text}</Text>
      <QuoteSource quote={quote} />
    </View>
  );
}

/** 이보다 많으면 처음엔 INITIAL 개만 보이고 더 보기로 펼친다 */
const INITIAL = 3;

/**
 * 작곡가·연주자 상세의 인용 칸. 화면 언어와 같은 인용이 없으면 아무것도 그리지 않는다
 */
export function CriticQuoteSection({
  quotes,
  title,
  showRecording = false,
  className,
}: {
  quotes: readonly CriticQuote[] | undefined;
  title: string;
  showRecording?: boolean;
  className?: string;
}) {
  const shown = useShownQuotes(quotes);
  const [all, setAll] = React.useState(false);
  if (shown.length === 0) return null;
  const visible = all ? shown : shown.slice(0, INITIAL);
  return (
    <View className={className}>
      <Text variant="headline" className="mb-3">
        {title}
      </Text>
      <View className="gap-5">
        {visible.map((quote) => (
          <CriticQuoteItem key={quote.id} quote={quote} showRecording={showRecording} />
        ))}
      </View>
      {shown.length > INITIAL ? (
        <MoreLink
          label={all ? t('접기') : t('인용 {count}개 더 보기', { count: shown.length - INITIAL })}
          collapse={all}
          onPress={() => setAll((value) => !value)}
        />
      ) : null}
    </View>
  );
}

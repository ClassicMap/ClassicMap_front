import { WikipediaLogo } from '@/components/shared/wikipedia-logo';
import { ExpandableText } from '@/components/ui/expandable-text';
import { Text } from '@/components/ui/text';
import { t, useLocale } from '@/lib/i18n';
import type { BioSource } from '@/types/models';
import * as React from 'react';
import { Linking, Pressable, View } from 'react-native';

type ArtistBioProps = {
  bio: string | null | undefined;
  style: string | null | undefined;
  /** 소개 글의 근거 문서. 있으면 글 아래 출처 줄을 둔다 */
  sources?: readonly BioSource[];
};

function openUrl(url: string) {
  void Linking.openURL(url).catch(() => undefined);
}

/** 화면 언어와 같은 언어 문서가 있으면 그것을, 없으면 첫 문서를 연다 */
function pickSource(sources: readonly BioSource[], locale: string): BioSource {
  return sources.find((source) => source.language === locale) ?? sources[0];
}

/**
 * 소개 글 출처 한 줄: 「W 위키백과에서 자세히 보기 ↗ · CC BY-SA 4.0」.
 * 위키백과 글로 쓴 소개는 CC BY-SA 라 문서와 라이선스를 밝힌다. 문서를 누르면 그 문서가,
 * 라이선스를 누르면 라이선스 전문이 열린다
 */
function BioSourceLine({ sources }: { sources: readonly BioSource[] }) {
  const { locale } = useLocale();
  const source = pickSource(sources, locale);
  const wikipedia = source.sourceName === 'Wikipedia';
  const label = wikipedia
    ? t('위키백과에서 자세히 보기')
    : t('{source}에서 자세히 보기', { source: source.sourceName });
  return (
    <View className="mt-3 flex-row flex-wrap items-center gap-x-1.5 gap-y-1">
      <Pressable
        onPress={() => openUrl(source.url)}
        accessibilityRole="link"
        accessibilityLabel={`${label}: ${source.title}`}
        className="native:active:opacity-60 flex-row items-center gap-1.5 web:hover:opacity-80">
        {wikipedia ? <WikipediaLogo size={12} /> : null}
        <Text variant="micro" className="text-foreground-subtle">
          {`${label} ↗`}
        </Text>
      </Pressable>
      <Text variant="micro" className="text-foreground-subtle">
        ·
      </Text>
      <Pressable
        onPress={() => openUrl(source.licenseUrl)}
        accessibilityRole="link"
        className="native:active:opacity-60 web:hover:opacity-80">
        <Text variant="micro" className="text-foreground-subtle">
          {source.license}
        </Text>
      </Pressable>
    </View>
  );
}

/** 아티스트 소개 + 연주 스타일을 한 글로 이어 접는다 */
function ArtistBio({ bio, style, sources }: ArtistBioProps) {
  const text = [bio, style].filter(Boolean).join('\n');
  if (!text) return null;
  return (
    <View className="mt-6 max-w-[720px]">
      <ExpandableText
        text={text}
        lines={5}
        variant="bodySm"
        className="text-foreground-muted"
        toggleClassName="text-foreground"
      />
      {bio && sources && sources.length > 0 ? <BioSourceLine sources={sources} /> : null}
    </View>
  );
}

export { ArtistBio };

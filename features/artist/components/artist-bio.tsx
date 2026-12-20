import { ExpandableText } from '@/components/ui/expandable-text';
import { Text } from '@/components/ui/text';
import { t, useLocale } from '@/lib/i18n';
import type { BioSource } from '@/types/models';
import * as React from 'react';
import { Linking, View } from 'react-native';

type ArtistBioProps = {
  bio: string | null | undefined;
  style: string | null | undefined;
  /** 소개 글의 근거 문서. 있으면 글 아래 출처 줄을 둔다 */
  sources?: readonly BioSource[];
};

function openUrl(url: string) {
  void Linking.openURL(url).catch(() => undefined);
}

function sourceLabel(source: BioSource): string {
  if (source.sourceName === 'Wikipedia') {
    if (source.language === 'en') return t('위키백과(영어)');
    if (source.language === 'ko') return t('위키백과(한국어)');
  }
  return source.language ? `${source.sourceName} (${source.language})` : source.sourceName;
}

/**
 * 소개 글 출처 한 줄. 위키백과 글로 쓴 소개는 CC BY-SA 라 문서와 라이선스를 밝힌다.
 * 문서 이름을 누르면 그 문서가, 라이선스를 누르면 라이선스 전문이 열린다
 */
function BioSourceLine({ sources }: { sources: readonly BioSource[] }) {
  useLocale();
  const licenses = [...new Map(sources.map((s) => [s.license, s.licenseUrl])).entries()];
  return (
    <Text variant="micro" className="mt-3 text-foreground-subtle">
      {t('소개 출처: ')}
      {sources.map((source, index) => (
        <React.Fragment key={`${source.language}:${source.title}`}>
          {index > 0 ? ', ' : null}
          <Text
            variant="micro"
            accessibilityRole="link"
            onPress={() => openUrl(source.url)}
            className="text-foreground-subtle underline web:hover:opacity-80">
            {`${sourceLabel(source)} ${t('「{title}」', { title: source.title })}`}
          </Text>
        </React.Fragment>
      ))}
      {licenses.map(([license, url]) => (
        <React.Fragment key={license}>
          {' · '}
          <Text
            variant="micro"
            accessibilityRole="link"
            onPress={() => openUrl(url)}
            className="text-foreground-subtle web:hover:opacity-80">
            {license}
          </Text>
        </React.Fragment>
      ))}
    </Text>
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

import { WikipediaLogo } from '@/components/shared/wikipedia-logo';
import { ExpandableText } from '@/components/ui/expandable-text';
import { Text } from '@/components/ui/text';
import {
  blockLabel,
  DocBlockBody,
  SECTION_LINES,
  useIntroDoc,
} from '@/features/wiki/components/doc-intro';
import { DocTabs, type DocTab } from '@/features/wiki/components/doc-tabs';
import { t, useLocale } from '@/lib/i18n';
import type { BioSource } from '@/types/models';
import * as React from 'react';
import { Linking, Pressable, View } from 'react-native';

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

const STYLE_TAB = 'style';

/** 칸 고르기 기본값: 「연주와 평가」 칸이 있으면 그것, 아니면 첫 칸 */
function defaultTab(tabs: readonly DocTab[]): string | undefined {
  return (tabs.find((tab) => tab.label === '연주와 평가') ?? tabs[0])?.key;
}

/**
 * 아티스트 「소개」: 첫 요약, 칸(위키 칸 + 연주 스타일), 출처.
 * 한국어 화면은 위키 문서를 읽고, 영어 화면은 영어 소개 글과 연주 스타일을 한 글로 이어 접는다.
 */
function ArtistBio({
  artistId,
  bio,
  style,
  sources,
  wide,
}: {
  artistId: number;
  bio: string | null | undefined;
  style: string | null | undefined;
  /** 소개 글의 근거 문서. 있으면 글 아래 출처 줄을 둔다 */
  sources?: readonly BioSource[];
  wide: boolean;
}) {
  useLocale();
  const { enabled, lead, sections } = useIntroDoc('artists', artistId);
  // 근거 있는 위키 칸이 있으면 출처 없는 옛 「연주 스타일」 글은 내린다
  const tabs: DocTab[] = [
    ...sections.map((block) => ({ key: block.key, label: blockLabel(block) })),
    ...(style && sections.length === 0 ? [{ key: STYLE_TAB, label: t('연주 스타일') }] : []),
  ];
  const [picked, setPicked] = React.useState<string | null>(null);
  const tab = picked && tabs.some((item) => item.key === picked) ? picked : defaultTab(tabs);
  const header = <Text variant="title3">{t('소개')}</Text>;

  if (!enabled) {
    const text = [bio, style].filter(Boolean).join('\n');
    if (!text) return null;
    return (
      <View>
        {header}
        <View className="mt-6">
          <ExpandableText
            text={text}
            lines={5}
            variant="body"
            className="text-foreground"
            toggleClassName="text-foreground"
          />
          {bio && sources && sources.length > 0 ? <BioSourceLine sources={sources} /> : null}
        </View>
      </View>
    );
  }

  const section = sections.find((block) => block.key === tab);
  // 문서를 읽기 전에는 상세의 소개 글(첫 요약의 사본)을 그대로 보인다
  const leadBody = lead ? (
    <DocBlockBody block={lead} lines={5} />
  ) : bio ? (
    <ExpandableText
      text={bio}
      lines={5}
      variant="body"
      className="text-foreground"
      toggleClassName="text-foreground"
    />
  ) : null;
  // 요약에 근거 번호가 붙으면 옛 「위키백과에서 자세히 보기」 줄은 겹치므로 뺀다
  const showSourceLine = Boolean(
    bio && sources && sources.length > 0 && !(lead && lead.sources.length > 0)
  );
  if (!leadBody && tabs.length === 0) return null;

  return (
    <View>
      {header}
      <View className="mt-4">
        {leadBody}
        {tabs.length > 1 ? (
          <DocTabs
            tabs={tabs}
            value={tab}
            wide={wide}
            onChange={setPicked}
            className={leadBody ? 'mt-6' : undefined}
          />
        ) : tabs.length === 1 ? (
          <Text variant="headline" className={leadBody ? 'mb-3 mt-6' : 'mb-3'}>
            {tabs[0].label}
          </Text>
        ) : null}
        {section ? (
          <DocBlockBody key={section.key} block={section} lines={SECTION_LINES} />
        ) : tab === STYLE_TAB && style ? (
          <Text variant="body" className="text-foreground">
            {style}
          </Text>
        ) : null}
        {showSourceLine && sources ? <BioSourceLine sources={sources} /> : null}
      </View>
    </View>
  );
}

export { ArtistBio };

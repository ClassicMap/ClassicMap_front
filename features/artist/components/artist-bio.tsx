import { WikipediaLogo } from '@/components/shared/wikipedia-logo';
import { ExpandableText } from '@/components/ui/expandable-text';
import { Text } from '@/components/ui/text';
import {
  DocActions,
  DocBlockBody,
  DocEmpty,
  DocLastEdit,
  useIntroDoc,
} from '@/features/wiki/components/doc-intro';
import { DocTabs, type DocTab } from '@/features/wiki/components/doc-tabs';
import { blockLabel } from '@/features/wiki/lib/format';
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
 * 아티스트 「소개」: 머리 줄(이력·편집), 첫 요약, 칸(위키 칸 + 연주 스타일), 출처·마지막 고친 사람.
 * 한국어 화면은 위키 문서를 읽고, 영어 화면은 영어 소개 글과 연주 스타일을 한 글로 이어 접는다.
 */
function ArtistBio({
  artistId,
  name,
  bio,
  style,
  sources,
  wide,
}: {
  artistId: number;
  name: string;
  bio: string | null | undefined;
  style: string | null | undefined;
  /** 소개 글의 근거 문서. 있으면 글 아래 출처 줄을 둔다 */
  sources?: readonly BioSource[];
  wide: boolean;
}) {
  useLocale();
  const { enabled, doc, lead, sections } = useIntroDoc('artists', artistId);
  const tabs: DocTab[] = [
    ...sections.map((block) => ({ key: block.key, label: blockLabel(block) })),
    ...(style ? [{ key: STYLE_TAB, label: t('연주 스타일') }] : []),
  ];
  const [picked, setPicked] = React.useState<string | null>(null);
  const tab = picked && tabs.some((item) => item.key === picked) ? picked : defaultTab(tabs);
  const header = (
    <View className="flex-row items-center justify-between gap-3">
      <Text variant="title3">{t('소개')}</Text>
      {enabled ? <DocActions kind="artists" id={artistId} name={name} doc={doc} /> : null}
    </View>
  );

  if (!enabled) {
    const text = [bio, style].filter(Boolean).join('\n');
    if (!text) return null;
    return (
      <View>
        {header}
        <View className="mt-6 max-w-[720px]">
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
  const showSourceLine = Boolean(bio && sources && sources.length > 0);

  return (
    <View>
      {header}
      <View className="mt-4 max-w-[720px]">
        {leadBody ?? <DocEmpty kind="artists" id={artistId} name={name} />}
        {tabs.length > 1 ? (
          <DocTabs tabs={tabs} value={tab} wide={wide} onChange={setPicked} className="mt-6" />
        ) : tabs.length === 1 ? (
          <Text variant="headline" className="mb-3 mt-6">
            {tabs[0].label}
          </Text>
        ) : null}
        {section ? (
          <DocBlockBody block={section} />
        ) : tab === STYLE_TAB && style ? (
          <Text variant="body" className="text-foreground">
            {style}
          </Text>
        ) : null}
        <View className="mt-3 flex-row flex-wrap items-center justify-between gap-x-4">
          {showSourceLine && sources ? <BioSourceLine sources={sources} /> : <View />}
          <DocLastEdit kind="artists" id={artistId} name={name} doc={doc} className="mt-3" />
        </View>
      </View>
    </View>
  );
}

export { ArtistBio };

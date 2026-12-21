import { ExpandableText } from '@/components/ui/expandable-text';
import { Text } from '@/components/ui/text';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { LEAD_KEY, type DocBlock, type DocKind } from '@/lib/api/wiki';
import { t, useLocale } from '@/lib/i18n';
import { useDoc } from '@/lib/query/hooks/use-wiki';
import * as React from 'react';
import { Linking, Pressable, View } from 'react-native';

function openUrl(url: string) {
  if (!/^https?:\/\//i.test(url)) return;
  void Linking.openURL(url).catch(() => undefined);
}

/** 근거 주소의 사이트 이름(en.wikipedia.org). 주소가 이상하면 빈 글 */
function hostOf(url: string): string {
  const match = /^https?:\/\/([^/?#]+)/i.exec(url);
  return match ? match[1].toLowerCase() : '';
}

/** 칸 이름. 첫 요약은 「요약」 */
export function blockLabel(block: Pick<DocBlock, 'key' | 'title'>): string {
  return block.key === LEAD_KEY ? t('요약') : (block.title ?? block.key);
}

/**
 * 상세 화면의 위키 문서(읽기만). 문서는 한국어라 한국어 화면에서만 읽는다
 * (영어 화면은 지금처럼 영어 소개 글만 보인다).
 */
export function useIntroDoc(kind: DocKind, id: number) {
  const { locale } = useLocale();
  const enabled = locale === 'ko';
  const query = useDoc(kind, id, enabled);
  const doc = enabled ? query.data : undefined;
  return React.useMemo(() => {
    const lead = doc?.blocks.find((block) => block.key === LEAD_KEY) ?? null;
    const sections = doc?.blocks.filter((block) => block.key !== LEAD_KEY) ?? [];
    return { enabled, doc, lead, sections };
  }, [doc, enabled]);
}

/**
 * 문단 끝 근거 번호 [1]. 누르면 근거 주소가 열린다.
 * 웹은 마우스를 올리면 근거 카드(번호·문서 이름·사이트)가 뜬다. 앱·터치는 툴팁이 없어 누르면 바로 열린다.
 */
function SourceRefs({ block, indexes }: { block: DocBlock; indexes: readonly number[] }) {
  useLocale();
  if (indexes.length === 0) return null;
  return (
    <>
      {indexes.map((index) => {
        const source = block.sources[index];
        if (!source) return null;
        const host = hostOf(source.url);
        return (
          <Tooltip key={index}>
            <TooltipTrigger
              render={
                <Text
                  onPress={() => openUrl(source.url)}
                  accessibilityRole="link"
                  accessibilityLabel={t('근거 {n}: {title}', { n: index + 1, title: source.title })}
                  className="text-label text-primary web:cursor-pointer web:hover:underline">
                  {` [${index + 1}]`}
                </Text>
              }
            />
            <TooltipContent
              side="top"
              align="start"
              sideOffset={6}
              className="w-[300px] whitespace-normal rounded-lg border border-border bg-popover px-3.5 py-3 font-normal text-popover-foreground shadow-lg">
              <View className="gap-1">
                <Text variant="micro" className="text-foreground-subtle">
                  {t('근거 {n}', { n: index + 1 })}
                </Text>
                <Text variant="bodySm" className="font-semibold text-foreground">
                  {source.title}
                </Text>
                {host ? (
                  <Text variant="micro" className="text-foreground-subtle">
                    {host}
                  </Text>
                ) : null}
                <Text variant="micro" className="mt-1 text-primary">
                  {t('누르면 원문이 열립니다.')}
                </Text>
              </View>
            </TooltipContent>
          </Tooltip>
        );
      })}
    </>
  );
}

/** 블록 본문: 문단과 근거 번호. `lines` 를 주면 그 줄 수로 접어서 보인다(첫 요약) */
export function DocBlockBody({ block, lines }: { block: DocBlock; lines?: number }) {
  const nodes = block.paragraphs.map((paragraph, index) => (
    <React.Fragment key={index}>
      {paragraph.text}
      <SourceRefs block={block} indexes={paragraph.sources} />
    </React.Fragment>
  ));
  return (
    <TooltipProvider delay={150}>
      <View>
        {lines ? (
          <ExpandableText
            text=""
            paragraphNodes={nodes}
            lines={lines}
            variant="body"
            className="text-foreground"
            toggleClassName="text-foreground"
          />
        ) : (
          <View className="gap-3">
            {nodes.map((node, index) => (
              <Text key={index} variant="body" className="text-foreground">
                {node}
              </Text>
            ))}
          </View>
        )}
        <DocSources block={block} />
      </View>
    </TooltipProvider>
  );
}

/** 블록 아래 근거 목록 */
function DocSources({ block }: { block: DocBlock }) {
  useLocale();
  if (block.sources.length === 0) return null;
  return (
    <View className="mt-3 gap-1">
      {block.sources.map((source, index) => (
        <Pressable
          key={`${index}-${source.url}`}
          onPress={() => openUrl(source.url)}
          accessibilityRole="link"
          className="native:active:opacity-60 flex-row gap-2 self-start web:hover:opacity-80">
          <Text variant="micro" className="w-5 tabular-nums">
            {`${index + 1}`}
          </Text>
          <Text variant="micro" className="shrink" numberOfLines={1}>
            {`${source.title} ↗`}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

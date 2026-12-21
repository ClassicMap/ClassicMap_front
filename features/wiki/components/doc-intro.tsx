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
 * 문단 끝 각주 번호 [1]. 누르면 근거 주소가 열린다.
 * 웹은 마우스를 올리면 각주 카드(번호·문서 이름·사이트)가 뜬다. 앱·터치는 툴팁이 없어 누르면 바로 열린다.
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
                  accessibilityLabel={t('각주 {n}: {title}', { n: index + 1, title: source.title })}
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
                  {t('각주 {n}', { n: index + 1 })}
                </Text>
                <Text variant="bodySm" className="font-semibold text-foreground">
                  {source.title}
                </Text>
                {host ? (
                  <Text variant="micro" className="text-foreground-subtle">
                    {host}
                  </Text>
                ) : null}
              </View>
            </TooltipContent>
          </Tooltip>
        );
      })}
    </>
  );
}

/** 칸 글을 접어 두는 줄 수. 넘치는 칸만 「더 보기」가 붙는다 */
export const SECTION_LINES = 12;

/**
 * 블록의 기본 근거: 가장 많은 문단이 기댄 근거(같으면 앞 번호). 근거가 없으면 -1.
 * 이 근거만 기댄 문단은 번호를 달지 않는다 — 문단마다 같은 [1] 이 되풀이되지 않게.
 */
function mainSourceIndex(block: DocBlock): number {
  if (block.sources.length === 0) return -1;
  const counts = new Map<number, number>();
  for (const paragraph of block.paragraphs) {
    for (const index of paragraph.sources) counts.set(index, (counts.get(index) ?? 0) + 1);
  }
  let main = 0;
  for (const [index, count] of counts) {
    const best = counts.get(main) ?? 0;
    if (count > best || (count === best && index < main)) main = index;
  }
  return main;
}

/**
 * 블록 본문: 문단과 각주 번호. `lines` 를 주면 그 줄 수로 접어서 보인다(첫 요약·칸).
 * 기본 근거는 아래 「출처」 한 줄로 밝히고, 문단에는 다른 근거의 번호만 단다.
 */
export function DocBlockBody({ block, lines }: { block: DocBlock; lines?: number }) {
  const main = mainSourceIndex(block);
  const nodes = block.paragraphs.map((paragraph, index) => (
    <React.Fragment key={index}>
      {paragraph.text}
      <SourceRefs block={block} indexes={paragraph.sources.filter((i) => i !== main)} />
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
        <DocSources block={block} main={main} />
      </View>
    </TooltipProvider>
  );
}

/** 블록 아래 근거 목록: 기본 근거는 「출처」, 나머지는 문단의 각주 번호와 같은 번호로 */
function DocSources({ block, main }: { block: DocBlock; main: number }) {
  useLocale();
  if (block.sources.length === 0) return null;
  return (
    <View className="mt-3 gap-1">
      {block.sources.map((source, index) => {
        const isMain = index === main;
        return (
          <Pressable
            key={`${index}-${source.url}`}
            onPress={() => openUrl(source.url)}
            accessibilityRole="link"
            accessibilityLabel={
              isMain
                ? t('출처: {title}', { title: source.title })
                : t('각주 {n}: {title}', { n: index + 1, title: source.title })
            }
            className="native:active:opacity-60 flex-row gap-2 self-start web:hover:opacity-80">
            <Text variant="micro" className="min-w-5 tabular-nums">
              {isMain ? t('출처') : `${index + 1}`}
            </Text>
            <Text variant="micro" className="shrink" numberOfLines={1}>
              {`${source.title} ↗`}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

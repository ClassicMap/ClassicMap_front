import { ExpandableText } from '@/components/ui/expandable-text';
import { Text } from '@/components/ui/text';
import { LEAD_KEY, type DocBlock, type DocKind } from '@/lib/api/wiki';
import { t, useLocale } from '@/lib/i18n';
import { useDoc } from '@/lib/query/hooks/use-wiki';
import * as React from 'react';
import { Linking, Pressable, View } from 'react-native';

function openUrl(url: string) {
  if (!/^https?:\/\//i.test(url)) return;
  void Linking.openURL(url).catch(() => undefined);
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

/** 칸 글을 접어 두는 줄 수. 넘치는 칸만 「더 보기」가 붙는다 */
export const SECTION_LINES = 12;

/**
 * 블록 본문: 문단만 보이고, 근거는 아래 「출처」 목록에 번호로 단다.
 * 문단마다 각주를 달지 않는다 — 글이 위키백과 문서 한두 개 안에서 나왔다는 것만 알리면 된다.
 * `lines` 를 주면 그 줄 수로 접어서 보인다(첫 요약·칸).
 */
export function DocBlockBody({ block, lines }: { block: DocBlock; lines?: number }) {
  const texts = block.paragraphs.map((paragraph) => paragraph.text);
  return (
    <View>
      {lines ? (
        <ExpandableText
          text=""
          paragraphNodes={texts}
          lines={lines}
          variant="body"
          className="text-foreground"
          toggleClassName="text-foreground"
        />
      ) : (
        <View className="gap-3">
          {texts.map((text, index) => (
            <Text key={index} variant="body" className="text-foreground">
              {text}
            </Text>
          ))}
        </View>
      )}
      <DocSources block={block} />
    </View>
  );
}

/** 블록 아래 「출처」와 번호 붙은 근거 목록. 누르면 원문이 열린다 */
function DocSources({ block }: { block: DocBlock }) {
  useLocale();
  if (block.sources.length === 0) return null;
  return (
    <View className="mt-3 flex-row gap-3">
      <Text variant="micro">{t('출처')}</Text>
      <View className="shrink gap-1">
        {block.sources.map((source, index) => (
          <Pressable
            key={`${index}-${source.url}`}
            onPress={() => openUrl(source.url)}
            accessibilityRole="link"
            accessibilityLabel={t('출처 {n}: {title}', { n: index + 1, title: source.title })}
            className="native:active:opacity-60 flex-row gap-2 self-start web:hover:opacity-80">
            <Text variant="micro" className="tabular-nums">
              {`${index + 1}`}
            </Text>
            <Text variant="micro" className="shrink" numberOfLines={1}>
              {`${source.title} ↗`}
            </Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

import { Button } from '@/components/ui/button';
import { ExpandableText } from '@/components/ui/expandable-text';
import { Icon } from '@/components/ui/icon';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Text } from '@/components/ui/text';
import {
  authorName,
  blockLabel,
  flagEmoji,
  lastHumanEdit,
  relativeTime,
} from '@/features/wiki/lib/format';
import { wikiEditHref, wikiHistoryHref } from '@/features/wiki/lib/routes';
import { useAuth } from '@/hooks/use-auth';
import { LEAD_KEY, type DocBlock, type DocKind, type DocView } from '@/lib/api/wiki';
import { t, useLocale } from '@/lib/i18n';
import { useDoc } from '@/lib/query/hooks/use-wiki';
import { cn } from '@/lib/utils';
import { type Href, useRouter } from 'expo-router';
import { HistoryIcon, LockIcon, PencilIcon, PlusIcon } from 'lucide-react-native';
import * as React from 'react';
import { Linking, Pressable, View } from 'react-native';

function openUrl(url: string) {
  if (!/^https?:\/\//i.test(url)) return;
  void Linking.openURL(url).catch(() => undefined);
}

/**
 * 상세 화면의 위키 문서. 문서는 한국어라 한국어 화면에서만 읽고 고치게 한다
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

/** 「소개」 머리 줄 오른쪽: 이력 N · 편집 */
export function DocActions({
  kind,
  id,
  name,
  doc,
}: {
  kind: DocKind;
  id: number;
  name: string;
  doc: DocView | undefined;
}) {
  useLocale();
  const router = useRouter();
  const { isSignedIn } = useAuth();
  const [open, setOpen] = React.useState(false);
  const blocks = doc?.blocks ?? [];
  const revisions = blocks.reduce((sum, block) => sum + block.revisionCount, 0);
  const hasLead = blocks.some((block) => block.key === LEAD_KEY);

  const go = (href: string) => {
    setOpen(false);
    router.push(href as Href);
  };

  return (
    <View className="flex-row items-center gap-1">
      {revisions > 0 ? (
        <Pressable
          onPress={() =>
            go(
              wikiHistoryHref({
                kind,
                id,
                name,
                block: hasLead ? LEAD_KEY : (blocks[0]?.key ?? LEAD_KEY),
              })
            )
          }
          accessibilityRole="link"
          accessibilityLabel={t('이력 {count}개 보기', { count: revisions })}
          className="native:active:opacity-60 min-h-11 flex-row items-center gap-1.5 rounded-full px-3 web:hover:bg-surface-2">
          <Icon as={HistoryIcon} size={14} className="text-foreground-muted" />
          <Text variant="label" className="text-foreground-muted">
            {t('이력 {count}', { count: revisions })}
          </Text>
        </Pressable>
      ) : null}
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger
          render={
            <Button
              variant="outline"
              size="sm"
              className="h-11 rounded-full px-4 sm:h-9"
              accessibilityLabel={t('{name} 소개 고치기', { name })}
            />
          }>
          <Icon as={PencilIcon} size={14} className="text-foreground" />
          <Text>{t('편집')}</Text>
        </PopoverTrigger>
        <PopoverContent align="end" side="bottom" className="w-72 p-0">
          {isSignedIn ? (
            <View className="py-1.5">
              <Text variant="micro" className="px-4 pb-1 pt-2">
                {t('고칠 부분을 고르세요')}
              </Text>
              {hasLead ? null : (
                <MenuItem
                  label={t('요약')}
                  hint={t('새로 쓰기')}
                  onPress={() => go(wikiEditHref({ kind, id, name, block: LEAD_KEY }))}
                />
              )}
              {blocks.map((block) => (
                <MenuItem
                  key={block.key}
                  label={blockLabel(block)}
                  locked={block.locked}
                  onPress={() => go(wikiEditHref({ kind, id, name, block: block.key }))}
                />
              ))}
              <View className="mx-4 my-1 h-px bg-border" />
              <MenuItem
                label={t('새 칸 추가')}
                icon={PlusIcon}
                onPress={() => go(wikiEditHref({ kind, id, name, block: null }))}
              />
            </View>
          ) : (
            <View className="gap-3 p-4">
              <Text variant="bodySm" className="text-foreground">
                {t('로그인하면 누구나 소개 글을 고칠 수 있습니다.')}
              </Text>
              <Button
                className="self-start rounded-full px-5"
                onPress={() => go('/(auth)/sign-in')}>
                <Text>{t('로그인')}</Text>
              </Button>
            </View>
          )}
        </PopoverContent>
      </Popover>
    </View>
  );
}

function MenuItem({
  label,
  hint,
  icon,
  locked,
  onPress,
}: {
  label: string;
  hint?: string;
  icon?: typeof PlusIcon;
  locked?: boolean;
  onPress: () => void;
}) {
  useLocale();
  return (
    <Pressable
      onPress={locked ? undefined : onPress}
      disabled={locked}
      accessibilityRole="menuitem"
      accessibilityState={{ disabled: !!locked }}
      className={cn(
        'min-h-11 flex-row items-center gap-2 px-4',
        locked ? 'opacity-50' : 'native:active:bg-surface-2 web:hover:bg-surface-2'
      )}>
      {icon ? <Icon as={icon} size={16} className="text-foreground" /> : null}
      <Text className="flex-1 text-body text-foreground" numberOfLines={1}>
        {label}
      </Text>
      {locked ? (
        <View className="flex-row items-center gap-1">
          <Icon as={LockIcon} size={12} className="text-foreground-muted" />
          <Text variant="micro">{t('잠김')}</Text>
        </View>
      ) : hint ? (
        <Text variant="micro">{hint}</Text>
      ) : null}
    </Pressable>
  );
}

/** 문단 끝 근거 번호 [1]. 누르면 근거 주소가 열린다 */
function SourceRefs({ block, indexes }: { block: DocBlock; indexes: readonly number[] }) {
  useLocale();
  if (indexes.length === 0) return null;
  return (
    <>
      {indexes.map((index) => {
        const source = block.sources[index];
        if (!source) return null;
        return (
          <Text
            key={index}
            onPress={() => openUrl(source.url)}
            accessibilityRole="link"
            accessibilityLabel={t('근거 {n}: {title}', { n: index + 1, title: source.title })}
            className="text-label text-primary web:cursor-pointer web:hover:underline">
            {` [${index + 1}]`}
          </Text>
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

/** 마지막으로 고친 사람 한 줄: 「🇰🇷 minjun_k 3일 전 「활동」 고침」. 누르면 그 칸 이력 */
export function DocLastEdit({
  kind,
  id,
  name,
  doc,
  className,
}: {
  kind: DocKind;
  id: number;
  name: string;
  doc: DocView | undefined;
  className?: string;
}) {
  useLocale();
  const router = useRouter();
  const block = lastHumanEdit(doc?.blocks ?? []);
  if (!block) return null;
  const flag = flagEmoji(block.author.countryCode);
  return (
    <Pressable
      onPress={() => router.push(wikiHistoryHref({ kind, id, name, block: block.key }) as Href)}
      accessibilityRole="link"
      className={cn(
        'native:active:opacity-60 min-h-8 flex-row flex-wrap items-center gap-x-1.5 web:hover:opacity-80',
        className
      )}>
      {flag ? <Text className="text-micro">{flag}</Text> : null}
      <Text variant="micro" className="font-semibold text-foreground-muted">
        {authorName(block.author)}
      </Text>
      <Text variant="micro">
        {t('{time} 「{block}」 고침', {
          time: relativeTime(block.updatedAt),
          block: blockLabel(block),
        })}
      </Text>
    </Pressable>
  );
}

/** 소개 글이 아직 없는 문서: 처음 쓰기로 이끈다 */
export function DocEmpty({ kind, id, name }: { kind: DocKind; id: number; name: string }) {
  useLocale();
  const router = useRouter();
  const { isSignedIn } = useAuth();
  return (
    <View className="mt-3 max-w-[720px] gap-3 rounded-xl border border-dashed border-border px-4 py-4">
      <Text variant="bodySm" className="text-foreground-muted">
        {t('아직 소개 글이 없습니다. 근거가 있는 사실로 첫 글을 써 주세요.')}
      </Text>
      <Button
        variant="outline"
        size="sm"
        className="h-11 self-start rounded-full px-4 sm:h-9"
        onPress={() =>
          router.push(
            (isSignedIn
              ? wikiEditHref({ kind, id, name, block: LEAD_KEY })
              : '/(auth)/sign-in') as Href
          )
        }>
        <Icon as={PencilIcon} size={14} className="text-foreground" />
        <Text>{isSignedIn ? t('소개 글 쓰기') : t('로그인하고 쓰기')}</Text>
      </Button>
    </View>
  );
}

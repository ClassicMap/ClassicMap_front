import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Chip } from '@/components/ui/chip';
import { Input } from '@/components/ui/input';
import { ScrollView } from '@/components/ui/scroll-view';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { Text } from '@/components/ui/text';
import { ContributorForm } from '@/features/wiki/components/contributor-form';
import { DiffRows } from '@/features/wiki/components/diff-rows';
import { WikiTopBar } from '@/features/wiki/components/wiki-top-bar';
import { changedCount, diffParagraphs } from '@/features/wiki/lib/diff';
import { authorName, blockLabel, flagEmoji, relativeTime } from '@/features/wiki/lib/format';
import { detailHref, parseDocTarget } from '@/features/wiki/lib/routes';
import { useAuth } from '@/hooks/use-auth';
import { useBreakpoint } from '@/hooks/use-breakpoint';
import {
  isWikiError,
  LEAD_KEY,
  WIKI_LIMITS,
  type DocKind,
  type RevisionSummary,
} from '@/lib/api/wiki';
import { t, useLocale } from '@/lib/i18n';
import {
  useContributor,
  useDoc,
  useRevert,
  useRevision,
  useRevisions,
} from '@/lib/query/hooks/use-wiki';
import { cn } from '@/lib/utils';
import { type Href, useLocalSearchParams, useRouter } from 'expo-router';
import * as React from 'react';
import { ActivityIndicator, Pressable, ScrollView as RNScrollView, View } from 'react-native';

type Compare = 'change' | 'current';

export function DocHistoryScreen() {
  useLocale();
  const params = useLocalSearchParams<{
    kind?: string;
    id?: string;
    name?: string;
    block?: string;
  }>();
  const target = parseDocTarget(params);
  const router = useRouter();
  const { layout } = useBreakpoint();
  const wide = layout === 'desktop' || layout === 'wide';
  const [blockKey, setBlockKey] = React.useState<string>(target?.block ?? LEAD_KEY);
  const [selectedId, setSelectedId] = React.useState<number | null>(null);
  const docQuery = useDoc(target?.kind ?? 'artists', target?.id, !!target, true);
  const revisionsQuery = useRevisions(
    target?.kind ?? 'artists',
    target?.id ?? 0,
    target ? blockKey : null
  );

  const close = () => {
    if (router.canGoBack()) router.back();
    else if (target) router.replace(detailHref(target.kind, target.id) as Href);
    else router.replace('/home' as Href);
  };

  const blocks = docQuery.data?.blocks ?? [];
  const block = blocks.find((item) => item.key === blockKey) ?? null;
  const revisions = revisionsQuery.data ?? [];
  const selected = revisions.find((revision) => revision.id === selectedId) ?? null;
  // 넓은 화면은 처음부터 지금 판을 옆에 펼쳐 둔다
  const shown =
    selected ?? (wide ? (revisions.find((revision) => !revision.hidden) ?? null) : null);

  let content: React.ReactNode;
  if (!target) {
    content = <Message text={t('주소가 잘못되었습니다. 상세 화면에서 다시 열어 주세요.')} />;
  } else if (revisionsQuery.isPending || docQuery.isPending) {
    content = (
      <View className="items-center py-20">
        <ActivityIndicator />
      </View>
    );
  } else if (revisionsQuery.isError) {
    content = (
      <Message text={t('이력을 불러오지 못했습니다. 잠시 뒤 다시 시도해 주세요.')}>
        <Button
          variant="outline"
          className="h-11 self-start rounded-full px-5"
          onPress={() => void revisionsQuery.refetch()}>
          <Text>{t('다시 시도')}</Text>
        </Button>
      </Message>
    );
  } else if (revisions.length === 0) {
    content = (
      <Message
        text={t('아직 고친 이력이 없습니다. 지금 보이는 글은 처음 채운 AI 기본 글입니다.')}
      />
    );
  } else {
    const list = (
      <RevisionList
        revisions={revisions}
        selectedId={shown?.id ?? null}
        onSelect={(revision) => setSelectedId(revision.id)}
      />
    );
    const detail = shown ? (
      <RevisionDetail
        key={shown.id}
        kind={target.kind}
        id={target.id}
        blockKey={blockKey}
        revisions={revisions}
        revision={shown}
        locked={block?.locked ?? false}
        onReverted={() => setSelectedId(null)}
      />
    ) : null;
    content = wide ? (
      <View className="flex-row items-start gap-10">
        <View className="w-[420px]">{list}</View>
        <View className="min-w-0 flex-1">{detail}</View>
      </View>
    ) : selected ? (
      <View className="gap-4">
        <Pressable
          onPress={() => setSelectedId(null)}
          accessibilityRole="button"
          className="native:active:opacity-60 min-h-11 justify-center self-start">
          <Text variant="label" className="text-foreground-muted">
            {t('‹ 판 목록')}
          </Text>
        </Pressable>
        {detail}
      </View>
    ) : (
      list
    );
  }

  return (
    <View className="flex-1 bg-background web:bg-surface-1">
      <WikiTopBar
        back
        overline={target ? `${target.name} · ${t('소개')}` : ''}
        title={t('이력')}
        onClose={close}
      />
      <ScrollView
        className="flex-1"
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        contentContainerClassName={cn('pb-24', wide ? 'px-7 pt-6' : 'px-4 pt-4')}>
        <View className="mx-auto w-full max-w-[1120px] gap-5">
          {blocks.length > 1 ? (
            <RNScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              className={wide ? undefined : '-mx-4'}
              contentContainerClassName={cn('gap-2', !wide && 'px-4')}>
              {blocks.map((item) => (
                <Chip
                  key={item.key}
                  label={blockLabel(item)}
                  count={item.revisionCount}
                  selected={item.key === blockKey}
                  onPress={() => {
                    setBlockKey(item.key);
                    setSelectedId(null);
                  }}
                  className="h-11 px-4"
                />
              ))}
            </RNScrollView>
          ) : null}
          {content}
        </View>
      </ScrollView>
    </View>
  );
}

function Message({ text, children }: { text: string; children?: React.ReactNode }) {
  return (
    <View className="max-w-[720px] gap-4 py-6">
      <Text variant="body" className="text-foreground-muted">
        {text}
      </Text>
      {children}
    </View>
  );
}

function revNoOf(revisions: readonly RevisionSummary[], id: number | null): number | null {
  return revisions.find((revision) => revision.id === id)?.revNo ?? null;
}

function RevisionList({
  revisions,
  selectedId,
  onSelect,
}: {
  revisions: readonly RevisionSummary[];
  selectedId: number | null;
  onSelect: (revision: RevisionSummary) => void;
}) {
  useLocale();
  return (
    <View>
      <Text variant="headline">{t('판 {count}개', { count: revisions.length })}</Text>
      <Text variant="caption" className="mb-3 mt-0.5 text-foreground-muted">
        {t('판을 누르면 그 판에서 바뀐 글을 봅니다.')}
      </Text>
      <View className="border-t border-border">
        {revisions.map((revision) => {
          const selected = revision.id === selectedId;
          const flag = flagEmoji(revision.author.countryCode);
          const revertedTo = revNoOf(revisions, revision.revertedToRevisionId);
          return (
            <Pressable
              key={revision.id}
              onPress={revision.hidden ? undefined : () => onSelect(revision)}
              disabled={revision.hidden}
              accessibilityRole="button"
              accessibilityState={{ selected, disabled: revision.hidden }}
              className={cn(
                'gap-1 border-b border-border px-3 py-3',
                selected ? 'bg-surface-2' : !revision.hidden && 'web:hover:bg-surface-2',
                !revision.hidden && 'native:active:bg-surface-2'
              )}>
              <View className="flex-row items-center gap-2">
                <Text
                  className={cn(
                    'text-headline',
                    revision.hidden ? 'text-foreground-muted' : 'text-foreground'
                  )}>
                  {t('판 {n}', { n: revision.revNo })}
                </Text>
                {revision.current ? <Badge tone="outline" label={t('지금 판')} /> : null}
                {revision.author.kind === 'ai' ? (
                  <Badge tone="outline" label={t('AI 기본 글')} />
                ) : null}
                <Text variant="caption" className="ml-auto text-foreground-muted">
                  {relativeTime(revision.createdAt)}
                </Text>
              </View>
              {revision.hidden ? (
                <Text variant="bodySm" className="text-foreground-muted">
                  {revision.hiddenReason
                    ? t('운영자가 숨긴 판입니다. 사유: {reason}', { reason: revision.hiddenReason })
                    : t('운영자가 숨긴 판입니다.')}
                </Text>
              ) : (
                <>
                  {revision.author.kind !== 'ai' ? (
                    <View className="flex-row items-center gap-1.5">
                      {flag ? <Text className="text-caption">{flag}</Text> : null}
                      <Text variant="caption" className="text-foreground-muted">
                        {authorName(revision.author)}
                      </Text>
                    </View>
                  ) : null}
                  <Text variant="bodySm" className="text-foreground" numberOfLines={2}>
                    {revision.kind === 'revert' && revertedTo !== null ? (
                      <Text className="text-body-sm font-semibold text-foreground">
                        {t('판 {n} 글로 되돌림', { n: revertedTo })}{' '}
                      </Text>
                    ) : null}
                    {revision.summary ??
                      (revision.kind === 'seed'
                        ? t('처음 채운 글')
                        : revision.kind === 'create'
                          ? t('새 칸을 만듦')
                          : '')}
                    {revision.charsAdded || revision.charsRemoved ? (
                      <Text className="text-caption text-foreground-muted">
                        {`  +${revision.charsAdded} −${revision.charsRemoved}`}
                      </Text>
                    ) : null}
                  </Text>
                </>
              )}
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/** 고른 판 바로 앞의 볼 수 있는 판(숨긴 판은 본문을 못 읽어 건너뛴다) */
function previousVisible(
  revisions: readonly RevisionSummary[],
  revision: RevisionSummary
): RevisionSummary | null {
  const older = revisions
    .filter((item) => item.revNo < revision.revNo && !item.hidden)
    .sort((a, b) => b.revNo - a.revNo);
  return older[0] ?? null;
}

function RevisionDetail({
  kind,
  id,
  blockKey,
  revisions,
  revision,
  locked,
  onReverted,
}: {
  kind: DocKind;
  id: number;
  blockKey: string;
  revisions: readonly RevisionSummary[];
  revision: RevisionSummary;
  locked: boolean;
  onReverted: () => void;
}) {
  useLocale();
  const router = useRouter();
  const { user, isSignedIn } = useAuth();
  const current = revisions.find((item) => item.current) ?? null;
  const isCurrent = revision.current;
  const [compare, setCompare] = React.useState<Compare>('change');
  const before =
    compare === 'current' && !isCurrent ? revision : previousVisible(revisions, revision);
  const after = compare === 'current' && !isCurrent ? current : revision;
  const beforeQuery = useRevision(before?.id ?? null);
  const afterQuery = useRevision(after?.id ?? null);
  const [reverting, setReverting] = React.useState(false);

  const rows = React.useMemo(() => {
    if (!afterQuery.data) return null;
    if (before && !beforeQuery.data) return null;
    const left = beforeQuery.data?.paragraphs.map((paragraph) => paragraph.text) ?? [];
    const right = afterQuery.data.paragraphs.map((paragraph) => paragraph.text);
    return diffParagraphs(before ? left : [], right);
  }, [afterQuery.data, before, beforeQuery.data]);
  const titleChanged =
    before &&
    beforeQuery.data &&
    afterQuery.data &&
    beforeQuery.data.title !== afterQuery.data.title
      ? { from: beforeQuery.data.title, to: afterQuery.data.title }
      : null;
  const failed = afterQuery.isError || beforeQuery.isError;

  const heading = before
    ? t('판 {from} → 판 {to}', { from: before.revNo, to: after?.revNo ?? revision.revNo })
    : t('판 {n} (첫 판)', { n: revision.revNo });

  return (
    <View className="gap-4">
      <View className="flex-row flex-wrap items-center gap-x-3 gap-y-2">
        <Text variant="title3">{heading}</Text>
        {rows ? (
          <Text variant="caption" className="text-foreground-muted">
            {t('바뀐 문단 {count}개', { count: changedCount(rows) })}
          </Text>
        ) : null}
        {!isCurrent && current && isSignedIn && !locked ? (
          <Button
            variant="outline"
            className="ml-auto h-11 rounded-full px-4 sm:h-9"
            onPress={() => {
              setCompare('current');
              setReverting(true);
            }}>
            <Text>{t('판 {n} 글로 되돌리기', { n: revision.revNo })}</Text>
          </Button>
        ) : null}
      </View>
      {!isCurrent && current ? (
        <SegmentedControl
          value={compare}
          // 되돌리기 창이 열린 동안은 그 창의 설명이 맞도록 지금 판과 비교만 보인다
          onChange={(next) => {
            setCompare(next);
            if (next === 'change') setReverting(false);
          }}
          accessibilityLabel={t('비교할 판')}
          options={[
            { value: 'change' as const, label: t('이 판에서 바뀐 것') },
            { value: 'current' as const, label: t('지금 판(판 {n})과 비교', { n: current.revNo }) },
          ]}
        />
      ) : null}
      {titleChanged ? (
        <Text variant="bodySm" className="text-foreground">
          {t('칸 이름: 「{from}」 → 「{to}」', {
            from: titleChanged.from ?? '',
            to: titleChanged.to ?? '',
          })}
        </Text>
      ) : null}
      {failed ? (
        <Text variant="bodySm" className="text-foreground-muted">
          {t('이 판의 글을 불러오지 못했습니다. 숨겨졌을 수 있습니다.')}
        </Text>
      ) : rows ? (
        <DiffRows rows={rows} />
      ) : (
        <View className="items-center py-10">
          <ActivityIndicator />
        </View>
      )}
      {reverting && current && user ? (
        <RevertPanel
          kind={kind}
          id={id}
          blockKey={blockKey}
          userId={user.id}
          revision={revision}
          current={current}
          nextRevNo={Math.max(...revisions.map((item) => item.revNo)) + 1}
          onCancel={() => setReverting(false)}
          onDone={() => {
            setReverting(false);
            onReverted();
          }}
          onLogin={() => router.push('/(auth)/sign-in')}
        />
      ) : null}
    </View>
  );
}

function RevertPanel({
  kind,
  id,
  blockKey,
  userId,
  revision,
  current,
  nextRevNo,
  onCancel,
  onDone,
  onLogin,
}: {
  kind: DocKind;
  id: number;
  blockKey: string;
  userId: string;
  revision: RevisionSummary;
  current: RevisionSummary;
  nextRevNo: number;
  onCancel: () => void;
  onDone: () => void;
  onLogin: () => void;
}) {
  useLocale();
  const [reason, setReason] = React.useState('');
  const [error, setError] = React.useState<string | null>(null);
  const [needsLogin, setNeedsLogin] = React.useState(false);
  const [askProfile, setAskProfile] = React.useState(false);
  const revert = useRevert(kind, id, blockKey);
  const contributor = useContributor(userId);

  const submit = () => {
    setError(null);
    setNeedsLogin(false);
    revert.mutate(
      { revisionId: revision.id, baseRevisionId: current.id, reason: reason.trim() || null },
      {
        onSuccess: onDone,
        onError: (err) => {
          if (!isWikiError(err)) setError(t('되돌리지 못했습니다. 잠시 뒤 다시 시도해 주세요.'));
          else if (err.code === 'needs_profile' || err.code === 'terms_outdated')
            setAskProfile(true);
          else if (err.code === 'unauthorized') setNeedsLogin(true);
          else if (err.code === 'conflict')
            setError(
              t(
                '그사이 다른 사람이 새 판을 저장했습니다. 목록을 새로 불러왔으니 다시 확인해 주세요.'
              )
            );
          else if (err.code === 'locked')
            setError(t('운영자가 이 칸을 잠가 지금은 되돌릴 수 없습니다.'));
          else if (err.code === 'invalid' && err.message) setError(err.message);
          else if (err.code === 'network')
            setError(t('인터넷 연결을 확인한 뒤 다시 시도해 주세요.'));
          else setError(t('되돌리지 못했습니다. 잠시 뒤 다시 시도해 주세요.'));
        },
      }
    );
  };

  if (askProfile) {
    return (
      <ContributorForm
        userId={userId}
        current={contributor.data ?? null}
        onCancel={() => setAskProfile(false)}
        onDone={() => {
          setAskProfile(false);
          submit();
        }}
      />
    );
  }

  return (
    <View className="max-w-[560px] gap-3 rounded-2xl border border-border bg-surface-1 p-5 web:bg-surface-2">
      <Text variant="headline">{t('판 {n} 글로 되돌리기', { n: revision.revNo })}</Text>
      <Text variant="bodySm" className="text-foreground">
        {t(
          '판 {n}의 글이 새 판(판 {next})으로 다시 올라갑니다. 지금 판(판 {current})은 지워지지 않고 이력에 남습니다. 위 비교에서 파란 줄(지금 판에만 있는 글)이 빠지고 빨간 줄(판 {n}의 글)이 돌아옵니다.',
          {
            n: revision.revNo,
            next: nextRevNo,
            current: current.revNo,
          }
        )}
      </Text>
      <Text variant="label" className="mt-1 text-foreground">
        {t('되돌리는 이유 (선택)')}
      </Text>
      <Input
        value={reason}
        onChangeText={setReason}
        placeholder={t('예: 근거 없는 문단 추가')}
        maxLength={WIKI_LIMITS.reasonChars}
        accessibilityLabel={t('되돌리는 이유')}
        className="h-11"
      />
      {error ? (
        <Text accessibilityRole="alert" variant="caption" className="text-destructive">
          {error}
        </Text>
      ) : null}
      {needsLogin ? (
        <View className="flex-row items-center gap-3">
          <Text variant="caption" className="flex-1 text-destructive">
            {t('로그인이 풀렸습니다. 다시 로그인해 주세요.')}
          </Text>
          <Button size="sm" className="h-9 rounded-full px-4" onPress={onLogin}>
            <Text>{t('로그인')}</Text>
          </Button>
        </View>
      ) : null}
      <View className="flex-row justify-end gap-2">
        <Button variant="outline" className="h-11 rounded-full px-5" onPress={onCancel}>
          <Text>{t('취소')}</Text>
        </Button>
        <Button className="h-11 rounded-full px-5" onPress={submit} disabled={revert.isPending}>
          <Text>{revert.isPending ? t('되돌리는 중…') : t('되돌리기')}</Text>
        </Button>
      </View>
    </View>
  );
}

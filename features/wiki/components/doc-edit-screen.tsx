import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { Input } from '@/components/ui/input';
import { ScrollView } from '@/components/ui/scroll-view';
import { Text } from '@/components/ui/text';
import { ContributorForm } from '@/features/wiki/components/contributor-form';
import { DiffRows } from '@/features/wiki/components/diff-rows';
import { WikiTopBar } from '@/features/wiki/components/wiki-top-bar';
import {
  attachSource,
  charCount,
  checkDraft,
  checkSourceUrl,
  defaultSourceTitle,
  detachSource,
  draftChanged,
  draftFromBlock,
  draftPayload,
  insertParagraph,
  moveParagraph,
  paragraphState,
  removeParagraph,
  splitBlankLines,
  blankLineBreaks,
  updateParagraphText,
  type Draft,
  type DraftParagraph,
  type DraftProblem,
} from '@/features/wiki/lib/draft';
import { diffParagraphs } from '@/features/wiki/lib/diff';
import { authorName } from '@/features/wiki/lib/format';
import { detailHref, parseDocTarget } from '@/features/wiki/lib/routes';
import { useAuth } from '@/hooks/use-auth';
import { useBreakpoint } from '@/hooks/use-breakpoint';
import {
  isWikiError,
  LEAD_KEY,
  WIKI_LIMITS,
  type BlockKey,
  type DocBlock,
  type DocKind,
  type DocSource,
  type WikiApiError,
} from '@/lib/api/wiki';
import { t, useLocale } from '@/lib/i18n';
import { useContributor, useDoc, useSaveBlock } from '@/lib/query/hooks/use-wiki';
import { cn } from '@/lib/utils';
import { Alert } from '@/lib/utils/alert';
import { type Href, useLocalSearchParams, usePreventRemove, useRouter } from 'expo-router';
import {
  ArrowDownIcon,
  ArrowUpIcon,
  LockIcon,
  PlusIcon,
  Trash2Icon,
  XIcon,
} from 'lucide-react-native';
import * as React from 'react';
import { ActivityIndicator, Pressable, TextInput, View } from 'react-native';

/** 이 이름은 상세 화면에 이미 있는 칸이라 새 칸 이름으로 쓰지 않는다 */
const RESERVED_TITLES: Record<DocKind, readonly string[]> = {
  artists: ['요약', '소개', '연주 스타일'],
  composers: ['요약', '소개', '생애', '음악', '평판과 영향'],
};

function problemMessage(problem: DraftProblem): string {
  switch (problem.kind) {
    case 'empty':
      return t('글이 비어 있습니다. 문단을 하나 이상 써 주세요.');
    case 'title_missing':
      return t('칸 이름을 써 주세요.');
    case 'title_too_long':
      return t('칸 이름은 {count}자까지 쓸 수 있습니다.', { count: WIKI_LIMITS.sectionTitleChars });
    case 'too_many_paragraphs':
      return t('문단은 {count}개까지 쓸 수 있습니다. 문단을 합치거나 새 칸으로 나눠 주세요.', {
        count: WIKI_LIMITS.paragraphs,
      });
    case 'paragraph_too_long':
      return t('한 문단은 {max}자까지 쓸 수 있습니다(지금 {count}자). 문단을 나눠 주세요.', {
        max: WIKI_LIMITS.paragraphChars,
        count: problem.length,
      });
    case 'too_many_sources':
      return t('근거는 한 칸에 {count}개까지 붙일 수 있습니다.', { count: WIKI_LIMITS.sources });
    case 'summary_too_long':
      return t('고친 내용 한 줄은 {count}자까지 쓸 수 있습니다.', {
        count: WIKI_LIMITS.summaryChars,
      });
    case 'lead_too_long':
      return t('요약이 너무 깁니다. 일부를 새 칸으로 옮겨 주세요.');
  }
}

/** 저장이 거절됐을 때 보일 글. 충돌·프로필·로그인은 따로 다룬다 */
function saveErrorMessage(error: WikiApiError): string {
  switch (error.code) {
    case 'rate_limited':
      return t(
        '가입하고 7일 동안은 하루 {count}번까지 저장할 수 있습니다. 쓴 글은 이 화면을 닫기 전까지 남아 있으니, 복사해 두었다가 내일 다시 저장해 주세요.',
        { count: 20 }
      );
    case 'locked':
      return t('운영자가 이 칸을 잠가 지금은 고칠 수 없습니다. 쓴 글은 복사해 두세요.');
    case 'invalid':
      return error.message
        ? t('저장하지 못했습니다: {reason}', { reason: error.message })
        : t('저장하지 못했습니다. 글을 확인해 주세요.');
    case 'not_found':
      return t('이 칸을 찾을 수 없습니다. 상세 화면에서 다시 열어 주세요.');
    case 'network':
      return t('인터넷 연결을 확인한 뒤 다시 저장해 주세요.');
    default:
      return t('저장하지 못했습니다. 잠시 뒤 다시 저장해 주세요.');
  }
}

export function DocEditScreen() {
  useLocale();
  const params = useLocalSearchParams<{
    kind?: string;
    id?: string;
    name?: string;
    block?: string;
  }>();
  const target = parseDocTarget(params);
  // 편집기를 연 계정. 한 번 열리면 로그인 상태·문서가 바뀌어도 편집기를 내리지 않는다(쓴 글 보존)
  const [editorOpened, setEditorOpened] = React.useState<string | null>(null);
  const router = useRouter();
  const { user, isSignedIn, loading: authLoading } = useAuth();
  const userId = user?.id ?? null;
  const contributorQuery = useContributor(userId);
  const docQuery = useDoc(target?.kind ?? 'artists', target?.id, !!target, true);

  const close = React.useCallback(() => {
    if (router.canGoBack()) router.back();
    else if (target) router.replace(detailHref(target.kind, target.id) as Href);
    else router.replace('/home' as Href);
  }, [router, target]);

  const title = target
    ? target.block === null
      ? t('새 칸 추가')
      : target.block === LEAD_KEY
        ? t('요약 편집')
        : t('{block} 편집', {
            block:
              docQuery.data?.blocks.find((block) => block.key === target.block)?.title ?? t('칸'),
          })
    : t('편집');

  let body: React.ReactNode = null;
  let editor: React.ReactNode = null;
  if (!target) {
    body = <Notice text={t('주소가 잘못되었습니다. 상세 화면에서 다시 열어 주세요.')} />;
  } else if (!editorOpened && authLoading) {
    body = <Loading />;
  } else if (!editorOpened && (!isSignedIn || !userId)) {
    body = (
      <Notice text={t('로그인하면 누구나 소개 글을 고칠 수 있습니다.')}>
        <Button
          className="h-11 self-start rounded-full px-5"
          onPress={() => router.push('/(auth)/sign-in')}>
          <Text>{t('로그인')}</Text>
        </Button>
      </Notice>
    );
  } else if (
    !editorOpened &&
    (docQuery.isPending ||
      (docQuery.isFetching && !docQuery.isFetchedAfterMount) ||
      contributorQuery.isPending)
  ) {
    body = <Loading />;
  } else if (!editorOpened && (docQuery.isError || contributorQuery.isError || !docQuery.data)) {
    body = (
      <Notice text={t('문서를 불러오지 못했습니다. 잠시 뒤 다시 시도해 주세요.')}>
        <Button
          variant="outline"
          className="h-11 self-start rounded-full px-5"
          onPress={() => {
            void docQuery.refetch();
            void contributorQuery.refetch();
          }}>
          <Text>{t('다시 시도')}</Text>
        </Button>
      </Notice>
    );
  } else {
    const blocks = docQuery.data?.blocks ?? [];
    const base = target.block ? (blocks.find((block) => block.key === target.block) ?? null) : null;
    // 편집기가 한 번 열리면 저장 실패 뒤 다시 받은 문서가 잠김·오류여도 쓴 글을 지우지 않는다.
    // 잠김·충돌은 편집기 안 알림으로 보여 준다
    if (!editorOpened && target.block && target.block !== LEAD_KEY && !base) {
      body = <Notice text={t('이 칸을 찾을 수 없습니다. 상세 화면에서 다시 열어 주세요.')} />;
    } else if (!editorOpened && base?.locked) {
      body = <Notice icon text={t('운영자가 이 칸을 잠가 지금은 고칠 수 없습니다.')} />;
    } else {
      if (!editorOpened && userId) setEditorOpened(userId);
      editor = (
        <Editor
          key={`${target.kind}-${target.id}-${target.block ?? 'new'}`}
          kind={target.kind}
          id={target.id}
          name={target.name}
          blockKey={target.block}
          base={base}
          existingTitles={blocks
            .filter((block) => block.key !== LEAD_KEY)
            .map((block) => block.title ?? '')}
          userId={userId ?? editorOpened ?? ''}
          contributor={contributorQuery.data}
          onClose={close}
        />
      );
    }
  }

  return (
    <View className="flex-1 bg-background web:bg-surface-1">
      {/* 편집기는 저장 단추가 있는 머리를 스스로 그린다 */}
      {editor ?? (
        <>
          <WikiTopBar overline={target?.name ?? ''} title={title} onClose={close} />
          {body}
        </>
      )}
    </View>
  );
}

function Loading() {
  return (
    <View className="flex-1 items-center justify-center py-20">
      <ActivityIndicator />
    </View>
  );
}

function Notice({
  text,
  icon,
  children,
}: {
  text: string;
  icon?: boolean;
  children?: React.ReactNode;
}) {
  return (
    <View className="mx-auto w-full max-w-[720px] gap-4 px-4 py-10">
      <View className="flex-row items-center gap-2">
        {icon ? <Icon as={LockIcon} size={16} className="text-foreground-muted" /> : null}
        <Text variant="body" className="flex-1 text-foreground">
          {text}
        </Text>
      </View>
      {children}
    </View>
  );
}

type Banner =
  | { kind: 'problem'; text: string; paragraphId?: string }
  | { kind: 'error'; text: string }
  | { kind: 'signed_out' }
  | { kind: 'conflict'; current: DocBlock };

function Editor({
  kind,
  id,
  name,
  blockKey,
  base: initialBase,
  existingTitles,
  userId,
  contributor,
  onClose,
}: {
  kind: DocKind;
  id: number;
  name: string;
  blockKey: BlockKey | null;
  base: DocBlock | null;
  existingTitles: readonly string[];
  userId: string;
  contributor: ReturnType<typeof useContributor>['data'];
  onClose: () => void;
}) {
  useLocale();
  const router = useRouter();
  const { layout } = useBreakpoint();
  const wide = layout === 'desktop' || layout === 'wide';
  const isLead = blockKey === LEAD_KEY;
  const isNew = blockKey === null;

  // 고치기 시작한 판. 충돌 뒤 「내 글로 저장」을 고르면 새 판으로 바꾼다
  const [base, setBase] = React.useState<DocBlock | null>(initialBase);
  const [draft, setDraft] = React.useState<Draft>(() => draftFromBlock(initialBase));
  const [sourceFor, setSourceFor] = React.useState<string | null>(null);
  const [banner, setBanner] = React.useState<Banner | null>(null);
  const [showRules, setShowRules] = React.useState(false);
  const [askProfile, setAskProfile] = React.useState(
    !contributor || !contributor.termsCurrent ? 'first' : null
  );
  const [saved, setSaved] = React.useState(false);
  const retryAfterProfile = React.useRef(false);
  const save = useSaveBlock(kind, id);
  const scrollRef = React.useRef<React.ComponentRef<typeof ScrollView>>(null);

  const changed = React.useMemo(() => draftChanged(draft, base), [draft, base]);
  const dirty = changed && !saved;

  // 고친 글이 있으면 닫기·뒤로·새로고침 전에 묻는다(웹 새로고침은 브라우저가 묻는다).
  // 버리기를 고르면 막기를 먼저 풀고, 풀린 렌더 뒤에 막혔던 이동을 다시 한다
  const [discarded, setDiscarded] = React.useState(false);
  const pendingLeave = React.useRef<(() => void) | null>(null);
  usePreventRemove(dirty && !discarded, ({ repeat }) => {
    Alert.alert(t('고친 글을 버릴까요?'), t('저장하지 않은 글은 사라집니다.'), [
      { text: t('계속 고치기'), style: 'cancel' },
      {
        text: t('버리기'),
        style: 'destructive',
        onPress: () => {
          pendingLeave.current = repeat;
          setDiscarded(true);
        },
      },
    ]);
  });
  React.useEffect(() => {
    if (!discarded || !pendingLeave.current) return;
    const leave = pendingLeave.current;
    pendingLeave.current = null;
    leave();
  }, [discarded]);

  const sectionTitleProblem = React.useMemo(() => {
    if (isLead) return null;
    const title = draft.title.trim();
    if (!title) return null;
    if (charCount(title) > WIKI_LIMITS.sectionTitleChars) {
      return t('칸 이름은 {count}자까지 쓸 수 있습니다.', { count: WIKI_LIMITS.sectionTitleChars });
    }
    const own = base?.title ?? null;
    const taken =
      RESERVED_TITLES[kind].includes(title) ||
      existingTitles.some((existing) => existing === title && existing !== own);
    return taken ? t('같은 이름의 칸이 이미 있습니다. 다른 이름을 써 주세요.') : null;
  }, [base?.title, draft.title, existingTitles, isLead, kind]);

  const submit = React.useCallback(
    (baseOverride?: DocBlock) => {
      const from = baseOverride ?? base;
      // 한 문단 안에 빈 줄이 남아 있으면 저장 전에 문단으로 나눈다(화면에도 그대로 보인다)
      const ready = splitBlankLines(draft);
      if (ready !== draft) setDraft(ready);
      const problem = checkDraft(ready, blockKey);
      if (problem) {
        setBanner({
          kind: 'problem',
          text: problemMessage(problem),
          paragraphId: problem.kind === 'paragraph_too_long' ? problem.paragraphId : undefined,
        });
        scrollRef.current?.scrollTo({ y: 0, animated: true });
        return;
      }
      if (sectionTitleProblem) {
        setBanner({ kind: 'problem', text: sectionTitleProblem });
        scrollRef.current?.scrollTo({ y: 0, animated: true });
        return;
      }
      setBanner(null);
      const payload = draftPayload(ready, blockKey);
      save.mutate(
        { key: blockKey, input: { ...payload, baseRevisionId: from?.revisionId ?? null } },
        {
          onSuccess: () => {
            setSaved(true);
          },
          onError: (error) => {
            if (!isWikiError(error)) {
              setBanner({
                kind: 'error',
                text: t('저장하지 못했습니다. 잠시 뒤 다시 저장해 주세요.'),
              });
            } else if (error.code === 'needs_profile' || error.code === 'terms_outdated') {
              retryAfterProfile.current = true;
              setAskProfile('first');
            } else if (error.code === 'unauthorized') {
              setBanner({ kind: 'signed_out' });
            } else if (error.code === 'conflict' && error.current) {
              setBanner({ kind: 'conflict', current: error.current });
            } else {
              setBanner({ kind: 'error', text: saveErrorMessage(error) });
            }
            scrollRef.current?.scrollTo({ y: 0, animated: true });
          },
        }
      );
    },
    [base, blockKey, draft, save, sectionTitleProblem]
  );

  // 저장되면 막기를 푼 뒤 상세로 돌아간다(막기가 풀리는 렌더 뒤에 닫아야 묻지 않는다)
  React.useEffect(() => {
    if (saved) onClose();
  }, [saved, onClose]);

  const onProfileDone = () => {
    setAskProfile(null);
    if (retryAfterProfile.current) {
      retryAfterProfile.current = false;
      submit();
    }
  };

  if (askProfile) {
    return (
      <>
        <WikiTopBar overline={name} title={t('기여자 정보')} onClose={onClose} />
        <ScrollView
          className="flex-1"
          keyboardShouldPersistTaps="handled"
          contentContainerClassName="px-4 py-8">
          <ContributorForm
            userId={userId}
            current={contributor ?? null}
            onDone={onProfileDone}
            onCancel={onClose}
          />
        </ScrollView>
      </>
    );
  }

  const blockName = isNew ? t('새 칸') : isLead ? t('요약') : (base?.title ?? t('칸'));
  const saving = save.isPending || saved;
  const saveButton = (
    <Button
      className="h-11 rounded-full px-5 sm:h-9"
      onPress={() => submit()}
      disabled={!changed || saving}
      accessibilityHint={changed ? undefined : t('고친 곳이 없어 저장할 수 없습니다')}>
      <Text>{saving ? t('저장 중…') : t('저장')}</Text>
    </Button>
  );

  const intro = isNew
    ? t('새 칸을 만듭니다. 칸 이름은 상세 화면의 칸 줄에 보입니다.')
    : base?.revisionId
      ? t('판 {rev} 글을 고치는 중입니다. 문단마다 근거 주소를 붙이면 문장 끝에 번호가 달립니다.', {
          rev: base.revNo,
        })
      : t('지금 보이는 글을 고칩니다. 문단마다 근거 주소를 붙이면 문장 끝에 번호가 달립니다.');

  const editorColumn = (
    <View className="min-w-0 flex-1 gap-4">
      <Text variant="bodySm" className="text-foreground-muted">
        {intro}
      </Text>
      {banner ? (
        <EditorBanner
          banner={banner}
          draft={draft}
          onDismiss={() => setBanner(null)}
          onLogin={() => router.push('/(auth)/sign-in')}
          onOverwrite={(current) => {
            setBase(current);
            setBanner(null);
            submit(current);
          }}
          onRestart={(current) => {
            setBase(current);
            setDraft(draftFromBlock(current));
            setBanner(null);
          }}
        />
      ) : null}
      {!isLead ? (
        <View className="gap-1.5">
          <Text variant="label" className="text-foreground">
            {t('칸 이름')}
          </Text>
          <Input
            value={draft.title}
            onChangeText={(title) => setDraft((current) => ({ ...current, title }))}
            placeholder={kind === 'artists' ? t('예: 연주와 평가') : t('예: 대표 작품')}
            maxLength={WIKI_LIMITS.sectionTitleChars + 10}
            aria-invalid={!!sectionTitleProblem}
            accessibilityLabel={t('칸 이름')}
            className="h-11"
          />
          {sectionTitleProblem ? (
            <Text variant="caption" accessibilityRole="alert" className="text-destructive">
              {sectionTitleProblem}
            </Text>
          ) : null}
        </View>
      ) : null}
      {draft.paragraphs.map((paragraph, index) => (
        <ParagraphCard
          key={paragraph.id}
          index={index}
          count={draft.paragraphs.length}
          paragraph={paragraph}
          sources={draft.sources}
          state={paragraphState(paragraph, base)}
          highlighted={banner?.kind === 'problem' && banner.paragraphId === paragraph.id}
          addingSource={sourceFor === paragraph.id}
          onChangeText={(text) => {
            // 빈 줄이 든 글을 붙여 넣으면 바로 문단을 나눈다. 치는 중에는 나누지 않고(커서가 엉뚱한
            // 문단에 남지 않게) 칸을 떠날 때나 저장할 때 나눈다
            const pasted =
              text.length - paragraph.text.length > 1 &&
              blankLineBreaks(text) > blankLineBreaks(paragraph.text);
            setDraft((current) => {
              const next = updateParagraphText(current, paragraph.id, text);
              return pasted ? splitBlankLines(next, paragraph.id) : next;
            });
          }}
          onBlur={() => setDraft((current) => splitBlankLines(current, paragraph.id))}
          onRemove={() => {
            const remove = () => setDraft((current) => removeParagraph(current, paragraph.id));
            if (!paragraph.text.trim()) remove();
            else {
              Alert.alert(t('이 문단을 지울까요?'), undefined, [
                { text: t('취소'), style: 'cancel' },
                { text: t('지우기'), style: 'destructive', onPress: remove },
              ]);
            }
          }}
          onMove={(delta) => setDraft((current) => moveParagraph(current, paragraph.id, delta))}
          onDetach={(sourceIndex) =>
            setDraft((current) => detachSource(current, paragraph.id, sourceIndex))
          }
          onToggleSource={() =>
            setSourceFor((current) => (current === paragraph.id ? null : paragraph.id))
          }
          onAttach={(source) => {
            setDraft((current) => attachSource(current, paragraph.id, source));
            setSourceFor(null);
          }}
        />
      ))}
      <Pressable
        onPress={() => {
          if (draft.paragraphs.length >= WIKI_LIMITS.paragraphs) {
            setBanner({ kind: 'problem', text: problemMessage({ kind: 'too_many_paragraphs' }) });
            return;
          }
          setDraft((current) => insertParagraph(current).draft);
        }}
        accessibilityRole="button"
        className="native:active:opacity-60 min-h-12 flex-row items-center justify-center gap-1.5 rounded-xl border border-dashed border-border-strong web:hover:bg-surface-2">
        <Icon as={PlusIcon} size={16} className="text-foreground-muted" />
        <Text variant="label" className="text-foreground-muted">
          {t('문단 추가')}
        </Text>
      </Pressable>
      <View className="mt-2 gap-1.5">
        <Text variant="label" className="text-foreground">
          {t('고친 내용 한 줄 (선택)')}
        </Text>
        <Input
          value={draft.summary}
          onChangeText={(summary) => setDraft((current) => ({ ...current, summary }))}
          placeholder={t('예: 카네기홀 독주회 추가, 협연 문장 다듬음')}
          maxLength={WIKI_LIMITS.summaryChars}
          accessibilityLabel={t('고친 내용 한 줄')}
          className="h-11"
        />
      </View>
      <Text variant="caption" className="text-foreground-subtle">
        {contributor?.showFlag === false
          ? t(
              '저장하면 바로 화면에 보이고, 글은 CC BY-SA 4.0으로 공개됩니다. 고친 사람으로 닉네임이 표시됩니다.'
            )
          : t(
              '저장하면 바로 화면에 보이고, 글은 CC BY-SA 4.0으로 공개됩니다. 고친 사람으로 닉네임과 나라가 표시됩니다.'
            )}{' '}
        {!wide ? (
          <Text
            onPress={() => setShowRules((value) => !value)}
            accessibilityRole="button"
            className="text-caption text-primary">
            {showRules ? t('규칙 닫기') : t('규칙 보기')}
          </Text>
        ) : null}
      </Text>
      {!wide && showRules ? <RulesCard /> : null}
      {!wide ? <View className="mt-2 flex-row justify-end">{saveButton}</View> : null}
    </View>
  );

  return (
    <>
      <WikiTopBar
        overline={name}
        title={isNew ? t('새 칸 추가') : t('{block} 편집', { block: blockName })}
        onClose={onClose}
        actions={
          <View className="flex-row gap-2">
            {wide ? (
              <Button variant="outline" className="h-9 rounded-full px-4" onPress={onClose}>
                <Text>{t('취소')}</Text>
              </Button>
            ) : null}
            {saveButton}
          </View>
        }
      />
      <ScrollView
        ref={scrollRef}
        className="flex-1"
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        automaticallyAdjustKeyboardInsets
        contentContainerClassName={cn('pb-24', wide ? 'px-7 pt-6' : 'px-4 pt-4')}>
        <View className={cn('mx-auto w-full max-w-[1120px]', wide && 'flex-row items-start gap-8')}>
          {editorColumn}
          {wide ? (
            <View className="w-80 gap-4">
              <RulesCard />
            </View>
          ) : null}
        </View>
      </ScrollView>
    </>
  );
}

function RulesCard() {
  useLocale();
  const rules = [
    t('문장은 「~다」체로 씁니다.'),
    t('사실에는 근거 주소를 붙입니다.'),
    t('「대표작이다」 같은 평가는 누가 한 말인지 밝힐 때만 씁니다.'),
    t('위키백과에서 옮긴 문단은 그 문서를 근거로 붙입니다.'),
    t('나무위키 글은 옮겨 올 수 없습니다.'),
  ];
  return (
    <View className="gap-2 rounded-xl border border-border bg-surface-1 p-4 web:bg-surface-2">
      <Text variant="headline">{t('이 칸의 규칙')}</Text>
      {rules.map((rule) => (
        <View key={rule} className="flex-row gap-2">
          <Text variant="bodySm" className="text-foreground-muted">
            •
          </Text>
          <Text variant="bodySm" className="flex-1 text-foreground">
            {rule}
          </Text>
        </View>
      ))}
    </View>
  );
}

function EditorBanner({
  banner,
  draft,
  onDismiss,
  onLogin,
  onOverwrite,
  onRestart,
}: {
  banner: Banner;
  draft: Draft;
  onDismiss: () => void;
  onLogin: () => void;
  onOverwrite: (current: DocBlock) => void;
  onRestart: (current: DocBlock) => void;
}) {
  useLocale();
  const [showDiff, setShowDiff] = React.useState(false);
  if (banner.kind === 'conflict') {
    const current = banner.current;
    const rows = showDiff
      ? diffParagraphs(
          current.paragraphs.map((paragraph) => paragraph.text),
          draftPayload(draft, current.key).paragraphs.map((paragraph) => paragraph.text)
        )
      : [];
    return (
      <View
        accessibilityRole="alert"
        className="gap-3 rounded-xl border border-primary/50 bg-primary/10 p-4">
        <Text variant="headline">{t('고치는 동안 다른 사람이 먼저 저장했습니다')}</Text>
        <Text variant="bodySm" className="text-foreground">
          {t(
            '{author}님이 새 판(판 {rev})을 저장했습니다. 내 글은 그대로 남아 있습니다. 어떻게 할지 골라 주세요.',
            {
              author: authorName(current.author),
              rev: current.revNo,
            }
          )}
        </Text>
        <View className="flex-row flex-wrap gap-2">
          <Button
            variant="outline"
            size="sm"
            className="h-11 rounded-full px-4 sm:h-9"
            onPress={() => setShowDiff((value) => !value)}>
            <Text>
              {showDiff ? t('비교 닫기') : t('새 판과 내 글 비교', { rev: current.revNo })}
            </Text>
          </Button>
          <Button
            size="sm"
            className="h-11 rounded-full px-4 sm:h-9"
            onPress={() => onOverwrite(current)}>
            <Text>{t('내 글로 저장')}</Text>
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="h-11 rounded-full px-4 sm:h-9"
            onPress={() =>
              Alert.alert(
                t('판 {rev}에서 다시 고칠까요?', { rev: current.revNo }),
                t('지금까지 쓴 글은 사라집니다.'),
                [
                  { text: t('취소'), style: 'cancel' },
                  {
                    text: t('다시 고치기'),
                    style: 'destructive',
                    onPress: () => onRestart(current),
                  },
                ]
              )
            }>
            <Text>{t('판 {rev}에서 다시 고치기', { rev: current.revNo })}</Text>
          </Button>
        </View>
        {showDiff ? (
          <View className="gap-2">
            <Text variant="caption" className="text-foreground-muted">
              {t(
                '빨간 줄은 판 {rev}에만 있고, 파란 줄은 내 글에만 있습니다. 「내 글로 저장」하면 빨간 줄이 사라집니다.',
                {
                  rev: current.revNo,
                }
              )}
            </Text>
            <DiffRows rows={rows} />
          </View>
        ) : null}
      </View>
    );
  }
  const text =
    banner.kind === 'signed_out'
      ? t('로그인이 풀렸습니다. 다시 로그인한 뒤 저장해 주세요. 쓴 글은 그대로 있습니다.')
      : banner.text;
  return (
    <View
      accessibilityRole="alert"
      className="flex-row items-start gap-3 rounded-xl border border-destructive/40 bg-destructive/10 p-4">
      <Text variant="bodySm" className="flex-1 text-foreground">
        {text}
      </Text>
      {banner.kind === 'signed_out' ? (
        <Button size="sm" className="h-9 rounded-full px-4" onPress={onLogin}>
          <Text>{t('로그인')}</Text>
        </Button>
      ) : (
        <Pressable
          onPress={onDismiss}
          accessibilityRole="button"
          accessibilityLabel={t('닫기')}
          hitSlop={12}>
          <Icon as={XIcon} size={16} className="text-foreground-muted" />
        </Pressable>
      )}
    </View>
  );
}

function ParagraphCard({
  index,
  count,
  paragraph,
  sources,
  state,
  highlighted,
  addingSource,
  onChangeText,
  onBlur,
  onRemove,
  onMove,
  onDetach,
  onToggleSource,
  onAttach,
}: {
  index: number;
  count: number;
  paragraph: DraftParagraph;
  sources: readonly DocSource[];
  state: 'same' | 'edited' | 'new';
  highlighted: boolean;
  addingSource: boolean;
  onChangeText: (text: string) => void;
  onBlur: () => void;
  onRemove: () => void;
  onMove: (delta: -1 | 1) => void;
  onDetach: (sourceIndex: number) => void;
  onToggleSource: () => void;
  onAttach: (source: DocSource) => void;
}) {
  useLocale();
  const length = charCount(paragraph.text.trim());
  const over = length > WIKI_LIMITS.paragraphChars;
  const filled = paragraph.text.trim().length > 0;
  const touched = state === 'edited' || (state === 'new' && filled);
  const needsSource = touched && paragraph.sources.length === 0;
  return (
    <View
      className={cn(
        'gap-3 rounded-xl border bg-surface-1 p-4 web:bg-surface-2',
        highlighted || over ? 'border-destructive' : touched ? 'border-primary/60' : 'border-border'
      )}>
      <View className="flex-row items-center gap-2">
        <Text variant="caption" className="text-foreground-muted">
          {t('문단 {n}', { n: index + 1 })}
        </Text>
        {state === 'edited' ? (
          <Text variant="caption" className="font-semibold text-primary">
            {t('고침')}
          </Text>
        ) : state === 'new' && paragraph.text.trim() ? (
          <Text variant="caption" className="font-semibold text-primary">
            {t('새 문단')}
          </Text>
        ) : null}
        <View className="ml-auto flex-row items-center">
          <IconButton
            icon={ArrowUpIcon}
            label={t('문단 {n} 위로', { n: index + 1 })}
            disabled={index === 0}
            onPress={() => onMove(-1)}
          />
          <IconButton
            icon={ArrowDownIcon}
            label={t('문단 {n} 아래로', { n: index + 1 })}
            disabled={index === count - 1}
            onPress={() => onMove(1)}
          />
          <IconButton
            icon={Trash2Icon}
            label={t('문단 {n} 지우기', { n: index + 1 })}
            onPress={onRemove}
          />
        </View>
      </View>
      <GrowingInput
        value={paragraph.text}
        onChangeText={onChangeText}
        onBlur={onBlur}
        placeholder={t('문단을 쓰세요. 「~다」체로 씁니다.')}
        accessibilityLabel={t('문단 {n}', { n: index + 1 })}
      />
      {length > WIKI_LIMITS.paragraphChars * 0.9 ? (
        <Text variant="caption" className={over ? 'text-destructive' : 'text-foreground-muted'}>
          {t('{count} / {max}자', { count: length, max: WIKI_LIMITS.paragraphChars })}
        </Text>
      ) : null}
      {needsSource ? (
        <View className="rounded-lg bg-primary/10 px-3 py-2">
          <Text variant="caption" className="text-primary">
            {t('근거가 없습니다. 사실을 적었다면 근거 주소를 붙여 주세요.')}
          </Text>
        </View>
      ) : null}
      <View className="flex-row flex-wrap items-center gap-2">
        {paragraph.sources.map((sourceIndex) => {
          const source = sources[sourceIndex];
          if (!source) return null;
          return (
            <View
              key={sourceIndex}
              className="max-w-full flex-row items-center gap-1 rounded-full bg-surface-2 py-1 pl-3 pr-1 web:bg-surface-3">
              <Text variant="caption" className="shrink text-foreground" numberOfLines={1}>
                {`${sourceIndex + 1} ${source.title}`}
              </Text>
              <Pressable
                onPress={() => onDetach(sourceIndex)}
                accessibilityRole="button"
                accessibilityLabel={t('근거 {n} 떼기', { n: sourceIndex + 1 })}
                hitSlop={8}
                className="size-7 items-center justify-center rounded-full web:hover:bg-surface-1">
                <Icon as={XIcon} size={12} className="text-foreground-muted" />
              </Pressable>
            </View>
          );
        })}
        <Pressable
          onPress={onToggleSource}
          accessibilityRole="button"
          accessibilityState={{ expanded: addingSource }}
          className="native:active:opacity-60 h-9 flex-row items-center gap-1 rounded-full border border-dashed border-border-strong px-3 web:hover:bg-surface-1">
          <Icon as={PlusIcon} size={12} className="text-foreground-muted" />
          <Text variant="caption" className="text-foreground-muted">
            {t('근거')}
          </Text>
        </Pressable>
      </View>
      {addingSource ? (
        <SourceForm
          sources={sources}
          attached={paragraph.sources}
          onCancel={onToggleSource}
          onAttach={onAttach}
        />
      ) : null}
    </View>
  );
}

/**
 * 글 높이만큼 늘어나는 여러 줄 입력. 웹의 textarea 는 스스로 늘지 않아 긴 문단의 아래가 잘렸다.
 * 내용 높이를 받아 높이를 맞추고, 칸 안에서는 스크롤하지 않는다.
 */
function GrowingInput({
  value,
  onChangeText,
  onBlur,
  placeholder,
  accessibilityLabel,
}: {
  value: string;
  onChangeText: (text: string) => void;
  onBlur?: () => void;
  placeholder: string;
  accessibilityLabel: string;
}) {
  const [height, setHeight] = React.useState(72);
  return (
    <TextInput
      value={value}
      onChangeText={onChangeText}
      onBlur={onBlur}
      multiline
      scrollEnabled={false}
      textAlignVertical="top"
      placeholder={placeholder}
      accessibilityLabel={accessibilityLabel}
      onContentSizeChange={(event) => {
        const next = Math.max(72, Math.ceil(event.nativeEvent.contentSize.height));
        setHeight((current) => (Math.abs(current - next) > 1 ? next : current));
      }}
      style={{ height }}
      className="text-body leading-[23px] text-foreground placeholder:text-foreground-subtle web:outline-none"
    />
  );
}

function IconButton({
  icon,
  label,
  disabled,
  onPress,
}: {
  icon: typeof PlusIcon;
  label: string;
  disabled?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      className={cn(
        'size-11 items-center justify-center rounded-full sm:size-9',
        disabled ? 'opacity-30' : 'native:active:bg-surface-2 web:hover:bg-surface-1'
      )}>
      <Icon as={icon} size={16} className="text-foreground-muted" />
    </Pressable>
  );
}

function SourceForm({
  sources,
  attached,
  onCancel,
  onAttach,
}: {
  sources: readonly DocSource[];
  attached: readonly number[];
  onCancel: () => void;
  onAttach: (source: DocSource) => void;
}) {
  useLocale();
  const [url, setUrl] = React.useState('');
  const [title, setTitle] = React.useState('');
  const [titleTouched, setTitleTouched] = React.useState(false);
  const [problem, setProblem] = React.useState<string | null>(null);
  const reusable = sources
    .map((source, index) => ({ source, index }))
    .filter(({ index }) => !attached.includes(index));

  const submit = () => {
    const checked = checkSourceUrl(url);
    if ('problem' in checked) {
      setProblem(
        checked.problem === 'empty'
          ? t('근거 주소를 넣어 주세요.')
          : checked.problem === 'scheme'
            ? t('https:// 로 시작하는 주소를 넣어 주세요.')
            : checked.problem === 'too_long'
              ? t('주소가 너무 깁니다({count}자까지).', { count: WIKI_LIMITS.urlChars })
              : t('주소 모양이 올바르지 않습니다. 주소 창의 주소를 그대로 붙여 넣어 주세요.')
      );
      return;
    }
    const name = (title.trim() || defaultSourceTitle(checked.url)).slice(
      0,
      WIKI_LIMITS.sourceTitleChars
    );
    onAttach({ url: checked.url, title: name });
  };

  return (
    <View className="gap-3 rounded-lg border border-border bg-background p-3">
      {reusable.length > 0 ? (
        <View className="gap-1.5">
          <Text variant="caption" className="text-foreground-muted">
            {t('이 칸에 이미 붙인 근거')}
          </Text>
          <View className="flex-row flex-wrap gap-2">
            {reusable.map(({ source, index }) => (
              <Pressable
                key={index}
                onPress={() => onAttach(source)}
                accessibilityRole="button"
                className="native:active:opacity-60 h-9 max-w-full flex-row items-center rounded-full bg-surface-2 px-3 web:hover:bg-surface-3">
                <Text variant="caption" className="text-foreground" numberOfLines={1}>
                  {`${index + 1} ${source.title}`}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>
      ) : null}
      <View className="gap-1.5">
        <Text variant="caption" className="text-foreground-muted">
          {t('주소')}
        </Text>
        <Input
          value={url}
          onChangeText={(value) => {
            setUrl(value);
            setProblem(null);
            if (!titleTouched) {
              const checked = checkSourceUrl(value);
              setTitle('url' in checked ? defaultSourceTitle(checked.url) : '');
            }
          }}
          placeholder="https://"
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          inputMode="url"
          aria-invalid={!!problem}
          accessibilityLabel={t('근거 주소')}
          onSubmitEditing={submit}
          className="h-11"
        />
        {problem ? (
          <Text variant="caption" accessibilityRole="alert" className="text-destructive">
            {problem}
          </Text>
        ) : null}
      </View>
      <View className="gap-1.5">
        <Text variant="caption" className="text-foreground-muted">
          {t('근거 이름 (주소에서 채움)')}
        </Text>
        <Input
          value={title}
          onChangeText={(value) => {
            setTitle(value);
            setTitleTouched(true);
          }}
          placeholder={t('예: 카네기홀 공연 기록 2017')}
          maxLength={WIKI_LIMITS.sourceTitleChars}
          accessibilityLabel={t('근거 이름')}
          onSubmitEditing={submit}
          className="h-11"
        />
      </View>
      <View className="flex-row justify-end gap-2">
        <Button
          variant="ghost"
          size="sm"
          className="h-11 rounded-full px-4 sm:h-9"
          onPress={onCancel}>
          <Text>{t('취소')}</Text>
        </Button>
        <Button size="sm" className="h-11 rounded-full px-4 sm:h-9" onPress={submit}>
          <Text>{t('근거 붙이기')}</Text>
        </Button>
      </View>
    </View>
  );
}

import { useLocale } from '@/lib/i18n';
import {
  CompareMobileCatalog,
  CompareMobileComposerPieces,
  CompareMobilePiece,
} from '@/features/compare/components/compare-mobile';
import { FocusCompare, parseFocusParam } from '@/features/compare/components/focus-compare';
import { CompareGenrePieces } from '@/features/compare/components/genre-browse';
import { isPieceGenre } from '@/lib/design/genre-palette';
import { go } from '@/lib/navigation/go';
import { useLocalSearchParams, useRouter } from 'expo-router';
import * as React from 'react';
import { runRouteTransition } from '@/lib/navigation/view-transition';
import { Platform } from 'react-native';

function toId(value: string | string[] | undefined): number | undefined {
  const raw = Array.isArray(value) ? value[0] : value;
  const id = Number(raw);
  return Number.isInteger(id) && id > 0 ? id : undefined;
}

/**
 * 앱은 다음 단계를 루트 스택에 새 화면(`/compare-step`)으로 쌓아 밀기·시스템 뒤로가 한 단계씩 돌아가고,
 * 좁은 웹은 지금 주소의 파라미터만 바꾼다(뒤로 단추·브라우저 뒤로)
 */
const STACKED = Platform.OS !== 'web';

type CompareParams = Partial<
  Record<'composerId' | 'pieceId' | 'sectorId' | 'focus' | 'genre', string | number>
>;

function compareHref(params: CompareParams): string {
  const query = Object.entries(params)
    .filter((entry): entry is [string, string | number] => entry[1] !== undefined)
    .map(([key, value]) => `${key}=${encodeURIComponent(String(value))}`)
    .join('&');
  return `/compare${query ? `?${query}` : ''}`;
}

/**
 * 네이티브와 좁은 웹의 비교: 작곡가 → 작곡가의 작품 → 작품 비교 → 1:1. 주소 파라미터가 곧 상태다.
 * 앱은 비교 탭이 첫 화면(카탈로그)만 보이고, 그다음 단계는 루트 스택 화면 `/compare-step` 이 같은 컴포넌트로 그린다
 */
export function CompareMobileScreen() {
  useLocale();
  const router = useRouter();
  // 단계 이동은 이동 큐를 타지 않아 웹 화면 전환으로 직접 감싼다(앱은 그대로 부른다)
  const setParams: typeof router.setParams = (params) =>
    runRouteTransition(() => router.setParams(params));
  const params = useLocalSearchParams<{
    pieceId?: string;
    sectorId?: string;
    composerId?: string;
    focus?: string;
    genre?: string;
    performanceId?: string;
    /** `1` 이면 고른 연주를 바로 튼다(앨범 창의 구간 칩) */
    autoplay?: string;
  }>();
  const genre = isPieceGenre(params.genre) ? params.genre : undefined;
  const pieceId = toId(params.pieceId);
  const sectorId = toId(params.sectorId);
  const composerId = toId(params.composerId);
  const focus = parseFocusParam(params.focus);
  const initialPerformanceId = toId(params.performanceId);

  const isTopLevel = !pieceId && !genre && !composerId;
  // 첫 화면(카탈로그) 말고는 뒤로 단추를 둔다. 앱은 밀기·시스템 뒤로로도 돌아간다
  const showBack = !isTopLevel;
  // 앱에서 아래에 쌓인 화면이 있으면 그 화면으로, 없으면 위 단계로
  const back = (fallback: () => void) =>
    STACKED && router.canGoBack() ? router.back() : fallback();

  if (pieceId && focus) {
    return (
      <FocusCompare
        pieceId={pieceId}
        composerId={composerId}
        sectorId={sectorId}
        focus={focus}
        showExit={showBack}
        onExit={() => back(() => setParams({ focus: undefined }))}
        onChangeSector={(id, a, b) => setParams({ sectorId: String(id), focus: `${a},${b}` })}
      />
    );
  }

  if (pieceId) {
    return (
      <CompareMobilePiece
        pieceId={pieceId}
        composerId={composerId}
        sectorId={sectorId}
        // 작품에서 나오면 그 작곡가의 작품 목록으로 돌아간다
        showBack={showBack}
        onBack={(backComposerId) =>
          back(() =>
            setParams({
              pieceId: undefined,
              sectorId: undefined,
              composerId: backComposerId ? String(backComposerId) : undefined,
            })
          )
        }
        onSelectSector={(id) => setParams({ sectorId: String(id) })}
        initialPerformanceId={initialPerformanceId}
        initialAutoplay={params.autoplay === '1'}
        onInitialPerformanceDone={() =>
          setParams({ performanceId: undefined, autoplay: undefined })
        }
        onFocus={(a, b) =>
          STACKED
            ? go(compareHref({ composerId, pieceId, sectorId, focus: `${a},${b}` }))
            : setParams({ focus: `${a},${b}` })
        }
      />
    );
  }

  if (genre) {
    return (
      <CompareGenrePieces
        genre={genre}
        wide={false}
        showBack={showBack}
        onBack={() => back(() => setParams({ genre: undefined }))}
        onSelectGenre={(key) => setParams({ genre: key })}
        onOpen={(piece) =>
          go(compareHref({ composerId: piece.composerId, pieceId: piece.pieceId }))
        }
      />
    );
  }

  if (composerId) {
    return (
      <CompareMobileComposerPieces
        composerId={composerId}
        showBack={showBack}
        onBack={() => back(() => setParams({ composerId: undefined }))}
        onOpen={(piece) =>
          STACKED
            ? go(compareHref({ composerId, pieceId: piece.pieceId }))
            : setParams({ pieceId: String(piece.pieceId), sectorId: undefined })
        }
      />
    );
  }

  return (
    <CompareMobileCatalog
      onOpenGenre={(key) => go(compareHref({ genre: key }))}
      onOpenComposer={(id) =>
        STACKED ? go(compareHref({ composerId: id })) : setParams({ composerId: String(id) })
      }
      onOpenPiece={(piece) =>
        STACKED
          ? go(compareHref({ composerId: piece.composerId, pieceId: piece.pieceId }))
          : setParams({
              composerId: String(piece.composerId),
              pieceId: String(piece.pieceId),
              sectorId: undefined,
            })
      }
    />
  );
}

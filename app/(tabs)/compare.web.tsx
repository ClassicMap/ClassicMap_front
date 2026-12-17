import { useLocale } from '@/lib/i18n';
import { FocusCompare, parseFocusParam } from '@/features/compare/components/focus-compare';
import { CompareMobileScreen } from '@/features/compare/components/compare-mobile-screen';
import { CompareGenrePieces } from '@/features/compare/components/genre-browse';
import {
  CompareCatalog,
  CompareComposerPieces,
} from '@/features/compare/components/compare-catalog';
import { ComparePieceView } from '@/features/compare/components/compare-piece-view';
import { useBreakpoint } from '@/hooks/use-breakpoint';
import { isPieceGenre } from '@/lib/design/genre-palette';
import { type Href, useLocalSearchParams, useRouter } from 'expo-router';
import * as React from 'react';
import { runRouteTransition } from '@/lib/navigation/view-transition';
import { View } from 'react-native';

function toId(value: string | string[] | undefined): number | undefined {
  const raw = Array.isArray(value) ? value[0] : value;
  const id = Number(raw);
  return Number.isInteger(id) && id > 0 ? id : undefined;
}

/**
 * 웹 비교 화면 (설계 문서 5.2). 좁은 웹은 모바일 비교 화면을 쓰고,
 * 데스크톱은 새 비교 API(공개 섹터·구간 연주)로 작곡가 → 작곡가의 작품 → 작품 비교를 보여 준다.
 */
export default function CompareScreenWeb() {
  useLocale();
  const { nav } = useBreakpoint();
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

  if (nav === 'tabs') return <CompareMobileScreen />;

  return (
    <View className="flex-1 bg-surface-1">
      {pieceId && focus ? (
        <FocusCompare
          pieceId={pieceId}
          composerId={composerId}
          sectorId={sectorId}
          focus={focus}
          onExit={() => setParams({ focus: undefined })}
          onChangeSector={(id, a, b) => setParams({ sectorId: String(id), focus: `${a},${b}` })}
        />
      ) : pieceId ? (
        <ComparePieceView
          pieceId={pieceId}
          composerId={composerId}
          sectorId={sectorId}
          // 작품에서 나오면 그 작곡가의 작품 목록으로 돌아간다
          onBack={(backComposerId) =>
            setParams({
              pieceId: undefined,
              sectorId: undefined,
              composerId: backComposerId ? String(backComposerId) : undefined,
            })
          }
          onSelectSector={(id) => setParams({ sectorId: String(id) })}
          initialPerformanceId={initialPerformanceId}
          initialAutoplay={params.autoplay === '1'}
          onInitialPerformanceDone={() =>
            setParams({ performanceId: undefined, autoplay: undefined })
          }
          onFocus={(a, b) =>
            setParams({
              sectorId: sectorId ? String(sectorId) : undefined,
              focus: `${a},${b}`,
            })
          }
        />
      ) : genre ? (
        <CompareGenrePieces
          genre={genre}
          wide
          onBack={() => setParams({ genre: undefined })}
          onSelectGenre={(key) => setParams({ genre: key })}
          // 장르에서 연 작품은 새 기록으로 쌓아 브라우저 뒤로가 장르 목록으로 돌아오게 한다
          onOpen={(piece) =>
            router.push(`/compare?composerId=${piece.composerId}&pieceId=${piece.pieceId}` as Href)
          }
        />
      ) : composerId ? (
        <CompareComposerPieces
          composerId={composerId}
          onBack={() => setParams({ composerId: undefined })}
          onOpen={(piece) => setParams({ pieceId: String(piece.pieceId), sectorId: undefined })}
        />
      ) : (
        <CompareCatalog
          onOpenGenre={(key) => router.push(`/compare?genre=${key}` as Href)}
          onOpenComposer={(id) => setParams({ composerId: String(id) })}
          onOpenPiece={(piece) =>
            setParams({
              composerId: String(piece.composerId),
              pieceId: String(piece.pieceId),
              sectorId: undefined,
            })
          }
        />
      )}
    </View>
  );
}

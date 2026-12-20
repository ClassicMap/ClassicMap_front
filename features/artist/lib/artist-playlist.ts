import { type Bilingual, bilingual, msg, pick, tBoth } from '@/lib/i18n';
import { comparePlayer, type PlaylistItem } from '@/lib/player/compare-player-store';
import { isPlayablePerformance } from '@/lib/player/compare-track';
import { type ListName, playlistName, resolvePlaylistItem } from '@/lib/player/playlist';
import type { ComparisonPerformance } from '@/types/models';

function joined(a: Bilingual | undefined, b: Bilingual | undefined, fallback: string): Bilingual {
  if (!a || !b) return bilingual(fallback, null);
  return { ko: `${a.ko} · ${b.ko}`, en: `${a.en ?? a.ko} · ${b.en ?? b.ko}` };
}

/**
 * 연주자 화면의 재생 목록: 그 사람이 친 비교 구간을 화면의 작품 차례대로, 그 사람 연주로 정해서 넣는다.
 * 재생할 수 없는 구간(클립이 아직 없는 것)은 뺀다
 */
export function artistPlaylistItems(
  performances: readonly ComparisonPerformance[]
): PlaylistItem[] {
  return performances.filter(isPlayablePerformance).map((performance) => {
    const names = performance.names;
    const title = joined(
      names?.sectorName,
      names?.pieceTitle,
      `${performance.sectorName} · ${performance.pieceTitle}`
    );
    const composer = names?.composerName ?? bilingual(performance.composerName, null);
    return {
      pieceId: performance.pieceId,
      sectorId: performance.sectorId,
      performanceId: performance.id,
      meta: {
        title: pick(title.ko, title.en),
        composer: pick(composer.ko, composer.en),
        image: performance.videoId
          ? `https://i.ytimg.com/vi/${performance.videoId}/hqdefault.jpg`
          : null,
        composerId: performance.composerId,
        names: { title, composer },
      },
    };
  });
}

/** 대기열 패널에 보일 목록 이름: 「조성진 연주」. 두 언어 이름은 크레딧에서 가져온다 */
export function artistListName(
  performances: readonly ComparisonPerformance[],
  artistId: number,
  fallbackName: string
): ListName {
  const credit = performances
    .flatMap((performance) => performance.credits)
    .find((item) => item.artistId === artistId);
  const name = credit?.names?.artistName ?? bilingual(fallbackName, null);
  return tBoth(msg('{name} 연주'), { name });
}

/** 목록 가운데 이 작품의 첫 구간부터 튼다(작품 카드의 재생). 다음 곡은 목록 차례를 따른다 */
export async function playArtistPiece(
  items: readonly PlaylistItem[],
  pieceId: number,
  name: ListName
): Promise<boolean> {
  const index = items.findIndex((item) => item.pieceId === pieceId);
  if (index < 0) return false;
  const resolved = await resolvePlaylistItem(items[index]).catch(() => null);
  if (!resolved) return false;
  comparePlayer.select(resolved.track, {
    play: true,
    queue: resolved.queue,
    startAt: 0,
    path: 'list',
    playlist: { kind: 'list', items: [...items], index, ...playlistName(name) },
  });
  return true;
}

import type { MovementView } from '@/features/player/hooks/use-movement-view';
import { type SourceBand, useSourceBands } from '@/features/player/hooks/use-source-bands';
import { useComparePlayer } from '@/lib/player/compare-player-store';
import { bandAt } from '@/lib/player/movement-view';
import * as React from 'react';

/** 띠가 시작하기 이만큼 전부터 알린다 */
const LEAD_SEC = 1;
/** 들어온 뒤 이만큼 띄워 둔다 */
const SHOWN_MS = 12_000;
/** 알약을 그리는 곳이 이만큼 없으면 알린 것을 잊는다(화면을 떠났다 돌아오면 다시 알린다) */
const FORGET_MS = 1_000;

/** 알린 띠. 재생 바 위·영화관 모드의 무대·전체 화면이 자리를 넘겨받아도 이어지게 한곳에 둔다 */
interface Told {
  sectorId: number;
  /** 이때까지 띄운다. 지났으면 null */
  until: number | null;
}

let told: Told | null = null;
const listeners = new Set<() => void>();

function tell(next: Told | null) {
  if (next === told) return;
  told = next;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    setTimeout(() => {
      if (listeners.size === 0) told = null;
    }, FORGET_MS);
  };
}

/**
 * 듣다가 들어온 하이라이트. 재생이 띠에 들어오면(이어 듣다 닿았든 막대로 옮겼든) 잠깐 돌려주고 거둔다.
 * 같은 띠에 있는 동안은 한 번만 알려, 멈췄다 틀거나 연주자를 바꿔도 다시 뜨지 않는다. 띠를 벗어나면 바로 거둔다
 */
export function useHighlightNotice(view: MovementView): {
  notice: SourceBand | null;
  /** 이 원본에 알릴 하이라이트가 있는지(자리를 미리 비워 둘 때) */
  possible: boolean;
} {
  const current = useComparePlayer((state) => state.current);
  const playing = useComparePlayer((state) => state.playing);
  const highlights = useSourceBands(current, view).bands.filter((band) => band.highlight);
  const inside = bandAt(highlights, view.sourceSec, LEAD_SEC);
  const insideId = inside?.sectorId ?? null;

  const last = React.useSyncExternalStore(
    subscribe,
    () => told,
    () => null
  );
  React.useEffect(() => {
    if (insideId === null) tell(null);
    // 멈춘 채 놓인 자리가 띠 안이면 기다렸다가 틀 때 알린다
    else if (playing && told?.sectorId !== insideId)
      tell({ sectorId: insideId, until: Date.now() + SHOWN_MS });
  }, [insideId, playing]);
  React.useEffect(() => {
    if (last === null || last.until === null) return;
    const timer = setTimeout(() => {
      if (told === last) tell({ sectorId: last.sectorId, until: null });
    }, last.until - Date.now());
    return () => clearTimeout(timer);
  }, [last]);

  return {
    notice:
      inside && last !== null && last.until !== null && last.sectorId === insideId ? inside : null,
    possible: highlights.length > 0,
  };
}

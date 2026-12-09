import { useComparePlayer } from '@/lib/player/compare-player-store';
import * as React from 'react';

/** 이만큼(ms) 넘게 기다릴 때만 로딩 표시를 띄운다. 같은 파일 안 옮기기는 대개 이보다 빠르다 */
export const LOADING_DELAY_MS = 1000;

/**
 * 원본 파일을 싣거나 옮긴 자리의 데이터를 1초 넘게 기다리는 중인지. 클립(스위치를 끈 상태 포함)이면 늘 거짓
 */
export function useLoadingShown(): boolean {
  const waiting = useComparePlayer(
    (state) =>
      state.bufferingId !== null &&
      state.bufferingId === state.current?.performanceId &&
      state.source?.kind === 'file'
  );
  const [late, setLate] = React.useState(false);
  React.useEffect(() => {
    if (!waiting) return;
    const timer = setTimeout(() => setLate(true), LOADING_DELAY_MS);
    // 기다림이 끝나면 다음 기다림도 1초를 다시 센다
    return () => {
      clearTimeout(timer);
      setLate(false);
    };
  }, [waiting]);
  return waiting && late;
}

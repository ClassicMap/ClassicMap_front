import { shellVideo } from '@/features/player/lib/shell-video';
import { comparePlayer, useComparePlayer } from '@/lib/player/compare-player-store';
import { setNativeSurfaceParked, useNativeSurface } from '@/lib/player/native-surface';
import { useEventListener } from 'expo';
import { useVideoPlayer } from 'expo-video';
import * as React from 'react';

/** 영상이 받을 자리가 이만큼 계속 없으면 멈춘다 (화면 전환 중 잠깐은 기다린다) */
const HIDDEN_PAUSE_MS = 800;
/** 재생 위치를 알리는 간격(초) */
const TIME_UPDATE_SEC = 0.25;

/**
 * 앱 비교 영상(클립 방식). 우리 클립 서버의 mp4 를 expo-video 플레이어 하나로 튼다.
 * 플레이어는 여기(루트)에 두고 화면은 그리지 않는다. 비교 화면 자리나 미니 플레이어 자리 가운데 지금 고른 하나가
 * 이 플레이어로 자기 안에 영상 화면을 그린다(features/player/lib/shell-video.ts). 그래서 영상이 스크롤·화면 전환과
 * 함께 움직이고, 자리를 옮겨도 같은 플레이어라 재생이 이어진다.
 * 1:1 비교가 열리면 어느 자리에도 두지 않는다. 1:1 화면이 자기 영상으로 넘겨받을 때까지 소리만 잇는다.
 * 보일 자리가 없으면 멈춘다. 웹 구현은 compare-player-host.web.tsx, YouTube 방식은 youtube-player-host.tsx
 */
export function ClipPlayerHost() {
  const current = useComparePlayer((state) => state.current);
  const playing = useComparePlayer((state) => state.playing);
  const focus = useComparePlayer((state) => state.focus);
  const surface = useNativeSurface();
  const [reloadKey, setReloadKey] = React.useState(0);
  const performanceId = current?.performanceId ?? null;
  const clipUrl = current?.clipUrl ?? null;

  // 소스를 바꿀 때마다 새로 만들지 않도록 빈 플레이어 하나를 두고 소스만 갈아 끼운다
  const player = useVideoPlayer(null, (created) => {
    created.timeUpdateEventInterval = TIME_UPDATE_SEC;
    created.keepScreenOnWhilePlaying = true;
    created.staysActiveInBackground = false;
  });

  React.useEffect(() => shellVideo.attach(player, () => setReloadKey((key) => key + 1)), [player]);

  React.useEffect(() => {
    setNativeSurfaceParked(Boolean(focus));
    return () => setNativeSurfaceParked(false);
  }, [focus]);

  const kind = surface?.kind ?? 'none';
  React.useEffect(() => comparePlayer.reportSurface(kind), [kind]);

  React.useEffect(() => {
    // 1:1 비교로 넘겨주는 동안은 그 화면이 멈출 때를 정한다
    if (kind !== 'none' || !playing || focus) return;
    const timer = setTimeout(() => comparePlayer.pause(), HIDDEN_PAUSE_MS);
    return () => clearTimeout(timer);
  }, [kind, playing, focus]);

  // 새 클립을 싣는다. 싣기 전에 오는 위치(0초)를 적으면 기억해 둔 위치가 덮이므로, 준비된 뒤부터만 적는다
  const readyFor = React.useRef<number | null>(null);
  React.useEffect(() => {
    readyFor.current = null;
    shellVideo.reportFailed(null);
    if (!clipUrl) {
      player.pause();
      void player.replaceAsync(null).catch(() => undefined);
      return;
    }
    void player.replaceAsync({ uri: clipUrl }).catch(() => shellVideo.reportFailed(performanceId));
    // 연주가 바뀌면 다시 싣는다. 같은 주소의 다시 시도는 reloadKey 로
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [player, clipUrl, reloadKey]);

  React.useEffect(() => {
    if (performanceId === null) return;
    const id = performanceId;
    return comparePlayer.registerMedia({
      performanceId: id,
      play: () => player.play(),
      pause: () => player.pause(),
      seek: (seconds) => {
        player.currentTime = seconds;
      },
      applyVolume: (volume, muted) => {
        player.volume = volume;
        player.muted = muted;
      },
      currentTime: () => player.currentTime,
    });
  }, [player, performanceId]);

  useEventListener(player, 'statusChange', ({ status }) => {
    if (performanceId === null) return;
    if (status === 'error') {
      shellVideo.reportFailed(performanceId);
      comparePlayer.reportPlaying(performanceId, false);
      return;
    }
    if (status !== 'readyToPlay' || readyFor.current === performanceId) return;
    readyFor.current = performanceId;
    const { volume, muted } = comparePlayer.getState();
    player.volume = volume;
    player.muted = muted;
    const duration = player.duration;
    const resume = comparePlayer.positionFor(performanceId);
    if (resume > 0 && (!(duration > 0) || resume < duration)) player.currentTime = resume;
    comparePlayer.reportProgress(performanceId, resume, duration);
    if (comparePlayer.consumePlayIntent(performanceId)) player.play();
  });

  useEventListener(player, 'playingChange', ({ isPlaying }) => {
    if (performanceId !== null) comparePlayer.reportPlaying(performanceId, isPlaying);
  });

  useEventListener(player, 'timeUpdate', ({ currentTime }) => {
    if (performanceId === null || readyFor.current !== performanceId) return;
    comparePlayer.reportProgress(performanceId, currentTime, player.duration || 0);
  });

  useEventListener(player, 'playToEnd', () => {
    if (performanceId !== null) comparePlayer.reportEnded(performanceId);
  });

  return null;
}

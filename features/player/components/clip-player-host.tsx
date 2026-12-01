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

  // 새 클립을 싣는다. 실을 때마다 번호를 매기고, 그 번호의 싣기가 끝난 뒤에 온 상태·위치 알림만 받는다.
  // (빨리 넘기면 앞 클립의 「재생 준비됨」·위치가 새 연주 것으로 잘못 적혔다. 싣기 전에 오는 0초도 막는다)
  const loadToken = React.useRef(0);
  /** 싣기가 끝난 번호. 이 번호와 지금 번호가 같아야 알림을 받는다 */
  const loadedToken = React.useRef(0);
  /** 준비(위치·소리·재생 의도 적용)를 마친 번호 */
  const readyToken = React.useRef(0);
  const performanceRef = React.useRef(performanceId);
  performanceRef.current = performanceId;

  const onReady = React.useCallback(() => {
    const id = performanceRef.current;
    const token = loadToken.current;
    if (id === null || loadedToken.current !== token || readyToken.current === token) return;
    readyToken.current = token;
    const { volume, muted } = comparePlayer.getState();
    player.volume = volume;
    player.muted = muted;
    const duration = player.duration;
    const resume = comparePlayer.positionFor(id);
    if (resume > 0 && (!(duration > 0) || resume < duration)) player.currentTime = resume;
    comparePlayer.reportProgress(id, resume, duration);
    if (comparePlayer.consumePlayIntent(id)) player.play();
  }, [player]);

  const onFailed = React.useCallback(() => {
    const id = performanceRef.current;
    if (id === null || loadedToken.current !== loadToken.current) return;
    shellVideo.reportFailed(id);
    comparePlayer.reportPlaying(id, false);
  }, []);

  React.useEffect(() => {
    loadToken.current += 1;
    const token = loadToken.current;
    shellVideo.reportFailed(null);
    if (!clipUrl) {
      player.pause();
      void player.replaceAsync(null).catch(() => undefined);
      return;
    }
    player
      .replaceAsync({ uri: clipUrl })
      .then(() => {
        if (loadToken.current !== token) return;
        loadedToken.current = token;
        // 싣기가 끝나기 전에 이미 준비됐거나 실패했으면 여기서 처리한다
        if (player.status === 'readyToPlay') onReady();
        else if (player.status === 'error') onFailed();
      })
      .catch(() => {
        if (loadToken.current !== token) return;
        loadedToken.current = token;
        onFailed();
      });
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

  /** 지금 실은 클립이 준비를 마쳤다(그 전·앞 클립의 알림은 받지 않는다) */
  const loadedNow = () => readyToken.current === loadToken.current;

  useEventListener(player, 'statusChange', ({ status }) => {
    if (status === 'error') onFailed();
    else if (status === 'readyToPlay') onReady();
  });

  useEventListener(player, 'playingChange', ({ isPlaying }) => {
    if (performanceId !== null && loadedNow())
      comparePlayer.reportPlaying(performanceId, isPlaying);
  });

  useEventListener(player, 'timeUpdate', ({ currentTime }) => {
    if (performanceId === null || !loadedNow()) return;
    comparePlayer.reportProgress(performanceId, currentTime, player.duration || 0);
  });

  useEventListener(player, 'playToEnd', () => {
    if (performanceId !== null && loadedNow()) comparePlayer.reportEnded(performanceId);
  });

  return null;
}

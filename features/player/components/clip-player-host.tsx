import { useAppInBackground } from '@/features/player/hooks/use-app-background';
import { shellVideo } from '@/features/player/lib/shell-video';
import { relocalize } from '@/lib/i18n';
import {
  comparePlayer,
  type ComparePlayerTrack,
  useComparePlayer,
} from '@/lib/player/compare-player-store';
import { setNativeSurfaceParked, useNativeSurface } from '@/lib/player/native-surface';
import { getImageCandidates } from '@/lib/utils/image';
import { useEventListener } from 'expo';
import { type VideoMetadata, useVideoPlayer } from 'expo-video';
import * as React from 'react';

/** 영상이 받을 자리가 이만큼 계속 없으면 멈춘다 (화면 전환 중 잠깐은 기다린다) */
const HIDDEN_PAUSE_MS = 800;
/** 재생 위치를 알리는 간격(초) */
const TIME_UPDATE_SEC = 0.25;

/**
 * 잠금 화면·알림의 지금 재생 정보. 제목·연주자는 미니 플레이어와 같게, 그림은 연주자 사진이고
 * 사진이 없으면 연주 영상 썸네일(대개 음반 표지)
 */
function nowPlayingMetadata(track: ComparePlayerTrack): VideoMetadata {
  const local = relocalize(track);
  const title = local.sectorName ? `${local.sectorName} · ${local.pieceTitle}` : local.pieceTitle;
  // 네이티브가 직접 받으므로 절대 주소로(위키미디어 원본은 수십 MB 라 썸네일 먼저)
  const artwork =
    getImageCandidates(local.artistImageUrl)[0] ??
    (local.videoId ? `https://i.ytimg.com/vi/${local.videoId}/hqdefault.jpg` : undefined);
  return { title, artist: local.artistName, ...(artwork ? { artwork } : null) };
}

/**
 * 앱 비교 영상(클립 방식). 우리 클립 서버의 mp4 를 expo-video 플레이어 하나로 튼다.
 * 플레이어는 여기(루트)에 두고 화면은 그리지 않는다. 비교 화면 자리나 미니 플레이어 자리 가운데 지금 고른 하나가
 * 이 플레이어로 자기 안에 영상 화면을 그린다(features/player/lib/shell-video.ts). 그래서 영상이 스크롤·화면 전환과
 * 함께 움직이고, 자리를 옮겨도 같은 플레이어라 재생이 이어진다.
 * 1:1 비교가 열리면 어느 자리에도 두지 않는다. 1:1 화면이 자기 영상으로 넘겨받을 때까지 소리만 잇는다.
 * 보일 자리가 없으면 멈춘다. 다만 앱이 백그라운드(홈으로 나감·화면 잠금)면 자리가 없어도 소리를 잇고,
 * 잠금 화면·알림에 지금 재생 정보와 재생 단추를 띄운다. 웹 구현은 compare-player-host.web.tsx, YouTube 방식은 youtube-player-host.tsx
 */
export function ClipPlayerHost() {
  const current = useComparePlayer((state) => state.current);
  const playing = useComparePlayer((state) => state.playing);
  const focus = useComparePlayer((state) => state.focus);
  const surface = useNativeSurface();
  const background = useAppInBackground();
  const [reloadKey, setReloadKey] = React.useState(0);
  const performanceId = current?.performanceId ?? null;
  // 클립이나 원본 파일 주소. 같은 원본 파일에서 연주(악장·구간)만 바뀌면 주소가 그대로라 다시 싣지 않는다(스토어가 옮긴다)
  const clipUrl = useComparePlayer(comparePlayer.mediaUrlOf);

  // 소스를 바꿀 때마다 새로 만들지 않도록 빈 플레이어 하나를 두고 소스만 갈아 끼운다
  const player = useVideoPlayer(null, (created) => {
    created.timeUpdateEventInterval = TIME_UPDATE_SEC;
    created.keepScreenOnWhilePlaying = true;
    created.staysActiveInBackground = true;
  });

  React.useEffect(() => shellVideo.attach(player, () => setReloadKey((key) => key + 1)), [player]);

  React.useEffect(() => {
    setNativeSurfaceParked(Boolean(focus));
    return () => setNativeSurfaceParked(false);
  }, [focus]);

  // 1:1 비교 중에는 그 화면의 두 영상이 재생을 맡는다. 잠금 화면 재생 단추가 쉬고 있는 이 플레이어를
  // 되살려 1:1 밑에서 소리가 겹치지 않게, 그동안은 지금 재생 정보를 내린다.
  // 재생 바를 닫았을 때(곡 없음)도 내린다. 안 내리면 잠금 화면·알림에 옛 곡이 남는다
  const hasTrack = current !== null;
  React.useEffect(() => {
    player.showNowPlayingNotification = !focus && hasTrack;
  }, [player, focus, hasTrack]);

  // 1:1 로 넘겨주는 중(1:1 영상이 소리를 내기 시작할 때까지 이 플레이어가 잇는다)에 백그라운드로 가면 멈춘다.
  // 1:1 은 백그라운드에서 멈추는데, 넘겨받기를 끝낼 타이머가 안드로이드에서는 돌지 않아 이쪽만 계속 울렸다
  React.useEffect(() => {
    if (!focus || !background) return;
    player.pause();
    // 아직 싣는 중이면 다 실린 뒤에 트는 것도 막는다
    comparePlayer.pause();
  }, [player, focus, background]);

  const kind = surface?.kind ?? 'none';
  React.useEffect(() => comparePlayer.reportSurface(kind), [kind]);

  React.useEffect(() => {
    // 1:1 비교로 넘겨주는 동안은 그 화면이 멈출 때를 정한다. 백그라운드에서는 화면 없이 소리만 잇는다
    if (kind !== 'none' || !playing || focus || background) return;
    const timer = setTimeout(() => comparePlayer.pause(), HIDDEN_PAUSE_MS);
    return () => clearTimeout(timer);
  }, [kind, playing, focus, background]);

  // 새 클립을 싣는다. 실을 때마다 번호를 매기고, 그 번호의 싣기가 끝난 뒤에 온 상태·위치 알림만 받는다.
  // (빨리 넘기면 앞 클립의 「재생 준비됨」·위치가 새 연주 것으로 잘못 적혔다. 싣기 전에 오는 0초도 막는다)
  const loadToken = React.useRef(0);
  /** 싣기가 끝난 번호. 이 번호와 지금 번호가 같아야 알림을 받는다 */
  const loadedToken = React.useRef(0);
  /** 준비(위치·소리·재생 의도 적용)를 마친 번호 */
  const readyToken = React.useRef(0);
  const performanceRef = React.useRef(performanceId);
  performanceRef.current = performanceId;
  const trackRef = React.useRef(current);
  trackRef.current = current;

  const onReady = React.useCallback(() => {
    const id = performanceRef.current;
    const token = loadToken.current;
    if (id === null || loadedToken.current !== token || readyToken.current === token) return;
    readyToken.current = token;
    const { volume, muted } = comparePlayer.getState();
    player.volume = volume;
    player.muted = muted;
    const duration = player.duration;
    const resume = comparePlayer.mediaPositionFor(id);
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
    const track = trackRef.current;
    player
      .replaceAsync({ uri: clipUrl, ...(track ? { metadata: nowPlayingMetadata(track) } : null) })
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

  // 앞으로 돌아오면 재생 상태를 플레이어에 한 번 맞춘다. 백그라운드 동안 알림을 놓쳐 재생 바가 멈춤으로
  // 보이는데 소리는 나는 일이 있었다(iOS 시뮬레이터에서 한 번, 재현은 안 됨)
  React.useEffect(() => {
    if (background || performanceId === null || readyToken.current !== loadToken.current) return;
    comparePlayer.reportPlaying(performanceId, player.playing);
  }, [background, performanceId, player]);

  useEventListener(player, 'statusChange', ({ status }) => {
    // 싣기·옮기기·끊김 동안 loading 이다(스토어가 클립은 적지 않는다). 새 파일 싣기도 보여야 해서 loadedNow 를 보지 않는다
    const id = performanceRef.current;
    if (id !== null) comparePlayer.reportBuffering(id, status === 'loading');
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

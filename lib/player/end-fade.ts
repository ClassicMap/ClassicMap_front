import { enteredSpan, inSpan, type SecRange, spanGain } from '@/lib/player/play-window';

/**
 * 곡 끝 페이드아웃. 이어 듣다가(자동 재생·전체 화면·미니 플레이어·백그라운드) 곡이 뚝 끊기며 다음 곡으로
 * 넘어가지 않게 끝에서 소리를 줄인다. 다음 곡은 원래 소리로 시작한다.
 * 줄이는 구간(창 끝 기준)은 lib/player/play-window.ts 의 `fadeSpan` 이 정하고, 언제 걸고 푸는지는
 * 재생 스토어(compare-player-store)가 정한다. 위치는 모두 원본 좌표 초다.
 *
 * 앞(화면이 보일 때)에서는 진행 알림(0.25초쯤) 사이를 타이머로 메운다. 백그라운드는 JS 타이머가 멈출 수 있어
 * 타이머 없이 진행 알림마다 줄인다(앱은 네이티브 timeUpdate 가 백그라운드에서도 온다).
 */

/** 끝 페이드가 소리를 거는 미디어(재생 스토어의 미디어 손잡이) */
export interface EndFadeMedia {
  performanceId: number;
  applyVolume: (volume: number, muted: boolean) => void;
}

/** 끝 페이드가 읽는 재생 상태. 스토어가 채운다(테스트는 가짜를 넣는다) */
export interface EndFadeHost<Timer> {
  media: () => EndFadeMedia | null;
  /** 사용자 볼륨·음소거(줄이지 않은 값) */
  volume: () => number;
  muted: () => boolean;
  /** 지금 위치(원본 좌표 초). 미디어에서 바로 읽을 수 있으면 그 값 */
  position: () => number;
  /** 지금 곡에서 줄이는 구간. 없으면 null */
  span: () => SecRange | null;
  playing: () => boolean;
  /** 끝나면 다음 곡으로 넘어가는 상황인지 */
  advancesAtEnd: () => boolean;
  /** 앱이 백그라운드다. 타이머 없이 진행 알림마다 줄인다 */
  background: () => boolean;
  setInterval: (tick: () => void, ms: number) => Timer;
  clearInterval: (timer: Timer) => void;
}

/** 진행 알림(0.25초쯤) 사이를 메워 소리가 계단처럼 줄지 않게 하는 간격 */
export const END_FADE_TICK_MS = 100;

/** 미디어가 알린 볼륨이 페이드가 건 값보다 이만큼 크면 사용자가 올린 것으로 본다 */
const USER_VOLUME_EPSILON = 0.01;

/**
 * 끝 페이드 한 벌. 줄인 소리는 미디어에만 걸고 사용자 볼륨은 바꾸지 않는다.
 * 앞에서 재생 중일 때만 타이머가 돈다(멈추거나 백그라운드면 타이머를 내린다).
 */
export function createEndFade<Timer>(host: EndFadeHost<Timer>) {
  let active: { performanceId: number; timer: Timer | null; level: number } | null = null;

  const mediaFor = (performanceId: number): EndFadeMedia | null => {
    const media = host.media();
    return media?.performanceId === performanceId ? media : null;
  };

  const apply = (current?: number) => {
    if (!active) return;
    const media = mediaFor(active.performanceId);
    if (!media) return;
    active.level = host.volume() * spanGain(current ?? host.position(), host.span());
    media.applyVolume(active.level, host.muted());
  };

  const stopTimer = () => {
    if (active?.timer == null) return;
    host.clearInterval(active.timer);
    active.timer = null;
  };

  const startTimer = () => {
    if (!active || active.timer !== null || host.background()) return;
    active.timer = host.setInterval(tick, END_FADE_TICK_MS);
  };

  /** 페이드를 내려놓는다. 소리는 줄인 그대로 둔다(부른 쪽이 이어서 소리를 정한다: 창 끝에서 소리를 끈 채 넘길 때) */
  const release = () => {
    stopTimer();
    active = null;
  };

  /** 페이드를 풀고 미디어 소리를 사용자 볼륨·음소거로 되돌린다 */
  const stop = () => {
    if (!active) return;
    const { performanceId } = active;
    stopTimer();
    active = null;
    mediaFor(performanceId)?.applyVolume(host.volume(), host.muted());
  };

  function tick() {
    if (!active) return;
    if (!mediaFor(active.performanceId) || !host.advancesAtEnd()) {
      stop();
      return;
    }
    if (!host.playing() || host.background()) {
      stopTimer();
      return;
    }
    apply();
  }

  return {
    isActive: () => active !== null,
    /** 타이머가 도는 중인지(테스트·확인용) */
    isTicking: () => active?.timer != null,
    /** 지금 미디어에 건 소리(페이드 중이 아니면 null) */
    level: () => active?.level ?? null,
    stop,
    release,

    /** 진행 알림마다(원본 좌표 초): 끝 구간에 자연스럽게 들어오면 걸고, 벗어나거나 조건이 바뀌면 푼다 */
    progress(performanceId: number, previous: number, current: number) {
      if (active && active.performanceId !== performanceId) stop();
      const span = host.span();
      if (active) {
        if (!inSpan(current, span) || !host.advancesAtEnd()) stop();
        else {
          apply(current);
          // 백그라운드에서 앞으로 돌아왔으면 다시 타이머로 메운다
          if (host.playing()) startTimer();
          else stopTimer();
        }
        return;
      }
      if (host.playing() && enteredSpan(previous, current, span) && host.advancesAtEnd()) {
        active = { performanceId, timer: null, level: host.volume() };
        startTimer();
        apply(current);
      }
    },

    /** 재생·멈춤이 바뀌었다. 멈추면 타이머만 내리고(줄인 소리는 그대로), 다시 틀면 다시 건다 */
    playingChanged(playing: boolean) {
      if (!active) return;
      if (playing) {
        startTimer();
        apply();
      } else stopTimer();
    },

    /** 이 미디어가 붙는다. 다른 연주면 페이드를 푼다. 미디어에 걸 볼륨을 돌려준다 */
    attach(performanceId: number): number {
      if (active && active.performanceId !== performanceId) stop();
      return active ? active.level : host.volume();
    },

    /** 미디어 자체 조작부가 알린 볼륨이 페이드가 건 값보다 큰지(사용자가 올렸다). 페이드가 줄인 값이 돌아오는 알림은 아니다 */
    raisedAboveFade(volume: number): boolean {
      return active !== null && volume > active.level + USER_VOLUME_EPSILON;
    },
  };
}

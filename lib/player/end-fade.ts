/**
 * 곡 끝 페이드아웃. 이어 듣다가(자동 재생·전체 화면·미니 플레이어) 클립이 뚝 끊기며 다음 곡으로 넘어가지 않게
 * 끝나기 조금 전부터 소리를 줄인다. 다음 곡은 원래 소리로 시작한다.
 * 소리 크기를 언제 걸고 푸는지는 재생 스토어(compare-player-store)가 정하고, 여기는 계산만 한다
 */

/** 끝에서 이만큼(초) 전부터 줄인다 */
export const END_FADE_SEC = 2;

/** 이보다 짧은 클립은 줄이지 않는다(곡 대부분이 페이드가 된다) */
export const END_FADE_MIN_DURATION_SEC = END_FADE_SEC * 4;

/** 위치가 한 번에 이보다 많이 움직였으면 재생이 아니라 옮긴 것으로 본다 */
const NATURAL_STEP_SEC = 2;

/** 끝 페이드 구간에 들어와 있는지 */
export function inEndFadeWindow(current: number, duration: number): boolean {
  return (
    Number.isFinite(current) &&
    Number.isFinite(duration) &&
    duration >= END_FADE_MIN_DURATION_SEC &&
    current >= duration - END_FADE_SEC
  );
}

/**
 * 지금 위치에서 걸 소리 배율(0~1). 구간 밖이면 1.
 * 남은 비율의 제곱으로 줄인다. 그대로(직선) 줄이면 귀에는 끝 무렵에 한꺼번에 꺼지는 것처럼 들린다
 */
export function endFadeGain(current: number, duration: number): number {
  if (!inEndFadeWindow(current, duration)) return 1;
  const ratio = Math.max(0, Math.min(1, (duration - current) / END_FADE_SEC));
  return ratio * ratio;
}

/**
 * 재생이 이어지다가 이번 알림에서 끝 구간에 들어왔는지. 사용자가 끝 근처로 옮겨 들어온 경우(한 번에 크게 움직임,
 * 이미 구간 안에서 시작)는 아니다. 그때는 끝을 들으려고 옮긴 것이라 줄이지 않는다
 */
export function enteredEndFade(previous: number, current: number, duration: number): boolean {
  if (!inEndFadeWindow(current, duration) || inEndFadeWindow(previous, duration)) return false;
  const step = current - previous;
  return step > 0 && step <= NATURAL_STEP_SEC;
}

/** 끝 페이드가 소리를 거는 미디어(재생 스토어의 미디어 손잡이) */
export interface EndFadeMedia {
  performanceId: number;
  applyVolume: (volume: number, muted: boolean) => void;
  currentTime?: () => number;
}

/** 끝 페이드가 읽는 재생 상태. 스토어가 채운다(테스트는 가짜를 넣는다) */
export interface EndFadeHost<Timer> {
  media: () => EndFadeMedia | null;
  /** 사용자 볼륨·음소거(줄이지 않은 값) */
  volume: () => number;
  muted: () => boolean;
  /** 진행 알림이 마지막으로 알린 위치·길이(초) */
  position: () => number;
  duration: () => number;
  playing: () => boolean;
  /** 끝나면 다음 곡으로 넘어가는 상황인지 */
  advancesAtEnd: () => boolean;
  setInterval: (tick: () => void, ms: number) => Timer;
  clearInterval: (timer: Timer) => void;
}

/** 진행 알림(0.25초쯤) 사이를 메워 소리가 계단처럼 줄지 않게 하는 간격 */
export const END_FADE_TICK_MS = 100;

/** 미디어가 알린 볼륨이 페이드가 건 값보다 이만큼 크면 사용자가 올린 것으로 본다 */
const USER_VOLUME_EPSILON = 0.01;

/**
 * 끝 페이드 한 벌. 줄인 소리는 미디어에만 걸고 사용자 볼륨은 바꾸지 않는다.
 * 재생 중일 때만 타이머가 돈다(멈추면 타이머를 내리고 다시 틀면 다시 건다).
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
    const position = current ?? media.currentTime?.() ?? host.position();
    active.level = host.volume() * endFadeGain(position, host.duration());
    media.applyVolume(active.level, host.muted());
  };

  const stopTimer = () => {
    if (active?.timer == null) return;
    host.clearInterval(active.timer);
    active.timer = null;
  };

  const startTimer = () => {
    if (!active || active.timer !== null) return;
    active.timer = host.setInterval(tick, END_FADE_TICK_MS);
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
    if (!host.playing()) {
      stopTimer();
      return;
    }
    apply();
  }

  return {
    isActive: () => active !== null,
    /** 타이머가 도는 중인지(테스트·확인용) */
    isTicking: () => active?.timer != null,
    stop,

    /** 진행 알림마다: 끝 구간에 자연스럽게 들어오면 걸고, 벗어나거나 조건이 바뀌면 푼다 */
    progress(performanceId: number, previous: number, current: number, duration: number) {
      if (active && active.performanceId !== performanceId) stop();
      if (active) {
        if (!inEndFadeWindow(current, duration) || !host.advancesAtEnd()) stop();
        else apply(current);
        return;
      }
      if (host.playing() && enteredEndFade(previous, current, duration) && host.advancesAtEnd()) {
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

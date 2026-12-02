import type { VideoPlayer } from 'expo-video';

/**
 * 1:1 비교 엔진이 영상 한쪽을 다루는 손잡이. 웹 <video> 요소가 그대로 맞고,
 * 앱은 expo-video 플레이어를 `ClipMedia` 로 감싸 같은 모양으로 쓴다.
 */
export interface FocusMedia {
  currentTime: number;
  readonly duration: number;
  readonly paused: boolean;
  readonly ended: boolean;
  playbackRate: number;
  volume: number;
  muted: boolean;
  play(): Promise<void>;
  pause(): void;
}

/** 옮긴 자리를 이만큼 안에서 따라잡으면 옮기기가 끝난 것으로 본다 */
const SEEK_SETTLE_SEC = 0.3;
/** 옮긴 뒤 이 시간이 지나면 플레이어가 알려 주는 위치를 그대로 믿는다 */
const SEEK_HOLD_MS = 1000;

/**
 * expo-video 플레이어를 <video> 처럼 쓰게 하는 감싸개.
 * - 위치를 옮긴 직후에는 플레이어가 옛 위치를 돌려줄 수 있어, 따라잡을 때까지 옮긴 자리를 돌려준다.
 * - `paused` 는 <video> 처럼 「틀라고 했는지」다. 플레이어의 playing 은 불러오는 동안 false 라, 그대로 쓰면
 *   불러오는 중에 다시 눌러도 멈추지 않고 또 틀었다.
 */
export class ClipMedia implements FocusMedia {
  private seekTarget: number | null = null;
  private seekAt = 0;
  private endedFlag = false;
  private wantPlay = false;
  private rate = 1;

  constructor(private readonly player: VideoPlayer) {}

  get currentTime(): number {
    const actual = this.player.currentTime;
    if (this.seekTarget === null) return actual;
    if (
      Math.abs(actual - this.seekTarget) < SEEK_SETTLE_SEC ||
      Date.now() - this.seekAt > SEEK_HOLD_MS
    ) {
      this.seekTarget = null;
      return actual;
    }
    return this.seekTarget;
  }

  set currentTime(seconds: number) {
    this.seekTarget = seconds;
    this.seekAt = Date.now();
    this.endedFlag = false;
    this.player.currentTime = seconds;
  }

  get duration(): number {
    return this.player.duration;
  }

  get paused(): boolean {
    return !this.wantPlay;
  }

  get ended(): boolean {
    return this.endedFlag;
  }

  get playbackRate(): number {
    return this.rate;
  }

  /**
   * iOS 플레이어는 빠르기를 바꾸면 그 자리에서 재생을 시작한다. 동시 재생은 멈춘 동안에도 따라가는 쪽 빠르기를
   * 계속 고쳐서, 멈춘 1:1 에서 따라가는 쪽이 저절로 돌았다 멈췄다 했다. 멈춘 동안은 기억만 하고 틀 때 건다
   */
  set playbackRate(rate: number) {
    this.rate = rate;
    if (this.wantPlay && this.player.playbackRate !== rate) this.player.playbackRate = rate;
  }

  get volume(): number {
    return this.player.volume;
  }

  set volume(value: number) {
    this.player.volume = value;
  }

  get muted(): boolean {
    return this.player.muted;
  }

  set muted(value: boolean) {
    this.player.muted = value;
  }

  play(): Promise<void> {
    if (this.player.status === 'error') return Promise.reject(new Error('clip failed'));
    this.endedFlag = false;
    this.wantPlay = true;
    this.player.play();
    if (this.player.playbackRate !== this.rate) this.player.playbackRate = this.rate;
    return Promise.resolve();
  }

  pause(): void {
    this.wantPlay = false;
    this.player.pause();
  }

  /** 플레이어가 재생을 시작·멈췄다. 불러오는 중에 잠깐 false 가 되는 것은 멈춤으로 보지 않는다 */
  syncPlaying(isPlaying: boolean) {
    if (isPlaying) this.wantPlay = true;
    else if (this.player.status !== 'loading') this.wantPlay = false;
  }

  /** 끝까지 재생했다 (플레이어의 playToEnd) */
  markEnded() {
    this.endedFlag = true;
    this.wantPlay = false;
  }

  /** 불러오지 못했다 */
  markFailed() {
    this.wantPlay = false;
  }
}

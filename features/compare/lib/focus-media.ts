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

/** 창 끝에서 이만큼 안에 오면 끝난 것으로 본다 */
const WINDOW_END_GUARD_SEC = 0.05;

/**
 * 원본 파일 영상을 악장 창 하나로 보이게 하는 감싸개(1:1 전곡). 엔진은 창 안 초(0 = 악장 시작)만 본다.
 * 파일은 창 밖도 이어서 돌므로, 창 끝을 넘었는지는 엔진이 프레임마다 `stopAtEnd` 로 본다
 */
export class WindowedMedia implements FocusMedia {
  private endedFlag = false;

  /**
   * @param inner 원본 파일 영상
   * @param startSec 창 시작의 파일 초
   * @param lengthSec 창 길이(초)
   */
  constructor(
    readonly inner: FocusMedia,
    private readonly startSec: number,
    private readonly lengthSec: number
  ) {}

  get currentTime(): number {
    const local = this.inner.currentTime - this.startSec;
    return Number.isFinite(local) ? Math.max(0, Math.min(this.lengthSec, local)) : 0;
  }

  set currentTime(seconds: number) {
    this.endedFlag = false;
    this.inner.currentTime = this.startSec + Math.max(0, Math.min(this.lengthSec, seconds));
  }

  get duration(): number {
    return this.lengthSec;
  }

  get paused(): boolean {
    return this.inner.paused;
  }

  get ended(): boolean {
    return this.endedFlag || this.inner.ended;
  }

  get playbackRate(): number {
    return this.inner.playbackRate;
  }

  set playbackRate(rate: number) {
    this.inner.playbackRate = rate;
  }

  get volume(): number {
    return this.inner.volume;
  }

  set volume(value: number) {
    this.inner.volume = value;
  }

  get muted(): boolean {
    return this.inner.muted;
  }

  set muted(value: boolean) {
    this.inner.muted = value;
  }

  /** <video> 처럼 끝난 뒤 틀면 처음부터. 창 밖에 있으면(파일을 막 실었을 때) 창 시작으로 */
  play(): Promise<void> {
    const local = this.inner.currentTime - this.startSec;
    if (this.endedFlag || !(local >= 0) || local >= this.lengthSec - WINDOW_END_GUARD_SEC) {
      this.currentTime = 0;
    }
    return this.inner.play();
  }

  pause(): void {
    this.inner.pause();
  }

  /** 재생 중에 창 끝을 넘었으면 멈추고 끝난 것으로 적는다. 멈췄으면 true */
  stopAtEnd(): boolean {
    if (this.inner.paused) return false;
    if (this.inner.currentTime - this.startSec < this.lengthSec - WINDOW_END_GUARD_SEC)
      return false;
    this.endedFlag = true;
    this.inner.pause();
    return true;
  }
}

/** 크로스페이드(Web Audio)는 영상 요소 자체가 있어야 한다. 감싼 손잡이면 속 요소를 꺼낸다 */
export function innerMedia(media: FocusMedia): FocusMedia {
  return media instanceof WindowedMedia ? media.inner : media;
}

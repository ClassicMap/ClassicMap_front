import { sectorNames } from '@/lib/data/legacy-names';
import { type NameSidecar } from '@/lib/i18n';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createEndFade } from '@/lib/player/end-fade';
import { mediaAlignmentsOf } from '@/lib/player/media-alignment-cache';
import { fullMediaEnabled } from '@/lib/player/full-media-mode';
import { nativeVideoModeNow } from '@/lib/player/native-video-mode';
import { playerLab } from '@/lib/player/player-lab';
import {
  type AutoplayRange,
  bandOffset,
  clipFadeSecFor,
  crossedEnd,
  continueOffered,
  extendedWindow,
  fadeSpan,
  fileCovering,
  type MomentSide,
  type PlayPath,
  type PlaySource,
  parseTrackMedia,
  resumableIn,
  sameSourceMoment,
  startFor,
  type TrackMedia,
  windowFor,
} from '@/lib/player/play-window';
import {
  type BandSource,
  clipOffsetSec,
  clipSecondsAt,
  clipSecondsOf,
  END_MARGIN_SEC,
  migrateSessionV1,
  resumableSeconds,
  sourceSecondsAt,
} from '@/lib/player/play-position';
import { type AutoplayBasis, type AutoplayCandidate, pickAutoplay } from '@/lib/player/autoplay';
import {
  resolveAhead,
  resolvedAhead,
  resolvePlaylistItem,
  resolveSectorQueue,
} from '@/lib/player/playlist';
import type { PieceGenre } from '@/lib/design/genre-palette';
import type { ClipAlignment } from '@/types/models';
import * as React from 'react';
import { AppState, Platform } from 'react-native';

/**
 * 비교 재생 상태. 화면 컴포넌트가 아니라 앱 전역에 두어, 다른 화면으로 가도 무엇을 어디까지
 * 들었는지 남는다 (전역 미니 플레이어가 같은 스토어를 읽는다).
 *
 * 실제 재생은 미디어(웹은 셸에 하나만 둔 <video>, 네이티브는 비교 화면의 YouTube)가 하고,
 * 스토어에는 `registerMedia`로 조작 손잡이만 건다. 재생 바·단축키·미니 플레이어는 손잡이로 조작한다.
 *
 * 연주별 위치·마지막 트랙은 저장해 두어 새로고침·앱 재시작 뒤에도 이어 들을 수 있다.
 */

/** 지금 고른 연주. 미니 플레이어가 제목·사진을 그리고 비교 화면으로 되돌아갈 때 쓴다 */
export interface ComparePlayerTrack {
  performanceId: number;
  /** 원본 영상. (pieceId, sourceId) 가 레퍼토리에 담는 「이 연주」다. 옛 저장 세션에는 없다 */
  sourceId?: number;
  pieceId: number;
  composerId: number;
  sectorId: number;
  pieceTitle: string;
  sectorName: string;
  artistId: number | null;
  artistName: string;
  artistImageUrl: string | null;
  /** 클립 길이(초) */
  durationSec: number;
  clipUrl?: string;
  videoId?: string;
  /** `videoId` 영상 안 구간 시각. 이어 붙인 원본만 startMs 와 다르다. 옛 저장 세션에는 없다 */
  videoStartMs?: number;
  videoEndMs?: number;
  startMs: number;
  endMs: number;
  /** 같은 구간 기준 연주에 맞춘 정렬 지도. 있으면 같은 지점 전환이 같은 마디로 간다 */
  alignment?: ClipAlignment | null;
  /** 원본 파일 재생 정보(데이터만). 원본 파일로 틀지는 고를 때 정한다(`fullMedia` 스위치) */
  media?: TrackMedia | null;
  /** 제목·연주자 이름의 한국어·영어. 그릴 때 relocalize 로 지금 언어를 고른다 */
  names?: NameSidecar;
}

/**
 * 듣던 구간 안에서 연주자를 바꿀 때 어디서 이어 들을지. 다른 곡(구간)으로 넘어가면 늘 처음부터 튼다.
 * - resume: 연주자마다 듣던 자리에서 이어 듣는다 (기본)
 * - align: 방금 듣던 지점과 같은 마디로 맞춰 듣는다 (정렬 지도, 없으면 같은 비율 지점)
 */
export type SwitchMode = 'resume' | 'align';

/** 대기열 줄에 보일 것. 연주를 미리 고르지 않고 목록 화면이 이미 가진 작품 정보만 담는다 */
export interface QueueItemMeta {
  title: string;
  composer: string;
  /** 줄 그림: 대표 연주 영상 썸네일이나 작곡가 사진 */
  image: string | null;
  /** 자동 재생 줄에 보이는 고른 까닭 */
  reason?: string;
  /** 줄 그림으로 쓸 작곡가 사진을 찾는 데 쓴다 */
  composerId?: number;
  /** title·composer·reason 의 한국어·영어. 세션에 저장한 줄도 그릴 때 relocalize 로 지금 언어를 고른다 */
  names?: NameSidecar;
}

/**
 * 자동 재생이 고른 곡에 남겨 두는 것. 목록을 이어 붙일 때 맨 끝 곡이 기준이 되므로 그 곡의 작곡가·장르와,
 * 번갈아 고르는 차례(비슷한 곡·취향 추천 가운데 어느 쪽이었는지)를 알아야 한다
 */
export interface AutoplayPick {
  composerId: number;
  genre: PieceGenre | null;
  side: 'similar' | 'taste';
}

/** 재생 목록의 한 곡(작품의 한 구간). 어느 연주로 틀지는 그 곡 차례가 올 때 정한다 */
export interface PlaylistItem {
  pieceId: number;
  /** 정해진 구간. 없으면 그 작품에서 처음 여는 구간 */
  sectorId: number | null;
  meta?: QueueItemMeta;
  /** 사용자가 「대기열에 추가」로 직접 넣은 곡. 자동 재생 목록 끝에 놓이고, 목록을 새로 만들어도 남는다 */
  pinned?: boolean;
  /** 이 연주로 튼다(비교 화면의 연주 카드에서 넣었을 때). 없거나 못 틀면 평소 규칙으로 고른다 */
  performanceId?: number;
  /** 자동 재생이 고른 곡이면 남는다(옛 세션의 곡·직접 넣은 곡에는 없다) */
  picked?: AutoplayPick;
}

/** 자동 재생 목록에서 사용자가 직접 넣은 곡만 */
function pinnedOf(items: readonly PlaylistItem[]): PlaylistItem[] {
  return items.filter((item) => item.pinned);
}

/** 자동 재생 목록에서 자동으로 고른 곡 수(직접 넣은 곡은 세지 않는다) */
function pickedCount(items: readonly PlaylistItem[]): number {
  return items.reduce((count, item) => count + (item.pinned ? 0 : 1), 0);
}

/**
 * 재생을 누른 화면의 곡 목록(대기열의 「이어서 재생」).
 * - list: 영화·홈·작곡가·둘러보기 목록
 * - compare: 비교 화면의 구간들
 */
export interface Playlist {
  kind: 'list' | 'compare';
  items: readonly PlaylistItem[];
  /** 이 목록에서 마지막으로 튼 자리. 남은 곡은 items[index + 1] 부터. 아직 안 틀었으면 -1 */
  index: number;
  /** 대기열 패널에 보일 출처 이름 */
  name?: string;
  /** name 의 한국어·영어. 그릴 때 relocalize 로 지금 언어를 고른다 */
  names?: NameSidecar;
  /** 셔플했을 때 원래 순서. 셔플을 끄면 지금 곡 다음부터 이 순서로 돌아간다 */
  original?: readonly PlaylistItem[];
}

/** 지금 곡이 어디서 왔나: 이어서 재생 목록, 목록 밖에서 끼운 곡(비교 화면 카드 등), 자동 재생 */
export type QueueOrigin = 'source' | 'insert' | 'autoplay';

/** 들은 곡 한 줄. 다시 틀 때 그 연주 그대로 튼다 */
export interface QueueEntry {
  track: ComparePlayerTrack;
  origin: QueueOrigin;
  /** 이어서 재생 목록에서 온 곡이면 그 자리 */
  sourceIndex: number | null;
  meta?: QueueItemMeta;
}

export type RepeatMode = 'off' | 'all' | 'one';

/** 웹 셸의 영상이 지금 어디에 떠 있는지. 'slot'이면 비교 화면 안, 'mini'면 미니 플레이어 */
export type PlayerSurface = 'slot' | 'mini' | 'none';

export interface ComparePlayerState {
  current: ComparePlayerTrack | null;
  playing: boolean;
  /** 사용자가 방금 재생을 눌러 고른 연주. 미디어가 붙으면 바로 재생하고 지운다 */
  playIntent: number | null;
  /**
   * 재생 막대가 그리는 위치(초)와 길이(초). 클립이면 클립 초, 원본 파일이면 재생 창 처음부터 잰 초다.
   * 저장·판정은 원본 좌표(`sourceSec`)로 한다
   */
  progress: { current: number; duration: number };
  /** 지금 위치(원본 좌표 초) */
  sourceSec: number;
  /** 지금 트랙을 무엇으로 어디까지 트는지. 고를 때 정한다 */
  source: PlaySource | null;
  /**
   * 대기열·재생 목록·자동 재생이 어디까지 트는지(원본 파일이 있을 때만 뜻이 있다). 기본은 하이라이트만.
   * 대기열 패널에서 바꾼다(스위치를 켰을 때만 보인다)
   */
  autoplayRange: AutoplayRange;
  /**
   * 원본 파일을 싣거나 옮긴 자리의 데이터를 기다리는 연주(performance id). 클립이면 적지 않는다.
   * 화면은 1초 넘게 이어질 때만 로딩 표시를 띄운다
   */
  bufferingId: number | null;
  /** 연주(performance id)별로 마지막으로 듣던 위치(원본 좌표 초). 없으면 처음(띠 시작)부터 */
  positions: Readonly<Record<number, number>>;
  volume: number;
  muted: boolean;
  switchMode: SwitchMode;
  /** 1:1에서 연주자를 바꿀 때 두 소리를 잠깐 겹쳐 넘긴다 (웹). 기본은 끔 */
  crossfade: boolean;
  /** 비교 화면 영화관 모드 */
  theater: boolean;
  /** 지금 곡(구간)의 재생 가능한 연주들. 재생 바의 이전·다음 연주자가 이 순서를 돈다 */
  queue: readonly ComparePlayerTrack[];
  /** 재생을 누른 화면의 곡 목록(이어서 재생). 없으면 자동 재생만 이어진다 */
  playlist: Playlist | null;
  /** 지금 곡이 어디서 왔나 */
  origin: QueueOrigin;
  /** 들은 곡(오래된 것부터). 이전 곡은 이 순서를 거슬러 간다 */
  history: readonly QueueEntry[];
  /** 이전 곡으로 돌아오며 뒤로 미룬 곡. 다음 곡은 이것부터 튼다(대기열의 「다음에 재생」) */
  forward: readonly QueueEntry[];
  /** 목록이 끝나면 비슷한 곡을 이어 튼다 */
  autoplay: boolean;
  /** 자동 재생으로 이어질 곡(앞에서부터). 지금 곡이 바뀔 때마다 다시 고른다 */
  autoplayItems: readonly PlaylistItem[];
  /** 자동 재생 곡을 고르는 중인지, 골랐는지, 못 찾았는지 */
  autoplayStatus: 'idle' | 'loading' | 'ready' | 'empty';
  shuffle: boolean;
  repeat: RepeatMode;
  /**
   * 재생 바의 이전·다음 곡(또는 끝나서 넘어감)으로 곡이 바뀔 때마다 늘어난다.
   * 그 작품의 비교 화면이 열려 있으면 화면도 그 구간으로 따라간다
   */
  navigation: { seq: number; pieceId: number; sectorId: number };
  /** 새로고침 뒤 되살린 트랙이라 아직 한 번도 재생하지 않았다 */
  restored: boolean;
  surface: PlayerSurface;
  /** 셸 영상이 전체 화면이다 */
  fullscreen: boolean;
  /** 두 연주자 집중 비교 중이면 셸 영상은 쉬고 집중 비교 화면이 재생을 맡는다 */
  focus: { a: number; b: number } | null;
  /** 재생을 맡은 미디어가 붙어 있다. 네이티브에서 비교 화면이 사라지면 false */
  mediaAttached: boolean;
}

/** 화면에 붙은 미디어를 조작하는 손잡이 */
export interface ComparePlayerMedia {
  performanceId: number;
  play: () => void;
  pause: () => void;
  seek: (seconds: number) => void;
  applyVolume: (volume: number, muted: boolean) => void;
  /** 지금 재생 위치(초). 진행 알림보다 촘촘해야 할 때(1:1 비교로 넘겨줄 때·끝 페이드) 읽는다 */
  currentTime?: () => number;
}

/** 비교 화면이 셸 영상에 내주는 자리 (웹) */
export interface PlayerSlot {
  performanceId: number;
  element: HTMLElement;
  fit: 'cover' | 'contain';
  radius: number;
  /** 영상 기본 조작부를 보인다 (좁은 화면) */
  controls: boolean;
}

/** 셸 영상이 화면들에 빌려주는 것: 영상 위에 겹칠 자리와 전체 화면 */
export interface PlayerHostHandle {
  overlay: HTMLElement;
  requestFullscreen: () => Promise<void>;
  /** 전체 화면(또는 화면을 덮은 상태)에서 나온다 */
  exitFullscreen: () => void;
}

/**
 * 들은 기록 신호. 끝까지(90% 이상) 들었는지, 몇 초 안에 넘겼는지만 알린다.
 * 추천을 사용자에 맞게 고치는 데 쓰고, 보낼지는 듣는 쪽(listening-events)이 정한다
 */
export interface ListeningSignal {
  kind: 'finish' | 'skip';
  track: ComparePlayerTrack;
}

/** 이 지점까지 가면 끝까지 들은 것으로 본다 */
const FINISH_RATIO = 0.9;
/** 그러려면 이만큼은 실제로 재생했어야 한다 */
const FINISH_PLAYED_RATIO = 0.5;
/** 작품을 떠날 때 이보다 적게 재생했으면 넘긴 것으로 본다 */
const SKIP_SEC = 10;
/** 재생 위치가 한 번에 이보다 많이 움직이면 탐색으로 보고 재생 시간에 넣지 않는다 */
const MAX_TICK_SEC = 2;

const VOLUME_KEY = 'classicmap.player.volume';
const MUTED_KEY = 'classicmap.player.muted';
const SWITCH_MODE_KEY = 'classicmap.player.switch-mode';
const CROSSFADE_KEY = 'classicmap.player.crossfade';
const AUTOPLAY_KEY = 'classicmap.player.autoplay';
const SHUFFLE_KEY = 'classicmap.player.shuffle';
const REPEAT_KEY = 'classicmap.player.repeat';
const AUTOPLAY_RANGE_KEY = 'classicmap.player.autoplay-range';
/** v2: 연주별 위치가 원본 좌표 초다(v1 은 클립 초). v1 만 있으면 옮겨 읽는다(lib/player/play-position.ts) */
const SESSION_KEY = 'classicmap.player.session.v2';
const SESSION_V1_KEY = 'classicmap.player.session.v1';
/** 들은 곡은 최근 것만 이만큼 남긴다 */
const MAX_HISTORY = 30;
/** 자동 재생 목록을 한 번에 이만큼 만들어 두고 */
const AUTOPLAY_LENGTH = 20;
const AUTOPLAY_MIN = 5;
const AUTOPLAY_MAX = 30;
/**
 * 자동 재생 목록을 이만큼으로 채워 둔다. 대기열 패널이 한 화면에 들어가는 줄 수를 알려 주면 그 수에 맞춘다
 * (곡이 하나 넘어가면 끝에 하나를 이어 붙여 늘 같은 길이). 패널을 연 적이 없으면 기본 길이다
 */
let autoplayTarget = AUTOPLAY_LENGTH;
/** 연주별 위치는 최근 것만 이만큼 남긴다 */
const MAX_POSITIONS = 200;
const SAVE_THROTTLE_MS = 2000;
/** 재생 바의 이전 버튼: 이보다 더 들었으면 지금 곡을 처음으로 돌리고, 아니면 이전 곡으로 간다 */
const RESTART_SEC = 3;
/** 틀 연주가 없는 곡을 건너뛰며 찾을 때 이만큼까지만 본다 */
const MAX_SKIP = 5;
/**
 * 원본 파일을 손으로 옮길 때 작품 끝에서 이만큼 앞까지만 간다. 끝에 딱 놓으면 창 끝 판정(`crossedEnd`: 직전 < 끝 ≤ 이번)이
 * 영영 걸리지 않아, 다음 곡으로 못 넘어가고 작품 뒤(박수·다음 곡)가 이어 나온다
 */
const SEEK_END_GUARD_SEC = 0.1;

function readStored(key: string): string | null {
  if (Platform.OS !== 'web') return null;
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStored(key: string, value: string) {
  if (Platform.OS !== 'web') return;
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // 사생활 보호 창 등에서는 기억하지 못해도 재생에는 지장이 없다
  }
}

function initialVolume(): number {
  const raw = readStored(VOLUME_KEY);
  const stored = raw === null ? Number.NaN : Number(raw);
  return Number.isFinite(stored) && stored >= 0 && stored <= 1 ? stored : 1;
}

// ─── 저장: 마지막 트랙 + 연주별 위치 ─────────────────────────────

interface StoredSession {
  current: ComparePlayerTrack | null;
  /** [performanceId, 원본 좌표 초] 오래된 것부터 */
  positions: [number, number][];
  playlist: Playlist | null;
  origin?: QueueOrigin;
  history?: QueueEntry[];
  forward?: QueueEntry[];
  autoplayItems?: PlaylistItem[];
}

function isPlaylistItem(value: unknown): value is PlaylistItem {
  if (!value || typeof value !== 'object') return false;
  const entry = value as Record<string, unknown>;
  return (
    typeof entry.pieceId === 'number' &&
    (entry.sectorId === null || typeof entry.sectorId === 'number')
  );
}

function isPlaylist(value: unknown): value is Playlist {
  if (!value || typeof value !== 'object') return false;
  const record = value as Record<string, unknown>;
  if (record.kind !== 'list' && record.kind !== 'compare') return false;
  if (!Array.isArray(record.items) || typeof record.index !== 'number') return false;
  const items = record.items as unknown[];
  if (record.index < -1 || record.index >= items.length) return false;
  if (
    record.original !== undefined &&
    !(Array.isArray(record.original) && record.original.every(isPlaylistItem))
  )
    return false;
  return items.every(isPlaylistItem);
}

function isOrigin(value: unknown): value is QueueOrigin {
  return value === 'source' || value === 'insert' || value === 'autoplay';
}

function parseEntries(value: unknown): QueueEntry[] {
  if (!Array.isArray(value)) return [];
  return value.filter((entry): entry is QueueEntry => {
    if (!entry || typeof entry !== 'object') return false;
    const record = entry as Record<string, unknown>;
    return (
      isTrack(record.track) &&
      isOrigin(record.origin) &&
      (record.sourceIndex === null || typeof record.sourceIndex === 'number')
    );
  });
}

function isTrack(value: unknown): value is ComparePlayerTrack {
  if (!value || typeof value !== 'object') return false;
  const track = value as Record<string, unknown>;
  return (
    typeof track.performanceId === 'number' &&
    typeof track.pieceId === 'number' &&
    typeof track.composerId === 'number' &&
    typeof track.sectorId === 'number' &&
    typeof track.pieceTitle === 'string' &&
    typeof track.sectorName === 'string' &&
    typeof track.artistName === 'string' &&
    typeof track.durationSec === 'number' &&
    typeof track.startMs === 'number' &&
    typeof track.endMs === 'number'
  );
}

function parseSession(raw: string | null): StoredSession | null {
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    const record = parsed as {
      current?: unknown;
      positions?: unknown;
      playlist?: unknown;
      origin?: unknown;
      history?: unknown;
      forward?: unknown;
      autoplayItems?: unknown;
    };
    const positions = Array.isArray(record.positions)
      ? record.positions.filter(
          (entry): entry is [number, number] =>
            Array.isArray(entry) &&
            entry.length === 2 &&
            typeof entry[0] === 'number' &&
            typeof entry[1] === 'number' &&
            Number.isFinite(entry[1])
        )
      : [];
    const current = isTrack(record.current) ? record.current : null;
    return {
      current,
      positions,
      playlist: current && isPlaylist(record.playlist) ? record.playlist : null,
      origin: isOrigin(record.origin) ? record.origin : undefined,
      history: parseEntries(record.history).slice(-MAX_HISTORY),
      forward: current ? parseEntries(record.forward) : [],
      autoplayItems:
        current && Array.isArray(record.autoplayItems)
          ? record.autoplayItems.filter(isPlaylistItem)
          : [],
    };
  } catch {
    return null;
  }
}

/** 최근에 적은 연주가 뒤로 오는 순서. 잘라 낼 때 앞(오래된 것)부터 버린다 */
let positionOrder: number[] = [];

function touchOrder(performanceId: number) {
  const index = positionOrder.indexOf(performanceId);
  if (index >= 0) positionOrder.splice(index, 1);
  positionOrder.push(performanceId);
}

function serializeSession(): string {
  const keep = positionOrder.slice(-MAX_POSITIONS);
  const positions: [number, number][] = keep
    .filter((id) => state.positions[id] !== undefined)
    .map((id) => [id, Math.round(state.positions[id] * 10) / 10]);
  return JSON.stringify({
    current: state.current,
    positions,
    playlist: state.playlist,
    origin: state.origin,
    history: [...state.history],
    forward: [...state.forward],
    autoplayItems: [...state.autoplayItems],
  } satisfies StoredSession);
}

let saveTimer: ReturnType<typeof setTimeout> | null = null;
let dirty = false;

function flushSession() {
  if (saveTimer) {
    clearTimeout(saveTimer);
    saveTimer = null;
  }
  if (!dirty) return;
  dirty = false;
  const value = serializeSession();
  if (Platform.OS === 'web') writeStored(SESSION_KEY, value);
  else void AsyncStorage.setItem(SESSION_KEY, value).catch(() => undefined);
}

function scheduleSave() {
  dirty = true;
  if (saveTimer) return;
  saveTimer = setTimeout(flushSession, SAVE_THROTTLE_MS);
}

function sessionPatch(session: StoredSession | null): Partial<ComparePlayerState> {
  if (!session) return {};
  const positions: Record<number, number> = {};
  for (const [id, seconds] of session.positions) positions[id] = seconds;
  positionOrder = session.positions.map(([id]) => id);
  const current = session.current
    ? { ...session.current, media: parseTrackMedia(session.current.media) }
    : null;
  // 되살린 곡은 클립으로 싣는다(스위치는 처음 읽는 순간 굳으므로 켜질 때 읽지 않는다).
  // 모듈을 읽는 중(state 를 만들기 전)에도 불리므로 state 를 보지 않는다
  const source = current ? clipSource(current) : null;
  const resumeAt = current ? clipSecondsAt(positions[current.performanceId], current) : 0;
  // 두 언어 이름 없이 저장한 자동 재생 줄은 만들 때 언어로 굳어 있다. 버리고 다시 고른다(직접 넣은 곡은 남긴다)
  const autoplayItems = (session.autoplayItems ?? []).filter(
    (item) => item.pinned || item.meta?.names
  );
  return {
    positions,
    current,
    playlist: session.playlist,
    // 대기열 전에 저장한 세션은 출처 목록에서 튼 곡으로 본다
    origin: session.origin ?? (session.playlist ? 'source' : 'insert'),
    history: session.history ?? [],
    forward: session.forward ?? [],
    // 새로고침해도 만들어 둔 자동 재생 목록을 그대로 잇는다
    autoplayItems,
    autoplayStatus: autoplayItems.length ? 'ready' : 'idle',
    restored: current !== null,
    progress: { current: resumeAt, duration: current?.durationSec ?? 0 },
    source,
    sourceSec: (source?.offsetSec ?? 0) + resumeAt,
  };
}

// ─── 상태 ─────────────────────────────────────────────────────

/**
 * `state` 를 다 만들었는가. 웹은 `state` 를 만드는 중에 저장된 세션을 되살리는데(`sessionPatch`), 그 사이에
 * `state` 를 읽으면 초기화 전 접근(TDZ)으로 모듈이 통째로 죽는다. 상태를 읽는 함수는 이 값을 먼저 본다
 */
let stateReady = false;

let state: ComparePlayerState = {
  current: null,
  playing: false,
  playIntent: null,
  progress: { current: 0, duration: 0 },
  sourceSec: 0,
  source: null,
  autoplayRange: readStored(AUTOPLAY_RANGE_KEY) === 'full' ? 'full' : 'highlight',
  bufferingId: null,
  positions: {},
  volume: initialVolume(),
  muted: readStored(MUTED_KEY) === '1',
  // 연주자를 바꾸면 기본으로 같은 대목에서 잇는다(직접 「이어서」를 고른 사람은 그대로)
  switchMode: readStored(SWITCH_MODE_KEY) === 'resume' ? 'resume' : 'align',
  crossfade: readStored(CROSSFADE_KEY) === 'on',
  theater: false,
  queue: [],
  playlist: null,
  origin: 'insert',
  history: [],
  forward: [],
  autoplay: readStored(AUTOPLAY_KEY) !== 'off',
  autoplayItems: [],
  autoplayStatus: 'idle',
  shuffle: readStored(SHUFFLE_KEY) === 'on',
  repeat: (() => {
    const stored = readStored(REPEAT_KEY);
    return stored === 'all' || stored === 'one' ? stored : 'off';
  })(),
  navigation: { seq: 0, pieceId: 0, sectorId: 0 },
  restored: false,
  surface: 'none',
  fullscreen: false,
  focus: null,
  mediaAttached: false,
  // 웹은 동기로 바로 되살린다
  ...(Platform.OS === 'web'
    ? sessionPatch(
        parseSession(readStored(SESSION_KEY) ?? migrateSessionV1(readStored(SESSION_V1_KEY)))
      )
    : {}),
};
stateReady = true;

let media: ComparePlayerMedia | null = null;
/**
 * 끝까지 재생된 지금 연주. 앱 플레이어(안드로이드 ExoPlayer·iOS AVPlayer)는 끝에 멈춘 채 play 만 받으면
 * 처음으로 돌아가지 않아 소리가 안 난다(웹 <video> 는 처음부터 다시 튼다). 다시 틀 때 띠 시작으로 옮기려고 둔다
 */
let endedId: number | null = null;
const listeners = new Set<() => void>();

const listeningListeners = new Set<(signal: ListeningSignal) => void>();

/** 지금 듣는 작품. 연주자를 바꿔도 같은 작품이면 이어진다 */
interface PieceVisit {
  pieceId: number;
  /** 이 작품에서 실제로 재생한 초 */
  playedSec: number;
  started: boolean;
  /** 1:1 집중 비교를 열었다. 집중 비교는 스토어 밖에서 재생해 시간을 못 세니 넘김으로 보지 않는다 */
  engaged: boolean;
  lastTrack: ComparePlayerTrack;
  /** 이번 방문에서 끝까지 들었다고 알린 연주. A→B→A 로 돌아와도 다시 알리지 않는다 */
  finished: Set<number>;
  /** 마지막으로 본 위치가 띠 안이었다. 띠 밖(원본 파일로 이어 듣는 중)에서 떠나면 넘김으로 보지 않는다 */
  inBand: boolean;
}

let visit: PieceVisit | null = null;
/** 지금 연주에서 실제로 재생한 초와 마지막으로 본 위치 */
let listen: { performanceId: number; playedSec: number; lastSec: number | null } = {
  performanceId: 0,
  playedSec: 0,
  lastSec: null,
};

function emitListening(kind: ListeningSignal['kind'], track: ComparePlayerTrack) {
  for (const listener of listeningListeners) listener({ kind, track });
}

/** 이 연주를 듣기 시작한다. 다른 작품으로 넘어가면 떠나는 작품을 짧게 들었는지 본다 */
function beginListening(track: ComparePlayerTrack) {
  if (visit && visit.pieceId !== track.pieceId) {
    if (visit.started && !visit.engaged && visit.inBand && visit.playedSec < SKIP_SEC)
      emitListening('skip', visit.lastTrack);
    visit = null;
  }
  if (!visit) {
    visit = {
      pieceId: track.pieceId,
      playedSec: 0,
      started: false,
      engaged: false,
      lastTrack: track,
      finished: new Set(),
      inBand: true,
    };
  }
  visit.lastTrack = track;
  if (listen.performanceId !== track.performanceId) {
    listen = { performanceId: track.performanceId, playedSec: 0, lastSec: null };
  }
}

/**
 * 들은 기록은 띠 기준이다(설계 4-4). 클립은 클립 초·클립 길이 그대로, 원본 파일은 띠 안 위치·띠 길이.
 * 띠 밖이면 위치가 null 이다
 */
function bandProgress(
  source: PlaySource,
  mediaSec: number,
  mediaDuration: number
): { at: number | null; total: number } {
  if (source.kind === 'clip') return { at: mediaSec, total: mediaDuration };
  return {
    at: bandOffset(source.offsetSec + mediaSec, source.band),
    total: source.band.toSec - source.band.fromSec,
  };
}

/** 재생 위치가 조금씩 나아간 만큼만 재생 시간으로 센다. 띠 밖은 세지 않는다 */
function countPlayback(track: ComparePlayerTrack, current: number | null, total: number) {
  if (!visit || visit.pieceId !== track.pieceId || listen.performanceId !== track.performanceId)
    beginListening(track);
  if (visit) visit.inBand = current !== null;
  if (current === null) {
    listen.lastSec = null;
    return;
  }
  const delta = listen.lastSec === null ? 0 : current - listen.lastSec;
  listen.lastSec = current;
  if (visit && delta > 0 && delta <= MAX_TICK_SEC) {
    listen.playedSec += delta;
    visit.playedSec += delta;
  }
  noteFinished(track, current, total);
}

function noteFinished(track: ComparePlayerTrack, current: number, total: number) {
  if (!visit || total <= 0 || visit.finished.has(track.performanceId)) return;
  if (current >= total * FINISH_RATIO && listen.playedSec >= total * FINISH_PLAYED_RATIO) {
    visit.finished.add(track.performanceId);
    emitListening('finish', track);
  }
}

function setState(patch: Partial<ComparePlayerState>) {
  state = { ...state, ...patch };
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function getState(): ComparePlayerState {
  return state;
}

/** 영어판 전에 저장한 재생 곡은 두 언어 이름(names)이 없다. 구간 연주에서 받아 채우고 다시 저장한다 */
function fillLegacyNames() {
  const track = state.current;
  if (!track || track.names) return;
  void sectorNames(track.sectorId).then((names) => {
    const current = state.current;
    if (!names || !current || current.performanceId !== track.performanceId || current.names)
      return;
    setState({
      current: {
        ...current,
        names: {
          pieceTitle: names.pieceTitle,
          sectorName: names.sectorName,
          artistName: names.artistByPerformance.get(current.performanceId),
        },
      },
    });
    scheduleSave();
  });
}

/** 되살린 곡은 연주자 차례가 없다(저장하지 않는다). 그 구간의 연주를 받아 연주자 넘기기를 되살린다 */
function refillQueue() {
  const track = state.current;
  if (!track || state.queue.length > 0) return;
  void resolveSectorQueue(track.sectorId)
    .then((queue) => {
      if (
        state.current?.performanceId !== track.performanceId ||
        state.queue.length > 0 ||
        queue.length === 0
      )
        return;
      setState({ queue });
    })
    .catch(() => undefined);
}

// 네이티브는 저장소가 비동기라 켜진 뒤 되살린다. 그 사이에 고른 연주가 있으면 위치만 합친다
if (Platform.OS !== 'web') {
  void AsyncStorage.getItem(SESSION_KEY)
    .then(async (raw) => raw ?? migrateSessionV1(await AsyncStorage.getItem(SESSION_V1_KEY)))
    .then((raw) => {
      const patch = sessionPatch(parseSession(raw));
      if (!patch.positions) return;
      const merged = { ...patch.positions, ...state.positions };
      if (state.current) setState({ positions: merged });
      else setState({ ...patch, positions: merged });
      fillLegacyNames();
      refillQueue();
      ensureAutoplay();
    })
    .catch(() => undefined);
  AppState.addEventListener('change', (next) => {
    // 원본 파일·스위치를 켠 클립은 백그라운드에서도 끝 페이드가 이어진다(타이머 대신 진행 알림마다 줄인다,
    // lib/player/end-fade.ts). 스위치를 끈 동안 클립은 main(0단계)처럼 백그라운드로 가는 순간 원래 소리로 되돌린다.
    // iOS 의 'inactive'(제어 센터·알림 배너·Face ID)는 화면 앞에 그대로라 끄지 않는다
    if (next === 'background' && state.source?.kind !== 'file' && !fullMediaEnabled())
      endFade.stop();
    if (next !== 'active') {
      flushSession();
      return;
    }
    // 백그라운드에서 소리를 끈 채 다음 곡을 오래 기다렸으면 그만둔다
    checkQuietStale();
    // 안드로이드는 백그라운드 동안 서버 요청이 끝나지 않아 자동 재생 목록 채우기·다음 곡 정하기가 멈췄을 수 있다.
    // 돌아오면 다시 한다(채울 게 없으면 아무것도 하지 않는다)
    ensureAutoplay();
    warmAhead();
  });
} else if (typeof window !== 'undefined') {
  fillLegacyNames();
  refillQueue();
  // 자동 재생 값들은 이 파일 아래쪽에서 만들어지므로 다 읽힌 뒤에 고른다
  setTimeout(ensureAutoplay, 0);
  window.addEventListener('pagehide', flushSession);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushSession();
  });
}

/**
 * 이 트랙을 트는 미디어의 0초가 원본의 몇 초인지. 지금 트랙이면 고를 때 정한 소스, 아니면 클립(1:1·YouTube 방식도 클립 초다)
 */
function mediaOffsetSec(track: BandSource & { performanceId: number }): number {
  if (!stateReady) return clipOffsetSec(track);
  const source = state.source;
  if (source && state.current?.performanceId === track.performanceId) return source.offsetSec;
  return clipOffsetSec(track);
}

/** 클립(또는 YouTube)으로 트는 소스. 창은 띠, 미디어 0초가 startMs */
function clipSource(track: ComparePlayerTrack, path: PlayPath = 'slot'): PlaySource {
  const band = { fromSec: track.startMs / 1000, toSec: track.endMs / 1000 };
  return {
    kind: 'clip',
    url: track.clipUrl ?? null,
    offsetSec: band.fromSec,
    band,
    window: { ...band, kind: 'band' },
    path,
  };
}

/**
 * 이 트랙을 무엇으로 틀지 정한다. 원본 파일은 스위치가 켜져 있고, 앱의 YouTube 방식이 아니고,
 * 파일 하나가 창 전체를 덮을 때만. 아니면 지금처럼 클립
 */
function decideSource(track: ComparePlayerTrack, path: PlayPath): PlaySource {
  const media = track.media;
  if (!media) return clipSource(track, path);
  if (Platform.OS !== 'web' && nativeVideoModeNow() !== 'clip') return clipSource(track, path);
  if (!fullMediaEnabled()) return clipSource(track, path);
  const band = { fromSec: media.band.startMs / 1000, toSec: media.band.endMs / 1000 };
  const work = { fromSec: media.work.startMs / 1000, toSec: media.work.endMs / 1000 };
  const window = windowFor(path, state.autoplayRange, band, work);
  const file = fileCovering(media, window);
  if (!file) return clipSource(track, path);
  return { kind: 'file', url: file.url, offsetSec: file.sourceStartMs / 1000, band, window, path };
}

/** 지금 소스. 고르기 전에 되살린 곡처럼 비어 있으면 클립 */
function sourceOf(track: ComparePlayerTrack): PlaySource {
  const source = state.source;
  return source && state.current?.performanceId === track.performanceId
    ? source
    : clipSource(track);
}

/** 재생 막대에 그릴 위치·길이. 클립이면 미디어 초 그대로, 원본 파일이면 창 처음부터 */
function viewOf(
  source: PlaySource,
  mediaSec: number,
  mediaDuration: number
): { current: number; duration: number } {
  if (source.kind === 'clip') return { current: mediaSec, duration: mediaDuration };
  const { window } = source;
  return {
    current: Math.max(0, source.offsetSec + mediaSec - window.fromSec),
    duration: window.toSec - window.fromSec,
  };
}

/** 원본 좌표 위치를 이 트랙 미디어의 초로. 없거나 미디어 앞이면 0(처음) */
function mediaSecondsOf(
  track: BandSource & { performanceId: number },
  sourceSec: number | undefined
): number {
  if (sourceSec === undefined) return 0;
  return Math.max(0, sourceSec - mediaOffsetSec(track));
}

/**
 * 지금 곡이 끝에 있다. 플레이어가 끝까지 재생했다고 알렸으면 소스와 상관없이 끝이다(원본 파일이 창 끝보다 먼저 끝나
 * 창 끝에 못 닿은 경우 포함). 그 밖에 원본 파일은 창 끝을 넘었거나 멈춘 채 막대를 맨 끝에 놓았을 때, 클립은 위치가 끝 근처일 때
 */
function atEnd(): boolean {
  const { current, progress } = state;
  if (!current) return false;
  if (windowEnd?.performanceId === current.performanceId) return true;
  if (endedId === current.performanceId) return true;
  const source = sourceOf(current);
  if (source.kind !== 'clip')
    return state.sourceSec >= source.window.toSec - 2 * SEEK_END_GUARD_SEC;
  return progress.duration > 0 && progress.current >= progress.duration - END_MARGIN_SEC;
}

/** 이어 들을 위치(미디어 초). 처음이거나 끝 근처면 0 */
function clampPosition(seconds: number, duration: number): number {
  return resumableSeconds(seconds, duration) ?? 0;
}

/** 「같은 지점」을 찾을 때 이 트랙을 어떻게 보는지. 지금 곡이면 미디어가 알린 길이를 쓴다 */
function momentSide(track: ComparePlayerTrack, source: PlaySource, isCurrent: boolean): MomentSide {
  const clipLength =
    isCurrent && source.kind === 'clip' && state.progress.duration > 0
      ? state.progress.duration
      : track.durationSec;
  const media = track.media;
  return {
    id: track.performanceId,
    // 클립이면 미디어 0초~클립 끝, 원본 파일이면 응답의 띠
    band:
      source.kind === 'clip'
        ? { fromSec: source.offsetSec, toSec: source.offsetSec + clipLength }
        : source.band,
    clipLengthSec: clipLength,
    alignment: track.alignment ?? null,
    work:
      source.kind === 'file' && media
        ? { fromSec: media.work.startMs / 1000, toSec: media.work.endMs / 1000 }
        : null,
    parts: source.kind === 'file' && media ? media.parts : [],
    sourceId: track.sourceId,
  };
}

/**
 * 같은 곡에서 연주자를 바꿀 때 새 연주를 어디서 틀지(원본 좌표 초). 전환 방식을 따른다.
 * 클립끼리는 예전과 같다(클립 지도 → 띠 안 비율, 끝 근처면 처음).
 * 원본 파일이면 같은 지점 규칙 3·4(lib/player/play-window.ts `sameSourceMoment`)를 쓰고, 못 찾거나 창 밖이면 창의 시작
 */
function sameSongStart(track: ComparePlayerTrack, source: PlaySource, mode: SwitchMode): number {
  const { current, positions } = state;
  if (
    mode === 'align' &&
    current &&
    current.performanceId !== track.performanceId &&
    state.progress.duration > 0 &&
    track.durationSec > 0
  ) {
    const target = sameSourceMoment(
      state.sourceSec,
      momentSide(current, sourceOf(current), true),
      momentSide(track, source, false),
      // 전곡 모드 비교 화면이 받아 둔 악장 정렬 지도(없으면 비율)
      mediaAlignmentsOf(track.pieceId)
    );
    if (source.kind === 'clip')
      return (
        source.offsetSec +
        (target === null ? 0 : clampPosition(target - source.offsetSec, track.durationSec))
      );
    return target !== null && resumableIn(target, source.window)
      ? target
      : startFor(source.path, source.window, source.band, undefined);
  }
  const saved = positions[track.performanceId];
  if (source.kind === 'clip')
    return (
      source.offsetSec +
      clampPosition(saved === undefined ? 0 : saved - source.offsetSec, track.durationSec)
    );
  return resumableIn(saved, source.window)
    ? (saved as number)
    : startFor(source.path, source.window, source.band, undefined);
}

/**
 * 고른 트랙을 어디서 틀지(원본 좌표 초).
 * - `fromSourceSec`(원본 좌표 초, 「전곡 듣기」·악장 곡선): 원본 파일이면 창 안일 때 그 자리
 * - `startAt`(띠 시작부터 잰 초, 들을 곳·1:1 넘겨받기): 그 자리. 목록에서 0 으로 틀면 창의 시작(「전곡」이면 작품 처음)
 * - 같은 곡의 연주자 바꾸기: 전환 방식
 * - 새 곡: 비교 화면이면 기억해 둔 자리가 창 안일 때 거기, 아니면 창의 시작(시작 위치 가드, 설계 4-1)
 */
function startSecFor(
  track: ComparePlayerTrack,
  source: PlaySource,
  options: SelectOptions,
  sameSong: boolean
): number {
  const { band, window, path } = source;
  const from = options.fromSourceSec;
  if (source.kind === 'clip') {
    const startAt =
      options.startAt ??
      (from !== undefined && Number.isFinite(from)
        ? from >= band.fromSec && from < band.toSec
          ? from - source.offsetSec
          : 0
        : undefined);
    const media =
      startAt !== undefined
        ? clampPosition(startAt, track.durationSec)
        : sameSong
          ? sameSongStart(track, source, options.mode ?? state.switchMode) - source.offsetSec
          : 0;
    return source.offsetSec + media;
  }
  if (from !== undefined && resumableIn(from, window)) return from;
  if (options.startAt !== undefined) {
    if (options.startAt <= 0) return startFor(path, window, band, undefined);
    const target = band.fromSec + options.startAt;
    return resumableIn(target, window) ? target : startFor(path, window, band, undefined);
  }
  if (sameSong) return sameSongStart(track, source, options.mode ?? state.switchMode);
  return startFor(path, window, band, state.positions[track.performanceId]);
}

/**
 * 이 트랙의 위치를 미디어 초로 받아 원본 좌표로 적는다. 처음이면(길이를 주면 끝 근처도) 위치를 지운다.
 * 재생 중 초마다 부르므로 구독자에게 알리지 않고 조용히 적는다
 */
function savePosition(
  track: BandSource & { performanceId: number },
  seconds: number,
  duration?: number
) {
  const media =
    duration !== undefined
      ? resumableSeconds(seconds, duration)
      : Number.isFinite(seconds) && seconds > 0
        ? seconds
        : null;
  writePosition(track.performanceId, media === null ? null : mediaOffsetSec(track) + media);
}

/** 원본 좌표 위치를 적는다. null 이면 지운다(처음부터) */
function writePosition(performanceId: number, sourceSec: number | null) {
  if (sourceSec === null) {
    forgetPositions([performanceId]);
    return;
  }
  touchOrder(performanceId);
  scheduleSave();
  if (state.positions[performanceId] === sourceSec) return;
  state = { ...state, positions: { ...state.positions, [performanceId]: sourceSec } };
}

/** 이 연주들의 기억해 둔 위치를 버린다 */
function forgetPositions(performanceIds: readonly number[]) {
  const positions = { ...state.positions };
  let changed = false;
  for (const id of performanceIds) {
    if (positions[id] === undefined) continue;
    delete positions[id];
    changed = true;
  }
  if (!changed) return;
  positionOrder = positionOrder.filter((id) => positions[id] !== undefined);
  scheduleSave();
  state = { ...state, positions };
}

// ─── 웹 셸 영상의 자리 ─────────────────────────────────────────

const slots = new Set<PlayerSlot>();
let miniTarget: HTMLElement | null = null;
let host: PlayerHostHandle | null = null;
const surfaceListeners = new Set<() => void>();

function notifySurface() {
  surfaceListeners.forEach((listener) => listener());
}

interface SelectOptions {
  play: boolean;
  /**
   * 재생을 시작한 길(재생 창을 정한다, 원본 파일일 때만 뜻이 있다). 안 주면 같은 곡의 연주자 바꾸기는 지금 길을 잇고,
   * 그 밖은 비교 화면(slot)
   */
  path?: PlayPath;
  queue?: readonly ComparePlayerTrack[];
  mode?: SwitchMode;
  /** 띠(클립) 시작부터 잰 초. 들을 곳·1:1 넘겨받기. 목록에서 0 이면 창의 시작 */
  startAt?: number;
  /**
   * 원본 좌표 초. 원본 파일로 틀면 창 안일 때 그 자리부터 튼다(띠 앞도 된다: 「전곡 듣기」·악장 곡선 누르기).
   * 기억해 둔 자리보다 앞선다. 클립으로 틀면 띠 안일 때만 그 자리, 아니면 클립 처음
   */
  fromSourceSec?: number;
  /** 재생을 누른 화면의 곡 목록. 주면 그 목록이 새 「이어서 재생」이 된다 */
  playlist?: Playlist | null;
  /** 하던 목록은 그대로 두고 이 곡을 끼워 튼다(비교 화면에서 목록 밖의 곡을 고를 때) */
  insert?: boolean;
}

/** 대기열 상태 한 벌. 곡을 넘길 때 통째로 바꾼다 */
interface QueuePatch {
  playlist: Playlist | null;
  origin: QueueOrigin;
  history: readonly QueueEntry[];
  forward: readonly QueueEntry[];
  /** 주면 자동 재생 목록을 바꾼다(새 목록이면 비워 새로 만들고, 자동 재생 곡을 틀면 그 뒤만 남긴다). 안 주면 그대로 */
  autoplayItems?: readonly PlaylistItem[];
}

/**
 * 재생 바의 이전·다음 곡이 고르는 중인 곡. 사용자가 그사이 다른 연주를 고르거나 닫으면 늘어나서,
 * 늦게 도착한 결과가 사용자의 선택을 덮지 않게 한다
 */
let navToken = 0;
/**
 * 무엇을 틀지 서버에 묻는 중인 누름(카드 ▶). 그사이 듣던 곡이 끝나도 저절로 넘기지 않는다
 * (넘기면 번호가 올라가 방금 누른 곡이 버려진다)
 */
let picking: NavAttempt | null = null;
/** 끝나서 다음 곡으로 넘기는 중인 연주 */
let advancedFrom: number | null = null;

/** 무작위로 섞은 새 배열 */
function shuffled<T>(items: readonly T[]): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

/** 지금 곡 다음 목록만 섞는다(지금 곡과 이미 튼 곡은 그대로) */
function shufflePlaylist(playlist: Playlist): Playlist {
  const head = playlist.items.slice(0, playlist.index + 1);
  const rest = playlist.items.slice(playlist.index + 1);
  return {
    ...playlist,
    items: [...head, ...shuffled(rest)],
    original: playlist.original ?? playlist.items,
  };
}

/** 새 목록을 셔플로 받는다: 누른 곡을 맨 앞에 두고 나머지를 모두 섞는다(누른 곡 앞의 곡도 빠지지 않게) */
function shuffleAround(playlist: Playlist): Playlist {
  const picked = playlist.items[playlist.index];
  if (!picked) return shufflePlaylist(playlist);
  const others = playlist.items.filter((_, i) => i !== playlist.index);
  return { ...playlist, items: [picked, ...shuffled(others)], index: 0, original: playlist.items };
}

/** 셔플을 끈다: 지금 곡(또는 마지막으로 튼 곡) 다음부터 원래 순서 */
function unshufflePlaylist(playlist: Playlist): Playlist {
  if (!playlist.original) return playlist;
  const anchor = playlist.items[playlist.index];
  const index = anchor
    ? playlist.original.findIndex(
        (item) => item.pieceId === anchor.pieceId && item.sectorId === anchor.sectorId
      )
    : -1;
  return { kind: playlist.kind, name: playlist.name, items: playlist.original, index };
}

/** 이 곡이 목록의 어디에 있나. 셔플을 켜고 끄면 적어 둔 자리가 바뀌므로 작품·구간으로 다시 찾는다 */
function placeOf(
  playlist: Playlist,
  track: Pick<ComparePlayerTrack, 'pieceId' | 'sectorId'>,
  hint: number | null
): number {
  const matches = (item: PlaylistItem | undefined) =>
    Boolean(
      item &&
      item.pieceId === track.pieceId &&
      (item.sectorId === null || item.sectorId === track.sectorId)
    );
  if (hint !== null && matches(playlist.items[hint])) return hint;
  return playlist.items.findIndex(matches);
}

function remainingOf(playlist: Playlist | null): readonly PlaylistItem[] {
  return playlist ? playlist.items.slice(playlist.index + 1) : [];
}

function entryOfCurrent(): QueueEntry | null {
  const { current, origin, playlist } = state;
  if (!current) return null;
  const sourceIndex = origin === 'source' && playlist ? playlist.index : null;
  const meta = sourceIndex !== null ? playlist?.items[sourceIndex]?.meta : undefined;
  return { track: current, origin, sourceIndex, meta };
}

function withHistory(
  history: readonly QueueEntry[],
  entry: QueueEntry | null
): readonly QueueEntry[] {
  return entry ? [...history, entry].slice(-MAX_HISTORY) : history;
}

/** 사용자가 직접 고른 연주의 대기열: 새 목록이면 그 목록, 끼우면 하던 목록 유지, 같은 곡이면 그대로 */
function userQueuePatch(track: ComparePlayerTrack, options: SelectOptions): QueuePatch {
  const { current, playlist, origin, history, forward } = state;
  const sameSong = current?.sectorId === track.sectorId;
  if (sameSong && options.playlist === undefined) return { playlist, origin, history, forward };
  const nextHistory = sameSong ? history : withHistory(history, entryOfCurrent());
  if (options.playlist !== undefined) {
    // 셔플 중이면 새 목록은 지금 곡 다음부터 섞는다(이미 섞인 목록에서 자리만 옮기면 그대로)
    const next =
      options.playlist &&
      state.shuffle &&
      !options.playlist.original &&
      // 같은 목록에서 자리만 옮기는 거면(비교 화면 카드) 다시 섞지 않는다
      options.playlist.items !== state.playlist?.items
        ? shuffleAround(options.playlist)
        : options.playlist;
    // 같은 목록 안에서 자리만 옮기면 자동 재생 목록은 그대로, 새 목록이면 그 목록에 맞춰 새로 만든다
    const sameList = Boolean(options.playlist && options.playlist.items === state.playlist?.items);
    return {
      playlist: next,
      origin: next ? 'source' : 'insert',
      history: nextHistory,
      forward: [],
      ...(sameList ? null : { autoplayItems: pinnedOf(state.autoplayItems) }),
    };
  }
  if (options.insert) return { playlist, origin: 'insert', history: nextHistory, forward };
  return {
    playlist: null,
    origin: 'insert',
    history: nextHistory,
    forward: [],
    autoplayItems: pinnedOf(state.autoplayItems),
  };
}

/** 앱이 백그라운드(화면 잠금·홈으로 나감)에 있다 */
function inBackground(): boolean {
  return Platform.OS !== 'web' && AppState.currentState === 'background';
}

// ─── 곡 끝 페이드 ─────────────────────────────────────────────

/** 지금 곡이 끝나면 다음 곡으로 넘어갈 자리인지(`reportEnded`·창 끝과 같은 조건): 비교 화면 자리에서 보는 중이면 멈춘다 */
function leavesAtEnd(): boolean {
  const listening = state.fullscreen || inBackground();
  return !(state.surface === 'slot' && !listening);
}

/** 넘어갈 다음 곡이 있는지 */
function hasNextSong(): boolean {
  const { playlist, forward, repeat } = state;
  return (
    forward.length > 0 ||
    remainingOf(playlist).length > 0 ||
    (repeat === 'all' && (playlist?.items.length ?? 0) > 0) ||
    state.autoplay
  );
}

/**
 * 끝에서 소리를 줄이는 상황인지.
 * - 클립: 끝나면 다음 곡으로 넘어갈 때만(비교 화면 자리에서 보는 중이면 클립이 끝나며 멈추므로 줄이지 않는다)
 * - 원본 파일: 창 끝 뒤에도 음악이 이어지므로 넘어가든 멈추든 줄인다
 * 백그라운드도 줄인다(타이머 없이 진행 알림마다, lib/player/end-fade.ts). 다만 클립은 `fullMedia` 스위치를 켰을 때만
 */
function advancesAtEnd(): boolean {
  const { repeat, focus, muted, volume, source } = state;
  if (repeat === 'one' || focus || muted || volume <= 0) return false;
  if (source?.kind === 'file') return true;
  // 스위치를 끈 동안 클립은 main(0단계)처럼 백그라운드에서 줄이지 않는다. 운영 체감을 바꾸지 않는다
  if (inBackground() && !fullMediaEnabled()) return false;
  return leavesAtEnd() && hasNextSong();
}

/**
 * 곡 끝 페이드(lib/player/end-fade.ts). 줄인 소리는 미디어에만 걸고 `state.volume`·저장소에는 쓰지 않는다.
 * 다음 곡·되살리기·1:1 이 그 값으로 소리를 맞춘다. 위치는 원본 좌표 초다
 */
const endFade = createEndFade({
  media: () => media,
  volume: () => state.volume,
  muted: () => state.muted,
  position: () => {
    const offset = state.source?.offsetSec;
    const mediaSec = media?.currentTime?.();
    return offset !== undefined && mediaSec !== undefined && Number.isFinite(mediaSec)
      ? offset + mediaSec
      : state.sourceSec;
  },
  span: () => {
    const source = state.source;
    if (!source) return null;
    // 클립 끝 페이드는 스위치를 끈 동안 운영 값(2초). 시험 빌드는 `?clipFade=` 로 바꿔 들어 볼 수 있다(lib/player/player-lab.ts)
    const clipFade = clipFadeSecFor(fullMediaEnabled(), playerLab.clipFadeSec);
    return fadeSpan(source, source.kind === 'clip' ? state.progress.duration : 0, clipFade);
  },
  playing: () => state.playing,
  advancesAtEnd,
  background: inBackground,
  setInterval: (tick, ms) => setInterval(tick, ms),
  clearInterval: (timer) => clearInterval(timer),
});

/** 백그라운드에서 시작한 다음 곡 정하기가 이보다 오래 걸리면 틀지 않는다(서버 요청 제한 시간과 같다) */
const STALE_ADVANCE_MS = 10_000;

/** 백그라운드에서 이어 틀 수 있게 미리 정해 둘 다음 곡 수 */
const AHEAD_COUNT = 5;

/**
 * 다음에 틀 곡들을 `advance` 가 도는 차례(미룬 곡 → 이어서 재생 → 전체 반복이면 목록 처음 → 자동 재생)로
 * 미리 정해 둔다. 미룬 곡은 연주가 정해져 있어 그 뒤 곡부터 정한다. 앱에서만 한다
 */
function warmAhead() {
  if (Platform.OS === 'web' || !state.current) return;
  const { playlist, forward, repeat, autoplayItems } = state;
  const items = [
    ...remainingOf(playlist),
    ...(playlist && repeat === 'all' ? playlist.items : []),
    ...(state.autoplay ? autoplayItems : []),
  ].slice(0, AHEAD_COUNT);
  if (!items.length) return;
  const prefer = forward.length
    ? forward[forward.length - 1].track.artistId
    : state.current.artistId;
  void resolveAhead(items, prefer);
}

// ─── 재생 창 끝(원본 파일) ────────────────────────────────────

/**
 * 창 끝을 지난 곡. 원본 파일은 창 끝 뒤에도 재생이 이어지므로(소리만 끈 채 다음 곡을 싣는 동안) 한 번만 처리한다.
 * `quietAt` 은 소리를 끄고 다음 곡을 기다리기 시작한 때(백그라운드)
 */
let windowEnd: { performanceId: number; quietAt: number | null } | null = null;
/**
 * 소리를 끈 채 다음 곡을 싣는 중인 연주. 새 미디어 손잡이가 붙어도 다음 곡이 준비될 때까지 소리를 내지 않는다
 * (앱 플레이어는 새 주소로 갈아 끼우는 동안 옛 파일이 잠깐 더 재생된다). 호스트가 준비되면 볼륨을 다시 건다
 */
let quietHold: number | null = null;

/** 창 끝 처리를 풀고(다시 듣거나 다른 곡), 소리를 끈 채였으면 돌린다 */
function clearWindowEnd() {
  windowEnd = null;
}

/** 소리를 끈 채 다음 곡을 기다리다 그만둔다: 그 자리에서 멈추고 소리를 되돌린다 */
function quietExit(performanceId: number) {
  if (windowEnd?.performanceId !== performanceId || windowEnd.quietAt === null) return;
  windowEnd = { performanceId, quietAt: null };
  quietHold = null;
  if (state.current?.performanceId !== performanceId) return;
  const source = state.source;
  if (media?.performanceId === performanceId) {
    media.pause();
    if (source) media.seek(Math.max(0, source.window.toSec - source.offsetSec));
    media.applyVolume(state.volume, state.muted);
  }
  setState({ playing: false });
}

/**
 * 원본 파일의 창 끝을 자연 재생으로 넘었다(설계 4-2).
 * - 한 곡 반복: 창 시작으로
 * - 비교 화면 자리에서 보는 중이면 멈춘다(작품 끝에서 멈춤)
 * - 그 밖은 다음 곡. 앱 백그라운드는 멈추지 않고 소리만 끈다(안드로이드는 멈추면 포그라운드 서비스가 내려가
 *   다음 곡을 못 싣는다. iOS 도 확인 전까지 같게). 다음 곡이 없거나 못 틀거나 10초가 지나면 그 자리에서 멈춘다
 */
function reachWindowEnd(track: ComparePlayerTrack, source: PlaySource) {
  const id = track.performanceId;
  windowEnd = { performanceId: id, quietAt: null };
  if (listen.performanceId === id) {
    const total = source.band.toSec - source.band.fromSec;
    noteFinished(track, total, total);
  }
  // 다 들었으니 다음에는 처음부터
  forgetPositions([id]);
  if (state.repeat === 'one' && media?.performanceId === id) {
    windowEnd = null;
    endFade.stop();
    seekSource(track, source, source.window.fromSec);
    media.play();
    return;
  }
  if (advancedFrom === id) return;
  if (!leavesAtEnd() || !hasNextSong() || pickPending()) {
    endFade.stop();
    media?.pause();
    setState({ playing: false });
    return;
  }
  advancedFrom = id;
  if (inBackground() && media?.performanceId === id) {
    // 페이드가 이미 0 까지 줄였다. 풀면서 되돌리지 않고 그대로 0 에 둔다
    endFade.release();
    media.applyVolume(0, state.muted);
    windowEnd = { performanceId: id, quietAt: Date.now() };
    quietHold = id;
  } else {
    media?.pause();
    setState({ playing: false });
  }
  void advance()
    .then((moved) => {
      if (!moved) quietExit(id);
    })
    .catch(() => quietExit(id))
    .finally(() => {
      if (advancedFrom === id) advancedFrom = null;
    });
}

/** 원본 좌표 초로 옮긴다(손으로 옮김). 띠 창에서 띠 끝 뒤로 가면 창을 작품 끝까지 늘린다 */
function seekSource(track: ComparePlayerTrack, source: PlaySource, targetSec: number) {
  let next = source;
  let target = targetSec;
  if (source.kind === 'file') {
    const work = workOf(track) ?? source.window;
    target = Math.max(source.window.fromSec, Math.min(targetSec, work.toSec - SEEK_END_GUARD_SEC));
    if (source.window.kind === 'band' && target >= source.band.toSec)
      next = { ...source, window: extendedWindow(source.window, work) };
  } else {
    const length = state.progress.duration || track.durationSec;
    target = source.offsetSec + Math.max(0, Math.min(targetSec - source.offsetSec, length));
  }
  const mediaSec = Math.max(0, target - next.offsetSec);
  savePosition(track, mediaSec);
  if (listen.performanceId === track.performanceId)
    listen.lastSec = bandProgress(next, mediaSec, state.progress.duration).at;
  // 손으로 옮기면 끝 페이드를 푼다. 끝 근처로 옮겨도 다시 걸지 않는다(끝을 들으려고 옮긴 것)
  endFade.stop();
  clearWindowEnd();
  endedId = null;
  setState({
    source: next,
    sourceSec: target,
    progress: viewOf(next, mediaSec, state.progress.duration || track.durationSec),
  });
  media?.seek(mediaSec);
}

/** 작품 범위(원본 파일 정보가 있을 때만) */
function workOf(track: ComparePlayerTrack): { fromSec: number; toSec: number } | null {
  const work = track.media?.work;
  return work ? { fromSec: work.startMs / 1000, toSec: work.endMs / 1000 } : null;
}

/** 이번 재생이 시작한 곳(원본 좌표 초). ⏮ 로 처음으로 돌릴 때 */
function restartSecOf(source: PlaySource): number {
  return startFor(source.path, source.window, source.band, undefined);
}

/** 소리를 끈 채 다음 곡을 10초 넘게 기다렸으면 그만둔다(진행 알림·앱이 앞으로 올 때 본다. 백그라운드는 타이머가 멈춘다) */
function checkQuietStale() {
  const pending = windowEnd;
  if (!pending || pending.quietAt === null) return;
  if (Date.now() - pending.quietAt > STALE_ADVANCE_MS) quietExit(pending.performanceId);
}

/** 떠나는 곡의 위치를 적어 둔다(끝 근처면 지운다) */
function saveLeaving() {
  const { current, source, progress, sourceSec } = state;
  if (!current || !(progress.duration > 0)) return;
  if (windowEnd?.performanceId === current.performanceId) return;
  if (!source || source.kind === 'clip') {
    savePosition(current, progress.current, progress.duration);
    return;
  }
  writePosition(current.performanceId, resumableIn(sourceSec, source.window) ? sourceSec : null);
}

function selectTrack(track: ComparePlayerTrack, options: SelectOptions, patch: QueuePatch) {
  endFade.stop();
  endedId = null;
  const { current } = state;
  if (current && current.performanceId !== track.performanceId) saveLeaving();
  const previousSource = state.source;
  const quieted = quietHold;
  clearWindowEnd();
  const sameSong = current?.sectorId === track.sectorId;
  // 새 곡이면 이 곡의 다른 연주자에 남은 옛 위치도 버린다. 연주자를 바꿔 이어 듣는 건 이번에 듣는 동안만이다
  if (!sameSong && options.queue) forgetPositions(options.queue.map((item) => item.performanceId));
  beginListening(track);
  const path =
    options.path ?? (sameSong && previousSource ? previousSource.path : ('slot' as const));
  const source = decideSource(track, path);
  const startSec = startSecFor(track, source, options, sameSong);
  const start = Math.max(0, startSec - source.offsetSec);
  // 같은 연주이거나 같은 원본 파일이 이미 붙어 있으면 주소가 그대로라 미디어가 다시 싣지 않는다. 바로 옮기고 튼다
  const sameFile =
    source.kind === 'file' &&
    previousSource?.kind === 'file' &&
    previousSource.url === source.url &&
    media?.performanceId === current?.performanceId;
  const sameMedia =
    media !== null &&
    ((current?.performanceId === track.performanceId &&
      media.performanceId === track.performanceId &&
      previousSource?.url === source.url) ||
      sameFile);
  // 다른 주소를 싣는 동안은 소리를 끈 채로 두고(호스트가 준비되면 건다), 같은 미디어면 바로 되돌린다
  quietHold = quieted !== null && !sameMedia ? track.performanceId : null;
  setState({
    current: track,
    source,
    sourceSec: startSec,
    playIntent: options.play && !sameMedia ? track.performanceId : null,
    progress: viewOf(source, start, track.durationSec),
    restored: false,
    // 곡이 바뀌었는데 차례 목록을 안 받았으면 떠난 곡의 목록을 남기지 않는다
    queue: options.queue ?? (sameSong ? state.queue : []),
    ...patch,
    // 직접 고른 곡이 자동 재생 목록에도 있으면 거기서 뺀다(같은 곡이 두 번 나오지 않게)
    ...(sameSong
      ? null
      : {
          autoplayItems: (patch.autoplayItems ?? state.autoplayItems).filter(
            (item) => item.pieceId !== track.pieceId
          ),
        }),
  });
  listen.lastSec = bandProgress(source, start, track.durationSec).at;
  savePosition(track, start);
  // 자동 재생 목록을 새로 만들게 됐으면 고르던 결과는 버린다
  if (patch.autoplayItems && pickedCount(patch.autoplayItems) === 0) autoplayToken += 1;
  if (sameMedia && media) {
    media.seek(start);
    if (quieted !== null) media.applyVolume(state.volume, state.muted);
    if (options.play) media.play();
  }
  // 처음부터 트는 곡은 적을 위치가 없어 저장 예약이 안 걸린다. 지금 곡이 바뀌었으니 늘 바로 적는다
  dirty = true;
  flushSession();
  if (!sameSong) refillQueue();
  // 같은 곡에서 새 목록을 틀어 자동 재생 목록이 비워졌을 수도 있다. 넉넉하면 아무것도 하지 않는다
  ensureAutoplay();
  warmAhead();
}

/** 곡이 바뀌었음을 비교 화면에 알린다(그 작품 화면이면 그 구간으로 따라간다) */
function announce(track: ComparePlayerTrack) {
  setState({
    navigation: { seq: state.navigation.seq + 1, pieceId: track.pieceId, sectorId: track.sectorId },
  });
}

/** 들은 곡·미룬 곡처럼 연주가 정해진 줄을 그대로 튼다 */
function playEntry(entry: QueueEntry, patch: QueuePatch) {
  navToken += 1;
  selectTrack(entry.track, { play: true, startAt: 0, path: 'list' }, patch);
  announce(entry.track);
}

/**
 * 목록의 한 곡을 튼다. 같은 연주자가 그 곡에도 있으면 그 연주로, 없으면 그 곡의 대표 연주로 처음부터 튼다.
 * 틀 연주가 없는 곡은 건너뛴다(목록 줄이면 그다음 줄로). 튼 곡이 없으면 false
 */
/**
 * 곡 넘기기 한 번. 넘기기를 시작할 때 만들어, 기다리는 사이 다른 곡을 골랐거나(번호가 바뀜)
 * 백그라운드에서 시작한 넘기기가 너무 오래 걸렸으면 그만둔다
 */
interface NavAttempt {
  token: number;
  /** 백그라운드에서 시작했으면 그 시각 */
  backgroundSince: number | null;
}

function beginNav(): NavAttempt {
  return { token: ++navToken, backgroundSince: inBackground() ? Date.now() : null };
}

/**
 * 그만둬야 하는지. 백그라운드에서 시작한 넘기기가 오래 걸렸으면(안드로이드는 앞으로 올 때까지 요청이 멈춘다)
 * 버린다. 몇 시간 뒤 앱을 열었을 때 갑자기 다음 곡이 울리지 않게
 */
function navCancelled(attempt: NavAttempt): boolean {
  if (attempt.token !== navToken) return true;
  return (
    attempt.backgroundSince !== null && Date.now() - attempt.backgroundSince > STALE_ADVANCE_MS
  );
}

/** 누른 곡의 답을 기다리는 중인지. 백그라운드는 답이 안 올 수 있어(안드로이드) 평소처럼 다음 곡으로 넘긴다 */
function pickPending(): boolean {
  return picking !== null && !navCancelled(picking) && !inBackground();
}

async function playItems(
  candidates: readonly { item: PlaylistItem; patch: (resolvedIndex: number) => QueuePatch }[],
  attempt: NavAttempt = beginNav()
): Promise<boolean> {
  const current = state.current;
  for (let index = 0; index < candidates.length && index < MAX_SKIP; index += 1) {
    let resolved: Awaited<ReturnType<typeof resolvePlaylistItem>> = null;
    try {
      // 백그라운드면 미리 정해 둔 것을 먼저 쓴다(안드로이드는 앞으로 올 때까지 서버 응답을 못 받는다)
      resolved =
        (inBackground() ? resolvedAhead(candidates[index].item, current?.artistId) : null) ??
        (await resolvePlaylistItem(candidates[index].item, current?.artistId));
    } catch {
      resolved = null;
    }
    // 그사이 다른 연주를 골랐거나 닫았다, 또는 백그라운드에서 너무 오래 걸렸다
    if (navCancelled(attempt)) return false;
    if (!resolved) continue;
    selectTrack(
      resolved.track,
      { play: true, queue: resolved.queue, startAt: 0, path: 'list' },
      candidates[index].patch(index)
    );
    announce(resolved.track);
    return true;
  }
  return false;
}

/** 이어서 재생의 from 자리부터 차례로 튼다 */
function playFromSource(
  playlist: Playlist,
  from: number,
  base: Omit<QueuePatch, 'playlist' | 'origin'>,
  attempt?: NavAttempt
) {
  const items = playlist.items.slice(from).map((item, offset) => ({
    item,
    patch: (): QueuePatch => ({
      ...base,
      playlist: { ...playlist, index: from + offset },
      origin: 'source',
    }),
  }));
  return playItems(items, attempt);
}

/**
 * 다음 곡: 미룬 곡 → 이어서 재생 → (전체 반복이면 목록 처음) → 자동 재생. 갈 곳이 없으면 false
 */
async function advance(): Promise<boolean> {
  const { playlist, forward, history, repeat } = state;
  // 넘기기를 시작한 때를 여기서 잡는다. 자동 재생 목록을 새로 만드느라 기다리는 동안에도 같은 검사를 한다
  const attempt = beginNav();
  const nextHistory = withHistory(history, entryOfCurrent());
  if (forward.length) {
    const [entry, ...rest] = forward;
    const at =
      entry.origin === 'source' && playlist
        ? placeOf(playlist, entry.track, entry.sourceIndex)
        : -1;
    const nextPlaylist = playlist && at >= 0 ? { ...playlist, index: at } : playlist;
    playEntry(entry, {
      playlist: nextPlaylist,
      origin: at >= 0 ? 'source' : entry.origin === 'source' ? 'insert' : entry.origin,
      history: nextHistory,
      forward: rest,
    });
    return true;
  }
  if (playlist && remainingOf(playlist).length) {
    return playFromSource(
      playlist,
      playlist.index + 1,
      { history: nextHistory, forward: [] },
      attempt
    );
  }
  if (playlist && repeat === 'all' && playlist.items.length) {
    return playFromSource(playlist, 0, { history: nextHistory, forward: [] }, attempt);
  }
  if (!state.autoplay) return false;
  // 자동 재생 목록의 맨 앞부터 차례로 튼다. 아직 없으면 지금 만든다(그사이 따로 고르던 것은 버린다)
  let picks = state.autoplayItems;
  if (!picks.length) {
    autoplayToken += 1;
    picks = await buildAutoplay(autoplayTarget, []);
    if (navCancelled(attempt)) return false;
    if (!picks.length) setState({ autoplayStatus: 'empty' });
  }
  return playItems(
    picks.map((item, index) => ({
      item,
      patch: (): QueuePatch => ({
        playlist: state.playlist,
        origin: 'autoplay',
        history: nextHistory,
        forward: [],
        autoplayItems: picks.slice(index + 1),
      }),
    })),
    attempt
  );
}

// ─── 자동 재생 ───────────────────────────────────────────────

/** 취향 추천(홈 추천과 같은 것). 루트의 연결 컴포넌트가 채운다 */
let tastePool: readonly AutoplayCandidate[] = [];
/** 취향 묻기에서 고른 소리의 장르 */
let tasteGenrePool: readonly PieceGenre[] = [];
let autoplayToken = 0;

/** 자동 재생 목록을 만들 때 이미 정해진 곡(들은 곡·지금 곡·대기열·자동 재생 목록)은 빼고 고른다 */
function knownPieces(extra: readonly PlaylistItem[]): Set<number> {
  return new Set<number>([
    ...(state.current ? [state.current.pieceId] : []),
    ...state.history.map((entry) => entry.track.pieceId),
    ...state.forward.map((entry) => entry.track.pieceId),
    ...remainingOf(state.playlist).map((item) => item.pieceId),
    ...extra.map((item) => item.pieceId),
  ]);
}

/** 이어 붙일 기준 곡: 자동 재생 목록의 맨 끝 곡, 없으면 지금 곡 */
function autoplayBasis(existing: readonly PlaylistItem[]): AutoplayBasis | null {
  const current = state.current;
  if (!current) return null;
  const last = existing[existing.length - 1];
  if (!last) return current;
  // 직접 넣은 곡과 옛 세션의 곡은 장르를 모른다. 맨 끝이 그런 곡이면 그 앞에서 자동 재생이 고른 마지막 곡을 기준으로 쓴다
  const basis = last.picked ? last : ([...existing].reverse().find((item) => item.picked) ?? last);
  return {
    pieceId: basis.pieceId,
    composerId: basis.picked?.composerId ?? basis.meta?.composerId ?? current.composerId,
    artistId: null,
    artistName: '',
    genre: basis.picked?.genre,
  };
}

/** 자동 재생 곡을 count 개 더 고른다(existing 뒤에 이어질 것) */
async function buildAutoplay(
  count: number,
  existing: readonly PlaylistItem[]
): Promise<readonly PlaylistItem[]> {
  const basis = autoplayBasis(existing);
  if (!basis || count <= 0) return [];
  return pickAutoplay({
    basis,
    exclude: knownPieces(existing),
    tail: existing,
    taste: tastePool,
    genres: tasteGenrePool,
    count,
  });
}

/** 지금 목록을 취향 추천과 함께 만들었는지. 취향 추천 없이 만들었으면 추천이 왔을 때 한 번 다시 만든다 */
let autoplayBuiltWithTaste = true;

/**
 * 자동 재생 목록을 채운다. 곡마다 다시 고르지 않고, 한 번 길게 만들어 둔 목록을 차례로 쓰다가
 * 남은 곡이 적어지면 뒤에 이어 붙인다. 새 목록을 틀면(목록이 비워지면) 그때 새로 만든다
 */
function ensureAutoplay() {
  if (!state.autoplay || !state.current) return;
  const existing = state.autoplayItems;
  // 직접 넣은 곡은 길이에 세지 않는다(그만큼 목록이 길어진다)
  const picked = pickedCount(existing);
  if (picked >= autoplayTarget) return;
  const token = ++autoplayToken;
  if (!picked) {
    autoplayBuiltWithTaste = tastePool.length > 0 || tasteGenrePool.length > 0;
  }
  // 이어 붙이는 동안에도 '고르는 중'으로 둔다. 대기열 패널이 남은 줄 아래에 빈 줄 모양을 깔아 둔다
  setState({ autoplayStatus: 'loading' });
  const settle = (items: readonly PlaylistItem[]) => {
    if (token !== autoplayToken) return;
    // 고르는 사이 곡이 넘어갔을 수 있어 지금 목록 뒤에 붙이고, 지금 곡·들은 곡·대기열·목록에 이미 있는 곡은 뺀다
    const known = knownPieces(state.autoplayItems);
    const merged = [...state.autoplayItems, ...items.filter((item) => !known.has(item.pieceId))];
    setState({ autoplayItems: merged, autoplayStatus: merged.length ? 'ready' : 'empty' });
    dirty = true;
    scheduleSave();
    warmAhead();
  };
  void buildAutoplay(autoplayTarget - picked, existing)
    .then(settle)
    .catch(() => settle([]));
}

/** 자동 재생 목록을 버리고 새로 만든다 */
function rebuildAutoplay() {
  autoplayToken += 1;
  setState({ autoplayItems: pinnedOf(state.autoplayItems) });
  ensureAutoplay();
}

/**
 * 「대기열에 추가」: 지금 보이는 목록의 맨 끝(자동 재생 곡들 뒤)에 붙인다. 그 뒤로는 자동 재생이 이어 붙는다.
 * 자동 재생이 꺼져 있거나 전체 반복이면 자동 재생 목록이 쓰이지 않으니 false 를 돌려주고, 부른 쪽이 「다음에 재생」 끝에 넣는다
 */
function appendLast(item: PlaylistItem): boolean {
  const repeatAll = state.repeat === 'all' && Boolean(state.playlist?.items.length);
  if (!state.autoplay || repeatAll) return false;
  setState({ autoplayItems: [...withoutPiece(item.pieceId), { ...item, pinned: true }] });
  dirty = true;
  flushSession();
  return true;
}

/**
 * 직접 넣는 곡이 자동 재생 목록에 이미 있으면(자동으로 고른 줄이든 앞서 직접 넣은 줄이든) 그 줄은 뺀다.
 * 같은 곡이 두 번 나오지 않고, 다시 넣으면 새로 넣은 자리로 옮겨진다.
 * 빈 자리는 곧바로 채우지 않는다(채우면 방금 맨 끝에 넣은 곡 뒤에 새 줄이 붙는다). 다음에 목록을 이을 때 함께 채워진다
 */
function withoutPiece(pieceId: number): PlaylistItem[] {
  return state.autoplayItems.filter((item) => item.pieceId !== pieceId);
}

export const comparePlayer = {
  getState,
  subscribe,

  /**
   * 연주를 고른다. `play`면 미디어가 붙는 대로 재생한다 (사용자가 누른 경우).
   * 떠나는 연주의 위치는 먼저 적어 둔다. `queue`를 주면 재생 바의 다음 연주자가 그 순서를 따른다.
   * 듣던 구간 안에서 연주자만 바꾸면 전환 방식대로 이어 듣고, 다른 곡(구간)을 틀면 처음부터 튼다.
   * `startAt`(초)을 주면 어느 쪽이든 그 지점부터 튼다 (들을 곳)
   */
  select(track: ComparePlayerTrack, options: SelectOptions) {
    navToken += 1;
    selectTrack(track, options, userQueuePatch(track, options));
  },

  /**
   * 무엇을 틀지 서버에 물어본 뒤 고른다(카드 ▶·목록 머리 재생). 기다리는 사이 다른 곡을 골랐거나 닫았거나 다른 소리를
   * 틀었으면 늦게 온 답을 버린다(⏮⏭ 와 같은 번호를 쓴다). 틀 것이 없으면 false.
   * 버린 누름은 true 다. 부른 쪽이 「틀 연주가 없다」로 보고 화면을 옮기지 않게
   */
  async selectLater(
    find: () => Promise<{ track: ComparePlayerTrack; options: SelectOptions } | null>
  ): Promise<boolean> {
    const attempt = beginNav();
    picking = attempt;
    let found: Awaited<ReturnType<typeof find>>;
    try {
      found = await find();
    } catch (error) {
      if (navCancelled(attempt)) return true;
      throw error;
    } finally {
      if (picking === attempt) picking = null;
    }
    if (navCancelled(attempt)) return true;
    if (!found) return false;
    comparePlayer.select(found.track, found.options);
    return true;
  },

  /** 들은 기록 신호를 받는다. 떼는 함수를 돌려준다 */
  onListening(listener: (signal: ListeningSignal) => void) {
    listeningListeners.add(listener);
    return () => {
      listeningListeners.delete(listener);
    };
  },

  /**
   * 재생 바의 이전 버튼. 3초 넘게 들었으면 지금 곡을 처음으로 돌리고, 그 안이면 들은 순서의 이전 곡으로 간다.
   * 들은 곡이 없으면 처음으로만 돌린다
   */
  previous() {
    const { current, progress } = state;
    if (!current) return;
    const source = sourceOf(current);
    const played =
      source.kind === 'clip' ? progress.current : state.sourceSec - restartSecOf(source);
    if (played > RESTART_SEC) {
      comparePlayer.restart();
      return;
    }
    comparePlayer.previousSong();
  },

  /** 지금 곡을 처음으로(원본 파일이면 이번 재생이 시작한 곳: 띠 시작, 「전곡」 목록이면 작품 처음) */
  restart() {
    const current = state.current;
    if (!current) return;
    const source = sourceOf(current);
    if (source.kind === 'clip') comparePlayer.seek(0);
    else seekSource(current, source, restartSecOf(source));
  },

  /** 들은 순서의 이전 곡으로 바로 간다(미니 플레이어를 오른쪽으로 밀 때). 들은 곡이 없으면 처음으로 */
  previousSong() {
    const { current, history, origin, playlist, forward } = state;
    if (!current) return;
    const last = history[history.length - 1];
    if (!last) {
      comparePlayer.restart();
      return;
    }
    // 지금 곡은 다시 앞으로 미룬다. 이어서 재생의 바로 다음 자리면 목록 자리만 되돌리고, 아니면 「다음에 재생」 맨 앞에 둔다
    const leaving = entryOfCurrent();
    let nextPlaylist = playlist;
    let nextForward = forward;
    const found =
      last.origin === 'source' && playlist ? placeOf(playlist, last.track, last.sourceIndex) : -1;
    const lastIndex = found >= 0 ? found : null;
    const leavingIndex =
      origin === 'source' && playlist && leaving
        ? placeOf(playlist, leaving.track, leaving.sourceIndex)
        : -1;
    if (playlist && leaving && leavingIndex >= 0) {
      if (lastIndex !== null && lastIndex < leavingIndex) {
        nextPlaylist = { ...playlist, index: lastIndex };
        // 바로 다음 자리가 아니면(셔플을 껐거나 줄을 눌러 건너뛰었으면) ⏭가 방금 곡으로 돌아오게 미뤄 둔다
        if (leavingIndex !== lastIndex + 1) nextForward = [leaving, ...forward];
      } else if (lastIndex === null) nextPlaylist = { ...playlist, index: leavingIndex - 1 };
      else {
        // 목록 처음으로 돌아갔던 경우(전체 반복): 지금 곡은 미뤄 두고 목록 자리는 이전 곡으로
        nextForward = [leaving, ...forward];
        nextPlaylist = { ...playlist, index: lastIndex };
      }
    } else if (leaving) {
      nextForward = [leaving, ...forward];
      if (playlist && lastIndex !== null) nextPlaylist = { ...playlist, index: lastIndex };
    }
    playEntry(last, {
      playlist: nextPlaylist,
      origin: last.origin === 'source' && lastIndex === null ? 'insert' : last.origin,
      history: history.slice(0, -1),
      forward: nextForward,
    });
  },

  /** 재생 바의 다음 버튼. 대기열의 다음 곡으로 간다 */
  next() {
    if (!state.current) return;
    void advance();
  },

  /** 같은 곡의 이전·다음 연주자. 듣던 자리는 연주자 전환 방식(이어서·같은 지점)을 따른다 */
  stepPerformer(direction: 1 | -1) {
    const { queue, current } = state;
    if (queue.length < 2 || !current) return;
    const index = queue.findIndex((track) => track.performanceId === current.performanceId);
    const track = queue[(index + direction + queue.length) % queue.length];
    navToken += 1;
    selectTrack(track, { play: true }, userQueuePatch(track, { play: true }));
  },

  /** 같은 곡의 연주자 묶음에서 이 연주로 바로 간다(연주자 사진을 눌렀을 때) */
  choosePerformer(performanceId: number) {
    const track = state.queue.find((item) => item.performanceId === performanceId);
    if (!track || !state.current || track.performanceId === state.current.performanceId) return;
    navToken += 1;
    selectTrack(track, { play: true }, userQueuePatch(track, { play: true }));
  },

  // ─── 대기열 ───

  /** 다음 곡이 있나. 자동 재생이 켜져 있으면 늘 있다(고르는 중이어도) */
  hasNext(): boolean {
    const { current, forward, playlist, repeat, autoplay } = state;
    if (!current) return false;
    return (
      forward.length > 0 ||
      remainingOf(playlist).length > 0 ||
      (repeat === 'all' && Boolean(playlist?.items.length)) ||
      autoplay
    );
  },

  /** 다음에 나올 곡의 작품(없거나 아직 모르면 null) */
  upcomingPieceId(): number | null {
    const { forward, playlist, repeat, autoplayItems } = state;
    if (forward.length) return forward[0].track.pieceId;
    const rest = remainingOf(playlist);
    if (rest.length) return rest[0].pieceId;
    if (repeat === 'all' && playlist?.items.length) return playlist.items[0].pieceId;
    return autoplayItems[0]?.pieceId ?? null;
  },

  /** 대기열 패널에서 줄을 눌렀다. 그 곡부터 틀고 그 사이 곡은 건너뛴다 */
  playFromQueue(section: 'history' | 'forward' | 'source' | 'autoplay', index: number) {
    const { history, forward, playlist } = state;
    const nextHistory = withHistory(history, entryOfCurrent());
    if (section === 'history') {
      const entry = history[index];
      if (entry) playEntry(entry, { playlist, origin: 'insert', history: nextHistory, forward });
      return;
    }
    if (section === 'forward') {
      const entry = forward[index];
      if (!entry) return;
      const at =
        entry.origin === 'source' && playlist
          ? placeOf(playlist, entry.track, entry.sourceIndex)
          : -1;
      const nextPlaylist = playlist && at >= 0 ? { ...playlist, index: at } : playlist;
      playEntry(entry, {
        playlist: nextPlaylist,
        origin: at >= 0 ? 'source' : entry.origin === 'source' ? 'insert' : entry.origin,
        history: nextHistory,
        forward: forward.slice(index + 1),
      });
      return;
    }
    if (section === 'source') {
      if (!playlist) return;
      void playFromSource(playlist, playlist.index + 1 + index, { history: nextHistory, forward });
      return;
    }
    // 자동 재생 줄: 그 곡부터 틀고, 목록은 그 뒤부터 이어진다
    const all = state.autoplayItems;
    void playItems(
      all.slice(index).map((item, offset) => ({
        item,
        patch: (): QueuePatch => ({
          playlist: state.playlist,
          origin: 'autoplay',
          history: nextHistory,
          forward,
          autoplayItems: all.slice(index + offset + 1),
        }),
      }))
    );
  },

  /** 대기열 패널이 한 화면에 들어가는 자동 재생 줄 수를 알려 준다. 모자라면 바로 이어 붙인다 */
  setAutoplayTarget(count: number) {
    const next = Math.max(AUTOPLAY_MIN, Math.min(AUTOPLAY_MAX, Math.floor(count)));
    const changed = next !== autoplayTarget;
    autoplayTarget = next;
    // 패널을 열기 전에 만들어 둔 목록이 더 길면 화면에 들어가는 만큼만 남긴다(뒤쪽을 덜어 낸다)
    if (pickedCount(state.autoplayItems) > next) {
      // 자동으로 고른 곡만 앞에서부터 next 개 남기고, 직접 넣은 곡은 그대로 둔다
      let kept = 0;
      setState({
        autoplayItems: state.autoplayItems.filter((item) => item.pinned || (kept += 1) <= next),
      });
      dirty = true;
      scheduleSave();
    } else if (changed) ensureAutoplay();
  },

  /**
   * 곡을 대기열에 끼운다. 'next' 는 지금 곡 바로 다음, 'last' 는 지금 보이는 목록의 맨 끝(자동 재생 곡들 뒤)이다.
   * 듣던 연주자가 그 곡에도 있으면 그 연주로 넣는다. 듣는 곡이 없으면 바로 튼다. 틀 연주가 없으면 false
   */
  async enqueue(item: PlaylistItem, where: 'next' | 'last'): Promise<boolean> {
    let resolved: Awaited<ReturnType<typeof resolvePlaylistItem>> = null;
    try {
      resolved = await resolvePlaylistItem(item, state.current?.artistId);
    } catch {
      resolved = null;
    }
    if (!resolved) return false;
    if (state.current && where === 'last' && appendLast(item)) return true;
    comparePlayer.enqueueTrack(resolved.track, where, { queue: resolved.queue, meta: item.meta });
    return true;
  },

  /**
   * 이 연주를 대기열에 끼운다(비교 화면의 연주 카드). 자리는 `enqueue` 와 같다.
   * 듣는 곡이 없으면 바로 튼다
   */
  enqueueTrack(
    track: ComparePlayerTrack,
    where: 'next' | 'last',
    extra?: { queue?: readonly ComparePlayerTrack[]; meta?: QueueItemMeta }
  ) {
    if (!state.current) {
      navToken += 1;
      const options: SelectOptions = {
        play: true,
        queue: extra?.queue,
        startAt: 0,
        path: 'list',
      };
      selectTrack(track, options, userQueuePatch(track, options));
      return;
    }
    if (
      where === 'last' &&
      !extra?.meta &&
      appendLast({
        pieceId: track.pieceId,
        sectorId: track.sectorId,
        performanceId: track.performanceId,
        meta: {
          title: track.pieceTitle,
          composer: track.artistName,
          image: track.artistImageUrl,
          names: { title: track.names?.pieceTitle, composer: track.names?.artistName },
        },
      })
    ) {
      return;
    }
    const entry: QueueEntry = { track, origin: 'insert', sourceIndex: null, meta: extra?.meta };
    const { forward } = state;
    const autoplayItems = withoutPiece(track.pieceId);
    const dropped = autoplayItems.length !== state.autoplayItems.length;
    setState({
      forward: where === 'next' ? [entry, ...forward] : [...forward, entry],
      ...(dropped ? { autoplayItems } : null),
    });
    dirty = true;
    flushSession();
  },

  /** 대기열에서 한 줄을 뺀다 */
  removeFromQueue(section: 'forward' | 'source' | 'autoplay', index: number) {
    const { forward, playlist } = state;
    if (section === 'autoplay') {
      setState({ autoplayItems: state.autoplayItems.filter((_, i) => i !== index) });
    } else if (section === 'forward') {
      setState({ forward: forward.filter((_, i) => i !== index) });
    } else if (playlist) {
      const at = playlist.index + 1 + index;
      const removed = playlist.items[at];
      const items = playlist.items.filter((_, i) => i !== at);
      // 새로고침 뒤에는 같은 객체가 아니라서 작품·구간으로 찾아 하나만 뺀다
      const originalAt = removed
        ? (playlist.original ?? []).findIndex(
            (item) => item.pieceId === removed.pieceId && item.sectorId === removed.sectorId
          )
        : -1;
      const original = playlist.original?.filter((_, i) => i !== originalAt);
      setState({ playlist: { ...playlist, items, ...(original ? { original } : null) } });
    }
    dirty = true;
    flushSession();
    ensureAutoplay();
  },

  /** 비우기: 지금 곡만 남기고 다음에 나올 곡을 비운다. 자동 재생은 그대로 이어진다 */
  clearQueue() {
    const { playlist } = state;
    setState({
      forward: [],
      playlist: playlist
        ? { ...playlist, items: playlist.items.slice(0, playlist.index + 1), original: undefined }
        : null,
    });
    dirty = true;
    flushSession();
    ensureAutoplay();
  },

  setShuffle(on: boolean) {
    writeStored(SHUFFLE_KEY, on ? 'on' : 'off');
    const { playlist } = state;
    setState({
      shuffle: on,
      playlist: playlist ? (on ? shufflePlaylist(playlist) : unshufflePlaylist(playlist)) : null,
    });
    dirty = true;
    flushSession();
  },

  /** 끔 → 전체 → 한 곡 → 끔 */
  cycleRepeat() {
    const repeat: RepeatMode =
      state.repeat === 'off' ? 'all' : state.repeat === 'all' ? 'one' : 'off';
    writeStored(REPEAT_KEY, repeat);
    setState({ repeat });
  },

  /**
   * 띠 창(대기열·자동 재생의 하이라이트만)을 작품 끝까지 늘려 이어 듣는다(「계속 듣기」). 위치는 그대로 두고,
   * 띠 끝 페이드가 걸렸으면 소리를 되돌린다. 창 끝을 이미 넘어 다음 곡으로 가는 중이면 하지 않는다
   */
  continueListening() {
    const current = state.current;
    if (!current) return;
    const source = sourceOf(current);
    const work = workOf(current);
    if (!work || !continueOffered(source, state.sourceSec, current.media)) return;
    if (windowEnd?.performanceId === current.performanceId) return;
    const next = { ...source, window: extendedWindow(source.window, work) };
    endFade.stop();
    setState({
      source: next,
      progress: viewOf(
        next,
        state.sourceSec - next.offsetSec,
        state.progress.duration || current.durationSec
      ),
    });
  },

  /** 대기열·재생 목록·자동 재생이 어디까지 틀지(하이라이트만·전곡). 다음에 고르는 곡부터 */
  setAutoplayRange(range: AutoplayRange) {
    writeStored(AUTOPLAY_RANGE_KEY, range);
    setState({ autoplayRange: range });
  },

  setAutoplay(on: boolean) {
    writeStored(AUTOPLAY_KEY, on ? 'on' : 'off');
    setState({ autoplay: on });
    // 끌 때는 만들어 둔 목록을 지우지 않는다(다시 켜면 바로 이어 쓴다)
    if (on) ensureAutoplay();
  },

  /** 자동 재생 목록을 다시 만든다(못 찾았을 때 「다시 시도」) */
  retryAutoplay() {
    rebuildAutoplay();
  },

  /** 취향 추천 목록을 받는다(로그인하면 서버가 고른 것, 아니면 이 기기의 답으로 고른 것) */
  setTastePool(items: readonly AutoplayCandidate[], genres: readonly PieceGenre[] = []) {
    tastePool = items;
    tasteGenrePool = genres;
    if (!state.current || !state.autoplay) return;
    // 취향 추천이 오기 전에 만든 목록이면 아직 그 목록 곡을 틀기 전이니 취향을 넣어 한 번 다시 만든다
    if ((items.length || genres.length) && !autoplayBuiltWithTaste && state.origin !== 'autoplay')
      rebuildAutoplay();
    else ensureAutoplay();
  },

  /** 같은 연주를 다시 누르면 재생·일시정지 */
  togglePlay() {
    if (!media) return false;
    if (state.playing) comparePlayer.pause();
    else {
      // 끝까지 간 곡은 플레이어가 끝에 멈춰 있어 play 만으로는 다시 나지 않는다(앱). 이번 재생의 처음으로 옮기고 튼다
      if (atEnd()) comparePlayer.restart();
      comparePlayer.play();
    }
    return true;
  },

  play() {
    if (state.restored) setState({ restored: false });
    // 창 끝에서 멈춘 원본 파일은 창 뒤(박수·다음 악장)로 이어 가지 않고 이번 재생의 처음부터 다시 튼다.
    // 창 끝보다 파일이 먼저 끝난 원본 파일도 같다(앱은 끝에 멈춰 있고, 웹은 파일 0초부터 튼다)
    const current = state.current;
    if (
      current &&
      (windowEnd?.performanceId === current.performanceId ||
        (endedId === current.performanceId && state.source?.kind === 'file'))
    )
      comparePlayer.restart();
    media?.play();
  },

  /**
   * 멈춘다. 아직 싣는 중이면 다 실린 뒤에 틀려던 것(재생 의도)도 거둔다. 싣는 동안은 미디어가 멈춤을 알리지 않아
   * (웹은 주소를 바꿀 때 pause 알림이 없고, 앱은 싣는 중 알림을 버린다) 앞 곡의 「재생 중」도 여기서 내린다
   */
  pause() {
    media?.pause();
    if (state.playIntent !== null) setState({ playIntent: null, playing: false });
  },

  /**
   * 다른 소리(영화 장면 영상·1:1 의 두 영상)를 틀기 전에 부른다. 받는 중인 연주도, 서버 답을 기다리는 누름·넘기기도
   * 뒤늦게 재생되지 않는다
   */
  silence() {
    navToken += 1;
    comparePlayer.pause();
  },

  /** 재생 바의 ✕: 멈추고 재생 목록까지 비운다. 연주별 위치는 남긴다 */
  close() {
    const { current, progress } = state;
    navToken += 1;
    media?.pause();
    endFade.stop();
    if (current && progress.duration > 0) saveLeaving();
    clearWindowEnd();
    endedId = null;
    quietHold = null;
    setState({
      current: null,
      source: null,
      sourceSec: 0,
      playing: false,
      playIntent: null,
      queue: [],
      playlist: null,
      origin: 'insert',
      history: [],
      forward: [],
      autoplayItems: [],
      autoplayStatus: 'idle',
      restored: false,
      progress: { current: 0, duration: 0 },
    });
    autoplayToken += 1;
    dirty = true;
    flushSession();
  },

  /** 재생 막대의 초(`progress` 와 같은 기준: 클립이면 클립 초, 원본 파일이면 재생 창 처음부터)로 옮긴다 */
  seek(seconds: number) {
    const current = state.current;
    if (!current) return;
    const source = sourceOf(current);
    const duration = state.progress.duration || current.durationSec;
    const view = Math.max(0, Math.min(seconds, duration));
    seekSource(
      current,
      source,
      (source.kind === 'clip' ? source.offsetSec : source.window.fromSec) + view
    );
  },

  /**
   * 원본 좌표 초로 옮긴다(원본 파일로 들을 때만. 악장 막대·악장 칩). 지금 창(띠 창이나 띠 끝 뒤로 늘린 창) 밖이면
   * 같은 파일이 작품 전체를 덮을 때 작품 전체 창으로 넓힌다. 띠 끝 뒤로 옮길 때 작품 끝까지 이어 듣는 것과 같다
   */
  seekToSource(sourceSec: number) {
    const current = state.current;
    if (!current) return;
    const source = sourceOf(current);
    if (source.kind !== 'file') return;
    const work = workOf(current);
    let next = source;
    // 창 종류와 상관없이 본다. 띠 창을 띠 끝 뒤로 늘린 창({띠 시작, 작품 끝, work})도 띠 앞으로는 못 간다
    const outside = sourceSec < source.window.fromSec || sourceSec > source.window.toSec;
    const whole = source.window.fromSec === work?.fromSec && source.window.toSec === work?.toSec;
    if (work && current.media && outside && !whole) {
      const wide = { ...work, kind: 'work' as const };
      if (fileCovering(current.media, wide)?.url === source.url) next = { ...source, window: wide };
    }
    seekSource(current, next, sourceSec);
  },

  seekBy(deltaSeconds: number) {
    const current = state.current;
    if (!current) return;
    const source = sourceOf(current);
    // 원본 파일은 창 밖으로도 옮길 수 있다(띠 끝 뒤로 가면 작품 끝까지 이어 듣는다)
    if (source.kind === 'file') seekSource(current, source, state.sourceSec + deltaSeconds);
    else comparePlayer.seek(state.progress.current + deltaSeconds);
  },

  setVolume(volume: number) {
    const next = Math.max(0, Math.min(1, volume));
    // 소리를 올리면 음소거를 푼다
    const muted = next === 0 ? state.muted : false;
    writeStored(VOLUME_KEY, String(next));
    writeStored(MUTED_KEY, muted ? '1' : '0');
    setState({ volume: next, muted });
    // 사용자가 소리를 바꾸면 끝 페이드를 풀고 고른 소리 그대로 낸다
    endFade.stop();
    media?.applyVolume(next, muted);
  },

  /** 미디어 자체 조작부(기본 컨트롤)에서 바꾼 볼륨을 받아 적는다. 미디어에 되돌려 걸지 않는다 */
  syncVolume(volume: number, muted: boolean) {
    if (endFade.isActive()) {
      // 끝 페이드가 줄인 값이 돌아온 알림은 사용자 볼륨이 아니다. 음소거를 바꿨거나 페이드 값보다 크게 올렸으면
      // 사용자가 조작부를 만진 것이라 그 뜻대로 적고 페이드를 푼다(음소거만 바꿨으면 볼륨은 원래 값)
      const raised = endFade.raisedAboveFade(volume);
      if (!raised && muted === state.muted) return;
      const next = raised ? Math.max(0, Math.min(1, volume)) : state.volume;
      writeStored(VOLUME_KEY, String(next));
      writeStored(MUTED_KEY, muted ? '1' : '0');
      setState({ volume: next, muted });
      endFade.stop();
      return;
    }
    const next = Math.max(0, Math.min(1, volume));
    if (next === state.volume && muted === state.muted) return;
    writeStored(VOLUME_KEY, String(next));
    writeStored(MUTED_KEY, muted ? '1' : '0');
    setState({ volume: next, muted });
  },

  toggleMute() {
    const muted = !state.muted;
    writeStored(MUTED_KEY, muted ? '1' : '0');
    // 0에서 음소거를 풀면 들리게 조금 올린다
    const volume = !muted && state.volume === 0 ? 0.5 : state.volume;
    setState({ muted, volume });
    endFade.stop();
    media?.applyVolume(volume, muted);
  },

  setSwitchMode(mode: SwitchMode) {
    writeStored(SWITCH_MODE_KEY, mode);
    setState({ switchMode: mode });
  },

  setCrossfade(on: boolean) {
    writeStored(CROSSFADE_KEY, on ? 'on' : 'off');
    setState({ crossfade: on });
  },

  /** 웹은 영상이 셸에 하나뿐이라 보기 방식을 바꿔도 영상은 그대로 이어진다 */
  setTheater(theater: boolean) {
    if (theater === state.theater) return;
    setState({ theater });
  },

  /**
   * 집중 비교를 열고 닫는다. 웹은 집중 비교 화면의 두 영상이 재생을 맡는데, 그 영상이 소리를 내기 시작할 때까지
   * 셸 영상이 이어서 울리다가 집중 비교 화면이 멈춘다(끊기지 않게). 네이티브는 루트의 영상 하나가
   * 집중 비교 자리로 옮겨 가 그대로 이어진다
   */
  setFocus(focus: { a: number; b: number } | null) {
    if (focus && visit) visit.engaged = true;
    // 1:1 은 셸 영상에서 소리를 넘겨받는다. 줄인 채로 넘기지 않는다
    if (focus) endFade.stop();
    setState({ focus });
  },

  /** 미디어가 보고하는 상태 */
  /** 미디어가 데이터를 기다리기 시작했거나(싣기·옮기기·끊김) 다시 틀 수 있게 됐다. 원본 파일일 때만 적는다 */
  reportBuffering(performanceId: number, buffering: boolean) {
    const track = state.current;
    if (track?.performanceId !== performanceId) return;
    const next = buffering && sourceOf(track).kind === 'file' ? performanceId : null;
    if (state.bufferingId === next) return;
    setState({ bufferingId: next });
  },

  reportPlaying(performanceId: number, playing: boolean) {
    if (state.current?.performanceId !== performanceId) return;
    if (playing && state.current) {
      if (!visit || listen.performanceId !== performanceId) beginListening(state.current);
      if (visit) visit.started = true;
    }
    if (state.playing === playing) return;
    setState({ playing, ...(playing ? { restored: false } : null) });
    endFade.playingChanged(playing);
    // 되살린 곡을 다시 틀 때처럼 곡이 바뀌지 않고 재생만 시작해도 다음 곡들을 미리 정해 둔다(이미 정한 것은 건너뛴다)
    if (playing) warmAhead();
  },

  /**
   * 미디어가 이 연주를 못 받았다(끊긴 망·없는 파일). 웹은 주소를 바꿀 때도 못 받을 때도 멈춤을 알리지 않아 앞 곡의
   * 「재생 중」이 그대로 남으므로 여기서 내린다. 재생 의도는 남겨 「다시 시도」로 실리면 이어서 튼다
   */
  reportFailed(performanceId: number) {
    comparePlayer.reportPlaying(performanceId, false);
    comparePlayer.reportBuffering(performanceId, false);
  },

  /** 미디어가 알린 위치(그 미디어의 초)와 길이. 원본 좌표로 바꿔 적고, 원본 파일이면 창 끝을 본다 */
  reportProgress(performanceId: number, current: number, duration: number) {
    const track = state.current;
    if (track?.performanceId !== performanceId) return;
    // 새 미디어가 준비돼 위치를 알렸다. 호스트가 볼륨을 걸었으니 소리 끈 채 기다리기를 푼다
    if (quietHold === performanceId) quietHold = null;
    const source = sourceOf(track);
    const total = duration || track.durationSec;
    const previous = state.sourceSec;
    const sourceSec = source.offsetSec + current;
    const band = bandProgress(source, current, total);
    // 끝난 클립이 스토어를 거치지 않고 다시 재생됐다(잠금 화면·알림 재생 단추 등). 끝 표시를 지워 중간에서 멈췄다 틀 때 처음으로 튀지 않게 한다
    if (endedId === performanceId && state.playing && current < total - END_MARGIN_SEC)
      endedId = null;
    if (state.playing) countPlayback(track, band.at, band.total);
    else listen.lastSec = band.at;
    // 창 끝을 지난 뒤(소리 끈 채 다음 곡을 싣는 중)의 위치는 적지 않는다. 다음에는 처음부터
    const ended = windowEnd?.performanceId === performanceId;
    if (!ended) savePosition(track, current);
    setState({ progress: viewOf(source, current, total), sourceSec });
    endFade.progress(performanceId, previous, sourceSec);
    if (ended) {
      checkQuietStale();
      return;
    }
    if (source.kind === 'file' && crossedEnd(previous, sourceSec, source.window.toSec))
      reachWindowEnd(track, source);
  },

  reportEnded(performanceId: number) {
    // 원본 파일의 창 끝을 이미 처리했으면(그 뒤 파일 끝까지 간 것) 다시 넘기지 않는다
    if (windowEnd?.performanceId === performanceId) return;
    // 끝난 영상은 소리가 없다. 다음 곡이 없거나 같은 영상을 다시 틀어도 원래 소리로 나게 여기서 되돌린다
    endFade.stop();
    const track = state.current;
    if (track?.performanceId === performanceId && listen.performanceId === performanceId) {
      const source = sourceOf(track);
      const total =
        source.kind === 'clip'
          ? state.progress.duration || track.durationSec
          : source.band.toSec - source.band.fromSec;
      noteFinished(track, total, total);
    }
    // 다 들었으니 다음에는 처음부터
    forgetPositions([performanceId]);
    if (state.current?.performanceId !== performanceId) return;
    // 한 곡 반복: 같은 연주를 처음부터 다시
    if (state.repeat === 'one' && media?.performanceId === performanceId) {
      const current = state.current;
      const source = sourceOf(current);
      if (source.kind === 'clip') media.seek(0);
      else seekSource(current, source, source.window.fromSec);
      media.play();
      return;
    }
    endedId = performanceId;
    setState({ playing: false });
    // 비교 화면 자리에서 그 영상을 보는 중이면(나란히 듣는 중) 멈춘다. 전체 화면은 감상이라 다음 곡으로 넘어가고,
    // 영상은 전체 화면 그대로 다음 곡이 된다. 앱이 백그라운드(화면 잠금·홈으로 나감)면 화면을 안 보고 듣는 중이라
    // 역시 넘어간다. 앱은 끝을 두 번 알릴 때가 있어 같은 연주에서 한 번만 넘긴다
    if (!leavesAtEnd() || advancedFrom === performanceId || pickPending()) return;
    advancedFrom = performanceId;
    void advance().finally(() => {
      if (advancedFrom === performanceId) advancedFrom = null;
    });
  },

  /** 사용자가 고른 재생 의도를 미디어가 가져갔다 */
  consumePlayIntent(performanceId: number): boolean {
    if (state.playIntent !== performanceId) return false;
    setState({ playIntent: null });
    return true;
  },

  /** 이 연주들의 기억해 둔 위치를 지운다(다음에 처음부터 튼다) */
  forgetPositions(performanceIds: readonly number[]) {
    forgetPositions(performanceIds);
  },

  /**
   * 스토어 밖에서 클립으로 재생한 연주(1:1)의 위치를 클립 초로 받아 적어 둔다. 비교 화면으로 돌아가면 여기서 이어진다.
   * 0(처음)이면 위치를 지운다. 길이를 주면 그 길이의 끝 근처도 지우고, 안 주면 받은 자리를 그대로 둔다
   */
  rememberClipPosition(
    performance: BandSource & { id: number },
    clipSec: number,
    lengthSec?: number
  ) {
    writePosition(performance.id, sourceSecondsAt(clipSec, performance, lengthSec));
  },

  /**
   * 이 연주를 클립으로 틀 때 어디서부터 틀지(클립 초). 위치가 없거나 띠 앞이면 0(띠 시작).
   * 끝 근처도 그대로 준다(1:1 은 실제 영상 길이로 가린다)
   */
  clipPositionFor(performance: BandSource & { id: number }): number {
    return clipSecondsOf(state.positions[performance.id], performance);
  },

  /** 이 연주가 지금 앱 플레이어에서 나오고 있으면 그 위치(클립 초, 띠 앞이면 0, 끝 근처도 그대로), 아니면 null */
  liveClipPosition(performance: BandSource & { id: number }): number | null {
    const track = state.current;
    if (track?.performanceId !== performance.id || media?.performanceId !== performance.id)
      return null;
    const sourceSec = media.currentTime
      ? mediaOffsetSec(track) + media.currentTime()
      : state.sourceSec;
    return clipSecondsOf(sourceSec, performance);
  },

  /** 원본 좌표 초 판(원본 파일로 트는 1:1). 지금 앱 플레이어에서 나오고 있으면 그 원본 위치, 아니면 null */
  liveSourcePosition(performanceId: number): number | null {
    const track = state.current;
    if (track?.performanceId !== performanceId || media?.performanceId !== performanceId)
      return null;
    return media.currentTime ? mediaOffsetSec(track) + media.currentTime() : state.sourceSec;
  },

  /** 기억해 둔 원본 좌표 위치(초). 없으면 null */
  sourcePositionFor(performanceId: number): number | null {
    return state.positions[performanceId] ?? null;
  },

  /** 스토어 밖에서 원본 파일로 재생한 연주(1:1)의 위치를 원본 좌표 초로 적어 둔다 */
  rememberSourcePosition(performanceId: number, sourceSec: number) {
    writePosition(performanceId, Number.isFinite(sourceSec) ? sourceSec : null);
  },

  /** 미디어가 이 연주를 실을 때 어디서부터 틀지(그 미디어의 초). 지금 트랙이 아니면 0 */
  mediaPositionFor(performanceId: number): number {
    const track = state.current;
    if (track?.performanceId !== performanceId) return 0;
    const source = sourceOf(track);
    // 원본 파일은 고를 때 정한 시작 위치(창 시작일 수도 있어 기억해 둔 위치가 없을 수 있다)
    if (source.kind === 'file') return Math.max(0, state.sourceSec - source.offsetSec);
    return mediaSecondsOf(track, state.positions[performanceId]);
  },

  /** 지금 곡을 어떤 주소로 싣는지(원본 파일이면 파일, 아니면 클립). 미디어 호스트가 싣는 주소 */
  mediaUrlOf(snapshot: ComparePlayerState): string | null {
    const { current, source } = snapshot;
    if (!current) return null;
    return source?.kind === 'file' && source.url ? source.url : (current.clipUrl ?? null);
  },

  /** 화면의 미디어를 건다. 떼는 함수를 돌려준다 */
  registerMedia(handle: ComparePlayerMedia) {
    // 백그라운드에서 다음 곡을 싣는 중이면 준비될 때까지 소리를 내지 않는다(옛 파일 끝자락이 들리지 않게)
    const faded = endFade.attach(handle.performanceId);
    const volume = quietHold === handle.performanceId ? 0 : faded;
    media = handle;
    handle.applyVolume(volume, state.muted);
    if (!state.mediaAttached) setState({ mediaAttached: true });
    return () => {
      if (media !== handle) return;
      media = null;
      const stopped = state.current?.performanceId === handle.performanceId && state.playing;
      setState({ mediaAttached: false, ...(stopped ? { playing: false } : null) });
    };
  },

  hasMedia() {
    return media !== null;
  },

  // ─── 웹 셸 영상 ───

  /** 비교 화면이 자리를 낸다. 셸 영상이 그 자리에 겹쳐 뜬다 */
  registerSlot(slot: PlayerSlot) {
    slots.add(slot);
    notifySurface();
    return () => {
      slots.delete(slot);
      notifySurface();
    };
  },

  /** 미니 플레이어 안의 작은 영상 자리 */
  registerMiniTarget(element: HTMLElement) {
    miniTarget = element;
    notifySurface();
    return () => {
      if (miniTarget !== element) return;
      miniTarget = null;
      notifySurface();
    };
  },

  getSlots(): readonly PlayerSlot[] {
    return [...slots];
  },

  getMiniTarget(): HTMLElement | null {
    return miniTarget;
  },

  subscribeSurface(listener: () => void) {
    surfaceListeners.add(listener);
    return () => surfaceListeners.delete(listener);
  },

  reportSurface(surface: PlayerSurface) {
    if (state.surface !== surface) setState({ surface });
  },

  reportFullscreen(fullscreen: boolean) {
    if (state.fullscreen !== fullscreen) setState({ fullscreen });
  },

  registerHost(handle: PlayerHostHandle) {
    host = handle;
    notifySurface();
    return () => {
      if (host !== handle) return;
      host = null;
      notifySurface();
    };
  },

  getHost(): PlayerHostHandle | null {
    return host;
  },

  /** 셸 영상을 전체 화면으로. 셸이 없으면(네이티브) false */
  requestFullscreen(): boolean {
    if (!host) return false;
    void host.requestFullscreen().catch(() => undefined);
    return true;
  },

  exitFullscreen() {
    host?.exitFullscreen();
  },
};

/** 스토어 구독. 고른 값이 바뀔 때만 다시 그린다 */
export function useComparePlayer<T>(selector: (state: ComparePlayerState) => T): T {
  const selectorRef = React.useRef(selector);
  selectorRef.current = selector;
  const getSnapshot = React.useCallback(() => selectorRef.current(getState()), []);
  return React.useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

/**
 * 음량 곡선(띠 = 클립 곡선)에 그릴 재생 위치 비율(0~1). 클립이면 재생 막대와 같고(길이를 모르면 0),
 * 원본 파일이면 띠 안 위치. 띠 밖(원본 파일로 이어 듣는 중)이면 undefined(그리지 않는다)
 */
export function bandPlayhead(snapshot: ComparePlayerState): number | undefined {
  const { source, progress, sourceSec } = snapshot;
  if (!source || source.kind === 'clip')
    return progress.duration > 0 ? progress.current / progress.duration : 0;
  const length = source.band.toSec - source.band.fromSec;
  const at = bandOffset(sourceSec, source.band);
  return at === null || !(length > 0) ? undefined : at / length;
}

/** 셸 영상 위에 겹칠 자리. 영상이 비교 화면 자리에 떠 있을 때만 준다 */
export function usePlayerOverlay(): HTMLElement | null {
  const surface = useComparePlayer((snapshot) => snapshot.surface);
  const hostElement = React.useSyncExternalStore(
    comparePlayer.subscribeSurface,
    () => comparePlayer.getHost()?.overlay ?? null,
    () => null
  );
  return surface === 'slot' ? hostElement : null;
}

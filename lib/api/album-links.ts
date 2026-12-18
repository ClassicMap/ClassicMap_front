import { API_BASE_URL, authenticatedFetch } from '@/lib/api/client';
import { parseEach } from '@/lib/api/comparisons';
import type { LinkedAlbum, PieceAlbumLink, RecordingVideoPerformance } from '@/types/models';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function id(value: unknown): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value <= 0) {
    throw new Error('id 가 아닙니다.');
  }
  return value;
}

function requiredText(value: unknown): string {
  if (typeof value !== 'string' || !value.trim()) throw new Error('빈 글자입니다.');
  return value;
}

function optionalText(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value : null;
}

function seconds(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    throw new Error('초가 아닙니다.');
  }
  return value;
}

function parseAlbum(value: unknown): LinkedAlbum {
  if (!isRecord(value)) throw new Error('앨범이 아닙니다.');
  return {
    recordingId: id(value.recordingId),
    title: requiredText(value.title),
    coverUrl: optionalText(value.coverUrl),
    year: typeof value.year === 'string' ? value.year : '',
    label: optionalText(value.label),
    appleMusicUrl: optionalText(value.appleMusicUrl),
  };
}

export function parsePieceAlbumLink(value: unknown): PieceAlbumLink {
  if (!isRecord(value)) throw new Error('앨범 연결이 아닙니다.');
  return {
    performanceId: id(value.performanceId),
    videoId: requiredText(value.videoId),
    album: parseAlbum(value.album),
  };
}

function parseVideoPerformance(value: unknown): RecordingVideoPerformance {
  if (!isRecord(value)) throw new Error('비교 연주가 아닙니다.');
  return {
    performanceId: id(value.performanceId),
    pieceId: id(value.pieceId),
    artistId: typeof value.artistId === 'number' ? id(value.artistId) : null,
    sectorId: id(value.sectorId),
    videoId: requiredText(value.videoId),
    startTime: seconds(value.startTime),
    endTime: seconds(value.endTime),
  };
}

/**
 * 트랙 묶음을 풀어 연주 줄로 낸다. 화면은 트랙이 아니라 작품·구간으로 다시 묶는다.
 * 같은 연주가 두 트랙에 걸려 와도 한 번만 둔다
 */
export function parseRecordingVideos(payload: unknown): RecordingVideoPerformance[] {
  if (!Array.isArray(payload)) throw new Error('앨범 비교 영상 응답 형식이 올바르지 않습니다.');
  const seen = new Set<number>();
  const performances: RecordingVideoPerformance[] = [];
  for (const group of payload) {
    if (!isRecord(group) || !Array.isArray(group.performances)) continue;
    const parsed = parseEach(group.performances, parseVideoPerformance, 'recording-videos', {
      whenAllFail: 'empty',
    });
    for (const performance of parsed) {
      if (seen.has(performance.performanceId)) continue;
      seen.add(performance.performanceId);
      performances.push(performance);
    }
  }
  return performances;
}

/**
 * 비교 영상 ↔ 앨범 연결. 곁들이는 정보라 못 읽은 줄은 버리고 빈 목록으로 둔다(비교 화면은 그대로 보인다)
 */
export const AlbumLinkAPI = {
  /** 작품의 공개 비교 연주가 실린 앨범. 연결이 없는 연주는 오지 않는다 */
  async getPieceLinks(pieceId: number): Promise<PieceAlbumLink[]> {
    const response = await authenticatedFetch(`${API_BASE_URL}/pieces/${pieceId}/album-links`);
    if (response.status === 404) return [];
    if (!response.ok) throw new Error(`앨범 연결을 불러오지 못했습니다. (${response.status})`);
    const payload: unknown = await response.json();
    if (!Array.isArray(payload)) throw new Error('앨범 연결 응답 형식이 올바르지 않습니다.');
    return parseEach(payload, parsePieceAlbumLink, 'album-links', { whenAllFail: 'empty' });
  },

  /** 이 앨범에 이어진 공개 비교 연주 */
  async getRecordingVideos(recordingId: number): Promise<RecordingVideoPerformance[]> {
    const response = await authenticatedFetch(`${API_BASE_URL}/recordings/${recordingId}/videos`);
    if (response.status === 404) return [];
    if (!response.ok) {
      throw new Error(`앨범 비교 영상을 불러오지 못했습니다. (${response.status})`);
    }
    return parseRecordingVideos(await response.json());
  },
};

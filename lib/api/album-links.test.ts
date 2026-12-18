/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { parsePieceAlbumLink, parseRecordingVideos } from '@/lib/api/album-links';

const album = {
  recordingId: 7136,
  title: 'Beethoven: Symphonies Nos. 5 & 7',
  coverUrl: 'https://is1-ssl.mzstatic.com/x/1000x1000bb.jpg',
  year: '1995',
  label: 'Deutsche Grammophon (DG)',
  appleMusicUrl: 'https://music.apple.com/us/album/1644892939',
};

function video(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    performanceId: 98,
    pieceId: 75,
    artistId: 561,
    sectorId: 40,
    videoId: 'PPl8nIbzMj0',
    startTime: 1351,
    endTime: 1415,
    ...overrides,
  };
}

describe('parsePieceAlbumLink', () => {
  test('연주 id 와 앨범을 읽는다', () => {
    const link = parsePieceAlbumLink({
      performanceId: 99,
      videoId: 'PPl8nIbzMj0',
      album,
      track: null,
    });
    assert.equal(link.performanceId, 99);
    assert.equal(link.album.recordingId, 7136);
    assert.equal(link.album.title, 'Beethoven: Symphonies Nos. 5 & 7');
  });

  test('앨범 id 가 없으면 버린다', () => {
    assert.throws(() =>
      parsePieceAlbumLink({ performanceId: 99, videoId: 'x', album: { title: 'x' } })
    );
  });
});

describe('parseRecordingVideos', () => {
  test('트랙 묶음을 풀고 같은 연주는 한 번만 둔다', () => {
    const performances = parseRecordingVideos([
      { trackId: 1, discNumber: 1, trackNumber: 1, performances: [video()] },
      {
        trackId: null,
        discNumber: null,
        trackNumber: null,
        performances: [video(), video({ performanceId: 99, sectorId: 41 })],
      },
    ]);
    assert.deepEqual(
      performances.map((performance) => performance.performanceId),
      [98, 99]
    );
  });

  test('모양이 틀린 줄만 버린다', () => {
    const performances = parseRecordingVideos([
      { trackId: null, performances: [video({ sectorId: 'x' }), video({ performanceId: 99 })] },
    ]);
    assert.deepEqual(
      performances.map((performance) => performance.performanceId),
      [99]
    );
  });

  test('연주자가 없으면 null', () => {
    const [performance] = parseRecordingVideos([{ performances: [video({ artistId: null })] }]);
    assert.equal(performance.artistId, null);
  });
});

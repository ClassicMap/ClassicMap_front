import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import {
  DEFAULT_ENCODING_PROFILE_VERSION,
  SourceStorageFullError,
  assertRoomForSource,
  checkSourceProbe,
  createClipIdentity,
  describeClipAsset,
  ffmpegCutArgs,
  isBuildAuthorized,
  isPreferredFormat,
  isSourceStale,
  metadataHeaders,
  parseClipRequest,
  parseDfAvailableBytes,
  parseMinFreeGigabytes,
  parseProbeOutput,
  shouldNotifyOps,
  sourceFileName,
} from './server.mjs';

test('클립 생성은 32자 이상의 생성 전용 토큰으로만 허용한다', () => {
  const token = 'test-build-token-0123456789abcdef';

  assert.equal(isBuildAuthorized(`Bearer ${token}`, token), true);
  assert.equal(isBuildAuthorized('Bearer wrong-token', token), false);
  assert.equal(isBuildAuthorized(undefined, token), false);
  assert.equal(isBuildAuthorized('Bearer short', 'short'), false);
});

test('인코딩 프로필을 포함한 결정적 저장 키를 만든다', () => {
  const identity = createClipIdentity({
    duration: 40,
    start: 1335,
    videoId: 'abcdefghijk',
  });

  assert.equal(identity.storageKey, 'abcdefghijk-1335000-40000-v1-copy.mp4');
  assert.equal(identity.metadataKey, 'abcdefghijk-1335000-40000-v1-copy.metadata.json');
  assert.equal(identity.legacyStorageKey, 'abcdefghijk-1335000-40000.mp4');
  assert.equal(identity.encodingProfileVersion, DEFAULT_ENCODING_PROFILE_VERSION);
});

test('요청 프로필과 서버 프로필이 다르면 거부한다', () => {
  assert.throws(
    () => parseClipRequest('/abcdefghijk?start=0&end=10&profile=v2-reencode'),
    /제공할 수 없습니다/
  );
});

test('FFprobe에서 비디오 스트림과 실제 길이를 검증한다', () => {
  const parsed = parseProbeOutput(
    JSON.stringify({
      format: { duration: '40.010' },
      streams: [
        { codec_name: 'h264', codec_type: 'video' },
        { codec_name: 'aac', codec_type: 'audio' },
      ],
    }),
    40_000
  );

  assert.deepEqual(parsed, {
    audioCodec: 'aac',
    probedDurationMs: 40_010,
    videoCodec: 'h264',
  });
});

test('비디오 스트림이 없거나 길이가 다르면 검증을 실패한다', () => {
  assert.throws(
    () =>
      parseProbeOutput(
        JSON.stringify({
          format: { duration: '40' },
          streams: [{ codec_name: 'aac', codec_type: 'audio' }],
        }),
        40_000
      ),
    /비디오 스트림/
  );
  assert.throws(
    () =>
      parseProbeOutput(
        JSON.stringify({
          format: { duration: '50' },
          streams: [{ codec_name: 'h264', codec_type: 'video' }],
        }),
        40_000
      ),
    /실제 클립 길이/
  );
});

test('오디오가 영상보다 짧게 끊긴 클립은 검증을 실패한다', () => {
  const probe = (audioDuration) =>
    JSON.stringify({
      format: { duration: '291.120' },
      streams: [
        { codec_name: 'h264', codec_type: 'video', duration: '291.120' },
        { codec_name: 'aac', codec_type: 'audio', duration: audioDuration },
      ],
    });
  assert.throws(() => parseProbeOutput(probe('219.608'), 291_000), /오디오가 영상보다 짧습니다/);
  assert.equal(parseProbeOutput(probe('291.010'), 291_000).audioCodec, 'aac');
});

test('자산 메타데이터에 해시와 파일 크기를 기록하고 경로는 노출하지 않는다', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'classicmap-clip-test-'));
  const clipPath = join(directory, 'private-path.mp4');
  const contents = Buffer.from('verified clip bytes');
  await writeFile(clipPath, contents);

  try {
    const identity = createClipIdentity({
      duration: 40,
      start: 1335,
      videoId: 'abcdefghijk',
    });
    const metadata = await describeClipAsset(clipPath, identity, async () =>
      JSON.stringify({
        format: { duration: '40' },
        streams: [{ codec_name: 'h264', codec_type: 'video' }],
      })
    );
    const headers = metadataHeaders(metadata);

    assert.equal(metadata.fileSize, contents.byteLength);
    assert.equal(metadata.sha256, createHash('sha256').update(contents).digest('hex'));
    assert.equal(headers['X-ClassicMap-Clip-Storage-Key'], identity.storageKey);
    assert.equal(headers['X-ClassicMap-Clip-File-Size'], String(contents.byteLength));
    assert.equal(JSON.stringify(headers).includes(directory), false);
    assert.equal(Object.hasOwn(headers, 'X-ClassicMap-Clip-Path'), false);
  } finally {
    await rm(directory, { force: true, recursive: true });
  }
});

test('영상 원본 파일 이름은 영상과 포맷이 같으면 같고 포맷이 다르면 다르다', () => {
  const format = 'bestvideo[ext=mp4][height<=720]+bestaudio[ext=m4a]';
  assert.equal(sourceFileName('DPJL488cfRw', format), sourceFileName('DPJL488cfRw', format));
  assert.notEqual(sourceFileName('DPJL488cfRw', format), sourceFileName('DPJL488cfRw', 'best'));
  assert.notEqual(sourceFileName('DPJL488cfRw', format), sourceFileName('KUbi0nEnUi4', format));
  assert.match(sourceFileName('-Bxpm0EmOMU', format), /^-Bxpm0EmOMU-[0-9a-f]{12}\.mp4$/);
});

test('영상 원본은 보관 시간이 지나면 오래된 것으로 본다', () => {
  const hour = 60 * 60 * 1000;
  const now = Date.UTC(2026, 8, 22, 12);
  assert.equal(isSourceStale(now - 23 * hour, now, 24 * hour), false);
  assert.equal(isSourceStale(now - 24 * hour, now, 24 * hour), true);
  assert.equal(isSourceStale(now, now, 24 * hour), false);
});

test('로컬 원본에서 자를 때는 편집 목록을 남겨 요청한 길이로 나오게 한다', () => {
  const local = ffmpegCutArgs(['/cache/sources/a.mp4'], 1500, 30, '/tmp/out.mp4', {
    keepEditList: true,
  });
  assert.equal(local.includes('-avoid_negative_ts'), false);
  assert.deepEqual(local.slice(local.indexOf('-ss'), local.indexOf('-ss') + 4), [
    '-ss',
    '1500',
    '-i',
    '/cache/sources/a.mp4',
  ]);
  assert.deepEqual(local.slice(local.indexOf('-t'), local.indexOf('-t') + 2), ['-t', '30']);

  const stream = ffmpegCutArgs(['https://v', 'https://a'], 10, 20, '/tmp/out.mp4');
  assert.deepEqual(
    stream.slice(stream.indexOf('-avoid_negative_ts'), stream.indexOf('-avoid_negative_ts') + 2),
    ['-avoid_negative_ts', 'make_zero']
  );
  assert.deepEqual(stream.slice(stream.indexOf('-map'), stream.indexOf('-map') + 4), [
    '-map',
    '0:v:0',
    '-map',
    '1:a:0',
  ]);
});

test('df -Pk 결과에서 남은 공간을 바이트로 읽는다', () => {
  // 운영 클리퍼 파드(busybox df, lima virtiofs 마운트)에서 찍은 값이다.
  const stdout = [
    'Filesystem           1024-blocks    Used Available Capacity Mounted on',
    'lima-dfce8de58eff8432  1000204592 213671876 786532716  21% /var/cache/classicmap-video-clips',
    '',
  ].join('\n');

  assert.equal(parseDfAvailableBytes(stdout), 786_532_716 * 1024);
  // 마운트 지점에 빈칸이 있어도 앞에서 넷째 칸을 읽는다.
  assert.equal(
    parseDfAvailableBytes(
      'Filesystem 1024-blocks Used Available Capacity Mounted on\n/dev/disk5s1 100 40 60 40% /Volumes/My Disk\n'
    ),
    60 * 1024
  );
  assert.throws(() => parseDfAvailableBytes('Filesystem 1024-blocks\n'), /해석하지 못했습니다/);
});

test('남은 공간이 하한보다 적으면 원본을 새로 받지 않는다', async () => {
  const gb = 1_000_000_000;

  assert.equal(await assertRoomForSource('/cache', 50 * gb, async () => 60 * gb), 60 * gb);
  await assert.rejects(
    () => assertRoomForSource('/cache', 50 * gb, async () => 49 * gb),
    (error) => error instanceof SourceStorageFullError && /49\.0GB/.test(error.message)
  );
});

test('남은 공간 하한 설정은 숫자만 받는다', () => {
  assert.equal(parseMinFreeGigabytes(undefined), 50_000_000_000);
  assert.equal(parseMinFreeGigabytes(' '), 50_000_000_000);
  assert.equal(parseMinFreeGigabytes('12.5'), 12_500_000_000);
  assert.throws(() => parseMinFreeGigabytes('fifty'), /올바르지 않습니다/);
  assert.throws(() => parseMinFreeGigabytes('-1'), /올바르지 않습니다/);
});

test('보관할 원본은 영상과 소리가 다 있고 길이가 맞아야 한다', () => {
  const probe = (video, audio, duration = '427.24') =>
    JSON.stringify({
      format: { duration },
      streams: [
        ...(video
          ? [{ codec_name: 'h264', codec_type: 'video', duration: video, height: 720 }]
          : []),
        ...(audio ? [{ codec_name: 'aac', codec_type: 'audio', duration: audio }] : []),
      ],
    });

  assert.deepEqual(checkSourceProbe(probe('427.200', '427.240')), {
    durationMs: 427_240,
    height: 720,
    videoCodec: 'h264',
  });
  assert.throws(() => checkSourceProbe(probe('427.2', '380.0')), /길이가 다릅니다/);
  assert.throws(() => checkSourceProbe(probe(null, '427.2')), /영상이 없습니다/);
  assert.throws(() => checkSourceProbe(probe('427.2', null)), /소리가 없습니다/);
});

test('YTDLP_FORMAT 첫 선택(영상+소리)으로 받은 원본만 보관한다', () => {
  assert.equal(isPreferredFormat('136+140'), true);
  assert.equal(isPreferredFormat('18'), false);
  assert.equal(isPreferredFormat(undefined), false);
});

test('Slack 알림은 한 시간에 한 번만 보낸다', () => {
  const hour = 60 * 60 * 1000;
  assert.equal(shouldNotifyOps(10 * hour, Number.NEGATIVE_INFINITY, hour), true);
  assert.equal(shouldNotifyOps(10 * hour, 10 * hour - 1000, hour), false);
  assert.equal(shouldNotifyOps(11 * hour, 10 * hour, hour), true);
});

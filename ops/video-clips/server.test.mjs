import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { request as httpRequest } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import {
  DEFAULT_ENCODING_PROFILE_VERSION,
  SourceStorageFullError,
  assertRoomForSource,
  MEDIA_KEY_PATTERN,
  checkSourceProbe,
  createClipIdentity,
  createClipServer,
  describeClipAsset,
  ffmpegCutArgs,
  isBuildAuthorized,
  isPreferredFormat,
  isSourceStale,
  metadataHeaders,
  etagMatches,
  isClientAbort,
  parseByteRange,
  parseClipRequest,
  parseMediaPath,
  parseDfAvailableBytes,
  parseMinFreeGigabytes,
  parseProbeOutput,
  parseSourceArchiveKey,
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
  const eac3 = JSON.stringify({
    format: { duration: '427.24' },
    streams: [
      { codec_name: 'h264', codec_type: 'video', duration: '427.2', height: 720 },
      { codec_name: 'eac3', codec_type: 'audio', duration: '427.24' },
    ],
  });
  assert.throws(() => checkSourceProbe(eac3), /AAC 가 아닙니다. \(eac3\)/);
});

test('보관본 이름은 CLIP_SOURCE_ARCHIVE_KEY 가 있으면 그 키를 쓴다', () => {
  const oldFormat =
    'bestvideo[ext=mp4][vcodec^=avc1][height<=720]+bestaudio[ext=m4a]/best[ext=mp4][vcodec^=avc1]/best[ext=mp4]';
  const newFormat =
    'bestvideo[ext=mp4][vcodec^=avc1][height<=720]+bestaudio[ext=m4a][acodec^=mp4a]/best[ext=mp4][vcodec^=avc1][acodec^=mp4a]/best[ext=mp4]';
  // 운영 보관본 이름(옛 YTDLP_FORMAT 의 해시)
  assert.equal(sourceFileName('DPJL488cfRw', oldFormat), 'DPJL488cfRw-4efd52176fa3.mp4');
  assert.notEqual(sourceFileName('DPJL488cfRw', newFormat), 'DPJL488cfRw-4efd52176fa3.mp4');
  assert.equal(
    sourceFileName('DPJL488cfRw', newFormat, '4efd52176fa3'),
    'DPJL488cfRw-4efd52176fa3.mp4'
  );
  assert.equal(parseSourceArchiveKey(undefined), '');
  assert.equal(parseSourceArchiveKey(' '), '');
  assert.equal(parseSourceArchiveKey(' 4efd52176fa3 '), '4efd52176fa3');
  assert.throws(() => parseSourceArchiveKey('4EFD52176FA3'), /올바르지 않습니다/);
  assert.throws(() => parseSourceArchiveKey('../x'), /올바르지 않습니다/);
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

// fetch 는 경로의 .. 을 먼저 정리해 버리므로 경로를 그대로 보내는 http.request 를 쓴다.
function rawRequest(port, path, { headers = {}, method = 'GET' } = {}) {
  return new Promise((resolvePromise, rejectPromise) => {
    const request = httpRequest({ headers, host: '127.0.0.1', method, path, port }, (response) => {
      const chunks = [];
      response.on('data', (chunk) => chunks.push(chunk));
      response.on('end', () =>
        resolvePromise({
          body: Buffer.concat(chunks),
          headers: response.headers,
          status: response.statusCode,
        })
      );
    });
    request.on('error', rejectPromise);
    request.end();
  });
}

async function withMediaServer(run) {
  const root = await mkdtemp(join(tmpdir(), 'clipper-media-'));
  const mediaDirectory = join(root, 'media');
  await mkdir(mediaDirectory);
  await mkdir(join(root, 'originals'));
  await writeFile(join(root, 'originals', 'abcdefghijk-4efd52176fa3.mp4'), 'original');
  await writeFile(join(root, 'secret.txt'), 'secret');

  const body = Buffer.from('0123456789abcdefghij');
  const sha256 = createHash('sha256').update(body).digest('hex');
  const storageKey = `abcdefghijk.${sha256.slice(0, 12)}.v2-fs720.mp4`;
  await writeFile(join(mediaDirectory, storageKey), body);
  await writeFile(
    join(mediaDirectory, storageKey.replace(/\.mp4$/, '.metadata.json')),
    JSON.stringify({
      durationMs: 1_899_040,
      encodingProfileVersion: 'v2-fs720',
      fileSize: body.length,
      metadataVersion: 1,
      sha256,
      storageKey,
    })
  );

  const server = createClipServer({ buildToken: '', mediaDirectory });
  await new Promise((resolvePromise) => server.listen(0, '127.0.0.1', resolvePromise));
  try {
    await run({ body, mediaDirectory, port: server.address().port, sha256, storageKey });
  } finally {
    server.closeAllConnections();
    await new Promise((resolvePromise) => server.close(resolvePromise));
    await rm(root, { force: true, recursive: true });
  }
}

test('전곡 파일 키는 {videoId}.{해시 12자}.{프로필}.mp4 만 받는다', () => {
  assert.equal(MEDIA_KEY_PATTERN.test('NWWbA5H5pEs.3fa9c1d2e4b5.v2-fs720.mp4'), true);
  assert.equal(
    parseMediaPath('/media/NWWbA5H5pEs.3fa9c1d2e4b5.v2-fs720.mp4?x=1'),
    'NWWbA5H5pEs.3fa9c1d2e4b5.v2-fs720.mp4'
  );
  assert.equal(parseMediaPath('/NWWbA5H5pEs?start=0&end=10'), undefined);
  for (const bad of [
    '/media/',
    '/media/../originals/abcdefghijk-4efd52176fa3.mp4',
    '/media/%2e%2e%2fsecret.txt',
    '/media/NWWbA5H5pEs.3FA9C1D2E4B5.v2-fs720.mp4',
    '/media/NWWbA5H5pEs.3fa9c1d2e4b5.v2-fs720.mp4/',
    '/media/NWWbA5H5pEs.3fa9c1d2e4b5.v2.fs720.mp4',
    '/media/sub/NWWbA5H5pEs.3fa9c1d2e4b5.v2-fs720.mp4',
  ]) {
    assert.equal(parseMediaPath(bad), null, bad);
  }
});

test('Range 는 앞·중간·끝 N 바이트를 읽고 범위 밖이면 416 이다', () => {
  assert.deepEqual(parseByteRange(undefined, 100), { status: 200 });
  assert.deepEqual(parseByteRange('bytes=0-0', 100), { end: 0, start: 0, status: 206 });
  assert.deepEqual(parseByteRange('bytes=10-', 100), { end: 99, start: 10, status: 206 });
  assert.deepEqual(parseByteRange('bytes=90-500', 100), { end: 99, start: 90, status: 206 });
  assert.deepEqual(parseByteRange('bytes=-10', 100), { end: 99, start: 90, status: 206 });
  assert.deepEqual(parseByteRange('bytes=100-', 100), { status: 416 });
  // 거꾸로 된 범위는 무시하고 전체를 준다(RFC 9110)
  assert.deepEqual(parseByteRange('bytes=5-2', 100), { status: 200 });
  assert.deepEqual(parseByteRange('bytes=0-1,5-6', 100), { status: 200 });
});

test('전곡 파일 경로는 보관 원본이나 다른 파일로 벗어나지 못한다', async () => {
  await withMediaServer(async ({ port }) => {
    for (const path of [
      '/media/../originals/abcdefghijk-4efd52176fa3.mp4',
      '/media/..%2Foriginals%2Fabcdefghijk-4efd52176fa3.mp4',
      '/media/%2e%2e%2fsecret.txt',
      '/media/..%5csecret.txt',
      '/media//etc/passwd',
    ]) {
      const response = await rawRequest(port, path);
      assert.equal(response.status, 404, path);
      assert.equal(response.headers['cache-control'], 'no-store');
      assert.doesNotMatch(response.body.toString(), /original|secret/);
    }
  });
});

test('없는 전곡 파일과 사이드카가 맞지 않는 파일은 404 다', async () => {
  await withMediaServer(async ({ body, mediaDirectory, port }) => {
    const missing = await rawRequest(port, '/media/abcdefghijk.000000000000.v2-fs720.mp4');
    assert.equal(missing.status, 404);
    assert.equal(missing.headers['cache-control'], 'no-store');

    // 복사 중인 파일: 사이드카 크기와 실제 크기가 다르다
    const sha256 = createHash('sha256').update('partial').digest('hex');
    const partialKey = `abcdefghijk.${sha256.slice(0, 12)}.v2-fs720.mp4`;
    await writeFile(join(mediaDirectory, partialKey), body.subarray(0, 5));
    await writeFile(
      join(mediaDirectory, partialKey.replace(/\.mp4$/, '.metadata.json')),
      JSON.stringify({
        durationMs: 1000,
        encodingProfileVersion: 'v2-fs720',
        fileSize: body.length,
        metadataVersion: 1,
        sha256,
        storageKey: partialKey,
      })
    );
    assert.equal((await rawRequest(port, `/media/${partialKey}`)).status, 404);

    // 사이드카가 없는 파일
    const loneKey = `abcdefghijk.${'1'.repeat(12)}.v2-fs720.mp4`;
    await writeFile(join(mediaDirectory, loneKey), body);
    assert.equal((await rawRequest(port, `/media/${loneKey}`)).status, 404);
  });
});

test('전곡 파일은 Range 206 과 바뀌지 않는 캐시 헤더로 내준다', async () => {
  await withMediaServer(async ({ body, port, sha256, storageKey }) => {
    const partial = await rawRequest(port, `/media/${storageKey}`, {
      headers: { Range: 'bytes=5-9' },
    });
    assert.equal(partial.status, 206);
    assert.equal(partial.body.toString(), '56789');
    assert.equal(partial.headers['content-range'], `bytes 5-9/${body.length}`);
    assert.equal(partial.headers['content-length'], '5');
    assert.equal(partial.headers['accept-ranges'], 'bytes');
    assert.equal(partial.headers['cache-control'], 'public, max-age=2592000, immutable');
    assert.equal(partial.headers['content-type'], 'video/mp4');
    assert.equal(partial.headers.etag, `"${sha256}"`);

    const first = await rawRequest(port, `/media/${storageKey}`, {
      headers: { Range: 'bytes=0-0' },
    });
    assert.equal(first.status, 206);
    assert.equal(first.body.length, 1);

    const whole = await rawRequest(port, `/media/${storageKey}`);
    assert.equal(whole.status, 200);
    assert.deepEqual(whole.body, body);

    const head = await rawRequest(port, `/media/${storageKey}`, { method: 'HEAD' });
    assert.equal(head.status, 200);
    assert.equal(head.headers['content-length'], String(body.length));
    assert.equal(head.body.length, 0);

    const outside = await rawRequest(port, `/media/${storageKey}`, {
      headers: { Range: `bytes=${body.length}-` },
    });
    assert.equal(outside.status, 416);

    const post = await rawRequest(port, `/media/${storageKey}`, { method: 'POST' });
    assert.equal(post.status, 405);
  });
});

test('클립 경로는 지금처럼 GET 만 받는다', async () => {
  await withMediaServer(async ({ port }) => {
    const head = await rawRequest(port, '/abcdefghijk?start=0&end=10', { method: 'HEAD' });
    assert.equal(head.status, 405);
  });
});

test('ETag 비교는 If-None-Match 에서만 약한 비교와 * 를 받는다', () => {
  const etag = '"abc"';
  assert.equal(etagMatches('"abc"', etag), true);
  assert.equal(etagMatches('"x", "abc"', etag, { weak: true }), true);
  assert.equal(etagMatches('W/"abc"', etag, { weak: true }), true);
  assert.equal(etagMatches('W/"abc"', etag), false);
  assert.equal(etagMatches('*', etag, { weak: true }), true);
  assert.equal(etagMatches('Fri, 04 Dec 2026 07:00:00 GMT', etag), false);
  assert.equal(etagMatches(undefined, etag), false);
  assert.equal(isClientAbort({ code: 'ERR_STREAM_PREMATURE_CLOSE' }), true);
  assert.equal(isClientAbort(new Error('EIO')), false);
});

test('전곡 파일은 If-None-Match 가 맞으면 304, If-Range 가 다르면 전체를 준다', async () => {
  await withMediaServer(async ({ body, port, sha256, storageKey }) => {
    const notModified = await rawRequest(port, `/media/${storageKey}`, {
      headers: { 'If-None-Match': `"${sha256}"` },
    });
    assert.equal(notModified.status, 304);
    assert.equal(notModified.body.length, 0);
    assert.equal(notModified.headers.etag, `"${sha256}"`);

    const sameRange = await rawRequest(port, `/media/${storageKey}`, {
      headers: { 'If-Range': `"${sha256}"`, Range: 'bytes=0-1' },
    });
    assert.equal(sameRange.status, 206);

    const staleRange = await rawRequest(port, `/media/${storageKey}`, {
      headers: { 'If-Range': '"other"', Range: 'bytes=0-1' },
    });
    assert.equal(staleRange.status, 200);
    assert.equal(staleRange.body.length, body.length);

    const inverted = await rawRequest(port, `/media/${storageKey}`, {
      headers: { Range: 'bytes=5-2' },
    });
    assert.equal(inverted.status, 200);
  });
});

test('사이드카를 지우면 이미 내준 전곡 파일도 바로 404 다', async () => {
  await withMediaServer(async ({ mediaDirectory, port, storageKey }) => {
    assert.equal((await rawRequest(port, `/media/${storageKey}`)).status, 200);
    await rm(join(mediaDirectory, storageKey.replace(/\.mp4$/, '.metadata.json')));
    assert.equal((await rawRequest(port, `/media/${storageKey}`)).status, 404);
  });
});

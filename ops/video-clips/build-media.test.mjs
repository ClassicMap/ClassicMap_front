import assert from 'node:assert/strict';
import test from 'node:test';

import {
  DEFAULT_MAX_BYTES,
  assertSingleFileKbps,
  planVideoEncode,
  bestLag,
  checkMediaSource,
  clipUrl,
  cloneEligibility,
  compareStreams,
  createLoadRecord,
  createMediaKey,
  isFaststart,
  mergeBundleRecords,
  parseArgs,
  readTopLevelBoxes,
  summarizeProbe,
  summarizeTimeline,
  targetVideoKbps,
} from './build-media.mjs';

function box(type, payloadLength) {
  const buffer = Buffer.alloc(8 + payloadLength);
  buffer.writeUInt32BE(8 + payloadLength, 0);
  buffer.write(type, 4, 'latin1');
  return buffer;
}

function largeBox(type, payloadLength) {
  const buffer = Buffer.alloc(16 + payloadLength);
  buffer.writeUInt32BE(1, 0);
  buffer.write(type, 4, 'latin1');
  buffer.writeBigUInt64BE(BigInt(16 + payloadLength), 8);
  return buffer;
}

const readerOf = (file) => async (offset, length) => file.subarray(offset, offset + length);

test('mp4 맨 위 box 를 따라가 moov 가 mdat 앞인지 본다', async () => {
  const fast = Buffer.concat([
    box('ftyp', 16),
    box('moov', 40),
    box('free', 0),
    largeBox('mdat', 64),
  ]);
  const fastBoxes = await readTopLevelBoxes(readerOf(fast), fast.length);
  assert.deepEqual(
    fastBoxes.map((entry) => entry.type),
    ['ftyp', 'moov', 'free', 'mdat']
  );
  assert.equal(isFaststart(fastBoxes), true);

  const slow = Buffer.concat([box('ftyp', 16), box('mdat', 64), box('moov', 40)]);
  assert.equal(isFaststart(await readTopLevelBoxes(readerOf(slow), slow.length)), false);

  // 크기 0 은 파일 끝까지다
  const toEnd = Buffer.concat([
    box('ftyp', 8),
    box('moov', 8),
    Buffer.from([0, 0, 0, 0, 0x6d, 0x64, 0x61, 0x74, 1, 2, 3]),
  ]);
  assert.equal(isFaststart(await readTopLevelBoxes(readerOf(toEnd), toEnd.length)), true);

  // 잘린 파일
  const truncated = Buffer.concat([box('ftyp', 8), box('mdat', 64)]).subarray(0, 40);
  await assert.rejects(
    () => readTopLevelBoxes(readerOf(truncated), truncated.length),
    /크기가 맞지 않습니다/
  );
  assert.equal(isFaststart([{ type: 'moov' }]), false);
});

test('영상 목표 비트레이트는 상한에서 실제 소리 비트레이트와 여유분을 뺀다', () => {
  // 손열음 PC1: 2,339초, 소리 128k
  const kbps = targetVideoKbps({
    audioBitsPerSecond: 128_000,
    durationMs: 2_339_000,
    maxBytes: DEFAULT_MAX_BYTES,
  });
  assert.ok(kbps > 1400 && kbps < 1500, String(kbps));
  // 2시간 넘으면 하한(450) 밑이다
  assert.ok(
    targetVideoKbps({
      audioBitsPerSecond: 128_000,
      durationMs: 9_000_000,
      maxBytes: DEFAULT_MAX_BYTES,
    }) < 450
  );
});

test('전곡 파일 키는 영상 id·해시 앞 12자·프로필이다', () => {
  const sha256 = 'ab'.repeat(32);
  assert.equal(createMediaKey('NWWbA5H5pEs', sha256), 'NWWbA5H5pEs.abababababab.v2-fs720.mp4');
  assert.throws(() => createMediaKey('../x', sha256), /키를 만들 수 없습니다/);
  assert.throws(() => createMediaKey('NWWbA5H5pEs', 'XYZ'), /키를 만들 수 없습니다/);
});

test('원본은 h264 720p 이하 + aac 만 받는다', () => {
  const probe = (video, audio, height = 720) => ({
    format: { duration: '1899.04' },
    streams: [
      { codec_name: video, codec_type: 'video', height },
      { codec_name: audio, codec_type: 'audio' },
    ],
  });
  assert.equal(checkMediaSource(probe('h264', 'aac')).durationMs, 1_899_040);
  assert.throws(() => checkMediaSource(probe('vp9', 'aac')), /h264/);
  assert.throws(() => checkMediaSource(probe('h264', 'opus')), /aac/);
  assert.throws(() => checkMediaSource(probe('h264', 'aac', 1080)), /720/);
});

test('ffprobe 요약에는 파일 경로가 남지 않는다', () => {
  const summary = summarizeProbe({
    format: { duration: '10.0', filename: '/Volumes/secret/x.mp4', format_name: 'mov,mp4' },
    streams: [
      { codec_type: 'video', codec_name: 'h264', height: 720, tags: { handler_name: 'x' } },
    ],
  });
  assert.equal(JSON.stringify(summary).includes('Volumes'), false);
  assert.deepEqual(summary.streams[0], { codec_name: 'h264', codec_type: 'video', height: 720 });
});

test('만든 파일이 원본과 시작·길이·크기·프레임 수가 같은지 본다', () => {
  const make = (overrides = {}) => ({
    format: { duration: '100.0' },
    streams: [
      {
        avg_frame_rate: '25/1',
        codec_name: overrides.videoCodec ?? 'h264',
        codec_type: 'video',
        duration: overrides.videoDuration ?? '100.000',
        height: 720,
        nb_frames: overrides.frames ?? '2500',
        start_time: overrides.videoStart ?? '0.000000',
        width: 1280,
      },
      { codec_name: 'aac', codec_type: 'audio', duration: '100.010', start_time: '0.000000' },
    ],
  });
  assert.equal(compareStreams(make(), make(), { reencoded: false }).ok, true);
  assert.equal(
    compareStreams(make(), make({ videoStart: '0.080' }), { reencoded: true }).ok,
    false
  );
  assert.equal(compareStreams(make(), make({ frames: '2490' }), { reencoded: true }).ok, false);
  assert.equal(
    compareStreams(make(), make({ videoDuration: '99.5' }), { reencoded: true }).ok,
    false
  );
  assert.equal(
    compareStreams(make(), make({ videoCodec: 'hevc' }), { reencoded: false }).ok,
    false
  );
  const scaled = (width, height) => {
    const probe = make();
    probe.streams[0] = { ...probe.streams[0], height, width };
    return probe;
  };
  assert.equal(compareStreams(make(), scaled(854, 480), { reencoded: true }).ok, false);
  assert.equal(
    compareStreams(make(), scaled(854, 480), { reencoded: true, scaledHeight: 480 }).ok,
    true
  );
  assert.equal(
    compareStreams(make(), scaled(640, 480), { reencoded: true, scaledHeight: 480 }).ok,
    false
  );
});

test('상호상관은 잡음 속 클립의 시작 표본을 찾는다', () => {
  let seed = 7;
  const random = () => {
    seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648;
    return seed / 2_147_483_648 - 0.5;
  };
  const haystack = Float32Array.from({ length: 20_000 }, random);
  const needle = haystack.slice(7_321, 7_321 + 4_000);
  const { lag, score } = bestLag(haystack, needle);
  assert.equal(lag, 7_321);
  assert.ok(score > 0.999, String(score));
  assert.throws(() => bestLag(needle, haystack), /짧습니다/);
});

test('시간축 요약은 맞은 클립 가운데 가장 크게 어긋난 값을 쓰고 못 잰 것은 비운다', () => {
  const summary = summarizeTimeline([
    { clipAssetId: 35, offsetMs: 0, score: 1 },
    { clipAssetId: 36, offsetMs: -12, score: 0.97 },
    { clipAssetId: 37, offsetMs: 9000, score: 0.2 },
    { clipAssetId: 38, error: '클립 파일 없음' },
  ]);
  assert.equal(summary.timelineOffsetMs, -12);
  assert.deepEqual(summary.timelineCheck.clipAssetIds, [35, 36]);
  assert.deepEqual(summarizeTimeline([{ clipAssetId: 1, offsetMs: 0, score: 0.1 }]), {
    timelineCheck: null,
    timelineOffsetMs: null,
  });
});

test('적재 줄은 load_media_files 가 아는 칸만 쓴다', () => {
  const base = {
    durationMs: 1_899_040,
    faststartVerified: true,
    fileSize: 300_000_000,
    probe: { format: {}, streams: [] },
    publicBaseUrl: 'https://kang1027.com/classicmap/clips/media/',
    sha256: 'ab'.repeat(32),
    sourceId: 57,
    storageKey: 'NWWbA5H5pEs.abababababab.v2-fs720.mp4',
    videoId: 'NWWbA5H5pEs',
  };
  const allowed = new Set([
    'performanceSourceId',
    'videoId',
    'storageKey',
    'publicUrl',
    'encodingProfileVersion',
    'fileSize',
    'durationMs',
    'sha256',
    'ffprobeResult',
    'faststartVerified',
    'sourceStartMs',
    'sourceEndMs',
    'timelineOffsetMs',
    'timelineCheck',
    'warmedAt',
  ]);
  const measured = createLoadRecord({
    ...base,
    timeline: { timelineCheck: { method: 'x' }, timelineOffsetMs: 0 },
  });
  assert.deepEqual(
    Object.keys(measured).filter((key) => !allowed.has(key)),
    []
  );
  assert.equal(
    measured.publicUrl,
    'https://kang1027.com/classicmap/clips/media/NWWbA5H5pEs.abababababab.v2-fs720.mp4'
  );
  assert.equal(measured.sourceStartMs, 0);
  assert.equal(measured.sourceEndMs, 1_899_040);
  assert.equal(measured.timelineOffsetMs, 0);

  const unmeasured = createLoadRecord({
    ...base,
    timeline: { timelineCheck: null, timelineOffsetMs: null },
  });
  assert.equal('timelineOffsetMs' in unmeasured, false);
  assert.equal('timelineCheck' in unmeasured, false);
});

test('옛 클립 공개 주소는 초 단위 start·end 를 쓴다', () => {
  assert.equal(
    clipUrl('https://kang1027.com/classicmap/clips/', 'NWWbA5H5pEs', {
      end_ms: 1_431_000,
      start_ms: 1_367_000,
    }),
    'https://kang1027.com/classicmap/clips/NWWbA5H5pEs?end=1431&profile=v1-copy&start=1367'
  );
  assert.equal(
    clipUrl('https://x.test/c', 'NWWbA5H5pEs', { end_ms: 180_250, start_ms: 120_500 }),
    'https://x.test/c/NWWbA5H5pEs?end=180.25&profile=v1-copy&start=120.5'
  );
});

test('필수 옵션과 공개 주소를 검사한다', () => {
  const required = [
    '--manifest',
    'm',
    '--originals-dir',
    'o',
    '--out-dir',
    'd',
    '--work-dir',
    'w',
    '--bundle',
    'b',
  ];
  const options = parseArgs([
    ...required,
    '--only',
    'NWWbA5H5pEs,w2xGStX7ppU',
    '--max-bytes',
    '1000',
  ]);
  assert.deepEqual([...options.only], ['NWWbA5H5pEs', 'w2xGStX7ppU']);
  assert.equal(options.maxBytes, 1000);
  assert.equal(options.originalsDir, 'o');
  assert.equal(options.preset, 'medium');
  assert.equal(parseArgs([...required, '--preset', 'slow']).preset, 'slow');
  assert.equal(options.clone, false);
  assert.equal(parseArgs([...required, '--clone']).clone, true);
  assert.throws(() => parseArgs([...required, '--preset', 'placebo']), /preset/);
  assert.throws(() => parseArgs(required.slice(2)), /--manifest/);
  assert.throws(() => parseArgs([...required, '--public-base-url', 'http://x.test/m']), /HTTPS/);
  assert.throws(() => parseArgs([...required, '--profile', 'v2.fs']), /프로필/);
  assert.throws(() => parseArgs([...required, '--bogus']), /모르는 옵션/);
});

test('영상 목표가 하한 밑이면 한 파일로 만들지 않는다', () => {
  assert.equal(assertSingleFileKbps(1468), 1468);
  assert.throws(() => assertSingleFileKbps(449), /악장별로/);
  // 2차에서 6% 낮춘 값도 다시 본다
  assert.throws(() => assertSingleFileKbps(Math.floor(470 * 0.94)), /악장별로/);
});

test('--scale-down 이면 하한 밑 영상을 480p 로 낮추고, 그 하한도 밑이면 실패한다', () => {
  assert.deepEqual(planVideoEncode({ kbps: 900, scaleDown: true, sourceHeight: 720 }), {
    height: null,
    kbps: 900,
  });
  assert.throws(
    () => planVideoEncode({ kbps: 300, scaleDown: false, sourceHeight: 720 }),
    /악장별로/
  );
  assert.deepEqual(planVideoEncode({ kbps: 300, scaleDown: true, sourceHeight: 720 }), {
    height: 480,
    kbps: 300,
  });
  // 원본이 이미 480p 이하면 크기는 그대로
  assert.deepEqual(planVideoEncode({ kbps: 258, scaleDown: true, sourceHeight: 480 }), {
    height: null,
    kbps: 258,
  });
  assert.throws(
    () => planVideoEncode({ kbps: 149, scaleDown: true, sourceHeight: 720 }),
    /악장별로/
  );
  assert.deepEqual(
    parseArgs([
      '--manifest',
      'm',
      '--originals-dir',
      'o',
      '--out-dir',
      'd',
      '--work-dir',
      'w',
      '--bundle',
      'b',
      '--scale-down',
    ]).scaleDown,
    true
  );
});

test('번들은 storageKey·원본으로 합치고 같은 키의 데운 기록은 남긴다', () => {
  const line = (sourceId, key, extra = {}) => ({
    performanceSourceId: sourceId,
    storageKey: key,
    ...extra,
  });
  const merged = mergeBundleRecords(
    [
      line(57, 'a.mp4', { warmedAt: '2026-12-04T00:00:00Z' }),
      line(63, 'old.mp4', { warmedAt: '2026-12-04T00:00:00Z' }),
      line(58, 'b.mp4'),
    ],
    [line(63, 'new.mp4'), line(57, 'a.mp4')]
  );
  assert.deepEqual(merged, [
    line(57, 'a.mp4', { warmedAt: '2026-12-04T00:00:00Z' }),
    line(58, 'b.mp4'),
    line(63, 'new.mp4'),
  ]);
});

test('복제는 영상·소리 하나씩이고 faststart 이고 상한 안인 원본만 받는다', () => {
  const probe = { streams: [{ codec_type: 'video' }, { codec_type: 'audio' }] };
  const fast = [{ type: 'ftyp' }, { type: 'moov' }, { type: 'mdat' }];
  assert.deepEqual(cloneEligibility({ boxes: fast, fileSize: 100, maxBytes: 100, probe }), {
    ok: true,
    reasons: [],
  });

  const over = cloneEligibility({ boxes: fast, fileSize: 101, maxBytes: 100, probe });
  assert.equal(over.ok, false);
  assert.match(over.reasons.join(' '), /상한/);

  const slow = cloneEligibility({
    boxes: [{ type: 'ftyp' }, { type: 'mdat' }, { type: 'moov' }],
    fileSize: 10,
    maxBytes: 100,
    probe,
  });
  assert.match(slow.reasons.join(' '), /moov/);

  // 리먹스는 첫 영상·소리만 남기므로 다른 스트림이 있으면 복제하지 않는다
  const extra = cloneEligibility({
    boxes: fast,
    fileSize: 10,
    maxBytes: 100,
    probe: { streams: [...probe.streams, { codec_type: 'data' }] },
  });
  assert.match(extra.reasons.join(' '), /스트림/);
  const twoAudio = cloneEligibility({
    boxes: fast,
    fileSize: 10,
    maxBytes: 100,
    probe: { streams: [...probe.streams, { codec_type: 'audio' }] },
  });
  assert.equal(twoAudio.ok, false);
});

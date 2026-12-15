// 보관 원본으로 전곡 파일(`v2-fs720`)을 만든다. 맥미니에서 손으로 돌리는 오프라인 도구다.
//
// 원본마다: 리먹스+faststart → 크기 확인 → (넘으면) 영상만 2-pass 재인코딩 → moov 위치 확인 →
// 원본과 영상·소리 대조 → sha256·키 → 옛 클립과 소리 상호상관으로 시간축 어긋남 →
// 사이드카와 파일을 --out-dir 에 원자 이동 → load_media_files 입력 JSONL 한 줄.
//
// --clone 이면 원본이 이미 그대로 쓸 수 있는 꼴(영상·소리 하나씩, faststart, 상한 안, 패킷 끝까지 읽힘)일 때
// 리먹스 대신 APFS 복제(cp -c, clonefile)로 둔다. 리먹스는 패킷이 원본과 같아 결과가 사실상 같고, 복제는
// 같은 볼륨 안에서 자리를 더 차지하지 않는다. 다른 디스크로 복사·백업하면 원래 크기만큼 차지한다.
//
// 한 번에 하나씩만 만든다. 2-pass 는 nice 와 스레드 제한을 건다.

import { spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { copyFile, mkdir, open, readFile, rename, stat, unlink, writeFile } from 'node:fs/promises';
import { basename, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { MEDIA_KEY_PATTERN, mediaMetadataKey } from './media-key.mjs';

export const MEDIA_PROFILE = 'v2-fs720';
// 2-pass 는 크기 상한을 맞추려는 것이라 preset 을 바꿔도 크기·코덱·키프레임 규칙은 같다.
// slow 는 한 시간짜리 곡에 수십 분 걸려 medium 을 기본으로 둔다(같은 비트레이트에서 화질만 조금 낮음).
export const DEFAULT_X264_PRESET = 'medium';
const X264_PRESETS = new Set(['veryfast', 'faster', 'fast', 'medium', 'slow', 'slower']);
// Cloudflare 캐시는 파일당 512MB 까지다(MB 인지 MiB 인지 원문 미확인). 어느 쪽이어도 여유가 남게
// 10진 480MB 를 상한으로 둔다.
export const DEFAULT_MAX_BYTES = 480_000_000;
// 이보다 낮은 영상 비트레이트가 필요하면(약 2시간 넘음) 한 파일에 넣지 않고 악장별로 나눠야 한다.
export const MIN_VIDEO_KBPS = 450;
// --scale-down: 하한 밑이면 720p 원본을 480p 로 낮춰 한 파일에 넣는다. 2026-12 긴 영상 시험(1분 구간, 원본·720·480·360p
// 비교)에서 같은 비트레이트면 480p 가 720p 보다 덜 뭉개졌고, 이런 영상은 원본부터 300~600kbps 라 원본과 차이가 작았다.
// 480p 하한 150kbps 는 정지 화면(앨범 표지) 영상이 154kbps 로 깨끗했던 데까지만 근거가 있다.
export const SCALE_DOWN_HEIGHT = 480;
export const MIN_SCALED_VIDEO_KBPS = 150;
export const DEFAULT_PUBLIC_BASE_URL = 'https://kang1027.com/classicmap/clips/media';
export const DEFAULT_FORMAT_HASH = '4efd52176fa3';
// 적재기(load_media_files)가 파일 길이와 원본 길이를 같은 것으로 보는 오차
export const SOURCE_DURATION_TOLERANCE_MS = 2000;
// 상관 점수가 이보다 낮으면 「못 잼」. 같은 원본에서 -c copy 로 자른 클립은 1.0 이 나온다.
export const MIN_MATCH_SCORE = 0.8;
const CORRELATION_SAMPLE_RATE = 8000;
// 클립 1~11초를 잘라 미디어 파일의 예상 위치 ±5초 창에서 찾는다.
const CLIP_HEAD_START_S = 1;
const CLIP_HEAD_LENGTH_S = 10;
const SEARCH_MARGIN_S = 5;
const MAX_TIMELINE_CLIPS = 3;

// ---------- 순수 함수(단위 시험 대상) ----------

/**
 * mp4 맨 위 box 들의 이름과 위치를 읽는다. 파일을 통째로 읽지 않고 box 머리만 따라간다.
 * `readAt(offset, length)` 는 그 위치의 바이트를 돌려준다.
 */
export async function readTopLevelBoxes(readAt, fileSize) {
  const boxes = [];
  let offset = 0;
  while (offset + 8 <= fileSize) {
    const header = await readAt(offset, 16);
    let size = header.readUInt32BE(0);
    const type = header.toString('latin1', 4, 8);
    let headerSize = 8;
    if (size === 1) {
      if (header.length < 16) {
        throw new Error(`${type} box 의 64비트 크기를 읽지 못했습니다.`);
      }
      size = Number(header.readBigUInt64BE(8));
      headerSize = 16;
    } else if (size === 0) {
      size = fileSize - offset;
    }
    if (size < headerSize || offset + size > fileSize) {
      throw new Error(`mp4 box 크기가 맞지 않습니다. (${type} @${offset}, ${size})`);
    }
    boxes.push({ offset, size, type });
    offset += size;
  }
  return boxes;
}

/** moov 가 첫 mdat 보다 앞에 있으면 faststart 다. */
export function isFaststart(boxes) {
  const moov = boxes.findIndex((box) => box.type === 'moov');
  const mdat = boxes.findIndex((box) => box.type === 'mdat');
  return moov >= 0 && mdat >= 0 && moov < mdat;
}

/**
 * 원본을 리먹스 없이 복제로 둘 수 있는지 본다. 리먹스가 하는 일(영상·소리 첫 스트림만 남기고 moov 를 앞으로)
 * 이 이미 되어 있어야 한다. checkMediaSource 를 지난 probe 를 받는다.
 */
export function cloneEligibility({ probe, boxes, fileSize, maxBytes }) {
  const reasons = [];
  const streams = probe.streams ?? [];
  const videos = streams.filter((stream) => stream.codec_type === 'video');
  const audios = streams.filter((stream) => stream.codec_type === 'audio');
  if (videos.length !== 1 || audios.length !== 1 || streams.length !== 2) {
    reasons.push(
      `스트림이 영상 하나·소리 하나가 아닙니다. (${streams.map((stream) => stream.codec_type).join(',')})`
    );
  }
  if (!isFaststart(boxes)) {
    reasons.push(`moov 가 mdat 앞에 없습니다. (${boxes.map((box) => box.type).join(',')})`);
  }
  if (!(fileSize <= maxBytes)) {
    reasons.push(`크기(${fileSize}B)가 상한(${maxBytes}B)을 넘습니다.`);
  }
  return { ok: reasons.length === 0, reasons };
}

/** 크기 상한 안에 들어가는 영상 목표 비트레이트(kbps). 소리는 copy 하므로 실제 소리 비트레이트를 뺀다. */
export function targetVideoKbps({ durationMs, audioBitsPerSecond, maxBytes, safety = 0.97 }) {
  const totalBitsPerSecond = (maxBytes * 8) / (durationMs / 1000);
  return Math.floor(((totalBitsPerSecond - audioBitsPerSecond) * safety) / 1000);
}

/**
 * 2-pass 계획: 하한 이상이면 원본 크기 그대로. 하한 밑이면 scaleDown 일 때만 480p(원본이 그보다 크면)로 낮추고,
 * 그 하한도 밑이면 실패한다. height 가 null 이면 크기를 바꾸지 않는다.
 */
export function planVideoEncode({ kbps, sourceHeight, scaleDown }) {
  if (kbps >= MIN_VIDEO_KBPS) {
    return { height: null, kbps };
  }
  if (!scaleDown || !(kbps >= MIN_SCALED_VIDEO_KBPS)) {
    assertSingleFileKbps(kbps);
  }
  return { height: sourceHeight > SCALE_DOWN_HEIGHT ? SCALE_DOWN_HEIGHT : null, kbps };
}

/** 이 비트레이트로는 화질이 너무 떨어져 한 파일에 넣지 않는다(악장별로 나눌 일). */
export function assertSingleFileKbps(kbps) {
  if (!(kbps >= MIN_VIDEO_KBPS)) {
    throw new Error(
      `한 파일에 넣으려면 영상이 ${kbps}kbps 여야 합니다(하한 ${MIN_VIDEO_KBPS}). 악장별로 나눠야 합니다.`
    );
  }
  return kbps;
}

/**
 * 이번에 만든 줄을 기존 번들에 합친다. 같은 storageKey 는 새 줄로 바꾸고, 같은 원본의 다른 키(옛 판)는
 * 뺀다. 적재기가 원본마다 지금 파일 하나만 받기 때문이다. 원본 id 순으로 정렬한다.
 */
export function mergeBundleRecords(existing, built) {
  const builtSources = new Set(built.map((record) => record.performanceSourceId));
  // 같은 키는 내용이 같아 공개 주소도 같다. 이미 데운 기록은 남긴다.
  const warmedAtByKey = new Map(
    existing
      .filter((record) => record.warmedAt)
      .map((record) => [record.storageKey, record.warmedAt])
  );
  return [
    ...existing.filter((record) => !builtSources.has(record.performanceSourceId)),
    ...built.map((record) =>
      warmedAtByKey.has(record.storageKey)
        ? { ...record, warmedAt: warmedAtByKey.get(record.storageKey) }
        : record
    ),
  ].sort(
    (left, right) =>
      left.performanceSourceId - right.performanceSourceId ||
      left.storageKey.localeCompare(right.storageKey)
  );
}

export function createMediaKey(videoId, sha256, profile = MEDIA_PROFILE) {
  const key = `${videoId}.${sha256.slice(0, 12)}.${profile}.mp4`;
  if (!MEDIA_KEY_PATTERN.test(key) || !/^[a-f0-9]{64}$/.test(sha256)) {
    throw new Error(`전곡 파일 키를 만들 수 없습니다: ${key}`);
  }
  return key;
}

/** ffprobe 결과에서 DB 에 남길 칸만 고른다. 절대 경로(format.filename)는 남기지 않는다. */
export function summarizeProbe(probe) {
  const pick = (value, keys) =>
    Object.fromEntries(
      keys.filter((key) => value?.[key] !== undefined).map((key) => [key, value[key]])
    );
  return {
    format: pick(probe.format, ['format_name', 'duration', 'size', 'bit_rate', 'start_time']),
    streams: (probe.streams ?? []).map((stream) =>
      pick(stream, [
        'index',
        'codec_type',
        'codec_name',
        'profile',
        'width',
        'height',
        'pix_fmt',
        'avg_frame_rate',
        'r_frame_rate',
        'time_base',
        'start_time',
        'duration',
        'nb_frames',
        'bit_rate',
        'sample_rate',
        'channels',
      ])
    ),
  };
}

function streamOf(probe, type) {
  return (probe.streams ?? []).find((stream) => stream.codec_type === type);
}

/** 원본이 v2-fs720 으로 만들 수 있는 것인지 본다: h264 720p 이하 + aac. */
export function checkMediaSource(probe) {
  const video = streamOf(probe, 'video');
  const audio = streamOf(probe, 'audio');
  if (!video || video.codec_name !== 'h264') {
    throw new Error(`원본 영상이 h264 가 아닙니다. (${video?.codec_name ?? '없음'})`);
  }
  if (!Number.isInteger(video.height) || video.height > 720) {
    throw new Error(`원본 영상 높이가 720 을 넘습니다. (${video.height})`);
  }
  if (!audio || audio.codec_name !== 'aac') {
    throw new Error(`원본 소리가 aac 가 아닙니다. (${audio?.codec_name ?? '없음'})`);
  }
  const durationMs = Math.round(Number(probe.format?.duration) * 1000);
  if (!Number.isFinite(durationMs) || durationMs <= 0) {
    throw new Error('원본 길이를 읽지 못했습니다.');
  }
  return { audio, durationMs, video };
}

function frameDurationMs(stream) {
  const [num, den] = String(stream.avg_frame_rate ?? '')
    .split('/')
    .map(Number);
  return num > 0 && den > 0 ? (1000 * den) / num : 50;
}

/**
 * 만든 파일이 원본과 같은 시간축인지 영상·소리 스트림을 대조한다. 재인코딩한 영상은 바이트가 달라
 * 소리 상관만으로는 영상 어긋남을 못 본다.
 */
export function compareStreams(sourceProbe, outputProbe, { reencoded, scaledHeight = null }) {
  const problems = [];
  const source = { audio: streamOf(sourceProbe, 'audio'), video: streamOf(sourceProbe, 'video') };
  const output = { audio: streamOf(outputProbe, 'audio'), video: streamOf(outputProbe, 'video') };
  if (!output.video || !output.audio) {
    return { ok: false, problems: ['만든 파일에 영상이나 소리가 없습니다.'] };
  }
  const frameMs = frameDurationMs(source.video);
  const ms = (value) => Number(value) * 1000;
  for (const kind of ['video', 'audio']) {
    const startGap = Math.abs(ms(output[kind].start_time ?? 0) - ms(source[kind].start_time ?? 0));
    if (startGap > frameMs) {
      problems.push(`${kind} 시작 시각이 ${Math.round(startGap)}ms 다릅니다.`);
    }
    const durationGap = Math.abs(ms(output[kind].duration) - ms(source[kind].duration));
    if (!(durationGap <= frameMs * 2)) {
      problems.push(`${kind} 길이가 ${Math.round(durationGap)}ms 다릅니다.`);
    }
  }
  if (scaledHeight) {
    // 낮춘 파일: 높이는 목표대로, 너비는 원본 비율을 짝수로 맞춘 값(±2)
    const width = (source.video.width * scaledHeight) / source.video.height;
    if (output.video.height !== scaledHeight || Math.abs(output.video.width - width) > 2) {
      problems.push(
        `낮춘 화면 크기가 다릅니다. (${source.video.width}x${source.video.height} → ${output.video.width}x${output.video.height}, 목표 높이 ${scaledHeight})`
      );
    }
  } else if (
    output.video.width !== source.video.width ||
    output.video.height !== source.video.height
  ) {
    problems.push(
      `화면 크기가 다릅니다. (${source.video.width}x${source.video.height} → ${output.video.width}x${output.video.height})`
    );
  }
  const sourceFrames = Number(source.video.nb_frames);
  const outputFrames = Number(output.video.nb_frames);
  if (sourceFrames > 0 && outputFrames > 0 && Math.abs(sourceFrames - outputFrames) > 1) {
    problems.push(`영상 프레임 수가 다릅니다. (${sourceFrames} → ${outputFrames})`);
  }
  if (output.audio.codec_name !== source.audio.codec_name) {
    problems.push('소리 코덱이 바뀌었습니다.');
  }
  if (!reencoded && output.video.codec_name !== source.video.codec_name) {
    problems.push('리먹스인데 영상 코덱이 바뀌었습니다.');
  }
  return {
    frameMs: Math.round(frameMs * 1000) / 1000,
    ok: problems.length === 0,
    problems,
    videoFrames: { output: outputFrames || null, source: sourceFrames || null },
  };
}

// 반복형 radix-2 FFT. re·im 을 제자리에서 바꾼다. 길이는 2의 거듭제곱이다.
function fft(re, im, inverse) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i += 1) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) {
      j ^= bit;
    }
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let length = 2; length <= n; length <<= 1) {
    const angle = ((inverse ? 2 : -2) * Math.PI) / length;
    const wRe = Math.cos(angle);
    const wIm = Math.sin(angle);
    for (let start = 0; start < n; start += length) {
      let curRe = 1;
      let curIm = 0;
      for (let k = 0; k < length / 2; k += 1) {
        const a = start + k;
        const b = a + length / 2;
        const tRe = re[b] * curRe - im[b] * curIm;
        const tIm = re[b] * curIm + im[b] * curRe;
        re[b] = re[a] - tRe;
        im[b] = im[a] - tIm;
        re[a] += tRe;
        im[a] += tIm;
        const nextRe = curRe * wRe - curIm * wIm;
        curIm = curRe * wIm + curIm * wRe;
        curRe = nextRe;
      }
    }
  }
  if (inverse) {
    for (let i = 0; i < n; i += 1) {
      re[i] /= n;
      im[i] /= n;
    }
  }
}

function centered(samples) {
  let sum = 0;
  for (const value of samples) {
    sum += value;
  }
  const mean = samples.length > 0 ? sum / samples.length : 0;
  return Float64Array.from(samples, (value) => value - mean);
}

/**
 * `haystack` 안에서 `needle` 이 시작하는 표본 위치와 정규화 상관 점수(-1~1)를 찾는다.
 * 프로토타입(proto/py/clip_offset.py)의 fftconvolve 방식과 같다.
 */
export function bestLag(haystack, needle) {
  const a = centered(haystack);
  const b = centered(needle);
  const lags = a.length - b.length + 1;
  if (b.length === 0 || lags <= 0) {
    throw new Error('상관을 잴 창이 클립보다 짧습니다.');
  }
  let size = 1;
  while (size < a.length + b.length) {
    size <<= 1;
  }
  const aRe = new Float64Array(size);
  const aIm = new Float64Array(size);
  const bRe = new Float64Array(size);
  const bIm = new Float64Array(size);
  aRe.set(a);
  bRe.set(b);
  fft(aRe, aIm, false);
  fft(bRe, bIm, false);
  // a ⋆ b = IFFT(A · conj(B))
  for (let i = 0; i < size; i += 1) {
    const re = aRe[i] * bRe[i] + aIm[i] * bIm[i];
    const im = aIm[i] * bRe[i] - aRe[i] * bIm[i];
    aRe[i] = re;
    aIm[i] = im;
  }
  fft(aRe, aIm, true);

  let needleEnergy = 0;
  for (const value of b) {
    needleEnergy += value * value;
  }
  const prefix = new Float64Array(a.length + 1);
  for (let i = 0; i < a.length; i += 1) {
    prefix[i + 1] = prefix[i] + a[i] * a[i];
  }
  let best = { lag: 0, score: Number.NEGATIVE_INFINITY };
  for (let lag = 0; lag < lags; lag += 1) {
    const windowEnergy = prefix[lag + b.length] - prefix[lag];
    const score = aRe[lag] / Math.sqrt(windowEnergy * needleEnergy + 1e-9);
    if (score > best.score) {
      best = { lag, score };
    }
  }
  return best;
}

/** 클립별 측정에서 공개 판정에 쓸 하나를 고른다. 맞은 것 가운데 가장 크게 어긋난 값이다. */
export function summarizeTimeline(measurements, minScore = MIN_MATCH_SCORE) {
  const matched = measurements.filter(
    (row) => Number.isFinite(row.offsetMs) && row.score >= minScore
  );
  if (matched.length === 0) {
    return { timelineCheck: null, timelineOffsetMs: null };
  }
  const worst = matched.reduce((left, right) =>
    Math.abs(right.offsetMs) > Math.abs(left.offsetMs) ? right : left
  );
  return {
    timelineCheck: {
      clipAssetIds: matched.map((row) => row.clipAssetId),
      method: `ffmpeg-xcorr-${CORRELATION_SAMPLE_RATE}hz`,
      offsetsMs: matched.map((row) => row.offsetMs),
      scores: matched.map((row) => Math.round(row.score * 1000) / 1000),
    },
    timelineOffsetMs: worst.offsetMs,
  };
}

/** load_media_files 입력 한 줄. 적재기가 모르는 칸을 거부하므로(deny_unknown_fields) 칸을 더하지 않는다. */
export function createLoadRecord({
  durationMs,
  faststartVerified,
  fileSize,
  probe,
  profile = MEDIA_PROFILE,
  publicBaseUrl,
  sha256,
  sourceId,
  storageKey,
  timeline,
  videoId,
}) {
  return {
    durationMs,
    encodingProfileVersion: profile,
    faststartVerified,
    ffprobeResult: probe,
    fileSize,
    performanceSourceId: sourceId,
    publicUrl: `${publicBaseUrl.replace(/\/+$/, '')}/${storageKey}`,
    sha256,
    sourceEndMs: durationMs,
    sourceStartMs: 0,
    storageKey,
    videoId,
    ...(timeline.timelineOffsetMs === null
      ? {}
      : { timelineCheck: timeline.timelineCheck, timelineOffsetMs: timeline.timelineOffsetMs }),
  };
}

export function clipUrl(clipBaseUrl, videoId, clip) {
  const base = clipBaseUrl.replace(/\/+$/, '');
  return `${base}/${videoId}?end=${clip.end_ms / 1000}&profile=v1-copy&start=${clip.start_ms / 1000}`;
}

export function parseArgs(argv) {
  const options = {
    clipBaseUrl: null,
    clipsDir: null,
    clone: false,
    forceReencode: false,
    scaleDown: false,
    formatHash: DEFAULT_FORMAT_HASH,
    maxBytes: DEFAULT_MAX_BYTES,
    nice: 10,
    only: null,
    preset: DEFAULT_X264_PRESET,
    profile: MEDIA_PROFILE,
    publicBaseUrl: DEFAULT_PUBLIC_BASE_URL,
    threads: 4,
  };
  const valueAfter = (index, name) => {
    const value = argv[index + 1];
    if (value === undefined || value.startsWith('--')) {
      throw new Error(`${name} 값이 없습니다.`);
    }
    return value;
  };
  const positiveInt = (raw, name) => {
    const value = Number(raw);
    if (!Number.isInteger(value) || value <= 0) {
      throw new Error(`${name} 는 양의 정수여야 합니다: ${raw}`);
    }
    return value;
  };
  for (let index = 0; index < argv.length; index += 1) {
    const name = argv[index];
    switch (name) {
      case '--manifest':
      case '--originals-dir':
      case '--clips-dir':
      case '--out-dir':
      case '--work-dir':
      case '--bundle':
      case '--report':
      case '--public-base-url':
      case '--clip-base-url':
      case '--format-hash':
      case '--preset':
      case '--profile': {
        const key = name.slice(2).replace(/-([a-z])/g, (_, letter) => letter.toUpperCase());
        options[key] = valueAfter(index, name);
        index += 1;
        break;
      }
      case '--only':
        options.only = new Set(valueAfter(index, name).split(',').filter(Boolean));
        index += 1;
        break;
      case '--max-bytes':
        options.maxBytes = positiveInt(valueAfter(index, name), name);
        index += 1;
        break;
      case '--threads':
        options.threads = positiveInt(valueAfter(index, name), name);
        index += 1;
        break;
      case '--nice':
        options.nice = Number(valueAfter(index, name));
        index += 1;
        break;
      case '--force-reencode':
        options.forceReencode = true;
        break;
      case '--clone':
        options.clone = true;
        break;
      case '--scale-down':
        options.scaleDown = true;
        break;
      default:
        throw new Error(`모르는 옵션입니다: ${name}`);
    }
  }
  for (const required of ['manifest', 'originalsDir', 'outDir', 'workDir', 'bundle']) {
    if (!options[required]) {
      throw new Error(
        `--${required.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)} 가 필요합니다.`
      );
    }
  }
  if (!X264_PRESETS.has(options.preset)) {
    throw new Error(`x264 preset 이 올바르지 않습니다: ${options.preset}`);
  }
  if (!/^v[0-9a-z-]+$/.test(options.profile)) {
    throw new Error(`프로필 이름이 올바르지 않습니다: ${options.profile}`);
  }
  if (!/^[0-9a-f]{12}$/.test(options.formatHash)) {
    throw new Error(`포맷 해시가 올바르지 않습니다: ${options.formatHash}`);
  }
  const base = new URL(options.publicBaseUrl);
  if (base.protocol !== 'https:' || base.search || base.hash) {
    throw new Error('--public-base-url 은 쿼리 없는 HTTPS 주소여야 합니다.');
  }
  return options;
}

// ---------- 실행 ----------

function run(command, args, { niceLevel = 0, binaryOutput = false } = {}) {
  const [binary, finalArgs] =
    niceLevel > 0 ? ['nice', ['-n', String(niceLevel), command, ...args]] : [command, args];
  return new Promise((resolvePromise, rejectPromise) => {
    const child = spawn(binary, finalArgs);
    const chunks = [];
    let stderr = '';
    child.stdout.on('data', (chunk) => chunks.push(chunk));
    child.stderr.on('data', (chunk) => {
      stderr = `${stderr}${chunk}`.slice(-4000);
    });
    child.on('error', rejectPromise);
    child.on('close', (code) => {
      if (code === 0) {
        const output = Buffer.concat(chunks);
        resolvePromise(binaryOutput ? output : output.toString('utf8'));
        return;
      }
      rejectPromise(
        new Error(
          `${command} 종료 코드 ${code}: ${stderr.trim().split('\n').slice(-3).join(' / ')}`
        )
      );
    });
  });
}

async function ffprobe(path) {
  return JSON.parse(
    await run('ffprobe', [
      '-v',
      'error',
      '-print_format',
      'json',
      '-show_format',
      '-show_streams',
      path,
    ])
  );
}

async function sha256File(path) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(path)) {
    hash.update(chunk);
  }
  return hash.digest('hex');
}

async function readBoxes(path) {
  const handle = await open(path, 'r');
  try {
    const { size } = await handle.stat();
    return await readTopLevelBoxes(async (offset, length) => {
      const buffer = Buffer.alloc(Math.min(length, size - offset));
      await handle.read(buffer, 0, buffer.length, offset);
      return buffer;
    }, size);
  } finally {
    await handle.close();
  }
}

async function remux(sourcePath, outputPath) {
  await run('ffmpeg', [
    '-hide_banner',
    '-v',
    'error',
    '-y',
    '-i',
    sourcePath,
    '-map',
    '0:v:0',
    '-map',
    '0:a:0',
    '-c',
    'copy',
    '-movflags',
    '+faststart',
    outputPath,
  ]);
}

// ffprobe 는 앞에 moov 가 있는 잘린 mp4 도 멀쩡하다고 본다. 패킷을 끝까지 읽어 오류가 없는지 본다
// (오류가 있어도 ffmpeg 종료 코드는 0 이라 stderr 로 가린다). 오류가 없으면 null.
async function packetReadErrors(path) {
  const output = await new Promise((resolvePromise, rejectPromise) => {
    const child = spawn('ffmpeg', [
      '-nostdin',
      '-hide_banner',
      '-v',
      'error',
      '-i',
      path,
      '-map',
      '0',
      '-c',
      'copy',
      '-f',
      'null',
      '-',
    ]);
    let stderr = '';
    child.stderr.on('data', (chunk) => {
      stderr = `${stderr}${chunk}`.slice(-4000);
    });
    child.stdout.resume();
    child.on('error', rejectPromise);
    child.on('close', (code) => resolvePromise({ code, stderr: stderr.trim() }));
  });
  const tail = output.stderr.split('\n').slice(-3).join(' / ');
  if (output.code !== 0) {
    return `ffmpeg 종료 코드 ${output.code}: ${tail}`;
  }
  return output.stderr ? tail : null;
}

// APFS clonefile(2). node 의 COPYFILE_FICLONE_FORCE 는 macOS 에서 ENOSYS 라 macOS cp -c 를 쓴다.
// 볼륨이 달라 복제를 못 하면 cp 가 일반 복사로 넘어가니 작업 폴더는 원본과 같은 볼륨에 둔다.
async function cloneFile(sourcePath, outputPath) {
  if (process.platform !== 'darwin') {
    throw Object.assign(new Error('APFS 복제는 macOS 에서만 합니다.'), { code: 'ENOTSUP' });
  }
  await run('cp', ['-c', sourcePath, outputPath]);
}

// 영상만 2-pass 로 다시 인코딩한다. 소리는 copy, 크기·프레임 시각은 그대로(passthrough) 둔다.
async function reencodeTwoPass(
  sourcePath,
  outputPath,
  { kbps, keyframeFrames, niceLevel, passLog, preset, scaleHeight = null, threads }
) {
  const common = [
    ...(scaleHeight ? ['-vf', `scale=-2:${scaleHeight}`] : []),
    '-c:v',
    'libx264',
    '-preset',
    preset,
    '-profile:v',
    'high',
    '-pix_fmt',
    'yuv420p',
    '-b:v',
    `${kbps}k`,
    '-maxrate',
    `${Math.round(kbps * 2)}k`,
    '-bufsize',
    `${Math.round(kbps * 4)}k`,
    '-g',
    String(keyframeFrames),
    '-fps_mode',
    'passthrough',
    '-threads',
    String(threads),
    '-passlogfile',
    passLog,
  ];
  await run(
    'ffmpeg',
    [
      '-hide_banner',
      '-v',
      'error',
      '-y',
      '-i',
      sourcePath,
      '-map',
      '0:v:0',
      ...common,
      '-pass',
      '1',
      '-an',
      '-f',
      'null',
      '-',
    ],
    { niceLevel }
  );
  await run(
    'ffmpeg',
    [
      '-hide_banner',
      '-v',
      'error',
      '-y',
      '-i',
      sourcePath,
      '-map',
      '0:v:0',
      '-map',
      '0:a:0',
      ...common,
      '-pass',
      '2',
      '-c:a',
      'copy',
      '-movflags',
      '+faststart',
      outputPath,
    ],
    { niceLevel }
  );
}

async function decodeAudio(input, { seekS = null, lengthS }) {
  const args = ['-hide_banner', '-v', 'error'];
  if (seekS !== null) {
    args.push('-ss', seekS.toFixed(3));
  }
  args.push(
    '-i',
    input,
    '-t',
    String(lengthS),
    '-vn',
    '-ac',
    '1',
    '-ar',
    String(CORRELATION_SAMPLE_RATE),
    '-f',
    'f32le',
    '-'
  );
  const buffer = await run('ffmpeg', args, { binaryOutput: true });
  return new Float32Array(buffer.buffer, buffer.byteOffset, Math.floor(buffer.length / 4));
}

async function fileExists(path) {
  try {
    await stat(path);
    return true;
  } catch {
    return false;
  }
}

async function measureClipOffset(mediaPath, clipInput, clip) {
  // 클립은 ffmpeg CLI 로 읽는다(편집 목록 적용, 플레이어와 같은 쪽). 클립 1~11초를 쓴다.
  const fullClip = await decodeAudio(clipInput, {
    lengthS: CLIP_HEAD_START_S + CLIP_HEAD_LENGTH_S,
  });
  const head = fullClip.subarray(CLIP_HEAD_START_S * CORRELATION_SAMPLE_RATE);
  if (head.length < CLIP_HEAD_LENGTH_S * CORRELATION_SAMPLE_RATE * 0.9) {
    throw new Error('클립이 너무 짧습니다.');
  }
  const expectedS = clip.start_ms / 1000 + CLIP_HEAD_START_S;
  const windowStartS = Math.max(0, expectedS - SEARCH_MARGIN_S);
  const window = await decodeAudio(mediaPath, {
    lengthS: expectedS - windowStartS + CLIP_HEAD_LENGTH_S + SEARCH_MARGIN_S,
    seekS: windowStartS,
  });
  const { lag, score } = bestLag(window, head);
  const clipZeroMs = (windowStartS + lag / CORRELATION_SAMPLE_RATE - CLIP_HEAD_START_S) * 1000;
  return { offsetMs: Math.round(clipZeroMs - clip.start_ms), score };
}

async function measureTimeline(mediaPath, entry, options, log) {
  const measurements = [];
  for (const clip of (entry.clips ?? []).slice(0, MAX_TIMELINE_CLIPS)) {
    const localPath = options.clipsDir ? join(options.clipsDir, clip.key) : null;
    let input = null;
    if (localPath && (await fileExists(localPath))) {
      input = localPath;
    } else if (options.clipBaseUrl) {
      input = clipUrl(options.clipBaseUrl, entry.vid, clip);
    }
    if (!input) {
      measurements.push({ clipAssetId: clip.clip_id, error: '클립 파일 없음' });
      continue;
    }
    try {
      const result = await measureClipOffset(mediaPath, input, clip);
      measurements.push({ clipAssetId: clip.clip_id, ...result });
      log(`  클립 ${clip.clip_id}: 어긋남 ${result.offsetMs}ms, 점수 ${result.score.toFixed(3)}`);
    } catch (error) {
      measurements.push({ clipAssetId: clip.clip_id, error: error.message });
      log(`  클립 ${clip.clip_id}: 못 잼 (${error.message})`);
    }
  }
  return measurements;
}

async function moveInto(fromPath, toPath) {
  // 다른 디스크면 rename 이 안 된다. 같은 폴더의 임시 이름으로 복사한 뒤 rename 해서 반쯤 쓴 파일이
  // 최종 키로 보이지 않게 한다. 임시 이름은 키 정규식에 맞지 않는다.
  const tempPath = `${toPath}.${process.pid}.${randomUUID()}.tmp`;
  try {
    await rename(fromPath, tempPath);
  } catch (error) {
    if (error?.code !== 'EXDEV') {
      throw error;
    }
    await copyFile(fromPath, tempPath);
    await unlink(fromPath);
  }
  await rename(tempPath, toPath);
}

async function writeJsonAtomic(path, value) {
  const tempPath = `${path}.${process.pid}.${randomUUID()}.tmp`;
  await writeFile(tempPath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
  await rename(tempPath, path);
}

async function ffmpegVersion() {
  return (await run('ffmpeg', ['-hide_banner', '-version'])).split('\n')[0];
}

async function buildOne(entry, options, log) {
  const startedAt = Date.now();
  const videoId = entry.vid;
  const sourcePath = join(options.originalsDir, `${videoId}-${options.formatHash}.mp4`);
  if (!(await fileExists(sourcePath))) {
    throw new Error(`보관 원본이 없습니다: ${basename(sourcePath)}`);
  }
  const sourceStat = await stat(sourcePath);
  const sourceProbe = await ffprobe(sourcePath);
  const source = checkMediaSource(sourceProbe);
  if (
    Number.isFinite(entry.source_duration_ms) &&
    Math.abs(source.durationMs - entry.source_duration_ms) > SOURCE_DURATION_TOLERANCE_MS
  ) {
    throw new Error(
      `원본 길이(${source.durationMs}ms)가 DB 원본 길이(${entry.source_duration_ms}ms)와 ${SOURCE_DURATION_TOLERANCE_MS}ms 넘게 다릅니다.`
    );
  }
  log(
    `${videoId}: 원본 ${(sourceStat.size / 1e6).toFixed(1)}MB, ${(source.durationMs / 1000).toFixed(1)}초`
  );
  const sourceSha256 = await sha256File(sourcePath);

  const workId = `${videoId}.${process.pid}.${randomUUID().slice(0, 8)}`;
  const remuxPath = join(options.workDir, `${workId}.remux.mp4`);
  const clonePath = join(options.workDir, `${workId}.clone.mp4`);
  const encodedPath = join(options.workDir, `${workId}.x264.mp4`);
  const passLog = join(options.workDir, `${workId}.passlog`);
  const cleanup = async () => {
    for (const path of [
      remuxPath,
      clonePath,
      encodedPath,
      `${passLog}-0.log`,
      `${passLog}-0.log.mbtree`,
    ]) {
      await unlink(path).catch(() => undefined);
    }
  };

  try {
    let outputPath = null;
    let method = null;
    let encoding = null;
    let scaledHeight = null;
    let cloneSkipped = null;
    if (options.clone && !options.forceReencode) {
      const eligibility = cloneEligibility({
        boxes: await readBoxes(sourcePath),
        fileSize: sourceStat.size,
        maxBytes: options.maxBytes,
        probe: sourceProbe,
      });
      if (eligibility.ok) {
        const readError = await packetReadErrors(sourcePath);
        if (readError) {
          throw new Error(`원본 패킷을 끝까지 읽지 못했습니다: ${readError}`);
        }
        try {
          await cloneFile(sourcePath, clonePath);
          outputPath = clonePath;
          method = 'clone';
          log(`  복제 ${(sourceStat.size / 1e6).toFixed(1)}MB`);
        } catch (error) {
          cloneSkipped = [`복제 실패: ${error.code ?? error.message}`];
        }
      } else {
        cloneSkipped = eligibility.reasons;
      }
      if (cloneSkipped) {
        log(`  복제 안 함: ${cloneSkipped.join(' ')}`);
      }
    }
    if (!outputPath) {
      await remux(sourcePath, remuxPath);
      outputPath = remuxPath;
      method = 'remux';
      log(`  리먹스 ${((await stat(remuxPath)).size / 1e6).toFixed(1)}MB`);
    }
    const builtSize = (await stat(outputPath)).size;

    if (builtSize > options.maxBytes || options.forceReencode) {
      const audioBitsPerSecond = Number(source.audio.bit_rate) || 128_000;
      const fps = 1000 / frameDurationMs(source.video);
      const keyframeFrames = Math.max(1, Math.round(fps * 4));
      let kbps = targetVideoKbps({
        audioBitsPerSecond,
        durationMs: source.durationMs,
        maxBytes: options.maxBytes,
      });
      for (let attempt = 1; attempt <= 2; attempt += 1) {
        // 2차는 목표를 낮추므로 하한을 다시 본다.
        const plan = planVideoEncode({
          kbps,
          scaleDown: options.scaleDown,
          sourceHeight: source.video.height,
        });
        scaledHeight = plan.height;
        const encodeStartedAt = Date.now();
        log(
          `  2-pass ${attempt}차: 영상 ${kbps}kbps${scaledHeight ? `, ${scaledHeight}p 로 낮춤` : ''}, 키프레임 ${keyframeFrames}프레임마다`
        );
        await reencodeTwoPass(sourcePath, encodedPath, {
          kbps,
          keyframeFrames,
          niceLevel: options.nice,
          passLog,
          preset: options.preset,
          scaleHeight: scaledHeight,
          threads: options.threads,
        });
        const encodedSize = (await stat(encodedPath)).size;
        encoding = {
          attempt,
          audioBitsPerSecond,
          elapsedSeconds: Math.round((Date.now() - encodeStartedAt) / 1000),
          keyframeFrames,
          preset: options.preset,
          scaledHeight,
          threads: options.threads,
          videoKbps: kbps,
        };
        log(`  2-pass 결과 ${(encodedSize / 1e6).toFixed(1)}MB, ${encoding.elapsedSeconds}초`);
        if (encodedSize <= options.maxBytes) {
          break;
        }
        if (attempt === 2) {
          throw new Error(`2-pass 결과(${encodedSize}B)가 상한(${options.maxBytes}B)을 넘습니다.`);
        }
        kbps = Math.floor(kbps * 0.94);
      }
      outputPath = encodedPath;
      method = 'x264-2pass';
    }

    const outputSize = (await stat(outputPath)).size;
    if (outputSize > options.maxBytes) {
      throw new Error(`파일(${outputSize}B)이 상한(${options.maxBytes}B)을 넘습니다.`);
    }
    const boxes = await readBoxes(outputPath);
    const faststart = isFaststart(boxes);
    if (!faststart) {
      throw new Error(`moov 가 mdat 앞에 없습니다. (${boxes.map((box) => box.type).join(',')})`);
    }
    const outputProbe = await ffprobe(outputPath);
    const streamCheck = compareStreams(sourceProbe, outputProbe, {
      reencoded: method === 'x264-2pass',
      scaledHeight,
    });
    if (!streamCheck.ok) {
      throw new Error(`원본과 시간축이 다릅니다: ${streamCheck.problems.join(' ')}`);
    }
    const durationMs = Math.round(Number(outputProbe.format.duration) * 1000);
    if (
      Number.isFinite(entry.source_duration_ms) &&
      Math.abs(durationMs - entry.source_duration_ms) > SOURCE_DURATION_TOLERANCE_MS
    ) {
      throw new Error(
        `파일 길이(${durationMs}ms)가 DB 원본 길이(${entry.source_duration_ms}ms)와 다릅니다.`
      );
    }
    const sha256 = await sha256File(outputPath);
    const storageKey = createMediaKey(videoId, sha256, options.profile);

    const measurements = await measureTimeline(outputPath, entry, options, log);
    const timeline = summarizeTimeline(measurements);
    const probe = summarizeProbe(outputProbe);
    const loadRecord = createLoadRecord({
      durationMs,
      faststartVerified: faststart,
      fileSize: outputSize,
      probe,
      profile: options.profile,
      publicBaseUrl: options.publicBaseUrl,
      sha256,
      sourceId: entry.source_id,
      storageKey,
      timeline,
      videoId,
    });

    const metadata = {
      boxOrder: boxes.map((box) => box.type),
      builtAt: new Date().toISOString(),
      ...(cloneSkipped ? { cloneSkipped } : {}),
      durationMs,
      encoding,
      encodingProfileVersion: options.profile,
      ffmpeg: await ffmpegVersion(),
      fileSize: outputSize,
      loadRecord,
      metadataVersion: 1,
      method,
      performanceSourceId: entry.source_id,
      sha256,
      source: {
        durationMs: source.durationMs,
        fileName: basename(sourcePath),
        fileSize: sourceStat.size,
        sha256: sourceSha256,
      },
      storageKey,
      streamCheck,
      timelineMeasurements: measurements,
      videoId,
    };

    // 사이드카를 먼저 두고 파일을 마지막에 최종 키로 옮긴다. 클리퍼는 둘 다 있고 크기가 맞을 때만 내준다.
    const finalPath = join(options.outDir, storageKey);
    if (await fileExists(finalPath)) {
      log(`  이미 있음: ${storageKey}`);
    } else {
      await writeJsonAtomic(join(options.outDir, mediaMetadataKey(storageKey)), metadata);
      await moveInto(outputPath, finalPath);
    }
    log(
      `  완료 ${storageKey} ${(outputSize / 1e6).toFixed(1)}MB ${method} 어긋남 ${timeline.timelineOffsetMs ?? '못 잼'}`
    );
    return {
      elapsedSeconds: Math.round((Date.now() - startedAt) / 1000),
      loadRecord,
      method,
      status: 'built',
      storageKey,
      timelineMeasurements: measurements,
      videoId,
    };
  } finally {
    await cleanup();
  }
}

async function main(argv) {
  const options = parseArgs(argv);
  for (const key of [
    'manifest',
    'originalsDir',
    'outDir',
    'workDir',
    'bundle',
    'report',
    'clipsDir',
  ]) {
    if (options[key]) {
      options[key] = resolve(options[key]);
    }
  }
  await mkdir(options.outDir, { recursive: true });
  await mkdir(options.workDir, { recursive: true });
  const manifest = (await readFile(options.manifest, 'utf8'))
    .split('\n')
    .filter((line) => line.trim())
    .map((line) => JSON.parse(line))
    .filter((entry) => !options.only || options.only.has(entry.vid));
  if (options.only) {
    const found = new Set(manifest.map((entry) => entry.vid));
    const missing = [...options.only].filter((vid) => !found.has(vid));
    if (missing.length > 0) {
      throw new Error(`매니페스트에 없는 영상입니다: ${missing.join(',')}`);
    }
  }

  const log = (line) => console.info(line);
  const results = [];
  for (const entry of manifest) {
    try {
      results.push(await buildOne(entry, options, log));
    } catch (error) {
      log(`${entry.vid}: 실패 — ${error.message}`);
      results.push({ error: error.message, status: 'failed', videoId: entry.vid });
    }
  }

  const records = results
    .filter((result) => result.status === 'built')
    .map((result) => result.loadRecord);
  // --only 로 몇 개만 다시 돌려도 앞서 만든 줄은 남긴다.
  let existing = [];
  try {
    existing = (await readFile(options.bundle, 'utf8'))
      .split('\n')
      .filter((line) => line.trim())
      .map((line) => JSON.parse(line));
  } catch (error) {
    if (error?.code !== 'ENOENT') {
      throw error;
    }
  }
  const merged = mergeBundleRecords(existing, records);
  const bundleTemp = `${options.bundle}.${process.pid}.tmp`;
  await writeFile(
    bundleTemp,
    merged.map((record) => `${JSON.stringify(record)}\n`).join(''),
    'utf8'
  );
  await rename(bundleTemp, options.bundle);

  const report = {
    counts: {
      built: records.length,
      bundleLines: merged.length,
      failed: results.filter((result) => result.status === 'failed').length,
      timelineUnchecked: records.filter((record) => record.timelineOffsetMs === undefined).length,
    },
    finishedAt: new Date().toISOString(),
    maxBytes: options.maxBytes,
    profile: options.profile,
    results: results.map(({ loadRecord, ...rest }) => ({
      ...rest,
      ...(loadRecord
        ? {
            durationMs: loadRecord.durationMs,
            fileSize: loadRecord.fileSize,
            timelineOffsetMs: loadRecord.timelineOffsetMs ?? null,
          }
        : {}),
    })),
  };
  if (options.report) {
    await writeJsonAtomic(options.report, report);
  }
  log(JSON.stringify(report.counts));
  return report.counts.failed === 0 ? 0 : 1;
}

const currentFile = pathToFileURL(fileURLToPath(import.meta.url)).href;
const entryFile = process.argv[1] ? pathToFileURL(resolve(process.argv[1])).href : '';
if (currentFile === entryFile) {
  main(process.argv.slice(2))
    .then((code) => {
      process.exitCode = code;
    })
    .catch((error) => {
      console.error(error instanceof Error ? error.message : error);
      process.exitCode = 2;
    });
}

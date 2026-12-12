import { spawn } from 'node:child_process';
import { createHash, randomUUID, timingSafeEqual } from 'node:crypto';
import { createReadStream } from 'node:fs';
import {
  access,
  copyFile,
  mkdir,
  readdir,
  readFile,
  rename,
  stat,
  unlink,
  writeFile,
} from 'node:fs/promises';
import { createServer } from 'node:http';
import { basename, dirname, join, resolve } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { MEDIA_KEY_PATTERN, mediaMetadataKey } from './media-key.mjs';

export { MEDIA_KEY_PATTERN, mediaMetadataKey };

export const DEFAULT_ENCODING_PROFILE_VERSION = 'v1-copy';
export const MAX_CLIP_SECONDS = 600;

const SUPPORTED_ENCODING_PROFILES = new Set([DEFAULT_ENCODING_PROFILE_VERSION]);
const cacheDirectory = process.env.CLIP_CACHE_DIR ?? '/var/cache/classicmap-video-clips';
const invidiousApiBase = process.env.INVIDIOUS_API_BASE ?? 'http://127.0.0.1:3100';
// YouTube 가 익명 요청을 봇으로 막으면서 invidious 의 PO token 검증이 통과하지 못한다.
// yt-dlp 는 로그인 쿠키로 같은 관문을 지나므로 기본 경로로 둔다.
// CLIP_SOURCE_RESOLVER=invidious 로 되돌릴 수 있다.
const sourceResolver = process.env.CLIP_SOURCE_RESOLVER ?? 'ytdlp';
const ytdlpBinary = process.env.YTDLP_BIN ?? 'yt-dlp';
const configuredCookiesPath = process.env.YTDLP_COOKIES?.trim() ?? '';
// yt-dlp 는 실행을 마치면 쿠키 파일을 갱신하려 한다. 쿠키는 Secret 으로 들어와
// 읽기 전용으로 붙으므로, 시작할 때 쓸 수 있는 곳으로 옮겨 두고 그 사본을 넘긴다.
const ytdlpCookiesPath = configuredCookiesPath
  ? join(process.env.CLIP_RUNTIME_DIR ?? '/tmp', 'yt-cookies.txt')
  : '';
// 소리는 AAC(mp4a)만 고른다. m4a 라도 5.1 E-AC-3(ec-3)가 먼저 잡히면 크롬·안드로이드에서 소리가
// 안 난다(2026-12-12 비창 도브간 j9Npcf6prWU).
const ytdlpFormat =
  process.env.YTDLP_FORMAT ??
  'bestvideo[ext=mp4][vcodec^=avc1][height<=720]+bestaudio[ext=m4a][acodec^=mp4a]/best[ext=mp4][vcodec^=avc1][acodec^=mp4a]/best[ext=mp4]';
// 보관본 이름의 포맷 해시를 고정한다. 비우면 YTDLP_FORMAT 의 해시를 쓴다. YTDLP_FORMAT 을 바꿔도
// 이미 보관한 원본(4efd52176fa3)을 그대로 찾게 운영은 이 값을 둔다.
const sourceArchiveKey = parseSourceArchiveKey(process.env.CLIP_SOURCE_ARCHIVE_KEY);
const port = Number.parseInt(process.env.CLIP_PORT ?? '3200', 10);
// 컨테이너에서는 서비스가 붙을 수 있게 0.0.0.0 으로 열어야 한다.
// 기본값은 로컬 개발을 생각해 loopback 으로 둔다.
const host = process.env.CLIP_HOST?.trim() || '127.0.0.1';
const maxStartSeconds = 4 * 60 * 60;
const encodingProfileVersion =
  process.env.CLIP_ENCODING_PROFILE_VERSION ?? DEFAULT_ENCODING_PROFILE_VERSION;
const clipBuildToken = process.env.CLIP_BUILD_TOKEN?.trim() ?? '';
const activeBuilds = new Map();
// 같은 영상에서 구간을 여러 개 뽑을 때 영상을 한 번만 받는다. 구간마다 스트림을 받으면
// 실시간의 1.2~1.6배로만 내려와 45분 영상의 네 구간에 6분 넘게 걸렸다. 원본을 통째로
// 받으면 조각을 나눠 받아 71초였고, 재인코딩 없이 자르는 데는 1초였다. 유튜브 요청도
// 구간 수만큼 줄어든다. CLIP_SOURCE_CACHE=off 면 예전처럼 구간만 받는다.
const sourceCacheEnabled = (process.env.CLIP_SOURCE_CACHE ?? 'on') !== 'off';
const sourceDirectory = join(cacheDirectory, 'sources');
// CLIP_SOURCE_ARCHIVE=off 일 때만 쓰는 옛 방식이다. 원본은 같은 영상의 구간을 이어서 뽑는 동안만
// 쓰고 지운다. 45분 720p 가 150MB 안팎이다.
const sourceMaxAgeMs =
  Number.parseFloat(process.env.CLIP_SOURCE_MAX_AGE_HOURS ?? '24') * 60 * 60 * 1000;
// 비교 연주의 원본은 지우지 않고 보관한다. 영상이 내려가도 다시 자를 수 있고, 나중에 전곡을
// 서빙할 바탕이 된다(2026-12 소스 체계 2단계). 비교 원본 848개를 다 받아도 25GB 안팎이다.
// 보관 폴더는 sources/ 와 따로 둔다. 옛 이미지로 되돌려도 sources/ 정리가 보관본을 건드리지 않는다.
const sourceArchiveEnabled = (process.env.CLIP_SOURCE_ARCHIVE ?? 'on') !== 'off';
const archiveDirectory =
  process.env.CLIP_SOURCE_ARCHIVE_DIR?.trim() || join(cacheDirectory, 'originals');
// 보관본에서 자르다 실패하고 원본 검사도 통과하지 못하면 여기로 옮기고 다시 받는다.
const quarantineDirectory = join(archiveDirectory, 'quarantine');
// 원본을 새로 받기 전에 남은 공간을 본다. 클립 저장소 디스크는 다른 서비스와 같이 쓴다.
// 이 밑이면 새로 받기만 멈추고, 이미 있는 클립을 내주거나 보관본에서 자르는 일은 계속한다.
const sourceMinFreeBytes = parseMinFreeGigabytes(process.env.CLIP_SOURCE_MIN_FREE_GB);
// 남은 공간 하한에 걸리면 운영 Slack(#ops)으로 알린다. 맥미니 ops_notify 와 같은 웹훅이고
// Deployment 가 secret/gonghunt-web 에서 받는다. 없으면 로그만 남긴다. 같은 알림은 한 시간에 한 번.
const opsWebhookUrl = process.env.OPS_ALERT_SLACK_WEBHOOK_URL?.trim() ?? '';
const opsNotifyIntervalMs = 60 * 60 * 1000;
let lastOpsNotifyAtMs = Number.NEGATIVE_INFINITY;
// 받다가 끊긴 임시 파일은 이보다 오래되면 지운다.
const sourceTempMaxAgeMs = 60 * 60 * 1000;
const activeSources = new Map();
// 전곡 파일(2026-12 소스 체계 2단계). build-media.mjs 가 맥미니에서 만들어 이 폴더에 넣고, 클리퍼는
// 이미 있는 파일만 내준다. 클립 키와 섞이지 않게 하위 폴더로 둔다.
const defaultMediaDirectory = process.env.CLIP_MEDIA_DIR?.trim() || join(cacheDirectory, 'media');
const MEDIA_PATH_PREFIX = '/media/';
const mediaMetadataCache = new Map();

if (!SUPPORTED_ENCODING_PROFILES.has(encodingProfileVersion)) {
  throw new Error(`지원하지 않는 인코딩 프로필입니다: ${encodingProfileVersion}`);
}

async function prepareCookies() {
  if (!configuredCookiesPath) {
    return;
  }

  const contents = await readFile(configuredCookiesPath);
  await writeFile(ytdlpCookiesPath, contents, { mode: 0o600 });
}

function selectStream(video) {
  const candidates = (video.formatStreams ?? []).filter(
    (stream) =>
      typeof stream.url === 'string' && stream.url.length > 0 && stream.type?.startsWith('video/')
  );

  if (candidates.length === 0) {
    throw new Error('재생 가능한 영상 스트림이 없습니다.');
  }

  return candidates.sort((left, right) => qualityRank(right) - qualityRank(left))[0];
}

function qualityRank(stream) {
  const quality = stream.qualityLabel ?? stream.quality ?? '';
  const match = quality.match(/(\d{3,4})p/i);

  return match ? Number.parseInt(match[1], 10) : 0;
}

function assertSafeEncodingProfile(value) {
  if (typeof value !== 'string' || !/^[a-z0-9][a-z0-9._-]{0,31}$/.test(value)) {
    throw new Error('인코딩 프로필 버전이 올바르지 않습니다.');
  }
  return value;
}

export function createClipIdentity(
  { duration, start, videoId },
  profileVersion = DEFAULT_ENCODING_PROFILE_VERSION
) {
  const safeProfileVersion = assertSafeEncodingProfile(profileVersion);
  const startMs = Math.round(start * 1000);
  const durationMs = Math.round(duration * 1000);
  const legacyStem = `${videoId}-${startMs}-${durationMs}`;
  const versionedStem = `${legacyStem}-${safeProfileVersion}`;

  return {
    durationMs,
    encodingProfileVersion: safeProfileVersion,
    legacyStorageKey: `${legacyStem}.mp4`,
    metadataKey: `${versionedStem}.metadata.json`,
    startMs,
    storageKey: `${versionedStem}.mp4`,
    videoId,
  };
}

export function parseClipRequest(requestUrl) {
  const url = new URL(requestUrl, 'http://127.0.0.1');
  const videoId = url.pathname.slice(1);
  const start = Number(url.searchParams.get('start'));
  const end = Number(url.searchParams.get('end'));
  const duration = end - start;
  const requestedProfile = url.searchParams.get('profile');

  if (!/^[A-Za-z0-9_-]{11}$/.test(videoId)) {
    throw new Error('유효하지 않은 영상 ID입니다.');
  }

  if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || start > maxStartSeconds) {
    throw new Error('유효하지 않은 영상 구간입니다.');
  }

  if (duration <= 0 || duration > MAX_CLIP_SECONDS) {
    throw new Error(`영상 구간은 ${MAX_CLIP_SECONDS}초 이하여야 합니다.`);
  }

  if (requestedProfile && requestedProfile !== encodingProfileVersion) {
    throw new Error(`요청한 인코딩 프로필을 제공할 수 없습니다: ${requestedProfile}`);
  }

  return { duration, end, start, videoId };
}

export function isBuildAuthorized(authorization, configuredToken = clipBuildToken) {
  if (configuredToken.length < 32 || typeof authorization !== 'string') {
    return false;
  }
  const prefix = 'Bearer ';
  if (!authorization.startsWith(prefix)) {
    return false;
  }
  const suppliedToken = authorization.slice(prefix.length);
  const expected = Buffer.from(configuredToken);
  const supplied = Buffer.from(suppliedToken);
  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}

async function getInvidiousSourceUrls(videoId) {
  const response = await fetch(`${invidiousApiBase}/api/v1/videos/${encodeURIComponent(videoId)}`);

  if (!response.ok) {
    throw new Error(`영상 정보를 불러오지 못했습니다. (${response.status})`);
  }

  return [selectStream(await response.json()).url];
}

function runYtdlp(args) {
  return new Promise((resolvePromise, rejectPromise) => {
    const child = spawn(ytdlpBinary, args);
    let stdout = '';
    let stderr = '';

    child.stdout.on('data', (chunk) => {
      stdout = `${stdout}${chunk}`;
    });
    child.stderr.on('data', (chunk) => {
      stderr = `${stderr}${chunk}`.slice(-4000);
    });
    child.on('error', rejectPromise);
    child.on('close', (code) => {
      if (code === 0) {
        resolvePromise(stdout);
        return;
      }
      rejectPromise(new Error(stderr || `yt-dlp가 종료되었습니다. (${code})`));
    });
  });
}

// googlevideo 주소는 쿠키와 User-Agent 까지 함께 검증한다. 주소만 뽑아
// ffmpeg 에 넘기면 403 이 돌아오므로, 구간 자르기까지 yt-dlp 에 맡긴다.
async function downloadClipWithYtdlp(videoId, start, duration, outputPath) {
  const args = [
    '--no-update',
    '--no-playlist',
    '--remote-components',
    'ejs:github',
    '-f',
    ytdlpFormat,
    '--download-sections',
    `*${start}-${start + duration}`,
    '--merge-output-format',
    'mp4',
    '-o',
    outputPath,
  ];

  if (ytdlpCookiesPath) {
    args.push('--cookies', ytdlpCookiesPath);
  }
  args.push('--', videoId);

  await runYtdlp(args);
}

export function sourceFileName(videoId, format, archiveKey = '') {
  // 포맷이 바뀌면 다른 원본이다. 같은 이름으로 덮지 않게 포맷을 이름에 넣는다.
  // archiveKey 가 있으면 그 값을 쓴다(CLIP_SOURCE_ARCHIVE_KEY).
  const formatHash = archiveKey || createHash('sha256').update(format).digest('hex').slice(0, 12);
  return `${videoId}-${formatHash}.mp4`;
}

/** CLIP_SOURCE_ARCHIVE_KEY: 비었으면 '', 아니면 소문자 16진 12자만 받는다. */
export function parseSourceArchiveKey(value) {
  const key = value?.trim() ?? '';
  if (key === '') return '';
  if (!/^[0-9a-f]{12}$/.test(key)) {
    throw new Error(`CLIP_SOURCE_ARCHIVE_KEY 가 올바르지 않습니다: ${key}`);
  }
  return key;
}

export function isSourceStale(modifiedAtMs, nowMs, maxAgeMs) {
  return nowMs - modifiedAtMs >= maxAgeMs;
}

async function pruneSources(nowMs = Date.now()) {
  let names;
  try {
    names = await readdir(sourceDirectory);
  } catch {
    return;
  }

  await Promise.all(
    names.map(async (name) => {
      const path = join(sourceDirectory, name);
      const maxAgeMs = name.includes('.tmp.') ? sourceTempMaxAgeMs : sourceMaxAgeMs;
      try {
        const info = await stat(path);
        if (info.isFile() && isSourceStale(info.mtimeMs, nowMs, maxAgeMs)) {
          await unlink(path);
        }
      } catch (error) {
        warnUnlessMissing('source-prune', path, error);
      }
    })
  );
}

export function parseMinFreeGigabytes(raw) {
  if (raw === undefined || raw.trim() === '') {
    return 50 * 1_000_000_000;
  }
  const gigabytes = Number(raw);
  if (!Number.isFinite(gigabytes) || gigabytes < 0) {
    throw new Error(`CLIP_SOURCE_MIN_FREE_GB 가 올바르지 않습니다: ${raw}`);
  }
  return gigabytes * 1_000_000_000;
}

export class SourceStorageFullError extends Error {
  constructor(availableBytes, minFreeBytes) {
    super(
      `클립 저장소 남은 공간이 하한보다 적어 원본을 새로 받지 않습니다. (남음 ${formatGigabytes(availableBytes)}, 하한 ${formatGigabytes(minFreeBytes)})`
    );
    this.name = 'SourceStorageFullError';
    this.availableBytes = availableBytes;
    this.minFreeBytes = minFreeBytes;
  }
}

function formatGigabytes(bytes) {
  return `${(bytes / 1_000_000_000).toFixed(1)}GB`;
}

function warnUnlessMissing(tag, path, error) {
  if (error?.code !== 'ENOENT') {
    console.warn(`[clipper] ${tag} ${path}: ${error instanceof Error ? error.message : error}`);
  }
}

export function shouldNotifyOps(nowMs, lastMs, intervalMs = opsNotifyIntervalMs) {
  return nowMs - lastMs >= intervalMs;
}

async function notifyOps(text) {
  if (!opsWebhookUrl) {
    return;
  }
  const nowMs = Date.now();
  if (!shouldNotifyOps(nowMs, lastOpsNotifyAtMs)) {
    return;
  }
  lastOpsNotifyAtMs = nowMs;
  try {
    const response = await fetch(opsWebhookUrl, {
      body: JSON.stringify({ text }),
      headers: { 'Content-Type': 'application/json' },
      method: 'POST',
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) {
      console.error(`[clipper] ops-notify-failed status=${response.status}`);
    }
  } catch (error) {
    console.error(`[clipper] ops-notify-failed ${error instanceof Error ? error.message : error}`);
  }
}

// node 의 fs.statfs 는 f_bsize 로 곱한다. 클립 저장소는 lima virtiofs 마운트라 f_bsize 가
// f_frsize 의 256배여서 750GB 남은 디스크를 192TB 로 읽었다(2026-12-04). df 는 f_frsize 를 쓴다.
// POSIX 형식은 「파일시스템 1024-blocks Used Available Capacity 마운트지점」이다. 마운트 지점에
// 빈칸이 있어도 되게 앞에서 넷째 칸을 읽는다.
export function parseDfAvailableBytes(stdout) {
  const lines = stdout.trim().split('\n');
  const fields = lines[lines.length - 1]?.trim().split(/\s+/) ?? [];
  const available = Number(fields[3]);
  if (lines.length < 2 || fields.length < 6 || !Number.isFinite(available) || available < 0) {
    throw new Error('df 결과를 해석하지 못했습니다.');
  }
  return available * 1024;
}

function readAvailableBytes(directory) {
  return new Promise((resolvePromise, rejectPromise) => {
    const child = spawn('df', ['-Pk', directory]);
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => {
      stdout = `${stdout}${chunk}`;
    });
    child.stderr.on('data', (chunk) => {
      stderr = `${stderr}${chunk}`.slice(-2000);
    });
    child.on('error', rejectPromise);
    child.on('close', (code) => {
      if (code !== 0) {
        rejectPromise(new Error(stderr || `df 가 종료되었습니다. (${code})`));
        return;
      }
      try {
        resolvePromise(parseDfAvailableBytes(stdout));
      } catch (error) {
        rejectPromise(error);
      }
    });
  });
}

export async function assertRoomForSource(
  directory,
  minFreeBytes = sourceMinFreeBytes,
  readAvailable = readAvailableBytes
) {
  const availableBytes = await readAvailable(directory);
  if (availableBytes < minFreeBytes) {
    throw new SourceStorageFullError(availableBytes, minFreeBytes);
  }
  return availableBytes;
}

async function pruneTempFiles(directory, nowMs = Date.now()) {
  let names;
  try {
    names = await readdir(directory);
  } catch {
    return;
  }
  await Promise.all(
    names
      .filter((name) => name.includes('.tmp.'))
      .map(async (name) => {
        const path = join(directory, name);
        try {
          const info = await stat(path);
          if (isSourceStale(info.mtimeMs, nowMs, sourceTempMaxAgeMs)) {
            await unlink(path);
          }
        } catch (error) {
          warnUnlessMissing('temp-prune', path, error);
        }
      })
  );
}

async function moveFile(fromPath, toPath) {
  try {
    await rename(fromPath, toPath);
  } catch (error) {
    if (error?.code !== 'EXDEV') {
      throw error;
    }
    // 보관 폴더를 다른 디스크로 두면 rename 이 안 된다.
    await copyFile(fromPath, toPath);
    await unlink(fromPath);
  }
}

/** 보관해도 되는 원본인지 본다. 영상과 소리가 다 있고 둘 길이가 맞아야 한다. */
export function checkSourceProbe(stdout) {
  let probe;
  try {
    probe = JSON.parse(stdout);
  } catch {
    throw new Error('원본 FFprobe 결과를 해석하지 못했습니다.');
  }
  const streams = Array.isArray(probe.streams) ? probe.streams : [];
  const video = streams.find((stream) => stream.codec_type === 'video');
  const audio = streams.find((stream) => stream.codec_type === 'audio');
  const durationMs = Math.round(Number(probe.format?.duration) * 1000);
  if (!video || !Number.isInteger(video.height) || video.height <= 0) {
    throw new Error('원본에 영상이 없습니다.');
  }
  if (!audio) {
    throw new Error('원본에 소리가 없습니다.');
  }
  // E-AC-3·Opus 같은 소리는 크롬·안드로이드 mp4 재생에서 안 들린다. 그런 원본으로 자르지 않는다.
  if (audio.codec_name !== 'aac') {
    throw new Error(`원본 소리가 AAC 가 아닙니다. (${audio.codec_name ?? '모름'})`);
  }
  if (!Number.isFinite(durationMs) || durationMs <= 0) {
    throw new Error('원본 길이를 확인하지 못했습니다.');
  }
  // 받다 끊기면 소리나 영상 한쪽이 짧다(2026-09 클립 14개의 소리가 수십 초 짧았다).
  const videoMs = Math.round(Number(video.duration) * 1000);
  const audioMs = Math.round(Number(audio.duration) * 1000);
  if (
    Number.isFinite(videoMs) &&
    Number.isFinite(audioMs) &&
    Math.abs(videoMs - audioMs) > AUDIO_GAP_TOLERANCE_MS
  ) {
    throw new Error(`원본 영상과 소리 길이가 다릅니다. (영상 ${videoMs}ms, 소리 ${audioMs}ms)`);
  }
  return { durationMs, height: video.height, videoCodec: video.codec_name };
}

// YTDLP_FORMAT 의 첫 선택(영상+소리 따로 받아 합침)으로 받았는지 본다. YouTube 가 형식을 줄여
// 줘서 뒤쪽 대안(합본 하나, 대개 360p)으로 떨어졌으면 format_id 에 '+' 가 없다. 그런 원본은
// 이번 자르기에는 쓰되 보관하지 않는다. 보관본은 그 영상의 다음 클립 모두에 쓰이기 때문이다.
export function isPreferredFormat(formatId) {
  return typeof formatId === 'string' && formatId.includes('+');
}

// ffprobe 는 앞쪽 moov 만 읽어 끝이 잘린 파일도 멀쩡하다고 본다. 패킷을 끝까지 읽어 본다.
// 45분 원본(150MB)에 1초 안팎이다.
function readSourceThrough(path) {
  return new Promise((resolvePromise, rejectPromise) => {
    const child = spawn('ffmpeg', [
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
      stderr = `${stderr}${chunk}`.slice(-2000);
    });
    child.on('error', rejectPromise);
    child.on('close', (code) => {
      if (code !== 0 || stderr.trim() !== '') {
        rejectPromise(
          new Error(`원본을 끝까지 읽지 못했습니다. ${stderr.trim().split('\n').pop() ?? ''}`)
        );
        return;
      }
      resolvePromise();
    });
  });
}

async function probeSource(path) {
  const probe = checkSourceProbe(await runFfprobe(path));
  await readSourceThrough(path);
  return probe;
}

async function isFreshSource(path) {
  try {
    const info = await stat(path);
    return !isSourceStale(info.mtimeMs, Date.now(), sourceMaxAgeMs);
  } catch {
    return false;
  }
}

async function quarantineSource(sourcePath, reason) {
  await mkdir(quarantineDirectory, { recursive: true });
  const target = join(quarantineDirectory, `${basename(sourcePath)}.${Date.now()}`);
  await moveFile(sourcePath, target);
  console.error(`[clipper] source-quarantined ${basename(sourcePath)}: ${reason}`);
}

function isArchivedSource(sourcePath) {
  return sourceArchiveEnabled && dirname(sourcePath) === resolve(archiveDirectory);
}

async function ensureSource(videoId) {
  const fileName = sourceFileName(videoId, ytdlpFormat, sourceArchiveKey);
  const archivePath = resolve(archiveDirectory, fileName);
  const shortLivedPath = join(sourceDirectory, fileName);
  if (sourceArchiveEnabled && (await fileExists(archivePath))) {
    return archivePath;
  }
  if (await isFreshSource(shortLivedPath)) {
    return shortLivedPath;
  }

  // 같은 영상의 구간 요청이 동시에 들어오면 원본은 한 번만 받는다.
  const existingDownload = activeSources.get(fileName);
  if (existingDownload) {
    return existingDownload;
  }

  const download = (async () => {
    // 실패한 받기가 activeSources 에 남으면 그 영상은 파드를 다시 켤 때까지 계속 실패한다.
    // 공간 검사까지 모두 이 try 안에 둔다.
    try {
      const targetDirectory = sourceArchiveEnabled ? archiveDirectory : sourceDirectory;
      await mkdir(sourceDirectory, { recursive: true });
      await mkdir(targetDirectory, { recursive: true });
      // sources/ 는 보관 모드에서도 정리한다. 받다 끊긴 파일은 1시간, 나머지는 CLIP_SOURCE_MAX_AGE_HOURS.
      await pruneSources();
      if (sourceArchiveEnabled) {
        await pruneTempFiles(archiveDirectory);
      }
      try {
        await assertRoomForSource(targetDirectory);
      } catch (error) {
        if (error instanceof SourceStorageFullError) {
          console.error(`[clipper] source-storage-low ${videoId}: ${error.message}`);
          void notifyOps(`*[warning] 클리퍼 저장소 공간 부족*\n${error.message}\n영상: ${videoId}`);
        }
        throw error;
      }

      const tempPath = join(targetDirectory, `${fileName}.${process.pid}.${randomUUID()}.tmp.mp4`);
      const args = [
        '--no-update',
        '--no-playlist',
        '--remote-components',
        'ejs:github',
        '-f',
        ytdlpFormat,
        '--concurrent-fragments',
        '4',
        '--merge-output-format',
        'mp4',
        '--print',
        'after_move:format_id=%(format_id)s',
        '-o',
        tempPath,
      ];
      if (ytdlpCookiesPath) {
        args.push('--cookies', ytdlpCookiesPath);
      }
      args.push('--', videoId);

      try {
        const stdout = await runYtdlp(args);
        if (!sourceArchiveEnabled) {
          await rename(tempPath, shortLivedPath);
          return shortLivedPath;
        }
        await probeSource(tempPath);
        const formatId = stdout.match(/format_id=(\S+)/)?.[1];
        if (!isPreferredFormat(formatId)) {
          console.warn(
            `[clipper] source-not-archived ${videoId}: 대안 형식(${formatId ?? '모름'})으로 받아 sources/ 에만 둡니다.`
          );
          await moveFile(tempPath, shortLivedPath);
          return shortLivedPath;
        }
        await rename(tempPath, archivePath);
        return archivePath;
      } catch (error) {
        await unlink(tempPath).catch(() => undefined);
        throw error;
      }
    } finally {
      activeSources.delete(fileName);
    }
  })();

  activeSources.set(fileName, download);
  return download;
}

// 720 는 영상과 소리가 따로 제공되므로 URL 이 둘 나올 수 있다.
async function getYtdlpSourceUrls(videoId) {
  // YouTube 는 스트림 주소를 JS 챌린지로 가린다. 푸는 스크립트는 yt-dlp 에 들어 있지 않고
  // 처음 한 번 내려받아 캐시에 둬야 한다. 캐시가 비면 포맷 자체를 받지 못한다.
  const args = [
    '--no-update',
    '--no-playlist',
    '--remote-components',
    'ejs:github',
    '-f',
    ytdlpFormat,
    '-g',
  ];

  if (ytdlpCookiesPath) {
    args.push('--cookies', ytdlpCookiesPath);
  }
  args.push('--', videoId);

  const urls = (await runYtdlp(args))
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.startsWith('https://'));

  if (urls.length === 0) {
    throw new Error('재생 가능한 영상 스트림이 없습니다.');
  }

  return urls;
}

function getSourceUrls(videoId) {
  return sourceResolver === 'invidious'
    ? getInvidiousSourceUrls(videoId)
    : getYtdlpSourceUrls(videoId);
}

// 로컬 원본은 입력 앞 -ss 로 자르면 바로 앞 키프레임부터 복사된다. -avoid_negative_ts
// make_zero 를 주면 그 앞부분까지 재생 길이에 들어가, 30초 요청이 36.7초가 되어 자산
// 검증에서 거부됐다. 빼면 편집 목록이 앞부분을 가려 요청한 길이로 나온다. 예전 yt-dlp
// 구간 받기와 같은 구조다.
export function ffmpegCutArgs(
  sourceUrls,
  start,
  duration,
  outputPath,
  { keepEditList = false } = {}
) {
  const inputs = [];

  // -ss 를 각 입력 앞에 둬야 입력 단계에서 탐색한다 (디코딩 없이 빠르다).
  for (const sourceUrl of sourceUrls) {
    inputs.push('-ss', String(start), '-i', sourceUrl);
  }

  // 영상과 소리가 따로 오면 각각 다른 입력에서 가져온다.
  const maps =
    sourceUrls.length > 1
      ? ['-map', '0:v:0', '-map', '1:a:0']
      : ['-map', '0:v:0', '-map', '0:a:0?'];

  return [
    '-hide_banner',
    '-loglevel',
    'error',
    ...inputs,
    '-t',
    String(duration),
    ...maps,
    '-c',
    'copy',
    '-movflags',
    '+faststart',
    ...(keepEditList ? [] : ['-avoid_negative_ts', 'make_zero']),
    '-y',
    outputPath,
  ];
}

function runFfmpeg(sourceUrls, start, duration, outputPath, options) {
  return new Promise((resolvePromise, rejectPromise) => {
    const process = spawn(
      'ffmpeg',
      ffmpegCutArgs(sourceUrls, start, duration, outputPath, options)
    );
    let stderr = '';

    process.stderr.on('data', (chunk) => {
      stderr = `${stderr}${chunk}`.slice(-4000);
    });
    process.on('error', rejectPromise);
    process.on('close', (code) => {
      if (code === 0) {
        resolvePromise();
        return;
      }

      rejectPromise(new Error(stderr || `FFmpeg가 종료되었습니다. (${code})`));
    });
  });
}

function runFfprobe(inputPath) {
  return new Promise((resolvePromise, rejectPromise) => {
    const process = spawn('ffprobe', [
      '-v',
      'error',
      '-print_format',
      'json',
      '-show_format',
      '-show_streams',
      inputPath,
    ]);
    let stdout = '';
    let stderr = '';

    process.stdout.on('data', (chunk) => {
      stdout = `${stdout}${chunk}`.slice(-1_000_000);
    });
    process.stderr.on('data', (chunk) => {
      stderr = `${stderr}${chunk}`.slice(-4000);
    });
    process.on('error', rejectPromise);
    process.on('close', (code) => {
      if (code === 0) {
        resolvePromise(stdout);
        return;
      }
      rejectPromise(new Error(stderr || `FFprobe가 종료되었습니다. (${code})`));
    });
  });
}

/** 오디오가 영상보다 이만큼 넘게 짧으면 끝이 끊긴 클립으로 본다 */
const AUDIO_GAP_TOLERANCE_MS = 1500;

function probedDurationMsOf(seconds) {
  return Math.round(seconds * 1000);
}

export function parseProbeOutput(stdout, expectedDurationMs) {
  let probe;
  try {
    probe = JSON.parse(stdout);
  } catch {
    throw new Error('FFprobe 결과를 해석하지 못했습니다.');
  }

  const streams = Array.isArray(probe.streams) ? probe.streams : [];
  const videoStream = streams.find((stream) => stream.codec_type === 'video');
  const audioStream = streams.find((stream) => stream.codec_type === 'audio');
  const durationSeconds = [probe.format?.duration, videoStream?.duration]
    .map((value) => Number(value))
    .find((value) => Number.isFinite(value) && value > 0);
  const probedDurationMs = Math.round(durationSeconds * 1000);
  const durationToleranceMs = Math.max(3000, Math.round(expectedDurationMs * 0.03));

  if (!videoStream || typeof videoStream.codec_name !== 'string') {
    throw new Error('검증된 비디오 스트림이 없습니다.');
  }
  // 2026-09 에 yt-dlp 구간 받기로 만든 긴 클립 14개의 오디오가 영상보다 수십 초 짧게 끊겨 있었다.
  // 컨테이너 길이는 영상 기준이라 위 길이 검사로는 걸리지 않는다. 오디오 길이를 따로 본다
  const audioDurationMs = Math.round(Number(audioStream?.duration) * 1000);
  const videoDurationMs = probedDurationMsOf(durationSeconds);
  if (
    Number.isFinite(audioDurationMs) &&
    audioDurationMs > 0 &&
    videoDurationMs - audioDurationMs > AUDIO_GAP_TOLERANCE_MS
  ) {
    throw new Error(
      `오디오가 영상보다 짧습니다. (영상 ${videoDurationMs}ms, 오디오 ${audioDurationMs}ms)`
    );
  }
  if (!Number.isFinite(probedDurationMs) || probedDurationMs <= 0) {
    throw new Error('클립 재생시간을 확인하지 못했습니다.');
  }
  if (
    probedDurationMs > MAX_CLIP_SECONDS * 1000 + durationToleranceMs ||
    Math.abs(probedDurationMs - expectedDurationMs) > durationToleranceMs
  ) {
    throw new Error(
      `실제 클립 길이가 요청과 다릅니다. (요청 ${expectedDurationMs}ms, 실제 ${probedDurationMs}ms)`
    );
  }

  return {
    audioCodec: typeof audioStream?.codec_name === 'string' ? audioStream.codec_name : null,
    probedDurationMs,
    videoCodec: videoStream.codec_name,
  };
}

async function sha256File(inputPath) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(inputPath)) {
    hash.update(chunk);
  }
  return hash.digest('hex');
}

export async function describeClipAsset(inputPath, identity, probeImplementation = runFfprobe) {
  const fileStat = await stat(inputPath);
  if (!fileStat.isFile() || fileStat.size <= 0) {
    throw new Error('생성된 클립 파일이 비어 있습니다.');
  }

  const probe = parseProbeOutput(await probeImplementation(inputPath), identity.durationMs);
  return {
    assetValidatedAt: new Date().toISOString(),
    audioCodec: probe.audioCodec,
    durationMs: identity.durationMs,
    encodingProfileVersion: identity.encodingProfileVersion,
    fileSize: fileStat.size,
    metadataVersion: 1,
    probedDurationMs: probe.probedDurationMs,
    sha256: await sha256File(inputPath),
    startMs: identity.startMs,
    storageKey: identity.storageKey,
    videoCodec: probe.videoCodec,
  };
}

function isAssetMetadata(value, identity, fileSize) {
  return (
    value &&
    typeof value === 'object' &&
    value.metadataVersion === 1 &&
    value.storageKey === identity.storageKey &&
    value.encodingProfileVersion === identity.encodingProfileVersion &&
    value.startMs === identity.startMs &&
    value.durationMs === identity.durationMs &&
    Number.isInteger(value.fileSize) &&
    value.fileSize === fileSize &&
    Number.isInteger(value.probedDurationMs) &&
    value.probedDurationMs > 0 &&
    typeof value.sha256 === 'string' &&
    /^[a-f0-9]{64}$/.test(value.sha256) &&
    typeof value.videoCodec === 'string' &&
    typeof value.assetValidatedAt === 'string'
  );
}

async function writeMetadataAtomic(metadataPath, metadata) {
  const tempPath = `${metadataPath}.${process.pid}.${randomUUID()}.tmp`;
  try {
    await writeFile(tempPath, `${JSON.stringify(metadata, null, 2)}\n`, 'utf8');
    await rename(tempPath, metadataPath);
  } catch (error) {
    await unlink(tempPath).catch(() => undefined);
    throw error;
  }
}

async function fileExists(path) {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

async function readOrRebuildMetadata(clipPath, metadataPath, identity) {
  const clipStat = await stat(clipPath);
  try {
    const stored = JSON.parse(await readFile(metadataPath, 'utf8'));
    if (isAssetMetadata(stored, identity, clipStat.size)) {
      return stored;
    }
  } catch {
    // 사이드카가 없거나 손상된 경우 실제 미디어를 다시 검증합니다.
  }

  const metadata = await describeClipAsset(clipPath, identity);
  await writeMetadataAtomic(metadataPath, metadata);
  return metadata;
}

async function removeAsset(clipPath, metadataPath) {
  await Promise.all([
    unlink(clipPath).catch(() => undefined),
    unlink(metadataPath).catch(() => undefined),
  ]);
}

async function loadExistingAsset(identity) {
  const clipPath = join(cacheDirectory, identity.storageKey);
  const metadataPath = join(cacheDirectory, identity.metadataKey);

  if (await fileExists(clipPath)) {
    try {
      const metadata = await readOrRebuildMetadata(clipPath, metadataPath, identity);
      return { clipPath, metadata };
    } catch {
      await removeAsset(clipPath, metadataPath);
      return null;
    }
  }

  await unlink(metadataPath).catch(() => undefined);
  if (identity.encodingProfileVersion !== DEFAULT_ENCODING_PROFILE_VERSION) {
    return null;
  }

  const legacyPath = join(cacheDirectory, identity.legacyStorageKey);
  if (!(await fileExists(legacyPath))) {
    return null;
  }

  try {
    const metadata = await describeClipAsset(legacyPath, identity);
    await rename(legacyPath, clipPath);
    try {
      await writeMetadataAtomic(metadataPath, metadata);
    } catch (error) {
      await removeAsset(clipPath, metadataPath);
      throw error;
    }
    return { clipPath, metadata };
  } catch {
    await unlink(legacyPath).catch(() => undefined);
    return null;
  }
}

async function cutOnce(sourcePath, clipRequest, outputPath, identity) {
  await runFfmpeg([sourcePath], clipRequest.start, clipRequest.duration, outputPath, {
    keepEditList: true,
  });
  return describeClipAsset(outputPath, identity);
}

// 보관본에서 자르다 실패하면 원본부터 다시 본다. 원본이 멀쩡하면 요청 쪽 문제라 그대로 실패시키고,
// 원본이 망가졌으면 quarantine 으로 옮긴 뒤 한 번 다시 받아 자른다.
async function cutFromSource(clipRequest, outputPath, identity) {
  const sourcePath = await ensureSource(clipRequest.videoId);
  try {
    return await cutOnce(sourcePath, clipRequest, outputPath, identity);
  } catch (error) {
    if (!isArchivedSource(sourcePath)) {
      throw error;
    }
    try {
      await probeSource(sourcePath);
    } catch (probeError) {
      await quarantineSource(
        sourcePath,
        probeError instanceof Error ? probeError.message : String(probeError)
      );
      await unlink(outputPath).catch(() => undefined);
      const freshPath = await ensureSource(clipRequest.videoId);
      return cutOnce(freshPath, clipRequest, outputPath, identity);
    }
    throw error;
  }
}

async function buildClip(clipRequest) {
  const identity = createClipIdentity(clipRequest, encodingProfileVersion);
  const existingAsset = await loadExistingAsset(identity);
  if (existingAsset) {
    return existingAsset;
  }

  const existingBuild = activeBuilds.get(identity.storageKey);
  if (existingBuild) {
    return existingBuild;
  }

  const build = (async () => {
    await mkdir(cacheDirectory, { recursive: true });
    const clipPath = join(cacheDirectory, identity.storageKey);
    const metadataPath = join(cacheDirectory, identity.metadataKey);
    const tempPath = `${clipPath}.${process.pid}.${randomUUID()}.tmp.mp4`;

    try {
      let metadata;
      if (sourceResolver === 'invidious') {
        const sourceUrls = await getSourceUrls(clipRequest.videoId);
        await runFfmpeg(sourceUrls, clipRequest.start, clipRequest.duration, tempPath);
      } else if (sourceCacheEnabled) {
        metadata = await cutFromSource(clipRequest, tempPath, identity);
      } else {
        await downloadClipWithYtdlp(
          clipRequest.videoId,
          clipRequest.start,
          clipRequest.duration,
          tempPath
        );
      }
      metadata ??= await describeClipAsset(tempPath, identity);
      await rename(tempPath, clipPath);
      try {
        await writeMetadataAtomic(metadataPath, metadata);
      } catch (error) {
        await removeAsset(clipPath, metadataPath);
        throw error;
      }
      return { clipPath, metadata };
    } catch (error) {
      await unlink(tempPath).catch(() => undefined);
      throw error;
    } finally {
      activeBuilds.delete(identity.storageKey);
    }
  })();

  activeBuilds.set(identity.storageKey, build);
  return build;
}

export function metadataHeaders(metadata) {
  return {
    ETag: `"${metadata.sha256}"`,
    'X-ClassicMap-Clip-Asset-Validated-At': metadata.assetValidatedAt,
    'X-ClassicMap-Clip-Duration-Ms': String(metadata.probedDurationMs),
    'X-ClassicMap-Clip-Encoding-Profile': metadata.encodingProfileVersion,
    'X-ClassicMap-Clip-File-Size': String(metadata.fileSize),
    'X-ClassicMap-Clip-Sha256': metadata.sha256,
    'X-ClassicMap-Clip-Storage-Key': metadata.storageKey,
  };
}

/**
 * Range 헤더를 읽는다. 없거나 여러 구간이거나 거꾸로면 전체(200), 파일 밖이면 416 이다.
 * `bytes=-N` 은 끝 N 바이트다.
 */
export function parseByteRange(header, size) {
  const range = typeof header === 'string' ? header.match(/^bytes=(\d*)-(\d*)$/) : null;
  if (!range || (range[1] === '' && range[2] === '')) {
    return { status: 200 };
  }
  if (range[1] === '') {
    const suffixLength = Number.parseInt(range[2], 10);
    if (suffixLength === 0 || size === 0) {
      return { status: 416 };
    }
    return { end: size - 1, start: Math.max(0, size - suffixLength), status: 206 };
  }
  const start = Number.parseInt(range[1], 10);
  const end = range[2] === '' ? size - 1 : Number.parseInt(range[2], 10);
  // 거꾸로 된 범위(bytes=5-2)는 문법이 틀린 Range 라 무시한다(RFC 9110 14.1.1).
  if (end < start && range[2] !== '') {
    return { status: 200 };
  }
  if (start >= size) {
    return { status: 416 };
  }
  return { end: Math.min(end, size - 1), start, status: 206 };
}

// 긴 파일은 seek 할 때마다 플레이어가 요청을 끊는다. pipe 는 그때 읽기 스트림을 닫지 않아 pipeline 을 쓴다.
/** If-None-Match·If-Range 가 이 ETag 를 가리키는지 본다. 약한 비교(W/)는 If-None-Match 에만 쓴다. */
export function etagMatches(header, etag, { weak = false } = {}) {
  if (typeof header !== 'string' || !etag) {
    return false;
  }
  if (weak && header.trim() === '*') {
    return true;
  }
  return header
    .split(',')
    .map((value) => value.trim())
    .some((value) => (weak ? value.replace(/^W\//, '') : value) === etag);
}

export function isClientAbort(error) {
  return error?.code === 'ERR_STREAM_PREMATURE_CLOSE' || error?.code === 'ECONNRESET';
}

async function sendFile(request, response, path, size, headers) {
  if (etagMatches(request.headers['if-none-match'], headers.ETag, { weak: true })) {
    response.writeHead(304, {
      'Cache-Control': headers['Cache-Control'],
      ETag: headers.ETag,
    });
    response.end();
    return;
  }
  // If-Range 가 지금 ETag 와 다르면(날짜 꼴 포함) Range 를 무시하고 전체를 준다.
  const ifRange = request.headers['if-range'];
  const rangeHeader =
    ifRange === undefined || etagMatches(ifRange, headers.ETag) ? request.headers.range : undefined;
  const range = parseByteRange(rangeHeader, size);
  if (range.status === 416) {
    response.writeHead(416, { 'Content-Range': `bytes */${size}` });
    response.end();
    return;
  }

  const partial = range.status === 206;
  response.writeHead(range.status, {
    ...headers,
    'Content-Length': partial ? range.end - range.start + 1 : size,
    ...(partial ? { 'Content-Range': `bytes ${range.start}-${range.end}/${size}` } : {}),
  });
  if (request.method === 'HEAD') {
    response.end();
    return;
  }
  const stream = partial
    ? createReadStream(path, { end: range.end, start: range.start })
    : createReadStream(path);
  await pipeline(stream, response).catch((error) => {
    if (!isClientAbort(error)) {
      console.error(`[clipper] send-failed ${basename(path)}: ${error?.message ?? error}`);
    }
  });
}

async function sendClip(request, response, asset) {
  const fileStat = await stat(asset.clipPath);
  await sendFile(request, response, asset.clipPath, fileStat.size, {
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'public, max-age=2592000, immutable',
    'Content-Type': 'video/mp4',
    ...metadataHeaders(asset.metadata),
  });
}

function sendError(response, statusCode, message, headers = {}) {
  response.writeHead(statusCode, { 'Content-Type': 'application/json; charset=utf-8', ...headers });
  response.end(JSON.stringify({ error: message }));
}

/** `/media/{key}` 의 키. 미디어 경로가 아니면 undefined, 키 모양이 틀리면 null 이다. 디코딩하지 않는다. */
export function parseMediaPath(requestUrl) {
  const path = (requestUrl ?? '/').split('?')[0];
  if (!path.startsWith(MEDIA_PATH_PREFIX)) {
    return undefined;
  }
  const key = path.slice(MEDIA_PATH_PREFIX.length);
  return MEDIA_KEY_PATTERN.test(key) ? key : null;
}

/** 전곡 파일 사이드카가 이 파일의 것인지 본다. 복사 중이거나 다른 파일이면 내주지 않는다. */
export function isMediaMetadata(value, storageKey, fileSize) {
  return (
    value !== null &&
    typeof value === 'object' &&
    value.metadataVersion === 1 &&
    value.storageKey === storageKey &&
    Number.isInteger(value.fileSize) &&
    value.fileSize === fileSize &&
    typeof value.sha256 === 'string' &&
    /^[a-f0-9]{64}$/.test(value.sha256) &&
    storageKey.split('.')[1] === value.sha256.slice(0, 12) &&
    Number.isInteger(value.durationMs) &&
    value.durationMs > 0 &&
    typeof value.encodingProfileVersion === 'string'
  );
}

// 파일과 사이드카의 크기·수정 시각이 그대로면 사이드카를 다시 읽지 않는다. 사이드카를 지우면 바로 404 다.
async function loadMediaAsset(mediaDirectory, storageKey) {
  const path = join(mediaDirectory, storageKey);
  const metadataPath = join(mediaDirectory, mediaMetadataKey(storageKey));
  const cacheKey = `${mediaDirectory}\0${storageKey}`;
  let fileStat;
  let metadataStat;
  try {
    [fileStat, metadataStat] = await Promise.all([stat(path), stat(metadataPath)]);
  } catch {
    mediaMetadataCache.delete(cacheKey);
    return null;
  }
  if (!fileStat.isFile() || !metadataStat.isFile()) {
    return null;
  }
  const fingerprint = `${fileStat.size}:${fileStat.mtimeMs}:${metadataStat.size}:${metadataStat.mtimeMs}`;
  const cached = mediaMetadataCache.get(cacheKey);
  if (cached?.fingerprint === fingerprint) {
    return { metadata: cached.metadata, path, size: fileStat.size };
  }
  let metadata;
  try {
    metadata = JSON.parse(await readFile(metadataPath, 'utf8'));
  } catch {
    return null;
  }
  if (!isMediaMetadata(metadata, storageKey, fileStat.size)) {
    mediaMetadataCache.delete(cacheKey);
    return null;
  }
  mediaMetadataCache.set(cacheKey, { fingerprint, metadata });
  return { metadata, path, size: fileStat.size };
}

export function mediaHeaders(metadata) {
  return {
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'public, max-age=2592000, immutable',
    'Content-Type': 'video/mp4',
    ETag: `"${metadata.sha256}"`,
    'X-ClassicMap-Media-Duration-Ms': String(metadata.durationMs),
    'X-ClassicMap-Media-Encoding-Profile': metadata.encodingProfileVersion,
    'X-ClassicMap-Media-Sha256': metadata.sha256,
  };
}

// 없는 키의 404 를 Cloudflare 가 붙잡아 두면 파일을 넣은 뒤에도 한동안 404 다.
const noStore = { 'Cache-Control': 'no-store' };

async function handleMediaRequest(request, response, storageKey, mediaDirectory) {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    response.writeHead(405, { Allow: 'GET, HEAD' });
    response.end();
    return;
  }
  if (!storageKey) {
    sendError(response, 404, '전곡 파일이 없습니다.', noStore);
    return;
  }
  const asset = await loadMediaAsset(mediaDirectory, storageKey);
  if (!asset) {
    sendError(response, 404, '전곡 파일이 없습니다.', noStore);
    return;
  }
  await sendFile(request, response, asset.path, asset.size, mediaHeaders(asset.metadata));
}

export function createClipServer({
  buildToken = clipBuildToken,
  mediaDirectory = defaultMediaDirectory,
} = {}) {
  return createServer(async (request, response) => {
    // 전곡 파일은 GET 으로 만들지 않는다. 600초 클립 검사와 사이드카 재검증도 타지 않는다.
    const mediaKey = parseMediaPath(request.url);
    if (mediaKey !== undefined) {
      try {
        await handleMediaRequest(request, response, mediaKey, mediaDirectory);
      } catch {
        if (!response.headersSent) {
          sendError(response, 500, '전곡 파일을 읽지 못했습니다.', noStore);
        } else {
          response.destroy();
        }
      }
      return;
    }

    if (request.method !== 'GET') {
      response.writeHead(405, { Allow: 'GET' });
      response.end();
      return;
    }

    try {
      const clipRequest = parseClipRequest(request.url ?? '/');
      const identity = createClipIdentity(clipRequest, encodingProfileVersion);
      let asset = await loadExistingAsset(identity);
      if (!asset) {
        if (!isBuildAuthorized(request.headers.authorization, buildToken)) {
          sendError(response, 404, '준비된 클립 자산이 없습니다.');
          return;
        }
        asset = await buildClip(clipRequest);
      }
      await sendClip(request, response, asset);
    } catch (error) {
      const message = error instanceof Error ? error.message : '영상 구간을 준비하지 못했습니다.';
      sendError(response, error instanceof SourceStorageFullError ? 507 : 502, message);
    }
  });
}

const currentFile = pathToFileURL(fileURLToPath(import.meta.url)).href;
const entryFile = process.argv[1] ? pathToFileURL(resolve(process.argv[1])).href : '';
if (currentFile === entryFile) {
  prepareCookies()
    .then(() => {
      const server = createClipServer();
      server.listen(port, host, () => {
        console.info(`ClassicMap video clipper is listening on ${host}:${port}`);
      });
    })
    .catch((error) => {
      console.error('쿠키를 준비하지 못했습니다.', error);
      process.exitCode = 1;
    });
}

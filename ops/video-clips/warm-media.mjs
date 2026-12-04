// 전곡 파일을 공개 주소로 끝까지 받아 Cloudflare 캐시를 데운다. 공개(--publish) 전에 손으로 돌린다.
//
// 파일마다: 전체 GET(바이트 수·sha256 대조) → cf-cache-status 가 HIT 이면 중간 Range 로 한 번 더
// HIT 확인 → warmedAt 기록. MISS 면 간격을 두고 다시 받는다. DYNAMIC·BYPASS·헤더 없음은 캐시가
// 안 되는 경로라 바로 실패다. 동시성은 1 이다(집 회선 업로드를 한 파일씩 쓴다).

import { createHash } from 'node:crypto';
import { readFile, rename, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const USER_AGENT = 'classicmap-warm-media/1';
const RETRYABLE_STATUSES = new Set(['MISS', 'EXPIRED', 'REVALIDATED', 'UPDATING', 'STALE']);

/** cf-cache-status 를 hit·retry·fail 로 나눈다. */
export function classifyCacheStatus(raw) {
  const status = typeof raw === 'string' ? raw.trim().toUpperCase() : '';
  if (status === 'HIT') {
    return 'hit';
  }
  if (RETRYABLE_STATUSES.has(status)) {
    return 'retry';
  }
  return 'fail';
}

async function readWhole(response) {
  const hash = createHash('sha256');
  let bytes = 0;
  for await (const chunk of response.body) {
    hash.update(chunk);
    bytes += chunk.length;
  }
  return { bytes, sha256: hash.digest('hex') };
}

/**
 * 파일 하나를 데운다. 성공하면 warmedAt(ISO)을 돌려준다. `fetchImpl`·`sleep`·`now` 는 시험용이다.
 */
export async function warmOne(
  record,
  {
    fetchImpl = fetch,
    intervalMs = 30_000,
    log = () => undefined,
    now = () => Date.now(),
    sleep = (ms) => new Promise((resolvePromise) => setTimeout(resolvePromise, ms)),
    // HIT 를 기다리는 시간. 첫 전체 GET 이 끝난 뒤부터 센다(468MB 를 집 업로드로 받으면 10분 가깝다).
    timeoutMs = 10 * 60_000,
    // 요청 하나(전체 GET)의 한도
    requestTimeoutMs = 30 * 60_000,
    probeTimeoutMs = 30_000,
  } = {}
) {
  let hitClockStartedAt = null;
  const attempts = [];
  let verified = false;
  for (;;) {
    const requestStartedAt = now();
    const response = await fetchImpl(record.publicUrl, {
      headers: { 'User-Agent': USER_AGENT },
      signal: AbortSignal.timeout(requestTimeoutMs),
    });
    const cacheStatus = response.headers.get('cf-cache-status');
    if (response.status !== 200) {
      await response.body?.cancel();
      throw Object.assign(new Error(`HTTP ${response.status}`), { attempts });
    }
    const { bytes, sha256 } = await readWhole(response);
    const attempt = {
      bytes,
      cacheStatus,
      seconds: Math.round((now() - requestStartedAt) / 100) / 10,
    };
    attempts.push(attempt);
    hitClockStartedAt ??= now();
    log(`  GET ${cacheStatus ?? '헤더 없음'} ${(bytes / 1e6).toFixed(1)}MB ${attempt.seconds}초`);
    if (bytes !== record.fileSize) {
      throw Object.assign(
        new Error(`받은 크기 ${bytes} 가 fileSize ${record.fileSize} 와 다릅니다.`),
        {
          attempts,
        }
      );
    }
    if (!verified) {
      if (sha256 !== record.sha256) {
        throw Object.assign(new Error('받은 파일의 sha256 이 다릅니다.'), { attempts });
      }
      verified = true;
    }

    const kind = classifyCacheStatus(cacheStatus);
    if (kind === 'fail') {
      throw Object.assign(
        new Error(`캐시되지 않는 응답입니다. (cf-cache-status: ${cacheStatus ?? '없음'})`),
        { attempts }
      );
    }
    if (kind === 'hit') {
      // 중간부터 듣는 요청도 캐시에서 나오는지 본다.
      const middle = Math.floor(record.fileSize / 2);
      const probe = await fetchImpl(record.publicUrl, {
        headers: { Range: `bytes=${middle}-${middle}`, 'User-Agent': USER_AGENT },
        signal: AbortSignal.timeout(probeTimeoutMs),
      });
      await probe.body?.cancel();
      const probeStatus = probe.headers.get('cf-cache-status');
      attempts.push({
        cacheStatus: probeStatus,
        range: `${middle}-${middle}`,
        status: probe.status,
      });
      log(`  Range 중간 ${probe.status} ${probeStatus ?? '헤더 없음'}`);
      if (probe.status === 206 && classifyCacheStatus(probeStatus) === 'hit') {
        return { attempts, warmedAt: new Date(now()).toISOString() };
      }
    }
    if (now() - hitClockStartedAt + intervalMs > timeoutMs) {
      throw Object.assign(
        new Error(`${Math.round(timeoutMs / 1000)}초 안에 HIT 가 되지 않았습니다.`),
        {
          attempts,
        }
      );
    }
    await sleep(intervalMs);
  }
}

export function parseArgs(argv) {
  const options = {
    intervalSeconds: 30,
    only: null,
    out: null,
    report: null,
    requestTimeoutSeconds: 1800,
    timeoutSeconds: 600,
  };
  for (let index = 0; index < argv.length; index += 1) {
    const name = argv[index];
    const value = argv[index + 1];
    if (value === undefined || value.startsWith('--')) {
      throw new Error(`${name} 값이 없습니다.`);
    }
    index += 1;
    switch (name) {
      case '--bundle':
        options.bundle = value;
        break;
      case '--out':
        options.out = value;
        break;
      case '--report':
        options.report = value;
        break;
      case '--only':
        options.only = new Set(value.split(',').filter(Boolean));
        break;
      case '--interval-seconds':
      case '--timeout-seconds':
      case '--request-timeout-seconds': {
        const number = Number(value);
        if (!Number.isFinite(number) || number <= 0) {
          throw new Error(`${name} 는 양수여야 합니다: ${value}`);
        }
        const key = name.slice(2).replace(/-([a-z])/g, (_, letter) => letter.toUpperCase());
        options[key] = number;
        break;
      }
      default:
        throw new Error(`모르는 옵션입니다: ${name}`);
    }
  }
  if (!options.bundle) {
    throw new Error('--bundle 이 필요합니다.');
  }
  options.out ??= options.bundle;
  return options;
}

async function writeAtomic(path, text) {
  const tempPath = `${path}.${process.pid}.tmp`;
  await writeFile(tempPath, text, 'utf8');
  await rename(tempPath, path);
}

async function main(argv) {
  const options = parseArgs(argv);
  const bundlePath = resolve(options.bundle);
  const records = (await readFile(bundlePath, 'utf8'))
    .split('\n')
    .filter((line) => line.trim())
    .map((line) => JSON.parse(line));
  const log = (line) => console.info(line);
  const results = [];
  for (const record of records) {
    if (options.only && !options.only.has(record.storageKey) && !options.only.has(record.videoId)) {
      continue;
    }
    log(`${record.storageKey} (${(record.fileSize / 1e6).toFixed(1)}MB)`);
    try {
      const { attempts, warmedAt } = await warmOne(record, {
        intervalMs: options.intervalSeconds * 1000,
        log,
        requestTimeoutMs: options.requestTimeoutSeconds * 1000,
        timeoutMs: options.timeoutSeconds * 1000,
      });
      record.warmedAt = warmedAt;
      results.push({ attempts, status: 'warmed', storageKey: record.storageKey, warmedAt });
    } catch (error) {
      log(`  실패: ${error.message}`);
      results.push({
        attempts: error.attempts ?? [],
        error: error.message,
        status: 'failed',
        storageKey: record.storageKey,
      });
    }
  }
  // HIT 를 본 줄만 warmedAt 이 바뀐다. 실패한 줄은 그대로 둔다.
  await writeAtomic(
    resolve(options.out),
    records.map((record) => `${JSON.stringify(record)}\n`).join('')
  );
  if (options.report) {
    await writeAtomic(
      resolve(options.report),
      `${JSON.stringify({ finishedAt: new Date().toISOString(), results }, null, 2)}\n`
    );
  }
  const failed = results.filter((result) => result.status === 'failed').length;
  log(JSON.stringify({ failed, warmed: results.length - failed }));
  return failed === 0 ? 0 : 1;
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

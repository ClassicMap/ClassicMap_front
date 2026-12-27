/**
 * 읽기 요청(GET)의 첫 답이 제때 오지 않으면 끊고 한 번 더 묻는다.
 *
 * 서버는 늘 0.1초 안에 답하지만, 사이의 통로가 가끔 요청 하나를 몇 초에서 몇십 초씩 붙잡는다(630번에 9번꼴).
 * 그때 새로 물으면 바로 답이 온다. 그대로 기다리면 화면이 비거나 반쯤 그려진 채로 남는다.
 *
 * 재는 것은 첫 답(헤더)까지다. 답이 오기 시작한 뒤에는 끊지 않아서 느린 회선에서 큰 목록을 받다가 잘리지 않는다.
 * 쓰기 요청은 끊지도 다시 보내지도 않는다. 서버가 이미 처리했는데 답만 늦은 것이면 두 번 적히기 때문이다
 */

/** 처음 물었을 때 기다리는 시간 */
const FIRST_WAIT_MS = 8_000;
/** 다시 물었을 때는 더 기다린다. 서버가 정말 느린 것이면 또 일찍 끊어도 나아지지 않는다 */
const SECOND_WAIT_MS = 20_000;

/** 정한 시간 안에 서버가 답을 시작하지 않은 요청 */
export class ApiNoAnswerError extends Error {
  constructor(url: string, waitedMs: number) {
    super(`API did not answer within ${waitedMs} ms: ${url}`);
    this.name = 'ApiNoAnswerError';
  }
}

export interface AnswerWaits {
  firstMs: number;
  secondMs: number;
}

/** 첫 답이 `waitMs` 안에 오면 그 응답. 넘으면 요청을 끊고 `ApiNoAnswerError` */
async function answerWithin(url: string, options: RequestInit, waitMs: number): Promise<Response> {
  const controller = new AbortController();
  const stop = () => controller.abort();
  // 부른 쪽이 그만두면 같이 끊는다
  const outer = options.signal;
  if (outer?.aborted) stop();
  outer?.addEventListener('abort', stop, { once: true });
  let late = false;
  const timer = setTimeout(() => {
    late = true;
    stop();
  }, waitMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } catch (error) {
    throw late ? new ApiNoAnswerError(url, waitMs) : error;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * `fetch` 와 같은 응답을 준다. GET 은 첫 답이 늦거나 연결이 끊기면 한 번 더 묻고, 두 번째도 안 되면 그 오류를 던진다.
 * 404·500 같은 답은 서버가 답한 것이라 그대로 돌려준다
 */
export async function fetchAnswer(
  url: string,
  options: RequestInit = {},
  waits: AnswerWaits = { firstMs: FIRST_WAIT_MS, secondMs: SECOND_WAIT_MS }
): Promise<Response> {
  if ((options.method ?? 'GET').toUpperCase() !== 'GET') return fetch(url, options);
  try {
    return await answerWithin(url, options, waits.firstMs);
  } catch (error) {
    if (options.signal?.aborted) throw error;
    return answerWithin(url, options, waits.secondMs);
  }
}

import { randomBytes } from 'node:crypto';
import type { BridgeConfig } from './bridge';
import { ContractError, count, id, record } from './contracts';
import {
  parseGuestCards,
  parseGuestDraft,
  parseGuestExam,
  parseGuestExamResult,
  parseGuestParts,
  parseGuestQuiz,
  parseGuestQuizResult,
  parseGuestTests,
  parseGuestTopics,
} from './guest-contracts';

export function guestCookie(url: URL, value: string) {
  return `toeic_web_guest=${value}; HttpOnly; SameSite=Strict; Path=/api/frontend/guest${value ? '' : '; Max-Age=0'}${url.protocol === 'https:' ? '; Secure' : ''}`;
}

function check(ok: boolean): asserts ok {
  if (!ok) throw new ContractError('guest.request');
}

function fields(value: unknown, ...names: string[]) {
  const row = record(value);
  check(
    Object.keys(row).length === names.length && names.every((name) => Object.hasOwn(row, name)),
  );
  return row;
}

function answers(value: unknown, quiz: boolean) {
  check(Array.isArray(value) && (quiz ? value.length === 20 : value.length <= 200));
  const ids = new Set<string>();
  for (const answer of value) {
    const { questionId, selectedOption } = fields(answer, 'questionId', 'selectedOption');
    const key = id(questionId);
    check(!ids.has(key));
    ids.add(key);
    check(
      (!quiz && selectedOption === null) || ['A', 'B', 'C', 'D'].some((v) => v === selectedOption),
    );
  }
}

function query(params: URLSearchParams, ...keys: string[]) {
  params.forEach((value, key) => {
    check(keys.includes(key) && params.getAll(key).length === 1);
    if (key === 'page' || key === 'size') {
      check(/^[1-9]\d*$/.test(value) && Number.isSafeInteger(Number(value)));
      if (key === 'size') check(Number(value) <= 50);
    } else id(value);
  });
}

type ReplyParser = (value: unknown) => unknown;

// Bind each response parser to its validated request before contacting the Gateway.
function prepare(
  operation: string,
  params: URLSearchParams,
  body: unknown,
): ReplyParser | undefined {
  switch (operation) {
    case 'GET guest/learning/topics':
      query(params, 'page', 'size');
      return parseGuestTopics;
    case 'GET guest/exam/tests':
      query(params, 'page', 'size', 'keyword');
      return parseGuestTests;
    case 'GET guest/exam/parts': {
      query(params, 'testId');
      const testId = id(params.get('testId'));
      return (value) => {
        const result = parseGuestParts(value);
        check(result.testId === testId);
        return result;
      };
    }
    case 'POST guest/learning/start':
      id(fields(body, 'topicId').topicId);
      return parseGuestCards;
    case 'POST guest/learning/quiz': {
      const { sessionId, vocabularyIds } = fields(body, 'sessionId', 'vocabularyIds');
      id(sessionId);
      check(Array.isArray(vocabularyIds) && vocabularyIds.length === 20);
      const ids = vocabularyIds.map((v) => id(v));
      check(new Set(ids).size === ids.length);
      return (value) => parseGuestQuiz(value, ids);
    }
    case 'POST guest/learning/submit': {
      const input = fields(body, 'sessionId', 'answers');
      id(input.sessionId);
      answers(input.answers, true);
      return parseGuestQuizResult;
    }
    case 'POST guest/exam/start': {
      const input = fields(body, 'testId', 'part', 'durationSeconds');
      id(input.testId);
      const part = count(input.part);
      const duration = count(input.durationSeconds);
      check(part >= 1 && part <= 7 && duration >= 300 && duration <= 10800);
      return (value) => {
        const result = parseGuestExam(value, part);
        check(Date.parse(result.deadlineAt) - Date.parse(result.serverTime) === duration * 1000);
        return result;
      };
    }
    case 'POST guest/exam/draft': {
      const input = fields(body, 'sessionId', 'version', 'answers');
      id(input.sessionId);
      answers(input.answers, false);
      const version = count(input.version);
      check(version > 0);
      return (value) => {
        const result = parseGuestDraft(value);
        check(result.version === version);
        return result;
      };
    }
    case 'POST guest/exam/submit': {
      const input = fields(body, 'sessionId', 'answers');
      id(input.sessionId);
      answers(input.answers, false);
      return (value) => {
        // The bridge is stateless. The client also checks this total against its Part.
        const r = record(value);
        const total = count(r.correctCount) + count(r.wrongCount) + count(r.unansweredCount);
        return parseGuestExamResult(value, total);
      };
    }
  }
}

const failures: Record<number, [string, string]> = {
  400: ['VALIDATION_ERROR', 'Dữ liệu lượt thử không hợp lệ.'],
  401: ['GUEST_UNAUTHORIZED', 'Không thể xác nhận lượt thử. Hãy bắt đầu lượt mới.'],
  403: ['GUEST_FORBIDDEN', 'Không thể thực hiện thao tác này.'],
  404: ['NOT_FOUND', 'Không tìm thấy nội dung hoặc lượt thử.'],
  409: ['GUEST_CONFLICT', 'Dữ liệu lượt thử đã thay đổi.'],
  410: ['GUEST_EXPIRED', 'Lượt thử không còn khả dụng. Hãy bắt đầu lượt mới.'],
  429: ['RATE_LIMITED', 'Đã đạt giới hạn yêu cầu. Vui lòng thử lại sau.'],
  503: ['DEPENDENCY_UNAVAILABLE', 'Chức năng dùng thử tạm thời gián đoạn. Vui lòng thử lại sau.'],
};

export async function guestBridge(
  request: Request,
  path: string,
  body: unknown,
  cookie: string,
  upstream: URL,
  config: BridgeConfig,
  headers: Headers,
) {
  const reply = (status: number, value: unknown) =>
    new Response(JSON.stringify(value), { status, headers });
  const fail = (status: number, [code, message] = failures[status]) =>
    reply(status, { code, message });
  const url = new URL(request.url);
  const { method } = request;
  const post = method === 'POST';
  let parse: ReplyParser | undefined;
  try {
    check(url.pathname === '/api/frontend/' + path);
    if (post) {
      check(!url.search);
      check(
        request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() ===
          'application/json',
      );
    }
    parse = prepare(method + ' ' + path, url.searchParams, body);
  } catch {
    return fail(400);
  }
  if (!parse) return fail(501, ['CONTRACT_BLOCKED', 'Thao tác này không được hỗ trợ.']);
  if (
    !(path.startsWith('guest/learning/') ? config.guestFlashcardsEnabled : config.guestPartEnabled)
  )
    return fail(503, ['GUEST_DISABLED', 'Chức năng dùng thử đang tạm dừng.']);

  let secret = '';
  if (post) {
    if (/^[A-Za-z0-9_-]{43}$/.test(cookie)) secret = cookie;
    else if (path.endsWith('/start')) secret = randomBytes(32).toString('base64url');
    else return fail(404);
  }
  try {
    // Do not reuse member headers, access tokens, idempotency keys or browser-supplied secrets.
    const res = await (config.fetcher ?? fetch)(
      `${upstream.href.replace(/\/$/, '')}/${path}${url.search}`,
      {
        method,
        redirect: 'error',
        cache: 'no-store',
        signal: AbortSignal.timeout(20_000),
        headers: {
          Accept: 'application/json',
          ...(post ? { 'Content-Type': 'application/json', 'X-Guest-Secret': secret } : {}),
        },
        ...(post ? { body: JSON.stringify(body) } : {}),
      },
    );
    const value: unknown = await res.json().catch(() => null);
    if (res.status !== 200) {
      // Do not echo internal error details, upstream cookies or headers.
      if (res.status === 429) {
        const delay = res.headers.get('retry-after');
        if (delay && /^\d{1,6}$/.test(delay)) headers.set('Retry-After', delay);
      }
      if (res.status === 409 && value && typeof value === 'object' && 'code' in value) {
        if (value.code === 'PART_UNAVAILABLE')
          return fail(409, [value.code, 'Part này không còn khả dụng.']);
        if (value.code === 'TOPIC_UNAVAILABLE')
          return fail(409, [value.code, 'Chủ đề này hiện chưa đủ 20 từ. Hãy chọn chủ đề khác.']);
        if (value.code === 'STALE_DRAFT') return fail(409, [value.code, 'Đã có bản nháp mới hơn.']);
        if (path === 'guest/exam/draft') {
          if (value.code === 'DEADLINE_PASSED')
            return fail(409, [value.code, 'Đã hết giờ làm bài.']);
          if (value.code === 'ALREADY_SUBMITTED')
            return fail(409, [value.code, 'Bài đã được nộp.']);
        }
      }
      return fail(Object.hasOwn(failures, res.status) ? res.status : 503);
    }
    const result = parse(value);
    if (secret && JSON.stringify(result).includes(secret)) throw new ContractError('guest.secret');
    if (secret && secret !== cookie) headers.append('Set-Cookie', guestCookie(url, secret));
    return reply(200, result);
  } catch (error) {
    if (error instanceof ContractError)
      return fail(502, ['INVALID_GATEWAY_RESPONSE', 'Dữ liệu lượt thử không hợp lệ.']);
    return fail(503);
  }
}

import assert from 'node:assert/strict';
import { test } from 'node:test';
import guestExamples from '@toeic/contracts/guest/examples.cjs';
import { GET, POST } from '../../apps/web/src/app/api/frontend/[...path]/route';
import { trials, trialAccess } from '../../apps/web/src/lib/integration/public-access';
import {
  parseGuestCards,
  parseGuestQuiz,
} from '../../apps/web/src/lib/integration/guest-contracts';
import {
  handleBridge,
  requiredRoles,
  type BridgeConfig,
} from '../../apps/web/src/lib/integration/bridge';
import {
  ContractError,
  matchingId,
  mediaUrl,
  page,
  parseAudit,
  parseLesson,
  parseQuestion,
  parseSessionUser,
  parseTest,
  parseTopic,
  parseUser,
  parseWord,
  segment,
} from '../../apps/web/src/lib/integration/contracts';
import {
  attemptElapsedSeconds,
  parseAttempt,
  remainingTime,
} from '../../apps/web/src/lib/integration/attempt-contract';
import { examWritesEnabled, isExamMutation } from '../../apps/web/src/lib/integration/exam-access';
import {
  cmsContentWritesEnabled,
  MAX_VOCABULARY_IMPORT_BYTES,
  vocabularyDuplicateCheckPath,
  vocabularyWorkbookImportPath,
} from '../../apps/web/src/lib/integration/cms-access';
import { query } from '../../apps/web/src/lib/integration/query';
import {
  GatewayError,
  gateway,
  mutationOutcomeUnknown,
  validationFields,
} from '../../apps/web/src/lib/integration/client';
import {
  examApi,
  learningApi,
  analyticsApi,
} from '../../apps/web/src/lib/integration/repositories';
import { parseVocabularySession } from '../../apps/web/src/lib/integration/vocabulary-session';
import { personalLearningApi } from '../../apps/web/src/lib/integration/personal-learning';
import {
  isPersonalLearningMutation,
  isPersonalLearningRoute,
} from '../../apps/web/src/lib/integration/personal-learning-access';
import {
  contentApi,
  bankApi,
  getVocabularyLookupFailure,
  MAX_TOPIC_VOCABULARY_ASSIGNMENT_SIZE,
  parseContent,
  parseGroup,
  emptyQuestion,
} from '../../apps/admin-cms/src/lib/integration/content-api';
import { vocabularySessions } from '../../apps/web/src/lib/integration/vocabulary-session';
import { cmsApi } from '../../apps/admin-cms/src/lib/integration/repositories';
import { topicErrorMessage } from '../../apps/admin-cms/src/lib/integration/topic-errors';
import { parseLessonMarkdown, safeMarkdownHref } from '../../apps/web/src/lib/learning/markdown';
import {
  wireUser as user,
  wireWord,
  wireTopic,
  wireLesson,
  wireTest,
  wireAttempt,
  wirePage,
} from './frontend-wire-fixtures';

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const req = (
  path: string,
  method = 'GET',
  body?: unknown,
  cookie = 'toeic_web_access=unit-access; toeic_web_refresh=unit-refresh',
  extra: Record<string, string> = {},
) =>
  new Request(`http://localhost:3006/api/frontend/${path}`, {
    method,
    headers: {
      cookie,
      origin: 'http://localhost:3006',
      'Content-Type': 'application/json',
      ...extra,
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
const cfg = (fetcher: typeof fetch, extra: Partial<BridgeConfig> = {}): BridgeConfig => ({
  app: 'web',
  enabled: true,
  environment: 'local',
  gatewayUrl: 'http://127.0.0.1:3999/api/v1',
  fetcher,
  ...extra,
});
const bridge = (
  path: string,
  method: string,
  body: unknown,
  c: BridgeConfig,
  extra: Record<string, string> = {},
) =>
  handleBridge(
    req(
      path,
      method,
      body,
      c.app === 'cms' ? 'toeic_cms_access=unit-access; toeic_cms_refresh=unit-refresh' : undefined,
      extra,
    ),
    path.split('/'),
    c,
  );
const guestFlags = { guestFlashcardsEnabled: true, guestPartEnabled: true };
const guestKey = 'a'.repeat(43);
const guestJar = `toeic_web_guest=${guestKey}; toeic_web_access=member; toeic_web_refresh=refresh`;

for (const flow of ['learning', 'exam'] as const) {
  test(
    'web rollout keeps the other flow independent when draining or closing ' + flow,
    async (t) => {
      const original = process.env;
      const trial = flow === 'learning' ? trials.flashcards : trials.part;
      const beforeLearning = { ...trials.flashcards };
      const beforeExam = { ...trials.part };
      t.after(() => {
        Object.assign(trials.flashcards, beforeLearning);
        Object.assign(trials.part, beforeExam);
        process.env = original;
      });
      Object.assign(trials.flashcards, trialAccess('on'));
      Object.assign(trials.part, trialAccess('on'));
      process.env = {
        ...original,
        NEXT_PUBLIC_DATA_MODE: 'api',
        FRONTEND_API_ENV: 'local',
        FRONTEND_GATEWAY_URL: 'http://localhost:3000/api/v1',
      };
      const upstream = t.mock.method(globalThis, 'fetch', async () =>
        json({ code: 'RATE_LIMITED' }, 429),
      );
      for (const mode of ['on', 'drain', 'off']) {
        Object.assign(trial, trialAccess(mode));
        for (const { path, request } of Object.values(guestExamples)) {
          const [method, suffix] = path.split(' ');
          const route = 'guest/' + suffix;
          const query =
            method === 'GET'
              ? '?' +
                new URLSearchParams(
                  Object.entries(request).map(([key, value]) => [key, String(value)]),
                )
              : '';
          const before = upstream.mock.callCount();
          const webRoute = method === 'GET' ? GET : POST;
          const response = await webRoute(
            req(route + query, method, method === 'POST' ? request : undefined, guestJar),
            { params: { path: route.split('/') } },
          );
          const allowed =
            !suffix.startsWith(flow + '/') ||
            mode === 'on' ||
            (mode === 'drain' && /\/(quiz|draft|submit)$/.test(suffix));
          assert.equal(upstream.mock.callCount(), before + Number(allowed), mode + ' ' + path);
          assert.equal(response.status, allowed ? 429 : 503);
          if (!allowed) assert.equal((await response.json()).code, 'GUEST_DISABLED');
        }
      }
    },
  );
}

const guest = (
  target: string,
  method: string,
  body: unknown,
  c: BridgeConfig,
  cookie = guestJar,
  extra: Record<string, string> = {},
) => handleBridge(req(target, method, body, cookie, extra), target.split('?')[0].split('/'), c);

for (const [operation, sample] of Object.entries(guestExamples)) {
  test('guest bridge D02: ' + operation, async () => {
    const [method, route] = sample.path.split(' ');
    const post = method === 'POST';
    const path = 'guest/' + route;
    const target = post
      ? path
      : path +
        '?' +
        new URLSearchParams(
          Object.entries(sample.request).map(([key, value]) => [key, String(value)]),
        );
    const body = post ? sample.request : undefined;
    let calls = 0;
    const c = cfg(async (url, init) => {
      calls++;
      assert.equal(String(url), 'http://127.0.0.1:3999/api/v1/' + target);
      assert.equal(init?.method, method);
      assert.equal(init?.cache, 'no-store');
      assert.equal(init?.redirect, 'error');
      assert.equal(init?.body, post ? JSON.stringify(body) : undefined);
      const headers = new Headers(init?.headers);
      for (const name of ['Authorization', 'Cookie', 'Idempotency-Key'])
        assert.equal(headers.has(name), false);
      assert.equal(headers.get('X-Guest-Secret'), post ? guestKey : null);
      return json(sample.response);
    }, guestFlags);
    const r = await guest(target, method, body, c, guestJar, {
      authorization: 'Bearer injected',
      'x-guest-secret': 'b'.repeat(43),
      'idempotency-key': 'member',
    });
    assert.equal(r.status, 200);
    assert.equal(r.headers.get('set-cookie'), null);
    assert.match(r.headers.get('cache-control') ?? '', /no-store/);
    assert.deepEqual(await r.json(), sample.response);
    assert.equal((await guest(target, method, body, { ...c, app: 'cms' })).status, 501);
    assert.equal((await guest(path, post ? 'GET' : 'POST', undefined, c)).status, 501);
    assert.equal((await guest(path + '/extra', method, body, c)).status, 501);
    const off = route.startsWith('learning/')
      ? { guestFlashcardsEnabled: false }
      : { guestPartEnabled: false };
    assert.equal((await guest(target, method, body, { ...c, ...off })).status, 503);
    if (post) {
      assert.equal(
        (await guest(path, method, body, c, guestJar, { origin: 'https://other.invalid' })).status,
        403,
      );
      assert.equal((await guest(path + '?mode=FULL', method, body, c)).status, 400);
      assert.equal(
        (await guest(path, method, { ...body, ...sample.forbiddenRequest }, c)).status,
        400,
      );
    } else {
      const forbidden = Object.keys(sample.forbiddenRequest)[0];
      assert.equal((await guest(target + '&' + forbidden + '=1', method, body, c)).status, 400);
      assert.equal(
        (await guest(target + '&' + Object.keys(sample.request)[0] + '=2', method, body, c)).status,
        400,
      );
    }
    assert.equal(calls, 1);
    const leaky = cfg(
      async () => json({ ...Object(sample.response), ...sample.forbiddenResponse }),
      guestFlags,
    );
    const unsafe = await guest(target, method, body, leaky);
    assert.equal(unsafe.status, 502);
    assert.equal((await unsafe.json()).code, 'INVALID_GATEWAY_RESPONSE');
  });
}

test('guest input is validated before upstream calls and membership cannot enable disabled flows', async () => {
  let calls = 0;
  const c = cfg(async () => {
    calls++;
    return json({});
  }, guestFlags);
  const post = (route: string, body: unknown, headers: Record<string, string> = {}) =>
    guest('guest/' + route, 'POST', body, c, guestJar, headers);
  for (const path of [
    'exam/parts',
    'exam/parts?testId=%20',
    'exam/tests?page=0',
    'exam/tests?size=51',
    'learning/topics?size=2.1',
    'learning/topics?keyword=extra',
    'learning/topics?pa%67e=1&page=2',
  ])
    assert.equal((await guest('guest/' + path, 'GET', undefined, c)).status, 400);
  for (const part of [[1], 1.2, '1', 0, 8])
    assert.equal(
      (await post('exam/start', { ...guestExamples.startExam.request, part })).status,
      400,
    );
  const ans = { questionId: 'r1', selectedOption: 'A' };
  for (const answers of [
    [ans, { ...ans, selectedOption: 'B' }],
    [{ ...ans, isCorrect: true }],
    [{ ...ans, selectedOption: 'E' }],
    Array(201).fill(ans),
  ])
    assert.equal((await post('exam/submit', { sessionId: 's', answers })).status, 400);
  assert.equal(
    (await post('learning/quiz', { sessionId: 's', vocabularyIds: Array(20).fill('same') })).status,
    400,
  );
  assert.equal((await post('learning/submit', { sessionId: 's', answers: [ans] })).status, 400);
  assert.equal(
    (await post('learning/start', { topicId: 't' }, { 'content-type': 'text/plain' })).status,
    400,
  );
  assert.equal(
    (await post('learning/start', { topicId: 't' }, { 'content-length': '2000000' })).status,
    413,
  );
  assert.equal(
    (
      await guest(
        'guest/exam/tests',
        'GET',
        undefined,
        cfg(c.fetcher!, { writesEnabled: true, examWritesEnabled: true }),
      )
    ).status,
    503,
  );
  assert.equal(
    (
      await guest('guest/exam/draft', 'POST', guestExamples.saveDraft.request, c, '', {
        'X-Guest-Secret': guestKey,
      })
    ).status,
    404,
  );
  assert.equal(calls, 0);
});

test('guest exam binds responses to the requested test, Part, duration and draft version', async () => {
  const { parts, startExam, saveDraft, submitExam } = guestExamples;
  const cases = [
    ['parts?testId=other', undefined, parts.response],
    ['start', { ...startExam.request, part: 5 }, startExam.response],
    ['start', { ...startExam.request, durationSeconds: 300 }, startExam.response],
    ['draft', saveDraft.request, { version: 2 }],
    [
      'submit',
      submitExam.request,
      { correctCount: 6, wrongCount: 3, unansweredCount: 1, accuracy: 6 / 9 },
    ],
  ] as const;
  for (const [route, body, response] of cases) {
    const c = cfg(async () => json(response), { guestPartEnabled: true });
    const result = await guest('guest/exam/' + route, body ? 'POST' : 'GET', body, c);
    assert.equal(result.status, 502, route);
    assert.equal(result.headers.get('set-cookie'), null);
  }
});

test('guest exam draft signals deadline or previous submission without forwarding error details', async () => {
  for (const code of ['DEADLINE_PASSED', 'ALREADY_SUBMITTED', 'STALE_DRAFT', 'UNKNOWN']) {
    const c = cfg(async () => json({ code, message: 'private', details: guestKey }, 409), {
      guestPartEnabled: true,
    });
    const r = await guest('guest/exam/draft', 'POST', guestExamples.saveDraft.request, c);
    assert.equal(r.status, 409);
    const error = await r.json();
    assert.equal(error.code, code === 'UNKNOWN' ? 'GUEST_CONFLICT' : code);
    assert.deepEqual(Object.keys(error).sort(), ['code', 'message']);
    assert.doesNotMatch(error.message, /private/);
  }
});

test('guest learning rejects changed topics and mismatched quizzes without setting a session', async () => {
  const c = cfg(
    async (url) => {
      if (String(url).endsWith('/start'))
        return json({ code: 'TOPIC_UNAVAILABLE', message: 'private details' }, 409);
      const { vocabularies } = parseGuestCards(guestExamples.startLearning.response);
      const { quiz } = parseGuestQuiz(
        guestExamples.openQuiz.response,
        vocabularies.map(({ vocabularyId }) => vocabularyId),
      );
      return json({ quiz: [{ ...quiz[0], vocabularyId: 'other-topic' }, ...quiz.slice(1)] });
    },
    { guestFlashcardsEnabled: true },
  );
  const stale = await guest(
    'guest/learning/start',
    'POST',
    guestExamples.startLearning.request,
    c,
    '',
  );
  assert.equal(stale.status, 409);
  assert.deepEqual(await stale.json(), {
    code: 'TOPIC_UNAVAILABLE',
    message: 'Chủ đề này hiện chưa đủ 20 từ. Hãy chọn chủ đề khác.',
  });
  assert.equal(stale.headers.get('set-cookie'), null);
  const mismatch = await guest('guest/learning/quiz', 'POST', guestExamples.openQuiz.request, c);
  assert.equal(mismatch.status, 502);
  assert.equal(mismatch.headers.get('set-cookie'), null);
  assert.doesNotMatch(await mismatch.text(), /other-topic/);
});

test('guest secret belongs to the browser and is forgotten on successful web login', async () => {
  const secrets: string[] = [];
  const c = cfg(async (input, init) => {
    const path = new URL(String(input)).pathname;
    if (path.endsWith('/auth/login'))
      return json({ accessToken: 'login-a', refreshToken: 'login-r' });
    if (path.endsWith('/users/me')) return json(user);
    const key = new Headers(init?.headers).get('X-Guest-Secret')!;
    if (path.endsWith('/start')) {
      secrets.push(key);
      return json(guestExamples.startLearning.response);
    }
    return key === secrets[0]
      ? json(guestExamples.openQuiz.response)
      : json({ code: 'NOT_FOUND' }, 404);
  }, guestFlags);
  const jars: string[] = [];
  for (let i = 0; i < 2; i++) {
    const response = await handleBridge(
      new Request('https://localhost:3006/api/frontend/guest/learning/start', {
        method: 'POST',
        headers: {
          origin: 'https://localhost:3006',
          'Content-Type': 'application/json',
          'X-Guest-Secret': guestKey,
        },
        body: JSON.stringify(guestExamples.startLearning.request),
      }),
      ['guest', 'learning', 'start'],
      c,
    );
    assert.equal(response.status, 200);
    const cookie = response.headers.get('set-cookie')!;
    assert.match(
      cookie,
      /^toeic_web_guest=[a-zA-Z0-9_-]{43}; HttpOnly; SameSite=Strict; Path=\/api\/frontend\/guest; Secure$/,
    );
    assert.equal(cookie.split(';')[0], 'toeic_web_guest=' + secrets[i]);
    assert.equal((await response.text()).includes(secrets[i]), false);
    jars.push(cookie.split(';')[0]);
  }
  assert.notEqual(secrets[0], secrets[1]);
  assert.ok(!secrets.includes(guestKey));
  for (const [index, jar] of jars.entries()) {
    const r = await guest('guest/learning/quiz', 'POST', guestExamples.openQuiz.request, c, jar);
    assert.equal(r.status, index === 0 ? 200 : 404);
  }
  const login = await bridge('auth/login', 'POST', {}, c);
  assert.equal(login.status, 200);
  assert.ok(
    login.headers
      .getSetCookie()
      .some(
        (v) =>
          v.startsWith('toeic_web_guest=;') && v.includes('Path=/api/frontend/guest; Max-Age=0'),
      ),
  );
});

test('guest failures never refresh or clear member sessions or forward upstream details', async () => {
  for (const status of [401, 404, 410, 429, 503]) {
    const calls: string[] = [];
    const c = cfg(async (input) => {
      calls.push(String(input));
      return new Response(
        JSON.stringify({ code: 'PRIVATE', message: guestKey, details: { secret: true } }),
        { status, headers: { 'retry-after': '15', 'set-cookie': 'foreign=secret' } },
      );
    }, guestFlags);
    const r = await guest('guest/exam/submit', 'POST', guestExamples.submitExam.request, c);
    assert.equal(calls.length, 1);
    assert.equal(r.status, status);
    assert.equal(r.headers.get('set-cookie'), null);
    assert.equal(r.headers.get('retry-after'), status === 429 ? '15' : null);
    assert.doesNotMatch(await r.text(), new RegExp('PRIVATE|secret|' + guestKey));
  }
});

test('session probe distinguishes no cookie, expired identity and inactive account', async () => {
  let calls = 0;
  const c = cfg(async () => {
    calls++;
    return json({}, 401);
  });
  const probe = (cookie: string, config = c) =>
    handleBridge(req('auth/session', 'GET', undefined, cookie), ['auth', 'session'], config);
  const none = await probe('');
  assert.equal(none.status, 401);
  assert.equal((await none.json()).details.code, 'SESSION_REQUIRED');
  assert.equal(none.headers.has('set-cookie'), false);
  assert.equal(calls, 0);
  const expired = await probe('toeic_web_access=old');
  assert.equal(expired.status, 401);
  assert.equal((await expired.json()).details.code, 'SESSION_EXPIRED');
  assert.equal(expired.headers.getSetCookie().length, 2);
  const inactive = await probe(
    'toeic_web_access=locked',
    cfg(async () => json({ code: 'ACCOUNT_NOT_ACTIVE' }, 403)),
  );
  assert.equal(inactive.status, 403);
  assert.equal((await inactive.json()).details.code, 'ACCOUNT_NOT_ACTIVE');
});

test('API requires explicit local/test configuration; rejects remote production and embedded credentials', async () => {
  for (const extra of [
    { enabled: false },
    { environment: 'production' },
    { gatewayUrl: 'https://production.invalid/api/v1' },
    { gatewayUrl: 'http://u:p@127.0.0.1:3999/api/v1' },
    { gatewayUrl: 'http://localhost:3999/other' },
  ])
    assert.equal(
      (
        await bridge(
          'users/me',
          'GET',
          undefined,
          cfg(async () => {
            throw Error('must not fetch');
          }, extra),
        )
      ).status,
      503,
    );
});
test('cross-origin writes are rejected before fetch', async () => {
  assert.equal(
    (
      await bridge(
        'users/me',
        'PATCH',
        {},
        cfg(async () => {
          throw Error();
        }),
        { origin: 'https://other.invalid' },
      )
    ).status,
    403,
  );
});
test('password recovery honors the browser host and forwards only unauthenticated web requests', async () => {
  const calls: string[] = [];
  const c = cfg(
    async (input, init) => {
      const path = new URL(String(input)).pathname;
      calls.push(path);
      assert.equal(new Headers(init?.headers).has('authorization'), false);
      return path.endsWith('forgot-password')
        ? json({ message: 'If eligible, a password reset email will be sent' }, 202)
        : json({ success: true });
    },
    { writesEnabled: false },
  );
  const headers = { host: '127.0.0.1:3006', origin: 'http://127.0.0.1:3006' };
  const forgot = 'auth/forgot-password';
  const reset = 'auth/reset-password';
  assert.equal((await bridge(forgot, 'POST', { email: user.email }, c, headers)).status, 202);
  assert.equal((await bridge(reset, 'POST', {}, c, headers)).status, 200);
  assert.equal(
    (
      await bridge(forgot, 'POST', {}, c, {
        ...headers,
        origin: 'http://localhost:3006',
        'x-forwarded-host': 'localhost:3006',
      })
    ).status,
    403,
  );
  assert.equal((await bridge(forgot, 'POST', {}, { ...c, app: 'cms' }, headers)).status, 501);
  assert.deepEqual(calls, ['/api/v1/auth/forgot-password', '/api/v1/auth/reset-password']);
});
test('password changes clear only the current app cookies after confirmation', async () => {
  for (const app of ['web', 'cms'] as const) {
    let succeeds = false;
    const c = cfg(
      async (input, init) => {
        const path = new URL(String(input)).pathname;
        assert.match(new Headers(init?.headers).get('authorization') ?? '', /unit-access/);
        if (path.endsWith('users/me')) return json(user);
        assert.match(path, /auth\/change-password$/);
        return succeeds
          ? json({ success: true })
          : json({ code: 'INCORRECT_CURRENT_PASSWORD' }, 400);
      },
      { app, writesEnabled: false },
    );
    const wrong = await bridge('auth/change-password', 'POST', {}, c);
    assert.equal(wrong.status, 400);
    assert.deepEqual(await wrong.json(), {
      code: 'GATEWAY_ERROR',
      details: { code: 'INCORRECT_CURRENT_PASSWORD' },
    });
    assert.equal(wrong.headers.get('set-cookie'), null);
    succeeds = true;
    const changed = await bridge('auth/change-password', 'POST', {}, c);
    assert.equal(changed.status, 200);
    const cookies = changed.headers.getSetCookie();
    assert.equal(cookies.length, 2);
    assert.ok(
      cookies.every((value) => value.startsWith(`toeic_${app}_`) && value.includes('Max-Age=0')),
    );
  }
});
test('empty, traversal, control and demo IDs are rejected', async () => {
  for (const p of ['', '..', 'demo-01', 'local-01', '\u0001'])
    assert.equal(
      (
        await handleBridge(
          req('tests/id'),
          ['tests', p],
          cfg(async () => {
            throw Error();
          }),
        )
      ).status,
      400,
    );
});
test('opaque IDs remain a single encoded segment', async () => {
  let target = '';
  const r = await handleBridge(
    req('tests/id'),
    ['tests', 'a/b ?'],
    cfg(async (input) => {
      target = String(input);
      return json(target.endsWith('users/me') ? user : {});
    }),
  );
  assert.equal(r.status, 200);
  assert.match(target, /a%2Fb%20%3F$/);
});
test('login stores HttpOnly app cookies; browser receives only sanitized user', async () => {
  const r = await bridge(
    'auth/login',
    'POST',
    { email: user.email, password: 'unit' },
    cfg(async (input) =>
      json(
        String(input).endsWith('login')
          ? { accessToken: 'opaque-access', refreshToken: 'opaque-refresh' }
          : user,
      ),
    ),
  );
  assert.equal(r.status, 200);
  const body = await r.text();
  assert.ok(!body.includes('opaque-'));
  assert.equal(parseSessionUser(JSON.parse(body).user).id, user.userId);
  assert.match(r.headers.get('set-cookie')!, /HttpOnly/);
  assert.match(r.headers.get('set-cookie')!, /SameSite=Strict/);
  assert.match(r.headers.get('set-cookie')!, /Path=\/api\/frontend/);
});
test('HTTPS sessions add Secure cookies', async () => {
  const r = await handleBridge(
    new Request('https://localhost:3006/api/frontend/auth/login', {
      method: 'POST',
      headers: { origin: 'https://localhost:3006' },
      body: '{}',
    }),
    ['auth', 'login'],
    cfg(async (input) =>
      json(String(input).endsWith('login') ? { accessToken: 'a', refreshToken: 'r' } : user),
    ),
  );
  assert.match(r.headers.get('set-cookie')!, /Secure/);
});
test('registration works independently of test writes and does not start a session', async () => {
  let calls = 0;
  const config = cfg(
    async () => {
      calls++;
      return json({ user, activationRequired: true });
    },
    { registrationEnabled: true, writesEnabled: false },
  );
  const r = await bridge('auth/register', 'POST', { email: user.email }, config);
  assert.equal(r.status, 201);
  assert.deepEqual(await r.json(), { activationRequired: true });
  assert.equal(r.headers.get('set-cookie'), null);
  assert.equal((await bridge('users/me', 'PATCH', {}, config)).status, 503);
  assert.equal(calls, 1);
});
test('registration and verification respect a disabled registration setting', async () => {
  for (const settings of [{}, { registrationEnabled: false, writesEnabled: true }]) {
    const config = cfg(async () => {
      throw Error('no call');
    }, settings);
    for (const path of ['auth/register', 'auth/verify-email', 'auth/resend-verification'])
      assert.equal((await bridge(path, 'POST', {}, config)).status, 503);
  }
});
test('verification and resend work without auth/session lookup', async () => {
  for (const p of ['verify-email', 'resend-verification']) {
    const r = await bridge(
      `auth/${p}`,
      'POST',
      {},
      cfg(
        async (input, init) => {
          assert.ok(String(input).endsWith(p));
          assert.equal(new Headers(init?.headers).has('Authorization'), false);
          return json({ message: 'ack' });
        },
        { registrationEnabled: true, writesEnabled: false },
      ),
    );
    assert.equal(r.status, 200);
  }
});
test('CMS cannot register or use public student activation routes', async () => {
  assert.equal(
    (
      await bridge(
        'auth/register',
        'POST',
        {},
        cfg(async () => json({}), { app: 'cms', writesEnabled: true }),
      )
    ).status,
    403,
  );
  assert.equal(
    (
      await bridge(
        'auth/verify-email',
        'POST',
        {},
        cfg(async () => json({}), { app: 'cms', writesEnabled: true }),
      )
    ).status,
    501,
  );
});
test('inactive login does not create a browser session', async () => {
  const r = await bridge(
    'auth/login',
    'POST',
    {},
    cfg(async (input) =>
      json(
        String(input).endsWith('login')
          ? { accessToken: 'a', refreshToken: 'r' }
          : { ...user, status: 'INACTIVE' },
      ),
    ),
  );
  assert.equal(r.status, 403);
  assert.match(r.headers.get('set-cookie')!, /Max-Age=0/);
});
test('session validates current backend roles, never query personas', async () => {
  const r = await bridge(
    'auth/session',
    'GET',
    undefined,
    cfg(async () => json({ ...user, roles: ['USER'] })),
  );
  assert.deepEqual((await r.json()).user.roles, ['USER']);
});
test('concurrent expired reads rotate refresh once', async () => {
  let refreshes = 0;
  const c = cfg(async (input, init) => {
    const p = String(input);
    if (p.endsWith('refresh')) {
      refreshes++;
      return json({ accessToken: 'new', refreshToken: 'new-r' });
    }
    return json(
      new Headers(init?.headers).get('Authorization') === 'Bearer new' ? user : {},
      new Headers(init?.headers).get('Authorization') === 'Bearer new' ? 200 : 401,
    );
  });
  const result = await Promise.all([
    bridge('auth/session', 'GET', undefined, c),
    bridge('auth/session', 'GET', undefined, c),
  ]);
  assert.deepEqual(
    result.map((r) => r.status),
    [200, 200],
  );
  assert.equal(refreshes, 1);
});
test('failed refresh clears cookies; network failure preserves recoverable session', async () => {
  for (const network of [false, true]) {
    const r = await bridge(
      'auth/session',
      'GET',
      undefined,
      cfg(async () => {
        if (network) throw Error('network');
        return json({}, 401);
      }),
    );
    assert.equal(r.status, network ? 502 : 401);
    assert.equal(r.headers.has('set-cookie'), !network);
  }
});
test('logout clears local cookies even when server revocation fails', async () => {
  const r = await bridge(
    'auth/logout',
    'POST',
    {},
    cfg(async (input) =>
      json(
        String(input).endsWith('users/me') ? user : {},
        String(input).endsWith('users/me') ? 200 : 500,
      ),
    ),
  );
  assert.equal(r.status, 500);
  assert.match(r.headers.get('set-cookie')!, /Max-Age=0/);
});
test('inactive explicit refresh is rejected', async () => {
  const r = await bridge(
    'auth/refresh',
    'POST',
    {},
    cfg(async (input) =>
      json(
        String(input).endsWith('refresh')
          ? { accessToken: 'a', refreshToken: 'r' }
          : { ...user, status: 'SUSPENDED' },
      ),
    ),
  );
  assert.equal(r.status, 403);
});
test('writes default off; a failed mutation is never replayed', async () => {
  let mutations = 0;
  const fetcher: typeof fetch = async (input, init) => {
    if (init?.method === 'GET' && String(input).endsWith('users/me')) return json(user);
    mutations++;
    return json({}, 401);
  };
  assert.equal((await bridge('users/me', 'PATCH', {}, cfg(fetcher))).status, 503);
  assert.equal(mutations, 0);
  assert.equal(
    (await bridge('users/me', 'PATCH', {}, cfg(fetcher, { writesEnabled: true }))).status,
    401,
  );
  assert.equal(mutations, 1);
});
test('idempotency key reaches only the business request and USER can start attempts', async () => {
  const calls: { path: string; key: string | null }[] = [];
  const r = await bridge(
    `tests/${wireTest.testId}/part-attempts`,
    'POST',
    { parts: [5], durationSeconds: 1800 },
    cfg(
      async (input, init) => {
        calls.push({ path: String(input), key: new Headers(init?.headers).get('Idempotency-Key') });
        return json(
          String(input).endsWith('users/me') ? { ...user, roles: ['USER'] } : wireAttempt(),
        );
      },
      { writesEnabled: true },
    ),
    { 'Idempotency-Key': 'start-key' },
  );
  assert.equal(r.status, 200);
  assert.equal(calls[0].key, null);
  assert.equal(calls[1].key, 'start-key');
  assert.deepEqual(requiredRoles('tests/id/attempts', 'POST'), []);
});

test('student exams work independently of experimental writes without opening other mutations', async () => {
  const paths = [
    [`tests/${wireTest.testId}/attempts`, 'POST'],
    [`tests/${wireTest.testId}/part-attempts`, 'POST'],
    ['attempts/attempt-id/draft', 'PUT'],
    ['attempts/attempt-id/answers/question-id', 'PUT'],
    ['attempts/attempt-id/submit', 'POST'],
  ];
  const calls: string[] = [];
  const config = cfg(
    async (input) => {
      calls.push(String(input));
      return json(
        String(input).endsWith('/users/me') ? { ...user, roles: ['USER'] } : wireAttempt(),
      );
    },
    { writesEnabled: false, examWritesEnabled: true },
  );
  for (const [path, method] of paths) {
    assert.equal(isExamMutation(path, method), true);
    assert.equal((await bridge(path, method, {}, config)).status, 200);
  }
  assert.equal(calls.length, paths.length * 2);
  for (const [path, method] of [
    ['users/me', 'PATCH'],
    ['learning/lessons/lesson-id/complete', 'POST'],
    ['learning/vocabulary-sessions', 'POST'],
    ['auth/register', 'POST'],
  ]) {
    assert.equal(isExamMutation(path, method), false);
    assert.equal((await bridge(path, method, {}, config)).status, 503);
  }
  assert.equal(calls.length, paths.length * 2);
  assert.equal((await bridge('tests', 'POST', {}, config)).status, 501);
  assert.equal(
    (
      await bridge(
        paths[0][0],
        'POST',
        {},
        { ...config, examWritesEnabled: false, writesEnabled: true },
      )
    ).status,
    503,
  );
  assert.equal((await bridge(paths[0][0], 'POST', {}, { ...config, app: 'cms' })).status, 501);
});

test('individual flashcard reviews work for an active web account with experimental writes disabled', async () => {
  const path = 'learning/flashcards/word-id/review';
  const body = { operationId: 'flashcard-review', quality: 3, baseEntityRevision: '1' };
  let reviews = 0;
  const config = cfg(
    async (input, init) => {
      if (String(input).endsWith('/users/me')) return json({ ...user, roles: ['USER'] });
      assert.equal(String(input), `http://127.0.0.1:3999/api/v1/${path}`);
      assert.equal(init?.method, 'POST');
      assert.deepEqual(JSON.parse(String(init?.body)), body);
      reviews++;
      return json({ operationId: body.operationId });
    },
    { writesEnabled: false, examWritesEnabled: false },
  );

  assert.equal((await bridge(path, 'POST', body, config)).status, 200);
  assert.equal((await bridge(path, 'POST', body, { ...config, app: 'cms' })).status, 501);
  assert.equal((await bridge(path, 'GET', undefined, config)).status, 501);
  assert.equal(
    (await handleBridge(req(path, 'POST', body, ''), path.split('/'), config)).status,
    401,
  );
  assert.equal(
    (await bridge(path, 'POST', body, config, { origin: 'https://foreign.invalid' })).status,
    403,
  );
  assert.equal(
    (
      await bridge(path, 'POST', body, {
        ...config,
        fetcher: async () => json({ ...user, status: 'INACTIVE' }),
      })
    ).status,
    403,
  );
  assert.equal(reviews, 1);
});

test('flashcard sessions pass through for active learners with experimental writes disabled', async () => {
  const path = 'learning/flashcard-sessions';
  const session = `${path}/round-id`;
  const start = { topicId: 'topic-id', scope: 'PERSONAL', mode: 'REVIEW', limit: 2 };
  const review = { reviews: [{ vocabularyId: 'word-id', quality: 5 }] };
  const submit = {
    ...review,
    operationId: 'quiz-operation',
    answers: [{ questionId: 'question-id', selectedOption: 'A' }],
  };
  const expected = [
    [path, 'POST', start],
    [session, 'GET', undefined],
    [`${session}/reviews`, 'POST', review],
    [`${session}/submit`, 'POST', submit],
    [`${session}/cancel`, 'POST', undefined],
  ] as const;
  const calls: unknown[] = [];
  const config = cfg(
    async (input, init) => {
      const url = String(input);
      if (url.endsWith('/users/me')) return json({ ...user, roles: ['USER'] });
      calls.push([
        url.replace('http://127.0.0.1:3999/api/v1/', ''),
        init?.method,
        init?.body === undefined ? undefined : JSON.parse(String(init.body)),
      ]);
      if (url.endsWith('/flashcard-sessions'))
        assert.equal(new Headers(init?.headers).get('Idempotency-Key'), 'flashcard-start');
      return json({ success: true });
    },
    { writesEnabled: false },
  );
  for (const [route, method, body] of expected) {
    const response = await bridge(route, method, body, config, {
      'Idempotency-Key': 'flashcard-start',
    });
    assert.equal(response.status, 200);
  }
  assert.deepEqual(calls, expected);
  assert.equal((await bridge(path, 'POST', start, { ...config, app: 'cms' })).status, 501);
  assert.equal((await bridge(session, 'GET', undefined, { ...config, app: 'cms' })).status, 501);
  assert.equal((await bridge(session, 'DELETE', undefined, config)).status, 501);
  assert.equal((await bridge('learning/vocabulary-sessions', 'POST', start, config)).status, 503);
  assert.equal(
    (await bridge(path, 'POST', start, config, { origin: 'https://foreign.invalid' })).status,
    403,
  );
  assert.equal(
    (await handleBridge(req(path, 'POST', start, ''), path.split('/'), config)).status,
    401,
  );
  assert.deepEqual(calls, expected);
});

test('exam write configuration has an explicit read-only override and stays local/test only', () => {
  assert.equal(examWritesEnabled('local'), true);
  assert.equal(examWritesEnabled('test', 'enabled'), true);
  assert.equal(examWritesEnabled('local', 'disabled'), false);
  assert.equal(examWritesEnabled('production', 'enabled'), false);
  assert.equal(examWritesEnabled(undefined, 'enabled'), false);
});

test('exam writes still reject missing sessions, inactive users, foreign origins and upstream ownership failures', async () => {
  const path = `tests/${wireTest.testId}/attempts`;
  let mutations = 0;
  const config = cfg(
    async (input) => {
      if (String(input).endsWith('/users/me')) return json({ ...user, roles: ['USER'] });
      mutations++;
      return json({ message: 'Attempt does not belong to user' }, 403);
    },
    { examWritesEnabled: true },
  );
  const noSession = await handleBridge(req(path, 'POST', {}, ''), path.split('/'), config);
  assert.equal(noSession.status, 401);
  assert.equal(
    (await bridge(path, 'POST', {}, config, { origin: 'https://other.invalid' })).status,
    403,
  );
  assert.equal(mutations, 0);
  assert.equal(
    (
      await bridge(
        path,
        'POST',
        {},
        { ...config, fetcher: async () => json({ ...user, status: 'INACTIVE' }) },
      )
    ).status,
    403,
  );
  assert.equal(mutations, 0);
  assert.equal((await bridge('attempts/other-user/submit', 'POST', {}, config)).status, 403);
  assert.equal(mutations, 1);
});
test('CMS content permissions follow the concrete backend role rules', async () => {
  for (const p of ['learning/admin/lessons', 'question-groups', 'tests']) {
    const r = await bridge(
      p,
      'POST',
      {},
      cfg(
        async (input) =>
          json(
            String(input).endsWith('users/me') ? { ...user, roles: ['USER'] } : { success: true },
          ),
        { app: 'cms', writesEnabled: true },
      ),
    );
    assert.equal(r.status, 403);
  }
  assert.deepEqual(requiredRoles('learning/admin/lessons', 'POST'), ['CONTENT_ADMIN']);
});

test('CMS content CRUD works with account writes disabled', async () => {
  const calls: { path: string; method: string }[] = [];
  const config = cfg(
    async (input, init) => {
      calls.push({ path: String(input), method: init?.method ?? 'GET' });
      return json(
        String(input).endsWith('/users/me')
          ? { ...user, roles: ['USER', 'CONTENT_ADMIN'] }
          : { success: true },
      );
    },
    { app: 'cms', writesEnabled: false, contentWritesEnabled: true },
  );
  for (const collection of [
    'questions',
    'question-groups',
    'tests',
    'learning/admin/lessons',
    'learning/admin/vocabularies',
    'learning/admin/vocabulary-topics',
  ]) {
    for (const method of ['POST', 'PATCH', 'DELETE']) {
      const path = collection + (method === 'POST' ? '' : '/content-id');
      assert.equal((await bridge(path, method, { title: 'Content' }, config)).status, 200);
      assert.deepEqual(calls.at(-1), {
        path: `http://127.0.0.1:3999/api/v1/${path}`,
        method,
      });
    }
  }
  for (const path of [
    'learning/admin/vocabularies/bulk',
    vocabularyWorkbookImportPath,
    'questions/content-id/media/presign',
    'question-groups/content-id/media/presign',
    'learning/vocabularies/content-id/media/presign',
    'learning/vocabularies/content-id/media/confirm',
  ])
    assert.equal((await bridge(path, 'POST', {}, config)).status, 200);
  const topicWordsPath = 'learning/admin/vocabulary-topics/content-id/vocabularies';
  const assignment = { vocabularyIds: ['word-1', 'word-2'] };
  assert.equal((await bridge(topicWordsPath, 'POST', assignment, config)).status, 200);
  assert.deepEqual(calls.at(-1), {
    path: `http://127.0.0.1:3999/api/v1/${topicWordsPath}`,
    method: 'POST',
  });
  assert.equal((await bridge(topicWordsPath, 'DELETE', undefined, config)).status, 200);
  assert.deepEqual(calls.at(-1), {
    path: `http://127.0.0.1:3999/api/v1/${topicWordsPath}`,
    method: 'DELETE',
  });
  const topicWordPath = `${topicWordsPath}/word-1`;
  assert.equal((await bridge(topicWordPath, 'DELETE', undefined, config)).status, 200);
  assert.deepEqual(calls.at(-1), {
    path: `http://127.0.0.1:3999/api/v1/${topicWordPath}`,
    method: 'DELETE',
  });
  const before = calls.length;
  for (const path of ['admin/users/other/roles', 'admin/users/other/status', 'users/me'])
    assert.equal((await bridge(path, 'PATCH', {}, config)).status, 503);
  assert.equal(calls.length, before);
});

test('topic membership changes require the CMS, content writes and CONTENT_ADMIN', async () => {
  const path = 'learning/admin/vocabulary-topics/content-id/vocabularies';
  const fetcher: BridgeConfig['fetcher'] = async (input) => {
    assert.ok(String(input).endsWith('/users/me'));
    return json({ ...user, roles: ['SYSTEM_ADMIN'] });
  };
  const config = cfg(fetcher, { app: 'cms', contentWritesEnabled: true });
  assert.equal((await bridge(path, 'GET', undefined, config)).status, 501);
  assert.equal((await bridge(`${path}/word-1`, 'POST', {}, config)).status, 501);
  for (const [target, method] of [
    [path, 'POST'],
    [path, 'DELETE'],
    [`${path}/word-1`, 'DELETE'],
  ]) {
    const body = method === 'POST' ? { vocabularyIds: ['word-1', 'word-2'] } : undefined;
    assert.equal((await bridge(target, method, body, config)).status, 403);
    assert.equal(
      (await bridge(target, method, body, { ...config, contentWritesEnabled: false })).status,
      503,
    );
    assert.equal((await bridge(target, method, body, { ...config, app: 'web' })).status, 501);
  }
});

test('only the CMS vocabulary query forwards the destination-topic exclusion', () => {
  const params = new URLSearchParams({
    excludeTopicId: 'topic-1',
    topicStatus: 'assigned',
    page: '2',
  });
  assert.equal(query('adminWords', params), 'excludeTopicId=topic-1&topicStatus=assigned&page=2');
  assert.equal(query('words', params), 'page=2');
});

test('CMS content writes enforce role, session, account status and same-origin checks', async () => {
  for (const [roles, path, expected] of [
    [['USER'], 'questions', 403],
    [['USER'], 'tests', 403],
    [['USER'], 'question-groups', 403],
    [['USER'], 'learning/admin/lessons', 403],
    [['USER'], 'learning/admin/vocabularies', 403],
    [['USER'], 'learning/admin/vocabularies/bulk', 403],
    [['USER'], vocabularyWorkbookImportPath, 403],
    [['USER'], 'learning/admin/vocabulary-topics', 403],
    [['SYSTEM_ADMIN'], 'learning/admin/lessons', 403],
    [['SYSTEM_ADMIN'], 'learning/admin/vocabularies', 403],
    [['SYSTEM_ADMIN'], 'learning/admin/vocabularies/bulk', 403],
    [['SYSTEM_ADMIN'], vocabularyWorkbookImportPath, 403],
    [['SYSTEM_ADMIN'], 'learning/admin/vocabulary-topics', 403],
    [['SYSTEM_ADMIN'], 'questions', 403],
    [['SYSTEM_ADMIN'], 'question-groups', 403],
    [['SYSTEM_ADMIN'], 'tests', 403],
  ] as const) {
    let mutations = 0;
    const config = cfg(
      async (input) => {
        if (String(input).endsWith('/users/me')) return json({ ...user, roles });
        mutations++;
        return json({ success: true });
      },
      { app: 'cms', writesEnabled: false, contentWritesEnabled: true },
    );
    assert.equal((await bridge(path, 'POST', {}, config)).status, expected);
    assert.equal(mutations, 0);
  }
  let mutations = 0;
  const config = cfg(
    async (input) => {
      if (String(input).endsWith('/users/me'))
        return json({ ...user, roles: ['CONTENT_ADMIN'], status: 'SUSPENDED' });
      mutations++;
      return json({ success: true });
    },
    { app: 'cms', contentWritesEnabled: true },
  );
  assert.equal((await bridge('questions', 'POST', {}, config)).status, 403);
  assert.equal(
    (await bridge('questions', 'POST', {}, config, { origin: 'https://other.invalid' })).status,
    403,
  );
  assert.equal(
    (await handleBridge(req('questions', 'POST', {}, ''), ['questions'], config)).status,
    401,
  );
  assert.equal(mutations, 0);
});

test('CMS learning and exam content writes require CONTENT_ADMIN while SYSTEM_ADMIN can read', async () => {
  for (const roles of [['SYSTEM_ADMIN'], ['CONTENT_ADMIN'], ['SYSTEM_ADMIN', 'CONTENT_ADMIN']]) {
    const calls: Array<{ path: string; method: string }> = [];
    const config = cfg(
      async (input, init) => {
        const path = new URL(String(input)).pathname.replace('/api/v1/', '');
        if (path === 'users/me') return json({ ...user, roles });
        calls.push({ path, method: init?.method ?? 'GET' });
        return json({ success: true });
      },
      { app: 'cms', writesEnabled: false, contentWritesEnabled: true },
    );
    for (const path of [
      'tests',
      'tests/content-id',
      'tests/content-id/parts',
      'questions/details',
      'question-groups/details',
      'learning/admin/lessons',
      'learning/admin/lessons/content-id',
      'learning/admin/vocabularies',
      'learning/admin/vocabularies/content-id',
      'learning/admin/vocabulary-topics',
      'learning/admin/vocabulary-topics/content-id',
    ]) {
      assert.equal((await bridge(path, 'GET', undefined, config)).status, 200);
      assert.deepEqual(calls.at(-1), { path, method: 'GET' });
    }
    for (const [path, method] of [
      ['tests', 'POST'],
      ['tests/content-id', 'PATCH'],
      ['tests/content-id', 'DELETE'],
      ['questions', 'POST'],
      ['questions/content-id', 'PATCH'],
      ['questions/content-id', 'DELETE'],
      ['questions/content-id/media/presign', 'POST'],
      ['question-groups', 'POST'],
      ['question-groups/content-id', 'PATCH'],
      ['question-groups/content-id', 'DELETE'],
      ['question-groups/content-id/media/presign', 'POST'],
      ['learning/admin/lessons', 'POST'],
      ['learning/admin/lessons/content-id', 'PATCH'],
      ['learning/admin/lessons/content-id', 'DELETE'],
      ['learning/admin/vocabularies', 'POST'],
      ['learning/admin/vocabularies/content-id', 'PATCH'],
      ['learning/admin/vocabularies/content-id', 'DELETE'],
      ['learning/admin/vocabulary-topics', 'POST'],
      ['learning/admin/vocabulary-topics/content-id', 'PATCH'],
      ['learning/admin/vocabulary-topics/content-id', 'DELETE'],
      ['learning/vocabularies/content-id/media/presign', 'POST'],
      ['learning/vocabularies/content-id/media/confirm', 'POST'],
    ]) {
      const before = calls.length;
      const response = await bridge(path, method, {}, config);
      if (roles.includes('CONTENT_ADMIN')) {
        assert.equal(response.status, 200);
        assert.deepEqual(calls.at(-1), { path, method });
      } else {
        assert.equal(response.status, 403);
        assert.equal((await response.json()).code, 'INSUFFICIENT_PERMISSIONS');
        assert.equal(calls.length, before, 'A rejected content write must never reach the Gateway');
      }
    }
  }
});

test('CMS learning lists and details remain restricted to admins', async () => {
  const config = cfg(
    async (input) => {
      assert.ok(String(input).endsWith('/users/me'));
      return json({ ...user, roles: ['USER'] });
    },
    { app: 'cms' },
  );
  for (const collection of ['lessons', 'vocabularies', 'vocabulary-topics']) {
    for (const suffix of ['', '/content-id']) {
      const path = 'learning/admin/' + collection + suffix;
      assert.equal((await bridge(path, 'GET', undefined, config)).status, 403);
    }
  }
});

test('CMS read-only override blocks content even when account writes are enabled', async () => {
  assert.equal(cmsContentWritesEnabled('local'), true);
  assert.equal(cmsContentWritesEnabled('test', 'enabled'), true);
  assert.equal(cmsContentWritesEnabled('local', 'disabled'), false);
  assert.equal(cmsContentWritesEnabled('production', 'enabled'), false);
  assert.equal(cmsContentWritesEnabled(undefined, 'enabled'), false);
  const config = cfg(
    async () => {
      throw Error('must not fetch');
    },
    {
      app: 'cms',
      writesEnabled: true,
      contentWritesEnabled: false,
    },
  );
  for (const [path, method] of [
    ['questions', 'POST'],
    ['tests/id', 'PATCH'],
    ['learning/admin/lessons/id', 'DELETE'],
    ['learning/admin/vocabularies', 'POST'],
    ['learning/admin/vocabularies/bulk', 'POST'],
    [vocabularyWorkbookImportPath, 'POST'],
    ['questions/id/media/presign', 'POST'],
  ])
    assert.equal((await bridge(path, method, {}, config)).status, 503);
});
test('Vocabulary duplicate lookup is available to content admins when writes are disabled', async () => {
  const body = { words: [' Café '] };
  let roles = ['CONTENT_ADMIN'];
  let checks = 0;
  const config = cfg(
    async (input, init) => {
      if (String(input).endsWith('/users/me')) return json({ ...user, roles });
      assert.equal(String(input).split('/api/v1/')[1], vocabularyDuplicateCheckPath);
      assert.equal(init?.method, 'POST');
      assert.equal(init?.body, JSON.stringify(body));
      checks++;
      return json({ duplicateWords: ['café'] });
    },
    { app: 'cms', writesEnabled: false, contentWritesEnabled: false },
  );
  const result = await bridge(vocabularyDuplicateCheckPath, 'POST', body, config);
  assert.equal(result.status, 200);
  assert.deepEqual(await result.json(), { duplicateWords: ['café'] });
  assert.equal(
    (await bridge(vocabularyDuplicateCheckPath, 'POST', body, { ...config, app: 'web' })).status,
    501,
  );
  roles = ['SYSTEM_ADMIN'];
  assert.equal((await bridge(vocabularyDuplicateCheckPath, 'POST', body, config)).status, 403);
  assert.equal(checks, 1);
});

test('Vocabulary workbook import alone accepts larger CMS JSON bodies and forwards its key', async () => {
  const key = 'workbook-import-test';
  const body = { sample: 'ộ'.repeat(500_000) };
  const config = cfg(
    async (input, init) => {
      if (String(input).endsWith('/users/me')) return json({ ...user, roles: ['CONTENT_ADMIN'] });
      assert.equal(String(input).split('/api/v1/')[1], vocabularyWorkbookImportPath);
      assert.equal(init?.method, 'POST');
      assert.equal(new Headers(init?.headers).get('idempotency-key'), key);
      assert.equal(init?.body, JSON.stringify(body));
      return json({ success: true });
    },
    { app: 'cms', contentWritesEnabled: true },
  );
  const headers = { 'idempotency-key': key };
  assert.equal(
    (await bridge(vocabularyWorkbookImportPath, 'POST', body, config, headers)).status,
    200,
  );
  assert.equal(
    (await bridge('learning/admin/vocabularies/bulk', 'POST', body, config)).status,
    413,
  );
  assert.equal((await bridge(vocabularyWorkbookImportPath, 'GET', undefined, config)).status, 501);
  assert.equal(
    (await bridge(vocabularyWorkbookImportPath, 'POST', {}, { ...config, app: 'web' })).status,
    501,
  );
  assert.equal(
    (
      await bridge(vocabularyWorkbookImportPath, 'POST', {}, config, {
        'content-length': String(MAX_VOCABULARY_IMPORT_BYTES + 1),
      })
    ).status,
    413,
  );
});
test('unknown paths, unsafe AI and internal endpoints stay blocked', async () => {
  for (const p of ['ai/conversations', 'internal/auth/state', 'arbitrary', 'questions/reindex'])
    assert.equal(
      (
        await bridge(
          p,
          'POST',
          {},
          cfg(async () => json(user), { writesEnabled: true }),
        )
      ).status,
      501,
    );
});
test('Gateway error detail is preserved without upstream cookies', async () => {
  const r = await bridge(
    'users/me',
    'PATCH',
    {},
    cfg(async (input) => (String(input).endsWith('users/me') ? json(user) : json({})), {
      writesEnabled: true,
    }),
  );
  assert.equal(r.status, 200);
  const fail = await bridge(
    'tests',
    'GET',
    undefined,
    cfg(async (input) =>
      String(input).endsWith('users/me')
        ? json(user)
        : new Response(JSON.stringify({ message: ['title invalid'] }), {
            status: 400,
            headers: { 'Set-Cookie': 'upstream-secret=x' },
          }),
    ),
  );
  assert.equal(fail.status, 400);
  assert.equal(fail.headers.has('set-cookie'), false);
  assert.deepEqual((await fail.json()).details.message, ['title invalid']);
});
test('wire User and sanitized session adapters distinguish their ID fields', () => {
  assert.equal(parseUser(user).id, user.userId);
  assert.equal(parseSessionUser({ ...parseUser(user) }).id, user.userId);
  assert.throws(() => parseUser({ ...user, userId: undefined, id: user.userId }), ContractError);
  assert.throws(() => parseUser({ ...user, roles: [{ code: 'USER' }] }), ContractError);
});
test('Learning uses topicName, definition/phonetic, contentMarkdown/category', () => {
  assert.equal(parseTopic(wireTopic).wordCount, 5);
  assert.equal(parseWord(wireWord).meaning, wireWord.definition);
  assert.equal(parseLesson(wireLesson).content, wireLesson.contentMarkdown);
});
test('pagination rejects invalid sizes, total assumptions and non-array pages', () => {
  assert.equal(page({ ...wirePage([]), total: 100 }, parseTopic).total, 100);
  for (const size of [0, 51, 1.5])
    assert.throws(() => page({ ...wirePage([]), size }, parseTopic), ContractError);
  assert.throws(() => page([], parseTopic), ContractError);
});
test('queries drop legacy filters and enforce current Part/mode/range rules', () => {
  assert.equal(
    query('tests', new URLSearchParams('keyword=hi&type=MINI&status=PUBLISHED&demoRole=USER')),
    'keyword=hi',
  );
  assert.equal(
    query('lessons', new URLSearchParams('level=basic&category=Tenses')),
    'category=Tenses',
  );
  assert.equal(
    query('analytics', new URLSearchParams('timeRange=LAST_7_DAYS&time_range=ALL_TIME')),
    'timeRange=LAST_7_DAYS',
  );
  assert.throws(
    () => query('analytics', new URLSearchParams('timeRange=LAST_90_DAYS')),
    ContractError,
  );
  assert.throws(() => query('attempts', new URLSearchParams('mode=TEST')), ContractError);
});
test('test list/detail use testId and explicit question references', () => {
  assert.equal(parseTest(wireTest).questionCount, 200);
  assert.equal(parseTest({ ...wireTest, questions: [] }).questionCount, 0);
  assert.throws(() => parseTest({ ...wireTest, testId: null }), ContractError);
});
test('question detail uses correctOption and source option codes', () => {
  const q = parseQuestion({
    questionId: 'q',
    part: 2,
    type: 'SINGLE_CHOICE',
    questionText: null,
    difficulty: 'EASY',
    correctOption: 'B',
    tags: ['tag'],
    options: ['A', 'B', 'C'].map((optionCode) => ({ optionCode, optionText: optionCode })),
  });
  assert.equal(q.options.length, 3);
  assert.equal(q.options[1].isCorrect, true);
});
test('audit parses display names and supports earlier responses without them', () => {
  const entry = {
    auditId: 'a',
    actorUserId: 'u',
    targetUserId: 'v',
    action: 'USER_ROLES_CHANGED',
    occurredAt: '2026-11-03T00:00:00Z',
    beforeData: {},
    afterData: {},
  };
  const named = parseAudit({ ...entry, actorName: 'Nguyễn An', targetName: 'Trần Bình' });
  assert.equal(named.actorId, 'u');
  assert.equal(named.resourceId, 'v');
  assert.equal(named.actorName, 'Nguyễn An');
  assert.equal(named.targetName, 'Trần Bình');
  assert.deepEqual(named.metadata, { before: {}, after: {} });
  assert.equal(parseAudit(entry).actorName, null);
  assert.equal(parseAudit(entry).targetName, null);
});
test('media must be a supplied full HTTP(S) URL; keys never become URLs', () => {
  for (const s of [
    'key/audio.mp3',
    'javascript:alert(1)',
    'data:text/html,hi',
    'https://u:p@host/file',
  ])
    assert.equal(mediaUrl(s), null);
  assert.equal(mediaUrl('https://host/file'), 'https://host/file');
});
test('in-progress attempts never expose grading, transcript or scores even if upstream leaks them', () => {
  const a = wireAttempt(true, 'FULL');
  const r = parseAttempt({ ...a, status: 'IN_PROGRESS' });
  assert.equal(r.score, null);
  assert.equal(r.totalCorrect, null);
  assert.equal(r.answers[0].isCorrect, null);
  assert.equal(r.questions[0].correctOption, null);
  assert.equal(r.questions[0].explanation, null);
});
test('Part practice with all Parts still has no scaled score', () => {
  const r = parseAttempt({
    ...wireAttempt(true),
    parts: [1, 2, 3, 4, 5, 6, 7],
    score: 990,
    scoreListening: 495,
    scoreReading: 495,
  });
  assert.equal(r.score, null);
});
test('Full results use backend scores and disclaimer only', () => {
  const r = parseAttempt(wireAttempt(true, 'FULL'));
  assert.equal(r.score, 990);
  assert.equal(r.scoreDisclaimer, 'Điểm tham khảo backend.');
  assert.throws(() => parseAttempt({ ...wireAttempt(true, 'FULL'), score: 1000 }), ContractError);
});
test('snapshot and answer identity are validated', () => {
  const a = wireAttempt();
  assert.throws(() => parseAttempt({ ...a, totalQuestions: 2 }), ContractError);
  assert.throws(
    () => parseAttempt({ ...a, answers: [{ questionId: 'other', selectedOption: 'A' }] }),
    ContractError,
  );
  assert.throws(
    () =>
      parseAttempt({
        ...a,
        answers: [{ questionId: a.questions[0].questionId, selectedOption: 'E' }],
      }),
    ContractError,
  );
});
test('timer never resets from render, negative elapsed or deadline expiry', () => {
  assert.equal(remainingTime(60, 1001), 59);
  assert.equal(remainingTime(60, 61000), 0);
  assert.equal(remainingTime(60, -1), 60);
});
test('completed attempt duration uses completion timestamps rather than zero remaining time', () => {
  const early = parseAttempt({
    ...wireAttempt(true),
    completedAt: '2026-11-03T03:04:05Z',
    submittedAt: '2026-11-03T03:04:05Z',
  });
  assert.equal(early.completedAt, '2026-11-03T03:04:05Z');
  assert.equal(attemptElapsedSeconds(early), 245);
  assert.equal(
    attemptElapsedSeconds(
      parseAttempt({ ...wireAttempt(true), submittedAt: '2026-11-03T03:02:00Z' }),
    ),
    120,
  );
  assert.equal(attemptElapsedSeconds(parseAttempt(wireAttempt(true))), null);
  assert.equal(
    attemptElapsedSeconds(parseAttempt({ ...wireAttempt(true), status: 'EXPIRED' })),
    7200,
  );
  assert.equal(
    attemptElapsedSeconds(
      parseAttempt({ ...wireAttempt(true), completedAt: '2026-11-03T06:00:00Z' }),
    ),
    7200,
  );
  assert.equal(
    attemptElapsedSeconds(
      parseAttempt({ ...wireAttempt(true), completedAt: '2026-11-03T02:59:59Z' }),
    ),
    null,
  );
  const active = parseAttempt({ ...wireAttempt(), completedAt: '2026-11-03T03:04:05Z' });
  assert.equal(active.completedAt, null);
  assert.equal(attemptElapsedSeconds(active), null);
});
test('quiz ignores any premature result on an active session', () => {
  const r = parseVocabularySession({
    sessionId: 's',
    topicId: 't',
    status: 'IN_PROGRESS',
    vocabularies: [wireWord],
    quiz: [],
    reviews: [],
    result: { secret: true },
  });
  assert.equal(r.result, null);
});
test('shared Markdown escapes HTML and rejects unsafe links', () => {
  assert.equal(safeMarkdownHref('javascript:alert(1)'), undefined);
  assert.ok(parseLessonMarkdown('<script>alert(1)</script>').length);
});
test('ambiguous failures differ from validation failures; validation maps only known fields', () => {
  assert.equal(mutationOutcomeUnknown(new GatewayError(504, 'timeout')), true);
  assert.equal(mutationOutcomeUnknown(new ContractError('id')), true);
  assert.equal(mutationOutcomeUnknown(new GatewayError(400, 'invalid')), false);
  assert.deepEqual(
    validationFields(
      new GatewayError(400, 'bad', {
        details: { message: ['password invalid', 'database secret'] },
      }),
      ['password'],
    ),
    { password: 'Server từ chối giá trị này. Vui lòng kiểm tra lại.' },
  );
});
test('CMS vocabulary lookup distinguishes duplicates, invalid data and unavailable lookup', async (t) => {
  const input = '  CAFE\u0301  ';
  let status = 200;
  let response: unknown = { duplicateWords: ['café'] };
  t.mock.method(globalThis, 'fetch', async (path: string, options: RequestInit) => {
    assert.equal(path, `/api/frontend/${vocabularyDuplicateCheckPath}`);
    assert.equal(options.method, 'POST');
    assert.deepEqual(JSON.parse(String(options.body)), { words: [input] });
    return json(response, status);
  });

  assert.deepEqual(await contentApi.findExistingVocabularyWords([input]), ['café']);
  response = { duplicateWords: [] };
  assert.deepEqual(await contentApi.findExistingVocabularyWords([input]), []);
  response = { duplicateWords: ['unrelated'] };
  await assert.rejects(contentApi.findExistingVocabularyWords([input]), ContractError);

  response = { code: 'GATEWAY_ERROR' };
  for (const [code, message] of [
    [400, /Dữ liệu từ vựng không hợp lệ/],
    [422, /Dữ liệu từ vựng không hợp lệ/],
    [404, /Máy chủ chưa hỗ trợ kiểm tra từ trùng/],
    [503, /Chưa thể kiểm tra từ trùng/],
  ] as const) {
    status = code;
    await assert.rejects(contentApi.findExistingVocabularyWords([input]), (error: unknown) =>
      message.test(getVocabularyLookupFailure(error)),
    );
  }
});

test('CMS requires a topic when creating vocabulary and checks the acknowledgement', async (t) => {
  const input = {
    word: 'fixture',
    definition: 'vật cố định',
    partOfSpeech: 'noun',
    phonetic: '/ˈfɪkstʃər/',
    example: '',
    englishDefinition: 'An item fixed in place.',
  };
  const selectedTopic = wireWord.topicId;
  let returnedTopic: string | null = null;
  let requests = 0;
  t.mock.method(globalThis, 'fetch', async (path: string, options: RequestInit) => {
    requests++;
    assert.equal(path, '/api/frontend/learning/admin/vocabularies/bulk');
    assert.equal(options.method, 'POST');
    assert.deepEqual(JSON.parse(String(options.body)), {
      topicId: selectedTopic,
      rejectExistingWords: true,
      items: [{ ...input, example: null }],
    });
    return json({ items: [{ ...input, vocabularyId: 'submitted-word', topicId: returnedTopic }] });
  });

  await assert.rejects(contentApi.createVocabularyBatch('', [input], 'warehouse-key'), /chủ đề/);
  assert.equal(requests, 0);
  await assert.rejects(
    contentApi.createVocabularyBatch(selectedTopic, [input], 'topic-key'),
    ContractError,
  );
  returnedTopic = selectedTopic;
  const [assigned] = await contentApi.createVocabularyBatch(selectedTopic, [input], 'topic-key');
  assert.equal(assigned.fields.topicId, selectedTopic);
});

test('repositories verify acknowledgement identity, revisions and current request DTOs', async () => {
  const original = globalThis.fetch;
  const seen: { path: string; init?: RequestInit }[] = [];
  globalThis.fetch = async (input, init) => {
    const path = String(input);
    seen.push({ path, init });
    if (path.includes('/learning/lessons/') && init?.method === 'POST')
      return json({
        operationId: 'op',
        progress: [
          {
            entityType: 'LESSON',
            entityId: wireLesson.lessonId,
            revision: '1',
            state: { completedAt: '2026-11-03T00:00:00Z' },
          },
        ],
      });
    if (path.includes('learning/admin/')) return json(wireTopic);
    if (path.includes('/attempts/')) return json(wireAttempt());
    return json({ ...wireTest, testId: 'wrong' });
  };
  try {
    await assert.rejects(examApi.detail(wireTest.testId), ContractError);
    await assert.rejects(examApi.result('wrong'), ContractError);
    const completed = await learningApi.complete(wireLesson.lessonId, '0', 'op');
    assert.equal(completed.revision, '1');
    assert.deepEqual(JSON.parse(String(seen.at(-1)?.init?.body)), {
      baseEntityRevision: '0',
      operationId: 'op',
    });
    await contentApi.save('topics', { topicName: 'Business', evil: 'ignored' }, 'create-key');
    assert.deepEqual(JSON.parse(String(seen.at(-1)?.init?.body)), { topicName: 'Business' });
    assert.equal(new Headers(seen.at(-1)?.init?.headers).get('Idempotency-Key'), 'create-key');
  } finally {
    globalThis.fetch = original;
  }
});
test('analytics rejects a mismatched response range', async () => {
  const old = globalThis.fetch;
  globalThis.fetch = async () =>
    json({
      timeRange: 'ALL_TIME',
      lifetime: { studyDays: 0, grammarLessonsCompleted: 0, vocabulariesLearned: 0 },
      inRange: {},
      dailyActivity: [],
      scoreTrend: [],
      weakAreas: [],
    });
  try {
    await assert.rejects(analyticsApi.progress('LAST_7_DAYS'), ContractError);
  } finally {
    globalThis.fetch = old;
  }
});
test('client abort/network failures are explicit and do not become success', async () => {
  const old = globalThis.fetch;
  globalThis.fetch = async () => {
    throw Error('network');
  };
  try {
    await assert.rejects(
      gateway('users/me'),
      (e: unknown) => e instanceof GatewayError && e.status === 0,
    );
  } finally {
    globalThis.fetch = old;
  }
});
test('entity matching and demo identifiers fail closed', () => {
  assert.throws(() => matchingId({ id: 'other' }, 'requested'), ContractError);
  assert.throws(() => segment('demo-id'), ContractError);
  assert.equal(segment('a/b'), 'a%2Fb');
});
test('cancel session requires an explicit successful backend acknowledgement', async () => {
  const old = globalThis.fetch;
  try {
    globalThis.fetch = async () => json({ success: false });
    await assert.rejects(vocabularySessions.cancel('s'), ContractError);
    globalThis.fetch = async () => json({ success: true });
    await vocabularySessions.cancel('s');
  } finally {
    globalThis.fetch = old;
  }
});
test('group update sends only DTO asset fields and keeps the requested member order', async () => {
  const old = globalThis.fetch;
  let sent: Record<string, unknown> = {};
  globalThis.fetch = async (_input, init) => {
    sent = JSON.parse(String(init?.body));
    return json({
      groupId: 'g',
      part: 7,
      type: 'PASSAGE',
      instruction: 'Read',
      passageText: 'Passage',
      transcript: null,
      questionIds: ['b', 'a'],
      assets: [],
      audioKey: null,
    });
  };
  try {
    await bankApi.saveGroup(
      {
        part: 7,
        type: 'PASSAGE',
        instruction: 'Read',
        passageText: 'Passage',
        transcript: '',
        questionOrder: ['b', 'a'],
        assets: [{ kind: 'TEXT', storageKey: null, content: 'Document', orderNo: 1 }],
      },
      [],
      'g',
    );
    assert.deepEqual(sent.questionOrder, ['b', 'a']);
    assert.deepEqual(sent.assets, [
      { kind: 'TEXT', storageKey: null, content: 'Document', orderNo: 1 },
    ]);
    assert.equal('questions' in sent, false);
  } finally {
    globalThis.fetch = old;
  }
});

test('group create assigns nested part and member positions atomically without UI asset fields', async () => {
  const old = globalThis.fetch;
  let sent: Record<string, unknown> = {};
  globalThis.fetch = async (_input, init) => {
    assert.equal(init?.method, 'POST');
    sent = JSON.parse(String(init?.body));
    return json({
      groupId: 'g',
      part: 7,
      type: 'PASSAGE',
      questionIds: ['a', 'b'],
      assets: [],
      isComplete: true,
    });
  };
  try {
    const question = {
      ...emptyQuestion(5),
      groupId: 'stale-group',
      positionInGroup: 99,
      tags: ['  grammar  ', '', 'grammar'],
    };
    const asset = {
      kind: 'TEXT',
      storageKey: null,
      content: 'Passage',
      orderNo: 1,
      url: 'https://media.invalid/ui-only',
    };
    const result = await bankApi.saveGroup(
      {
        part: 7,
        type: 'PASSAGE',
        instruction: 'Read',
        passageText: '',
        transcript: '',
        assets: [asset],
      },
      [question, question],
    );
    assert.equal(result.id, 'g');
    const questions = sent.questions as Record<string, unknown>[];
    assert.deepEqual(
      questions.map((q) => [q.part, q.positionInGroup]),
      [
        [7, 1],
        [7, 2],
      ],
    );
    assert(questions.every((q) => !('groupId' in q)));
    assert(questions.every((q) => JSON.stringify(q.tags) === JSON.stringify(['grammar'])));
    assert.deepEqual(sent.assets, [
      { kind: 'TEXT', storageKey: null, content: 'Passage', orderNo: 1 },
    ]);
    assert.deepEqual(
      parseGroup({ groupId: 'g', part: 7, type: 'PASSAGE', questionIds: ['b', 'a'], assets: [] })
        .questionIds,
      ['b', 'a'],
    );
  } finally {
    globalThis.fetch = old;
  }
});

test('topic CRUD preserves active-word count, trims names and retains the creation key', async () => {
  assert.equal(
    parseContent('topics', { topicId: 't', topicName: 'Business', vocabularyCount: 3 })
      .vocabularyCount,
    3,
  );
  assert.equal(
    parseContent('topics', { topicId: 't', topicName: 'Business' }).vocabularyCount,
    null,
  );
  assert.throws(
    () => parseContent('topics', { topicId: 't', topicName: 'Business', vocabularyCount: -1 }),
    ContractError,
  );
  const old = globalThis.fetch;
  const calls: { method: string; key: string | null; body: unknown }[] = [];
  globalThis.fetch = async (_input, init) => {
    calls.push({
      method: init?.method ?? 'GET',
      key: new Headers(init?.headers).get('Idempotency-Key'),
      body: init?.body ? JSON.parse(String(init.body)) : null,
    });
    return json({ topicId: 't', topicName: 'Business', vocabularyCount: 3 });
  };
  try {
    await contentApi.save(
      'topics',
      { topicName: '  Business  ', userId: 'untrusted' },
      'topic-create-key',
    );
    await contentApi.save('topics', { topicName: 'Business' }, 'topic-create-key');
    await contentApi.save('topics', { topicName: '  Renamed  ' }, 'unused-update-key', 't');
    assert.deepEqual(calls, [
      { method: 'POST', key: 'topic-create-key', body: { topicName: 'Business' } },
      { method: 'POST', key: 'topic-create-key', body: { topicName: 'Business' } },
      { method: 'PATCH', key: null, body: { topicName: 'Renamed' } },
    ]);
    globalThis.fetch = async () => json({ success: false });
    await assert.rejects(contentApi.remove('topics', 't'), ContractError);
    globalThis.fetch = async () => json({ success: true });
    await contentApi.remove('topics', 't');
  } finally {
    globalThis.fetch = old;
  }
});

test('CMS filters vocabulary and detaches a word from only the requested topic', async (t) => {
  const collection = '/api/frontend/learning/admin/vocabularies';
  const topicWords = '/api/frontend/learning/admin/vocabulary-topics/topic-1/vocabularies';
  const business = { topicId: 'topic-1', topicName: 'Business' };
  const meetings = { topicId: 'topic-2', topicName: 'Meetings' };
  const unassigned = { topicId: null, topicName: null, topicIds: [] };
  const word = { vocabularyId: 'word-1', word: 'invoice', definition: 'hóa đơn' };
  const calls: { method: string; path: string; body: unknown }[] = [];
  let memberships = [business, meetings];
  t.mock.method(globalThis, 'fetch', async (path: string, init: RequestInit) => {
    const body = init.body ? JSON.parse(String(init.body)) : null;
    calls.push({ method: init.method ?? 'GET', path, body });
    if (init.method === 'DELETE' && path === `${topicWords}/word-1`) {
      memberships = memberships.filter((member) => member !== business);
      return json({ success: true, deletedCount: 1 });
    }
    if (init.method === 'DELETE') return json({ success: true, deletedCount: 2 });
    const fields = path.includes('topicStatus=unassigned')
      ? unassigned
      : {
          ...memberships[0],
          topics: memberships,
          topicIds: memberships.map(({ topicId }) => topicId),
        };
    const item = { ...word, ...fields };
    return json(
      path === `${collection}/word-1` ? item : { items: [item], page: 1, size: 10, total: 1 },
    );
  });

  const assigned = await contentApi.list(
    'vocabulary',
    new URLSearchParams('topicStatus=assigned&excludeTopicId=current-topic'),
  );
  assert.equal(assigned.items[0].topicName, 'Business');
  assert.deepEqual(assigned.items[0].topics, [business, meetings]);
  assert.deepEqual(parseContent('vocabulary', { ...word, ...business }).topics, [business]);
  assert.equal(await contentApi.removeTopicVocabulary('topic-1', 'word-1'), 1);
  assert.deepEqual((await contentApi.read('vocabulary', 'word-1')).topics, [meetings]);
  const unassignedPage = await contentApi.list(
    'vocabulary',
    new URLSearchParams('keyword=invoice&topicStatus=unassigned&page=1&size=10'),
  );
  assert.equal(unassignedPage.items[0].id, 'word-1');
  assert.deepEqual(unassignedPage.items[0].topics, []);
  assert.equal(unassignedPage.items[0].fields.definition, word.definition);
  assert.equal(await contentApi.removeTopicVocabulary('topic-1'), 2);
  assert.deepEqual(calls, [
    {
      method: 'GET',
      path: `${collection}?excludeTopicId=current-topic&topicStatus=assigned`,
      body: null,
    },
    {
      method: 'DELETE',
      path: `${topicWords}/word-1`,
      body: null,
    },
    { method: 'GET', path: `${collection}/word-1`, body: null },
    {
      method: 'GET',
      path: `${collection}?keyword=invoice&topicStatus=unassigned&page=1&size=10`,
      body: null,
    },
    {
      method: 'DELETE',
      path: topicWords,
      body: null,
    },
  ]);
  assert.equal(query('words', new URLSearchParams('topicStatus=unassigned')), '');
  assert.throws(() => query('adminWords', new URLSearchParams('topicStatus=all')), ContractError);
});

test('CMS assigns selected words to a topic in one request and validates the count', async (t) => {
  const ids = ['word-1', 'word-2'];
  let assignedCount = ids.length;
  const submit = t.mock.method(globalThis, 'fetch', async (path: string, init: RequestInit) => {
    assert.equal(path, '/api/frontend/learning/admin/vocabulary-topics/topic-1/vocabularies');
    assert.equal(init.method, 'POST');
    assert.deepEqual(JSON.parse(String(init.body)), { vocabularyIds: ids });
    return json({ success: true, assignedCount });
  });
  await contentApi.assignTopicVocabularies('topic-1', [...ids, ids[0]]);
  assert.equal(submit.mock.callCount(), 1);
  await assert.rejects(contentApi.assignTopicVocabularies('topic-1', []), ContractError);
  await assert.rejects(
    contentApi.assignTopicVocabularies(
      'topic-1',
      Array.from({ length: MAX_TOPIC_VOCABULARY_ASSIGNMENT_SIZE + 1 }, (_, i) => `word-${i}`),
    ),
    ContractError,
  );
  assert.equal(submit.mock.callCount(), 1);
  assignedCount = 1;
  await assert.rejects(contentApi.assignTopicVocabularies('topic-1', ids), ContractError);
});

test('CMS lesson writes supply the creation category and omit it on edits', async (t) => {
  const lessonTitle = 'Grammar lesson';
  const contentMarkdown = '# New content';
  const savedLesson = { lessonId: 'lesson-1', lessonTitle, contentMarkdown, status: 'DRAFT' };
  const withoutCategory = { lessonTitle, contentMarkdown, status: 'DRAFT' };

  t.mock.method(globalThis, 'fetch', async (path: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body));
    if (init.method === 'POST') {
      assert.equal(path, '/api/frontend/learning/admin/lessons');
      assert.deepEqual(body, { ...withoutCategory, category: 'Ngữ pháp' });
      return json({ ...savedLesson, category: 'Ngữ pháp' });
    }
    assert.equal(init.method, 'PATCH');
    assert.equal(path, '/api/frontend/learning/admin/lessons/lesson-1');
    assert.deepEqual(body, withoutCategory);
    return json({ ...savedLesson, category: 'Existing category' });
  });

  await contentApi.save('lessons', withoutCategory, 'lesson-create-key');
  const edited = await contentApi.save(
    'lessons',
    { ...withoutCategory, category: 'Stale category' },
    'unused-patch-key',
    savedLesson.lessonId,
  );
  assert.equal(edited.fields.category, 'Existing category');
});

test('topic deletion explains a nonempty topic through the real bridge error envelope', () => {
  const message = topicErrorMessage(
    new GatewayError(409, 'Generic conflict', {
      code: 'GATEWAY_ERROR',
      details: { code: 'TOPIC_NOT_EMPTY', message: 'Do not render raw backend text' },
    }),
  );
  assert.match(message, /Chủ đề còn từ vựng/);
  assert(!message.includes('Do not render'));
  for (const details of [
    null,
    {},
    { code: 'GATEWAY_ERROR', details: null },
    { code: 'UNKNOWN', message: 'Internal text' },
  ])
    assert.equal(
      topicErrorMessage(new GatewayError(409, 'Safe fallback', details)),
      'Safe fallback',
    );
});
test('lesson progress refuses incomplete projection and repeated cursors', async () => {
  const old = globalThis.fetch;
  try {
    globalThis.fetch = async () => json({ projectionReady: false, progress: [], nextCursor: null });
    await assert.rejects(learningApi.entityProgress('l'));
    globalThis.fetch = async () =>
      json({ projectionReady: true, progress: [], nextCursor: 'same' });
    await assert.rejects(learningApi.entityProgress('l'), ContractError);
  } finally {
    globalThis.fetch = old;
  }
});
test('an impossible backend correct count is rejected', () => {
  assert.throws(() => parseAttempt({ ...wireAttempt(true), correctCount: 2 }), ContractError);
});

test('lesson reload finds the acknowledged revision on a later ready projection page', async () => {
  const old = globalThis.fetch;
  const calls: string[] = [];
  globalThis.fetch = async (input) => {
    calls.push(String(input));
    return json({
      projectionReady: true,
      nextCursor: calls.length === 1 ? 'next-page' : null,
      progress:
        calls.length === 1
          ? []
          : [
              {
                entityType: 'LESSON',
                entityId: wireLesson.lessonId,
                revision: '7',
                state: { completedAt: '2026-11-03T07:00:00Z' },
              },
            ],
    });
  };
  try {
    const restored = await learningApi.entityProgress(wireLesson.lessonId);
    assert.equal(restored.revision, '7');
    assert.equal(restored.completedAt, '2026-11-03T07:00:00Z');
    assert.equal(calls.length, 2);
    assert.match(calls[1], /cursor=next-page/);
  } finally {
    globalThis.fetch = old;
  }
});

test('CMS account lookup combines role, status and keyword with paging', () => {
  const params = new URLSearchParams({
    keyword: 'minh',
    role: 'CONTENT_ADMIN',
    status: 'ACTIVE',
    page: '2',
    size: '9',
    demoRole: 'SYSTEM_ADMIN',
  });
  assert.equal(
    query('users', params),
    'keyword=minh&status=ACTIVE&role=CONTENT_ADMIN&page=2&size=9',
  );
  params.set('role', '');
  assert.equal(query('users', params), 'keyword=minh&status=ACTIVE&page=2&size=9');
});

test('CMS role/status changes require an acknowledgment of the requested state', async () => {
  const old = globalThis.fetch;
  const responses = [
    { ...user, roles: ['USER'] },
    { ...user, status: 'ACTIVE' },
    { ...user, roles: ['CONTENT_ADMIN', 'USER'] },
    { ...user, status: 'SUSPENDED' },
  ];
  globalThis.fetch = async () => json(responses.shift());
  try {
    await assert.rejects(cmsApi.updateRoles(user.userId, ['USER', 'CONTENT_ADMIN']), ContractError);
    await assert.rejects(cmsApi.updateStatus(user.userId, 'SUSPENDED'), ContractError);
    assert.deepEqual((await cmsApi.updateRoles(user.userId, ['USER', 'CONTENT_ADMIN'])).roles, [
      'CONTENT_ADMIN',
      'USER',
    ]);
    assert.equal((await cmsApi.updateStatus(user.userId, 'SUSPENDED')).status, 'SUSPENDED');
  } finally {
    globalThis.fetch = old;
  }
});

const cmsUserDetail = {
  ...user,
  createdAt: '2026-11-01T00:00:00.000Z',
  updatedAt: '2026-11-02T00:00:00.000Z',
};
test('CMS detail and mutation reconciliation read by ID independently of list filters', async () => {
  const old = globalThis.fetch;
  const seen: { path: string; method: string }[] = [];
  globalThis.fetch = async (input, init) => {
    seen.push({ path: String(input), method: init?.method ?? 'GET' });
    return json(cmsUserDetail);
  };
  try {
    const detail = await cmsApi.user(user.userId);
    assert.equal(detail.id, user.userId);
    assert.equal(detail.updatedAt, cmsUserDetail.updatedAt);
    assert.equal(seen.length, 1);
    assert.equal(seen[0].method, 'GET');
    const url = new URL(seen[0].path, 'http://localhost');
    assert.equal(url.pathname, `/api/frontend/admin/users/${user.userId}`);
    assert.equal(url.search, '');
  } finally {
    globalThis.fetch = old;
  }
});

test('CMS reconciliation cannot confirm an unrelated or missing user', async () => {
  const old = globalThis.fetch;
  const responses = [
    json({ ...cmsUserDetail, userId: '00000000-0000-4000-8000-000000000099' }),
    json({ code: 'USER_NOT_FOUND' }, 404),
  ];
  globalThis.fetch = async () => responses.shift()!;
  try {
    await assert.rejects(cmsApi.user(user.userId), ContractError);
    await assert.rejects(
      cmsApi.user(user.userId),
      (error) => error instanceof GatewayError && error.status === 404,
    );
  } finally {
    globalThis.fetch = old;
  }
});

test('CMS vocabulary preserves acknowledged media URLs and rejects unsafe URLs', () => {
  const audioUrl = 'http://localhost:19000/toeic-media-p6/learning/word/audio.mp3';
  const imageUrl = 'http://localhost:19000/toeic-media-p6/learning/word/image.png';
  const parsed = parseContent('vocabulary', { ...wireWord, audioUrl, imageUrl });
  assert.equal(parsed.audioUrl, audioUrl);
  assert.equal(parsed.imageUrl, imageUrl);
  assert.equal(parseContent('vocabulary', { ...wireWord, audioUrl: null }).audioUrl, null);
  assert.equal(
    parseContent('vocabulary', { ...wireWord, audioUrl: 'javascript:alert(1)' }).audioUrl,
    null,
  );
});

test('completed quiz reload reads backend grading without submitting or recomputing it', async () => {
  const old = globalThis.fetch;
  const methods: string[] = [];
  globalThis.fetch = async (_input, init) => {
    methods.push(init?.method ?? 'GET');
    return json({
      sessionId: 'session-reload',
      topicId: wireTopic.topicId,
      status: 'COMPLETED',
      vocabularies: [wireWord],
      reviews: [{ vocabularyId: wireWord.vocabularyId, quality: 5 }],
      quiz: [
        {
          questionId: 'q',
          vocabularyId: wireWord.vocabularyId,
          prompt: wireWord.word,
          options: [
            { code: 'A', text: 'Answer' },
            { code: 'B', text: 'Other' },
          ],
        },
      ],
      result: {
        sessionId: 'session-reload',
        status: 'COMPLETED',
        quizScore: 0,
        quizTotal: 1,
        answers: [{ questionId: 'q', selectedOption: 'A', correctOption: 'B', isCorrect: false }],
      },
    });
  };
  try {
    const restored = await vocabularySessions.read('session-reload');
    assert.equal(restored.status, 'COMPLETED');
    assert.equal(restored.result?.correct, 0);
    assert.equal(restored.result?.answers[0].selected, 'A');
    assert.equal(restored.result?.answers[0].correct, 'B');
    assert.deepEqual(methods, ['GET']);
  } finally {
    globalThis.fetch = old;
  }
});

test('personal learner CRUD uses only owner-bound routes independently of experimental writes', async () => {
  const calls: { path: string; key: string | null }[] = [];
  const config = cfg(
    async (input, init) => {
      calls.push({ path: String(input), key: new Headers(init?.headers).get('Idempotency-Key') });
      return json(
        String(input).endsWith('/users/me') ? { ...user, roles: ['USER'] } : { success: true },
      );
    },
    { writesEnabled: false, examWritesEnabled: false },
  );
  for (const resource of ['vocabulary-topics', 'vocabularies', 'lessons']) {
    const collection = `learning/personal/${resource}`;
    for (const [path, method] of [
      [collection, 'GET'],
      [`${collection}/owned-id`, 'GET'],
      [collection, 'POST'],
      [`${collection}/owned-id`, 'PATCH'],
      [`${collection}/owned-id`, 'DELETE'],
    ]) {
      assert.equal(isPersonalLearningRoute(path, method), true);
      assert.equal(isPersonalLearningMutation(path, method), method !== 'GET');
      assert.deepEqual(requiredRoles(path, method), []);
      assert.equal(
        (
          await bridge(path, method, method === 'GET' ? undefined : {}, config, {
            'Idempotency-Key': 'personal-create-key',
          })
        ).status,
        200,
      );
    }
  }
  assert.equal(calls.length, 30);
  assert(calls.filter((_, index) => index % 2 === 0).every((call) => call.key === null));
  assert(
    calls.filter((_, index) => index % 2 === 1).every((call) => call.key === 'personal-create-key'),
  );
});

test('personal access cannot open shared content, admin routes or unapproved methods', async () => {
  let calls = 0;
  const config = cfg(
    async () => {
      calls++;
      return json({ ...user, roles: ['USER'] });
    },
    { writesEnabled: true },
  );
  for (const [path, method] of [
    ['learning/personal/lessons/item', 'POST'],
    ['learning/personal/lessons', 'PATCH'],
    ['learning/personal/lessons', 'DELETE'],
    ['learning/personal/lessons/item', 'PUT'],
    ['learning/personal/lessons/item/complete', 'POST'],
    ['learning/personal/users/other', 'DELETE'],
    ['learning/personal/vocabularies/item/media/presign', 'POST'],
    ['learning/vocabulary-topics', 'POST'],
    ['learning/vocabularies/shared-id', 'PATCH'],
    ['learning/lessons/shared-id', 'DELETE'],
    ['learning/admin/lessons', 'POST'],
    ['learning/admin/vocabularies/shared-id', 'PATCH'],
    ['admin/users/other/status', 'PATCH'],
  ]) {
    assert.equal(isPersonalLearningRoute(path, method), false);
    assert.equal((await bridge(path, method, {}, config)).status, 501);
  }
  for (const method of ['GET', 'POST', 'PATCH', 'DELETE']) {
    const path = `learning/personal/lessons${['PATCH', 'DELETE'].includes(method) ? '/item' : ''}`;
    assert.equal(
      (await bridge(path, method, method === 'GET' ? undefined : {}, { ...config, app: 'cms' }))
        .status,
      501,
    );
  }
  assert.equal(calls, 0);
});

test('personal CRUD requires an active session and same origin, preserves ownership errors without replay', async () => {
  const path = 'learning/personal/lessons/other-owned-id';
  let mutations = 0;
  const config = cfg(async (input) => {
    if (String(input).endsWith('/users/me')) return json({ ...user, roles: ['USER'] });
    mutations++;
    return json({ message: 'Not found' }, 404);
  });
  assert.equal(
    (await handleBridge(req(path, 'PATCH', {}, ''), path.split('/'), config)).status,
    401,
  );
  assert.equal(
    (await bridge(path, 'PATCH', {}, config, { origin: 'https://foreign.invalid' })).status,
    403,
  );
  assert.equal(
    (
      await bridge(
        path,
        'PATCH',
        {},
        {
          ...config,
          fetcher: async () => json({ ...user, roles: ['USER'], status: 'SUSPENDED' }),
        },
      )
    ).status,
    403,
  );
  assert.equal(mutations, 0);
  assert.equal((await bridge(path, 'PATCH', {}, config)).status, 404);
  assert.equal(mutations, 1);
  const failed = await bridge(path, 'DELETE', undefined, {
    ...config,
    fetcher: async (input) => {
      if (String(input).endsWith('/users/me')) return json({ ...user, roles: ['USER'] });
      mutations++;
      return json({ message: 'Expired' }, 401);
    },
  });
  assert.equal(failed.status, 401);
  assert.equal(mutations, 2);
});

test('personal repositories parse private collections, filter query keys and send only permitted input fields', async () => {
  const original = globalThis.fetch;
  const calls: { path: string; init?: RequestInit }[] = [];
  globalThis.fetch = async (input, init) => {
    const path = String(input);
    calls.push({ path, init });
    const value = path.includes('vocabulary-topics')
      ? wireTopic
      : path.includes('vocabularies')
        ? wireWord
        : { ...wireLesson, status: 'PRIVATE' };
    return json(path.includes('?') ? wirePage([value]) : value);
  };
  try {
    const topics = await personalLearningApi.topics.list(
      new URLSearchParams({ keyword: ' Business ', ownerUserId: 'other', status: 'PUBLISHED' }),
    );
    assert.equal(topics.items[0].name, wireTopic.topicName);
    assert.equal(
      calls.at(-1)?.path,
      '/api/frontend/learning/personal/vocabulary-topics?keyword=Business',
    );
    const words = await personalLearningApi.words.list(
      new URLSearchParams({ topicId: wireTopic.topicId, page: '2', size: '10', userId: 'other' }),
    );
    assert.equal(words.items[0].meaning, wireWord.definition);
    assert.match(calls.at(-1)!.path, new RegExp(`topicId=${wireTopic.topicId}&page=2&size=10$`));
    const lessons = await personalLearningApi.lessons.list(
      new URLSearchParams({ category: 'Tenses', status: 'PUBLISHED' }),
    );
    assert.equal(lessons.items[0].status, 'PRIVATE');
    assert.equal(lessons.items[0].content, wireLesson.contentMarkdown);
    assert.equal(calls.at(-1)?.path, '/api/frontend/learning/personal/lessons?category=Tenses');
    assert.equal((await personalLearningApi.topics.get(wireTopic.topicId)).id, wireTopic.topicId);
    assert.equal(
      (await personalLearningApi.words.get(wireWord.vocabularyId)).id,
      wireWord.vocabularyId,
    );
    assert.equal(
      (await personalLearningApi.lessons.get(wireLesson.lessonId)).id,
      wireLesson.lessonId,
    );
    await personalLearningApi.topics.create(
      { topicName: ' Business ', ownerUserId: 'other' } as { topicName: string },
      'personal-key',
    );
    assert.deepEqual(JSON.parse(String(calls.at(-1)?.init?.body)), { topicName: 'Business' });
    assert.equal(new Headers(calls.at(-1)?.init?.headers).get('Idempotency-Key'), 'personal-key');
    await personalLearningApi.words.create(
      {
        topicId: wireTopic.topicId,
        word: ' agenda ',
        definition: ' meeting ',
        phonetic: '',
        example: null,
      },
      'word-key',
    );
    assert.deepEqual(JSON.parse(String(calls.at(-1)?.init?.body)), {
      topicId: wireTopic.topicId,
      word: 'agenda',
      definition: 'meeting',
      phonetic: null,
      example: null,
    });
    await personalLearningApi.lessons.update(wireLesson.lessonId, {
      lessonTitle: ' New title ',
      status: 'PUBLISHED',
      ownerUserId: 'other',
    } as { lessonTitle: string });
    assert.deepEqual(JSON.parse(String(calls.at(-1)?.init?.body)), { lessonTitle: 'New title' });
    assert.equal(calls.at(-1)?.init?.method, 'PATCH');
    assert.equal(new Headers(calls.at(-1)?.init?.headers).has('Idempotency-Key'), false);
  } finally {
    globalThis.fetch = original;
  }
});

test('personal repositories reject cross-entity acknowledgments and shared lesson responses', async () => {
  const original = globalThis.fetch;
  try {
    globalThis.fetch = async () => json({ ...wireTopic, topicId: 'another-topic' });
    await assert.rejects(personalLearningApi.topics.get(wireTopic.topicId), ContractError);
    await assert.rejects(
      personalLearningApi.topics.update(wireTopic.topicId, { topicName: 'New' }),
      ContractError,
    );
    globalThis.fetch = async () => json(wireLesson);
    await assert.rejects(personalLearningApi.lessons.get(wireLesson.lessonId), ContractError);
    globalThis.fetch = async () => json(wirePage([wireLesson]));
    await assert.rejects(personalLearningApi.lessons.list(), ContractError);
    for (const response of [
      { id: 'other', deleted: true },
      { id: wireWord.vocabularyId, deleted: false },
      { success: true },
    ]) {
      globalThis.fetch = async () => json(response);
      await assert.rejects(personalLearningApi.words.remove(wireWord.vocabularyId), ContractError);
    }
    globalThis.fetch = async () =>
      json({ id: wireWord.vocabularyId, deleted: true, success: true });
    assert.deepEqual(await personalLearningApi.words.remove(wireWord.vocabularyId), {
      id: wireWord.vocabularyId,
      deleted: true,
    });
    assert.throws(() => personalLearningApi.topics.update(wireTopic.topicId, {}), ContractError);
  } finally {
    globalThis.fetch = original;
  }
});

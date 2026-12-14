import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { gateway, GatewayError } from '../src/lib/integration/client';
import {
  memberAction,
  rendersPublicPage,
  sessionIssue,
  trialAccess,
  trials,
} from '../src/lib/integration/public-access';
import { studentRegistrationEnabled } from '../src/lib/integration/registration-access';

test('trial switches allow existing sessions to drain and reject unknown values', () => {
  for (const value of [undefined, 'on'])
    assert.deepEqual(trialAccess(value), { enabled: true, continuing: true });
  assert.deepEqual(trialAccess('drain'), { enabled: false, continuing: true });
  for (const value of ['off', 'ON', '', 'false'])
    assert.deepEqual(trialAccess(value), { enabled: false, continuing: false });
});

test('home links guests to independent trials and members to their own study area', () => {
  assert.equal(
    trials.flashcards.enabled,
    trialAccess(process.env.NEXT_PUBLIC_GUEST_LEARNING_MODE).enabled,
  );
  assert.equal(trials.flashcards.href, '/guest/flashcards');
  assert.equal(trials.flashcards.memberHref, '/study/vocabulary');
  assert.equal(trials.part.enabled, trialAccess(process.env.NEXT_PUBLIC_GUEST_EXAM_MODE).enabled);
  assert.equal(trials.part.href, '/guest/part');
  assert.equal(trials.part.memberHref, '/practice');
});

test('only exact public paths render their page outside the member gate', () => {
  for (const path of [
    '/',
    '/login',
    '/register',
    '/forgot-password',
    '/reset-password',
    '/guest/flashcards',
    '/guest/part',
  ])
    assert.ok(rendersPublicPage(path), path);
  for (const path of [
    '/guest',
    '/guest/part/all',
    '/guest/flashcards/review',
    '/guest/Part',
    '/guest/part/',
    '/study',
    '/dashboard',
    '/profile',
    '/settings',
    '/analytics',
    '/ai-chat',
    '/practice',
    '/exam',
    '/exam/example/review',
    '/history',
    '/study/grammar',
    '/study/vocabulary',
  ])
    assert.equal(rendersPublicPage(path), false, path);
});

test('member query parameters may refine the message but cannot grant access', () => {
  const cases = [
    ['/study/vocabulary?library=personal', 'cá nhân'],
    ['/study/vocabulary/topic?flashcardSession=x', 'phiên học'],
    ['/study/vocabulary?review=today', 'theo lịch'],
    ['/study/vocabulary?view=favorites', 'yêu thích'],
    ['/study/grammar?library=personal', 'ngữ pháp cá nhân'],
    ['/exam?mode=FULL', 'Full Test'],
    ['/exam/id?entry=practice', 'nhiều Part'],
    ['/exam/id/take?attempt=id', 'làm bài'],
    ['/exam/id/review?attempt=id', 'lời giải'],
    ['/history?mode=guest', 'lịch sử'],
  ];
  for (const [target, fragment] of cases) {
    const { pathname, searchParams } = new URL(target, 'http://localhost');
    assert.equal(rendersPublicPage(pathname), false);
    assert.ok(memberAction(pathname, searchParams).includes(fragment), target);
  }
});

test('a missing Web cookie, an expired session and an inactive account have distinct outcomes', () => {
  const failure = (status: number, details: unknown) =>
    sessionIssue(new GatewayError(status, 'test', details));
  assert.equal(
    failure(401, { code: 'GATEWAY_ERROR', details: { code: 'SESSION_REQUIRED' } }),
    'guest',
  );
  assert.equal(failure(401, { details: { code: 'SESSION_EXPIRED' } }), 'expired');
  assert.equal(failure(403, { code: 'ACCOUNT_NOT_ACTIVE' }), 'inactive');
  assert.equal(failure(403, { details: { code: 'ACCOUNT_NOT_ACTIVE' } }), 'inactive');
  assert.equal(failure(403, { code: 'INSUFFICIENT_PERMISSIONS' }), 'forbidden');
  for (const status of [0, 502, 503, 504]) assert.equal(failure(status, null), 'unavailable');
  assert.equal(sessionIssue(new Error('network')), 'unavailable');
});

test('a guest or optional session failure never expires the member shell', async (t) => {
  const before = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const target = new EventTarget();
  let expired = 0;
  target.addEventListener('toeic-session-expired', () => expired++);
  Object.defineProperty(globalThis, 'window', { configurable: true, value: target });
  t.after(() => {
    if (before) Object.defineProperty(globalThis, 'window', before);
    else Reflect.deleteProperty(globalThis, 'window');
  });
  let status = 401,
    code = 'SESSION_REQUIRED';
  t.mock.method(globalThis, 'fetch', async () => Response.json({ code }, { status }));
  for (const path of ['auth/session', 'auth/login', 'guest/learning/start', 'guest/exam/submit'])
    await assert.rejects(gateway(path), GatewayError);
  assert.equal(expired, 0);
  status = 403;
  code = 'ACCOUNT_NOT_ACTIVE';
  await assert.rejects(gateway('auth/session'), GatewayError);
  await assert.rejects(gateway('guest/exam/parts'), GatewayError);
  assert.equal(expired, 0);
  status = 401;
  for (const path of ['users/me', 'auth/change-password', 'auth/logout'])
    await assert.rejects(gateway(path), GatewayError);
  assert.equal(expired, 3);
});

test('guest errors distinguish expired attempts, unavailable content and rate limits', async (t) => {
  let status = 404;
  t.mock.method(globalThis, 'fetch', async () =>
    Response.json(
      { code: status === 409 ? 'TOPIC_UNAVAILABLE' : 'NOT_FOUND', message: 'internal error' },
      { status },
    ),
  );
  await assert.rejects(gateway('guest/learning/start'), /chọn lại/);
  status = 409;
  await assert.rejects(
    gateway('guest/learning/start'),
    /Chủ đề này hiện chưa đủ 20 từ. Hãy chọn chủ đề khác\./,
  );
  for (status of [404, 410])
    for (const path of [
      'guest/learning/quiz',
      'guest/learning/submit',
      'guest/exam/draft',
      'guest/exam/submit',
    ])
      await assert.rejects(gateway(path), /Lượt thử không còn khả dụng/);
  status = 429;
  await assert.rejects(gateway('guest/exam/start'), /chờ rồi thử lại/);
  status = 503;
  await assert.rejects(gateway('guest/learning/start'), /tạm thời gián đoạn/);
});

test('explicitly disabled registration overrides the fallback without changing the environment', (t) => {
  const previous = process.env;
  process.env = { ...previous, FRONTEND_TEST_WRITES: 'enabled', FRONTEND_REGISTRATION: 'disabled' };
  t.after(() => {
    process.env = previous;
  });
  assert.equal(studentRegistrationEnabled(), false);
  delete process.env.FRONTEND_REGISTRATION;
  assert.equal(studentRegistrationEnabled(), true);
});

import { RoleCode } from '@toeic/common';
import examples from '@toeic/contracts/guest/examples.cjs';
import { releasedGuestOperations } from './guest-policy';
import {
  ipRateLimitPolicy,
  isPublicPath,
  isSubmitPath,
  isTestAttemptStart,
  matchRoute,
  normalizePath,
  proxyTimeoutMs,
  requiredRoles,
  userRateLimitPolicy,
} from './route-policy';

describe('route policy', () => {
  it('normalizes paths and query strings', () => {
    expect(normalizePath('/api/v1/tests/?page=1')).toBe('/api/v1/tests');
    expect(normalizePath('/')).toBe('/');
  });

  it('maps upstream prefixes', () => {
    expect(matchRoute('/api/v1/question-groups/123')?.upstream).toBe('QUESTION_BANK_SERVICE_URL');
    expect(matchRoute('/api/v1/tests/123/part-attempts')?.upstream).toBe('EXAM_SERVICE_URL');
    expect(matchRoute('/api/v1/unknown')).toBeUndefined();
  });

  it('allows public auth and health paths', () => {
    expect(isPublicPath('/api/v1/auth/login')).toBe(true);
    for (const path of ['/api/v1/auth/forgot-password', '/api/v1/auth/reset-password']) {
      expect(isPublicPath(path, 'POST')).toBe(true);
      expect(isPublicPath(path, 'GET')).toBe(false);
      expect(ipRateLimitPolicy('POST', path, false)?.bucket).toBe('password-recovery');
    }
    expect(isPublicPath('/api/v1/auth/change-password', 'POST')).toBe(false);
    expect(userRateLimitPolicy('POST', '/api/v1/auth/change-password').bucket).toBe(
      'change-password',
    );
    expect(isPublicPath('/api/v1/auth/me')).toBe(false);
    expect(isPublicPath('/health')).toBe(true);
    expect(isPublicPath('/status/')).toBe(true);
  });

  it('allows users to start full and part attempts', () => {
    expect(isTestAttemptStart('POST', '/api/v1/tests/t1/attempts')).toBe(true);
    expect(isTestAttemptStart('POST', '/api/v1/tests/t1/part-attempts')).toBe(true);
    expect(requiredRoles('POST', '/api/v1/tests/t1/attempts')).toEqual([]);
    expect(requiredRoles('POST', '/api/v1/tests/t1/part-attempts')).toEqual([]);
  });

  it('keeps user administration and search reindexing with system admins', () => {
    expect(requiredRoles('GET', '/api/v1/admin/users')).toEqual([RoleCode.SYSTEM_ADMIN]);
    expect(requiredRoles('GET', '/api/v1/admin/users/1')).toEqual([RoleCode.SYSTEM_ADMIN]);
    expect(requiredRoles('POST', '/api/v1/questions/reindex')).toEqual([RoleCode.SYSTEM_ADMIN]);
  });

  it('reserves all test mutations for content admins while keeping test reads available', () => {
    for (const [method, path] of [
      ['POST', '/api/v1/tests'],
      ['PATCH', '/api/v1/tests/t1'],
      ['DELETE', '/api/v1/tests/t1/'],
    ])
      expect(requiredRoles(method, path)).toEqual([RoleCode.CONTENT_ADMIN]);
    expect(requiredRoles('GET', '/api/v1/tests/t1')).toEqual([]);
    expect(matchRoute('/api/v1/tests')?.writeRoles).toEqual([RoleCode.CONTENT_ADMIN]);
  });

  it('applies ip limits to auth and anonymous traffic', () => {
    expect(ipRateLimitPolicy('OPTIONS', '/api/v1/auth/login', false)).toBeUndefined();
    expect(ipRateLimitPolicy('GET', '/health', false)).toBeUndefined();
    expect(ipRateLimitPolicy('POST', '/api/v1/auth/login', false)?.bucket).toBe('auth');
    expect(ipRateLimitPolicy('GET', '/api/v1/tests', false)?.bucket).toBe('anonymous');
    expect(ipRateLimitPolicy('GET', '/api/v1/tests', true)).toBeUndefined();
  });

  it('selects user limits by action', () => {
    expect(userRateLimitPolicy('POST', '/api/v1/attempts/a1/submit').bucket).toBe('submit');
    expect(userRateLimitPolicy('POST', '/api/v1/question-groups/g1/media/presign').bucket).toBe(
      'presign',
    );
    expect(userRateLimitPolicy('POST', '/api/v1/ai/chat').bucket).toBe('ai');
    expect(userRateLimitPolicy('GET', '/api/v1/tests').bucket).toBe('read');
  });

  it('uses longer timeouts for attempt submit, workbook import and topic vocabulary deletion', () => {
    expect(isSubmitPath('POST', '/api/v1/attempts/a1/submit')).toBe(true);
    expect(proxyTimeoutMs('POST', '/api/v1/attempts/a1/submit')).toBe(15_000);
    const importPath = '/api/v1/learning/admin/vocabularies/import';
    expect(proxyTimeoutMs('POST', importPath)).toBe(30_000);
    expect(proxyTimeoutMs('GET', importPath)).toBe(5_000);
    expect(requiredRoles('POST', importPath)).toEqual([RoleCode.CONTENT_ADMIN]);
    const clearTopicPath = '/api/v1/learning/admin/vocabulary-topics/t1/vocabularies';
    expect(proxyTimeoutMs('DELETE', clearTopicPath)).toBe(30_000);
    expect(proxyTimeoutMs('GET', clearTopicPath)).toBe(5_000);
    expect(requiredRoles('DELETE', clearTopicPath)).toEqual([RoleCode.CONTENT_ADMIN]);
    expect(proxyTimeoutMs('POST', '/api/v1/tests')).toBe(5_000);
  });
});

describe('P1 public methods and Learning roles', () => {
  it('only allows POST email activation endpoints without JWT', () => {
    expect(isPublicPath('/api/v1/auth/verify-email', 'POST')).toBe(true);
    expect(isPublicPath('/api/v1/auth/verify-email', 'GET')).toBe(false);
    expect(isPublicPath('/api/v1/auth/logout', 'POST')).toBe(false);
  });
  it.each(['vocabulary-topics', 'vocabularies', 'lessons'])(
    'allows both admin roles to read %s and reserves writes for content admins',
    (collection) => {
      const path = '/api/v1/learning/admin/' + collection;
      const readers = [RoleCode.CONTENT_ADMIN, RoleCode.SYSTEM_ADMIN];
      expect(requiredRoles('GET', path + '?size=5')).toEqual(readers);
      expect(requiredRoles('GET', path + '/id/')).toEqual(readers);
      expect(requiredRoles('POST', path)).toEqual([RoleCode.CONTENT_ADMIN]);
      expect(requiredRoles('PATCH', path + '/id')).toEqual([RoleCode.CONTENT_ADMIN]);
      expect(requiredRoles('DELETE', path + '/id')).toEqual([RoleCode.CONTENT_ADMIN]);
    },
  );
  it('keeps other Learning admin routes and media writes restricted to content admins', () => {
    expect(requiredRoles('GET', '/api/v1/learning/admin/other')).toEqual([RoleCode.CONTENT_ADMIN]);
    expect(requiredRoles('GET', '/api/v1/learning/admin/lessons/id/other')).toEqual([
      RoleCode.CONTENT_ADMIN,
    ]);
    expect(requiredRoles('POST', '/api/v1/learning/vocabularies/id/media/confirm')).toEqual([
      RoleCode.CONTENT_ADMIN,
    ]);
  });
});

describe.each(['learning', 'exam'])('independent guest rollout for %s', (flow) => {
  afterEach(() => jest.restoreAllMocks());
  it.each(['on', 'drain', 'off', 'bad-value'])('routes only permitted requests in %s', (mode) => {
    jest.replaceProperty(process, 'env', {
      ...process.env,
      GUEST_LEARNING_MODE: flow === 'learning' ? mode : 'on',
      GUEST_EXAM_MODE: flow === 'exam' ? mode : 'on',
    });
    for (const { path } of Object.values(examples)) {
      const [method, suffix] = path.split(' ');
      const url = '/api/v1/guest/' + suffix;
      const allowed =
        !suffix.startsWith(flow + '/') ||
        mode === 'on' ||
        (mode === 'drain' && /\/(quiz|draft|submit)$/.test(suffix));
      expect(isPublicPath(url, method)).toBe(allowed);
      expect(Boolean(matchRoute(url, method))).toBe(allowed);
    }
    expect(isPublicPath('/api/v1/auth/login', 'POST')).toBe(true);
    expect(isPublicPath('/api/v1/tests', 'GET')).toBe(false);
  });
});

describe('guest routes', () => {
  const routes = Object.values(examples).map(({ path }) => {
    const [method, suffix] = path.split(' ');
    return { method, path: '/api/v1/guest/' + suffix };
  });

  afterEach(() => jest.restoreAllMocks());

  it('releases exactly the nine reviewed flashcard and single-Part operations', () => {
    expect(routes).toHaveLength(9);
    expect([...releasedGuestOperations].sort()).toEqual([
      'GET exam/parts',
      'GET exam/tests',
      'GET learning/topics',
      'POST exam/draft',
      'POST exam/start',
      'POST exam/submit',
      'POST learning/quiz',
      'POST learning/start',
      'POST learning/submit',
    ]);
  });

  it('can release only the reviewed listing without opening its sibling operations', () => {
    jest.spyOn(releasedGuestOperations, 'has').mockImplementation((op) => op === 'GET exam/tests');
    expect(isPublicPath('/api/v1/guest/exam/tests', 'GET')).toBe(true);
    expect(isPublicPath('/api/v1/guest/exam/parts', 'GET')).toBe(false);
    expect(isPublicPath('/api/v1/guest/exam/start', 'POST')).toBe(false);
  });

  it.each(routes)('only releases $method $path when reviewed', ({ path, method }) => {
    const upstream = path.includes('/learning/') ? 'LEARNING_SERVICE_URL' : 'EXAM_SERVICE_URL';
    expect(matchRoute(path, method)).toMatchObject({ auth: 'public', upstream });
    expect(isPublicPath(path, method)).toBe(true);
    expect(isPublicPath(path)).toBe(false);
    expect(requiredRoles(method, path)).toEqual([]);
    const policy = ipRateLimitPolicy(method, path, false);
    expect(policy).toMatchObject({ scope: 'ip', failClosed: true });
    expect(ipRateLimitPolicy(method, path, true)).toEqual(policy);
    for (const other of ['GET', 'POST', 'HEAD', 'PUT', 'PATCH', 'OPTIONS', 'DELETE']) {
      if (method === other) continue;
      expect(isPublicPath(path, other)).toBe(false);
      expect(matchRoute(path, other)).toBeUndefined();
    }
    for (const alias of [path + '/', path + '/details', path.replace('/guest/', '/guest//')]) {
      expect(isPublicPath(alias, method)).toBe(false);
      expect(matchRoute(alias, method)).toBeUndefined();
    }
  });

  it('does not release neighboring paths or protected APIs', () => {
    expect(isPublicPath('/api/v1/guest/exam/parts?testId=t', 'GET')).toBe(true);
    for (const path of [
      '/api/v1/guest',
      '/api/v1/guest/learning/admin',
      '/api/v1/guest/exam/attempts',
      '/api/v1/guest/exam/full',
      '/api/v1/guest/exam/review',
      '/api/v1/guest/exam/answers',
      '/api/v1/guest/exam/%73tart',
      '/api/v1/guest/exam/../exam/start',
      '/api/v1/learning/student-vocabulary/topics',
      '/api/v1/tests',
      '/api/v1/attempts',
      '/api/v1/users/me',
      '/api/v1/admin/users',
    ]) {
      expect(isPublicPath(path, 'POST')).toBe(false);
      expect(isPublicPath(path, 'GET')).toBe(false);
    }
  });
});

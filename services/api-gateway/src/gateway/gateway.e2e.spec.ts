import { generateKeyPairSync } from 'node:crypto';
import { ConfigService } from '@nestjs/config';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { JwtService } from '@nestjs/jwt';
import { JwtPayload, RedisService, RoleCode } from '@toeic/common';
import examples from '@toeic/contracts/guest/examples.cjs';
import express, { Express } from 'express';
import httpProxy from 'http-proxy';
import {
  createServer,
  IncomingMessage,
  request as httpRequest,
  Server,
  ServerResponse,
} from 'node:http';
import { AddressInfo, Socket } from 'node:net';
import request from 'supertest';
import { configureGateway } from '../main';
import { HealthController } from '../health/health.controller';
import { createAuthorizationMiddleware } from './authorization.middleware';
import { createBodyLimitMiddleware } from './body-limit.middleware';
import { correlationIdMiddleware } from './correlation-id.middleware';
import { createJwtMiddleware } from './jwt.middleware';
import { gatewayNotFoundMiddleware } from './not-found.middleware';
import { createGatewayProxy } from './proxy';
import { releasedGuestOperations } from './guest-policy';
import {
  createIpRateLimitMiddleware,
  createUserRateLimitMiddleware,
} from './rate-limit.middleware';

const { publicKey: SECRET, privateKey: PRIVATE_KEY } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' },
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
});
const ISSUER = 'toeic-auth';
const AUDIENCE = 'toeic-api';

interface ReceivedRequest {
  method: string;
  url: string;
  body: string;
  headers: IncomingMessage['headers'];
}

function fakeConfig(upstreamUrl: string): ConfigService {
  const values: Record<string, string> = {
    AUTH_SERVICE_URL: upstreamUrl,
    QUESTION_BANK_SERVICE_URL: upstreamUrl,
    EXAM_SERVICE_URL: upstreamUrl,
    LEARNING_SERVICE_URL: upstreamUrl,
    ANALYTICS_SERVICE_URL: upstreamUrl,
    AI_CHATBOX_SERVICE_URL: upstreamUrl,
    JWT_ACCESS_PUBLIC_KEY: SECRET,
    JWT_ISSUER: ISSUER,
    JWT_AUDIENCE: AUDIENCE,
    CORS_ORIGINS: 'http://localhost:3006',
  };
  return {
    get: (key: string) => values[key],
  } as unknown as ConfigService;
}

function fakeRedis(): jest.Mocked<Pick<RedisService, 'consumeToken'>> {
  return {
    consumeToken: jest.fn().mockResolvedValue(true),
  };
}

function createTestApp(
  upstreamUrl: string,
  redis: ReturnType<typeof fakeRedis>,
  maxSockets = 128,
): Express {
  const app = express();
  const jwt = new JwtService({
    publicKey: SECRET,
    privateKey: PRIVATE_KEY,
    signOptions: { algorithm: 'RS256' },
  });

  app.use(correlationIdMiddleware);
  app.use(createBodyLimitMiddleware());
  app.use(createIpRateLimitMiddleware(redis as unknown as RedisService, fakeConfig(upstreamUrl)));
  app.use(
    createJwtMiddleware(jwt, {
      secret: SECRET,
      algorithm: 'RS256',
      issuer: ISSUER,
      audience: AUDIENCE,
    }),
  );
  app.use(createUserRateLimitMiddleware(redis as unknown as RedisService, fakeConfig(upstreamUrl)));
  app.use(createAuthorizationMiddleware());
  app.use(createGatewayProxy(fakeConfig(upstreamUrl), maxSockets));
  app.use(gatewayNotFoundMiddleware);
  return app;
}

function signToken(jwt: JwtService, overrides: Partial<JwtPayload> = {}): string {
  const payload: JwtPayload = {
    sub: 'user-1',
    sid: 'test-session',
    jti: 'test-jti',
    userVersion: '0',
    sessionVersion: '0',
    email: 'user@example.com',
    roles: [RoleCode.USER],
    type: 'access',
    ...overrides,
  };
  return jwt.sign(payload, { issuer: ISSUER, audience: AUDIENCE, expiresIn: '5m' });
}

async function chunkedRequest(
  app: Express,
  path: string,
  body: string,
  headers: Record<string, string> = {},
) {
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  try {
    return await new Promise<{ status: number; body: string }>((resolve, reject) => {
      const req = httpRequest(
        {
          hostname: '127.0.0.1',
          port: (server.address() as AddressInfo).port,
          path,
          method: 'PATCH',
          headers: { ...headers, 'Transfer-Encoding': 'chunked' },
        },
        (res) => {
          const chunks: Buffer[] = [];
          res.on('data', (chunk: Buffer) => chunks.push(chunk));
          res.on('end', () =>
            resolve({ status: res.statusCode ?? 0, body: Buffer.concat(chunks).toString() }),
          );
        },
      );
      req.on('error', reject);
      req.write(body);
      req.end();
    });
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

describe('guest gateway in memory', () => {
  const secret = 'g'.repeat(43);
  const cases = Object.values(examples).map((sample) => {
    const [method, suffix] = sample.path.split(' ');
    const query =
      method === 'GET'
        ? '?' +
          new URLSearchParams(
            Object.entries(sample.request).map<[string, string]>(([k, v]) => [k, String(v)]),
          )
        : '';
    return {
      method,
      url: '/api/v1/guest/' + suffix + query,
      body: method === 'POST' ? JSON.stringify(sample.request) : '',
    };
  });

  afterEach(() => jest.restoreAllMocks());

  // Run the Express chain with an unconnected socket, replacing only the
  // upstream transport. No live user, listening server or Redis is needed.
  async function dispatch(method: string, url: string, body = '', guestSecret = secret) {
    const redis = fakeRedis();
    const proxy = httpProxy.createProxyServer();
    jest.spyOn(httpProxy, 'createProxyServer').mockReturnValueOnce(proxy);
    const upstream = jest.spyOn(proxy, 'web').mockImplementation((req, res) => {
      const reply = new IncomingMessage(req.socket);
      reply.headers = { 'set-cookie': ['member=test'], 'x-guest-secret': secret };
      proxy.emit('proxyRes', reply, req, res);
      for (const [key, value] of Object.entries(reply.headers))
        if (value !== undefined) res.setHeader(key, value);
      (res as express.Response).json({ ok: true });
    });
    const app = createTestApp('http://example.invalid', redis);
    const socket = new Socket();
    const req = new IncomingMessage(socket);
    req.url = url;
    req.method = method;
    req.headers = {
      authorization: method === 'POST' ? 'Bearer unused' : undefined,
      cookie: 'member=test',
      'x-user-id': 'forged',
      'x-guest-secret': guestSecret,
      'content-type': 'application/json',
      'content-length': String(Buffer.byteLength(body)),
    };
    const res = new ServerResponse(req);
    try {
      const response = await new Promise<unknown>((resolve) => {
        Object.assign(res, { json: resolve });
        app(req, res);
        if (body) req.push(Buffer.from(body));
        req.push(null);
      });
      return { req, res, response, upstream, redis };
    } finally {
      socket.destroy();
    }
  }

  it.each(cases)(
    'isolates approved $method $url from member data',
    async ({ method, url, body }) => {
      const { req, res, upstream, redis } = await dispatch(method, url, body);
      expect(upstream).toHaveBeenCalledTimes(1);
      expect(res.statusCode).toBe(200);
      expect(req.url).toBe(url);
      expect((req as IncomingMessage & { rawBody: Buffer }).rawBody.toString()).toBe(body);
      expect(req.headers.authorization).toBeUndefined();
      expect(req.headers.cookie).toBeUndefined();
      expect(req.headers['x-user-id']).toBeUndefined();
      expect(req.headers['x-guest-secret']).toBe(method === 'POST' ? secret : undefined);
      expect(res.getHeader('x-guest-secret')).toBeUndefined();
      expect(res.getHeader('set-cookie')).toBeUndefined();
      expect(res.getHeader('cache-control')).toBe('no-store');
      expect(redis.consumeToken).toHaveBeenCalledTimes(1);
      expect(redis.consumeToken.mock.calls[0][0]).toMatch(/^ratelimit:ip:.*:guest-/);
    },
  );

  it('strips guest headers on non-guest routes and keeps protected reads behind JWT', async () => {
    const login = await dispatch('POST', '/api/v1/auth/login', '{}');
    expect(login.upstream).toHaveBeenCalledTimes(1);
    expect(login.req.headers['x-guest-secret']).toBeUndefined();
    for (const path of ['/api/v1/learning/student-vocabulary/topics', '/api/v1/attempts']) {
      const denied = await dispatch('GET', path);
      expect(denied.res.statusCode).toBe(401);
      expect(denied.upstream).not.toHaveBeenCalled();
    }
  });

  it('can close Part traffic independently of flashcards', async () => {
    jest.spyOn(releasedGuestOperations, 'has').mockImplementation((op) => !op.includes(' exam/'));
    const blocked = await dispatch('POST', '/api/v1/guest/exam/start');
    expect(blocked.res.statusCode).toBe(404);
    expect(blocked.upstream).not.toHaveBeenCalled();
    const learning = await dispatch('GET', '/api/v1/guest/learning/topics');
    expect(learning.upstream).toHaveBeenCalledTimes(1);
  });

  it('blocks misspelled, wrong-method and malformed requests before forwarding', async () => {
    const path = '/api/v1/guest/exam/start';
    for (const { method, url } of cases) {
      const denied = await dispatch(method === 'POST' ? 'GET' : 'POST', url);
      expect(denied.res.statusCode).toBe(404);
      expect(denied.upstream).not.toHaveBeenCalled();
    }
    for (const invalid of [path + '/', path + '/other', '/api/v1/guest/learning/admin']) {
      const denied = await dispatch('POST', invalid);
      expect(denied.res.statusCode).toBe(404);
      expect(denied.upstream).not.toHaveBeenCalled();
    }
    for (const value of ['', 'a'.repeat(42), secret + ', ' + secret, '/'.repeat(43)]) {
      const denied = await dispatch('POST', path, '{}', value);
      expect(denied.res.statusCode).toBe(400);
      expect(denied.response).toEqual({
        code: 'VALIDATION_ERROR',
        message: 'Invalid guest session',
      });
      expect(denied.upstream).not.toHaveBeenCalled();
    }
  });
});

describe('API Gateway e2e', () => {
  let upstream: Server;
  let upstreamUrl: string;
  let received: ReceivedRequest | undefined;
  let jwt: JwtService;

  beforeAll(async () => {
    jwt = new JwtService({
      publicKey: SECRET,
      privateKey: PRIVATE_KEY,
      signOptions: { algorithm: 'RS256' },
    });
    upstream = createServer((req: IncomingMessage, res: ServerResponse) => {
      const chunks: Buffer[] = [];
      req.on('data', (chunk: Buffer) => chunks.push(chunk));
      req.on('end', () => {
        received = {
          method: req.method ?? '',
          url: req.url ?? '',
          body: Buffer.concat(chunks).toString('utf8'),
          headers: req.headers,
        };
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ ok: true }));
      });
    });

    await new Promise<void>((resolve) => upstream.listen(0, '127.0.0.1', resolve));
    const address = upstream.address() as AddressInfo;
    upstreamUrl = `http://127.0.0.1:${address.port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve, reject) =>
      upstream.close((error) => (error ? reject(error) : resolve())),
    );
  });

  beforeEach(() => {
    received = undefined;
  });

  it('keeps the POST body intact and forwards identity headers', async () => {
    const redis = fakeRedis();
    const app = createTestApp(upstreamUrl, redis);
    const body = { durationMinutes: 45, parts: [1, 2, 3] };

    const response = await request(app)
      .post('/api/v1/tests/test-1/part-attempts')
      .set('Authorization', `Bearer ${signToken(jwt)}`)
      .set('X-Correlation-ID', 'corr-123')
      .set('X-User-ID', 'attacker')
      .set('X-User-Roles', 'SYSTEM_ADMIN')
      .set('X-User-Extra', 'forged')
      .send(body);

    expect(response.status).toBe(200);
    expect(received?.method).toBe('POST');
    expect(received?.url).toBe('/api/v1/tests/test-1/part-attempts');
    expect(JSON.parse(received?.body ?? '{}')).toEqual(body);
    expect(received?.headers['x-user-id']).toBe('user-1');
    expect(received?.headers['x-user-roles']).toBe('USER');
    expect(received?.headers['x-user-extra']).toBeUndefined();
    expect(received?.headers['x-correlation-id']).toBe('corr-123');
    expect(response.headers['x-correlation-id']).toBe('corr-123');
  });

  it('rejects missing and refresh tokens with 401', async () => {
    const app = createTestApp(upstreamUrl, fakeRedis());

    const missing = await request(app).get('/api/v1/tests');
    expect(missing.status).toBe(401);

    const refresh = await request(app)
      .get('/api/v1/tests')
      .set('Authorization', `Bearer ${signToken(jwt, { type: 'refresh' })}`);
    expect(refresh.status).toBe(401);
  });

  it('rejects insufficient roles with 403', async () => {
    const app = createTestApp(upstreamUrl, fakeRedis());

    const response = await request(app)
      .post('/api/v1/questions')
      .set('Authorization', `Bearer ${signToken(jwt)}`)
      .send({ stem: 'Question' });

    expect(response.status).toBe(403);
    expect(received).toBeUndefined();
  });

  it('lets public auth traffic through without a token', async () => {
    const app = createTestApp(upstreamUrl, fakeRedis());

    const response = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'user@example.com', password: 'secret' });

    expect(response.status).toBe(200);
    expect(received?.url).toBe('/api/v1/auth/login');
  });

  describe.each([
    { method: 'post' as const, path: '/api/v1/tests' },
    { method: 'patch' as const, path: '/api/v1/tests/test-1' },
    { method: 'delete' as const, path: '/api/v1/tests/test-1' },
    { method: 'post' as const, path: '/api/v1/questions' },
    { method: 'patch' as const, path: '/api/v1/questions/question-1' },
    { method: 'delete' as const, path: '/api/v1/questions/question-1' },
    { method: 'post' as const, path: '/api/v1/questions/question-1/media/presign' },
    { method: 'post' as const, path: '/api/v1/question-groups' },
    { method: 'patch' as const, path: '/api/v1/question-groups/group-1' },
    { method: 'delete' as const, path: '/api/v1/question-groups/group-1' },
    { method: 'post' as const, path: '/api/v1/question-groups/group-1/media/presign' },
  ])('content mutation $method $path', ({ method, path }) => {
    it('blocks a sole system admin before forwarding upstream', async () => {
      const app = createTestApp(upstreamUrl, fakeRedis());
      const pending = request(app)[method](path);
      const response = await pending
        .set('Authorization', `Bearer ${signToken(jwt, { roles: [RoleCode.SYSTEM_ADMIN] })}`)
        .send({ title: 'Forbidden write' });
      expect(response.status).toBe(403);
      expect(received).toBeUndefined();
    });

    it.each([
      { roles: [RoleCode.CONTENT_ADMIN] },
      { roles: [RoleCode.SYSTEM_ADMIN, RoleCode.CONTENT_ADMIN] },
    ])('forwards for a role set containing CONTENT_ADMIN: %j', async ({ roles }) => {
      const app = createTestApp(upstreamUrl, fakeRedis());
      const pending = request(app)[method](path);
      const response = await pending
        .set('Authorization', `Bearer ${signToken(jwt, { roles })}`)
        .send({ title: 'Allowed write' });
      expect(response.status).toBe(200);
      expect(received?.url).toBe(path);
      expect(received?.method).toBe(method.toUpperCase());
    });
  });

  it.each([
    '/api/v1/tests',
    '/api/v1/tests/test-1',
    '/api/v1/tests/test-1/parts',
    '/api/v1/questions/details',
    '/api/v1/question-groups/details',
  ])('keeps system-admin exam content reads available: %s', async (path) => {
    const app = createTestApp(upstreamUrl, fakeRedis());
    const response = await request(app)
      .get(path)
      .set('Authorization', `Bearer ${signToken(jwt, { roles: [RoleCode.SYSTEM_ADMIN] })}`);
    expect(response.status).toBe(200);
    expect(received?.url).toBe(path);
  });

  it('does not retain one server-close listener per proxied request', async () => {
    let connections = 0;
    const connected = () => {
      connections++;
    };
    upstream.on('connection', connected);
    const app = createTestApp(upstreamUrl, fakeRedis());
    const server = app.listen(0, '127.0.0.1');
    await new Promise<void>((resolve) => server.once('listening', resolve));
    try {
      for (let i = 0; i < 20; i++)
        expect(
          (
            await request(server)
              .get('/api/v1/tests')
              .set('Authorization', `Bearer ${signToken(jwt)}`)
          ).status,
        ).toBe(200);
      expect(server.listenerCount('close')).toBeLessThanOrEqual(2);
      expect(connections).toBeLessThan(3);
    } finally {
      upstream.off('connection', connected);
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('preserves correlation headers when concurrent requests queue for upstream sockets', async () => {
    let active = 0,
      peak = 0;
    const slow = createServer((req, res) => {
      peak = Math.max(peak, ++active);
      req.resume();
      setTimeout(() => {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ correlationId: req.headers['x-correlation-id'] }));
        active--;
      }, 100);
    });
    await new Promise<void>((resolve) => slow.listen(0, '127.0.0.1', resolve));
    const app = createTestApp(
      `http://127.0.0.1:${(slow.address() as AddressInfo).port}`,
      fakeRedis(),
      2,
    );
    const server = app.listen(0, '127.0.0.1');
    await new Promise<void>((resolve) => server.once('listening', resolve));
    const token = signToken(jwt);
    try {
      const responses = await Promise.all(
        Array.from({ length: 8 }, (_, i) =>
          request(server)
            .get('/api/v1/tests')
            .set('Authorization', `Bearer ${token}`)
            .set('X-Correlation-ID', `queued-${i}`),
        ),
      );
      responses.forEach((response, i) => {
        expect(response.status).toBe(200);
        expect(response.body.correlationId).toBe(`queued-${i}`);
      });
      expect(peak).toBe(2);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
      await new Promise<void>((resolve) => slow.close(() => resolve()));
    }
  });

  it('returns 429 when the user bucket is exhausted', async () => {
    const redis = fakeRedis();
    redis.consumeToken.mockResolvedValueOnce(false);
    const app = createTestApp(upstreamUrl, redis);

    const response = await request(app)
      .get('/api/v1/tests')
      .set('Authorization', `Bearer ${signToken(jwt)}`);

    expect(response.status).toBe(429);
    expect(response.headers['retry-after']).toBeDefined();
    expect(received).toBeUndefined();
  });

  it('rejects invalid issuer, audience, expiration and missing expiration', async () => {
    const app = createTestApp(upstreamUrl, fakeRedis());
    for (const options of [
      { issuer: 'other', audience: AUDIENCE, expiresIn: 300 },
      { issuer: ISSUER, audience: 'other', expiresIn: 300 },
      { issuer: ISSUER, audience: AUDIENCE, expiresIn: -1 },
      { issuer: ISSUER, audience: AUDIENCE },
    ]) {
      const token = jwt.sign(
        {
          sub: 'user-1',
          type: 'access',
          roles: ['USER'],
          sid: 'test-session',
          jti: 'test-jti',
          userVersion: '0',
          sessionVersion: '0',
        },
        options,
      );
      expect(
        (await request(app).get('/api/v1/tests').set('Authorization', `Bearer ${token}`)).status,
      ).toBe(401);
    }
    expect(received).toBeUndefined();
  });

  it('rejects oversized bodies with and without content-length before forwarding', async () => {
    const app = createTestApp(upstreamUrl, fakeRedis());
    const body = 'a'.repeat(1024 * 1024 + 1);
    const response = await request(app)
      .post('/api/v1/auth/login')
      .set('Content-Type', 'text/plain')
      .send(body);
    expect(response.status).toBe(413);
    expect(response.body.code).toBe('PAYLOAD_TOO_LARGE');
    const chunked = await chunkedRequest(app, '/api/v1/auth/login', body);
    expect(chunked.status).toBe(413);
    expect(JSON.parse(chunked.body).code).toBe('PAYLOAD_TOO_LARGE');
    expect(received).toBeUndefined();
  });

  it('accepts a workbook payload above 1 MiB only on the content-admin import route', async () => {
    const app = createTestApp(upstreamUrl, fakeRedis());
    const path = '/api/v1/learning/admin/vocabularies/import';
    const body = JSON.stringify({ example: 'đ'.repeat(600_000) });
    const denied = await request(app)
      .post(path)
      .set('Authorization', `Bearer ${signToken(jwt)}`)
      .set('Content-Type', 'application/json')
      .send(body);
    expect(denied.status).toBe(403);
    expect(received).toBeUndefined();

    const authorization = `Bearer ${signToken(jwt, { roles: [RoleCode.CONTENT_ADMIN] })}`;
    const accepted = await request(app)
      .post(path)
      .set('Authorization', authorization)
      .set('Content-Type', 'application/json')
      .set('Idempotency-Key', 'workbook-import')
      .send(body);
    expect(accepted.status).toBe(200);
    expect(received?.body).toBe(body);

    const oversized = await request(app)
      .post(path)
      .set('Authorization', authorization)
      .set('Content-Type', 'application/json')
      .set('Content-Length', String(4 * 1024 * 1024 + 1));
    expect(oversized.status).toBe(413);
  });

  it('forwards a chunked PATCH body byte-for-byte and preserves query strings', async () => {
    const app = createTestApp(upstreamUrl, fakeRedis());
    const body = '{ "text": "Tiếng Việt", "value": 1 }';
    const response = await chunkedRequest(app, '/api/v1/questions/q1?revision=2', body, {
      Authorization: `Bearer ${signToken(jwt, { roles: [RoleCode.CONTENT_ADMIN] })}`,
      'Content-Type': 'application/json',
    });
    expect(response.status).toBe(200);
    expect(received?.body).toBe(body);
    expect(received?.url).toBe('/api/v1/questions/q1?revision=2');
  });

  it('returns consistent 502 responses for missing upstream config and connection failure', async () => {
    const closedServer = createServer();
    await new Promise<void>((resolve) => closedServer.listen(0, '127.0.0.1', resolve));
    const port = (closedServer.address() as AddressInfo).port;
    await new Promise<void>((resolve) => closedServer.close(() => resolve()));
    for (const url of ['', `http://127.0.0.1:${port}`]) {
      const response = await request(createTestApp(url, fakeRedis()))
        .post('/api/v1/auth/login')
        .send({});
      expect(response.status).toBe(502);
      expect(response.body.code).toBe('UPSTREAM_ERROR');
      expect(response.body.correlationId).toBe(response.headers['x-correlation-id']);
      expect(response.body).not.toHaveProperty('stack');
    }
  });

  it('returns 504 when an upstream does not respond', async () => {
    const hanging = createServer((req) => req.resume());
    await new Promise<void>((resolve) => hanging.listen(0, '127.0.0.1', resolve));
    try {
      const url = `http://127.0.0.1:${(hanging.address() as AddressInfo).port}`;
      const response = await request(createTestApp(url, fakeRedis()))
        .get('/api/v1/tests')
        .set('Authorization', `Bearer ${signToken(jwt)}`);
      expect(response.status).toBe(504);
      expect(response.body.code).toBe('UPSTREAM_TIMEOUT');
    } finally {
      hanging.closeAllConnections();
      await new Promise<void>((resolve) => hanging.close(() => resolve()));
    }
  }, 10_000);

  it('fails open for reads when Redis is unavailable and returns 404 for unknown API routes', async () => {
    const redis = fakeRedis();
    redis.consumeToken.mockRejectedValue(new Error('Redis unavailable'));
    const app = createTestApp(upstreamUrl, redis);
    const token = signToken(jwt);
    expect(
      (await request(app).get('/api/v1/tests').set('Authorization', `Bearer ${token}`)).status,
    ).toBe(200);
    const response = await request(app)
      .get('/api/v1/unknown')
      .set('Authorization', `Bearer ${token}`);
    expect(response.status).toBe(404);
    expect(response.body.code).toBe('NOT_FOUND');
  });
});

describe('gateway bootstrap middleware', () => {
  let app: INestApplication;
  const redis = fakeRedis();

  beforeAll(async () => {
    const module = await Test.createTestingModule({ controllers: [HealthController] }).compile();
    app = module.createNestApplication({ bodyParser: false });
    configureGateway(
      app,
      fakeConfig('http://127.0.0.1:1'),
      redis as unknown as RedisService,
      new JwtService({
        publicKey: SECRET,
        privateKey: PRIVATE_KEY,
        signOptions: { algorithm: 'RS256' },
      }),
    );
    await app.init();
  });

  afterAll(async () => app.close());

  it('serves health and status locally without JWT or rate limiting', async () => {
    redis.consumeToken.mockClear();
    for (const path of ['/health', '/status']) {
      const response = await request(app.getHttpServer()).get(path);
      expect(response.status).toBe(200);
      expect(response.body.status).toBe('ok');
      expect(response.headers['x-correlation-id']).toBeDefined();
      expect(response.headers['x-content-type-options']).toBe('nosniff');
      expect(response.headers['x-powered-by']).toBeUndefined();
    }
    expect(redis.consumeToken).not.toHaveBeenCalled();
  });

  it('allows configured CORS origins with credentials and handles preflight before authentication', async () => {
    const response = await request(app.getHttpServer())
      .options('/api/v1/tests')
      .set('Origin', 'http://localhost:3006')
      .set('Access-Control-Request-Method', 'POST')
      .set('Access-Control-Request-Headers', 'authorization,idempotency-key');
    expect(response.status).toBe(204);
    expect(response.headers['access-control-allow-origin']).toBe('http://localhost:3006');
    expect(response.headers['access-control-allow-credentials']).toBe('true');
    expect(response.headers['access-control-allow-headers']).toContain('Idempotency-Key');
    expect(response.headers['x-correlation-id']).toBeDefined();
    const denied = await request(app.getHttpServer())
      .get('/health')
      .set('Origin', 'https://untrusted.example');
    expect(denied.headers['access-control-allow-origin']).toBeUndefined();
  });
});

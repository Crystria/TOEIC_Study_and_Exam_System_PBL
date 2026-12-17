import { ConfigService } from '@nestjs/config';
import { RedisService } from '@toeic/common';
import { Request, Response } from 'express';
import {
  createIpRateLimitMiddleware,
  createUserRateLimitMiddleware,
} from './rate-limit.middleware';

describe('rate limit Redis deadline', () => {
  it('applies the existing fail-open policy without hanging protected reads', async () => {
    const next = jest.fn();
    const middleware = createUserRateLimitMiddleware(
      { consumeToken: () => new Promise(() => undefined) } as unknown as RedisService,
      { get: () => undefined } as unknown as ConfigService,
    );
    await middleware(
      { method: 'GET', path: '/api/v1/tests', user: { sub: 'p6-test' } } as unknown as Request,
      {} as Response,
      next,
    );
    expect(next).toHaveBeenCalledTimes(1);
  });
});

describe('guest traffic behind the web bridge', () => {
  const config = { get: () => undefined } as unknown as ConfigService;
  async function send(
    middleware: ReturnType<typeof createIpRateLimitMiddleware>,
    action: string,
    browser: number,
    ip = '192.0.2.1',
  ) {
    const req = {
      method: 'POST',
      path: '/api/v1/guest/exam/' + action,
      ip,
      headers: {
        'x-guest-secret': String(browser).repeat(43),
        authorization: browser === 1 ? 'Bearer test-value' : undefined,
      },
    } as unknown as Request;
    const res = { status: jest.fn().mockReturnThis(), json: jest.fn(), setHeader: jest.fn() };
    const next = jest.fn();
    await middleware(req, res as unknown as Response, next);
    return { res, next };
  }

  it('shares 30 immediate starts across two browsers but preserves draft and other IP quotas', async () => {
    // Simulate a burst with no time elapsed between requests, so there is no refill.
    const usage = new Map<string, number>();
    const redis = {
      consumeToken: async (key: string, capacity: number) => {
        const used = (usage.get(key) ?? 0) + 1;
        usage.set(key, used);
        return used <= capacity;
      },
    };
    const middleware = createIpRateLimitMiddleware(redis as unknown as RedisService, config);
    for (let i = 0; i < 30; i++)
      expect((await send(middleware, 'start', i % 2)).next).toHaveBeenCalled();
    const { next, res } = await send(middleware, 'start', 1);
    expect(next).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(429);
    expect(res.setHeader).toHaveBeenCalledWith('Retry-After', '2');
    expect((await send(middleware, 'draft', 1)).next).toHaveBeenCalled();
    expect((await send(middleware, 'start', 1, '192.0.2.2')).next).toHaveBeenCalled();
    expect(usage.get('ratelimit:ip:192.0.2.1:guest-start')).toBe(31);
    expect(usage.get('ratelimit:ip:192.0.2.1:guest-draft')).toBe(1);
  });

  it('returns a safe 503 and does not forward guest traffic if Redis fails', async () => {
    const middleware = createIpRateLimitMiddleware(
      {
        consumeToken: jest.fn().mockRejectedValue(new Error('private detail')),
      } as unknown as RedisService,
      config,
    );
    const { next, res } = await send(middleware, 'draft', 1);
    expect(next).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(503);
    expect(res.json).toHaveBeenCalledWith({
      code: 'DEPENDENCY_UNAVAILABLE',
      message: 'Service temporarily unavailable',
    });
  });
});

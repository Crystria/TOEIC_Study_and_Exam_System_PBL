import { INestApplication, ValidationPipe } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { AuthorizationStateVerifier, RoleCode, RolesGuard } from '@toeic/common';
import request from 'supertest';
import { ExamAuthGuard } from '../../exam-auth.guard';
import { fullFixture } from '../../test-fixtures';
import { TestsController } from './tests.controller';
import { TestsService } from './tests.service';

describe('Test HTTP write authorization', () => {
  let app: INestApplication;
  const jwt = { verifyAsync: jest.fn() };
  const authorization = { verify: jest.fn() };
  const service = {
    presignAudio: jest.fn(),
    list: jest.fn(),
    findById: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    remove: jest.fn(),
  };
  const claims = {
    sub: 'test-editor',
    sid: 'test-session',
    jti: 'test-token',
    type: 'access',
    userVersion: '0',
    sessionVersion: '0',
    iat: 1,
    exp: 9999999999,
  };
  const create = {
    title: 'Full test fixture',
    durationSeconds: 7200,
    questions: fullFixture().items,
  };
  const mutations = [
    {
      method: 'post' as const,
      path: '/api/v1/tests/media/presign',
      body: {},
      handler: 'presignAudio' as const,
    },
    { method: 'post' as const, path: '/api/v1/tests', body: create, handler: 'create' as const },
    {
      method: 'patch' as const,
      path: '/api/v1/tests/test-1',
      body: { title: 'Edited test' },
      handler: 'update' as const,
    },
    {
      method: 'delete' as const,
      path: '/api/v1/tests/test-1',
      body: {},
      handler: 'remove' as const,
    },
  ];

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [TestsController],
      providers: [
        { provide: TestsService, useValue: service },
        { provide: JwtService, useValue: jwt },
        { provide: AuthorizationStateVerifier, useValue: authorization },
        { provide: APP_GUARD, useClass: ExamAuthGuard },
        { provide: APP_GUARD, useClass: RolesGuard },
      ],
    }).compile();
    app = module.createNestApplication({ logger: false });
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: true }),
    );
    await app.init();
  });

  afterAll(async () => app?.close());

  beforeEach(() => {
    jest.resetAllMocks();
    jwt.verifyAsync.mockResolvedValue({ ...claims, roles: [RoleCode.CONTENT_ADMIN] });
    authorization.verify.mockResolvedValue(undefined);
    service.list.mockResolvedValue({ items: [], total: 0 });
    service.findById.mockResolvedValue({ testId: 'test-1' });
    service.create.mockResolvedValue({ testId: 'test-1' });
    service.update.mockResolvedValue({ testId: 'test-1' });
    service.remove.mockResolvedValue({ success: true });
  });

  describe.each(mutations)('$method $path', ({ method, path, body, handler }) => {
    it('rejects unauthenticated requests before invoking a mutation', async () => {
      const response = await request(app.getHttpServer())[method](path).send(body);
      expect(response.status).toBe(401);
      expect(service[handler]).not.toHaveBeenCalled();
    });

    it.each([[RoleCode.SYSTEM_ADMIN], [RoleCode.USER]])(
      'rejects roles %j before invoking any mutation',
      async (role) => {
        jwt.verifyAsync.mockResolvedValue({ ...claims, roles: [role] });
        const pending = request(app.getHttpServer())[method](path);
        const response = await pending.auth('isolated-token', { type: 'bearer' }).send(body);
        expect(response.status).toBe(403);
        expect(service.create).not.toHaveBeenCalled();
        expect(service.update).not.toHaveBeenCalled();
        expect(service.remove).not.toHaveBeenCalled();
      },
    );

    it.each([
      { roles: [RoleCode.CONTENT_ADMIN] },
      { roles: [RoleCode.SYSTEM_ADMIN, RoleCode.CONTENT_ADMIN] },
    ])('accepts a role set containing CONTENT_ADMIN: %j', async ({ roles }) => {
      jwt.verifyAsync.mockResolvedValue({ ...claims, roles });
      const pending = request(app.getHttpServer())[method](path);
      const response = await pending.auth('isolated-token', { type: 'bearer' }).send(body);
      expect(response.status).toBe(method === 'post' ? 201 : 200);
      expect(service[handler]).toHaveBeenCalledTimes(1);
    });
  });

  it('keeps test list and detail available to authenticated system admins', async () => {
    jwt.verifyAsync.mockResolvedValue({ ...claims, roles: [RoleCode.SYSTEM_ADMIN] });
    expect(
      (
        await request(app.getHttpServer())
          .get('/api/v1/tests')
          .auth('isolated-token', { type: 'bearer' })
      ).status,
    ).toBe(200);
    expect(
      (
        await request(app.getHttpServer())
          .get('/api/v1/tests/test-1')
          .auth('isolated-token', { type: 'bearer' })
      ).status,
    ).toBe(200);
    expect(service.list).toHaveBeenCalledWith(expect.anything(), true);
    expect(service.findById).toHaveBeenCalledWith('test-1', false);
  });
  it.each([RoleCode.USER, RoleCode.CONTENT_ADMIN, RoleCode.SYSTEM_ADMIN])(
    'only permits explicit draft detail requests for admins (%s)',
    async (role) => {
      jwt.verifyAsync.mockResolvedValue({ ...claims, roles: [role] });
      for (const query of ['', '?includeDrafts=true']) {
        await request(app.getHttpServer())
          .get('/api/v1/tests/test-1' + query)
          .auth('isolated-token', { type: 'bearer' })
          .expect(200);
        expect(service.findById).toHaveBeenLastCalledWith(
          'test-1',
          query !== '' && role !== RoleCode.USER,
        );
      }
    },
  );
});

describe('Draft visibility', () => {
  it.each([
    { admin: true, status: 'DRAFT' as const, isDraft: true },
    { admin: true, status: 'PUBLISHED' as const, isDraft: false },
    { admin: false, status: 'DRAFT' as const, isDraft: false },
  ])('filters $status before paging for admin=$admin', async ({ admin, status, isDraft }) => {
    const findMany = jest.fn().mockResolvedValue([]);
    const count = jest.fn().mockResolvedValue(14);
    const service = new TestsService(
      {
        test: { findMany, count },
        $transaction: (calls: Promise<unknown>[]) => Promise.all(calls),
      } as never,
      {} as never,
    );
    const result = await service.list(
      { page: 2, size: 10, includeDeleted: false, includeDrafts: true, status, keyword: 'ETS' },
      admin,
    );
    const where = findMany.mock.calls[0][0].where;
    expect(where).toMatchObject({
      isDraft,
      deletedAt: null,
      OR: expect.arrayContaining([{ title: { contains: 'ETS', mode: 'insensitive' } }]),
    });
    expect(count).toHaveBeenCalledWith({ where });
    expect(findMany.mock.calls[0][0]).toMatchObject({ skip: 10, take: 10 });
    expect(result.total).toBe(14);
  });

  it.each([
    [false, false, false],
    [false, true, false],
    [true, false, false],
    [true, true, true],
  ])('admin=%s includeDrafts=%s returns drafts=%s', async (admin, includeDrafts, visible) => {
    const findMany = jest.fn().mockResolvedValue([]);
    const count = jest.fn().mockResolvedValue(0);
    const tests = new TestsService(
      {
        test: { findMany, count },
        $transaction: (calls: Promise<unknown>[]) => Promise.all(calls),
      } as never,
      {} as never,
    );
    await tests.list({ page: 1, size: 10, includeDeleted: false, includeDrafts }, admin);
    const where = { deletedAt: null, ...(visible ? {} : { isDraft: false }) };
    expect(findMany.mock.calls[0][0].where).toEqual(where);
    expect(count).toHaveBeenCalledWith({ where });
  });
});

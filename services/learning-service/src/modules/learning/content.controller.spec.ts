import { INestApplication } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { RoleCode, RolesGuard } from '@toeic/common';
import { NextFunction, Response } from 'express';
import request from 'supertest';
import { ContentAdminController } from './content.controller';
import { ContentService } from './content.service';

describe('Learning admin access', () => {
  let app: INestApplication;
  let role: RoleCode;
  const id = '00000000-0000-4000-8000-000000000001';

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [ContentAdminController],
      providers: [
        { provide: APP_GUARD, useClass: RolesGuard },
        {
          provide: ContentService,
          useValue: {
            list: () => ({ items: [{ id }] }),
            get: () => ({ id }),
            present: (_kind: string, row: object) => row,
          },
        },
      ],
    }).compile();
    app = module.createNestApplication({ logger: false });
    app.use((req: { user: { roles: RoleCode[] } }, _res: Response, next: NextFunction) => {
      req.user = { roles: [role] };
      next();
    });
    await app.init();
  });

  afterAll(async () => app?.close());

  describe.each(['vocabulary-topics', 'vocabularies', 'lessons'])('%s', (collection) => {
    const path = '/learning/admin/' + collection;
    const detail = path + '/' + id;

    it.each([RoleCode.CONTENT_ADMIN, RoleCode.SYSTEM_ADMIN])(
      'allows %s to read',
      async (reader) => {
        role = reader;
        const api = request(app.getHttpServer());
        await api.get(path).expect(200, { items: [{ id }] });
        await api.get(detail).expect(200, { id });
      },
    );

    it('rejects reads from regular users', async () => {
      role = RoleCode.USER;
      const api = request(app.getHttpServer());
      await api.get(path).expect(403);
      await api.get(detail).expect(403);
    });

    it('rejects writes from system admins', async () => {
      role = RoleCode.SYSTEM_ADMIN;
      const api = request(app.getHttpServer());
      await api.post(path).expect(403);
      await api.patch(detail).expect(403);
      await api.delete(detail).expect(403);
    });
  });
});

import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../prisma/prisma.service';
import { SearchService } from './search.service';

describe('versioned search indexing', () => {
  function setup(deletedAt: Date | null = null) {
    const q = {
      id: 'q1',
      part: 7,
      type: 'PASSAGE',
      questionText: 'Question text',
      transcript: null,
      explanation: 'Explanation',
      correctOption: 'SECRET_ANSWER',
      difficulty: 'EASY',
      tags: [{ tag: { name: 'tag' } }],
      groupId: 'g1',
      updatedAt: new Date(1000),
      deletedAt,
      group: {
        updatedAt: new Date(2000),
        passageText: 'Full passage',
        transcript: 'Group transcript',
        assets: [{ content: 'Second passage' }],
      },
    };
    const prisma = { question: { findUnique: jest.fn().mockResolvedValue(q) } };
    const search = new SearchService(
      { get: () => undefined } as unknown as ConfigService,
      prisma as unknown as PrismaService,
    );
    const index = jest.spyOn(search['client'], 'index').mockResolvedValue({} as never);
    return { search, index };
  }
  it('indexes complete text without the answer key, using the group update version', async () => {
    const { search, index } = setup();
    try {
      await search.syncQuestion('q1');
      const call = index.mock.calls[0][0];
      expect(call).toMatchObject({
        version: 2000,
        version_type: 'external_gte',
        document: {
          questionText: 'Question text',
          groupText: 'Full passage Group transcript Second passage',
          tags: ['tag'],
        },
      });
      expect(JSON.stringify(call)).not.toContain('SECRET_ANSWER');
    } finally {
      await search.onModuleDestroy();
    }
  });
  it('writes a hidden tombstone for archives and ignores older-version conflicts', async () => {
    const { search, index } = setup(new Date(3000));
    try {
      await search.syncQuestion('q1');
      expect(index.mock.calls[0][0]).toMatchObject({
        version: 3000,
        document: { id: 'q1', deletedAt: new Date(3000) },
      });
      index.mockRejectedValueOnce({ meta: { statusCode: 409 } });
      await expect(search.syncQuestion('q1')).resolves.toBeUndefined();
      index.mockRejectedValueOnce(new Error('ES down'));
      await expect(search.syncQuestion('q1')).rejects.toThrow('ES down');
    } finally {
      await search.onModuleDestroy();
    }
  });
});

describe('Question bank pagination', () => {
  it.each(['browse', 'stale', 'missing', 'partial'])(
    'uses current records for %s results',
    async (scenario) => {
      const question = {
        findMany: jest.fn().mockResolvedValue([{ id: 'current' }]),
        count: jest.fn().mockResolvedValue(48),
      };
      const prisma = {
        question,
        $transaction: (queries: Promise<unknown>[]) => Promise.all(queries),
      };
      const service = new SearchService(
        { get: () => undefined } as unknown as ConfigService,
        prisma as unknown as PrismaService,
      );
      const hits = scenario === 'missing' ? [] : [{ _id: 'gone' }, { _id: 'current' }];
      const request = jest
        .spyOn(service['client'], 'search')
        .mockResolvedValue({ hits: { hits, total: { value: 36 } } } as never);
      if (scenario === 'stale') question.findMany.mockResolvedValueOnce([]);
      try {
        const page = await service.search({
          part: 1,
          keyword: scenario === 'browse' ? undefined : 'current',
          page: 2,
          size: 10,
        });
        expect(page).toMatchObject({ items: [{ id: 'current' }], total: 48, totalPages: 5 });
        expect(request).toHaveBeenCalledTimes(scenario === 'browse' ? 0 : 1);
        const args = question.findMany.mock.calls.at(-1)![0];
        expect(args).toMatchObject({ skip: 10, take: 10, where: { part: 1, deletedAt: null } });
        expect(question.count).toHaveBeenCalledWith({ where: args.where });
      } finally {
        await service.onModuleDestroy();
      }
    },
  );
});

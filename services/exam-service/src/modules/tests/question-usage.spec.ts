import { TestsService } from './tests.service';

describe('questionUsage', () => {
  it.each([
    [1, 0],
    [0, 1],
    [2, 3],
    [0, 0],
  ])('reports %i drafts and %i published tests', async (drafts, published) => {
    const groupBy = jest.fn().mockResolvedValue(
      [
        { isDraft: true, _count: { _all: drafts } },
        { isDraft: false, _count: { _all: published } },
      ].filter((row) => row._count._all),
    );
    const service = new TestsService({ test: { groupBy } } as never, {} as never);
    expect(await service.questionUsage('q')).toEqual({
      questionId: 'q',
      inUse: drafts + published > 0,
      drafts,
      published,
    });
    expect(groupBy).toHaveBeenCalledWith({
      by: ['isDraft'],
      where: { deletedAt: null, questions: { some: { questionId: 'q' } } },
      _count: { _all: true },
    });
  });
});

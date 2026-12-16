import { event, type Tx } from '../../core';
import type { PrismaService } from '../../prisma/prisma.service';
import type { ContentService } from './content.service';
import { ProgressService } from './progress.service';
import { StudentVocabularyService } from './student-vocabulary.service';

jest.mock('../../core', () => ({ ...jest.requireActual('../../core'), event: jest.fn() }));

const at = new Date('2026-12-16T03:00:00Z');

function fixture() {
  const upsert = jest.fn(({ create }) => Promise.resolve(create));
  const mastery = jest.fn();
  const findUnique = jest.fn().mockResolvedValue(null);
  const tx = {
    userVocabularyProgress: { findUnique, upsert },
    personalVocabulary: { findUnique: jest.fn().mockResolvedValue({ progress: [] }) },
    userPersonalVocabularyProgress: { upsert },
    studentVocabularyState: { upsert: mastery },
  } as unknown as Tx;
  const service = new ProgressService({} as PrismaService);
  return { tx, service, mastery, findUnique, upsert };
}

describe('Flashcard learning credit', () => {
  beforeEach(() => jest.clearAllMocks());

  it.each([1, 3, 5])(
    'credits both libraries at quality %i without inflating mastery',
    async (q) => {
      const { tx, service, mastery } = fixture();
      const shared = await service.reviewInTx(tx, 'u', 'w', q, '0', 'op', at, 's', 'flashcard');
      const personal = await service.reviewPersonalInTx(
        tx,
        'u',
        'p',
        q,
        0n,
        at,
        'op2',
        's2',
        'flashcard',
      );
      for (const result of [shared, personal]) {
        expect(result.state).toMatchObject({ quality: q, firstLearnedAt: at.toISOString() });
      }
      expect(mastery).toHaveBeenCalledTimes(q === 5 ? 1 : 0);
      expect(jest.mocked(event).mock.calls.map((call) => call[3])).toEqual([
        expect.objectContaining({ firstLearned: true, vocabularyId: 'w' }),
        expect.objectContaining({ firstLearned: true, vocabularyId: 'p' }),
      ]);
    },
  );

  it('keeps the original date and does not count a later low rating twice', async () => {
    const { tx, service, findUnique, upsert } = fixture();
    await service.reviewInTx(tx, 'u', 'w', 5, '0', 'op', at, 's', 'flashcard');
    findUnique.mockResolvedValue(upsert.mock.calls[0][0].create);
    const later = new Date(at.getTime() + 86400000);
    const result = await service.reviewInTx(tx, 'u', 'w', 1, '1', 'op2', later, 's2', 'flashcard');
    expect(result.state).toMatchObject({ firstLearnedAt: at.toISOString(), quality: 1 });
    expect(jest.mocked(event).mock.calls[1][3]).toMatchObject({ firstLearned: false });
  });

  it.each(['standard', 'historical'] as const)('keeps the %s threshold', async (source) => {
    const { tx, service } = fixture();
    const result = await service.reviewInTx(tx, 'u', 'w', 1, '0', 'op', at, 's', source);
    expect(result.state).toMatchObject({ firstLearnedAt: null });
  });

  it('rejects a stale revision before crediting a word', async () => {
    const { tx, service, upsert } = fixture();
    await expect(
      service.reviewInTx(tx, 'u', 'w', 1, '1', 'op', at, 's', 'flashcard'),
    ).rejects.toThrow();
    expect(upsert).not.toHaveBeenCalled();
    expect(event).not.toHaveBeenCalled();
  });

  it.each([
    { state: { viewed: true }, progress: [], learned: false },
    { state: { learnedManually: true }, progress: [], learned: true },
    { state: { everMastered: true }, progress: [], learned: true },
    { state: {}, progress: [{ quality: 1 }], learned: true },
    { state: { learnedManually: true }, progress: [{ quality: 3 }], learned: true },
  ])('reads existing state $state and progress $progress', async ({ state, progress, learned }) => {
    const findFirst = jest.fn().mockResolvedValue({ studentStates: [state], progress });
    const db = { vocabulary: { findFirst } } as unknown as PrismaService;
    const service = new StudentVocabularyService(db, {
      present: jest.fn(),
    } as unknown as ContentService);
    expect(await service.readWord('u', 't', 'w')).toMatchObject({ learned });
    expect(findFirst.mock.calls[0][0].include).toMatchObject({
      studentStates: { where: { userId: 'u' } },
      progress: { where: { userId: 'u' } },
    });
  });
});

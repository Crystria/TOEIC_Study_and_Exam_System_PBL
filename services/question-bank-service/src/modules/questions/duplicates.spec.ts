import { ConflictException } from '@nestjs/common';
import { sameQuestions, existingQuestion, existingGroup } from './duplicates';
import type { Prisma } from '../../generated/prisma';
const q = {
  part: 5,
  type: 'SINGLE_CHOICE',
  questionText: 'See you ___ Friday.',
  difficulty: 'MEDIUM',
  correctOption: 'B',
  options: ['in', 'on', 'to', 'an'].map((optionText, i) => ({ optionText, optionCode: 'ABCD'[i] })),
};
it('matches normalized text and option codes, ignoring metadata', () => {
  expect(
    sameQuestions(
      [q],
      [{ ...q, questionText: '  SEE you  ___ Friday. ', options: [...q.options].reverse() }],
    ),
  ).toBe(true);
  expect(sameQuestions([q], [{ ...q, questionText: 'See you ___ April.' }])).toBe(false);
  expect(sameQuestions([q], [{ ...q, transcript: 'Different audio' }])).toBe(false);
  expect(sameQuestions([q], [{ ...q, options: [] }])).toBe(false);
  expect(() => sameQuestions([q], [{ ...q, correctOption: 'C' }])).toThrow(ConflictException);
});
it('reuses the active ID and scopes lookup to its Part', async () => {
  const findMany = jest.fn().mockResolvedValue([{ ...q, id: 'original' }]);
  const tx = { question: { findMany } } as unknown as Prisma.TransactionClient;
  expect(await existingQuestion(tx, q)).toBe('original');
  expect(findMany.mock.calls[0][0].where).toMatchObject({
    deletedAt: null,
    part: 5,
    groupId: null,
  });
});
it('matches entire groups only in the same context', async () => {
  const group = {
    part: 7,
    type: 'SINGLE_PASSAGE',
    passageText: 'An email',
    questions: [
      { ...q, part: 7 },
      { ...q, part: 7, questionText: 'Why?' },
    ],
  };
  const tx = {
    questionGroup: { findMany: jest.fn().mockResolvedValue([{ ...group, id: 'group' }]) },
  } as unknown as Prisma.TransactionClient;
  expect(await existingGroup(tx, group)).toBe('group');
  expect(await existingGroup(tx, { ...group, passageText: 'A letter' })).toBeUndefined();
  expect(
    await existingGroup(tx, { ...group, questions: group.questions.slice(1) }),
  ).toBeUndefined();
});

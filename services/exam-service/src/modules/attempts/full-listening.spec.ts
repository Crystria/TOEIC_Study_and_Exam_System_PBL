import type { QuestionBankClient } from '../../grpc/question-bank.client';
import { fullFixture } from '../../test-fixtures';
import { attemptView, type AttemptRecord } from './attempt-view';
import { snapshotContent } from './exam-content';

const fullAudioKey = 'tests/listening/test.mp3';
describe('Full listening', () => {
  it('freezes the selected full track only on full attempts', async () => {
    const { items, bundle, key } = fullFixture();
    const test = { questions: items, durationSeconds: 7200, fullAudioKey };
    const bank = {
      getQuestionBundle: async () => bundle,
      getAnswerBundle: async () => key,
    } as unknown as QuestionBankClient;
    const parts = [1, 2, 3, 4, 5, 6, 7];
    const full = await snapshotContent(bank, test, parts, 'FULL');
    const practice = await snapshotContent(bank, test, parts, 'PART');
    test.fullAudioKey = 'changed.mp3';
    expect(full.fullAudioKey).toBe(fullAudioKey);
    expect(practice.fullAudioKey).toBeNull();
  });
  it('keeps review clips and never substitutes the whole track for them', () => {
    const record = {
      test: { title: 'Test' },
      mode: 'FULL',
      status: 'IN_PROGRESS',
      deadlineAt: new Date(),
      fullAudioKey,
      parts: [],
      answers: [],
      groupSnapshots: [{ audioKey: 'group.mp3' }],
      questionSnapshots: [{ audioKey: 'clip.mp3' }],
    } as unknown as AttemptRecord;
    const base = 'https://media.test';
    expect(attemptView(record, base).fullAudioUrl).toBe(base + '/' + fullAudioKey);
    expect(attemptView({ ...record, mode: 'PART' }, base).fullAudioUrl).toBeNull();
    const review = attemptView({ ...record, status: 'SUBMITTED' }, base);
    expect(review.fullAudioUrl).toBeNull();
    expect(review.questions[0].audioUrl).toBe(base + '/clip.mp3');
    expect(review.groups[0].audioUrl).toBe(base + '/group.mp3');
    expect(attemptView({ ...record, fullAudioKey: null }, base).fullAudioUrl).toBeNull();
  });
});

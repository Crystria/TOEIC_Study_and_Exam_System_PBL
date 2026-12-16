import { BadRequestException, ConflictException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { QuestionBankClient, QuestionBundle } from '../../grpc/question-bank.client';
import { assertBundle, bundleErrors, fullStructureErrors, TestItem } from '../tests/test-rules';
import type { AnswerDto } from './dto/attempt.dto';

export function examSettings(config: ConfigService) {
  const publicBase =
    config.get<string>('MEDIA_PUBLIC_BASE_URL') ?? 'http://localhost:19000/toeic-media';
  const minDuration = Number(config.get('PART_TEST_MIN_SECONDS') ?? 300);
  const maxDuration = Number(config.get('PART_TEST_MAX_SECONDS') ?? 10800);
  if (
    !Number.isInteger(minDuration) ||
    !Number.isInteger(maxDuration) ||
    minDuration < 300 ||
    maxDuration > 10800 ||
    minDuration > maxDuration
  )
    throw new Error('Invalid Part Test duration configuration');
  return { publicBase, minDuration, maxDuration };
}

// Fetch only the selected questions. No attempt, account, draft or scoring side effects.
export async function snapshotContent(
  bank: QuestionBankClient,
  test: { questions: TestItem[]; durationSeconds: number; fullAudioKey?: string | null },
  parts: number[],
  mode: 'FULL' | 'PART',
) {
  const items = test.questions.filter((q) => parts.includes(q.part));
  const structural =
    mode === 'FULL'
      ? fullStructureErrors(items, test.durationSeconds)
      : parts
          .filter((p) => !items.some((q) => q.part === p))
          .map((p) => `Part ${p} has no questions`);
  if (structural.length)
    throw new ConflictException({
      message: 'Test structure is not available',
      details: structural,
    });
  const ids = items.map((q) => q.questionId);
  const [bundle, keys] = await Promise.all([
    bank.getQuestionBundle(ids),
    bank.getAnswerBundle(ids),
  ]);
  assertBundle(items, bundle, keys);
  return {
    items,
    bundle,
    keys,
    fullAudioKey: mode === 'FULL' ? (test.fullAudioKey ?? null) : null,
  };
}

export function inspectParts(questions: TestItem[], bundle: QuestionBundle) {
  return [1, 2, 3, 4, 5, 6, 7].map((part) => {
    const items = questions.filter((q) => q.part === part);
    const ids = new Set(items.map((i) => i.questionId));
    const active = bundle.questions.filter((q) => ids.has(q.id));
    const relevant = {
      ...bundle,
      missing_ids: items
        .filter((i) => !active.some((q) => q.id === i.questionId))
        .map((i) => i.questionId),
    };
    const errors = items.length ? bundleErrors(items, relevant) : ['Part has no questions'];
    return { part, items, active, errors };
  });
}

export function validateChoices<Q extends { questionId: string }>(
  questions: Q[],
  answers: readonly AnswerDto[],
  accepts: (question: Q, option: string) => boolean,
) {
  const byId = new Map(questions.map((q) => [q.questionId, q]));
  const seen = new Set<string>();
  for (const answer of answers) {
    if (seen.has(answer.questionId)) throw new BadRequestException('Duplicate question in answers');
    seen.add(answer.questionId);
    const q = byId.get(answer.questionId);
    if (!q) throw new BadRequestException('Question does not belong to attempt snapshot');
    if (answer.selectedOption !== null && !accepts(q, answer.selectedOption))
      throw new BadRequestException('Invalid selected option for question');
  }
}

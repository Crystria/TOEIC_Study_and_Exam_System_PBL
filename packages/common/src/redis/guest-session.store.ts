import { HttpException, Injectable } from '@nestjs/common';
import { createHash, randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import type Redis from 'ioredis';
import { RedisService } from './redis.service';

const LEARNING_MS = 60 * 60_000;
const GRACE_MS = 15 * 60_000;
const RESULT_MS = 15 * 60_000;

type Kind = 'learning' | 'exam';
export interface GuestSessionRef {
  /** Set by the web bridge, never part of the JSON request or response. */
  secret: string;
  sessionId: string;
}
export interface GuestExamChoice {
  questionId: string;
  selectedOption: 'A' | 'B' | 'C' | 'D' | null;
}
export interface GuestQuiz {
  quiz: {
    questionId: string;
    vocabularyId: string;
    prompt: string;
    options: { code: 'A' | 'B' | 'C' | 'D'; text: string }[];
  }[];
}
export interface GuestQuizResult {
  correctCount: number;
}
export interface GuestExamResult extends GuestQuizResult {
  wrongCount: number;
  unansweredCount: number;
  accuracy: number;
}
interface Active {
  deadline: number;
  snapshot: unknown;
  quiz?: unknown;
  draft?: { version: number; answers: readonly GuestExamChoice[] };
}
interface Finished {
  result: GuestExamResult | GuestQuizResult;
}
type State = Active | Finished;

function reject(status: number, code: string): never {
  throw new HttpException({ code, message: code }, status);
}

// The private scoring snapshot stays in Redis. Project only D02 fields, including on retries.
function quizView(value: GuestQuiz): GuestQuiz {
  if (!Array.isArray(value?.quiz) || value.quiz.length !== 20)
    reject(503, 'DEPENDENCY_UNAVAILABLE');
  return {
    quiz: value.quiz.map((question) => {
      if (
        ![question?.questionId, question?.vocabularyId, question?.prompt].every(
          (s) => typeof s === 'string' && s.trim(),
        ) ||
        !Array.isArray(question.options) ||
        question.options.length < 2 ||
        question.options.length > 4
      )
        reject(503, 'DEPENDENCY_UNAVAILABLE');
      const { questionId, vocabularyId, prompt } = question;
      const options = question.options.map((option) => {
        if (
          !['A', 'B', 'C', 'D'].includes(option?.code) ||
          typeof option.text !== 'string' ||
          !option.text.trim()
        )
          reject(503, 'DEPENDENCY_UNAVAILABLE');
        return { code: option.code, text: option.text };
      });
      return { questionId, vocabularyId, prompt, options };
    }),
  };
}

// Whitelist numeric fields on both the first submission and any response restored from Redis.
function quizResult(value: GuestQuizResult) {
  if (
    !Number.isSafeInteger(value?.correctCount) ||
    value.correctCount < 0 ||
    value.correctCount > 20
  )
    reject(503, 'DEPENDENCY_UNAVAILABLE');
  return { correctCount: value.correctCount };
}

function examResult(value: GuestExamResult) {
  if (!value) reject(503, 'DEPENDENCY_UNAVAILABLE');
  const { correctCount, wrongCount, unansweredCount, accuracy } = value;
  const total = correctCount + wrongCount + unansweredCount;
  if (
    ![correctCount, wrongCount, unansweredCount].every((n) => Number.isSafeInteger(n) && n >= 0) ||
    total < 1 ||
    total > 200 ||
    accuracy !== correctCount / total
  )
    reject(503, 'DEPENDENCY_UNAVAILABLE');
  return { correctCount, wrongCount, unansweredCount, accuracy };
}

function key(kind: Kind, { sessionId, secret }: GuestSessionRef): string {
  if (
    typeof secret !== 'string' ||
    !/^[A-Za-z0-9_-]{43}$/.test(secret) ||
    typeof sessionId !== 'string' ||
    !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(sessionId)
  )
    reject(404, 'NOT_FOUND');
  // Bind the browser to this specific attempt without persisting the cookie or session ID.
  const digest = createHash('sha256').update(secret).update(sessionId).digest('hex');
  return `guest:v1:${kind}:${digest}`;
}

// Redis is the single time source, including when two service instances race each other.
const CLOCK = `
  local clock = redis.call('TIME')
  local now = tonumber(clock[1]) * 1000 + math.floor(tonumber(clock[2]) / 1000)`;
const READ =
  CLOCK +
  `
  return {now, redis.call('GET', KEYS[1])}`;
// Compare the entire snapshot to cover draft/quiz changes and concurrent submission.
// Never resurrect an expired key or attach a fresh TTL to an in-progress attempt.
const COMMIT =
  CLOCK +
  `
  if redis.call('GET', KEYS[1]) ~= ARGV[1] then return 0 end
  if ARGV[3] ~= '' and now >= tonumber(ARGV[3]) then return 0 end
  if ARGV[4] == '' then
    redis.call('SET', KEYS[1], ARGV[2], 'KEEPTTL')
  else
    redis.call('SET', KEYS[1], ARGV[2], 'PX', ARGV[4])
  end
  return 1`;

@Injectable()
export class GuestSessionStore {
  constructor(private readonly redis: RedisService) {}

  private async call<T>(work: (client: Redis) => Promise<T>): Promise<T> {
    let timer: NodeJS.Timeout | undefined;
    try {
      const client = this.redis.getClient();
      if (client.status !== 'ready') throw new Error();
      return await Promise.race([
        work(client),
        new Promise<never>((_, fail) => {
          timer = setTimeout(fail, 1000);
        }),
      ]);
    } catch {
      // Driver errors may include command arguments, including the private scoring snapshot.
      reject(503, 'DEPENDENCY_UNAVAILABLE');
    } finally {
      clearTimeout(timer);
    }
  }

  private async start(kind: Kind, secret: string, snapshot: unknown, durationMs: number) {
    const sessionId = randomUUID();
    const name = key(kind, { secret, sessionId });
    const now = (await this.call((c) => c.eval(CLOCK + ' return now', 0))) as number;
    const deadline = now + durationMs;
    const expires = deadline + (kind === 'exam' ? GRACE_MS : 0);
    const raw = JSON.stringify({ snapshot, deadline });
    const saved = await this.call((c) => c.set(name, raw, 'PXAT', expires, 'NX'));
    if (!saved) reject(503, 'DEPENDENCY_UNAVAILABLE');
    return { sessionId, now, deadline };
  }

  async startLearning(secret: string, cards: unknown) {
    const { sessionId, deadline } = await this.start('learning', secret, cards, LEARNING_MS);
    return { sessionId, expiresAt: new Date(deadline).toISOString() };
  }

  async startExam(secret: string, snapshot: unknown, durationSeconds: number) {
    if (!Number.isInteger(durationSeconds) || durationSeconds < 300 || durationSeconds > 10800)
      reject(400, 'INVALID_DURATION');
    const { sessionId, now, deadline } = await this.start(
      'exam',
      secret,
      snapshot,
      durationSeconds * 1000,
    );
    return {
      sessionId,
      serverTime: new Date(now).toISOString(),
      deadlineAt: new Date(deadline).toISOString(),
    };
  }

  // Callbacks must be pure and synchronous. A concurrent change or crossing the deadline
  // between read and commit requires evaluating them again against the latest snapshot.
  private async change<T>(
    kind: Kind,
    ref: GuestSessionRef,
    transition: (state: State, late: boolean) => { value: T; write?: State },
  ): Promise<T> {
    const name = key(kind, ref);
    for (let attempt = 0; attempt < 4; attempt++) {
      const [now, raw] = (await this.call((c) => c.eval(READ, 1, name))) as [number, string | null];
      if (raw === null) reject(404, 'NOT_FOUND');
      let state: State;
      try {
        state = JSON.parse(raw);
        if (
          !('result' in state) &&
          (!Number.isSafeInteger(state.deadline) || !('snapshot' in state))
        )
          throw new Error();
      } catch {
        reject(503, 'DEPENDENCY_UNAVAILABLE');
      }
      const deadline = 'deadline' in state ? state.deadline : undefined;
      const late = deadline !== undefined && now >= deadline;
      if (late && (kind === 'learning' || now >= deadline + GRACE_MS)) reject(410, 'GUEST_EXPIRED');
      const { value, write } = transition(state, late);
      if (!write) return value;
      const cutoff = deadline === undefined ? '' : deadline + (late ? GRACE_MS : 0);
      const ttl = 'result' in write ? RESULT_MS : '';
      const saved = await this.call((c) =>
        c.eval(COMMIT, 1, name, raw, JSON.stringify(write), cutoff, ttl),
      );
      if (saved === 1) return value;
    }
    reject(409, 'SESSION_CHANGED');
  }

  openQuiz<Cards, Quiz extends GuestQuiz>(
    ref: GuestSessionRef,
    validate: (cards: Cards) => void,
    build: (cards: Cards) => Quiz,
  ) {
    return this.change<GuestQuiz>('learning', ref, (state) => {
      if ('result' in state) reject(409, 'ALREADY_SUBMITTED');
      validate(state.snapshot as Cards);
      if ('quiz' in state) return { value: quizView(state.quiz as Quiz) };
      const quiz = build(state.snapshot as Cards);
      return { value: quizView(quiz), write: { ...state, quiz } };
    });
  }

  submitQuiz<Quiz>(ref: GuestSessionRef, score: (quiz: Quiz) => GuestQuizResult) {
    return this.change<GuestQuizResult>('learning', ref, (state) => {
      if ('result' in state) return { value: quizResult(state.result) };
      if (!('quiz' in state)) reject(409, 'QUIZ_NOT_STARTED');
      const result = quizResult(score(state.quiz as Quiz));
      return { value: result, write: { result } };
    });
  }

  async saveDraft<Exam>(
    ref: GuestSessionRef,
    version: number,
    validate: (exam: Exam) => readonly GuestExamChoice[],
  ) {
    if (!Number.isSafeInteger(version) || version < 1) reject(400, 'INVALID_VERSION');
    return this.change('exam', ref, (state, late) => {
      if ('result' in state) reject(409, 'ALREADY_SUBMITTED');
      if (late) reject(409, 'DEADLINE_PASSED');
      const answers = validate(state.snapshot as Exam).map(({ questionId, selectedOption }) => ({
        questionId,
        selectedOption,
      }));
      if (state.draft && version <= state.draft.version) {
        if (version === state.draft.version && isDeepStrictEqual(answers, state.draft.answers))
          return { value: { version } };
        reject(409, 'STALE_DRAFT');
      }
      return { value: { version }, write: { ...state, draft: { version, answers } } };
    });
  }

  submitExam<Exam>(
    ref: GuestSessionRef,
    answers: readonly GuestExamChoice[],
    score: (exam: Exam, choices: readonly GuestExamChoice[]) => GuestExamResult,
  ) {
    return this.change<GuestExamResult>('exam', ref, (state, late) => {
      if ('result' in state) return { value: examResult(state.result as GuestExamResult) };
      const choices = late ? (state.draft?.answers ?? []) : answers;
      const result = examResult(score(state.snapshot as Exam, choices));
      return { value: result, write: { result } };
    });
  }
}

import { randomUUID } from 'node:crypto';
import { RequestMethod } from '@nestjs/common';
import {
  HEADERS_METADATA,
  HTTP_CODE_METADATA,
  METHOD_METADATA,
  PATH_METADATA,
} from '@nestjs/common/constants';
import { GuestSessionStore, IS_PUBLIC_KEY, RedisService } from '@toeic/common';
import type { Request } from 'express';
import { normalized } from '../../core';
import { Prisma } from '../../generated/prisma';
import { PrismaService } from '../../prisma/prisma.service';
import { GuestLearningController } from './guest-learning.controller';
import { GuestLearningService } from './guest-learning.service';
import { LearningMediaService } from './media.service';
import * as quizHelpers from './quiz-distractors';

describe('Guest learning rollout', () => {
  afterEach(() => jest.restoreAllMocks());

  it.each(['off', 'drain', 'invalid'])('protects direct calls in %s mode', (mode) => {
    jest.replaceProperty(process, 'env', { ...process.env, GUEST_LEARNING_MODE: mode });
    const controller = new GuestLearningController({} as GuestLearningService);
    const blocked =
      mode === 'drain'
        ? (['topics', 'start'] as const)
        : (['topics', 'start', 'quiz', 'submit'] as const);
    for (const method of blocked)
      expect(() => controller[method]({} as Request)).toThrow('Service Unavailable');
  });
});

const secret = 'x'.repeat(43);
const topicId = 'shared';
const invalid = { status: 400, response: { code: 'VALIDATION_ERROR' } };
const missing = { status: 404, response: { code: 'NOT_FOUND' } };
const unavailable = { status: 409, response: { code: 'TOPIC_UNAVAILABLE' } };
const now = Date.parse('2026-12-15T03:00:00Z');

function request(body?: unknown, query = '', key = secret, json = true) {
  return {
    originalUrl: '/api/v1/guest/learning/' + query,
    headers: { 'x-guest-secret': key },
    body,
    is: () => json,
  } as unknown as Request;
}

function words(size = 20) {
  return Array.from({ length: size }, (_, i) => ({
    id: 'v' + i,
    word: 'Term ' + i,
    wordKey: 'term ' + i,
    definition: 'Nghĩa ' + i,
    phonetic: null,
    partOfSpeech: null,
    example: null,
    englishDefinition: null,
    audioKey: 'learning/audio' + i,
    imageKey: null,
  }));
}

// Exercise the actual store with only Redis I/O replaced. This models its read/compare-and-set
// operations, including saving and restoring JSON, without starting an app or a listener.
function fixture(rows: unknown[] = words()) {
  const keys = new Map<string, string>();
  const client = {
    status: 'ready',
    async set(name: string, value: string) {
      keys.set(name, value);
      return 'OK';
    },
    async eval(_script: string, count: number, name: string, expected?: string, next?: string) {
      if (!count) return now;
      if (!next) return [now, keys.get(name) ?? null];
      if (keys.get(name) !== expected) return 0;
      keys.set(name, next);
      return 1;
    },
  };
  const sessions = new GuestSessionStore({ getClient: () => client } as unknown as RedisService);
  const media = {
    url: (key: string | null) => key && 'https://media.test/' + key,
  } as LearningMediaService;
  const query = jest.fn().mockResolvedValue(rows);
  const service = new GuestLearningService(
    { $queryRaw: query } as unknown as PrismaService,
    media,
    sessions,
  );
  return { api: new GuestLearningController(service), query, keys, client };
}

async function studying(rows = words()) {
  const env = fixture(rows);
  const { sessionId, vocabularies } = await env.api.start(request({ topicId }));
  const vocabularyIds = vocabularies.map((v) => v.vocabularyId);
  return { ...env, sessionId, vocabularies, vocabularyIds };
}

async function playing(rows = words()) {
  const env = await studying(rows);
  const { api, sessionId, vocabularyIds, vocabularies } = env;
  const { quiz } = await api.quiz(request({ sessionId, vocabularyIds }));
  const answers = (count: number) =>
    quiz.map(({ questionId, vocabularyId, options }, index) => {
      const meaning = vocabularies.find((v) => v.vocabularyId === vocabularyId)!.definition;
      const correct = index < count;
      const selectedOption = options.find((o) => (o.text === meaning) === correct)!.code;
      return { questionId, selectedOption };
    });
  return { ...env, quiz, answers };
}

describe('Guest learning HTTP boundary', () => {
  it('exposes only the four reviewed operations with HTTP 200 and no-store', () => {
    expect(Reflect.getMetadata(IS_PUBLIC_KEY, GuestLearningController)).toBeUndefined();
    expect(Reflect.getMetadata(PATH_METADATA, GuestLearningController)).toBe('guest/learning');
    for (const action of ['topics', 'start', 'quiz', 'submit'] as const) {
      const handler = GuestLearningController.prototype[action];
      expect(Reflect.getMetadata(IS_PUBLIC_KEY, handler)).toBe(true);
      expect(Reflect.getMetadata(PATH_METADATA, handler)).toBe(action);
      expect(Reflect.getMetadata(METHOD_METADATA, handler)).toBe(
        action === 'topics' ? RequestMethod.GET : RequestMethod.POST,
      );
      if (action !== 'topics') expect(Reflect.getMetadata(HTTP_CODE_METADATA, handler)).toBe(200);
      expect(Reflect.getMetadata(HEADERS_METADATA, handler)).toContainEqual({
        name: 'Cache-Control',
        value: 'no-store',
      });
    }
  });

  it.each([
    '?page=0',
    '?size=51',
    '?size=01',
    '?page=1&page=2',
    '?page=1.5',
    '?size=1e1',
    '?userId=x',
    '?page=9007199254740992',
  ])('rejects %s', (query) => {
    const { api } = fixture();
    expect(() => api.topics(request(undefined, query))).toThrow('VALIDATION_ERROR');
  });

  it('rejects caller-supplied identity, alternate cards, limits, invalid IDs and extra query keys', () => {
    const { api, query } = fixture();
    const withBody = request({ userId: 'u' });
    withBody.headers['content-length'] = '14';
    expect(() => api.topics(withBody)).toThrow('VALIDATION_ERROR');
    for (const body of [
      null,
      [],
      {},
      { topicId: ' ' },
      { topicId: 'id\0' },
      { topicId, userId: 'u' },
      { topicId, limit: 20 },
      { topicId, vocabularyIds: [] },
    ]) {
      expect(() => api.start(request(body))).toThrow('VALIDATION_ERROR');
    }
    expect(() => api.start(request({ topicId }, '?userId=x'))).toThrow('VALIDATION_ERROR');
    expect(() => api.start(request({ topicId }, '', secret, false))).toThrow('VALIDATION_ERROR');
    for (const action of ['start', 'quiz', 'submit'] as const) {
      for (const key of ['', 'invalid', secret + ', ' + secret]) {
        expect(() => api[action](request({}, '', key))).toThrow('NOT_FOUND');
      }
    }
    expect(query).not.toHaveBeenCalled();
  });

  it('rejects non-string, duplicate or missing card and answer IDs and grading fields at every level', async () => {
    const { api, sessionId, vocabularyIds, answers } = await playing();
    for (const ids of [
      vocabularyIds.slice(1),
      [1, ...vocabularyIds.slice(1)],
      [vocabularyIds[1], ...vocabularyIds.slice(1)],
    ]) {
      expect(() => api.quiz(request({ sessionId, vocabularyIds: ids }))).toThrow(
        'VALIDATION_ERROR',
      );
    }
    expect(() => api.quiz(request({ sessionId, vocabularyIds, scope: 'PERSONAL' }))).toThrow(
      'VALIDATION_ERROR',
    );
    const valid = answers(20);
    for (const answer of [
      null,
      valid[1],
      { ...valid[0], correctOption: 'A' },
      { ...valid[0], selectedOption: null },
      { ...valid[0], selectedOption: 'E' },
    ]) {
      expect(() =>
        api.submit(request({ sessionId, answers: [answer, ...valid.slice(1)] })),
      ).toThrow('VALIDATION_ERROR');
    }
    expect(() => api.submit(request({ sessionId, answers: valid.slice(1) }))).toThrow(
      'VALIDATION_ERROR',
    );
    expect(() => api.submit(request({ sessionId, answers: valid, correctCount: 20 }))).toThrow(
      'VALIDATION_ERROR',
    );
  });
});

describe('F01 shared topics and trial selection', () => {
  it('orders eligible topics naturally before paging and reports totals on empty pages', async () => {
    const list = [10, 1, 2].map((n) => ({ topicId: String(n), topicName: 'List ' + n }));
    const { api, query } = fixture(list);
    expect(await api.topics(request())).toEqual({
      size: 20,
      page: 1,
      total: 3,
      items: [1, 2, 10].map((n) => ({ topicId: String(n), topicName: 'List ' + n })),
    });
    expect(await api.topics(request(undefined, '?page=2&size=1'))).toEqual({
      size: 1,
      page: 2,
      total: 3,
      items: [{ topicId: '2', topicName: 'List 2' }],
    });
    expect(await api.topics(request(undefined, '?page=12'))).toEqual({
      size: 20,
      page: 12,
      total: 3,
      items: [],
    });
    query.mockResolvedValue([]);
    expect(await api.topics(request())).toEqual({ size: 20, page: 1, total: 0, items: [] });
  });

  it('uses the same active, nonblank, shared-only SQL predicate at list and start', async () => {
    const { api, query } = fixture([]);
    await api.topics(request());
    await expect(api.start(request({ topicId }))).rejects.toMatchObject(missing);
    const [list, start] = query.mock.calls.map(([chunks, ...values]) =>
      Prisma.sql(chunks, ...values),
    );
    for (const sql of [list.sql, start.sql]) {
      expect(sql).toContain('FROM vocabulary_topics t');
      expect(sql).toContain('JOIN vocabulary_topic_memberships m ON m.topic_id = t.id');
      expect(sql).toContain('JOIN vocabularies v ON v.id = m.vocabulary_id');
      expect(sql).toContain('t.deleted_at IS NULL');
      expect(sql).toContain('v.deleted_at IS NULL');
      for (const field of ['word', 'normalized_word', 'definition']) {
        expect(sql).toContain(`btrim(v.${field}, ?) <> ''`);
      }
      expect(sql).not.toMatch(/personal|progress|student_|user_id|INSERT|UPDATE|DELETE/);
    }
    expect(list.sql).toContain('count(DISTINCT v.normalized_word)');
    expect(list.sql).toContain('lower(btrim(normalize(v.word, NFC)');
    expect(list.values).toContain(20);
    expect(start.sql).toContain('WHERE t.id = ?');
    expect(start.values).toContain(topicId);
  });

  it('rechecks eligibility and refuses empty, 19-key and 19-spelling snapshots without creating a session', async () => {
    const { api, query, keys } = fixture([{ topicId, topicName: 'List 1' }]);
    expect((await api.topics(request())).total).toBe(1);
    for (const rows of [
      [{ id: null }],
      words(19),
      [...words(19), { ...words(20)[19], wordKey: 'term 1' }],
      [...words(19), { ...words(20)[19], word: ' TERM 1 ' }],
    ]) {
      query.mockResolvedValue(rows);
      await expect(api.start(request({ topicId }))).rejects.toMatchObject(unavailable);
    }
    expect(keys.size).toBe(0);
  });

  it.each([20, 24])(
    'draws 20 distinct cards without replacement from %i words and creates independent sessions',
    async (size) => {
      const rows = words(size);
      const { api, keys } = fixture(rows);
      const original = quizHelpers.shuffle;
      const draw = jest.spyOn(quizHelpers, 'shuffle');
      try {
        draw.mockImplementationOnce((values) => original(values, (max) => max - 1));
        const first = await api.start(request({ topicId }));
        draw.mockImplementationOnce((values) => original(values, () => 0));
        const next = await api.start(request({ topicId }));
        expect(next.sessionId).not.toBe(first.sessionId);
        expect(first.expiresAt).toEqual(new Date(now + 3600000).toISOString());
        expect(first.vocabularies.map((v) => v.vocabularyId)).toEqual(
          rows.slice(0, 20).map((v) => v.id),
        );
        expect(next.vocabularies.map((v) => v.vocabularyId)).toEqual(
          [...rows.slice(1), rows[0]].slice(0, 20).map((v) => v.id),
        );
        expect(keys.size).toBe(2);
        expect(first.vocabularies[0]).toEqual({
          vocabularyId: 'v0',
          word: 'Term 0',
          definition: 'Nghĩa 0',
          phonetic: null,
          partOfSpeech: null,
          englishDefinition: null,
          example: null,
          audioUrl: 'https://media.test/learning/audio0',
          imageUrl: null,
        });
      } finally {
        draw.mockRestore();
      }
    },
  );
});

describe('F02 guest-only quiz and grading', () => {
  it('keeps the same session available after a Redis outage and never reloads cards for a retry', async () => {
    const { api, client, sessionId, answers, query } = await playing();
    const body = { sessionId, answers: answers(13) };
    client.status = 'end';
    await expect(api.submit(request(body))).rejects.toMatchObject({ status: 503 });
    client.status = 'ready';
    expect(await api.submit(request(body))).toEqual({ correctCount: 13 });
    expect(query).toHaveBeenCalledTimes(1);
  });

  it('blocks foreign sessions, wrong browser, premature submit and substitution of a card', async () => {
    const { api, sessionId, vocabularyIds } = await studying();
    await expect(
      api.quiz(request({ sessionId: randomUUID(), vocabularyIds })),
    ).rejects.toMatchObject(missing);
    await expect(
      api.quiz(request({ sessionId, vocabularyIds }, '', 'y'.repeat(43))),
    ).rejects.toMatchObject(missing);
    await expect(
      api.quiz(request({ sessionId, vocabularyIds: ['outside', ...vocabularyIds.slice(1)] })),
    ).rejects.toMatchObject(invalid);
    const answers = vocabularyIds.map((questionId) => ({ questionId, selectedOption: 'A' }));
    await expect(api.submit(request({ sessionId, answers }))).rejects.toMatchObject({
      status: 409,
      response: { code: 'QUIZ_NOT_STARTED' },
    });
  });

  it('reuses the immutable 20 cards and one quiz across retries, without leaking the answer key', async () => {
    const rows = words(25);
    const { api, query, sessionId, vocabularyIds, vocabularies } = await studying(rows);
    for (const row of rows) {
      row.word = 'changed';
      row.definition = 'changed';
    }
    const { quiz } = await api.quiz(
      request({ sessionId, vocabularyIds: [...vocabularyIds].reverse() }),
    );
    expect(await api.quiz(request({ sessionId, vocabularyIds }))).toEqual({ quiz });
    expect(query).toHaveBeenCalledTimes(1);
    expect(quiz).toHaveLength(20);
    expect(new Set(quiz.map((q) => q.vocabularyId))).toEqual(new Set(vocabularyIds));
    expect(new Set(quiz.map((q) => q.questionId)).size).toBe(20);
    const meanings = vocabularies.map((v) => v.definition);
    for (const q of quiz) {
      const card = vocabularies.find((v) => v.vocabularyId === q.vocabularyId)!;
      expect(q).toEqual({
        questionId: expect.any(String),
        vocabularyId: card.vocabularyId,
        prompt: card.word,
        options: expect.any(Array),
      });
      expect(q.options).toHaveLength(4);
      expect(q.options.map((o) => o.text)).toContain(card.definition);
      expect(new Set(q.options.map((o) => normalized(o.text))).size).toBe(4);
      for (const option of q.options) {
        expect(option).toEqual({
          code: expect.stringMatching(/^[ABCD]$/),
          text: expect.any(String),
        });
        expect(meanings).toContain(option.text);
      }
    }
  });

  it('deduplicates equivalent meanings and rejects an option that is absent on that question', async () => {
    const rows = words().map((row, i) => ({
      ...row,
      definition: i === 0 ? 'One' : i % 2 ? ' HỌC ' : 'học'.normalize('NFD'),
    }));
    const { api, sessionId, quiz, answers } = await playing(rows);
    for (const q of quiz) {
      expect(q.options).toHaveLength(2);
      expect(new Set(q.options.map((o) => normalized(o.text)))).toEqual(new Set(['học', 'one']));
    }
    const bad = answers(20);
    bad[0].selectedOption = 'D';
    await expect(api.submit(request({ sessionId, answers: bad }))).rejects.toMatchObject(invalid);
    expect(await api.submit(request({ sessionId, answers: answers(20) }))).toEqual({
      correctCount: 20,
    });
  });

  it('falls back to meaning confirmation when all cards mean the same thing', async () => {
    const { api, sessionId, quiz, vocabularies } = await playing(
      words().map((row) => ({ ...row, definition: 'chung' })),
    );
    const answers = quiz.map((q) => {
      const card = vocabularies.find((v) => v.vocabularyId === q.vocabularyId)!;
      expect(q.prompt).toBe(`“${card.word}” có nghĩa là “chung” phải không?`);
      expect(q.options.map((o) => o.text).sort()).toEqual(['Có', 'Không']);
      return {
        questionId: q.questionId,
        selectedOption: q.options.find((o) => o.text === 'Có')!.code,
      };
    });
    expect(await api.submit(request({ sessionId, answers }))).toEqual({ correctCount: 20 });
  });

  it.each([0, 13, 20])(
    'accepts %i correct, rejects foreign answers and never regrades',
    async (score) => {
      const { api, sessionId, vocabularyIds, answers, keys, query } = await playing();
      const bad = answers(20);
      bad[0].questionId = randomUUID();
      await expect(api.submit(request({ sessionId, answers: bad }))).rejects.toMatchObject(invalid);
      expect(await api.submit(request({ sessionId, answers: answers(score).reverse() }))).toEqual({
        correctCount: score,
      });
      expect(await api.submit(request({ sessionId, answers: answers(20 - score) }))).toEqual({
        correctCount: score,
      });
      await expect(api.quiz(request({ sessionId, vocabularyIds }))).rejects.toMatchObject({
        status: 409,
      });
      expect(query).toHaveBeenCalledTimes(1);
      expect(JSON.parse([...keys.values()][0])).toEqual({ result: { correctCount: score } });
    },
  );
});

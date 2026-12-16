import {
  BadRequestException,
  NotFoundException,
  RequestMethod,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  HEADERS_METADATA,
  HTTP_CODE_METADATA,
  METHOD_METADATA,
  PATH_METADATA,
} from '@nestjs/common/constants';
import { ConfigService } from '@nestjs/config';
import { GuestSessionStore, IS_PUBLIC_KEY, RedisService } from '@toeic/common';
import type { Request } from 'express';
import { QuestionBankClient } from '../../grpc/question-bank.client';
import { PrismaService } from '../../prisma/prisma.service';
import { fullFixture } from '../../test-fixtures';
import { TestsService } from '../tests/tests.service';
import { GuestExamController } from './guest-exam.controller';
import { GuestExamService } from './guest-exam.service';

describe('Guest exam rollout', () => {
  afterEach(() => jest.restoreAllMocks());

  it.each(['off', 'drain', 'invalid'])('protects direct calls in %s mode', (mode) => {
    jest.replaceProperty(process, 'env', { ...process.env, GUEST_EXAM_MODE: mode });
    const controller = new GuestExamController({} as GuestExamService);
    const blocked =
      mode === 'drain'
        ? (['tests', 'parts', 'start'] as const)
        : (['tests', 'parts', 'start', 'draft', 'submit'] as const);
    for (const method of blocked)
      expect(() => controller[method]({} as Request)).toThrow('Service Unavailable');
  });
});

const secret = 'x'.repeat(43);
const testId = 'test-1';
const start = { testId, part: 5, durationSeconds: 1800 };
const unavailable = { status: 409, response: { code: 'PART_UNAVAILABLE' } };
const base = 'https://cdn.example.test/toeic-media';
const request = (body?: unknown, query = '', token = secret, json = true) =>
  ({
    originalUrl: '/api/v1/guest/exam/' + query,
    headers: { 'x-guest-secret': token },
    body,
    is: () => json,
  }) as unknown as Request;

// The actual store and its compare-and-set retry loop run against an isolated clock.
class TestRedis {
  status = 'ready';
  now = Date.parse('2026-12-15T04:00:00Z');
  keys = new Map<string, { data: string; expires: number }>();
  async set(name: string, data: string, _mode: string, expires: number) {
    this.keys.set(name, { data, expires });
    return 'OK';
  }
  async eval(
    _script: string,
    keyCount: number,
    name: string,
    expected: string,
    next: string,
    cutoff: number,
    ttl: number,
  ) {
    if (!keyCount) return this.now;
    const entry = this.keys.get(name);
    if (!entry || entry.expires <= this.now) return [this.now, null];
    if (!next) return [this.now, entry.data];
    if (entry.data !== expected || (cutoff && this.now >= cutoff)) return 0;
    this.keys.set(name, { data: next, expires: ttl ? this.now + ttl : entry.expires });
    return 1;
  }
}

function fixture(overrides = {}) {
  const { items, bundle, key } = fullFixture();
  const test = { id: testId, durationSeconds: 7200, questions: items };
  const findFirst = jest.fn().mockResolvedValue(test);
  const findMany = jest.fn().mockResolvedValue([
    { id: testId, title: 'Title 1', durationSeconds: 7200, _count: { questions: 200 } },
    { id: 'second', title: 'Title 2', durationSeconds: 7200, _count: { questions: 200 } },
  ]);
  const db = {
    test: { findFirst, findMany, count: jest.fn().mockResolvedValue(8) },
    $transaction: (tasks: Promise<unknown>[]) => Promise.all(tasks),
  };
  const bank = {
    getQuestionBundle: jest.fn().mockResolvedValue(bundle),
    getAnswerBundle: jest.fn().mockResolvedValue(key),
  };
  const client = bank as unknown as QuestionBankClient;
  const tests = new TestsService(db as unknown as PrismaService, client);
  const redis = new TestRedis();
  const sessions = new GuestSessionStore({ getClient: () => redis } as unknown as RedisService);
  const settings: Record<string, unknown> = { MEDIA_PUBLIC_BASE_URL: base + '/', ...overrides };
  const config = { get: (key: string) => settings[key] } as ConfigService;
  const service = new GuestExamService(tests, client, sessions, config);
  return { api: new GuestExamController(service), tests, db, test, bundle, key, bank, redis };
}

describe('Guest Exam HTTP boundary', () => {
  it('only publishes the five reviewed handlers with HTTP 200 and no-store', () => {
    expect(Reflect.getMetadata(IS_PUBLIC_KEY, GuestExamController)).toBeUndefined();
    expect(Reflect.getMetadata(PATH_METADATA, GuestExamController)).toBe('guest/exam');
    for (const op of ['tests', 'parts', 'start', 'draft', 'submit'] as const) {
      const handler = GuestExamController.prototype[op];
      const post = op !== 'tests' && op !== 'parts';
      expect(Reflect.getMetadata(IS_PUBLIC_KEY, handler)).toBe(true);
      expect(Reflect.getMetadata(PATH_METADATA, handler)).toBe(op);
      expect(Reflect.getMetadata(METHOD_METADATA, handler)).toBe(
        post ? RequestMethod.POST : RequestMethod.GET,
      );
      if (post) expect(Reflect.getMetadata(HTTP_CODE_METADATA, handler)).toBe(200);
      expect(Reflect.getMetadata(HEADERS_METADATA, handler)).toContainEqual({
        name: 'Cache-Control',
        value: 'no-store',
      });
    }
  });

  it('blocks private parameters, missing or repeated keys and non-JSON writes', () => {
    const { api, db } = fixture();
    for (const query of [
      'includeDeleted=true',
      'page=1&page=2',
      'size=51',
      'keyword=%20',
      'page=0',
      'page=2.1',
      'size=1e1',
      'userId=x',
    ])
      expect(() => api.tests(request(undefined, '?' + query))).toThrow(BadRequestException);
    for (const query of ['', '?testId= ', '?testId=x&testId=y', '?testId=x&part=1'])
      expect(() => api.parts(request(undefined, query))).toThrow(BadRequestException);
    for (const op of ['start', 'draft', 'submit'] as const) {
      for (const bad of ['', secret + ', ' + secret, 'invalid'])
        expect(() => api[op](request(start, '', bad))).toThrow(NotFoundException);
      expect(() => api[op](request(start, '?userId=x'))).toThrow(BadRequestException);
      expect(() => api[op](request(start, '', secret, false))).toThrow(BadRequestException);
    }
    expect(db.test.findFirst).not.toHaveBeenCalled();
    expect(db.test.findMany).not.toHaveBeenCalled();
  });
  it('rejects Full, arrays, extra fields and invalid Part or configured duration before reading a test', async () => {
    const { api, db } = fixture({ PART_TEST_MIN_SECONDS: 600, PART_TEST_MAX_SECONDS: 3600 });
    for (const body of [
      { ...start, mode: 'FULL' },
      { ...start, userId: 'student' },
      { ...start, parts: [5] },
      { ...start, part: [5] },
      { ...start, part: [1, 5] },
      { ...start, part: '1' },
      { ...start, durationSeconds: '1800' },
      { testId, part: 1 },
      { ...start, testId: ' ' },
    ])
      expect(() => api.start(request(body))).toThrow(BadRequestException);
    for (const part of [0, 8, 2.5])
      await expect(api.start(request({ ...start, part }))).rejects.toMatchObject({ status: 400 });
    for (const durationSeconds of [599, 3601, 600.5])
      await expect(api.start(request({ ...start, durationSeconds }))).rejects.toMatchObject({
        status: 400,
      });
    expect(db.test.findFirst).not.toHaveBeenCalled();
    for (const durationSeconds of [600, 3600]) {
      const session = await api.start(request({ ...start, durationSeconds }));
      expect(Date.parse(session.deadlineAt) - Date.parse(session.serverTime)).toBe(
        durationSeconds * 1000,
      );
    }
  });
  it('rejects duplicate answers, invalid option types, extra fields and stale version formats', () => {
    const { api } = fixture();
    const answer = { questionId: 'id', selectedOption: 'A' };
    for (const answers of [
      null,
      [null],
      [answer, answer],
      [{ ...answer, correctOption: 'A' }],
      [{ ...answer, selectedOption: 'E' }],
      [{ questionId: 'id' }],
      Array(201).fill(answer),
    ]) {
      expect(() => api.draft(request({ sessionId: 's', answers, version: 1 }))).toThrow(
        BadRequestException,
      );
      expect(() => api.submit(request({ sessionId: 's', answers }))).toThrow(BadRequestException);
    }
    for (const version of [null, 0, 1.5, '1', Number.MAX_SAFE_INTEGER + 1])
      expect(() => api.draft(request({ sessionId: 's', answers: [], version }))).toThrow(
        BadRequestException,
      );
    expect(() => api.submit(request({ sessionId: 's', answers: [], score: 990 }))).toThrow(
      BadRequestException,
    );
  });
});

describe('E01 student catalog and availability', () => {
  it('uses student title search and the exact student ordering, page and filter without fetching bundles', async () => {
    const { api, tests, db, bank } = fixture();
    const list = await api.tests(request(undefined, '?keyword=Title&page=2&size=2'));
    const member = await tests.list({ page: 2, size: 2, keyword: 'Title', includeDeleted: false });
    expect(list).toEqual({
      page: 2,
      size: 2,
      total: member.total,
      items: member.items.map(({ testId, title }) => ({ testId, title })),
    });
    expect(db.test.findMany.mock.calls[0]).toEqual(db.test.findMany.mock.calls[1]);
    expect(db.test.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          deletedAt: null,
          isDraft: false,
          OR: [
            { title: { contains: 'Title', mode: 'insensitive' } },
            { code: { contains: 'Title', mode: 'insensitive' } },
          ],
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        skip: 2,
        take: 2,
      }),
    );
    expect(bank.getQuestionBundle).not.toHaveBeenCalled();
    expect(await api.tests(request())).toMatchObject({ page: 1, size: 20 });
  });
  it('rechecks deletion by ID, including deletion between browsing and starting', async () => {
    const { api, db, redis } = fixture();
    expect(
      (await api.parts(request(undefined, '?testId=' + testId))).parts.every((p) => p.available),
    ).toBe(true);
    expect(db.test.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: testId, deletedAt: null, isDraft: false } }),
    );
    db.test.findFirst.mockResolvedValue(null);
    await expect(api.parts(request(undefined, '?testId=' + testId))).rejects.toMatchObject({
      status: 404,
    });
    await expect(api.start(request(start))).rejects.toMatchObject({ status: 404 });
    expect(redis.keys.size).toBe(0);
  });
  it('does not disclose internal errors or mark unrelated Parts unavailable', async () => {
    const { api, bundle, bank, redis } = fixture();
    const gone = bundle.questions.shift()!;
    bundle.missing_ids.push(gone.id);
    bundle.groups.find((g) => g.part === 6)!.passage_text = '[[99]]';
    const info = await api.parts(request(undefined, '?testId=' + testId));
    expect(info).toEqual({
      testId,
      parts: [5, 25, 39, 30, 30, 16, 54].map((totalQuestions, i) => ({
        part: i + 1,
        totalQuestions,
        available: i !== 0 && i !== 5,
      })),
    });
    expect(bank.getAnswerBundle).not.toHaveBeenCalled();
    await expect(api.start(request({ ...start, part: 6 }))).rejects.toMatchObject(unavailable);
    expect(redis.keys.size).toBe(0);
  });
  it('leaves an empty test unstartable', async () => {
    const { api, test, redis } = fixture();
    test.questions = [];
    expect((await api.parts(request(undefined, '?testId=' + testId))).parts).toEqual(
      Array.from({ length: 7 }, (_, i) => ({ part: i + 1, totalQuestions: 0, available: false })),
    );
    await expect(api.start(request(start))).rejects.toMatchObject(unavailable);
    expect(redis.keys.size).toBe(0);
  });
  it('propagates Question Bank outages instead of hiding or authorizing the test', async () => {
    const { api, bank, redis } = fixture();
    bank.getQuestionBundle.mockRejectedValue(new ServiceUnavailableException());
    await expect(api.parts(request(undefined, '?testId=' + testId))).rejects.toMatchObject({
      status: 503,
    });
    await expect(api.start(request(start))).rejects.toMatchObject({ status: 503 });
    expect(redis.keys.size).toBe(0);
  });
});

describe('E02 isolated Part snapshots', () => {
  it.each([1, 2, 3, 4, 5, 6, 7])(
    'requests and publishes only Part %i while keeping the key private',
    async (part) => {
      const { api, test, bank, bundle, redis } = fixture();
      const items = test.questions.filter((q) => q.part === part);
      const ids = items.map((q) => q.questionId);
      // Even a larger, reversed RPC response cannot change the requested content or order.
      bundle.questions.reverse();
      const view = await api.start(request({ ...start, part }));
      expect(bank.getQuestionBundle).toHaveBeenCalledWith(ids);
      expect(bank.getAnswerBundle).toHaveBeenCalledWith(ids);
      expect(Object.keys(view).sort()).toEqual([
        'deadlineAt',
        'groups',
        'part',
        'questions',
        'serverTime',
        'sessionId',
      ]);
      expect(view.part).toBe(part);
      expect(view.questions.map((q) => q.questionId)).toEqual(ids);
      expect(view.questions.map((q) => q.orderNo)).toEqual(items.map((q) => q.orderNo));
      expect(
        view.questions.every(
          (q) => q.options.map((o) => o.optionCode).join('') === (part === 2 ? 'ABC' : 'ABCD'),
        ),
      ).toBe(true);
      expect(view.groups.map((g) => g.groupId)).toEqual(
        bundle.groups.filter((g) => g.part === part).map((g) => g.group_id),
      );
      expect(JSON.stringify(view)).not.toMatch(
        /transcript|explanation|correct|revision|storage|_key|audioKey|assetId|attemptId|selectedOption|answerKey/i,
      );
      if (part === 1) expect(view.questions[0].imageUrl).toBe(base + '/questions/image.png');
      if (part <= 2)
        expect(view.questions.every((q) => q.audioUrl === base + '/questions/audio.mp3')).toBe(
          true,
        );
      if (part === 3 || part === 4) {
        expect(view.groups.every((g) => g.audioUrl === base + '/groups/audio.mp3')).toBe(true);
        expect(view.questions.every((q) => !q.audioUrl)).toBe(true);
      }
      if (part === 6) {
        expect(view.groups[0].passageText).toBe('Passage [[1]] [[2]] [[3]] [[4]]');
        expect(
          view.questions
            .filter((q) => q.groupId === view.groups[0].groupId)
            .map((q) => q.positionInGroup),
        ).toEqual([1, 2, 3, 4]);
      }
      const entry = [...redis.keys.values()][0];
      expect(entry.expires).toBe(Date.parse(view.deadlineAt) + 900000);
      const snapshot = JSON.parse(entry.data).snapshot;
      expect(snapshot).toHaveLength(ids.length);
      expect(snapshot[0]).toEqual({
        questionId: ids[0],
        part,
        correctOption: 'A',
        optionCodes: part === 2 ? ['A', 'B', 'C'] : ['A', 'B', 'C', 'D'],
      });
    },
  );
  it('projects ordered Part 7 assets without hidden fields when passage text is empty', async () => {
    const { api, bundle } = fixture();
    const group = bundle.groups.find((g) => g.part === 7)!;
    group.passage_text = '';
    group.assets = [
      {
        asset_id: 'internal',
        kind: 'TEXT',
        order_no: 2,
        storage_key: 'internal',
        content: 'second',
      },
      {
        asset_id: 'internal',
        kind: 'IMAGE',
        order_no: 3,
        storage_key: 'group/photo #1.jpg',
        content: 'internal',
      },
      { asset_id: 'internal', kind: 'TEXT', order_no: 1, storage_key: '', content: 'first' },
    ];
    const view = await api.start(request({ ...start, part: 7 }));
    expect(view.groups[0].assets).toEqual([
      { kind: 'TEXT', orderNo: 1, content: 'first' },
      { kind: 'TEXT', orderNo: 2, content: 'second' },
      { kind: 'IMAGE', orderNo: 3, publicUrl: base + '/group/photo%20%231.jpg' },
    ]);
    expect(JSON.stringify(view)).not.toContain('internal');
  });
  it('rejects invalid nested media and duplicate asset positions before creating a session', async () => {
    const { api, bundle, redis } = fixture();
    const group = bundle.groups.find((g) => g.part === 7)!;
    const image = {
      asset_id: 'internal',
      kind: 'IMAGE' as const,
      order_no: 1,
      storage_key: 'photo.jpg',
      content: '',
    };
    for (const assets of [
      [image, image],
      [{ ...image, order_no: 0 }],
      ...['', '../photo.jpg', 'https://other/image.jpg', 'group/../audio'].map((storage_key) => [
        { ...image, storage_key },
      ]),
    ]) {
      group.assets = assets;
      const parts = (await api.parts(request(undefined, '?testId=' + testId))).parts;
      expect(parts.filter((p) => !p.available).map((p) => p.part)).toEqual([7]);
      await expect(api.start(request({ ...start, part: 7 }))).rejects.toMatchObject(unavailable);
    }
    expect(redis.keys.size).toBe(0);
  });
  it('rejects missing answers, mismatched revisions or groups that became unavailable after browsing', async () => {
    const { api, bundle, key, redis } = fixture();
    expect((await api.parts(request(undefined, '?testId=' + testId))).parts[2].available).toBe(
      true,
    );
    const q = bundle.questions.find((q) => q.part === 3)!;
    const answer = key.answers.find((a) => a.question_id === q.id)!;
    const begin = () => api.start(request({ ...start, part: 3 }));
    answer.revision = 'changed';
    await expect(begin()).rejects.toMatchObject(unavailable);
    answer.revision = q.revision;
    bundle.groups.find((g) => g.group_id === q.group_id)!.audio_key = '';
    await expect(begin()).rejects.toMatchObject(unavailable);
    key.answers = [];
    await expect(api.start(request(start))).rejects.toMatchObject(unavailable);
    expect(redis.keys.size).toBe(0);
  });
});

async function session(part = 5) {
  const env = fixture();
  env.test.questions = env.test.questions.filter((q) => q.part === part).slice(0, 10);
  const { sessionId, questions, deadlineAt } = await env.api.start(request({ ...start, part }));
  const choices = (count: number, correct = count) =>
    questions
      .slice(0, count)
      .map(({ questionId }, i) => ({ questionId, selectedOption: i < correct ? 'A' : 'B' }));
  const draft = (version: number, answers: unknown[], token = secret) =>
    env.api.draft(request({ sessionId, version, answers }, '', token));
  const submit = (answers: unknown[], token = secret) =>
    env.api.submit(request({ sessionId, answers }, '', token));
  return { ...env, choices, draft, submit, deadline: Date.parse(deadlineAt) };
}
const blank = { correctCount: 0, wrongCount: 0, unansweredCount: 10, accuracy: 0 };
const perfect = { correctCount: 10, wrongCount: 0, unansweredCount: 0, accuracy: 1 };
const partial = { correctCount: 6, wrongCount: 3, unansweredCount: 1, accuracy: 0.6 };

describe('E02–E03 drafts and final grading', () => {
  it('isolates browsers and rejects foreign questions and Part 2 option D without changing Redis', async () => {
    const { draft, submit, choices, redis } = await session(2);
    const before = new Map(redis.keys);
    await expect(draft(1, choices(1), 'z'.repeat(43))).rejects.toMatchObject({ status: 404 });
    await expect(submit(choices(1), 'z'.repeat(43))).rejects.toMatchObject({ status: 404 });
    for (const answer of [
      { questionId: 'elsewhere', selectedOption: null },
      { ...choices(1)[0], selectedOption: 'D' },
    ]) {
      await expect(draft(1, [answer])).rejects.toMatchObject({ status: 400 });
      await expect(submit([answer])).rejects.toMatchObject({ status: 400 });
    }
    expect(redis.keys).toEqual(before);
  });
  it('grades only the final request while time remains and counts missing and erased choices as blank', async () => {
    const { draft, submit, choices, deadline, redis } = await session();
    await draft(1, choices(10));
    redis.now = deadline - 1;
    const answers = [...choices(9, 6), { ...choices(10)[9], selectedOption: null }];
    expect(await submit(answers)).toEqual(partial);
    const entry = [...redis.keys.values()][0];
    expect(JSON.parse(entry.data)).toEqual({ result: partial });
    expect(entry.expires).toBe(redis.now + 900000);
  });
  it('counts omissions rather than merging a prior draft into an on-time submission', async () => {
    const { draft, submit, choices } = await session();
    await draft(1, choices(10));
    expect(await submit([])).toEqual(blank);
  });
  it('at the exact deadline uses the latest acknowledged draft and ignores late changes', async () => {
    const { draft, submit, choices, deadline, redis } = await session();
    await draft(1, choices(10));
    expect(await draft(3, choices(9, 6))).toEqual({ version: 3 });
    await expect(draft(2, [])).rejects.toMatchObject({
      status: 409,
      response: { code: 'STALE_DRAFT' },
    });
    redis.now = deadline;
    await expect(draft(4, [])).rejects.toMatchObject({
      status: 409,
      response: { code: 'DEADLINE_PASSED' },
    });
    expect(await submit(choices(10))).toEqual(partial);
  });
  it('scores blank when no draft arrived and stops accepting a session after grace', async () => {
    const { submit, choices, deadline, redis } = await session();
    redis.now = deadline + 100;
    expect(await submit(choices(10))).toEqual(blank);
    const lost = await session();
    lost.redis.now = lost.deadline + 900000;
    await expect(lost.submit([])).rejects.toMatchObject({ status: 404 });
  });
  it('concurrent submissions, retries and delayed drafts cannot change the first result', async () => {
    const { draft, submit, choices, redis, bank } = await session();
    expect(await Promise.all([submit(choices(10)), submit([])])).toEqual([perfect, perfect]);
    await expect(draft(1, [])).rejects.toMatchObject({
      status: 409,
      response: { code: 'ALREADY_SUBMITTED' },
    });
    expect(await submit(choices(10, 0))).toEqual(perfect);
    expect(bank.getAnswerBundle).toHaveBeenCalledTimes(1);
    redis.now += 900000;
    await expect(submit([])).rejects.toMatchObject({ status: 404 });
  });
  it('does not fall back to member storage on a Redis outage', async () => {
    const { draft, submit, redis, db, api } = await session();
    redis.status = 'end';
    await expect(api.start(request(start))).rejects.toMatchObject({ status: 503 });
    await expect(draft(1, [])).rejects.toMatchObject({ status: 503 });
    await expect(submit([])).rejects.toMatchObject({ status: 503 });
    expect(db.test.findFirst).toHaveBeenCalledTimes(2);
  });
});

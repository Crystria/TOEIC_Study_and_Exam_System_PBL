import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import examples from '@toeic/contracts/guest/examples.cjs';
import { GatewayError } from '../src/lib/integration/client';
import { ContractError } from '../src/lib/integration/contracts';
import { parseGuestExam } from '../src/lib/integration/guest-contracts';
import {
  createPartSession,
  draftClosed,
  expiredPart,
  partContent,
  toggleChoice,
} from '../src/lib/integration/guest-part-taking';

const exam = parseGuestExam(examples.startExam.response, 7);
const { sessionId } = exam;
const original = exam.questions[0];
const a = toggleChoice(new Map(), original.questionId, 'A');
const b = toggleChoice(a, original.questionId, 'B');
const answers = [{ questionId: original.questionId, selectedOption: 'A' }];
const result = examples.submitExam.response;
const media = 'https://media.example.test/';
const json = (value: unknown) => Response.json(value);

test('guest listening keeps source order, Part 1 images and the three Part 2 options', () => {
  for (const part of [1, 2]) {
    const questions = [2, 1].map((orderNo) => ({
      questionId: 'q' + orderNo,
      orderNo,
      questionText: '',
      options: original.options.slice(0, part === 2 ? 3 : 4),
      audioUrl: media + orderNo + '.mp3',
      ...(part === 1 ? { imageUrl: media + orderNo + '.jpg' } : {}),
    }));
    const content = partContent(parseGuestExam({ ...exam, part, questions, groups: [] }, part));
    assert.deepEqual(
      content.tracks.map((t) => t.source),
      [media + '1.mp3', media + '2.mp3'],
    );
    assert.equal(content.questions[0].imageUrl, part === 1 ? media + '1.jpg' : undefined);
    assert.equal(content.questions[0].options.length, part === 1 ? 4 : 3);
  }
});

test('guest Parts 3 and 4 play a shared track once per group and keep its graphics', () => {
  for (const part of [3, 4]) {
    const groups = ['g2', 'g1'].map((groupId) => ({
      groupId,
      audioUrl: media + groupId + '.mp3',
      assets: [{ kind: 'IMAGE', orderNo: 1, publicUrl: media + groupId + '.jpg' }],
    }));
    const questions = [4, 1, 3, 2].map((n) => ({
      ...original,
      questionId: 'q' + n,
      orderNo: n + 31,
      groupId: n <= 2 ? 'g1' : 'g2',
      positionInGroup: n <= 2 ? n : n - 2,
    }));
    const content = partContent(parseGuestExam({ ...exam, part, questions, groups }, part));
    assert.deepEqual(
      content.tracks.map((t) => t.questionIds),
      [
        ['q1', 'q2'],
        ['q3', 'q4'],
      ],
    );
    assert.deepEqual(
      content.tracks.map((t) => t.source),
      [media + 'g1.mp3', media + 'g2.mp3'],
    );
    assert.equal(content.groups[0].assets[0].url, media + 'g2.jpg');
  }
});

test('guest reading matches Part 6 blanks by position and orders all Part 7 documents', () => {
  const group = exam.groups[0];
  const questions = [2, 1].map((n) => ({
    ...original,
    questionId: 'q' + n,
    orderNo: n + 130,
    positionInGroup: n,
  }));
  const { groups, tracks } = partContent(
    parseGuestExam(
      {
        ...exam,
        part: 6,
        questions,
        groups: [{ ...group, passageText: '[[2]] then [[1]]', assets: [] }],
      },
      6,
    ),
  );
  assert.equal(groups[0].passage, '_______ (132) then _______ (131)');
  assert.deepEqual(tracks, []);
  const multiple = partContent(
    parseGuestExam(
      {
        ...exam,
        groups: [
          { ...group, assets: [{ kind: 'TEXT', content: 'Last', orderNo: 3 }, ...group.assets] },
        ],
      },
      7,
    ),
  );
  assert.equal(multiple.groups[0].passage, null);
  assert.deepEqual(
    multiple.groups[0].assets.map((item) => item.content),
    ['Team outing', 'Please meet in the library at noon.', 'Last'],
  );
});

test('guest countdown starts from server duration, independent of the local calendar clock', () => {
  let elapsed = 17000;
  const session = createPartSession(exam, () => elapsed);
  assert.equal(session.remaining(), 1800);
  elapsed += 1799999;
  assert.equal(session.remaining(), 1);
  elapsed++;
  assert.equal(session.remaining(), 0);
  elapsed += 900000;
  assert.equal(session.remaining(), 0);
});

test('draft versions increase and clearing a choice sends an empty replacement only to the guest endpoint', async (t) => {
  const calls: unknown[] = [];
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    calls.push([url, init.method, JSON.parse(String(init.body))]);
    return json({ version: calls.length });
  });
  const session = createPartSession(exam);
  await session.draft(a);
  await session.draft(toggleChoice(a, original.questionId, 'A'));
  assert.deepEqual(calls, [
    ['/api/frontend/guest/exam/draft', 'POST', { sessionId, version: 1, answers }],
    ['/api/frontend/guest/exam/draft', 'POST', { sessionId, version: 2, answers: [] }],
  ]);
});

test('an old response cannot replace a newer draft at expiry or change a finished attempt', async (t) => {
  let now = 0;
  let resolveFirst!: (value: Response) => void;
  const first = new Promise<Response>((resolve) => {
    resolveFirst = resolve;
  });
  const calls: unknown[] = [];
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    const input = JSON.parse(String(init.body));
    calls.push(input);
    if (url.endsWith('/draft'))
      return input.version === 1 ? first : json({ version: input.version });
    return json(result);
  });
  const session = createPartSession(exam, () => now);
  const pending = session.draft(b);
  await session.draft(a);
  resolveFirst(json({ version: 1 }));
  await pending;
  now = 1800000;
  await session.draft(b);
  assert.deepEqual(await session.submit(b), result);
  await session.draft(a);
  assert.equal(calls.length, 3);
  assert.deepEqual(calls[2], { sessionId, answers });
});

test('a mismatched acknowledgement is not a saved draft and no late choice replaces it', async (t) => {
  let now = 0;
  let submitted: unknown;
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    if (url.endsWith('/draft')) return json({ version: 2 });
    submitted = JSON.parse(String(init.body));
    return json({ correctCount: 0, wrongCount: 0, unansweredCount: 1, accuracy: 0 });
  });
  const session = createPartSession(exam, () => now);
  await assert.rejects(session.draft(a), ContractError);
  now = 1800000;
  assert.equal((await session.submit(a)).unansweredCount, 1);
  assert.deepEqual(submitted, { sessionId, answers: [] });
});

test('manual guest submit keeps the exact same selection after a lost response and merges duplicate clicks', async (t) => {
  const calls: unknown[] = [];
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    calls.push([url, init.method, JSON.parse(String(init.body))]);
    if (calls.length === 1) throw new TypeError('offline');
    return json(result);
  });
  const session = createPartSession(exam);
  const lost = session.submit(a);
  assert.equal(session.submit(b), lost);
  await assert.rejects(lost, GatewayError);
  await session.draft(b);
  assert.deepEqual(await session.submit(b), result);
  assert.deepEqual(await session.submit(b), result);
  const expected = ['/api/frontend/guest/exam/submit', 'POST', { sessionId, answers }];
  assert.deepEqual(calls, [expected, expected]);
});

test('guest result rejects detailed answers and totals for another exam', async (t) => {
  const invalid = [
    { ...(result as object), correctOption: 'A' },
    { correctCount: 2, wrongCount: 0, unansweredCount: 0, accuracy: 1 },
  ];
  t.mock.method(globalThis, 'fetch', async () => json(invalid.shift()));
  const session = createPartSession(exam);
  await assert.rejects(session.submit(a), ContractError);
  await assert.rejects(session.submit(a), ContractError);
});

test('server deadline triggers grading while temporary errors preserve the round', () => {
  for (const code of ['DEADLINE_PASSED', 'ALREADY_SUBMITTED'])
    assert.equal(draftClosed(new GatewayError(409, 'closed', { code })), true);
  assert.equal(draftClosed(new GatewayError(409, 'stale', { code: 'STALE_DRAFT' })), false);
  for (const status of [401, 404, 410])
    assert.equal(expiredPart(new GatewayError(status, 'expired')), true);
  for (const status of [0, 409, 429, 503])
    assert.equal(expiredPart(new GatewayError(status, 'retry')), false);
});

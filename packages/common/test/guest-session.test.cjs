const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { GuestSessionStore, RedisModule } = require('../dist');
const publicQuiz = require('@toeic/contracts/guest/examples.cjs').openQuiz.response;

const minute = 60_000;
const freshSecret = () => randomBytes(32).toString('base64url');
const error = (status, code) => (e) => e.getStatus() === status && e.getResponse().code === code;
const missing = error(404, 'NOT_FOUND');
const unavailable = error(503, 'DEPENDENCY_UNAVAILABLE');
const valid = () => {};
const choice = (selectedOption) => [{ questionId: 'q1', selectedOption }];
const right = { correctCount: 1, wrongCount: 0, unansweredCount: 0, accuracy: 1 };
const wrong = { correctCount: 0, wrongCount: 1, unansweredCount: 0, accuracy: 0 };
const blank = { correctCount: 0, wrongCount: 0, unansweredCount: 1, accuracy: 0 };
function privateQuiz(answerKey) {
  const { quiz } = structuredClone(publicQuiz);
  quiz[0].correctOption = answerKey;
  quiz[0].options[0].isCorrect = answerKey === 'A';
  return { quiz, answerKey };
}

function score(exam, answers) {
  if (!answers.length) return blank;
  return answers[0].selectedOption === exam.answerKey ? right : wrong;
}

// In-memory Redis model with an independent clock. No listener, sockets or real timers for expiry.
class FakeRedis {
  status = 'ready';
  now = Date.parse('2026-12-15T01:00:00Z');
  keys = new Map();
  commits = 0;

  async set(name, raw, mode, expires, condition) {
    assert.equal(mode, 'PXAT');
    assert.equal(condition, 'NX');
    if (this.keys.has(name)) return null;
    this.keys.set(name, { raw, expires });
    return 'OK';
  }

  async eval(script, keyCount, name, expected, next, cutoff, ttl) {
    assert.match(script, /redis.call\('TIME'\)/);
    if (!keyCount) return this.now;
    if (next) this.beforeCommit?.();
    let current = this.keys.get(name);
    if (current && this.now >= current.expires) {
      this.keys.delete(name);
      current = undefined;
    }
    if (!next) return [this.now, current?.raw ?? null];
    assert.match(script, /KEEPTTL/);
    if (current?.raw !== expected || (cutoff !== '' && this.now >= cutoff)) return 0;
    this.commits++;
    this.keys.set(name, { raw: next, expires: ttl ? this.now + ttl : current.expires });
    return 1;
  }

  entry() {
    assert.equal(this.keys.size, 1);
    return [...this.keys.values()][0];
  }
}

function fixture() {
  const client = new FakeRedis();
  const store = new GuestSessionStore({ getClient: () => client });
  const secret = freshSecret();
  return { client, store, secret };
}

async function exam() {
  const { client, store, secret } = fixture();
  const started = await store.startExam(secret, { answerKey: 'A' }, 300);
  const ref = { secret, sessionId: started.sessionId };
  const deadline = Date.parse(started.deadlineAt);
  assert.equal(deadline, Date.parse(started.serverTime) + 5 * minute);
  assert.equal(client.entry().expires, deadline + 15 * minute);
  return { client, store, ref, deadline };
}

test('RedisModule provides the guest store without opening another Redis connection', () => {
  for (const key of ['providers', 'exports'])
    assert.ok(Reflect.getMetadata(key, RedisModule).includes(GuestSessionStore));
});

test('session keys are opaque, bound to both browser and flow, and independent for each start', async () => {
  const { store, client, ref } = await exam();
  const name = [...client.keys.keys()][0];
  assert.match(name, /^guest:v1:exam:[a-f0-9]{64}$/);
  for (const value of Object.values(ref)) {
    assert.ok(!name.includes(value));
    assert.ok(!client.entry().raw.includes(value));
  }
  await assert.rejects(store.submitExam({ ...ref, secret: freshSecret() }, [], score), missing);
  await assert.rejects(
    store.saveDraft({ ...ref, secret: '' }, 1, () => []),
    missing,
  );
  await assert.rejects(
    store.openQuiz(ref, valid, () => ({})),
    missing,
  );
  const other = await store.startExam(ref.secret, { answerKey: 'A' }, 300);
  assert.notEqual(other.sessionId, ref.sessionId);
  assert.equal(client.keys.size, 2);
  assert.equal(client.commits, 0);
});

test('malformed credentials and exam durations cannot create Redis state', async () => {
  const { store, secret, client } = fixture();
  await assert.rejects(store.startLearning('invalid', []), missing);
  for (const duration of [299, 10801, 600.5, '300'])
    await assert.rejects(store.startExam(secret, {}, duration), error(400, 'INVALID_DURATION'));
  assert.equal(client.keys.size, 0);
});

test('learning has a fixed 60 minute deadline and a single quiz even when opened concurrently', async () => {
  const { store, secret, client } = fixture();
  const started = await store.startLearning(secret, ['card']);
  const ref = { sessionId: started.sessionId, secret };
  await assert.rejects(store.openQuiz({ ...ref, secret: freshSecret() }, valid, valid), missing);
  const expires = client.now + 60 * minute;
  assert.equal(Date.parse(started.expiresAt), expires);
  await assert.rejects(store.submitQuiz(ref, valid), error(409, 'QUIZ_NOT_STARTED'));
  const validate = (cards) => assert.deepEqual(cards, ['card']);
  client.now += minute;
  const [a, b] = await Promise.all(
    ['A', 'B'].map((answerKey) => store.openQuiz(ref, validate, () => privateQuiz(answerKey))),
  );
  assert.deepEqual(a, b);
  assert.equal(client.commits, 1);
  assert.equal(client.entry().expires, expires);
  await assert.rejects(
    store.openQuiz(
      ref,
      () => {
        throw new Error('bad word list');
      },
      valid,
    ),
    /bad word list/,
  );
  client.now = expires;
  await assert.rejects(store.submitQuiz(ref, valid), missing);
});

test('opening and retrying a quiz only exposes public fields while scoring keeps its key', async () => {
  const { store, secret } = fixture();
  const { sessionId } = await store.startLearning(secret, ['card']);
  const ref = { sessionId, secret };
  const built = privateQuiz('A');
  assert.deepEqual(await store.openQuiz(ref, valid, () => built), publicQuiz);
  assert.deepEqual(await store.openQuiz(ref, valid, assert.fail), publicQuiz);
  await store.submitQuiz(ref, (snapshot) => {
    assert.equal(snapshot.answerKey, 'A');
    assert.deepEqual(snapshot, built);
    return { correctCount: 20 };
  });
});

test('malformed quiz fields cannot carry private objects into the first or retried response', async () => {
  const { store, secret, client } = fixture();
  const { sessionId } = await store.startLearning(secret, ['card']);
  const ref = { sessionId, secret };
  const damaged = privateQuiz('A');
  damaged.quiz[0].options[0].text = { answerKey: 'A' };
  await assert.rejects(
    store.openQuiz(ref, valid, () => damaged),
    unavailable,
  );
  assert.equal(client.commits, 0);
  client.entry().raw = JSON.stringify({ ...JSON.parse(client.entry().raw), quiz: damaged });
  await assert.rejects(store.openQuiz(ref, valid, assert.fail), unavailable);
});

test('a known expired session returns 410 if the record survives longer than expected', async () => {
  const { store, client, ref, deadline } = await exam();
  client.entry().expires = deadline + 30 * minute;
  client.now = deadline + 15 * minute;
  await assert.rejects(store.submitExam(ref, [], score), error(410, 'GUEST_EXPIRED'));
  assert.equal(client.commits, 0);
});

test('quiz submission retains only the aggregate result for exactly 15 minutes', async () => {
  const { store, secret, client } = fixture();
  const { sessionId } = await store.startLearning(secret, ['card']);
  const ref = { sessionId, secret };
  await store.openQuiz(ref, valid, () => privateQuiz('A'));
  const result = await store.submitQuiz(ref, (quiz) => ({ correctCount: 20, ...quiz }));
  assert.deepEqual(result, { correctCount: 20 });
  assert.deepEqual(JSON.parse(client.entry().raw), { result });
  client.now += 14 * minute;
  assert.deepEqual(await store.submitQuiz(ref, assert.fail), result);
  await assert.rejects(store.openQuiz(ref, valid, valid), error(409, 'ALREADY_SUBMITTED'));
  client.now += minute;
  await assert.rejects(store.submitQuiz(ref, valid), missing);
});

test('a retry can acknowledge an identical draft but cannot overwrite a later version or extend expiry', async () => {
  const { store, client, ref, deadline } = await exam();
  const initial = () => choice('A');
  const retry = () => choice('B');
  await store.saveDraft(ref, 1, initial);
  client.now += minute;
  assert.deepEqual(await store.saveDraft(ref, 1, initial), { version: 1 });
  await assert.rejects(store.saveDraft(ref, 1, retry), error(409, 'STALE_DRAFT'));
  await store.saveDraft(ref, 2, retry);
  await assert.rejects(store.saveDraft(ref, 1, initial), error(409, 'STALE_DRAFT'));
  assert.equal(client.entry().expires, deadline + 15 * minute);
  assert.equal(client.commits, 2);
  client.now = deadline;
  await assert.rejects(store.saveDraft(ref, 3, initial), error(409, 'DEADLINE_PASSED'));
  assert.deepEqual(await store.submitExam(ref, choice('A'), score), wrong);
});

test('a deadline crossed during submit selects the latest confirmed draft instead of a late answer', async () => {
  const { store, client, ref, deadline } = await exam();
  await store.saveDraft(ref, 1, () => choice('A'));
  client.now = deadline - 1;
  client.beforeCommit = () => {
    client.now = deadline;
  };
  assert.deepEqual(await store.submitExam(ref, choice('B'), score), right);
  assert.deepEqual(JSON.parse(client.entry().raw), { result: right });
  assert.equal(client.commits, 2);
});

test('an expired exam without a draft uses blank answers and no late changes', async () => {
  const { store, client, ref, deadline } = await exam();
  client.now = deadline + 14 * minute;
  assert.deepEqual(await store.submitExam(ref, choice('A'), score), blank);
  assert.equal(client.entry().expires, client.now + 15 * minute);
  client.now += 15 * minute;
  await assert.rejects(store.submitExam(ref, choice('A'), score), missing);
});

test('concurrent submissions return one result and remove all draft and scoring material', async () => {
  const { store, client, ref } = await exam();
  await store.saveDraft(ref, 1, () => choice('B'));
  const [a, b] = await Promise.all(
    ['A', 'B'].map((code) =>
      store.submitExam(ref, choice(code), (exam, answers) => ({
        ...score(exam, answers),
        ...exam,
      })),
    ),
  );
  assert.deepEqual(a, right);
  assert.deepEqual(b, a);
  assert.deepEqual(JSON.parse(client.entry().raw), { result: a });
  assert.equal(client.commits, 2);
  await assert.rejects(
    store.saveDraft(ref, 2, () => []),
    error(409, 'ALREADY_SUBMITTED'),
  );
  assert.deepEqual(await store.submitExam(ref, [], assert.fail), a);
});

test('an unsubmitted exam disappears after grace, including during a competing commit', async () => {
  const { store, client, ref, deadline } = await exam();
  client.beforeCommit = () => {
    client.now = deadline + 15 * minute;
  };
  await assert.rejects(store.submitExam(ref, choice('A'), score), missing);
  assert.equal(client.keys.size, 0);
});

test('the commit must precede the end of grace even if Redis retains the active key', async () => {
  const { store, client, ref, deadline } = await exam();
  client.entry().expires = deadline + 30 * minute;
  client.now = deadline + 15 * minute - 1;
  client.beforeCommit = () => {
    client.now = deadline + 15 * minute;
  };
  await assert.rejects(store.submitExam(ref, [], score), error(410, 'GUEST_EXPIRED'));
  assert.equal(client.commits, 0);
  assert.ok(!('result' in JSON.parse(client.entry().raw)));
});

test('stale or invalid draft versions and rejected answers never modify the session', async () => {
  const { store, client, ref } = await exam();
  for (const version of [0, -1, 0.5, '1'])
    await assert.rejects(
      store.saveDraft(ref, version, () => []),
      error(400, 'INVALID_VERSION'),
    );
  await assert.rejects(
    store.saveDraft(ref, 1, () => {
      throw new Error('rejected answer');
    }),
    /rejected answer/,
  );
  assert.equal(client.commits, 0);
  await Promise.all([
    store.saveDraft(ref, 1, () => []),
    store.saveDraft(ref, 2, () => choice('B')),
  ]);
  assert.equal(JSON.parse(client.entry().raw).draft.version, 2);
});

test('damaged result fields cannot escape a retry or be persisted by a scoring callback', async () => {
  const { store, client, ref } = await exam();
  await assert.rejects(
    store.submitExam(ref, [], () => ({ ...right, accuracy: 0 })),
    unavailable,
  );
  assert.equal(client.commits, 0);
  client.entry().raw = JSON.stringify({ result: { ...right, privateKey: 'hidden' } });
  assert.deepEqual(await store.submitExam(ref, [], assert.fail), right);
  client.entry().raw = JSON.stringify({ result: { ...right, correctCount: 'hidden' } });
  await assert.rejects(store.submitExam(ref, [], assert.fail), unavailable);
});

test('unavailable Redis or damaged state fails closed without disclosing secrets or falling back', async () => {
  const { store, client, ref } = await exam();
  client.status = 'reconnecting';
  await assert.rejects(store.startLearning(ref.secret, []), unavailable);
  client.status = 'ready';
  client.entry().raw = 'invalid';
  await assert.rejects(store.submitExam(ref, [], score), unavailable);
  client.eval = async () => {
    throw new Error(ref.secret);
  };
  await assert.rejects(
    store.submitExam(ref, [], score),
    (e) =>
      unavailable(e) && !JSON.stringify(e).includes(ref.secret) && !e.message.includes(ref.secret),
  );
  assert.equal(client.commits, 0);
});

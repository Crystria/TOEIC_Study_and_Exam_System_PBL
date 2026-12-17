import assert from 'node:assert/strict';
import { test } from 'node:test';
import samples from '@toeic/contracts/guest/examples.cjs';
import { GatewayError } from '../src/lib/integration/client';
import { ContractError } from '../src/lib/integration/contracts';
import { guestPart, partMinutes } from '../src/lib/integration/guest-part';

const signal = new AbortController().signal;
const choice = { part: 7, totalQuestions: 1, available: true };

test('the guest library sends only a trimmed keyword and pagination on the public route', async (t) => {
  const paths: string[] = [];
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    paths.push(String(url));
    return Response.json(samples.tests.response);
  });
  const data = await guestPart.tests(2, '  ETS & Part=5  ', signal);
  assert.deepEqual(data, samples.tests.response);
  await guestPart.tests(1, '   ', signal);
  assert.deepEqual(paths, [
    '/api/frontend/guest/exam/tests?keyword=ETS+%26+Part%3D5&page=2&size=4',
    '/api/frontend/guest/exam/tests?page=1&size=4',
  ]);
});

test('parts belong to the selected test and server unavailability is not reported as an empty list', async (t) => {
  const paths: string[] = [];
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    paths.push(String(url));
    if (paths.length === 3)
      return Response.json({ code: 'DEPENDENCY_UNAVAILABLE' }, { status: 503 });
    return Response.json(samples.parts.response);
  });
  const parts = await guestPart.parts('sample-test', signal);
  assert.deepEqual(
    parts.filter((p) => p.available),
    [choice],
  );
  await assert.rejects(guestPart.parts('different&part=5', signal), ContractError);
  await assert.rejects(
    guestPart.parts('sample-test', signal),
    (error: unknown) => error instanceof GatewayError && error.status === 503,
  );
  assert.deepEqual(paths, [
    '/api/frontend/guest/exam/parts?testId=sample-test',
    '/api/frontend/guest/exam/parts?testId=different%26part%3D5',
    '/api/frontend/guest/exam/parts?testId=sample-test',
  ]);
});

test('starting a single Part uses a scalar Part number and seconds, without personal data', async (t) => {
  const calls: unknown[] = [];
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    calls.push([url, init.method, JSON.parse(String(init.body))]);
    return Response.json(samples.startExam.response);
  });
  for (const minutes of [partMinutes.initial, 5, 180]) {
    const exam = await guestPart.start('sample-test', choice, minutes);
    assert.deepEqual(exam, samples.startExam.response);
  }
  assert.deepEqual(
    calls,
    [1800, 300, 10800].map((durationSeconds) => [
      '/api/frontend/guest/exam/start',
      'POST',
      { testId: 'sample-test', part: 7, durationSeconds },
    ]),
  );
  await assert.rejects(guestPart.start('sample-test', { ...choice, part: 1 }, 30), ContractError);
});

test('invalid Part choices and durations cannot trigger a start request', async (t) => {
  const mock = t.mock.method(globalThis, 'fetch', async () =>
    Response.json(samples.startExam.response),
  );
  for (const minutes of [4, 181, NaN, 10.5])
    await assert.rejects(guestPart.start('t', choice, minutes), ContractError);
  for (const part of [0, 8, 1.5, NaN])
    await assert.rejects(guestPart.start('t', { ...choice, part }, 30), ContractError);
  await assert.rejects(guestPart.start('t', { ...choice, available: false }, 30), ContractError);
  assert.equal(mock.mock.callCount(), 0);
});

test('a removed test and a Part that became unavailable keep distinct error statuses', async (t) => {
  const errors = [404, 409];
  t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ code: 'PART_UNAVAILABLE' }, { status: errors.shift() }),
  );
  for (const status of [404, 409])
    await assert.rejects(
      guestPart.start('t', choice, 30),
      (error: unknown) => error instanceof GatewayError && error.status === status,
    );
});

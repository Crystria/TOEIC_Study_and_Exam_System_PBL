import { strict as assert } from 'node:assert';
import { test } from 'node:test';

import { validateAuth, type AuthFormValues } from '../src/lib/auth-preview';
import { createDemoDashboard } from '../src/lib/dashboard/mock-data';
import {
  isScoredMockTest,
  selectPrediction,
  selectScoreHistory,
} from '../src/lib/dashboard/selectors';
import { handleBridge, type BridgeConfig } from '../src/lib/integration/bridge';
import { studentVocabularyApi } from '../src/lib/integration/student-vocabulary';

const valid: AuthFormValues = {
  fullName: 'Minh Anh',
  email: 'demo@example.com',
  password: 'Example123',
  confirmPassword: 'Example123',
};

test('registration follows SRS password, name, email and confirmation rules', () => {
  assert.deepEqual(validateAuth(valid, 'register'), {});
  for (const password of ['short1A', 'lowercase123', 'UPPERCASE123', 'OnlyLetters']) {
    assert.ok(validateAuth({ ...valid, password, confirmPassword: password }, 'register').password);
  }
  assert.ok(validateAuth({ ...valid, fullName: '  A  ' }, 'register').fullName);
  assert.ok(validateAuth({ ...valid, email: 'not-an-email' }, 'register').email);
  assert.ok(validateAuth({ ...valid, confirmPassword: 'different' }, 'register').confirmPassword);
});

test('login requires credentials without applying new-password policy to existing accounts', () => {
  assert.deepEqual(validateAuth({ ...valid, password: 'old' }, 'login'), {});
  const errors = validateAuth({ ...valid, email: '', password: '' }, 'login');
  assert.ok(errors.email);
  assert.ok(errors.password);
});

test('practice, partial tests, duplicate parts and missing skills never enter TOEIC trend', () => {
  const full = createDemoDashboard('ready').attempts[0];
  assert.equal(isScoredMockTest(full), true);
  assert.equal(isScoredMockTest({ ...full, mode: 'PRACTICE' }), false);
  assert.equal(isScoredMockTest({ ...full, selectedPartIds: [5] }), false);
  assert.equal(isScoredMockTest({ ...full, selectedPartIds: [1, 1, 2, 3, 4, 5, 6, 7] }), false);
  assert.equal(isScoredMockTest({ ...full, selectedPartIds: [5], testPartIds: [5] }), false);
  assert.equal(isScoredMockTest({ ...full, scoreListening: null }), false);
  assert.equal(isScoredMockTest({ ...full, totalScore: 601 }), false);
  assert.equal(isScoredMockTest({ ...full, selectedPartIds: [2, 5], testPartIds: [2, 5] }), true);
});

test('prediction requires three scored whole-test attempts in the last thirty days', () => {
  const ready = createDemoDashboard('ready');
  assert.equal(selectPrediction(ready), 660);
  assert.equal(selectScoreHistory(ready, 'LAST_30_DAYS').length, 3);
  assert.equal(selectScoreHistory(ready, 'LAST_7_DAYS').length, 1);
  const insufficient = createDemoDashboard('insufficient');
  insufficient.predictedToeicScore = 800; // Even a stale API value must remain hidden.
  assert.equal(selectPrediction(insufficient), null);
  ready.attempts[0].completedAt = '2026-09-01T00:00:00Z';
  assert.equal(selectPrediction(ready), null);
  assert.equal(selectScoreHistory(ready, 'ALL_TIME').length, 3);
});

test('invalid and future completion dates are excluded', () => {
  const data = createDemoDashboard('ready');
  data.attempts[0].completedAt = 'invalid';
  data.attempts[1].completedAt = '2099-01-01T00:00:00Z';
  assert.equal(selectScoreHistory(data, 'ALL_TIME').length, 1);
});

test('new learner has null prediction and target with SRS daily defaults', () => {
  const empty = createDemoDashboard('empty');
  assert.equal(selectPrediction(empty), null);
  assert.equal(empty.settings.targetToeicScore, null);
  assert.equal(empty.settings.dailyVocabularyGoal, 10);
  assert.equal(empty.settings.dailyStudyMinutes, 30);
  assert.equal(empty.settings.reminderTime, '20:00:00');
  assert.equal(empty.settings.timezone, 'Asia/Ho_Chi_Minh');
  assert.equal(empty.statistics.learningStreakDays, 0);
});

test('student vocabulary writes use the authenticated web bridge and a specific route', async () => {
  const calls: string[] = [];
  const fetcher: typeof fetch = async (input, init) => {
    assert.equal(new Headers(init?.headers).get('authorization'), 'Bearer test-session');
    calls.push(`${init?.method} ${String(input)}`);
    if (String(input).endsWith('/users/me')) {
      return Response.json({
        userId: 'learner-a',
        email: 'learner@example.com',
        fullName: 'Learner',
        status: 'ACTIVE',
        roles: ['USER'],
      });
    }
    return new Response(null, { status: 204 });
  };
  const config: BridgeConfig = {
    app: 'web',
    enabled: true,
    environment: 'local',
    gatewayUrl: 'http://127.0.0.1:3000/api/v1',
    fetcher,
  };
  const path = 'learning/student-vocabulary/topics/topic-a/words/word-a/view';
  const send = (method: string, origin: string, app: BridgeConfig['app'] = 'web', cookie = true) =>
    handleBridge(
      new Request(`http://localhost:3006/api/frontend/${path}`, {
        method,
        headers: { origin, ...(cookie ? { cookie: 'toeic_web_access=test-session' } : {}) },
      }),
      path.split('/'),
      { ...config, app },
    );

  assert.equal((await send('PUT', 'http://localhost:3006', 'web', false)).status, 401);
  assert.equal((await send('PUT', 'http://example.net')).status, 403);
  assert.equal((await send('PUT', 'http://localhost:3006', 'cms')).status, 501);
  assert.equal((await send('POST', 'http://localhost:3006')).status, 501);
  assert.equal((await send('PUT', 'http://localhost:3006')).status, 200);
  assert.deepEqual(calls, [
    'GET http://127.0.0.1:3000/api/v1/users/me',
    `PUT http://127.0.0.1:3000/api/v1/${path}`,
  ]);
});

test('student vocabulary passes the filter and preserves viewed, learned and latest rating', async (t) => {
  t.mock.method(globalThis, 'fetch', async (path: string) => {
    assert.equal(
      path,
      '/api/frontend/learning/student-vocabulary/topics/topic-a/words?page=2&status=uncertain',
    );
    return Response.json({
      items: [
        {
          vocabularyId: 'word-a',
          topicId: 'topic-a',
          word: 'appointment',
          definition: 'Cuộc hẹn',
          favorite: true,
          viewed: false,
          learned: true,
          quality: 3,
        },
      ],
      total: 21,
      page: 2,
      size: 20,
    });
  });
  const {
    items: [word],
    total,
  } = await studentVocabularyApi.words(
    'topic-a',
    new URLSearchParams({
      page: '2',
      status: 'uncertain',
      ownerId: 'wrong-account',
    }),
  );
  assert.equal(total, 21);
  assert.equal(word.id, 'word-a');
  assert.equal(word.learned, true);
  assert.equal(word.viewed, false);
  assert.equal(word.favorite, true);
  assert.equal(word.quality, 3);
});

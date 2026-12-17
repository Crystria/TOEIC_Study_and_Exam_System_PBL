import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import samples from '@toeic/contracts/guest/examples.cjs';
import { GatewayError, mutationOutcomeUnknown } from '../src/lib/integration/client';
import { ContractError } from '../src/lib/integration/contracts';
import {
  parseGuestCards,
  parseGuestQuiz,
  parseGuestTopics,
} from '../src/lib/integration/guest-contracts';
import {
  beginStudy,
  guestFlashcards,
  guestSessionEnded,
  stepStudy,
} from '../src/lib/integration/guest-flashcards';

const topic = parseGuestTopics(samples.topics.response).items[0];
const deck = { ...parseGuestCards(samples.startLearning.response), topic };
const cards = deck.vocabularies;
const quiz = parseGuestQuiz(
  samples.openQuiz.response,
  cards.map((card) => card.vocabularyId),
).quiz;

function study(count: number) {
  let state = beginStudy();
  for (let index = 0; index < count; index++) {
    state = stepStudy(cards, state, 'flip');
    state = stepStudy(cards, state, 'next');
  }
  return state;
}

test('guest cards can advance from either face and revisiting a card counts it only once', () => {
  const start = beginStudy();
  assert.equal(stepStudy(cards, start, 'previous'), start);
  const second = stepStudy(cards, start, 'next');
  assert.deepEqual(second, study(1));
  assert.equal(second.position, 1);
  assert.equal(second.flipped, false);
  assert.equal(stepStudy(cards, second, 'next').position, 2);
  const review = stepStudy(cards, second, 'previous');
  assert.equal(review.position, 0);
  assert.deepEqual(stepStudy(cards, review, 'next'), second);
  assert.deepEqual(Array.from(second.completed), [cards[0].vocabularyId]);
});

test('the final card must be finished explicitly, and a new round starts empty', async () => {
  const last = study(19);
  assert.equal(last.position, 19);
  assert.equal(last.completed.size, 19);
  assert.equal(last.finished, false);
  await assert.rejects(guestFlashcards.quiz(deck, last), ContractError);
  const complete = stepStudy(cards, last, 'next');
  assert.equal(complete.finished, true);
  assert.deepEqual(
    Array.from(complete.completed),
    cards.map((card) => card.vocabularyId),
  );
  assert.equal(stepStudy(cards, complete, 'next'), complete);
  const review = stepStudy(cards, complete, 'review');
  assert.equal(review.finished, false);
  assert.deepEqual(stepStudy(cards, review, 'next'), complete);
  const another = beginStudy();
  assert.equal(another.position, 0);
  assert.equal(another.completed.size, 0);
});

test('guest quiz rejects a foreign completed card, incomplete answers and unknown options before sending', async () => {
  const completed = new Set([...cards.slice(1).map((card) => card.vocabularyId), 'other']);
  await assert.rejects(guestFlashcards.quiz(deck, { ...study(20), completed }), ContractError);
  const choices = new Map(quiz.slice(1).map((q) => [q.questionId, 'A']));
  await assert.rejects(guestFlashcards.submit(deck.sessionId, quiz, choices), ContractError);
  choices.set(quiz[0].questionId, 'E');
  await assert.rejects(guestFlashcards.submit(deck.sessionId, quiz, choices), ContractError);
});

test('only guest learning routes are called and a lost result can be retried with the exact selections', async () => {
  const original = globalThis.fetch;
  const calls: { path: string; method: string; body?: unknown }[] = [];
  globalThis.fetch = async (url, init) => {
    calls.push({
      path: String(url),
      method: init?.method ?? 'GET',
      body: init?.body ? JSON.parse(String(init.body)) : undefined,
    });
    if (calls.length === 4) throw new TypeError('offline');
    const responses = [
      samples.topics.response,
      samples.startLearning.response,
      samples.openQuiz.response,
      null,
      { correctCount: 13 },
    ];
    return Response.json(responses[calls.length - 1]);
  };
  try {
    const topics = await guestFlashcards.topics(1, new AbortController().signal);
    const round = await guestFlashcards.start(topics.items[0]);
    const questions = await guestFlashcards.quiz(round, study(20));
    const choices = new Map(questions.map((q) => [q.questionId, 'A']));
    choices.set(questions[1].questionId, 'D');
    await assert.rejects(
      guestFlashcards.submit(round.sessionId, questions, choices),
      mutationOutcomeUnknown,
    );
    assert.equal(await guestFlashcards.submit(round.sessionId, questions, choices), 13);
    const submit = {
      path: '/api/frontend/guest/learning/submit',
      method: 'POST',
      body: {
        sessionId: round.sessionId,
        answers: questions.map(({ questionId }, index) => ({
          questionId,
          selectedOption: index === 1 ? 'D' : 'A',
        })),
      },
    };
    assert.deepEqual(calls, [
      { path: '/api/frontend/guest/learning/topics?page=1&size=6', method: 'GET', body: undefined },
      {
        path: '/api/frontend/guest/learning/start',
        method: 'POST',
        body: samples.startLearning.request,
      },
      { path: '/api/frontend/guest/learning/quiz', method: 'POST', body: samples.openQuiz.request },
      submit,
      submit,
    ]);
  } finally {
    globalThis.fetch = original;
  }
});

test('only missing, unauthorized or expired guest sessions force a new round', () => {
  for (const status of [401, 404, 410])
    assert.equal(guestSessionEnded(new GatewayError(status, 'expired')), true);
  for (const status of [0, 400, 409, 429, 503, 504])
    assert.equal(guestSessionEnded(new GatewayError(status, 'retry')), false);
});

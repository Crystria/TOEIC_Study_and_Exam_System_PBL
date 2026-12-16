import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import samples from '@toeic/contracts/guest/examples.cjs';
import { ContractError } from '../src/lib/integration/contracts';
import {
  parseGuestCards,
  parseGuestDraft,
  parseGuestError,
  parseGuestExam,
  parseGuestExamResult,
  parseGuestParts,
  parseGuestQuiz,
  parseGuestQuizResult,
  parseGuestTests,
  parseGuestTopics,
} from '../src/lib/integration/guest-contracts';

const cards = parseGuestCards(samples.startLearning.response);
const ids = cards.vocabularies.map((v) => v.vocabularyId);
const exam = parseGuestExam(samples.startExam.response, 7);
const parsers: Record<string, (v: unknown) => unknown> = {
  topics: parseGuestTopics,
  startLearning: parseGuestCards,
  openQuiz: (v) => parseGuestQuiz(v, ids),
  submitQuiz: parseGuestQuizResult,
  tests: parseGuestTests,
  parts: parseGuestParts,
  startExam: (v) => parseGuestExam(v, 7),
  saveDraft: parseGuestDraft,
  submitExam: (v) => parseGuestExamResult(v, exam.questions.length),
};
test('every guest endpoint has one parser and one contract example', () => {
  assert.equal(Object.keys(samples).length, 9);
  assert.deepEqual(Object.keys(parsers).sort(), Object.keys(samples).sort());
});
for (const [name, parse] of Object.entries(parsers)) {
  test('guest contract: ' + name, () => {
    const {
      response,
      forbiddenResponse,
      error: { code, message },
    } = samples[name];
    assert.deepEqual(parse(response), response);
    assert.throws(() => parse({ ...Object(response), ...forbiddenResponse }), ContractError);
    assert.throws(() => parse({}), ContractError);
    assert.deepEqual(parseGuestError({ code, message }), { code, message });
    assert.throws(() => parseGuestError({ code, message, details: {} }), ContractError);
  });
}
test('catalog and Part data cannot expose progress or represent impossible selections', () => {
  const topics = parseGuestTopics(samples.topics.response);
  assert.throws(
    () => parseGuestTopics({ ...topics, items: [{ ...topics.items[0], favorite: true }] }),
    ContractError,
  );
  assert.throws(() => parseGuestTopics({ ...topics, size: 51 }), ContractError);
  const tests = parseGuestTests(samples.tests.response);
  assert.throws(() => parseGuestTests({ ...tests, total: 0 }), ContractError);
  const parts = parseGuestParts(samples.parts.response);
  parts.parts[0].totalQuestions = 201;
  assert.throws(() => parseGuestParts(parts), ContractError);
  parts.parts[0].totalQuestions = 0;
  parts.parts[0].available = true;
  assert.throws(() => parseGuestParts(parts), ContractError);
  parts.parts[0] = parts.parts[1];
  assert.throws(() => parseGuestParts(parts), ContractError);
  assert.throws(() => parseGuestDraft({ version: 0 }), ContractError);
});
test('exactly 20 unique cards and quiz questions must refer to the same vocabulary set', () => {
  const changed = structuredClone(cards);
  changed.vocabularies[0].word = ' ' + cards.vocabularies[1].word.toUpperCase();
  assert.throws(() => parseGuestCards(changed), ContractError);
  assert.throws(
    () => parseGuestCards({ ...cards, vocabularies: cards.vocabularies.slice(1) }),
    ContractError,
  );
  assert.throws(
    () => parseGuestCards({ ...cards, expiresAt: '2026-02-30T00:00:00Z' }),
    ContractError,
  );
  const quiz = parseGuestQuiz(samples.openQuiz.response, ids.slice().reverse());
  assert.throws(() => parseGuestQuiz(quiz, [...ids.slice(1), 'foreign']), ContractError);
  assert.throws(() => parseGuestQuiz({ quiz: quiz.quiz.slice(1) }, ids), ContractError);
  const leaked = structuredClone(quiz);
  Object.assign(leaked.quiz[0].options[0], { isCorrect: true });
  assert.throws(() => parseGuestQuiz(leaked, ids), ContractError);
  quiz.quiz[1].vocabularyId = quiz.quiz[0].vocabularyId;
  assert.throws(() => parseGuestQuiz(quiz, ids), ContractError);
  assert.throws(() => parseGuestQuizResult({ correctCount: 21 }), ContractError);
});
function onePart(part: number) {
  const audioUrl = 'https://example.invalid/audio.mp3';
  const imageUrl = 'https://example.invalid/image.png';
  const data = structuredClone(exam);
  data.part = part;
  const q = data.questions[0];
  if ([1, 2, 5].includes(part)) {
    data.groups = [];
    q.groupId = null;
    q.positionInGroup = null;
  }
  if (part === 1) {
    q.imageUrl = imageUrl;
    q.audioUrl = audioUrl;
  }
  if (part === 2) {
    q.audioUrl = audioUrl;
    q.options.pop();
  }
  if (part === 3 || part === 4) {
    data.groups[0].audioUrl = audioUrl;
    data.groups[0].assets = [{ kind: 'IMAGE', orderNo: 1, publicUrl: imageUrl }];
  }
  if (part === 6) {
    data.groups[0].passageText = 'The team will meet [[1]] noon.';
    data.groups[0].assets = [];
  }
  return data;
}
test('single Part payloads retain media and Part 7 TEXT assets in order', () => {
  for (let part = 1; part <= 7; part++) {
    const data = onePart(part);
    assert.deepEqual(parseGuestExam(data, part), data);
    assert.throws(() => parseGuestExam(data, part === 7 ? 1 : 7), ContractError);
  }
  const p1 = onePart(1);
  p1.questions[0].audioUrl = 'javascript:void(0)';
  assert.throws(() => parseGuestExam(p1, 1), ContractError);
  const p2 = onePart(2);
  p2.questions[0].options.push({ optionCode: 'D', optionText: 'D' });
  assert.throws(() => parseGuestExam(p2, 2), ContractError);
  const p3 = onePart(3);
  p3.groups[0].assets[0].content = 'unexpected text';
  assert.throws(() => parseGuestExam(p3, 3), ContractError);
  p3.groups[0].assets[0].content = null;
  p3.groups[0].audioUrl = null;
  assert.throws(() => parseGuestExam(p3, 3), ContractError);
  const p7 = onePart(7);
  p7.groups[0].assets[0].publicUrl = 'https://example.invalid/media';
  assert.throws(() => parseGuestExam(p7, 7), ContractError);
  p7.groups[0].assets = [];
  assert.throws(() => parseGuestExam(p7, 7), ContractError);
  assert.throws(() => parseGuestExam({ ...exam, deadlineAt: exam.serverTime }, 7), ContractError);
});
test('grouped questions need unique positions matching every Part 6 placeholder', () => {
  const p6 = onePart(6);
  const q = p6.questions[0];
  p6.groups[0].passageText = 'Meet [[1]] noon [[2]] the lobby.';
  assert.throws(() => parseGuestExam(p6, 6), ContractError);
  p6.questions.push({ ...q, orderNo: 148, questionId: 'r2' });
  assert.throws(() => parseGuestExam(p6, 6), ContractError);
  p6.questions[1].positionInGroup = 2;
  assert.deepEqual(parseGuestExam(p6, 6), p6);
  p6.groups[0].passageText = 'Meet [[1]] noon [[1]] the lobby.';
  assert.throws(() => parseGuestExam(p6, 6), ContractError);
  const p7 = onePart(7);
  p7.questions[0].positionInGroup = null;
  assert.throws(() => parseGuestExam(p7, 7), ContractError);
});
test('private fields are rejected at any depth, including group assets', () => {
  for (const field of ['transcript', 'correctOption', 'explanation', 'userId', 'storageKey']) {
    for (let i = 0; i < 4; i++) {
      const e = structuredClone(exam);
      const nodes = [e.questions[0], e.questions[0].options[0], e.groups[0], e.groups[0].assets[0]];
      Object.assign(nodes[i], { [field]: 'hidden' });
      assert.throws(() => parseGuestExam(e, 7), ContractError);
    }
  }
});
test('Part accuracy uses the entire Part and returns only four metrics', () => {
  const data = { correctCount: 6, wrongCount: 3, unansweredCount: 1, accuracy: 0.6 };
  assert.deepEqual(parseGuestExamResult(data, 10), data);
  assert.throws(() => parseGuestExamResult(data, 9), ContractError);
  assert.throws(() => parseGuestExamResult({ ...data, accuracy: 6 / 9 }, 10), ContractError);
  assert.throws(() => parseGuestExamResult({ ...data, score: 990 }, 10), ContractError);
  const blank = { correctCount: 0, wrongCount: 0, unansweredCount: 10, accuracy: 0 };
  assert.deepEqual(parseGuestExamResult(blank, 10), blank);
});

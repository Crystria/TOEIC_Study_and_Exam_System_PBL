// Synthetic D02 examples shared by the contract checks and the web parser tests.
// Each entry pairs a valid exchange with one rejected field on each side.
const words = [
  'agenda',
  'badge',
  'briefing',
  'cabinet',
  'contract',
  'deadline',
  'desk',
  'document',
  'draft',
  'folder',
  'invoice',
  'keyboard',
  'laptop',
  'manager',
  'meeting',
  'memo',
  'printer',
  'project',
  'receipt',
  'report',
];
const definitions = [
  'chương trình họp',
  'thẻ tên',
  'buổi phổ biến',
  'tủ đựng',
  'hợp đồng',
  'hạn chót',
  'bàn làm việc',
  'tài liệu',
  'bản nháp',
  'thư mục',
  'hóa đơn',
  'bàn phím',
  'máy tính xách tay',
  'quản lý',
  'cuộc họp',
  'bản ghi nhớ',
  'máy in',
  'dự án',
  'biên lai',
  'báo cáo',
];
const cards = words.map((word, i) => ({
  vocabularyId: 'v' + i,
  word,
  definition: definitions[i],
}));
const quiz = cards.map(({ word, vocabularyId }, i) => ({
  questionId: 'q' + i,
  vocabularyId,
  prompt: word,
  options: Array.from('ABCD', (code, j) => ({
    code,
    text: definitions[(i - (i % 4) + j) % 20],
  })),
}));
const learning = { sessionId: 'sample-learning' };
const exam = { sessionId: 'sample-exam' };
const page = { page: 1, size: 20 };
const topicId = 'sample-topic';
const testId = 'sample-test';
const choices = [{ questionId: 'r1', selectedOption: 'A' }];
const questions = [
  {
    questionId: 'r1',
    orderNo: 147,
    groupId: 'g1',
    positionInGroup: 1,
    questionText: 'Where will the team meet?',
    options: ['In the library', 'At the station', 'At the airport', 'In the lobby'].map(
      (optionText, i) => ({ optionCode: 'ABCD'[i], optionText }),
    ),
  },
];
const groups = [
  {
    groupId: 'g1',
    passageText: null,
    assets: [
      { kind: 'TEXT', orderNo: 1, content: 'Team outing' },
      { kind: 'TEXT', orderNo: 2, content: 'Please meet in the library at noon.' },
    ],
  },
];
const unavailable = {
  status: 503,
  code: 'DEPENDENCY_UNAVAILABLE',
  message: 'Please try again later.',
};
const missing = { status: 404, code: 'NOT_FOUND', message: 'Content is unavailable.' };
const expired = { status: 410, code: 'GUEST_EXPIRED', message: 'Start a new session.' };

module.exports = {
  topics: {
    path: 'GET learning/topics',
    request: page,
    response: { ...page, total: 1, items: [{ topicId, topicName: 'Office' }] },
    error: unavailable,
    forbiddenRequest: { userId: 'member' },
    forbiddenResponse: { progress: {} },
  },
  startLearning: {
    path: 'POST learning/start',
    request: { topicId },
    response: { ...learning, expiresAt: '2026-12-14T10:00:00Z', vocabularies: cards },
    error: missing,
    forbiddenRequest: { limit: 19 },
    forbiddenResponse: { userId: 'member' },
  },
  openQuiz: {
    path: 'POST learning/quiz',
    request: { ...learning, vocabularyIds: cards.map((c) => c.vocabularyId) },
    response: { quiz },
    error: expired,
    forbiddenRequest: { scope: 'PERSONAL' },
    forbiddenResponse: { correctOption: 'A' },
  },
  submitQuiz: {
    path: 'POST learning/submit',
    request: {
      ...learning,
      answers: quiz.map(({ questionId }, i) => ({ questionId, selectedOption: 'ABCD'[i % 4] })),
    },
    response: { correctCount: 20 },
    error: expired,
    forbiddenRequest: { correctCount: 20 },
    forbiddenResponse: { answers: [] },
  },
  tests: {
    path: 'GET exam/tests',
    request: { ...page, keyword: 'Practice' },
    response: { ...page, total: 1, items: [{ testId, title: 'Practice' }] },
    error: unavailable,
    forbiddenRequest: { includeDeleted: true },
    forbiddenResponse: { createdBy: 'owner' },
  },
  parts: {
    path: 'GET exam/parts',
    request: { testId },
    response: {
      testId,
      parts: Array.from({ length: 7 }, (_, i) => ({
        part: i + 1,
        totalQuestions: i === 6 ? 1 : 0,
        available: i === 6,
      })),
    },
    error: missing,
    forbiddenRequest: { includeDeleted: true },
    forbiddenResponse: { questions },
  },
  startExam: {
    path: 'POST exam/start',
    request: { testId, part: 7, durationSeconds: 1800 },
    response: {
      ...exam,
      part: 7,
      serverTime: '2026-12-14T09:00:00Z',
      deadlineAt: '2026-12-14T09:30:00Z',
      questions,
      groups,
    },
    error: { status: 409, code: 'PART_UNAVAILABLE', message: 'Choose another Part.' },
    forbiddenRequest: { mode: 'FULL' },
    forbiddenResponse: { answerKey: [] },
  },
  saveDraft: {
    path: 'POST exam/draft',
    request: { ...exam, version: 1, answers: choices },
    response: { version: 1 },
    error: { status: 409, code: 'STALE_DRAFT', message: 'A newer draft exists.' },
    forbiddenRequest: { userId: 'member' },
    forbiddenResponse: { correctCount: 1 },
  },
  submitExam: {
    path: 'POST exam/submit',
    request: { ...exam, answers: choices },
    response: { correctCount: 1, wrongCount: 0, unansweredCount: 0, accuracy: 1 },
    error: expired,
    forbiddenRequest: { score: 990 },
    forbiddenResponse: { answers: [] },
  },
};

import {
  boolean,
  ContractError,
  count,
  date,
  id,
  mediaUrl,
  number,
  record,
  text,
} from './contracts';

// Guest payloads must not silently accept private member fields, even in nested objects.
type Fields = Record<string, (value: unknown) => unknown>;
type Parsed<T extends Fields> = { [K in keyof T]: ReturnType<T[K]> };
type Nullable<T extends Fields> = { [K in keyof T]?: ReturnType<T[K]> | null };

function exact<R extends Fields, O extends Fields = Record<never, never>>(
  value: unknown,
  required: R,
  optional?: O,
): Parsed<R> & Nullable<O> {
  const row = record(value);
  const result: Record<string, unknown> = {};
  for (const key of Object.keys(row)) {
    if (Object.hasOwn(required, key)) continue;
    if (!optional || !Object.hasOwn(optional, key)) throw new ContractError('guest.extraField');
    result[key] = row[key] === null ? null : optional[key](row[key]);
  }
  for (const key of Object.keys(required)) result[key] = required[key](row[key]);
  return result as Parsed<R> & Nullable<O>;
}

function arrayOf<T>(parse: (value: unknown) => T, min: number, max: number) {
  return (value: unknown) => {
    if (!Array.isArray(value) || value.length < min || value.length > max)
      throw new ContractError('guest.array');
    return Array.from(value, (item) => parse(item));
  };
}

function unique<T>(values: T[], field: string) {
  if (new Set(values).size !== values.length) throw new ContractError(field);
}

function positive(value: unknown) {
  const n = count(value);
  if (!n) throw new ContractError('guest.positive');
  return n;
}

function timestamp(value: unknown) {
  const iso = date(value);
  // Date.parse alone normalizes impossible calendar days (e.g. February 30).
  const day = iso.slice(0, 10);
  if (
    !/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(iso) ||
    !new Date(day).toISOString().startsWith(day)
  )
    throw new ContractError('guest.timestamp');
  return iso;
}

function url(value: unknown) {
  const source = text(value);
  if (!/^https?:\/\/[^/\s]/i.test(source) || /\s/.test(source) || !mediaUrl(source))
    throw new ContractError('guest.media');
  return source;
}

function catalog<T>(value: unknown, parse: (row: unknown) => T) {
  const result = exact(value, {
    items: arrayOf(parse, 0, 50),
    total: count,
    page: positive,
    size: positive,
  });
  if (result.size > 50 || result.items.length > Math.min(result.size, result.total))
    throw new ContractError('guest.pagination');
  return result;
}

export function parseGuestTopics(value: unknown) {
  const result = catalog(value, (row) => exact(row, { topicId: id, topicName: id }));
  unique(
    result.items.map((item) => item.topicId),
    'guest.topicId',
  );
  return result;
}

export function parseGuestTests(value: unknown) {
  const result = catalog(value, (row) => exact(row, { testId: id, title: id }));
  unique(
    result.items.map((item) => item.testId),
    'guest.testId',
  );
  return result;
}

function partNumber(value: unknown) {
  const part = positive(value);
  if (part > 7) throw new ContractError('guest.part');
  return part;
}

export function parseGuestParts(value: unknown) {
  const result = exact(value, {
    testId: id,
    parts: arrayOf(
      (row) => exact(row, { part: partNumber, totalQuestions: count, available: boolean }),
      7,
      7,
    ),
  });
  unique(
    result.parts.map((entry) => entry.part),
    'guest.parts',
  );
  if (
    result.parts.some(
      (entry) => entry.totalQuestions > 200 || (entry.available && !entry.totalQuestions),
    )
  )
    throw new ContractError('guest.available');
  return result;
}

const cardCount = 20;
const normalized = (word: string) => word.normalize('NFC').trim().toLowerCase();
const media = { audioUrl: url, imageUrl: url };

function card(value: unknown) {
  return exact(
    value,
    { vocabularyId: id, word: id, definition: id },
    { phonetic: text, partOfSpeech: text, example: text, englishDefinition: text, ...media },
  );
}

export function parseGuestCards(value: unknown) {
  const result = exact(value, {
    sessionId: id,
    expiresAt: timestamp,
    vocabularies: arrayOf(card, cardCount, cardCount),
  });
  unique(
    result.vocabularies.map((entry) => entry.vocabularyId),
    'guest.vocabularyId',
  );
  unique(
    result.vocabularies.map((entry) => normalized(entry.word)),
    'guest.word',
  );
  return result;
}

function optionCode(value: unknown) {
  if (value !== 'A' && value !== 'B' && value !== 'C' && value !== 'D')
    throw new ContractError('guest.optionCode');
  return value;
}

function quizQuestion(value: unknown) {
  const row = exact(value, {
    questionId: id,
    vocabularyId: id,
    prompt: id,
    options: arrayOf((item) => exact(item, { code: optionCode, text: id }), 2, 4),
  });
  unique(
    row.options.map((entry) => entry.code),
    'guest.quiz.code',
  );
  unique(
    row.options.map((entry) => normalized(entry.text)),
    'guest.quiz.option',
  );
  return row;
}

export function parseGuestQuiz(value: unknown, expectedVocabularyIds: readonly string[]) {
  const result = exact(value, { quiz: arrayOf(quizQuestion, cardCount, cardCount) });
  const remaining = new Set(expectedVocabularyIds);
  if (
    expectedVocabularyIds.length !== cardCount ||
    !result.quiz.every((q) => remaining.delete(q.vocabularyId))
  )
    throw new ContractError('guest.quiz.vocabularyIds');
  unique(
    result.quiz.map((q) => q.questionId),
    'guest.quiz.questionId',
  );
  return result;
}

export function parseGuestQuizResult(value: unknown) {
  const result = exact(value, { correctCount: count });
  if (result.correctCount > cardCount) throw new ContractError('guest.quiz.correctCount');
  return result;
}

function assetKind(value: unknown) {
  if (value !== 'TEXT' && value !== 'IMAGE' && value !== 'AUDIO')
    throw new ContractError('guest.asset.kind');
  return value;
}

function asset(value: unknown) {
  const result = exact(
    value,
    { kind: assetKind, orderNo: positive },
    { publicUrl: url, content: text },
  );
  if (
    result.kind === 'TEXT'
      ? !result.content?.trim() || result.publicUrl != null
      : !result.publicUrl || result.content != null
  )
    throw new ContractError('guest.asset');
  return result;
}

function group(value: unknown) {
  const result = exact(
    value,
    { groupId: id, assets: arrayOf(asset, 0, 200) },
    { audioUrl: url, passageText: text, instruction: text },
  );
  unique(
    result.assets.map((item) => item.orderNo),
    'guest.asset.orderNo',
  );
  return result;
}

function examQuestion(value: unknown) {
  return exact(
    value,
    {
      questionId: id,
      orderNo: positive,
      questionText: text,
      options: arrayOf((item) => exact(item, { optionCode, optionText: id }), 3, 4),
    },
    { groupId: id, positionInGroup: positive, ...media },
  );
}

export function parseGuestExam(value: unknown, expectedPart: number) {
  const result = exact(value, {
    sessionId: id,
    part: partNumber,
    serverTime: timestamp,
    deadlineAt: timestamp,
    questions: arrayOf(examQuestion, 1, 200),
    groups: arrayOf(group, 0, 200),
  });
  const { part, questions, groups } = result;
  if (part !== expectedPart || Date.parse(result.deadlineAt) <= Date.parse(result.serverTime))
    throw new ContractError('guest.exam.start');
  unique(
    questions.map((q) => q.questionId),
    'guest.exam.questionId',
  );
  unique(
    questions.map((q) => q.orderNo),
    'guest.exam.orderNo',
  );
  unique(
    groups.map((g) => g.groupId),
    'guest.exam.groupId',
  );
  const positions = new Map(groups.map((g) => [g.groupId, new Set<number>()]));
  const grouped = [3, 4, 6, 7].includes(part);
  for (const q of questions) {
    const codes = q.options
      .map((o) => o.optionCode)
      .sort()
      .join('');
    if (codes !== (part === 2 ? 'ABC' : 'ABCD')) throw new ContractError('guest.exam.options');
    if (grouped) {
      const members = q.groupId && positions.get(q.groupId);
      if (!members || !q.positionInGroup || members.has(q.positionInGroup))
        throw new ContractError('guest.exam.group');
      members.add(q.positionInGroup);
    } else if (q.groupId || q.positionInGroup) throw new ContractError('guest.exam.ungrouped');
    if (
      (part <= 2 && !q.audioUrl) ||
      (part === 1 && !q.imageUrl) ||
      (part === 5 && !q.questionText.trim())
    )
      throw new ContractError('guest.exam.content');
  }
  for (const g of groups) {
    const members = positions.get(g.groupId);
    if (!members?.size) throw new ContractError('guest.exam.unusedGroup');
    if (part === 6) {
      const slots = Array.from((g.passageText ?? '').matchAll(/\[\[(\d+)\]\]/g), (m) =>
        Number(m[1]),
      );
      if (slots.length !== members.size || !slots.every((slot) => members.delete(slot)))
        throw new ContractError('guest.exam.slots');
    }
    if ((part <= 4 && !g.audioUrl) || (part === 7 && !g.passageText?.trim() && !g.assets.length))
      throw new ContractError('guest.exam.groupContent');
  }
  return result;
}

export function parseGuestDraft(value: unknown) {
  return exact(value, { version: positive });
}

export function parseGuestExamResult(value: unknown, expectedTotal: number) {
  const result = exact(value, {
    correctCount: count,
    wrongCount: count,
    unansweredCount: count,
    accuracy: number,
  });
  const { correctCount, wrongCount, unansweredCount, accuracy } = result;
  if (
    positive(expectedTotal) > 200 ||
    correctCount + wrongCount + unansweredCount !== expectedTotal ||
    accuracy !== correctCount / expectedTotal
  )
    throw new ContractError('guest.exam.result');
  return result;
}

export function parseGuestError(value: unknown) {
  return exact(value, { code: id, message: id });
}

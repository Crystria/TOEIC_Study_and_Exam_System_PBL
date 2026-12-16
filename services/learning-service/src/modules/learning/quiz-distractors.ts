import { randomInt } from 'node:crypto';
import { normalized, type Tx } from '../../core';

interface Definition {
  word: string;
  definition: string;
  vocabularyId?: string;
}

export function shuffle<T>(values: readonly T[], draw: (max: number) => number = randomInt): T[] {
  const a = [...values];
  for (let i = a.length - 1; i > 0; i--) {
    const j = draw(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export interface PracticeOption {
  code: string;
  text: string;
  vocabularyId?: string;
}

const codes = ['A', 'B', 'C', 'D'] as const;

export function quizFor(
  definition: string,
  distractors: Array<{ definition: string; vocabularyId?: string }>,
) {
  const confirmation = distractors.length === 0;
  const choices: (Omit<PracticeOption, 'code'> & { correct: boolean })[] = confirmation
    ? [
        { text: 'Có', correct: true },
        { text: 'Không', correct: false },
      ]
    : [
        { text: definition, correct: true },
        ...distractors.map((entry) => ({
          text: entry.definition,
          vocabularyId: entry.vocabularyId,
          correct: false,
        })),
      ];
  const options = shuffle(choices).map((choice, index) => ({ ...choice, code: codes[index] }));
  return {
    direction: confirmation ? 'MEANING_CONFIRMATION' : 'WORD_TO_MEANING',
    options: options.map(({ code, text, vocabularyId }) => ({ code, text, vocabularyId })),
    correctOption: options.find((option) => option.correct)!.code,
  };
}

export function sharedQuizDefinitions(
  tx: Tx,
  topicId: string | null,
  limit: number,
  source: 'TOPIC' | 'CATALOG' = 'CATALOG',
  availableAt: Date | null = null,
) {
  return tx.$queryRaw<Definition[]>`
    SELECT word, definition
    FROM (
      SELECT DISTINCT ON (v.normalized_definition)
        v.word, v.definition, COALESCE(m.topic_id = ${topicId}, false) AS preferred
      FROM vocabularies v
      JOIN vocabulary_topic_memberships m ON m.vocabulary_id = v.id
      JOIN vocabulary_topics t ON t.id = m.topic_id
      WHERE v.deleted_at IS NULL AND t.deleted_at IS NULL
        AND (${availableAt}::timestamp IS NULL OR
          (v.created_at <= ${availableAt} AND m.created_at <= ${availableAt} AND t.created_at <= ${availableAt}))
        AND (${source === 'CATALOG'} OR m.topic_id = ${topicId})
      ORDER BY v.normalized_definition, preferred DESC, v.id
    ) definitions
    ORDER BY preferred DESC, random()
    LIMIT ${limit}`;
}

export function personalQuizDefinitions(
  tx: Tx,
  userId: string,
  topicId: string,
  limit: number,
  availableAt: Date | null = null,
) {
  return tx.$queryRaw<Definition[]>`
    SELECT word, definition, id AS "vocabularyId"
    FROM (
      SELECT DISTINCT ON (lower(normalize(btrim(definition), NFC)))
        id, word, definition, topic_id = ${topicId} AS preferred
      FROM personal_vocabularies
      WHERE user_id = ${userId}
        AND (${availableAt}::timestamp IS NULL OR created_at <= ${availableAt})
      ORDER BY lower(normalize(btrim(definition), NFC)), preferred DESC, id
    ) definitions
    ORDER BY preferred DESC, random()
    LIMIT ${limit}`;
}

export function quizDefinitionLimit(questionCount: number) {
  return Math.max(16, questionCount * 4);
}

export function createDistractorPicker(definitions: Definition[]) {
  const seen = new Set<string>();
  const candidates = definitions.flatMap((entry) => {
    const meaning = normalized(entry.definition);
    if (!meaning || seen.has(meaning)) return [];
    seen.add(meaning);
    return [{ entry, meaning, word: normalized(entry.word), uses: 0 }];
  });

  return (card: Definition) => {
    const correctMeaning = normalized(card.definition);
    const correctWord = normalized(card.word);
    const distractors = candidates
      .filter(({ meaning, word }) => meaning !== correctMeaning && word !== correctWord)
      .sort((a, b) => a.uses - b.uses)
      .slice(0, 3);
    for (const candidate of distractors) candidate.uses++;
    return distractors.map(({ entry }) => entry);
  };
}

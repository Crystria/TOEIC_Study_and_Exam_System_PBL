import { Injectable } from '@nestjs/common';
import { GuestQuiz, GuestSessionRef, GuestSessionStore } from '@toeic/common';
import { randomUUID } from 'node:crypto';
import { fail, normalized } from '../../core';
import { Prisma, Vocabulary } from '../../generated/prisma';
import { PrismaService } from '../../prisma/prisma.service';
import { LearningMediaService } from './media.service';
import { createDistractorPicker, quizFor, shuffle } from './quiz-distractors';
import type { QuizAnswer } from './session.service';

export const CARD_COUNT = 20;
type Topic = { topicId: string; topicName: string };
type Word = Pick<
  Vocabulary,
  | 'id'
  | 'word'
  | 'wordKey'
  | 'definition'
  | 'phonetic'
  | 'partOfSpeech'
  | 'englishDefinition'
  | 'example'
  | 'audioKey'
  | 'imageKey'
>;
type QuizCard = { vocabularyId: string; word: string; definition: string };

// Match the whitespace used by String.trim() and the P3 content migration.
const whitespace =
  '\t\n\v\f\r \u00a0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200a\u2028\u2029\u202f\u205f\u3000\ufeff';
const eligibleWord = Prisma.sql`
  v.deleted_at IS NULL
  AND btrim(v.normalized_word, ${whitespace}) <> ''
  AND btrim(v.word, ${whitespace}) <> ''
  AND btrim(v.definition, ${whitespace}) <> ''`;
const topicOrder = new Intl.Collator('vi', { numeric: true });

function makeQuiz(cards: QuizCard[]) {
  const pick = createDistractorPicker(shuffle(cards));
  const quiz = shuffle(cards).map((card) => {
    const { direction, options, correctOption } = quizFor(card.definition, pick(card));
    return {
      questionId: randomUUID(),
      vocabularyId: card.vocabularyId,
      prompt:
        direction === 'MEANING_CONFIRMATION'
          ? `“${card.word}” có nghĩa là “${card.definition}” phải không?`
          : card.word,
      options: options.map(({ code, text }) => ({ code, text })),
      correctOption,
    };
  });
  // GuestSessionStore retains correctOption privately and projects only D02 fields.
  return { quiz } satisfies GuestQuiz;
}

@Injectable()
export class GuestLearningService {
  constructor(
    private readonly db: PrismaService,
    private readonly media: LearningMediaService,
    private readonly sessions: GuestSessionStore,
  ) {}

  async topics(page: number, size: number) {
    const topics = await this.db.$queryRaw<Topic[]>`
      SELECT t.id AS "topicId", t.name AS "topicName"
      FROM vocabulary_topics t
      JOIN vocabulary_topic_memberships m ON m.topic_id = t.id
      JOIN vocabularies v ON v.id = m.vocabulary_id
      WHERE t.deleted_at IS NULL AND ${eligibleWord}
      GROUP BY t.id, t.name
      HAVING count(DISTINCT v.normalized_word) >= ${CARD_COUNT}
         AND count(DISTINCT lower(btrim(normalize(v.word, NFC), ${whitespace}))) >= ${CARD_COUNT}`;
    // Natural order for "List 2" before "List 10", even across page boundaries.
    topics.sort(
      (a, b) => topicOrder.compare(a.topicName, b.topicName) || a.topicId.localeCompare(b.topicId),
    );
    const offset = (page - 1) * size;
    return { page, size, total: topics.length, items: topics.slice(offset, offset + size) };
  }

  async start(secret: string, topicId: string) {
    // One consistent read, including when an editor just removed the last eligible word.
    const rows = await this.db.$queryRaw<Array<Word | { id: null }>>`
      SELECT v.id, v.word, v.normalized_word AS "wordKey", v.definition,
        v.phonetic, v.part_of_speech AS "partOfSpeech", v.example,
        v.english_definition AS "englishDefinition", v.audio_key AS "audioKey", v.image_key AS "imageKey"
      FROM vocabulary_topics t
      LEFT JOIN vocabulary_topic_memberships m ON m.topic_id = t.id
      LEFT JOIN vocabularies v ON v.id = m.vocabulary_id AND ${eligibleWord}
      WHERE t.id = ${topicId} AND t.deleted_at IS NULL`;
    if (!rows.length) fail(404, 'NOT_FOUND');
    const words = new Map<string, Word>();
    const spellings = new Set<string>();
    for (const row of rows) {
      if (row.id === null || words.has(row.wordKey)) continue;
      const spelling = normalized(row.word);
      if (spellings.has(spelling)) continue;
      spellings.add(spelling);
      words.set(row.wordKey, row);
    }
    if (words.size < CARD_COUNT) fail(409, 'TOPIC_UNAVAILABLE');
    const vocabularies = shuffle([...words.values()])
      .slice(0, CARD_COUNT)
      .map((word) => ({
        vocabularyId: word.id,
        word: word.word,
        definition: word.definition,
        phonetic: word.phonetic,
        partOfSpeech: word.partOfSpeech,
        example: word.example,
        englishDefinition: word.englishDefinition,
        audioUrl: this.media.url(word.audioKey),
        imageUrl: this.media.url(word.imageKey),
      }));
    const session = await this.sessions.startLearning(secret, vocabularies);
    return { ...session, vocabularies };
  }

  quiz(ref: GuestSessionRef, vocabularyIds: string[]) {
    return this.sessions.openQuiz(
      ref,
      (cards: QuizCard[]) => {
        const remaining = new Set(vocabularyIds);
        if (
          cards.length !== CARD_COUNT ||
          vocabularyIds.length !== CARD_COUNT ||
          !cards.every((card) => remaining.delete(card.vocabularyId))
        )
          fail(400, 'VALIDATION_ERROR');
      },
      makeQuiz,
    );
  }

  submit(ref: GuestSessionRef, answers: QuizAnswer[]) {
    return this.sessions.submitQuiz(ref, ({ quiz }: ReturnType<typeof makeQuiz>) => {
      const choices = new Map(answers.map((answer) => [answer.questionId, answer.selectedOption]));
      if (answers.length !== CARD_COUNT || choices.size !== CARD_COUNT)
        fail(400, 'VALIDATION_ERROR');
      let correctCount = 0;
      for (const question of quiz) {
        const selected = choices.get(question.questionId);
        if (!question.options.some(({ code }) => code === selected)) fail(400, 'VALIDATION_ERROR');
        if (selected === question.correctOption) correctCount++;
      }
      return { correctCount };
    });
  }
}

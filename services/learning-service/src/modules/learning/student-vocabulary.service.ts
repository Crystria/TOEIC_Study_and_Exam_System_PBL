import { Injectable } from '@nestjs/common';
import { activeVocabulary, fail, Tx, userLock } from '../../core';
import { Prisma } from '../../generated/prisma';
import { PrismaService } from '../../prisma/prisma.service';
import { ContentService } from './content.service';
import { SearchQuery } from './queries';
import { vietnamDate } from './sm2';
import { StudentVocabularyQuery } from './student-vocabulary.dto';

const learnedStates = [{ learnedManually: true }, { everMastered: true }];
const qualityFilters = {
  forgot: { lte: 2 },
  uncertain: { gte: 3, lte: 4 },
  mastered: { equals: 5 },
};
const topicState = (userId: string) => ({ where: { userId }, select: { favorite: true } });
const wordRelations = (userId: string) => ({
  studentStates: {
    where: { userId },
    select: { favorite: true, viewed: true, learnedManually: true, everMastered: true },
  },
  progress: { where: { userId }, select: { quality: true } },
});

type Topic = Prisma.VocabularyTopicGetPayload<{
  include: { studentStates: ReturnType<typeof topicState> };
}>;
type Word = Prisma.VocabularyGetPayload<{ include: ReturnType<typeof wordRelations> }>;
type TopicChanges = {
  favorite?: boolean;
  lastViewedAt?: Date;
  lastVocabularyId?: string;
  recentHidden?: boolean;
};

function memoryFilter(
  userId: string,
  status: StudentVocabularyQuery['status'],
): Prisma.VocabularyWhereInput {
  if (!status) return {};
  if (status === 'unlearned')
    return {
      progress: { none: { userId } },
      studentStates: { none: { userId, OR: learnedStates } },
    };
  return { progress: { some: { userId, quality: qualityFilters[status] } } };
}

function pageView<T>(items: T[], total: number, { page, size }: SearchQuery) {
  return { items, total, page, size, totalPages: Math.ceil(total / size) };
}

@Injectable()
export class StudentVocabularyService {
  constructor(
    private readonly db: PrismaService,
    private readonly content: ContentService,
  ) {}

  listTopics(userId: string, query: SearchQuery, favoritesOnly = false) {
    return this.db.$transaction(
      async (tx) => {
        const { page, size, keyword } = query;
        const where: Prisma.VocabularyTopicWhereInput = {
          deletedAt: null,
          name: keyword ? { contains: keyword, mode: 'insensitive' } : undefined,
          studentStates: favoritesOnly ? { some: { userId, favorite: true } } : undefined,
        };
        const total = await tx.vocabularyTopic.count({ where });
        const skip = (page - 1) * size;
        if (skip >= total) return pageView([], total, query);

        const topics = await tx.vocabularyTopic.findMany({
          where,
          include: { studentStates: topicState(userId) },
          skip,
          take: size,
          orderBy: [{ name: 'asc' }, { id: 'asc' }],
        });
        return pageView(await this.topicViews(tx, userId, topics), total, query);
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  readTopic(userId: string, topicId: string) {
    return this.db.$transaction(
      async (tx) => {
        const topic = await tx.vocabularyTopic.findFirst({
          where: { id: topicId, deletedAt: null },
          include: { studentStates: topicState(userId) },
        });
        if (!topic) fail(404, 'CONTENT_NOT_FOUND');
        const [view] = await this.topicViews(tx, userId, [topic]);
        return view;
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  private async topicViews(tx: Tx, userId: string, topics: Topic[]) {
    const topicIds = topics.map(({ id }) => id);
    const where = { deletedAt: null };
    const today = new Date(vietnamDate(new Date()) + 'T00:00:00.000Z');
    const [totals, learned, due, mastered] = await Promise.all([
      this.countByTopic(tx, topicIds, where),
      this.countByTopic(tx, topicIds, {
        ...where,
        studentStates: { some: { userId, OR: learnedStates } },
      }),
      this.countByTopic(tx, topicIds, {
        ...where,
        progress: { some: { userId, nextReviewDate: { lte: today } } },
      }),
      this.countByTopic(tx, topicIds, { ...where, progress: { some: { userId, quality: 5 } } }),
    ]);
    return topics.map((topic) => {
      const total = totals.get(topic.id) ?? 0;
      return {
        ...this.content.presentTopic(topic, total),
        favorite: topic.studentStates[0]?.favorite ?? false,
        progress: {
          total,
          learned: learned.get(topic.id) ?? 0,
          due: due.get(topic.id) ?? 0,
          mastered: mastered.get(topic.id) ?? 0,
        },
      };
    });
  }

  private async countByTopic(tx: Tx, topicIds: string[], vocabulary: Prisma.VocabularyWhereInput) {
    const groups = await tx.vocabularyTopicMembership.groupBy({
      by: ['topicId'],
      where: { topicId: { in: topicIds }, vocabulary },
      _count: { _all: true },
    });
    return new Map(groups.map(({ topicId, _count }) => [topicId, _count._all]));
  }

  listWords(
    userId: string,
    query: StudentVocabularyQuery,
    topicId?: string,
    favoritesOnly = false,
  ) {
    return this.db.$transaction(
      async (tx) => {
        if (topicId) await this.content.get('topics', topicId, false, tx);
        const { page, size, keyword, status } = query;
        const search = keyword ? { contains: keyword, mode: 'insensitive' as const } : undefined;
        const where: Prisma.VocabularyWhereInput = {
          deletedAt: null,
          memberships: { some: { topicId, topic: { deletedAt: null } } },
          studentStates: favoritesOnly ? { some: { userId, favorite: true } } : undefined,
          OR: search
            ? [{ word: search }, { definition: search }, { englishDefinition: search }]
            : undefined,
          AND: memoryFilter(userId, status),
        };
        const total = await tx.vocabulary.count({ where });
        const skip = (page - 1) * size;
        if (skip >= total) return pageView([], total, query);

        const words = await tx.vocabulary.findMany({
          where,
          include: wordRelations(userId),
          skip,
          take: size,
          orderBy: [{ word: 'asc' }, { id: 'asc' }],
        });
        return pageView(
          await Promise.all(words.map((word) => this.wordView(word, topicId, tx))),
          total,
          query,
        );
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  async readWord(userId: string, topicId: string, vocabularyId: string) {
    const word = await this.db.vocabulary.findFirst({
      where: {
        id: vocabularyId,
        deletedAt: null,
        memberships: { some: { topicId, topic: { deletedAt: null } } },
      },
      include: wordRelations(userId),
    });
    if (!word) fail(404, 'CONTENT_NOT_FOUND');
    return this.wordView(word, topicId);
  }

  private async wordView(word: Word, topicId?: string, tx?: Tx) {
    const state = word.studentStates[0];
    return {
      ...(await this.content.present('vocabularies', word, tx, topicId)),
      favorite: state?.favorite ?? false,
      viewed: state?.viewed ?? false,
      learned: Boolean(state?.learnedManually || state?.everMastered),
      quality: word.progress[0]?.quality ?? null,
    };
  }

  async recent(userId: string) {
    const rows = await this.db.studentVocabularyTopicState.findMany({
      where: {
        userId,
        recentHidden: false,
        lastViewedAt: { not: null },
        topic: { deletedAt: null },
      },
      orderBy: [{ lastViewedAt: 'desc' }, { topicId: 'asc' }],
      take: 10,
      select: {
        topicId: true,
        topic: { select: { name: true } },
        lastVocabulary: {
          select: {
            id: true,
            word: true,
            deletedAt: true,
            memberships: { select: { topicId: true } },
          },
        },
      },
    });
    return {
      items: rows.map(({ topicId, topic, lastVocabulary }) => {
        const resumeUnavailable = Boolean(
          lastVocabulary &&
          (lastVocabulary.deletedAt ||
            !lastVocabulary.memberships.some((membership) => membership.topicId === topicId)),
        );
        return {
          topicId,
          name: topic.name,
          lastWord:
            lastVocabulary && !resumeUnavailable
              ? { vocabularyId: lastVocabulary.id, word: lastVocabulary.word }
              : null,
          resumeUnavailable,
        };
      }),
    };
  }

  visitTopic(userId: string, topicId: string) {
    return this.mutate(userId, async (tx) => {
      await this.content.get('topics', topicId, false, tx);
      await this.setTopicState(tx, userId, topicId, {
        lastViewedAt: new Date(),
        recentHidden: false,
      });
    });
  }

  viewWord(userId: string, topicId: string, vocabularyId: string) {
    return this.mutate(userId, async (tx) => {
      await activeVocabulary(tx, vocabularyId, topicId);
      await this.setWordState(tx, userId, vocabularyId, { viewed: true });
      await this.setTopicState(tx, userId, topicId, {
        lastViewedAt: new Date(),
        lastVocabularyId: vocabularyId,
        recentHidden: false,
      });
    });
  }

  hideRecent(userId: string, topicId: string) {
    return this.mutate(userId, async (tx) => {
      await tx.studentVocabularyTopicState.updateMany({
        where: { userId, topicId },
        data: { recentHidden: true },
      });
    });
  }

  markLearned(userId: string, vocabularyId: string) {
    return this.mutate(userId, async (tx) => {
      await activeVocabulary(tx, vocabularyId);
      await this.setWordState(tx, userId, vocabularyId, { learnedManually: true });
    });
  }

  favoriteTopic(userId: string, topicId: string) {
    return this.mutate(userId, async (tx) => {
      await this.content.get('topics', topicId, false, tx);
      await this.setTopicState(tx, userId, topicId, { favorite: true });
    });
  }

  unfavoriteTopic(userId: string, topicId: string) {
    return this.mutate(userId, async (tx) => {
      await tx.studentVocabularyTopicState.updateMany({
        where: { userId, topicId },
        data: { favorite: false },
      });
    });
  }

  favoriteWord(userId: string, vocabularyId: string) {
    return this.mutate(userId, async (tx) => {
      await activeVocabulary(tx, vocabularyId);
      await this.setWordState(tx, userId, vocabularyId, { favorite: true });
    });
  }

  unfavoriteWord(userId: string, vocabularyId: string) {
    return this.mutate(userId, async (tx) => {
      await tx.studentVocabularyState.updateMany({
        where: { userId, vocabularyId },
        data: { favorite: false },
      });
    });
  }

  private mutate(userId: string, update: (tx: Tx) => Promise<void>) {
    return this.db.$transaction(async (tx) => {
      await userLock(tx, userId);
      await update(tx);
    });
  }

  private setTopicState(tx: Tx, userId: string, topicId: string, changes: TopicChanges) {
    return tx.studentVocabularyTopicState.upsert({
      where: { userId_topicId: { userId, topicId } },
      create: { userId, topicId, ...changes },
      update: changes,
    });
  }

  private setWordState(
    tx: Tx,
    userId: string,
    vocabularyId: string,
    changes: { favorite?: boolean; viewed?: boolean; learnedManually?: boolean },
  ) {
    return tx.studentVocabularyState.upsert({
      where: { userId_vocabularyId: { userId, vocabularyId } },
      create: { userId, vocabularyId, ...changes },
      update: changes,
    });
  }
}

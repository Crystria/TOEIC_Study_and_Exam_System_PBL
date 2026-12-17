import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import MarkdownIt from 'markdown-it';
import { PrismaService } from '../../prisma/prisma.service';
import { GrammarLesson, Vocabulary, VocabularyTopic, Prisma } from '../../generated/prisma';
import {
  Tx,
  contentAudit,
  contentAuditData,
  contentLock,
  fail,
  idempotent,
  normalized,
} from '../../core';
import {
  AdminVocabularyQuery,
  ContentKind,
  ContentInput,
  SearchQuery,
  VocabularyBulkInput,
  VocabularyCreateItem,
  VocabularyImportInput,
} from './queries';
import { LearningMediaService } from './media.service';

const markdown = new MarkdownIt({ html: false, linkify: false, breaks: false }).disable('image');
markdown.validateLink = (url: string) => {
  try {
    // eslint-disable-next-line no-control-regex -- Strip ASCII controls/spaces so an obfuscated unsafe scheme cannot bypass validation.
    const sanitizedUrl = url.replace(/[\u0000-\u0020]/g, '');
    return ['https:', 'http:'].includes(new URL(sanitizedUrl, 'https://learning.invalid').protocol);
  } catch {
    return false;
  }
};

const timestamps = (row: VocabularyTopic | Vocabulary | GrammarLesson) => ({
  createdAt: row.createdAt.toISOString(),
  updatedAt: row.updatedAt.toISOString(),
  deletedAt: row.deletedAt?.toISOString() ?? null,
});
const vocabularyTopics = {
  memberships: {
    where: { topic: { deletedAt: null } },
    orderBy: [{ createdAt: 'asc' }, { topicId: 'asc' }],
    select: { topic: { select: { id: true, name: true } } },
  },
} satisfies Prisma.VocabularyInclude;
type VocabularyWithTopics = Vocabulary &
  Partial<Pick<Prisma.VocabularyGetPayload<{ include: typeof vocabularyTopics }>, 'memberships'>>;
type ContentRow = VocabularyTopic | VocabularyWithTopics | GrammarLesson;

@Injectable()
export class ContentService {
  constructor(
    private readonly db: PrismaService,
    private readonly media: LearningMediaService,
  ) {}
  presentTopic(row: VocabularyTopic, vocabularyCount: number) {
    return {
      ...timestamps(row),
      topicId: row.id,
      topicName: row.name,
      vocabularyCount,
    };
  }

  async present(kind: ContentKind, row: ContentRow, tx: Tx = this.db, contextTopicId?: string) {
    if (kind === 'topics') {
      const r = row as VocabularyTopic;
      const count = await tx.vocabularyTopicMembership.count({
        where: { topicId: r.id, vocabulary: { deletedAt: null } },
      });
      return this.presentTopic(r, count);
    }
    const base = timestamps(row);
    if (kind === 'vocabularies') {
      const r = row as VocabularyWithTopics;
      const topics = r.memberships?.map(({ topic: { id, name } }) => ({
        topicId: id,
        topicName: name,
      }));
      const topicId = contextTopicId ?? r.topicId ?? topics?.[0]?.topicId ?? null;
      return {
        ...base,
        vocabularyId: r.id,
        topicId,
        ...(topics
          ? {
              topicName: topics.find((topic) => topic.topicId === topicId)?.topicName ?? null,
              topicIds: topics.map((topic) => topic.topicId),
              topics,
            }
          : {}),
        word: r.word,
        phonetic: r.phonetic,
        partOfSpeech: r.partOfSpeech,
        definition: r.definition,
        englishDefinition: r.englishDefinition,
        example: r.example,
        audioKey: r.audioKey,
        imageKey: r.imageKey,
        audioUrl: this.media.url(r.audioKey),
        imageUrl: this.media.url(r.imageKey),
      };
    }
    const r = row as GrammarLesson;
    return {
      ...base,
      lessonId: r.id,
      lessonTitle: r.lessonTitle,
      category: r.category,
      contentMarkdown: r.contentMarkdown,
      status: r.status,
      contentHtml: markdown.render(r.contentMarkdown),
      renderPolicy: 'NO_RAW_HTML',
    };
  }
  async list(
    kind: ContentKind,
    query: SearchQuery & {
      topicId?: string;
      topicStatus?: AdminVocabularyQuery['topicStatus'];
      excludeTopicId?: string;
      category?: string;
      status?: 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';
    },
    admin = false,
  ) {
    const { page, size, keyword } = query,
      skip = (page - 1) * size;
    return this.db.$transaction(
      async (tx) => {
        let rows: ContentRow[], total: number;
        if (kind === 'topics') {
          const where: Prisma.VocabularyTopicWhereInput = {
            deletedAt: null,
            name: keyword ? { contains: keyword, mode: 'insensitive' } : undefined,
          };
          [rows, total] = await Promise.all([
            tx.vocabularyTopic.findMany({
              where,
              skip,
              take: size,
              orderBy: [{ name: 'asc' }, { id: 'asc' }],
            }),
            tx.vocabularyTopic.count({ where }),
          ]);
        } else if (kind === 'vocabularies') {
          const where: Prisma.VocabularyWhereInput = {
            deletedAt: null,
            memberships: {
              ...(!admin || query.topicId || query.topicStatus === 'assigned'
                ? { some: { topicId: query.topicId, topic: { deletedAt: null } } }
                : {}),
              ...(query.topicStatus === 'unassigned'
                ? { none: { topic: { deletedAt: null } } }
                : {}),
            },
            ...(admin && query.excludeTopicId
              ? { NOT: { memberships: { some: { topicId: query.excludeTopicId } } } }
              : {}),
            OR: keyword
              ? [
                  { word: { contains: keyword, mode: 'insensitive' } },
                  { definition: { contains: keyword, mode: 'insensitive' } },
                  { englishDefinition: { contains: keyword, mode: 'insensitive' } },
                ]
              : undefined,
          };
          [rows, total] = await Promise.all([
            tx.vocabulary.findMany({
              where,
              include: vocabularyTopics,
              skip,
              take: size,
              orderBy: [{ word: 'asc' }, { id: 'asc' }],
            }),
            tx.vocabulary.count({ where }),
          ]);
        } else {
          const where: Prisma.GrammarLessonWhereInput = {
            deletedAt: admin && query.status === 'ARCHIVED' ? undefined : null,
            status: admin ? (query.status ?? { not: 'ARCHIVED' }) : 'PUBLISHED',
            category: query.category,
            lessonTitle: keyword ? { contains: keyword, mode: 'insensitive' } : undefined,
          };
          [rows, total] = await Promise.all([
            tx.grammarLesson.findMany({
              where,
              skip,
              take: size,
              orderBy: [{ lessonTitle: 'asc' }, { id: 'asc' }],
            }),
            tx.grammarLesson.count({ where }),
          ]);
        }
        return {
          items: await Promise.all(
            rows.map((row) => this.present(kind, row, tx, admin ? undefined : query.topicId)),
          ),
          total,
          page,
          size,
          totalPages: Math.ceil(total / size),
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }
  async get(kind: ContentKind, id: string, admin = false, tx: Tx = this.db) {
    const row =
      kind === 'topics'
        ? await tx.vocabularyTopic.findUnique({ where: { id } })
        : kind === 'vocabularies'
          ? await tx.vocabulary.findUnique({ where: { id }, include: vocabularyTopics })
          : await tx.grammarLesson.findUnique({ where: { id } });
    if (
      !row ||
      (!admin &&
        (row.deletedAt ||
          (kind === 'lessons' && (row as GrammarLesson).status !== 'PUBLISHED') ||
          ('memberships' in row && !row.memberships.length)))
    )
      fail(404, 'CONTENT_NOT_FOUND');
    return row;
  }
  async create(kind: ContentKind, input: ContentInput, actor: string, key: string, cid: string) {
    validateContent(input);
    try {
      return await this.db.$transaction(async (tx) => {
        await contentLock(tx);
        return idempotent(tx, actor, `${kind}:create`, key, input, async () => {
          let row: ContentRow;
          if (kind === 'topics')
            row = await tx.vocabularyTopic.create({ data: { name: input.topicName! } });
          else if (kind === 'vocabularies') {
            const { topicId } = input;
            if (!topicId) fail(400, 'VALIDATION_ERROR');
            await this.get('topics', topicId, false, tx);
            const data = vocabularyCreateData(topicId, input);
            await this.assertAvailableWordKeys(tx, [topicId], [data.wordKey]);
            row = await tx.vocabulary.create({ data, include: vocabularyTopics });
          } else
            row = await tx.grammarLesson.create({
              data: {
                lessonTitle: input.lessonTitle!,
                category: input.category!,
                contentMarkdown: input.contentMarkdown!,
                status: input.status!,
                slug: requireSlug(input.lessonTitle!),
                legacyLevel: 'P3',
              },
            });
          const result = await this.present(kind, row, tx);
          await contentAudit(tx, actor, row.id, `${kind.toUpperCase()}_CREATED`, null, result, cid);
          return result;
        });
      });
    } catch (error) {
      if ((error as { code?: string }).code === 'P2002') fail(409, 'DUPLICATE_CONTENT');
      throw error;
    }
  }
  async createVocabularyBulk(input: VocabularyBulkInput, actor: string, key: string, cid: string) {
    for (const item of input.items) validateContent(item);
    try {
      return await this.db.$transaction(async (tx) => {
        await contentLock(tx);
        return idempotent(tx, actor, 'vocabularies:create-bulk', key, input, async () => {
          const { topicId } = input;
          const topic = (await this.get('topics', topicId, false, tx)) as VocabularyTopic;
          const data = input.items.map((item) => vocabularyCreateData(topicId, item));
          if (input.rejectExistingWords) {
            const wordKeys = data.map(({ wordKey }) => wordKey);
            const seen = await this.existingVocabularyWords(tx, wordKeys);
            const duplicates = new Set<string>();
            for (const key of wordKeys) {
              if (seen.has(key)) duplicates.add(key);
              seen.add(key);
            }
            if (duplicates.size)
              fail(409, 'DUPLICATE_VOCABULARY_WORD', { duplicateWords: [...duplicates] });
          }
          await this.assertAvailableWordKeys(
            tx,
            [topicId],
            data.map(({ wordKey }) => wordKey),
          );
          const rows = await tx.vocabulary.createManyAndReturn({ data });
          const rowsByWord = new Map(rows.map((row) => [row.wordKey, row]));
          const items = [];
          for (const { wordKey } of data) {
            const row = rowsByWord.get(wordKey)!;
            const result = await this.present(
              'vocabularies',
              { ...row, memberships: [{ topic }] },
              tx,
            );
            await contentAudit(tx, actor, row.id, 'VOCABULARIES_CREATED', null, result, cid);
            items.push(result);
          }
          return { items };
        });
      });
    } catch (error) {
      if ((error as { code?: string }).code === 'P2002') fail(409, 'DUPLICATE_CONTENT');
      throw error;
    }
  }
  async findDuplicateVocabulary(words: string[]) {
    const keys = words.map(normalized);
    if (keys.includes('')) fail(400, 'EMPTY_CONTENT');
    return { duplicateWords: [...(await this.existingVocabularyWords(this.db, keys))] };
  }
  private async existingVocabularyWords(tx: Tx, wordKeys: string[]) {
    const rows = await tx.vocabulary.findMany({
      where: {
        wordKey: { in: [...new Set(wordKeys)] },
        deletedAt: null,
        OR: [
          { memberships: { none: {} } },
          { memberships: { some: { topic: { deletedAt: null } } } },
        ],
      },
      select: { wordKey: true },
    });
    return new Set(rows.map(({ wordKey }) => wordKey));
  }
  async importVocabulary(input: VocabularyImportInput, actor: string, key: string, cid: string) {
    const wordCount = validateVocabularyImport(input);
    try {
      return await this.db.$transaction(
        async (tx) => {
          await contentLock(tx);
          return idempotent(tx, actor, 'vocabularies:import', key, input, async () => {
            let createdCount = 0;
            let updatedCount = 0;
            const duplicateWords: string[] = [];
            const seen = input.skipExistingWords
              ? await this.existingVocabularyWords(
                  tx,
                  input.lists.flatMap(({ words }) => words.map(({ word }) => normalized(word))),
                )
              : undefined;
            for (const list of input.lists) {
              let words = list.words;
              if (seen) {
                words = words.filter(({ word }) => {
                  const key = normalized(word);
                  if (seen.has(key)) {
                    duplicateWords.push(word);
                    return false;
                  }
                  seen.add(key);
                  return true;
                });
                if (!words.length) continue;
              }
              const topicId = await this.importTopic(tx, input.source, list.name, actor, cid);
              const { created, updated } = await this.importWords(tx, topicId, words, actor, cid);
              createdCount += created;
              updatedCount += updated;
            }
            return {
              listCount: input.lists.length,
              wordCount,
              createdCount,
              updatedCount,
              unchangedCount: wordCount - createdCount - updatedCount - duplicateWords.length,
              ...(seen ? { duplicateWords } : {}),
            };
          });
        },
        { timeout: 25_000 },
      );
    } catch (error) {
      if ((error as { code?: string }).code === 'P2002') fail(409, 'DUPLICATE_CONTENT');
      throw error;
    }
  }
  private async importTopic(tx: Tx, source: string, listName: string, actor: string, cid: string) {
    const name = listName.trim();
    const identity = { importSource: source, importListKey: normalized(name) };
    const existing = await tx.vocabularyTopic.findUnique({
      where: { importSource_importListKey: identity },
    });
    if (existing && existing.name === name && !existing.deletedAt) return existing.id;

    const before = existing ? await this.present('topics', existing, tx) : null;
    const topic = existing
      ? await tx.vocabularyTopic.update({
          where: { id: existing.id },
          data: { name, deletedAt: null },
        })
      : await tx.vocabularyTopic.create({ data: { name, ...identity } });
    await contentAudit(
      tx,
      actor,
      topic.id,
      existing ? 'TOPICS_UPDATED' : 'TOPICS_CREATED',
      before,
      await this.present('topics', topic, tx),
      cid,
    );
    return topic.id;
  }
  private async importWords(
    tx: Tx,
    topicId: string,
    words: VocabularyCreateItem[],
    actor: string,
    cid: string,
  ) {
    const imported = words.map((word) => vocabularyCreateData(topicId, word));
    const existing = await tx.vocabulary.findMany({
      where: {
        memberships: { some: { topicId } },
        wordKey: { in: imported.map((word) => word.wordKey) },
      },
      include: vocabularyTopics,
      orderBy: [{ deletedAt: { sort: 'desc', nulls: 'first' } }, { id: 'asc' }],
    });
    const byWord = new Map<string, VocabularyWithTopics>();
    for (const row of existing) {
      if (!byWord.has(row.wordKey)) byWord.set(row.wordKey, row);
    }

    const pending = [];
    const audits: Prisma.ContentAuditCreateManyInput[] = [];
    for (const { topicId: linkedTopic, ...data } of imported) {
      const row = byWord.get(data.wordKey);
      if (!row) {
        pending.push({ topicId: linkedTopic, ...data });
        continue;
      }
      const unchanged = Object.entries(data).every(
        ([field, value]) => value === undefined || row[field as keyof typeof data] === value,
      );
      if (unchanged && !row.deletedAt) continue;

      if (row.deletedAt) {
        await this.assertAvailableWordKeys(
          tx,
          row.memberships?.map(({ topic }) => topic.id) ?? [linkedTopic],
          [data.wordKey],
          [row.id],
        );
      }
      const updated = await tx.vocabulary.update({
        where: { id: row.id },
        include: vocabularyTopics,
        data: {
          ...data,
          // Archived vocabulary media may already have been removed by the cleanup worker.
          ...(row.deletedAt
            ? {
                deletedAt: null,
                audioKey: null,
                imageKey: null,
                ...(row.memberships?.some(({ topic }) => topic.id === row.topicId)
                  ? {}
                  : { topicId: linkedTopic }),
              }
            : {}),
        },
      });
      audits.push(
        contentAuditData(
          actor,
          row.id,
          'VOCABULARIES_UPDATED',
          await this.present('vocabularies', row, tx),
          await this.present('vocabularies', updated, tx),
          cid,
        ),
      );
    }
    const updated = audits.length;
    const created = pending.length
      ? await tx.vocabulary.createManyAndReturn({ data: pending })
      : [];
    for (const row of created) {
      audits.push(
        contentAuditData(
          actor,
          row.id,
          'VOCABULARIES_CREATED',
          null,
          await this.present('vocabularies', row, tx),
          cid,
        ),
      );
    }
    if (audits.length) await tx.contentAudit.createMany({ data: audits });
    return { created: created.length, updated };
  }
  async patch(kind: ContentKind, id: string, input: ContentInput, actor: string, cid: string) {
    validateContent(input);
    try {
      return await this.db.$transaction(async (tx) => {
        await contentLock(tx);
        const before = await this.get(kind, id, true, tx);
        if (before.deletedAt) fail(409, 'CONTENT_ARCHIVED');
        let row: ContentRow;
        if (kind === 'topics')
          row = await tx.vocabularyTopic.update({ where: { id }, data: { name: input.topicName } });
        else if (kind === 'vocabularies') {
          const { topicId, expectedTopicId } = input;
          const current = before as VocabularyWithTopics;
          const currentTopicId = current.topicId;
          const currentTopics = (current.memberships ?? []).map(({ topic }) => topic.id);
          if (expectedTopicId !== undefined && currentTopicId !== expectedTopicId) {
            if (currentTopicId === topicId && Object.keys(input).length === 2)
              return this.present(kind, before, tx);
            fail(409, 'VOCABULARY_TOPIC_CHANGED');
          }
          if (topicId) await this.get('topics', topicId, false, tx);
          const wordKey = input.word === undefined ? current.wordKey : normalized(input.word);
          const retainedTopics = currentTopics.filter(
            (linkedTopic) => topicId === undefined || linkedTopic !== currentTopicId,
          );
          if (topicId) retainedTopics.push(topicId);
          if (
            wordKey !== current.wordKey ||
            (topicId !== undefined && topicId !== currentTopicId)
          ) {
            await this.assertAvailableWordKeys(tx, retainedTopics, [wordKey], [id]);
          }
          row = await tx.vocabulary.update({
            where: { id },
            include: vocabularyTopics,
            data: {
              topicId: topicId === null ? (retainedTopics[0] ?? null) : topicId,
              word: input.word,
              wordKey: input.word === undefined ? undefined : wordKey,
              phonetic: input.phonetic,
              partOfSpeech: input.partOfSpeech,
              definition: input.definition,
              englishDefinition: input.englishDefinition,
              definitionKey:
                input.definition === undefined ? undefined : normalized(input.definition),
              example: input.example,
            },
          });
        } else
          row = await tx.grammarLesson.update({
            where: { id },
            data: {
              lessonTitle: input.lessonTitle,
              category: input.category,
              contentMarkdown: input.contentMarkdown,
              status: input.status,
            },
          });
        const result = await this.present(kind, row, tx);
        await contentAudit(
          tx,
          actor,
          id,
          `${kind.toUpperCase()}_UPDATED`,
          await this.present(kind, before, tx),
          result,
          cid,
        );
        return result;
      });
    } catch (error) {
      if ((error as { code?: string }).code === 'P2002') fail(409, 'DUPLICATE_CONTENT');
      throw error;
    }
  }
  async remove(kind: ContentKind, id: string, actor: string, cid: string) {
    return this.db.$transaction(async (tx) => {
      await contentLock(tx);
      const row = await this.get(kind, id, true, tx);
      if (row.deletedAt) return { success: true };
      const before = await this.present(kind, row, tx);
      if (kind === 'topics') {
        if (
          await tx.vocabularyTopicMembership.count({
            where: { topicId: id, vocabulary: { deletedAt: null } },
          })
        )
          fail(409, 'TOPIC_NOT_EMPTY');
        await tx.vocabularyTopic.update({ where: { id }, data: { deletedAt: new Date() } });
      } else if (kind === 'vocabularies') {
        await tx.vocabulary.update({ where: { id }, data: { deletedAt: new Date() } });
        for (const objectKey of [(row as Vocabulary).audioKey, (row as Vocabulary).imageKey])
          if (objectKey) await this.media.garbage(tx, objectKey);
      } else
        await tx.grammarLesson.update({
          where: { id },
          data: { status: 'ARCHIVED', deletedAt: new Date() },
        });
      await contentAudit(
        tx,
        actor,
        id,
        `${kind.toUpperCase()}_DELETED`,
        before,
        { deleted: true },
        cid,
      );
      return { success: true };
    });
  }
  async assignTopicVocabulary(
    topicId: string,
    vocabularyIds: string[],
    actor: string,
    cid: string,
  ) {
    const ids = [...new Set(vocabularyIds)];
    try {
      return await this.db.$transaction(
        async (tx) => {
          await contentLock(tx);
          await this.get('topics', topicId, false, tx);
          const words = await tx.vocabulary.findMany({
            where: { id: { in: ids }, deletedAt: null },
            include: vocabularyTopics,
          });
          if (words.length !== ids.length) fail(404, 'CONTENT_NOT_FOUND');

          const additions = words.filter(
            (word) => !word.memberships.some(({ topic }) => topic.id === topicId),
          );
          const newIds = additions.map(({ id }) => id);
          await this.assertAvailableWordKeys(
            tx,
            [topicId],
            additions.map(({ wordKey }) => wordKey),
            newIds,
          );
          if (additions.length) {
            const updatedAt = new Date();
            const unassigned = additions
              .filter(({ topicId }) => topicId === null)
              .map(({ id }) => id);
            await tx.vocabularyTopicMembership.createMany({
              data: newIds.map((vocabularyId) => ({ vocabularyId, topicId })),
            });
            await tx.vocabulary.updateMany({
              where: { id: { in: newIds } },
              data: { updatedAt },
            });
            if (unassigned.length) {
              await tx.vocabulary.updateMany({
                where: { id: { in: unassigned } },
                data: { topicId, updatedAt },
              });
            }
            await this.auditVocabularyMembershipChanges(tx, additions, actor, cid);
          }
          return { success: true, assignedCount: words.length };
        },
        { timeout: 25_000 },
      );
    } catch (error) {
      if ((error as { code?: string }).code === 'P2002') fail(409, 'DUPLICATE_CONTENT');
      throw error;
    }
  }
  async detachTopicVocabulary(topicId: string, actor: string, cid: string, vocabularyId?: string) {
    return this.db.$transaction(
      async (tx) => {
        await contentLock(tx);
        await this.get('topics', topicId, false, tx);
        const words = await tx.vocabulary.findMany({
          where: { id: vocabularyId, deletedAt: null, memberships: { some: { topicId } } },
          include: vocabularyTopics,
        });
        if (!words.length) return { success: true, deletedCount: 0 };

        await tx.vocabularyTopicMembership.deleteMany({
          where: { topicId, vocabularyId: { in: words.map(({ id }) => id) } },
        });
        const replacements = new Map<string | null | undefined, string[]>();
        for (const word of words) {
          const nextTopicId =
            word.topicId === topicId
              ? (word.memberships.find(({ topic }) => topic.id !== topicId)?.topic.id ?? null)
              : undefined;
          const group = replacements.get(nextTopicId) ?? [];
          group.push(word.id);
          replacements.set(nextTopicId, group);
        }
        const updatedAt = new Date();
        for (const [nextTopicId, ids] of replacements) {
          await tx.vocabulary.updateMany({
            where: { id: { in: ids } },
            data: { topicId: nextTopicId, updatedAt },
          });
        }
        await this.auditVocabularyMembershipChanges(tx, words, actor, cid);
        return { success: true, deletedCount: words.length };
      },
      { timeout: 25_000 },
    );
  }
  private async assertAvailableWordKeys(
    tx: Tx,
    topicIds: string[],
    wordKeys: string[],
    excludeIds: string[] = [],
  ) {
    if (!topicIds.length || !wordKeys.length) return;
    if (new Set(wordKeys).size !== wordKeys.length) fail(409, 'DUPLICATE_CONTENT');
    const conflict = await tx.vocabulary.findFirst({
      where: {
        id: { notIn: excludeIds },
        deletedAt: null,
        wordKey: { in: wordKeys },
        memberships: { some: { topicId: { in: topicIds } } },
      },
      select: { id: true },
    });
    if (conflict) fail(409, 'DUPLICATE_CONTENT');
  }
  private async auditVocabularyMembershipChanges(
    tx: Tx,
    words: VocabularyWithTopics[],
    actor: string,
    cid: string,
  ) {
    const ids = words.map(({ id }) => id);
    const updated = await tx.vocabulary.findMany({
      where: { id: { in: ids } },
      include: vocabularyTopics,
    });
    const byId = new Map(updated.map((word) => [word.id, word]));
    const audits = await Promise.all(
      words.map(async (word) =>
        contentAuditData(
          actor,
          word.id,
          'VOCABULARIES_UPDATED',
          await this.present('vocabularies', word, tx),
          await this.present('vocabularies', byId.get(word.id)!, tx),
          cid,
        ),
      ),
    );
    await tx.contentAudit.createMany({ data: audits });
  }
}
function vocabularyCreateData(topicId: string, input: Partial<VocabularyCreateItem>) {
  return {
    topicId,
    word: input.word!,
    wordKey: normalized(input.word!),
    phonetic: input.phonetic,
    partOfSpeech: input.partOfSpeech,
    definition: input.definition!,
    englishDefinition: input.englishDefinition,
    definitionKey: normalized(input.definition!),
    example: input.example,
  };
}
function validateContent(input: ContentInput) {
  for (const key of [
    'topicName',
    'word',
    'definition',
    'partOfSpeech',
    'englishDefinition',
    'lessonTitle',
    'category',
    'contentMarkdown',
  ] as const)
    if (typeof input[key] === 'string' && !input[key].trim()) fail(400, 'EMPTY_CONTENT');
}
function validateVocabularyImport(input: VocabularyImportInput) {
  const wordCount = input.lists.reduce((count, list) => count + list.words.length, 0);
  if (wordCount > 5000) fail(400, 'IMPORT_LIMIT_EXCEEDED');

  const lists = new Set<string>();
  for (const { name, words } of input.lists) {
    const listKey = normalized(name);
    if (!listKey) fail(400, 'EMPTY_CONTENT');
    if (lists.has(listKey)) fail(409, 'DUPLICATE_IMPORT_LIST');
    lists.add(listKey);

    const wordKeys = new Set<string>();
    for (const word of words) {
      validateContent(word);
      const key = normalized(word.word);
      if (!input.skipExistingWords && wordKeys.has(key)) fail(409, 'DUPLICATE_IMPORT_WORD');
      wordKeys.add(key);
    }
  }
  return wordCount;
}
function requireSlug(title: string) {
  return (
    title
      .normalize('NFKD')
      .replace(/[^a-zA-Z0-9]+/g, '-')
      .toLowerCase()
      .slice(0, 100) +
    '-' +
    randomUUID()
  );
}

import { GatewayError, gateway } from '../../../../web/src/lib/integration/client';
import {
  MAX_VOCABULARY_IMPORT_BYTES,
  vocabularyDuplicateCheckPath,
  vocabularyWorkbookImportPath,
} from '../../../../web/src/lib/integration/cms-access';
import {
  ContractError,
  count,
  id,
  list,
  matchingId,
  mediaUrl,
  optionalText,
  page,
  record,
  segment,
  text,
} from '../../../../web/src/lib/integration/contracts';
import { query } from '../../../../web/src/lib/integration/query';
import type { BankGroup, BankQuestion, QuestionInput } from '../questions/content-types';
export type { QuestionInput } from '../questions/content-types';

export type ContentKind = 'topics' | 'vocabulary' | 'lessons';
export type VocabularyInput = {
  word: string;
  phonetic: string;
  definition: string;
  example: string;
  englishDefinition: string;
  partOfSpeech: string;
};
export type VocabularyTopic = { topicId: string; topicName?: string };
type VocabularyImportWord = Pick<VocabularyInput, 'word' | 'definition'> & {
  [K in Exclude<keyof VocabularyInput, 'word' | 'definition'>]?: string | null;
};
export type VocabularyImportRequest = {
  source: string;
  lists: { name: string; words: VocabularyImportWord[] }[];
};

export const MAX_VOCABULARY_BATCH_SIZE = 50;
export const MAX_TOPIC_VOCABULARY_ASSIGNMENT_SIZE = 100;
const MAX_VOCABULARY_DUPLICATE_CHECK_SIZE = 500;

export const vocabularyWordKey = (word: string) => word.normalize('NFC').trim().toLowerCase();

export function getVocabularyLookupFailure(error: unknown): string {
  if (error instanceof GatewayError) {
    switch (error.status) {
      case 400:
      case 422:
        return 'Dữ liệu từ vựng không hợp lệ. Vui lòng kiểm tra nội dung và độ dài của từ.';
      case 401:
      case 403:
      case 429:
        return error.message;
      case 404:
        return 'Máy chủ chưa hỗ trợ kiểm tra từ trùng. Dữ liệu nhập được giữ lại.';
    }
  }
  return 'Chưa thể kiểm tra từ trùng trong Kho từ vựng. Vui lòng thử lại.';
}

export function getDuplicateVocabularyWords(error: unknown): string[] | undefined {
  if (!(error instanceof GatewayError) || error.status !== 409) return;
  const payload = error.details as {
    details?: { code?: string; duplicateWords?: unknown };
  } | null;
  const details = payload?.details;
  if (
    details?.code === 'DUPLICATE_VOCABULARY_WORD' &&
    Array.isArray(details.duplicateWords) &&
    details.duplicateWords.every((word) => typeof word === 'string')
  )
    return details.duplicateWords;
}

export const optionalVocabularyFields: readonly string[] = [
  'phonetic',
  'example',
  'englishDefinition',
  'partOfSpeech',
];
const paths = { topics: 'vocabulary-topics', vocabulary: 'vocabularies', lessons: 'lessons' };
const defaultLessonCategory = 'Ngữ pháp';
const fields = {
  topics: ['topicName'],
  vocabulary: [
    'topicId',
    'word',
    'phonetic',
    'definition',
    'example',
    'englishDefinition',
    'partOfSpeech',
  ],
  lessons: ['lessonTitle', 'category', 'contentMarkdown', 'status'],
};

function parseVocabularyTopics(value: Record<string, unknown>): VocabularyTopic[] {
  const primaryId = optionalText(value.topicId);
  const primaryName = optionalText(value.topicName) ?? undefined;
  const topics =
    value.topics == null
      ? []
      : list(value.topics, (entry) => {
          const topic = record(entry);
          return {
            topicId: id(topic.topicId),
            topicName: optionalText(topic.topicName) ?? undefined,
          };
        });
  const names = new Map(topics.map(({ topicId, topicName }) => [topicId, topicName]));
  if (primaryId && primaryName && !names.has(primaryId)) names.set(primaryId, primaryName);
  const ids =
    value.topicIds == null
      ? [...(primaryId ? [primaryId] : []), ...topics.map(({ topicId }) => topicId)]
      : list(value.topicIds, id);
  return [...new Set(ids)].map((topicId) => ({ topicId, topicName: names.get(topicId) }));
}

export function parseContent(kind: ContentKind, value: unknown) {
  const r = record(value);
  return {
    id: id(r[kind === 'topics' ? 'topicId' : kind === 'vocabulary' ? 'vocabularyId' : 'lessonId']),
    title: text(
      r[kind === 'topics' ? 'topicName' : kind === 'vocabulary' ? 'word' : 'lessonTitle'],
    ),
    deleted: r.deletedAt != null,
    vocabularyCount:
      kind === 'topics' && r.vocabularyCount != null ? count(r.vocabularyCount) : null,
    topicName: kind === 'vocabulary' ? optionalText(r.topicName) : undefined,
    topics: kind === 'vocabulary' ? parseVocabularyTopics(r) : [],
    audioUrl: kind === 'vocabulary' ? mediaUrl(r.audioUrl) : null,
    imageUrl: kind === 'vocabulary' ? mediaUrl(r.imageUrl) : null,
    fields: Object.fromEntries(fields[kind].map((key) => [key, optionalText(r[key]) ?? ''])),
  };
}

export const contentApi = {
  list: (kind: ContentKind, params: URLSearchParams, signal?: AbortSignal) =>
    gateway(
      `learning/admin/${paths[kind]}?${query(kind === 'lessons' ? 'adminLessons' : kind === 'topics' ? 'topics' : 'adminWords', params)}`,
      { signal },
    ).then((v) => page(v, (x) => parseContent(kind, x))),
  read: (kind: ContentKind, itemId: string, signal?: AbortSignal) =>
    gateway(`learning/admin/${paths[kind]}/${segment(itemId)}`, { signal }).then((v) =>
      matchingId(parseContent(kind, v), itemId),
    ),
  async save(kind: ContentKind, input: Record<string, string>, key: string, itemId?: string) {
    if (kind === 'vocabulary' && !itemId && !input.topicId?.trim()) {
      throw new Error('Vui lòng chọn chủ đề.');
    }
    const body = Object.fromEntries(
      fields[kind]
        .filter((field) => kind !== 'lessons' || field !== 'category')
        .map((k) => [
          k,
          kind === 'vocabulary' && optionalVocabularyFields.includes(k)
            ? input[k]?.trim() || null
            : input[k]?.trim(),
        ]),
    );
    if (kind === 'lessons' && !itemId) body.category = defaultLessonCategory;
    if (kind === 'vocabulary' && itemId && !body.topicId) delete body.topicId;
    const r = parseContent(
      kind,
      await gateway(`learning/admin/${paths[kind]}${itemId ? '/' + segment(itemId) : ''}`, {
        method: itemId ? 'PATCH' : 'POST',
        body,
        idempotencyKey: itemId ? undefined : key,
      }),
    );
    return itemId ? matchingId(r, itemId) : r;
  },
  async createVocabularyBatch(topicId: string, rows: VocabularyInput[], key: string) {
    if (!topicId.trim()) throw new Error('Vui lòng chọn chủ đề.');
    const body = {
      topicId,
      rejectExistingWords: true,
      items: rows.map(
        ({ word, phonetic, definition, example, englishDefinition, partOfSpeech }) => ({
          word,
          phonetic: phonetic || null,
          definition,
          example: example || null,
          englishDefinition: englishDefinition || null,
          partOfSpeech: partOfSpeech || null,
        }),
      ),
    };
    if (new TextEncoder().encode(JSON.stringify(body)).byteLength > 1_048_576) {
      throw new Error('Dữ liệu quá lớn. Vui lòng chia từ vựng thành nhiều lượt lưu.');
    }
    const result = record(
      await gateway(`learning/admin/${paths.vocabulary}/bulk`, {
        method: 'POST',
        body,
        idempotencyKey: key,
      }),
    );
    const items = list(result.items, (item) => parseContent('vocabulary', item));
    const requestedWords = new Set(rows.map(({ word }) => vocabularyWordKey(word)));
    const savedWords = new Set(items.map((item) => vocabularyWordKey(item.title)));
    if (
      items.length !== rows.length ||
      new Set(items.map((item) => item.id)).size !== items.length ||
      savedWords.size !== rows.length ||
      items.some(
        (item) =>
          item.fields.topicId !== topicId ||
          item.deleted ||
          !requestedWords.has(vocabularyWordKey(item.title)),
      )
    ) {
      throw new ContractError('items');
    }
    return items;
  },
  async findExistingVocabularyWords(words: string[], signal?: AbortSignal) {
    const checks: Promise<string[]>[] = [];
    for (let i = 0; i < words.length; i += MAX_VOCABULARY_DUPLICATE_CHECK_SIZE) {
      const chunk = words.slice(i, i + MAX_VOCABULARY_DUPLICATE_CHECK_SIZE);
      checks.push(
        gateway(vocabularyDuplicateCheckPath, {
          method: 'POST',
          body: { words: chunk },
          signal,
        }).then((result) => {
          const requested = new Set(chunk.map(vocabularyWordKey));
          const duplicates = list(record(result).duplicateWords, text);
          if (duplicates.some((word) => !requested.has(word))) {
            throw new ContractError('duplicateWords');
          }
          return duplicates;
        }),
      );
    }
    return [...new Set((await Promise.all(checks)).flat())];
  },
  async importVocabulary(body: VocabularyImportRequest, key: string) {
    const request = { ...body, skipExistingWords: true };
    if (
      new TextEncoder().encode(JSON.stringify(request)).byteLength > MAX_VOCABULARY_IMPORT_BYTES
    ) {
      throw new Error('Dữ liệu trong file Excel vượt quá giới hạn 4 MB sau khi đọc.');
    }
    const result = record(
      await gateway(vocabularyWorkbookImportPath, {
        method: 'POST',
        body: request,
        idempotencyKey: key,
        timeoutMs: 40_000,
      }),
    );
    const summary = {
      listCount: count(result.listCount),
      wordCount: count(result.wordCount),
      createdCount: count(result.createdCount),
      updatedCount: count(result.updatedCount),
      unchangedCount: count(result.unchangedCount),
      duplicateWords: list(result.duplicateWords, text),
    };
    if (
      summary.listCount !== body.lists.length ||
      summary.wordCount !== body.lists.reduce((total, list) => total + list.words.length, 0) ||
      summary.wordCount !==
        summary.createdCount +
          summary.updatedCount +
          summary.unchangedCount +
          summary.duplicateWords.length
    ) {
      throw new ContractError('vocabulary import summary');
    }
    return summary;
  },
  async remove(kind: ContentKind, itemId: string) {
    if (
      record(
        await gateway(`learning/admin/${paths[kind]}/${segment(itemId)}`, { method: 'DELETE' }),
      ).success !== true
    )
      throw new ContractError('delete');
  },
  async assignTopicVocabularies(topicId: string, itemIds: string[]) {
    const vocabularyIds = [...new Set(itemIds)];
    if (!vocabularyIds.length || vocabularyIds.length > MAX_TOPIC_VOCABULARY_ASSIGNMENT_SIZE) {
      throw new ContractError('vocabularyIds');
    }
    const result = record(
      await gateway(`learning/admin/${paths.topics}/${segment(topicId)}/${paths.vocabulary}`, {
        method: 'POST',
        body: { vocabularyIds },
      }),
    );
    if (result.success !== true || count(result.assignedCount) !== vocabularyIds.length) {
      throw new ContractError('assignedCount');
    }
  },
  async removeTopicVocabulary(topicId: string, itemId?: string) {
    const collection = `learning/admin/${paths.topics}/${segment(topicId)}/${paths.vocabulary}`;
    const result = record(
      await gateway(itemId ? `${collection}/${segment(itemId)}` : collection, {
        method: 'DELETE',
        timeoutMs: 40_000,
      }),
    );
    if (result.success !== true) throw new ContractError('detach');
    const deletedCount = count(result.deletedCount);
    if (itemId && deletedCount > 1) throw new ContractError('deletedCount');
    return deletedCount;
  },
};
export const emptyQuestion = (part = 5): QuestionInput => ({
  part,
  type: 'SINGLE_CHOICE',
  questionText: '',
  difficulty: 'MEDIUM',
  correctOption: 'A',
  explanation: null,
  transcript: null,
  groupId: null,
  positionInGroup: null,
  options: ['A', 'B', 'C', 'D']
    .slice(0, part === 2 ? 3 : 4)
    .map((optionCode) => ({ optionCode, optionText: '' })),
  tags: [],
});
export function parseBankQuestion(value: unknown) {
  const r = record(value);
  return {
    reused: r.reused === true,
    isComplete: r.isComplete === true,
    id: id(r.questionId),
    audioUrl: mediaUrl(r.audioUrl),
    imageUrl: mediaUrl(r.imageUrl),
    input: {
      part: count(r.part),
      type: text(r.type),
      questionText: optionalText(r.questionText) ?? '',
      difficulty: text(r.difficulty),
      correctOption: text(r.correctOption),
      explanation: optionalText(r.explanation),
      transcript: optionalText(r.transcript),
      groupId: optionalText(r.groupId),
      positionInGroup: r.positionInGroup == null ? null : count(r.positionInGroup),
      options: list(r.options, (v) => {
        const o = record(v);
        return { optionCode: text(o.optionCode), optionText: text(o.optionText) };
      }),
      tags: list(r.tags, (v) => text(v)),
    } satisfies QuestionInput,
  } satisfies BankQuestion & { reused: boolean; isComplete: boolean };
}
export function parseGroup(value: unknown) {
  const r = record(value);
  return {
    reused: r.reused === true,
    id: id(r.groupId),
    audioUrl: mediaUrl(r.audioUrl),
    part: count(r.part),
    type: text(r.type),
    instruction: optionalText(r.instruction) ?? '',
    passageText: optionalText(r.passageText) ?? '',
    transcript: optionalText(r.transcript) ?? '',
    assets: list(r.assets ?? [], (value) => {
      const a = record(value);
      return {
        kind: text(a.kind),
        url: mediaUrl(a.publicUrl),
        storageKey: optionalText(a.storageKey),
        content: optionalText(a.content),
        orderNo: count(a.orderNo),
      };
    }),
    questionIds: list(r.questionIds, (v) => id(v)),
    audioKey: optionalText(r.audioKey),
    isComplete: r.isComplete === true,
  } satisfies BankGroup & { reused: boolean };
}
export const bankApi = {
  questionBatch: (ids: string[], signal?: AbortSignal) =>
    gateway(`questions/details?${new URLSearchParams({ ids: ids.join(',') })}`, { signal }).then(
      (v) => list(record(v).items, parseBankQuestion),
    ),
  groupBatch: (ids: string[], signal?: AbortSignal) =>
    gateway(`question-groups/details?${new URLSearchParams({ ids: ids.join(',') })}`, {
      signal,
    }).then((v) => list(record(v).items, parseGroup)),
  question: (itemId: string, signal?: AbortSignal) =>
    gateway(`questions/${segment(itemId)}`, { signal }).then((v) =>
      matchingId(parseBankQuestion(v), itemId),
    ),
  async saveQuestion(body: QuestionInput, itemId?: string) {
    const q = parseBankQuestion(
      await gateway(`questions${itemId ? '/' + segment(itemId) : ''}`, {
        method: itemId ? 'PATCH' : 'POST',
        body: { ...body, tags: body.tags.map((v) => v.trim()).filter(Boolean) },
      }),
    );
    return itemId ? matchingId(q, itemId) : q;
  },
  groups: (params: URLSearchParams, signal?: AbortSignal) =>
    gateway(`question-groups?${query('groups', params)}`, { signal }).then((v) =>
      page(v, parseGroup),
    ),
  group: (itemId: string, signal?: AbortSignal) =>
    gateway(`question-groups/${segment(itemId)}`, { signal }).then((v) =>
      matchingId(parseGroup(v), itemId),
    ),
  async updatePassage(groupId: string, passageText: string) {
    const updated = await gateway(`question-groups/${segment(groupId)}`, {
      method: 'PATCH',
      body: { passageText },
    });
    return matchingId(parseGroup(updated), groupId);
  },
  async updateConversation(groupId: string, body: { audioKey?: string; transcript?: string }) {
    const updated = await gateway(`question-groups/${segment(groupId)}`, { method: 'PATCH', body });
    return matchingId(parseGroup(updated), groupId);
  },
  async saveGroup(
    input: {
      part: number;
      type: string;
      instruction: string;
      passageText: string;
      transcript: string;
      assets?: {
        kind: string;
        storageKey: string | null;
        content: string | null;
        orderNo: number;
      }[];
      questionOrder?: string[];
    },
    questions: QuestionInput[],
    itemId?: string,
  ) {
    const g = parseGroup(
      await gateway(`question-groups${itemId ? '/' + segment(itemId) : ''}`, {
        method: itemId ? 'PATCH' : 'POST',
        body: {
          ...input,
          ...(input.assets
            ? {
                assets: input.assets.map(({ kind, storageKey, content, orderNo }) => ({
                  kind,
                  storageKey,
                  content,
                  orderNo,
                })),
              }
            : {}),
          ...(itemId
            ? {}
            : {
                questions: questions.map((q, index) => ({
                  ...q,
                  tags: [...new Set(q.tags.map((tag) => tag.trim()).filter(Boolean))],
                  part: input.part,
                  positionInGroup: index + 1,
                  groupId: undefined,
                })),
              }),
        },
      }),
    );
    return itemId ? matchingId(g, itemId) : g;
  },
  async removeGroup(itemId: string) {
    if (
      record(await gateway(`question-groups/${segment(itemId)}`, { method: 'DELETE' })).success !==
      true
    )
      throw new ContractError('delete');
  },
};

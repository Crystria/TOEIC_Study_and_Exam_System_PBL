import { gateway } from './client';
import {
  boolean,
  ContractError,
  count,
  id,
  list,
  matchingId,
  page,
  parseTopic,
  parseWord,
  record,
  segment,
  text,
} from './contracts';
import { query } from './query';

const base = 'learning/student-vocabulary';
const topicPath = (topicId: string) => `${base}/topics/${segment(topicId)}`;
const wordPath = (topicId: string, wordId: string) =>
  `${topicPath(topicId)}/words/${segment(wordId)}`;

function parseStudentTopic(value: unknown) {
  const row = record(value);
  const fields = record(row.progress, 'progress');
  const progress = {
    total: count(fields.total),
    learned: count(fields.learned),
    due: count(fields.due),
    mastered: count(fields.mastered),
  };
  if ([progress.learned, progress.due, progress.mastered].some((number) => number > progress.total))
    throw new ContractError('progress');
  return { ...parseTopic(row), favorite: boolean(row.favorite), progress };
}

function parseStudentWord(value: unknown) {
  const row = record(value);
  const quality = row.quality === null ? null : count(row.quality);
  if (quality !== null && quality > 5) throw new ContractError('quality');
  return {
    ...parseWord(row),
    favorite: boolean(row.favorite),
    viewed: boolean(row.viewed),
    learned: boolean(row.learned),
    quality,
  };
}

function parseRecentTopic(value: unknown) {
  const row = record(value);
  const word = row.lastWord === null ? null : record(row.lastWord, 'lastWord');
  return {
    topicId: id(row.topicId),
    name: text(row.name),
    lastWord: word && { vocabularyId: id(word.vocabularyId), word: text(word.word) },
    resumeUnavailable: row.resumeUnavailable === undefined ? false : boolean(row.resumeUnavailable),
  };
}

async function write(path: string, method: 'PUT' | 'DELETE') {
  const response = await gateway(path, { method });
  if (response !== null) throw new ContractError('studentVocabulary.write');
}

export const studentVocabularyApi = {
  topics: (params = new URLSearchParams(), signal?: AbortSignal) =>
    gateway(`${base}/topics?${query('topics', params)}`, { signal }).then((value) =>
      page(value, parseStudentTopic),
    ),
  topic: (topicId: string, signal?: AbortSignal) =>
    gateway(topicPath(topicId), { signal }).then((value) =>
      matchingId(parseStudentTopic(value), topicId),
    ),
  words: (topicId: string, params = new URLSearchParams(), signal?: AbortSignal) =>
    gateway(`${topicPath(topicId)}/words?${query('studentWords', params)}`, { signal }).then(
      (value) =>
        page(value, (item) => {
          const word = parseStudentWord(item);
          if (word.topicId !== topicId) throw new ContractError('topicId');
          return word;
        }),
    ),
  word: (topicId: string, wordId: string, signal?: AbortSignal) =>
    gateway(wordPath(topicId, wordId), { signal }).then((value) => {
      const word = matchingId(parseStudentWord(value), wordId);
      if (word.topicId !== topicId) throw new ContractError('topicId');
      return word;
    }),
  favoriteTopics: (params = new URLSearchParams(), signal?: AbortSignal) =>
    gateway(`${base}/favorites/topics?${query('topics', params)}`, { signal }).then((value) =>
      page(value, parseStudentTopic),
    ),
  favoriteWords: (params = new URLSearchParams(), signal?: AbortSignal) =>
    gateway(`${base}/favorites/words?${query('topics', params)}`, { signal }).then((value) =>
      page(value, parseStudentWord),
    ),
  recent: (signal?: AbortSignal) =>
    gateway(`${base}/recent`, { signal }).then((value) => ({
      items: list(record(value).items, parseRecentTopic),
    })),
  visit: (topicId: string) => write(`${topicPath(topicId)}/visit`, 'PUT'),
  view: (topicId: string, wordId: string) => write(`${wordPath(topicId, wordId)}/view`, 'PUT'),
  learn: (wordId: string) => write(`${base}/words/${segment(wordId)}/learned`, 'PUT'),
  favoriteTopic: (topicId: string, saved: boolean) =>
    write(`${base}/favorites/topics/${segment(topicId)}`, saved ? 'PUT' : 'DELETE'),
  favoriteWord: (wordId: string, saved: boolean) =>
    write(`${base}/favorites/words/${segment(wordId)}`, saved ? 'PUT' : 'DELETE'),
  hideRecent: (topicId: string) => write(`${base}/recent/${segment(topicId)}`, 'DELETE'),
};

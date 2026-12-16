import type { DemoRole } from './cms-fixtures';
import {
  canManage,
  vocabularyTopicIds,
  type EntityKind,
  type EntityMap,
  type VocabularyRecord,
  type WorkspaceState,
} from './workspace-model';
import { createWorkspaceSeed } from './workspace-seed';
import { validateRecord } from './workspace-validation';

type TestDeletionStorage = Pick<Storage, 'getItem' | 'setItem'>;
const deletedTestKey = (id: string) => `toeic-cms-demo-deleted-test:${id}`;

function freeze<T>(value: T): T {
  if (value && typeof value === 'object') {
    for (const child of Object.values(value)) freeze(child);
    Object.freeze(value);
  }
  return value;
}

function setVocabularyTopics(word: VocabularyRecord, topicIds: string[]) {
  const [topicId = '', ...additionalTopicIds] = topicIds;
  const updated = { ...word, topicId };
  if (additionalTopicIds.length) updated.additionalTopicIds = additionalTopicIds;
  else delete updated.additionalTopicIds;
  return updated;
}

export function createWorkspaceStore(seed: WorkspaceState = createWorkspaceSeed()) {
  let state = freeze(structuredClone(seed));
  let serial = 0;
  const seededTestIds = new Set(seed.tests.map((test) => test.id));
  let testDeletionStorage: TestDeletionStorage | undefined;
  const listeners = new Set<() => void>();
  const publish = (next: WorkspaceState) => {
    state = freeze(next);
    listeners.forEach((fn) => fn());
  };
  return {
    getSnapshot: () => state,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    restoreTestDeletions(storage: TestDeletionStorage) {
      testDeletionStorage = storage;
      let tests: WorkspaceState['tests'];
      try {
        tests = state.tests.filter(
          (test) => !seededTestIds.has(test.id) || storage.getItem(deletedTestKey(test.id)) !== '1',
        );
      } catch {
        return;
      }
      if (tests.length < state.tests.length) publish({ ...state, tests });
    },
    save<K extends EntityKind>(kind: K, input: EntityMap[K], role: DemoRole, members?: string[]) {
      if (!canManage(kind, role)) throw new Error('Thao tác ngoài persona demo hiện tại.');
      const next = structuredClone(state);
      const record = structuredClone(input);
      if (kind === 'users' && (!record.id || !next.users.some((u) => u.id === record.id)))
        throw new Error('Không tạo người dùng trong demo.');
      if (record.id && !next[kind].some((r) => r.id === record.id))
        throw new Error('Bản ghi không còn tồn tại.');
      if (!record.id) record.id = `demo-created-${kind}-${++serial}`;
      if (kind === 'users') {
        const old = next.users.find((u) => u.id === record.id)!;
        const user = record as EntityMap['users'];
        user.fullName = old.fullName;
        user.email = old.email;
      }
      if (kind === 'groups' && members) {
        const group = record as EntityMap['groups'];
        if (
          new Set(members).size !== members.length ||
          members.some((id) => !next.questions.some((q) => q.id === id && q.part === group.part))
        )
          throw new Error('Thành viên nhóm phải tồn tại và cùng Part.');
        next.questions = next.questions.map((q) => ({
          ...q,
          groupId: members.includes(q.id) ? group.id : q.groupId === group.id ? '' : q.groupId,
        }));
      }
      const errors = validateRecord(kind, record, next);
      if (Object.keys(errors).length) throw new Error(Object.values(errors)[0]);
      const items = next[kind] as EntityMap[K][];
      const index = items.findIndex((r) => r.id === record.id);
      let updated = record;
      if (kind === 'vocabulary') {
        const word = record as VocabularyRecord;
        const storedWord = next.vocabulary.find((item) => item.id === word.id);
        const topicIds = vocabularyTopicIds({
          ...word,
          additionalTopicIds: storedWord ? storedWord.additionalTopicIds : word.additionalTopicIds,
        });
        updated = setVocabularyTopics(word, topicIds) as EntityMap[K];
      }
      if (index < 0) items.unshift(updated);
      else items[index] = updated;
      publish(next);
      return record.id;
    },
    createVocabularyBatch(rows: ReadonlyArray<Omit<VocabularyRecord, 'id'>>, role: DemoRole) {
      if (!canManage('vocabulary', role)) throw new Error('Thao tác ngoài persona demo hiện tại.');
      const records = rows.map((row) => {
        const record = { ...row, id: '' };
        const errors = validateRecord('vocabulary', record, state);
        if (Object.keys(errors).length) throw new Error(Object.values(errors)[0]);
        return record;
      });
      for (const record of records) record.id = `demo-created-vocabulary-${++serial}`;
      if (records.length) publish({ ...state, vocabulary: [...records, ...state.vocabulary] });
      return records;
    },
    detachTopicVocabulary(topicId: string, role: DemoRole, wordId?: string) {
      if (!canManage('topics', role)) throw new Error('Thao tác ngoài persona demo hiện tại.');
      if (!state.topics.some((topic) => topic.id === topicId))
        throw new Error('Không tìm thấy chủ đề demo.');
      let count = 0;
      const vocabulary = state.vocabulary.map((word) => {
        if (wordId !== undefined && word.id !== wordId) return word;
        const topicIds = vocabularyTopicIds(word);
        if (!topicIds.includes(topicId)) return word;
        count++;
        return setVocabularyTopics(
          word,
          topicIds.filter((id) => id !== topicId),
        );
      });
      if (count) publish({ ...state, vocabulary });
      return count;
    },
    attachTopicVocabulary(topicId: string, wordIds: string[], role: DemoRole) {
      if (!canManage('topics', role)) throw new Error('Thao tác ngoài persona demo hiện tại.');
      if (!state.topics.some((topic) => topic.id === topicId))
        throw new Error('Không tìm thấy chủ đề demo.');
      const selected = new Set(wordIds);
      const words = state.vocabulary.filter((word) => selected.has(word.id));
      if (words.length !== selected.size) throw new Error('Không tìm thấy từ vựng đã chọn.');
      let count = 0;
      const vocabulary = state.vocabulary.map((word) => {
        if (!selected.has(word.id)) return word;
        const topicIds = vocabularyTopicIds(word);
        if (topicIds.includes(topicId)) return word;
        count++;
        return setVocabularyTopics(word, [...topicIds, topicId]);
      });
      if (count) publish({ ...state, vocabulary });
      return count;
    },
    remove(kind: EntityKind, id: string, role: DemoRole) {
      if (!canManage(kind, role) || kind === 'users')
        throw new Error('Không hỗ trợ thao tác này trong persona demo.');
      const next = structuredClone(state);
      if (kind === 'topics' && next.vocabulary.some((v) => vocabularyTopicIds(v).includes(id)))
        throw new Error('Chủ đề còn từ vựng. Hãy gỡ hoặc chuyển các từ trước.');
      if (kind === 'questions' && next.tests.some((t) => t.questionIds.includes(id)))
        throw new Error('Câu đang nằm trong đề demo. Hãy loại khỏi đề trước.');
      if (kind === 'groups') {
        const ids = next.questions.filter((q) => q.groupId === id).map((q) => q.id);
        if (next.tests.some((t) => t.questionIds.some((qid) => ids.includes(qid))))
          throw new Error('Nhóm đang được dùng trong đề. Hãy loại nhóm khỏi đề trước.');
        next.questions = next.questions.map((q) => (q.groupId === id ? { ...q, groupId: '' } : q));
      }
      if (kind === 'media') {
        next.vocabulary.forEach((v) => {
          if (v.audioId === id) v.audioId = '';
          if (v.imageId === id) v.imageId = '';
        });
        next.groups.forEach((g) => {
          if (g.audioId === id) g.audioId = '';
          if (g.imageId === id) g.imageId = '';
        });
        next.questions.forEach((q) => {
          if (q.audioId === id) q.audioId = '';
          if (q.imageId === id) q.imageId = '';
          for (const key of ['A', 'B', 'C', 'D'] as const)
            if (q.optionImages[key] === id) q.optionImages[key] = '';
        });
      }
      // Each array is replaced on a cloned state; fixture objects are never edited.
      for (const key of Object.keys(next) as EntityKind[])
        if (key === kind) next[key] = next[key].filter((r) => r.id !== id) as never;
      if (kind === 'tests' && seededTestIds.has(id) && testDeletionStorage) {
        try {
          testDeletionStorage.setItem(deletedTestKey(id), '1');
        } catch {
          throw new Error('Trình duyệt không lưu được thao tác xóa đề thi demo.');
        }
      }
      publish(next);
    },
  };
}

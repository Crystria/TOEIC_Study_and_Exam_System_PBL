'use client';

import { useSearchParams } from 'next/navigation';
import type { ReactNode } from 'react';
import { VocabularyBatchEditor } from '@/components/integration/vocabulary-batch-editor';
import { parseDemoRole } from '@/lib/demo/cms-fixtures';
import type { TopicRecord } from '@/lib/demo/workspace-model';
import { vocabularyWordKey, type VocabularyInput } from '@/lib/integration/content-api';
import { GatewayError } from '../../../../web/src/lib/integration/client';
import { useWorkspace } from './workspace-provider';

export function DemoVocabularyBatch({
  actions,
  topic,
  initiallyOpen,
  onSaved,
  renderAfterIntake,
}: {
  actions?: ReactNode;
  topic?: TopicRecord;
  initiallyOpen?: boolean;
  onSaved?: () => void;
  renderAfterIntake?: (addAction: ReactNode) => ReactNode;
}) {
  const { state, store, setNotice } = useWorkspace();
  const role = parseDemoRole(useSearchParams().get('demoRole'));
  const topicOptions = state.topics.map(({ id, name }) => ({ id, title: name }));

  function findExistingWords(words: string[]) {
    const existing = new Set(
      store.getSnapshot().vocabulary.map(({ word }) => vocabularyWordKey(word)),
    );
    return [...new Set(words.map(vocabularyWordKey))].filter((word) => existing.has(word));
  }

  async function createBatch(topicId: string, rows: VocabularyInput[]) {
    const duplicates = findExistingWords(rows.map(({ word }) => word));
    if (duplicates.length) {
      throw new GatewayError(409, 'Từ đã có trong Kho từ vựng.', {
        details: { code: 'DUPLICATE_VOCABULARY_WORD', duplicateWords: duplicates },
      });
    }
    return store
      .createVocabularyBatch(
        rows.map((row) => ({
          word: row.word,
          partOfSpeech: row.partOfSpeech,
          pronunciation: row.phonetic,
          meaning: row.definition,
          example: row.example,
          englishDefinition: row.englishDefinition,
          topicId,
          audioId: '',
          imageId: '',
        })),
        role,
      )
      .map(({ id, word }) => ({ id, title: word }));
  }

  return (
    <div className={renderAfterIntake ? 'api-root grid gap-5' : 'api-root'}>
      <VocabularyBatchEditor
        workspace
        actions={actions}
        renderAfterIntake={renderAfterIntake}
        fixedTopic={topic && { id: topic.id, title: topic.name }}
        topicOptions={topicOptions}
        initiallyOpen={initiallyOpen}
        operations={{
          findExistingVocabularyWords: async (words) => findExistingWords(words),
          createVocabularyBatch: createBatch,
        }}
        onSaved={(receipt) => {
          if (!receipt || !onSaved) return;
          const count = receipt.savedCount ?? receipt.items.length;
          const destination = topic ? `chủ đề “${topic.name}”` : 'Kho từ vựng';
          setNotice(
            [`Đã thêm ${count} từ vào ${destination}.`, receipt.warning].filter(Boolean).join(' '),
          );
          onSaved();
        }}
      />
    </div>
  );
}

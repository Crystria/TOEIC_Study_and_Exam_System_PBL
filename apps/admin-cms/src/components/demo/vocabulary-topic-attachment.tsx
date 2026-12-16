'use client';

import { useSearchParams } from 'next/navigation';
import { useId, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { parseDemoRole } from '@/lib/demo/cms-fixtures';
import { vocabularyTopicIds, type TopicRecord } from '@/lib/demo/workspace-model';
import { entityTitle } from '@/lib/demo/workspace-query';
import { useDialogBackdropDismiss } from '../../../../web/src/components/ui/use-dialog-backdrop-dismiss';
import { useWorkspace } from './workspace-provider';

export function DemoVocabularyAttachment({ topic }: { topic: TopicRecord }) {
  const { state, store, setNotice } = useWorkspace();
  const role = parseDemoRole(useSearchParams().get('demoRole'));
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [keyword, setKeyword] = useState('');
  const [topicStatus, setTopicStatus] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const [error, setError] = useState('');
  const backdropDismiss = useDialogBackdropDismiss(() => dialog.current?.close());
  const query = keyword.trim().toLocaleLowerCase('vi-VN');
  const topicNames = new Map(state.topics.map((item) => [item.id, item.name || item.id]));
  const candidates = state.vocabulary.flatMap((word) => {
    const topicIds = vocabularyTopicIds(word);
    const hasTopic = topicIds.length > 0;
    const matches =
      !topicIds.includes(topic.id) &&
      (!topicStatus || (topicStatus === 'assigned') === hasTopic) &&
      [word.word, word.meaning].some((text) => text.toLocaleLowerCase('vi-VN').includes(query));
    return matches ? [{ word, topicIds }] : [];
  });
  const candidateIds = candidates.map(({ word }) => word.id);
  const selection = new Set(selected);
  const hasUnselectedCandidates = candidateIds.some((id) => !selection.has(id));

  function attach() {
    try {
      const count = store.attachTopicVocabulary(topic.id, selected, role);
      if (count) setNotice(`Đã thêm ${count} từ vào chủ đề “${topic.name}”.`);
      dialog.current?.close();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thêm được từ vào chủ đề.');
    }
  }

  return (
    <>
      <Button variant="secondary" onClick={() => dialog.current?.showModal()}>
        Thêm từ có sẵn
      </Button>
      <dialog
        ref={dialog}
        className="ws-dialog"
        aria-labelledby={titleId}
        onClose={() => {
          setKeyword('');
          setTopicStatus('');
          setSelected([]);
          setError('');
        }}
        {...backdropDismiss}
      >
        <h2 id={titleId}>Thêm từ có sẵn</h2>
        <div className="vw-topic-picker-filters">
          <label className="ws-field">
            Từ khóa
            <input
              type="search"
              value={keyword}
              placeholder="Từ vựng hoặc nghĩa…"
              onChange={(event) => setKeyword(event.target.value)}
            />
          </label>
          <label className="ws-field">
            Tình trạng chủ đề
            <select value={topicStatus} onChange={(event) => setTopicStatus(event.target.value)}>
              <option value="">Tất cả từ vựng</option>
              <option value="unassigned">Chưa có chủ đề</option>
              <option value="assigned">Đã có chủ đề</option>
            </select>
          </label>
        </div>
        <div className="ws-actions">
          <Button
            variant="secondary"
            size="sm"
            disabled={!hasUnselectedCandidates}
            onClick={() => {
              setError('');
              setSelected((ids) => [...new Set([...ids, ...candidateIds])]);
            }}
          >
            Chọn tất cả kết quả
          </Button>
          <Button
            variant="secondary"
            size="sm"
            disabled={!selected.length}
            onClick={() => {
              setError('');
              setSelected([]);
            }}
          >
            Bỏ chọn tất cả
          </Button>
        </div>
        {candidates.length ? (
          <div className="ws-picker">
            {candidates.map(({ word, topicIds }) => (
              <label key={word.id}>
                <input
                  type="checkbox"
                  checked={selection.has(word.id)}
                  onChange={(event) => {
                    const { checked } = event.target;
                    setError('');
                    setSelected((ids) =>
                      checked ? [...ids, word.id] : ids.filter((id) => id !== word.id),
                    );
                  }}
                />
                <span>
                  <strong>{entityTitle(word)}</strong>
                  {word.meaning && ` · ${word.meaning}`}
                  <small className="block vw-muted">
                    {topicIds.length
                      ? topicIds.map((id) => topicNames.get(id) ?? id).join(', ')
                      : 'Chưa có chủ đề'}
                  </small>
                </span>
              </label>
            ))}
          </div>
        ) : (
          <p role="status">Không tìm thấy từ phù hợp.</p>
        )}
        {error && <p role="alert">{error}</p>}
        <div className="ws-actions">
          <Button variant="secondary" onClick={() => dialog.current?.close()}>
            Hủy
          </Button>
          <Button disabled={!selected.length} onClick={attach}>
            Thêm vào chủ đề{selected.length > 0 && ` (${selected.length})`}
          </Button>
        </div>
      </dialog>
    </>
  );
}

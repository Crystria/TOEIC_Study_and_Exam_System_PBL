import { useEffect, useMemo, useRef, useState } from 'react';
import { personalLearningApi, type PersonalTopic } from '../../lib/integration/personal-learning';
import { failureMessage, mutationOutcomeUnknown } from '../../lib/integration/client';
import {
  duplicateKeys,
  enqueue,
  saveWordQueue,
  wordKey,
  type QueueRow,
  type WordDraft,
} from '../../lib/learning/personal-word-queue';
import { PersonalDialog } from './personal-learning-dialog';
import { PersonalWordFields } from './personal-word-fields';
import { PersonalWordExcel } from './personal-word-excel';
import { Icon } from '../ui/icon';
import './personal-words.css';

const pageSize = 25;
const empty = { word: '', phonetic: '', definition: '', example: '' };
const labels = { saved: 'Đã lưu', failed: 'Lỗi', unknown: 'Chưa xác nhận', waiting: 'Chưa gửi' };
// Match the existing personal editor's in-memory recovery, isolated by account and topic.
const interrupted = new Map<string, QueueRow[]>();

export function PersonalWordComposer({
  ownerId,
  topic,
  onRefresh,
  onClose,
}: {
  ownerId: string;
  topic: PersonalTopic;
  onRefresh: () => void;
  onClose: (saved: number) => void;
}) {
  const requestId = ownerId + ':' + topic.id;
  const [rows, setRows] = useState<QueueRow[]>(() => interrupted.get(requestId) ?? []);
  const [draft, setDraft] = useState<WordDraft>(empty);
  const [page, setPage] = useState(0);
  const [editing, setEditing] = useState<string>();
  const [excel, setExcel] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  const inputRef = useRef<HTMLInputElement>(null);
  const saved = rows.filter((r) => r.status === 'saved').length;
  const uncertain = rows.some((r) => r.status === 'unknown');
  const duplicates = useMemo(() => duplicateKeys(rows.map((r) => r.input.word)), [rows]);
  const dirty = !!editing || Object.values(draft).some((value) => value.trim());
  function close() {
    if (lock.current) return;
    if (excel) {
      setExcel(false);
      return;
    }
    if (
      (dirty || (!uncertain && rows.length > saved)) &&
      !window.confirm('Bỏ các thay đổi chưa lưu? Các từ đã lưu sẽ được giữ lại.')
    )
      return;
    if (!uncertain) interrupted.delete(requestId);
    onClose(0);
  }
  function reset() {
    setDraft(empty);
    setEditing(undefined);
    setError('');
    inputRef.current?.focus();
  }
  function current() {
    const input = {
      word: draft.word.trim(),
      definition: draft.definition.trim(),
      phonetic: draft.phonetic.trim(),
      example: draft.example.trim(),
    };
    if (!input.word || !input.definition) {
      setError('Vui lòng nhập từ vựng và nghĩa tiếng Việt.');
      return;
    }
    return enqueue(input);
  }
  function add() {
    const row = current();
    if (!row) return;
    if (!editing) setPage(Math.floor(rows.length / pageSize));
    setRows(editing ? rows.map((r) => (r.key === editing ? row : r)) : [...rows, row]);
    reset();
  }
  async function save() {
    if (lock.current) return;
    if (rows.length && dirty) {
      setError('Hãy đưa nội dung đang nhập vào hàng chờ hoặc xóa nội dung trước khi lưu.');
      return;
    }
    let batch = rows;
    if (!batch.length) {
      const row = current();
      if (!row) return;
      batch = [row];
      setRows(batch);
      setDraft(empty);
    }
    lock.current = true;
    setBusy(true);
    setError('');
    try {
      const result = await saveWordQueue(
        batch,
        (input, key) => personalLearningApi.words.create({ topicId: topic.id, ...input }, key),
        (cause) => ({ unknown: mutationOutcomeUnknown(cause), message: failureMessage(cause) }),
        (next) => {
          if (!active.current) {
            if (next.some((row) => row.status !== 'saved')) interrupted.set(requestId, next);
            else interrupted.delete(requestId);
            return;
          }
          setRows(next);
          const index = next.findIndex((row) => row.status !== 'saved');
          if (index >= 0) setPage(Math.floor(index / pageSize));
          if (next.some((r) => r.status === 'unknown')) interrupted.set(requestId, next);
          else interrupted.delete(requestId);
        },
        () => active.current,
      );
      if (!active.current) return;
      onRefresh();
      if (result.every((r) => r.status === 'saved')) onClose(result.length);
      else setError(result.find((r) => r.error)?.error ?? 'Chưa lưu được tất cả các từ.');
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  const pending = rows.length - saved;
  const pages = Math.ceil(rows.length / pageSize);
  const currentPage = Math.max(0, Math.min(page, pages - 1));
  const visible = rows.slice(currentPage * pageSize, (currentPage + 1) * pageSize);
  return (
    <PersonalDialog title="Thêm từ vựng" busy={busy} onClose={close}>
      <div className="word-composer">
        <div className="word-destination">
          <span>Chủ đề</span>
          <strong>{topic.name}</strong>
        </div>
        {excel ? (
          <PersonalWordExcel
            queued={rows.map((r) => r.input.word)}
            cancel={() => setExcel(false)}
            apply={(items) => {
              setPage(Math.floor(rows.length / pageSize));
              setRows([...rows, ...items.map(enqueue)]);
              setExcel(false);
              setError('');
            }}
          />
        ) : (
          <>
            <div className="word-layout">
              <fieldset disabled={busy || uncertain}>
                <div className="word-heading">
                  <h3>{editing ? 'Sửa từ trong hàng chờ' : 'Nhập từng từ'}</h3>
                  <button
                    type="button"
                    disabled={!!editing}
                    onClick={() => {
                      setExcel(true);
                      setError('');
                    }}
                  >
                    Nhập Excel
                  </button>
                </div>
                <PersonalWordFields
                  draft={draft}
                  inputRef={inputRef}
                  change={(next) => {
                    setError('');
                    setDraft(next);
                  }}
                />{' '}
                <div className="composer-actions">
                  {dirty && (
                    <button type="button" onClick={reset}>
                      {editing ? 'Hủy sửa' : 'Xóa nội dung'}
                    </button>
                  )}
                  <button type="button" onClick={add}>
                    {editing ? 'Cập nhật dòng' : 'Thêm vào hàng chờ'}
                  </button>
                </div>
              </fieldset>
              <section className="word-queue">
                <div className="word-heading">
                  <h3>
                    Hàng chờ <span>{rows.length}</span>
                  </h3>
                  {rows.length > 0 && (
                    <small role="status">
                      Đã lưu {saved}/{rows.length}
                    </small>
                  )}
                </div>
                {!rows.length ? (
                  <div className="word-empty">
                    <strong>Chưa có từ trong hàng chờ</strong>
                    <p>
                      Chọn Lưu để thêm ngay một từ. Để lưu nhiều từ, hãy thêm từng từ vào hàng chờ
                      hoặc nhập từ Excel.
                    </p>
                  </div>
                ) : (
                  <>
                    <div className="word-table">
                      <table aria-label="Hàng chờ từ vựng">
                        <thead>
                          <tr>
                            <th>Từ vựng</th>
                            <th>Nghĩa và ví dụ</th>
                            <th>Trạng thái</th>
                            <th>Thao tác</th>
                          </tr>
                        </thead>
                        <tbody>
                          {visible.map((row) => (
                            <tr key={row.key}>
                              <td>
                                <strong>{row.input.word}</strong>
                                <small>{row.input.phonetic}</small>
                                {duplicates.has(wordKey(row.input.word)) && (
                                  <small className="word-warning">Trùng từ</small>
                                )}
                              </td>
                              <td>
                                {row.input.definition}
                                <small>{row.input.example}</small>
                              </td>
                              <td data-status={row.status}>{labels[row.status]}</td>
                              <td>
                                {row.status !== 'saved' && row.status !== 'unknown' && (
                                  <div className="word-tools">
                                    <button
                                      type="button"
                                      disabled={busy || dirty || uncertain}
                                      title="Sửa dòng"
                                      aria-label={'Sửa dòng ' + row.input.word}
                                      onClick={() => {
                                        setEditing(row.key);
                                        setDraft(row.input);
                                        setError('');
                                        inputRef.current?.focus();
                                      }}
                                    >
                                      <Icon name="pencil" />
                                    </button>
                                    <button
                                      type="button"
                                      className="personal-learning-delete"
                                      disabled={busy || !!editing || uncertain}
                                      title="Bỏ dòng"
                                      aria-label={'Bỏ dòng ' + row.input.word}
                                      onClick={() => {
                                        setRows(rows.filter((r) => r.key !== row.key));
                                        setError('');
                                      }}
                                    >
                                      <Icon name="trash" />
                                    </button>
                                  </div>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    {pages > 1 && (
                      <div className="word-pages">
                        <button
                          type="button"
                          disabled={!currentPage}
                          onClick={() => setPage(currentPage - 1)}
                        >
                          Trước
                        </button>
                        <span>
                          {currentPage + 1} / {pages}
                        </span>
                        <button
                          type="button"
                          disabled={currentPage + 1 >= pages}
                          onClick={() => setPage(currentPage + 1)}
                        >
                          Sau
                        </button>
                      </div>
                    )}
                    <p>Hệ thống lưu lần lượt từng từ. Danh sách dài có thể mất thêm thời gian.</p>
                  </>
                )}
              </section>
            </div>
            <footer>
              {error && (
                <p role="alert" className="api-error">
                  {error}
                </p>
              )}
              {uncertain && (
                <p role="status">
                  Chưa xác nhận kết quả. Thử lại sẽ gửi cùng yêu cầu và bỏ qua các từ đã lưu.
                </p>
              )}
              <div className="composer-actions">
                <button type="button" disabled={busy} onClick={close}>
                  {saved || uncertain ? 'Đóng' : 'Hủy'}
                </button>
                <button
                  type="button"
                  className="api-primary"
                  disabled={busy || !!editing || (!!rows.length && !pending)}
                  onClick={save}
                >
                  {busy
                    ? 'Đang lưu…'
                    : uncertain
                      ? 'Thử lưu lại'
                      : pending
                        ? 'Lưu ' + pending + ' từ'
                        : 'Lưu'}
                </button>
              </div>
            </footer>
          </>
        )}
      </div>
    </PersonalDialog>
  );
}

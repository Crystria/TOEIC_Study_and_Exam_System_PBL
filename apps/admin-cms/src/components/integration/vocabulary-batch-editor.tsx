'use client';

import {
  useEffect,
  useId,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
  type ReactNode,
} from 'react';
import { failureMessage, mutationOutcomeUnknown } from '../../../../web/src/lib/integration/client';
import { useDialogBackdropDismiss } from '../../../../web/src/components/ui/use-dialog-backdrop-dismiss';
import {
  contentApi,
  getDuplicateVocabularyWords,
  getVocabularyLookupFailure,
  MAX_VOCABULARY_BATCH_SIZE,
  vocabularyWordKey,
  type VocabularyInput,
} from '../../lib/integration/content-api';
import type {
  ParsedVocabularyWorkbook,
  VocabularyWorkbookIssue,
} from '../../lib/integration/vocabulary-excel';
import { vocabularyFields } from '../../lib/integration/vocabulary-fields';
import type { VocabularySaveReceipt } from '../../lib/integration/vocabulary-save-result';
import { VocabularyWorkspaceIcon } from '../vocabulary/vocabulary-workspace-ui';
import { VocabularyTopicPicker, type VocabularyTopicOption } from './vocabulary-topic-picker';
import { VocabularyWorkbookImport } from './vocabulary-workbook-import';

const emptyVocabulary: VocabularyInput = {
  word: '',
  partOfSpeech: '',
  phonetic: '',
  definition: '',
  example: '',
  englishDefinition: '',
};
const maxPendingWords = 5000;
const partsOfSpeech = [
  'noun',
  'verb',
  'adjective',
  'adverb',
  'pronoun',
  'preposition',
  'conjunction',
];
type EntryField = keyof VocabularyInput | 'topicId';
type EntryFeedback = { field?: EntryField; message: string };
type PendingVocabulary = {
  input: VocabularyInput;
  topic: VocabularyTopicOption;
  origin?: { fileName: string; sheetName: string; rowNumber: number };
};
type VocabularySaveProgress = {
  items: VocabularySaveReceipt['items'];
  topicIds: Set<string>;
  skipped: PendingVocabulary[];
};
type VocabularyOperations = {
  findExistingVocabularyWords: (words: string[]) => Promise<string[]>;
  createVocabularyBatch: (
    topicId: string,
    rows: VocabularyInput[],
    key: string,
  ) => Promise<Array<{ id: string; title: string }>>;
};

function duplicateMessage(words: string[], where: string) {
  const names = words
    .slice(0, 8)
    .map((word) => `“${word}”`)
    .join(', ');
  const overflow = words.length > 8 ? ` và ${words.length - 8} từ khác` : '';
  return `${names}${overflow} đã có ${where} và được bỏ qua.`;
}

function nextBatch(rows: PendingVocabulary[]) {
  const encoder = new TextEncoder();
  const topicId = rows[0].topic.id;
  let bytes = 0;
  const batch: PendingVocabulary[] = [];
  for (const row of rows.slice(0, MAX_VOCABULARY_BATCH_SIZE)) {
    if (row.topic.id !== topicId) break;
    bytes += encoder.encode(JSON.stringify(row.input)).length + 1;
    // Leave room for the topic and the JSON request envelope.
    if (batch.length && bytes > 1_000_000) break;
    batch.push(row);
  }
  return batch;
}

export function VocabularyBatchEditor({
  actions,
  initiallyOpen = false,
  fixedTopic,
  onSaved,
  operations = contentApi,
  renderAfterIntake,
  topicOptions,
  workspace = false,
}: {
  actions?: ReactNode;
  initiallyOpen?: boolean;
  fixedTopic?: VocabularyTopicOption;
  onSaved: (receipt?: VocabularySaveReceipt) => void;
  operations?: VocabularyOperations;
  renderAfterIntake?: (addAction: ReactNode) => ReactNode;
  topicOptions?: readonly VocabularyTopicOption[];
  workspace?: boolean;
}) {
  const [rows, setRows] = useState<PendingVocabulary[]>([]);
  const [entryOpen, setEntryOpen] = useState(initiallyOpen);
  const [importing, setImporting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const requestKey = useRef<string>();
  const retryProgress = useRef<VocabularySaveProgress>();
  const savingLock = useRef(false);
  const headingId = useId();
  const intakeHeadingId = useId();
  const blocked = saving || importing || uncertain;

  async function stageWord(topic: VocabularyTopicOption, input: VocabularyInput) {
    if (rows.some((row) => vocabularyWordKey(row.input.word) === vocabularyWordKey(input.word))) {
      return duplicateMessage([input.word], 'trong hàng chờ');
    }
    if ((await operations.findExistingVocabularyWords([input.word])).length) {
      return duplicateMessage([input.word], 'trong Kho từ vựng');
    }
    setRows((current) => [...current, { input, topic }]);
    setError('');
    setNotice('');
    setEntryOpen(false);
  }

  async function stageWorkbook(
    workbook: ParsedVocabularyWorkbook,
    fileName: string,
    topic: VocabularyTopicOption,
  ) {
    const words = new Map(
      workbook.rows.map(({ input }) => [vocabularyWordKey(input.word), input.word]),
    );
    const existing = new Set(
      await operations.findExistingVocabularyWords([...words.values()]).catch((error) => {
        throw new Error(getVocabularyLookupFailure(error));
      }),
    );
    const queued = new Set(rows.map((row) => vocabularyWordKey(row.input.word)));
    const firstRows = new Map<string, number>();
    const issues: VocabularyWorkbookIssue[] = [];
    const additions: PendingVocabulary[] = [];
    for (const { input, rowNumber } of workbook.rows) {
      const key = vocabularyWordKey(input.word);
      const firstRow = firstRows.get(key);
      if (firstRow === undefined) firstRows.set(key, rowNumber);
      let message: string;
      if (existing.has(key)) {
        message = `“${input.word}” đã có trong Kho từ vựng.`;
      } else if (queued.has(key)) {
        message = `“${input.word}” đã có trong hàng chờ.`;
      } else if (firstRow !== undefined) {
        message = `“${input.word}” trùng với dòng ${firstRow} trong tệp.`;
      } else if (rows.length + additions.length >= maxPendingWords) {
        message = `Hàng chờ đã đủ ${maxPendingWords.toLocaleString('vi-VN')} từ vựng.`;
      } else {
        additions.push({
          input,
          topic,
          origin: { fileName, sheetName: workbook.sheetName, rowNumber },
        });
        continue;
      }
      issues.push({ rowNumber, message });
    }
    if (additions.length) setRows((current) => [...current, ...additions]);
    setNotice('');
    setError('');
    return { addedCount: additions.length, issues };
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (savingLock.current || entryOpen || importing || !rows.length) return;
    savingLock.current = true;
    setSaving(true);
    setError('');
    setNotice('');
    let remaining = rows;
    const progress: VocabularySaveProgress = retryProgress.current ?? {
      items: [],
      topicIds: new Set(),
      skipped: [],
    };
    const { items, topicIds, skipped } = progress;
    let failure = '';
    try {
      while (remaining.length) {
        const batch = nextBatch(remaining);
        try {
          const key = (requestKey.current ??= crypto.randomUUID());
          const topicId = batch[0].topic.id;
          const created = await operations.createVocabularyBatch(
            topicId,
            batch.map(({ input }) => input),
            key,
          );
          items.push(...created.map(({ id, title }) => ({ id, word: title })));
          topicIds.add(topicId);
          remaining = remaining.slice(batch.length);
        } catch (error) {
          const duplicates = getDuplicateVocabularyWords(error);
          if (!duplicates?.length) throw error;
          const keys = new Set(duplicates);
          const duplicateRows = batch.filter((row) => keys.has(vocabularyWordKey(row.input.word)));
          if (duplicateRows.length !== keys.size) throw error;
          skipped.push(...duplicateRows);
          remaining = remaining.filter((row) => !keys.has(vocabularyWordKey(row.input.word)));
        }
        setRows(remaining);
        requestKey.current = undefined;
        setUncertain(false);
      }
      retryProgress.current = undefined;
    } catch (error) {
      failure = failureMessage(error);
      const unknown = mutationOutcomeUnknown(error);
      retryProgress.current = unknown ? progress : undefined;
      setUncertain(unknown);
      if (!unknown) requestKey.current = undefined;
    } finally {
      savingLock.current = false;
      setSaving(false);
    }
    const skippedManual = skipped.filter((row) => !row.origin).map((row) => row.input.word);
    const skippedExcel = skipped.flatMap(({ input, origin }) =>
      origin
        ? [
            `“${input.word}” ở dòng ${origin.rowNumber} trên trang tính “${origin.sheetName}” của tệp “${origin.fileName}” đã có trong Kho từ vựng.`,
          ]
        : [],
    );
    const warning = [
      skippedManual.length && duplicateMessage(skippedManual, 'trong Kho từ vựng'),
      ...skippedExcel,
    ]
      .filter(Boolean)
      .join(' ');
    const saved = items.length;
    setError([warning, failure].filter(Boolean).join(' '));
    if (saved) {
      const destination = fixedTopic ? `chủ đề “${fixedTopic.title}”` : 'Kho từ vựng';
      setNotice(`Đã thêm ${saved.toLocaleString('vi-VN')} từ vào ${destination}.`);
    }
    if (saved && !remaining.length) {
      onSaved({
        topicId: topicIds.size === 1 ? [...topicIds][0] : undefined,
        items,
        savedCount: saved,
        warning: warning || undefined,
      });
      return;
    }
    if (saved || skipped.length) onSaved();
  }

  const addAction = (
    <button
      type="button"
      className={workspace ? 'vw-primary' : 'api-primary-action'}
      disabled={blocked || rows.length >= maxPendingWords}
      onClick={() => setEntryOpen(true)}
    >
      {workspace && <VocabularyWorkspaceIcon name="plus" />}
      {fixedTopic ? 'Thêm từ vựng vào chủ đề' : 'Thêm từ vựng'}
    </button>
  );
  const workbookImport = (
    <VocabularyWorkbookImport
      addAction={renderAfterIntake ? undefined : addAction}
      endActions={actions}
      onStage={stageWorkbook}
      onBusyChange={setImporting}
      disabled={entryOpen || saving || uncertain}
      fixedTopic={fixedTopic}
      topicOptions={topicOptions}
      workspace={workspace}
    />
  );
  return (
    <>
      {workspace ? (
        <section className="vw-surface vw-api-intake" aria-labelledby={intakeHeadingId}>
          <div className="vw-api-intake-intro">
            <span className="vw-list-marker">
              <VocabularyWorkspaceIcon name="layers" />
            </span>
            <div>
              <h2 id={intakeHeadingId}>{fixedTopic ? 'Thêm vào chủ đề' : 'Nhập từ vựng'}</h2>
              <p className="vw-muted">
                {renderAfterIntake
                  ? 'Thêm nhiều từ cùng lúc bằng tệp Excel.'
                  : 'Nhập từng từ hoặc thêm nhiều từ bằng tệp Excel.'}
              </p>
            </div>
          </div>
          {workbookImport}
        </section>
      ) : (
        workbookImport
      )}
      {rows.length > 0 && (
        <section
          className={
            workspace
              ? 'vw-surface cms-vocabulary-pending vw-api-pending'
              : 'api-card cms-vocabulary-pending'
          }
          aria-labelledby={headingId}
        >
          <div className={workspace ? 'vw-section-heading' : undefined}>
            <h2 id={headingId}>Hàng chờ từ vựng</h2>
          </div>
          <form onSubmit={save}>
            <fieldset disabled={blocked}>
              <div className="api-scroll" role="region" aria-labelledby={headingId} tabIndex={0}>
                <table
                  className="api-table cms-vocabulary-pending-table"
                  aria-labelledby={headingId}
                >
                  <thead>
                    <tr>
                      {vocabularyFields.map(([name, label]) => (
                        <th key={name} scope="col">
                          {label}
                        </th>
                      ))}
                      <th scope="col">Chủ đề</th>
                      <th scope="col">
                        <span className="sr-only">Thao tác</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((row) => (
                      <tr key={vocabularyWordKey(row.input.word)}>
                        {vocabularyFields.map(([name]) =>
                          name === 'word' ? (
                            <th key={name} scope="row" lang="en">
                              {row.input.word}
                            </th>
                          ) : (
                            <td
                              key={name}
                              lang={
                                name === 'englishDefinition' || name === 'example'
                                  ? 'en'
                                  : undefined
                              }
                            >
                              {row.input[name] || '—'}
                            </td>
                          ),
                        )}
                        <td>{row.topic.title || 'Chủ đề đã chọn'}</td>
                        <td>
                          <button
                            className="cms-vocabulary-remove-row"
                            type="button"
                            aria-label={`Bỏ từ ${row.input.word} khỏi hàng chờ`}
                            onClick={() =>
                              setRows((current) => current.filter((item) => item !== row))
                            }
                          >
                            Bỏ
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </fieldset>
            <div className="api-actions cms-vocabulary-pending-footer">
              <span>{rows.length.toLocaleString('vi-VN')} từ chờ lưu</span>
              <button
                type="submit"
                className={workspace ? 'vw-primary' : 'api-primary-action'}
                disabled={entryOpen || saving || importing}
              >
                {saving ? 'Đang áp dụng…' : uncertain ? 'Thử lại cùng yêu cầu' : 'Áp dụng'}
              </button>
            </div>
          </form>
        </section>
      )}
      {error && (
        <p role="alert" className="api-error">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="api-success">
          {notice}
        </p>
      )}
      {uncertain && <p>Chưa xác định kết quả lưu. Dữ liệu còn lại được giữ nguyên khi thử lại.</p>}
      {renderAfterIntake?.(addAction)}
      {entryOpen && (
        <VocabularyEntryDialog
          fixedTopic={fixedTopic}
          topicOptions={topicOptions}
          onApply={stageWord}
          onClose={() => setEntryOpen(false)}
          workspace={workspace}
        />
      )}
    </>
  );
}

function VocabularyEntryDialog({
  fixedTopic,
  topicOptions,
  onApply,
  onClose,
  workspace,
}: {
  fixedTopic?: VocabularyTopicOption;
  topicOptions?: readonly VocabularyTopicOption[];
  onApply: (topic: VocabularyTopicOption, input: VocabularyInput) => Promise<string | undefined>;
  onClose: () => void;
  workspace: boolean;
}) {
  const [input, setInput] = useState(emptyVocabulary);
  const [topic, setTopic] = useState<VocabularyTopicOption>();
  const [feedback, setFeedback] = useState<EntryFeedback>();
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const wordRef = useRef<HTMLInputElement>(null);
  const titleId = useId();
  const helpId = useId();
  const feedbackId = useId();
  const partsId = useId();
  const dismiss = () => {
    if (!lock.current) onClose();
  };
  const backdropDismiss = useDialogBackdropDismiss(dismiss);

  useEffect(() => {
    const dialog = dialogRef.current;
    const previous = document.activeElement;
    dialog?.showModal();
    wordRef.current?.focus();
    return () => {
      dialog?.close();
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus();
    };
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (lock.current) return;
    const value = { ...input };
    for (const [name] of vocabularyFields) value[name] = value[name].trim();

    const form = event.currentTarget;
    function invalid(field: EntryField, message: string) {
      setFeedback({ field, message });
      const control = form.elements.namedItem(field);
      if (control instanceof HTMLElement) control.focus();
    }

    const destination = fixedTopic ?? topic;
    if (!destination) return invalid('topicId', 'Vui lòng chọn chủ đề.');
    if (!value.word) return invalid('word', 'Vui lòng nhập từ vựng.');
    if (!value.definition) return invalid('definition', 'Vui lòng nhập nghĩa tiếng Việt.');
    const oversizedField = vocabularyFields.find(
      ([name, , maxLength]) => value[name].length > maxLength,
    );
    if (oversizedField) {
      const [name, label, maxLength] = oversizedField;
      return invalid(
        name,
        `${label} chỉ được nhập tối đa ${maxLength.toLocaleString('vi-VN')} ký tự.`,
      );
    }

    lock.current = true;
    setBusy(true);
    setFeedback(undefined);
    try {
      const duplicate = await onApply(destination, value);
      if (duplicate) setFeedback({ message: duplicate });
    } catch (error) {
      setFeedback({ message: getVocabularyLookupFailure(error) });
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  return (
    <dialog
      ref={dialogRef}
      className={workspace ? 'cms-vocabulary-dialog vw-api-entry-dialog' : 'cms-vocabulary-dialog'}
      aria-labelledby={titleId}
      aria-describedby={helpId}
      onCancel={(event) => {
        event.preventDefault();
        dismiss();
      }}
      {...backdropDismiss}
    >
      <div className={workspace ? 'vw-api-dialog-intro' : undefined}>
        {workspace && (
          <span className="vw-list-marker">
            <VocabularyWorkspaceIcon name="book" />
          </span>
        )}
        <div>
          <h2 id={titleId}>Thông tin từ vựng</h2>
          <p className="cms-vocabulary-dialog-help" id={helpId}>
            Các trường có dấu * là bắt buộc.
          </p>
        </div>
      </div>
      <form noValidate onSubmit={submit}>
        <fieldset disabled={busy}>
          {fixedTopic ? (
            <label className="api-field">
              Chủ đề
              <input readOnly value={fixedTopic.title} />
            </label>
          ) : (
            <VocabularyTopicPicker
              value={topic?.id ?? ''}
              change={(id, title) => {
                setTopic(id ? { id, title: title ?? '' } : undefined);
                setFeedback(undefined);
              }}
              invalid={feedback?.field === 'topicId'}
              describedBy={feedback?.field === 'topicId' ? feedbackId : undefined}
              options={topicOptions}
            />
          )}
          <div className="cms-vocabulary-entry-fields">
            {vocabularyFields.map(([name, label, maxLength]) => {
              const required = name === 'word' || name === 'definition';
              const props = {
                name,
                'aria-label': label,
                'aria-invalid': feedback?.field === name || undefined,
                'aria-describedby': feedback?.field === name ? feedbackId : undefined,
                required,
                maxLength,
                value: input[name],
                onChange: (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
                  setInput((current) => ({ ...current, [name]: event.target.value }));
                  setFeedback(undefined);
                },
              };
              return (
                <label className="api-field" key={name} data-field={name}>
                  <span>
                    {label}
                    {required && ' *'}
                  </span>
                  {maxLength > 255 ? (
                    <textarea {...props} rows={2} />
                  ) : (
                    <input
                      {...props}
                      ref={name === 'word' ? wordRef : undefined}
                      list={name === 'partOfSpeech' ? partsId : undefined}
                    />
                  )}
                </label>
              );
            })}
            <datalist id={partsId}>
              {partsOfSpeech.map((part) => (
                <option key={part} value={part} />
              ))}
            </datalist>
          </div>
        </fieldset>
        {feedback && (
          <p id={feedbackId} role="alert" className="api-error">
            {feedback.message}
          </p>
        )}
        <div className="api-actions cms-vocabulary-dialog-footer">
          <button
            className={workspace ? 'vw-secondary' : undefined}
            type="button"
            disabled={busy}
            onClick={dismiss}
          >
            Hủy
          </button>
          <button
            type="submit"
            className={workspace ? 'vw-primary' : 'api-primary-action'}
            disabled={busy}
          >
            {busy ? 'Đang kiểm tra…' : 'Thêm vào hàng chờ'}
          </button>
        </div>
      </form>
    </dialog>
  );
}

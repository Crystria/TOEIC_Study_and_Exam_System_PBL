'use client';

import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import {
  personalLearningApi,
  type PersonalTopic,
  type PersonalWord,
  type PersonalLesson,
} from '../../lib/integration/personal-learning';
import { failureMessage, mutationOutcomeUnknown } from '../../lib/integration/client';
import { useDialogBackdropDismiss } from '../ui/use-dialog-backdrop-dismiss';
import { PersonalWordFields } from './personal-word-fields';
import { PersonalWordExcel } from './personal-word-excel';
import { PersonalLessonComposer } from './personal-lesson-composer';

export type PersonalEditing =
  | { kind: 'topics'; item?: PersonalTopic }
  | { kind: 'words'; item: PersonalWord; topicId: string; topicName: string }
  | { kind: 'lessons'; item?: PersonalLesson };

type PendingEdit = { key: string; values: Record<string, string> };
// Retain uncertain requests when reopening forms or changing library pages.
// The account ID keeps each learner's in-memory drafts separate.
const unresolvedEdits = new Map<string, PendingEdit>();

export function PersonalDialog({
  title,
  busy = false,
  onClose,
  children,
}: {
  title: string;
  busy?: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  function dismiss() {
    if (!busy) onClose();
  }
  const backdropDismiss = useDialogBackdropDismiss(dismiss);

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const node = dialog.current;
    node?.showModal();
    node?.querySelector<HTMLElement>('input, textarea, button')?.focus();
    return () => {
      node?.close();
      if (previous?.isConnected) previous.focus();
    };
  }, []);
  return (
    <dialog
      ref={dialog}
      className="personal-learning-dialog"
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        dismiss();
      }}
      {...backdropDismiss}
    >
      <h2 id={titleId}>{title}</h2>
      {children}
    </dialog>
  );
}

const editorFields = {
  topics: [{ name: 'topicName', label: 'Tên chủ đề', max: 255, required: true }],
  words: [
    { name: 'word', label: 'Từ vựng', max: 255, required: true },
    { name: 'phonetic', label: 'Phiên âm', max: 255, required: false },
    { name: 'definition', label: 'Nghĩa của từ', max: 10000, required: true },
    { name: 'example', label: 'Ví dụ', max: 10000, required: false },
  ] as const,
  lessons: [
    { name: 'lessonTitle', label: 'Tiêu đề bài học', max: 255, required: true },
    { name: 'contentMarkdown', label: 'Nội dung (Markdown)', max: 100000, required: true },
  ],
};

function wordValues(item: PersonalWord) {
  return {
    word: item.word,
    phonetic: item.pronunciation ?? '',
    definition: item.meaning,
    example: item.example ?? '',
  };
}

export function PersonalContentEditor({
  editing,
  ownerId,
  onClose,
  onSaved,
}: {
  editing: PersonalEditing;
  ownerId: string;
  onClose: (uncertain: boolean) => void;
  onSaved: (savedTopic?: PersonalTopic) => void;
}) {
  const requestId = `${ownerId}:${editing.kind}:${editing.item?.id ?? 'new'}`;
  const [values, setValues] = useState<Record<string, string>>((): Record<string, string> => {
    const previous = unresolvedEdits.get(requestId);
    if (previous) return { ...previous.values };
    if (editing.kind === 'topics') return { topicName: editing.item?.name ?? '' };
    if (editing.kind === 'words') return wordValues(editing.item);
    return {
      lessonTitle: editing.item?.title ?? '',
      // The API still requires a category for personal lessons.
      category: editing.item?.level || 'Chung',
      contentMarkdown: editing.item?.content ?? '',
    };
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [uncertain, setUncertain] = useState(unresolvedEdits.has(requestId));
  const [invalid, setInvalid] = useState<string[]>([]);
  const lock = useRef(false);
  const pending = useRef<PendingEdit | undefined>(unresolvedEdits.get(requestId));
  const [excel, setExcel] = useState(false);
  const label = { topics: 'chủ đề từ vựng', words: 'từ vựng', lessons: 'bài ngữ pháp' }[
    editing.kind
  ];
  const isTopic = editing.kind === 'topics';
  const isWord = editing.kind === 'words';
  const isLesson = editing.kind === 'lessons';
  const limit = editorFields.lessons[1].max;
  const tooLong = isLesson && values.contentMarkdown.length > limit;
  return (
    <PersonalDialog
      title={`${editing.item ? 'Sửa' : 'Thêm'} ${label}`}
      busy={busy}
      onClose={() => (excel ? setExcel(false) : onClose(uncertain))}
    >
      {excel && isWord ? (
        <div className="word-composer">
          <PersonalWordExcel
            single
            queued={[]}
            cancel={() => setExcel(false)}
            apply={([row]) => {
              if (!row) return;
              setValues({ ...row });
              setError('');
              setInvalid([]);
              setExcel(false);
            }}
          />
        </div>
      ) : (
        <form
          className={isLesson ? 'lesson-composer' : isTopic ? 'topic-editor' : 'word-composer'}
          onSubmit={async (event) => {
            event.preventDefault();
            if (lock.current || tooLong) return;
            const missing = editorFields[editing.kind]
              .filter((field) => field.required && !values[field.name]?.trim())
              .map((field) => field.name);
            setInvalid(missing);
            if (missing.length) {
              setError(
                isTopic ? 'Vui lòng nhập tên chủ đề.' : 'Vui lòng nhập đầy đủ các trường bắt buộc.',
              );
              return;
            }
            lock.current = true;
            setBusy(true);
            setError('');
            pending.current ??= { key: crypto.randomUUID(), values: { ...values } };
            const input = pending.current.values;
            let savedTopic: PersonalTopic | undefined;
            try {
              if (editing.kind === 'topics') {
                const body = { topicName: input.topicName.trim() };
                if (editing.item)
                  savedTopic = await personalLearningApi.topics.update(editing.item.id, body);
                else
                  savedTopic = await personalLearningApi.topics.create(body, pending.current.key);
              } else if (editing.kind === 'words') {
                const body = {
                  topicId: editing.topicId,
                  word: input.word.trim(),
                  phonetic: input.phonetic.trim() || null,
                  definition: input.definition.trim(),
                  example: input.example.trim() || null,
                };
                await personalLearningApi.words.update(editing.item.id, body);
              } else {
                const body = {
                  lessonTitle: input.lessonTitle.trim(),
                  category: input.category.trim(),
                  contentMarkdown: input.contentMarkdown.trim(),
                };
                if (editing.item) await personalLearningApi.lessons.update(editing.item.id, body);
                else await personalLearningApi.lessons.create(body, pending.current.key);
              }
              unresolvedEdits.delete(requestId);
              onSaved(savedTopic);
            } catch (cause) {
              setError(failureMessage(cause));
              const unknown = mutationOutcomeUnknown(cause);
              setUncertain(unknown);
              if (unknown && pending.current) unresolvedEdits.set(requestId, pending.current);
              else {
                pending.current = undefined;
                unresolvedEdits.delete(requestId);
              }
            } finally {
              lock.current = false;
              setBusy(false);
            }
          }}
        >
          {isLesson ? (
            <PersonalLessonComposer
              title={values.lessonTitle}
              text={values.contentMarkdown}
              titleLimit={editorFields.lessons[0].max}
              limit={limit}
              invalid={invalid}
              disabled={busy || uncertain}
              change={(lessonTitle, contentMarkdown) => {
                setValues((v) => ({ ...v, lessonTitle, contentMarkdown }));
                if (invalid.length && lessonTitle.trim() && contentMarkdown.trim()) {
                  setInvalid([]);
                  setError('');
                }
              }}
            />
          ) : isWord ? (
            <>
              <div className="word-destination">
                <span>Chủ đề</span>
                <strong>{editing.topicName}</strong>
              </div>
              <div className="word-layout">
                <fieldset disabled={busy || uncertain}>
                  <div className="word-heading">
                    <h3>Thông tin từ vựng</h3>
                    <button type="button" onClick={() => setExcel(true)}>
                      Nhập Excel
                    </button>
                  </div>
                  <PersonalWordFields
                    draft={{
                      word: values.word,
                      phonetic: values.phonetic,
                      definition: values.definition,
                      example: values.example,
                    }}
                    invalid={invalid}
                    change={(next) => {
                      setValues({ ...next });
                      setError('');
                      setInvalid([]);
                    }}
                  />
                </fieldset>
                <section className="word-queue">
                  <h3>Xem lại thay đổi</h3>
                  <div className="word-table">
                    <table className="word-comparison" aria-label="So sánh nội dung từ vựng">
                      <thead>
                        <tr>
                          <th>Thông tin</th>
                          <th>Hiện tại</th>
                          <th>Sau khi lưu</th>
                        </tr>
                      </thead>
                      <tbody>
                        {editorFields.words.map(({ name, label }) => {
                          const before = wordValues(editing.item)[name];
                          const after = values[name].trim();
                          return (
                            <tr key={name}>
                              <th scope="row">{label}</th>
                              <td>{before || '—'}</td>
                              <td>
                                {before === after ? (
                                  after || '—'
                                ) : (
                                  <strong>{after || 'Để trống'}</strong>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </section>
              </div>
            </>
          ) : (
            <fieldset disabled={busy || uncertain}>
              <label className="api-field">
                <span>Tên chủ đề *</span>
                <input
                  placeholder="Ví dụ: Du lịch và khách sạn"
                  name="topicName"
                  required
                  maxLength={editorFields.topics[0].max}
                  value={values.topicName}
                  aria-invalid={invalid.includes('topicName')}
                  onChange={(e) => {
                    setInvalid([]);
                    setError('');
                    setValues({ topicName: e.target.value });
                  }}
                />
              </label>
            </fieldset>
          )}
          <div className={isLesson ? 'lesson-save' : isWord ? 'word-save' : undefined}>
            {error && (
              <p role="alert" className="api-error">
                {error}
              </p>
            )}
            {uncertain && (
              <p className="personal-learning-hint">
                Chưa xác nhận đã lưu. Thử lại sẽ gửi cùng nội dung để tránh tạo trùng.
              </p>
            )}
            <div className="personal-learning-dialog-actions">
              <button type="button" disabled={busy} onClick={() => onClose(uncertain)}>
                Hủy
              </button>
              <button className="api-primary" type="submit" disabled={busy || tooLong}>
                {busy
                  ? 'Đang lưu…'
                  : uncertain
                    ? 'Thử lưu lại'
                    : editing.item && !isLesson
                      ? 'Lưu thay đổi'
                      : isTopic
                        ? 'Tạo chủ đề'
                        : 'Lưu'}
              </button>
            </div>
          </div>
        </form>
      )}
    </PersonalDialog>
  );
}

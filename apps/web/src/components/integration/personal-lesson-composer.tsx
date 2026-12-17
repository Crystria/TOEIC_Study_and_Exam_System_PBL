import dynamic from 'next/dynamic';
import { useState } from 'react';
import { LessonWordImport } from '../../../../admin-cms/src/components/integration/lesson-word-import';
import css from '../../../../admin-cms/src/components/integration/lesson-workspace.module.css';
import { GrammarContent } from './grammar-content';

const RichEditor = dynamic(
  () =>
    import('../../../../admin-cms/src/components/integration/lesson-rich-editor').then(
      (m) => m.LessonRichEditor,
    ),
  { ssr: false, loading: () => <p role="status">Đang mở trình soạn thảo…</p> },
);

const modes = ['Soạn thảo', 'Markdown', 'Xem trước'] as const;

export function PersonalLessonComposer({
  title,
  text,
  titleLimit,
  limit,
  disabled,
  invalid,
  change,
}: {
  title: string;
  text: string;
  titleLimit: number;
  limit: number;
  disabled: boolean;
  invalid: string[];
  change: (title: string, text: string) => void;
}) {
  const [mode, setMode] = useState<(typeof modes)[number]>('Soạn thảo');
  const [revision, setRevision] = useState(0);
  const over = text.length > limit;
  return (
    <>
      <section className="lesson-info">
        <h3>Thông tin bài học</h3>
        <label className="api-field">
          <span>Tiêu đề bài học *</span>
          <input
            name="lessonTitle"
            placeholder="Ví dụ: Thì hiện tại đơn"
            value={title}
            required
            maxLength={titleLimit}
            disabled={disabled}
            aria-invalid={invalid.includes('lessonTitle') && !title.trim()}
            onChange={(e) => change(e.target.value, text)}
          />
        </label>
        <p>Chỉ bạn có thể xem bài học này trong thư viện cá nhân.</p>
      </section>
      <div className={css.workspace}>
        <section className={css.body}>
          <div className="lesson-mode">
            <h3>Nội dung bài học *</h3>
            <div className={css.tabs} role="group" aria-label="Chế độ hiển thị">
              {modes.map((item) => (
                <button
                  key={item}
                  type="button"
                  aria-pressed={mode === item}
                  onClick={() => setMode(item)}
                >
                  {item}
                </button>
              ))}
            </div>
          </div>
          <LessonWordImport
            text={text}
            disabled={disabled}
            maxLength={limit}
            apply={(suggestion, markdown) => {
              change(title.trim() ? title : suggestion, markdown);
              setRevision((n) => n + 1);
              setMode('Soạn thảo');
            }}
          />
          {mode === 'Xem trước' ? (
            text.trim() ? (
              <div className="personal-learning-preview">
                <GrammarContent idPrefix="lesson-preview-" key={text} content={text} />
              </div>
            ) : (
              <p>Nhập nội dung để xem trước bài học.</p>
            )
          ) : mode === 'Markdown' ? (
            <textarea
              name="contentMarkdown"
              aria-label="Nội dung Markdown"
              value={text}
              disabled={disabled}
              aria-invalid={over || (invalid.includes('contentMarkdown') && !text.trim())}
              onChange={(e) => change(title, e.target.value)}
            />
          ) : (
            <RichEditor
              key={revision}
              text={text}
              change={(next) => change(title, next)}
              disabled={disabled}
            />
          )}
          <p className={css.count}>
            {text.length.toLocaleString('vi-VN')} / {limit.toLocaleString('vi-VN')} ký tự
          </p>
          {over && (
            <p role="alert" className="api-error">
              Nội dung vượt giới hạn. Hãy rút gọn trước khi lưu.
            </p>
          )}
        </section>
      </div>
    </>
  );
}

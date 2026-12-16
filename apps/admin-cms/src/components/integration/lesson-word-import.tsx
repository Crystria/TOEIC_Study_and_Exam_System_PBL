'use client';

import { useRef, useState } from 'react';
import type { parseLessonWord } from '../../lib/integration/lesson-word';
import { LessonMarkdown } from '../../../../web/src/components/learning/lesson-markdown';
import css from './lesson-workspace.module.css';

type Result = Awaited<ReturnType<typeof parseLessonWord>>;
export function LessonWordImport({
  text,
  disabled,
  maxLength,
  apply,
}: {
  text: string;
  disabled?: boolean;
  maxLength: number;
  apply: (title: string, markdown: string) => void;
}) {
  const picker = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<Result>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  async function read(file: File) {
    setBusy(true);
    setPending(undefined);
    setError('');
    setNotice('');
    try {
      const { parseLessonWord } = await import('../../lib/integration/lesson-word');
      const result = await parseLessonWord(file);
      if (result.markdown.length > maxLength)
        throw new Error(
          'Nội dung vượt giới hạn ' +
            maxLength.toLocaleString('vi-VN') +
            ' ký tự. Hãy chia tài liệu thành nhiều bài.',
        );
      setPending(result);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Không đọc được tệp Word.');
    } finally {
      setBusy(false);
    }
  }
  const hasText = !!text.trim();
  const combined =
    pending && hasText ? text + '\n\n' + pending.markdown : (pending?.markdown ?? '');
  function insert(replace: boolean) {
    if (!pending || disabled) return;
    if (
      replace &&
      hasText &&
      !window.confirm('Thay toàn bộ nội dung đang soạn bằng nội dung từ Word?')
    )
      return;
    apply(pending.title, replace ? pending.markdown : combined);
    setPending(undefined);
    setNotice('Đã nhập vào trình soạn thảo. Hãy kiểm tra nội dung trước khi lưu.');
  }
  return (
    <div className={css.word}>
      <input
        type="file"
        hidden
        ref={picker}
        aria-label="Chọn tệp Word"
        accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (file) void read(file);
        }}
      />
      <div className={css.wordActions}>
        <button type="button" disabled={busy || disabled} onClick={() => picker.current?.click()}>
          {busy ? 'Đang đọc tệp…' : 'Nhập từ Word'}
        </button>
        <span>.docx · Tối đa 10 MB</span>
      </div>
      {error && (
        <p role="alert" className="api-error">
          {error}
        </p>
      )}
      {notice && <p role="status">{notice}</p>}
      {pending && (
        <>
          <strong>
            Xem trước tệp Word · {pending.markdown.length.toLocaleString('vi-VN')} ký tự
          </strong>
          {pending.simplified && (
            <p role="status">
              Tệp có thành phần không hỗ trợ đầy đủ. Ảnh, công thức và bố cục phức tạp có thể bị bỏ
              qua hoặc đơn giản hóa.
            </p>
          )}
          <div className={css.read + ' ' + css.wordPreview}>
            <LessonMarkdown content={pending.markdown} idPrefix="word-preview-" />
          </div>
          {combined.length > maxLength && (
            <p role="alert">Không thể nối vì tổng nội dung vượt giới hạn ký tự.</p>
          )}
          <div className={css.wordActions}>
            <button
              type="button"
              disabled={disabled || combined.length > maxLength}
              onClick={() => insert(false)}
            >
              {hasText ? 'Nối vào cuối bài' : 'Nhập vào bài học'}
            </button>
            {hasText && (
              <button type="button" disabled={disabled} onClick={() => insert(true)}>
                Thay nội dung
              </button>
            )}
            <button type="button" onClick={() => setPending(undefined)}>
              Hủy nhập
            </button>
          </div>
        </>
      )}
    </div>
  );
}

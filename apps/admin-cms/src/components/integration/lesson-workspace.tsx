'use client';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { LessonWordImport } from './lesson-word-import';
import { LessonRichEditor } from './lesson-rich-editor';
import { SafeMarkdown } from '../demo/workspace-primitives';
import exam from './test-editor.module.css';
import css from './lesson-workspace.module.css';

const tools = [
  ['H1', 'Tiêu đề cấp 1', '# '],
  ['H2', 'Tiêu đề cấp 2', '## '],
  ['H3', 'Tiêu đề cấp 3', '### '],
  ['B', 'In đậm (Ctrl+B)', '**'],
  ['I', 'In nghiêng (Ctrl+I)', '*'],
  ['• ≡', 'Danh sách', '- '],
  ['1. ≡', 'Danh sách đánh số', '1. '],
  ['❝', 'Trích dẫn', '> '],
  ['Liên kết', 'Chèn liên kết', '['],
] as const;

export function LessonFields({
  title,
  text,
  change,
  controls,
  disabled,
  checkPreview,
  allowWordImport = false,
  maxLength = 100000,
}: {
  title: string;
  text: string;
  change: (title: string, text: string) => void;
  controls: ReactNode;
  disabled?: boolean;
  allowWordImport?: boolean;
  checkPreview?: () => boolean;
  maxLength?: number;
}) {
  const [version, setVersion] = useState(0);
  const area = useRef<HTMLTextAreaElement>(null);
  const [preview, setPreview] = useState(false);
  const [source, setSource] = useState(false);
  const [limit, setLimit] = useState(false);
  function format(mark: string) {
    const el = area.current;
    if (!el || disabled) return;
    let start = el.selectionStart;
    const end = el.selectionEnd;
    let value: string, offset: number, length: number;
    if (mark.endsWith(' ')) {
      start = start === 0 ? 0 : text.lastIndexOf('\n', start - 1) + 1;
      const lines = text.slice(start, end).split('\n');
      value = lines
        .map((line, i) =>
          !line && lines.length > 1
            ? ''
            : (mark === '1. ' ? String(i + 1) + '. ' : mark) +
              line.replace(/^(?:#{1,6}|>|-|\d+\.)\s+/, ''),
        )
        .join('\n');
      offset = value.length;
      length = 0;
    } else {
      const selected = text.slice(start, end) || 'Nội dung';
      value = mark + selected + (mark === '[' ? '](https://)' : mark);
      offset = mark === '[' ? selected.length + 3 : mark.length;
      length = mark === '[' ? 8 : selected.length;
    }
    const next = text.slice(0, start) + value + text.slice(end);
    setLimit(next.length > maxLength);
    if (next.length > maxLength) return;
    change(title, next);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + offset, start + offset + length);
    });
  }
  return (
    <div className={exam.editor + ' ' + css.workspace}>
      <div className={exam.layout}>
        <div className={exam.info + ' ' + css.sidebar}>
          <div className={exam.heading}>
            <h2>Thông tin bài học</h2>
          </div>
          <label>
            Tiêu đề bài học *
            <input
              id="ws-title"
              aria-label="Tiêu đề"
              disabled={disabled}
              required
              maxLength={255}
              value={title}
              placeholder="Ví dụ: Thì hiện tại đơn"
              onChange={(e) => change(e.target.value, text)}
            />
          </label>
          {controls}
        </div>
        <section className={exam.parts + ' ' + css.body}>
          <div className={exam.heading}>
            <h2>Nội dung bài học</h2>
            <div className={css.tabs} role="group" aria-label="Chế độ hiển thị">
              <button
                type="button"
                aria-pressed={!preview && !source}
                onClick={() => {
                  setSource(false);
                  setPreview(false);
                }}
              >
                Soạn thảo
              </button>
              <button
                type="button"
                aria-pressed={!preview && source}
                onClick={() => {
                  setSource(true);
                  setPreview(false);
                }}
              >
                Markdown
              </button>
              <button
                type="button"
                aria-pressed={preview}
                onClick={() => {
                  if (!checkPreview || checkPreview()) setPreview(true);
                }}
              >
                Xem trước
              </button>
            </div>
          </div>
          {allowWordImport && (
            <LessonWordImport
              text={text}
              maxLength={maxLength}
              disabled={disabled}
              apply={(suggestion, markdown) => {
                change(title.trim() ? title : suggestion, markdown);
                setSource(false);
                setPreview(false);
                setLimit(false);
                setVersion((n) => n + 1);
              }}
            />
          )}
          {preview && (
            <div className={css.read}>
              <h2>{title}</h2>
              <SafeMarkdown text={text} />
            </div>
          )}
          <div hidden={preview}>
            {!source ? (
              <LessonRichEditor
                key={version}
                text={text}
                disabled={disabled}
                change={(v) => change(title, v)}
              />
            ) : (
              <>
                <div className={css.toolbar} role="group" aria-label="Định dạng Markdown">
                  {tools.map(([label, name, mark]) => (
                    <button
                      key={label}
                      type="button"
                      disabled={disabled}
                      title={name}
                      aria-label={name}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => format(mark)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <textarea
                  id="ws-contentMarkdown"
                  aria-label="Nội dung Markdown"
                  placeholder="Nhập nội dung bài học bằng Markdown…"
                  required={!preview}
                  disabled={disabled}
                  maxLength={maxLength}
                  value={text}
                  onChange={(e) => {
                    setLimit(false);
                    change(title, e.target.value);
                  }}
                  onKeyDown={(e) => {
                    const key = e.key.toLowerCase();
                    if ((e.ctrlKey || e.metaKey) && !e.altKey && (key === 'b' || key === 'i')) {
                      e.preventDefault();
                      format(key === 'b' ? '**' : '*');
                    }
                  }}
                />
              </>
            )}
          </div>
          <div className={css.count}>
            {(limit || text.length > maxLength) && (
              <strong role="alert">Vượt giới hạn ký tự. </strong>
            )}
            {text.length.toLocaleString('vi-VN')} / {maxLength.toLocaleString('vi-VN')} ký tự
          </div>
        </section>
      </div>
    </div>
  );
}

export function LessonReader({ text }: { text: string }) {
  const body = useRef<HTMLElement>(null);
  const [items, setItems] = useState<{ id: string; label: string; level: string }[]>([]);
  const [active, setActive] = useState('');
  useEffect(() => {
    const headings = Array.from(
      body.current!.querySelectorAll<HTMLElement>('h2[id],h3[id],h4[id]'),
    );
    setItems(headings.map((h) => ({ id: h.id, label: h.textContent ?? '', level: h.tagName })));
    if (!headings.length) return;
    function track() {
      let current = headings[0];
      for (const h of headings) {
        if (h.getBoundingClientRect().top > 130) break;
        current = h;
      }
      setActive(current.id);
    }
    track();
    window.addEventListener('scroll', track, true);
    return () => window.removeEventListener('scroll', track, true);
  }, [text]);
  return (
    <div className={css.reader}>
      {items.length > 0 && (
        <nav aria-label="Mục lục" className={css.toc}>
          <h2>Mục lục</h2>
          {items.map((i) => (
            <a
              key={i.id}
              href={'#' + i.id}
              data-level={i.level}
              aria-current={active === i.id ? 'location' : undefined}
            >
              {i.label}
            </a>
          ))}
        </nav>
      )}
      <article ref={body} className={css.read + ' ' + css.paper}>
        <SafeMarkdown text={text} />
      </article>
    </div>
  );
}

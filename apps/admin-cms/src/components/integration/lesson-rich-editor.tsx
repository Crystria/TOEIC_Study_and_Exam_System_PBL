'use client';

import { useEffect, useState } from 'react';
import { TableKit } from '@tiptap/extension-table';
import { LessonDocument } from './lesson-document';
import { Markdown } from '@tiptap/markdown';
import { EditorContent, useEditor, type Editor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { safeMarkdownHref } from '../../../../web/src/lib/learning/markdown';
import css from './lesson-workspace.module.css';

export function LessonRichEditor({
  text,
  change,
  disabled,
}: {
  text: string;
  change: (next: string) => void;
  disabled?: boolean;
}) {
  const [lesson] = useState(() => new LessonDocument(text));
  const [linkError, setLinkError] = useState(false);
  const editor = useEditor({
    immediatelyRender: false,
    shouldRerenderOnTransaction: true,
    extensions: [
      StarterKit.configure({
        link: { openOnClick: false, autolink: false, defaultProtocol: 'https' },
        trailingNode: false,
        strike: false,
        underline: false,
        horizontalRule: false,
        hardBreak: false,
      }),
      TableKit,
      Markdown,
    ],
    onBeforeCreate: ({ editor }) => {
      editor.options.content = lesson.open(editor);
    },
    editable: !disabled,
    editorProps: {
      attributes: {
        id: 'ws-contentMarkdown',
        role: 'textbox',
        'aria-multiline': 'true',
        'aria-label': 'Nội dung bài học',
        class: css.document,
      },
    },
    onCreate: ({ editor }) => lesson.remember(editor.state.doc),
    onUpdate: ({ editor }) => change(lesson.read(editor)),
  });
  useEffect(() => {
    if (editor && editor.isEditable === !!disabled) editor.setEditable(!disabled, false);
  }, [disabled, editor]);
  if (!editor) return <p role="status">Đang mở trình soạn thảo…</p>;
  function editLink(instance: Editor) {
    const url = window
      .prompt(
        'Nhập đường dẫn, hoặc để trống để gỡ liên kết.',
        instance.getAttributes('link').href ?? 'https://',
      )
      ?.trim();
    if (url === undefined) return;
    const chain = instance.chain().focus().extendMarkRange('link');
    setLinkError(false);
    if (!url) {
      chain.unsetLink().run();
      return;
    }
    if (!safeMarkdownHref(url) || url.includes(')')) {
      setLinkError(true);
      return;
    }
    if (instance.state.selection.empty && !instance.isActive('link')) {
      chain
        .insertContent({ type: 'text', text: url, marks: [{ type: 'link', attrs: { href: url } }] })
        .run();
    } else chain.setLink({ href: url }).run();
  }
  const tableActions: [string, () => void][] = [
    ['Thêm hàng', () => editor.chain().focus().addRowAfter().run()],
    ['Thêm cột', () => editor.chain().focus().addColumnAfter().run()],
    ['Xóa hàng', () => editor.chain().focus().deleteRow().run()],
    ['Xóa cột', () => editor.chain().focus().deleteColumn().run()],
    ['Xóa bảng', () => editor.chain().focus().deleteTable().run()],
  ];
  const actions = [
    ...([1, 2, 3] as const).map((level) => ({
      label: 'H' + level,
      name: 'Tiêu đề cấp ' + level,
      active: editor.isActive('heading', { level }),
      run: () => editor.chain().focus().toggleHeading({ level }).run(),
    })),
    {
      label: 'B',
      name: 'In đậm (Ctrl+B)',
      active: editor.isActive('bold'),
      run: () => editor.chain().focus().toggleBold().run(),
    },
    {
      label: 'I',
      name: 'In nghiêng (Ctrl+I)',
      active: editor.isActive('italic'),
      run: () => editor.chain().focus().toggleItalic().run(),
    },
    {
      label: '• ≡',
      name: 'Danh sách',
      active: editor.isActive('bulletList'),
      run: () => editor.chain().focus().toggleBulletList().run(),
    },
    {
      label: '1. ≡',
      name: 'Danh sách đánh số',
      active: editor.isActive('orderedList'),
      run: () => editor.chain().focus().toggleOrderedList().run(),
    },
    {
      label: '❝',
      name: 'Trích dẫn',
      active: editor.isActive('blockquote'),
      run: () => editor.chain().focus().toggleBlockquote().run(),
    },
    {
      label: 'Liên kết',
      name: 'Chỉnh sửa liên kết',
      active: editor.isActive('link'),
      run: () => editLink(editor),
    },
    {
      label: 'Bảng',
      name: 'Chèn bảng 3 hàng, 3 cột',
      active: editor.isActive('table'),
      blocked: editor.isActive('table'),
      run: () =>
        editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run(),
    },
    {
      label: '↶',
      name: 'Hoàn tác',
      active: undefined,
      run: () => editor.chain().focus().undo().run(),
    },
    {
      label: '↷',
      name: 'Làm lại',
      active: undefined,
      run: () => editor.chain().focus().redo().run(),
    },
  ];
  return (
    <>
      <div className={css.toolbar} role="group" aria-label="Định dạng văn bản">
        {actions.map((action) => (
          <button
            type="button"
            key={action.label}
            title={action.name}
            aria-label={action.name}
            aria-pressed={action.active}
            disabled={disabled || action.blocked}
            onMouseDown={(e) => e.preventDefault()}
            onClick={action.run}
          >
            {action.label}
          </button>
        ))}
      </div>
      {editor.isActive('table') && (
        <div className={css.tableTools} role="group" aria-label="Chỉnh sửa bảng">
          {tableActions.map(([label, run]) => (
            <button
              type="button"
              key={label}
              disabled={disabled}
              onMouseDown={(e) => e.preventDefault()}
              onClick={run}
            >
              {label}
            </button>
          ))}
        </div>
      )}
      {lesson.hasLiteral && (
        <p role="status" className={css.notice}>
          Một số đoạn được giữ nguyên văn để tránh mất định dạng. Bạn vẫn có thể sửa tại đây hoặc mở
          tab Markdown.
        </p>
      )}
      {linkError && <p role="alert">Đường dẫn không hợp lệ.</p>}
      <EditorContent editor={editor} className={css.read} />
    </>
  );
}

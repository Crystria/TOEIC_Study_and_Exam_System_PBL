import { forwardRef, useEffect, useImperativeHandle, useState } from 'react';
import { ResourceState, useResource } from '../../../../web/src/components/integration/shared';
import {
  uploadGroupImage,
  validateMediaFile,
  type PendingUpload,
} from '../../../../web/src/components/integration/media-upload';
import { bankApi } from '../../lib/integration/content-api';
import type { BankGroup } from '../../lib/questions/content-types';
import { groupTypeSuggestions } from '../../lib/questions/group-draft';
import css from './question-editor.module.css';

type Doc = { text: string; image?: BankGroup['assets'][number]; pending?: PendingUpload };
export type ReadingHandle = { save: () => Promise<boolean> };

function documents(g: BankGroup): Doc[] {
  const count = groupTypeSuggestions[7].indexOf(g.type) + 1;
  const blocks = g.passageText.split(/\r?\n\r?\n/);
  const docs: Doc[] = g.passageText.trim()
    ? (count > 1 && blocks.length === count ? blocks : [g.passageText]).map((text) => ({ text }))
    : [];
  const assets = g.assets
    .filter((a) => a.kind === 'TEXT' || a.kind === 'IMAGE')
    .sort((a, b) => a.orderNo - b.orderNo);
  // New mixed passages reserve two positions per document. Older imports use sequential assets.
  const paired =
    !docs.length &&
    assets.length > 0 &&
    assets.every((a) => a.orderNo <= count * 2 && a.orderNo % 2 === (a.kind === 'TEXT' ? 1 : 0));
  for (const a of assets) {
    const i = paired
      ? Math.floor((a.orderNo - 1) / 2)
      : docs.length - (a.kind === 'IMAGE' && docs.length && !docs[docs.length - 1].image ? 1 : 0);
    const d = (docs[i] ??= { text: '' });
    if (a.kind === 'TEXT') d.text = a.content ?? '';
    else d.image = a;
  }
  return docs.length ? Array.from(docs, (d) => d ?? { text: '' }) : [{ text: '' }];
}

function Passage({ doc, index, change }: { doc: Doc; index: number; change: (d: Doc) => void }) {
  const [preview, setPreview] = useState('');
  const [issue, setIssue] = useState('');
  useEffect(() => {
    if (!doc.pending) {
      setPreview('');
      return;
    }
    const url = URL.createObjectURL(doc.pending.file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [doc.pending]);
  const src = preview || doc.image?.url;
  const hasImage = doc.pending || doc.image;
  return (
    <div className={css.passage}>
      <label className="api-field">
        Đoạn văn {index + 1}
        <textarea
          rows={6}
          required={!hasImage}
          ref={(field) =>
            field?.setCustomValidity(
              !hasImage && !doc.text.trim() ? 'Nhập nội dung hoặc chọn ảnh cho đoạn này.' : '',
            )
          }
          value={doc.text}
          placeholder="Nhập nội dung hoặc chọn ảnh bên dưới"
          onChange={(e) => change({ ...doc, text: e.target.value })}
        />
      </label>
      {src && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt={`Ảnh đoạn văn ${index + 1}`} />
      )}
      <div className={css.imageActions}>
        <label>
          {hasImage ? 'Thay ảnh' : 'Thêm ảnh'}
          <input
            type="file"
            aria-label={`Chọn ảnh đoạn ${index + 1}`}
            accept="image/jpeg,image/png,image/webp"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (!file) return;
              const error = validateMediaFile(file, 'IMAGE');
              setIssue(error ?? '');
              if (!error) change({ ...doc, pending: { file, key: crypto.randomUUID() } });
            }}
          />
        </label>
        {hasImage && (
          <button
            type="button"
            onClick={() => {
              setIssue('');
              change(
                doc.pending && doc.image ? { ...doc, pending: undefined } : { text: doc.text },
              );
            }}
          >
            {doc.pending && doc.image ? 'Khôi phục ảnh cũ' : 'Gỡ ảnh'}
          </button>
        )}
      </div>
      {issue && <span role="alert">{issue}</span>}
    </div>
  );
}

function markers(text: string) {
  return (text.match(/\[\[\d+\]\]/g) ?? []).sort().join(' ');
}

export const ReadingEditor = forwardRef<
  ReadingHandle,
  { groupId: string; position?: number | null }
>(function ReadingEditor({ groupId, position }, ref) {
  const state = useResource('reading:' + groupId, (signal) => bankApi.group(groupId, signal));
  const [draft, setDraft] = useState<Doc[]>();
  const [saved, setSaved] = useState<BankGroup>();
  const g = saved ?? state.data;
  const [passage, setPassage] = useState<string>();
  const invalid =
    g?.part === 6 && passage !== undefined && markers(passage) !== markers(g.passageText);
  useImperativeHandle(ref, () => ({
    async save() {
      if (g?.part === 6) {
        if (passage === undefined || passage === g.passageText) return false;
        if (invalid) throw new Error('Vị trí trống không hợp lệ.');
        setSaved(await bankApi.updatePassage(groupId, passage));
        setPassage(undefined);
        return true;
      }
      if (!draft || !g) return false;
      const assets = g.assets.filter((a) => a.kind !== 'TEXT' && a.kind !== 'IMAGE');
      const plain =
        !draft.some((d) => d.pending || d.image) &&
        !g.assets.some((a) => a.kind === 'TEXT') &&
        (draft.length === 1 || !draft.some((d) => /\r?\n\r?\n/.test(d.text)));
      if (!plain) {
        for (const [i, d] of draft.entries()) {
          if (d.text.trim())
            assets.push({
              kind: 'TEXT',
              content: d.text,
              orderNo: i * 2 + 1,
              storageKey: null,
              url: null,
            });
          const key = d.pending ? await uploadGroupImage(groupId, d.pending) : d.image?.storageKey;
          if (key)
            assets.push({
              kind: 'IMAGE',
              storageKey: key,
              orderNo: i * 2 + 2,
              content: null,
              url: null,
            });
        }
      }
      const { part, type, instruction, transcript } = g;
      const updated = await bankApi.saveGroup(
        {
          part,
          type,
          instruction,
          transcript,
          passageText: plain ? draft.map((d) => d.text).join('\n\n') : '',
          assets,
        },
        [],
        groupId,
      );
      setSaved(updated);
      setDraft(undefined);
      return true;
    },
  }));
  if (!g) return <ResourceState {...state} retry={state.reload} />;
  if (g.part === 6)
    return (
      <section className={css.reading}>
        <h3>Đoạn văn Part 6 · {g.questionIds.length} câu hỏi</h3>
        <p>
          Đoạn văn dùng chung cho cả nhóm.{' '}
          {position && (
            <>
              Câu đang sửa ứng với <strong>{`[[${position}]]`}</strong>.{' '}
            </>
          )}
          Giữ mỗi ký hiệu trống đúng một lần.
        </p>
        <label className="api-field">
          Nội dung đoạn văn
          <textarea
            rows={10}
            required
            aria-invalid={invalid}
            value={passage ?? g.passageText}
            ref={(el) => el?.setCustomValidity(invalid ? 'Kiểm tra lại các vị trí trống.' : '')}
            onChange={(e) => setPassage(e.target.value)}
          />
        </label>
        {invalid && (
          <span role="alert">
            Cần giữ đủ các vị trí {markers(g.passageText)}, mỗi vị trí một lần.
          </span>
        )}
      </section>
    );
  const docs = draft ?? documents(g);
  return (
    <section className={css.reading}>
      <h3>Đoạn văn Part 7</h3>
      <p>
        Thay đổi áp dụng cho cả nhóm ({g.questionIds.length} câu hỏi). Mỗi đoạn cần có văn bản hoặc
        ảnh (JPG, PNG, WebP tối đa 2 MB).
      </p>
      <div>
        {docs.map((doc, i) => (
          <Passage
            key={i}
            doc={doc}
            index={i}
            change={(next) => setDraft(docs.map((d, j) => (i === j ? next : d)))}
          />
        ))}
      </div>
    </section>
  );
});

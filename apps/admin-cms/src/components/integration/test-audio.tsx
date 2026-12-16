'use client';
import { useEffect, useState } from 'react';
import { gateway } from '../../../../web/src/lib/integration/client';
import { record, mediaUrl, text } from '../../../../web/src/lib/integration/contracts';
import styles from './test-editor.module.css';

export type AudioSelection = { file: File; uploadedKey?: string } | null | undefined;

export async function uploadTestAudio(selection: AudioSelection) {
  // Undefined keeps the existing file, null explicitly detaches it.
  if (!selection) return selection;
  if (selection.uploadedKey) return selection.uploadedKey;
  const ticket = record(
    await gateway('tests/media/presign', {
      method: 'POST',
      body: {},
      idempotencyKey: crypto.randomUUID(),
    }),
  );
  const url = mediaUrl(ticket.postURL);
  const key = text(ticket.storageKey);
  if (!url) throw new Error('Missing upload URL');
  const form = new FormData();
  for (const [name, value] of Object.entries(record(ticket.formData)))
    form.append(name, text(value));
  form.append('file', selection.file);
  const response = await fetch(url, {
    method: 'POST',
    body: form,
    credentials: 'omit',
    redirect: 'error',
    signal: AbortSignal.timeout(900000),
  });
  if (!response.ok) throw new Error('Audio upload failed');
  selection.uploadedKey = key;
  return key;
}

export function TestAudio({
  existing,
  selection,
  change,
}: {
  existing?: string | null;
  selection: AudioSelection;
  change: (value: AudioSelection) => void;
}) {
  const [preview, setPreview] = useState('');
  const [issue, setIssue] = useState('');
  useEffect(() => {
    if (!selection) return;
    const url = URL.createObjectURL(selection.file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [selection]);
  const src = selection === undefined ? existing : selection ? preview : null;
  return (
    <div className={styles.fullAudio}>
      <label>
        Audio Full Test · Part 1–4
        <input
          type="file"
          accept=".mp3,audio/mpeg"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (!file) return;
            if (
              !/\.mp3$/i.test(file.name) ||
              file.type !== 'audio/mpeg' ||
              !file.size ||
              file.size > 150 * 1024 * 1024
            ) {
              setIssue('Chọn tệp MP3 hợp lệ, tối đa 150 MB.');
              return;
            }
            setIssue('');
            change({ file });
          }}
        />
      </label>
      <p>
        MP3 tùy chọn, tối đa 150 MB. Phát liền một lần khi thi Full Test. Giữ audio từng câu hoặc
        nhóm để luyện Part và xem đáp án.
      </p>
      {issue && <p role="alert">{issue}</p>}
      {selection && <strong>{selection.file.name}</strong>}
      {src && <audio aria-label="Nghe thử audio toàn đề" controls preload="metadata" src={src} />}
      {src && (
        <button
          type="button"
          onClick={() => {
            change(selection ? undefined : null);
            setIssue('');
          }}
        >
          {selection ? 'Bỏ tệp đã chọn' : 'Gỡ audio toàn đề'}
        </button>
      )}
      {existing && selection === null && (
        <button type="button" onClick={() => change(undefined)}>
          Khôi phục audio cũ
        </button>
      )}
    </div>
  );
}

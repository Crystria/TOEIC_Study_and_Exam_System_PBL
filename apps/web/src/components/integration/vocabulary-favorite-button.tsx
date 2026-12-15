'use client';

import { useRef, useState } from 'react';
import { failureMessage } from '@/lib/integration/client';

export function VocabularyFavoriteButton({
  favorite,
  name,
  onChange,
  iconOnly = false,
}: {
  favorite: boolean;
  name: string;
  onChange: (favorite: boolean) => Promise<unknown>;
  iconOnly?: boolean;
}) {
  const [saved, setSaved] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const pending = useRef(false);
  const selected = saved ?? favorite;
  const action = selected ? 'Bỏ yêu thích' : 'Thêm vào yêu thích';

  async function toggle() {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError('');
    try {
      await onChange(!selected);
      setSaved(!selected);
    } catch (error) {
      setError(failureMessage(error));
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  return (
    <span className={`vocabulary-favorite${iconOnly ? ' vocabulary-favorite-compact' : ''}`}>
      <button
        type="button"
        className="vocabulary-favorite-button"
        aria-label={`Yêu thích ${name}`}
        aria-pressed={selected}
        aria-busy={busy}
        title={action}
        disabled={busy}
        onClick={() => void toggle()}
      >
        <span aria-hidden="true">{selected ? '♥' : '♡'}</span>
        {!iconOnly && (selected ? 'Đã yêu thích' : action)}
      </button>
      {error && (
        <span className="vocabulary-action-error" role="alert">
          {error}
        </span>
      )}
    </span>
  );
}

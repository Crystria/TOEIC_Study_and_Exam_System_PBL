'use client';

import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { GatewayError } from '../../lib/integration/client';
import type { GuestCard } from '../../lib/integration/guest-flashcards';
import { Icon, type IconName } from '../ui/icon';
import { useDialogBackdropDismiss } from '../ui/use-dialog-backdrop-dismiss';

// An in-flight or unacknowledged submission may still return the cached score.
export function useGuestExpiry(expiresAt: string, paused: boolean, expire: () => void) {
  useEffect(() => {
    if (paused) return;
    const timeout = window.setTimeout(
      expire,
      Math.min(Date.parse(expiresAt) - Date.now(), 3_600_000),
    );
    return () => window.clearTimeout(timeout);
  }, [expiresAt, paused, expire]);
}

export function Confirmation({
  title,
  icon,
  label,
  cancel,
  children,
  onClose,
  onConfirm,
}: {
  title: string;
  icon: IconName;
  label: string;
  cancel: string;
  children: ReactNode;
  onClose: () => void;
  onConfirm: () => Promise<void>;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const lock = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const heading = useId();
  const close = () => {
    if (lock.current) return;
    dialog.current?.close();
    onClose();
  };
  const backdrop = useDialogBackdropDismiss(close);
  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);

  async function confirm() {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError('');
    try {
      await onConfirm();
    } catch (cause) {
      setError(
        cause instanceof GatewayError
          ? cause.message
          : 'Chưa nhận được dữ liệu hợp lệ. Hãy thử lại.',
      );
      lock.current = false;
      setBusy(false);
    }
  }

  return (
    <dialog
      ref={dialog}
      className="landing-dialog landing-panel"
      aria-labelledby={heading}
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
      {...backdrop}
    >
      <button
        type="button"
        className="landing-close"
        disabled={busy}
        aria-label="Đóng"
        onClick={close}
      >
        <Icon name="close" />
      </button>
      <span className="landing-badge">
        <Icon name={icon} width="26" height="26" />
      </span>
      <h2 id={heading}>{title}</h2>
      <p>{children}</p>
      {error && (
        <p className="guest-alert" role="alert">
          {error}
        </p>
      )}
      <div className="landing-actions">
        <button type="button" className="landing-btn" disabled={busy} onClick={confirm}>
          {busy ? 'Đang gửi…' : error ? 'Thử lại' : label}
          <Icon name={error ? 'refresh' : 'arrow'} />
        </button>
        <button
          type="button"
          className="landing-btn landing-outline"
          disabled={busy}
          onClick={close}
        >
          {cancel}
        </button>
      </div>
    </dialog>
  );
}

export function Pronunciation({ card }: { card: GuestCard }) {
  const audio = useRef<HTMLAudioElement>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const element = audio.current;
    return () => element?.pause();
  }, []);
  if (!card.audioUrl) return null;
  return (
    <span className="guest-audio">
      <audio ref={audio} src={card.audioUrl} preload="none" />
      <button
        type="button"
        aria-label="Nghe phát âm"
        title="Nghe phát âm"
        className="guest-icon"
        onClick={async () => {
          const element = audio.current;
          if (!element) return;
          setFailed(false);
          try {
            if (element.error) element.load();
            element.currentTime = 0;
            await element.play();
          } catch {
            setFailed(true);
          }
        }}
      >
        <Icon name="volume" />
      </button>
      {failed && <small role="status">Chưa phát được âm thanh.</small>}
    </span>
  );
}

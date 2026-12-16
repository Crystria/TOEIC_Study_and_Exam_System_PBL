'use client';
import { useEffect, useId, useRef, useState } from 'react';
import { Icon } from '../../../../web/src/components/ui/icon';
import { failureMessage } from '../../../../web/src/lib/integration/client';
import { cmsApi } from '../../lib/integration/repositories';
import styles from './notice-dialog.module.css';

type Notice =
  | { kind: 'used'; published: number; drafts: number }
  | { kind: 'confirm'; message: string; resolve: (confirmed: boolean) => void }
  | { kind: 'error'; message: string };

export function useQuestionRemoval() {
  const [notice, setNotice] = useState<Notice>();
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId();
  const description = useId();
  useEffect(() => {
    if (notice) dialog.current?.showModal();
  }, [notice]);

  async function removeQuestion(id: string, message: string) {
    try {
      const usage = await cmsApi.questionUsage(id);
      if (usage.published || usage.drafts) {
        setNotice({ kind: 'used', ...usage });
        return false;
      }
      const confirmed = await new Promise<boolean>((resolve) =>
        setNotice({ kind: 'confirm', message, resolve }),
      );
      return confirmed && (await cmsApi.archiveQuestion(id));
    } catch (error) {
      setNotice({ kind: 'error', message: failureMessage(error) });
      return false;
    }
  }

  const confirm = notice?.kind === 'confirm';
  const removalDialog = notice && (
    <dialog
      ref={dialog}
      className={styles.dialog}
      role="alertdialog"
      aria-labelledby={title}
      aria-describedby={description}
      onClose={(e) => {
        if (notice.kind === 'confirm') notice.resolve(e.currentTarget.returnValue === 'delete');
        setNotice(undefined);
      }}
    >
      <div className={styles.heading}>
        <span data-danger={confirm}>
          <Icon name={confirm ? 'trash' : 'info'} />
        </span>
        <h2 id={title}>{confirm ? 'Xóa khỏi ngân hàng?' : 'Không thể xóa câu hỏi'}</h2>
      </div>
      <div id={description} className={styles.body}>
        {notice.kind === 'used' ? (
          <>
            <p>Câu hỏi này đang được sử dụng trong</p>
            <div className={styles.counts}>
              {notice.published > 0 && <strong>{notice.published} đề đã xuất bản</strong>}
              {notice.drafts > 0 && <strong data-draft>{notice.drafts} bản nháp đã lưu</strong>}
            </div>
            <p>Hãy gỡ câu hỏi khỏi các đề trên và lưu thay đổi trước khi xóa khỏi ngân hàng.</p>
          </>
        ) : (
          <p>{notice.message}</p>
        )}
      </div>
      <div className={styles.buttons}>
        {confirm && (
          <button type="button" className={styles.cancel} onClick={() => dialog.current?.close()}>
            Hủy
          </button>
        )}
        <button
          type="button"
          className={styles.primary}
          data-danger={confirm}
          onClick={() => dialog.current?.close(confirm ? 'delete' : 'dismiss')}
        >
          {confirm ? 'Xóa câu hỏi' : 'Đã hiểu'}
        </button>
      </div>
    </dialog>
  );
  return { removeQuestion, removalDialog };
}

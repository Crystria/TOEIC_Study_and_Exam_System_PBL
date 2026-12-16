'use client';

import Link from 'next/link';
import { Icon } from '../../../../web/src/components/ui/icon';

const editLabel = 'Chỉnh sửa từ vựng';
const deleteLabel = 'Xóa từ vựng';

export function VocabularyActions({
  editHref,
  onDelete,
  busy,
  deleting,
  detach,
}: {
  editHref: string;
  onDelete: () => void;
  busy?: boolean;
  deleting?: boolean;
  detach?: boolean;
}) {
  const editIcon = <Icon name="pencil" />;
  const actionLabel = detach ? 'Gỡ từ khỏi chủ đề' : deleteLabel;
  const busyLabel = detach ? 'Đang gỡ từ khỏi chủ đề' : 'Đang xóa từ vựng';
  return (
    <>
      {busy ? (
        <span
          className="cms-vocabulary-icon-action"
          role="link"
          aria-disabled="true"
          aria-label={editLabel}
          title={editLabel}
        >
          {editIcon}
        </span>
      ) : (
        <Link
          className="cms-vocabulary-icon-action"
          href={editHref}
          aria-label={editLabel}
          title={editLabel}
        >
          {editIcon}
        </Link>
      )}
      <button
        type="button"
        className={
          detach
            ? 'cms-vocabulary-icon-action'
            : 'cms-vocabulary-icon-action cms-vocabulary-icon-delete'
        }
        aria-label={deleting ? busyLabel : actionLabel}
        title={actionLabel}
        disabled={busy}
        onClick={onDelete}
      >
        <Icon name={detach ? 'close' : 'trash'} />
      </button>
    </>
  );
}

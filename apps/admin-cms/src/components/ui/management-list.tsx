import Link from 'next/link';
import type { ReactNode } from 'react';
import styles from './management-list.module.css';

type Kind = 'tests' | 'lessons';
type Row = {
  id: string;
  title: string;
  href: string;
  status: string;
  editHref?: string;
  remove?: () => void;
  info?: string;
  testType?: 'Đề full' | 'Part';
  questions?: number;
};

export function ManagementHeading({
  kind,
  createHref,
  children,
}: {
  kind: Kind;
  createHref?: string;
  children: ReactNode;
}) {
  return (
    <div className={styles.heading}>
      <h1>{children}</h1>
      {createHref && (
        <Link className="api-primary-action" href={createHref}>
          <span aria-hidden="true">＋</span>
          {kind === 'tests' ? 'Tạo đề thi' : 'Tạo bài học'}
        </Link>
      )}
    </div>
  );
}

const paths = {
  view: 'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  edit: 'M15 5l4 4M4 16 17 3a2.83 2.83 0 0 1 4 4L8 20l-5 1 1-5Z',
  remove: 'M3 6h18M9 6V3h6v3M5 6l1 14a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1l1-14M10 10v7m4-7v7',
  busy: 'M12 3a9 9 0 1 1-9 9',
};
function Icon({ name }: { name: keyof typeof paths }) {
  return (
    <svg
      aria-hidden="true"
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={paths[name]} />
    </svg>
  );
}

function statusLabel(status: string) {
  switch (status) {
    case 'PUBLISHED':
      return 'Công khai';
    case 'DRAFT':
      return 'Bản nháp';
    case 'ARCHIVED':
      return 'Đã lưu trữ';
    case 'DELETED':
      return 'Đã xóa';
    default:
      return 'Chưa có trạng thái';
  }
}

export function ManagementList({
  kind,
  rows,
  total,
  deletingId,
  page,
  size,
  children,
}: {
  kind: Kind;
  rows: Row[];
  total: number;
  deletingId?: string | null;
  page?: number;
  size?: number;
  children?: ReactNode;
}) {
  if (!rows.length) return children ?? null;
  const tests = kind === 'tests';
  const noun = tests ? 'đề thi' : 'bài học';
  const start = page && size ? (page - 1) * size + 1 : 0;
  const label = 'Danh sách ' + noun;
  return (
    <section className={styles.list} aria-label={label}>
      <h2>
        {label} <span>({total})</span>
      </h2>
      <div className={styles.frame} data-kind={kind}>
        <div className={styles.header} aria-hidden="true">
          <span>Tên {noun}</span>
          {tests && <span>Loại đề</span>}
          {tests && <span>Số câu</span>}
          <span>Thao tác</span>
        </div>
        <ul>
          {rows.map((row) => {
            const deleting = deletingId === row.id;
            const deleteLabel = deleting ? 'Đang xóa…' : 'Xóa ' + noun;
            return (
              <li className={styles.row} key={row.id}>
                <div className={styles.identity}>
                  <Link className={styles.name} href={row.href} title={row.title}>
                    {row.title}
                  </Link>
                  <span className={styles.badge} data-status={row.status}>
                    {statusLabel(row.status)}
                  </span>
                  {row.info && (
                    <span className={styles.info} title={row.info}>
                      {row.info}
                    </span>
                  )}
                </div>
                {tests && <span className={styles.testType}>{row.testType}</span>}
                {tests && <span className={styles.count}>{row.questions} câu</span>}
                <div
                  className={styles.actions}
                  role="group"
                  aria-label={'Thao tác với ' + row.title}
                >
                  <Link href={row.href} aria-label="Xem chi tiết" title="Xem chi tiết">
                    <Icon name="view" />
                  </Link>
                  {row.editHref && (
                    <Link href={row.editHref} aria-label="Chỉnh sửa" title="Chỉnh sửa">
                      <Icon name="edit" />
                    </Link>
                  )}
                  {row.remove && (
                    <button
                      type="button"
                      className={styles.delete}
                      aria-label={deleteLabel}
                      title={deleteLabel}
                      disabled={!!deletingId}
                      onClick={row.remove}
                    >
                      <Icon name={deleting ? 'busy' : 'remove'} />
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </div>
      {children && (
        <div className={styles.footer}>
          {start > 0 && (
            <span>
              Hiển thị {start}–{start + rows.length - 1} trên {total} {noun}
            </span>
          )}
          {children}
        </div>
      )}
    </section>
  );
}

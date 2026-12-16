import Link from 'next/link';
import type { ReactNode } from 'react';

import { Icon } from '../ui/icon';

export function GrammarTable({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grammar-list">
      <table aria-label={label}>
        <thead>
          <tr>
            <th scope="col">Tên bài học</th>
            <th scope="col">Thao tác</th>
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

type GrammarRowProps = {
  title: string;
  children?: ReactNode;
} & (
  | { href: string; action?: string }
  | { onView: () => void; onEdit: () => void; onDelete: () => void }
);

export function GrammarRow(props: GrammarRowProps) {
  const { title, children } = props;
  const action = 'href' in props ? (props.action ?? 'Xem bài') : 'Xem bài';
  return (
    <tr>
      <th scope="row">
        {'href' in props ? (
          <Link className="grammar-title" href={props.href}>
            {title}
          </Link>
        ) : (
          <button
            type="button"
            className="grammar-title"
            aria-haspopup="dialog"
            onClick={props.onView}
          >
            {title}
          </button>
        )}
        {children}
      </th>
      <td>
        <div className="grammar-actions">
          {'href' in props ? (
            <Link href={props.href} title={action} aria-label={`${action}: ${title}`}>
              <Icon name="eye" />
            </Link>
          ) : (
            <>
              <button
                type="button"
                className="grammar-action"
                title="Xem bài"
                aria-label={`Xem bài ${title}`}
                aria-haspopup="dialog"
                onClick={props.onView}
              >
                <Icon name="eye" />
              </button>
              <button
                type="button"
                className="grammar-action"
                title="Sửa bài"
                aria-label={`Sửa bài ${title}`}
                aria-haspopup="dialog"
                onClick={props.onEdit}
              >
                <Icon name="pencil" />
              </button>
              <button
                type="button"
                className="grammar-delete"
                title="Xóa bài"
                aria-label={`Xóa bài ${title}`}
                aria-haspopup="dialog"
                onClick={props.onDelete}
              >
                <Icon name="trash" />
              </button>
            </>
          )}
        </div>
      </td>
    </tr>
  );
}

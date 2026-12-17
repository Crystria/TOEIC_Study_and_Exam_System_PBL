'use client';
import Link from 'next/link';
import styles from '../ui/management-list.module.css';

export function ManagementSearch({
  value,
  change,
  className,
  placeholder,
  compact = false,
}: {
  value: string;
  change: (value: string, data: FormData) => void;
  className?: string;
  placeholder?: string;
  compact?: boolean;
}) {
  return (
    <form
      className={className ? `api-search-form ${className}` : 'api-search-form'}
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        change(String(data.get('keyword') ?? '').trim(), data);
      }}
    >
      <label className="api-field">
        {compact ? (
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
          >
            <circle cx="10.5" cy="10.5" r="7.5" />
            <path d="m16 16 5 5" />
          </svg>
        ) : (
          'Từ khóa'
        )}
        <input
          aria-label={compact ? 'Từ khóa' : undefined}
          key={value}
          name="keyword"
          type="search"
          defaultValue={value}
          placeholder={placeholder}
        />
      </label>
      <button type="submit">Tìm kiếm</button>
    </form>
  );
}

export function PublicationSearch({
  params,
  update,
  resetHref,
}: {
  params: URLSearchParams;
  update: (key: string, value: string) => void;
  resetHref: string;
}) {
  const status = params.get('status') ?? '';
  const keyword = params.get('keyword') ?? '';
  const placeholder =
    resetHref === '/tests' ? 'Tìm theo tên hoặc mã đề thi…' : 'Tìm theo tên bài học…';
  return (
    <div className={styles.searchPanel}>
      <form
        role="search"
        className={styles.search}
        onSubmit={(event) => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          const selected = String(data.get('status') ?? '');
          if (selected) params.set('status', selected);
          else params.delete('status');
          update('keyword', String(data.get('keyword') ?? '').trim());
        }}
      >
        <label className={styles.field}>
          <svg aria-hidden="true" viewBox="0 0 24 24">
            <circle cx="10.5" cy="10.5" r="7.5" />
            <path d="m16 16 5 5" />
          </svg>
          <input
            type="search"
            aria-label="Từ khóa"
            name="keyword"
            key={keyword}
            defaultValue={keyword}
            placeholder={placeholder}
          />
        </label>
        <label className={styles.field}>
          <svg aria-hidden="true" viewBox="0 0 24 24">
            <path d="M3 5h18l-7 8v5l-4 2v-7Z" />
          </svg>
          <select aria-label="Trạng thái" key={status} name="status" defaultValue={status}>
            <option value="">Tất cả trạng thái</option>
            <option value="PUBLISHED">Công khai</option>
            <option value="DRAFT">Bản nháp</option>
          </select>
          <svg aria-hidden="true" viewBox="0 0 24 24">
            <path d="m6 9 6 6 6-6" />
          </svg>
        </label>
        <button className={styles.submit} type="submit">
          Tìm kiếm
        </button>
        {(keyword || status) && (
          <Link
            href={resetHref}
            aria-label="Đặt lại bộ lọc"
            title="Đặt lại bộ lọc"
            className={styles.reset}
          >
            <svg aria-hidden="true" viewBox="0 0 24 24">
              <path d="M3 4v6h6M3.5 10a8.5 8.5 0 1 1 1 7" />
            </svg>
            Đặt lại
          </Link>
        )}
      </form>
    </div>
  );
}

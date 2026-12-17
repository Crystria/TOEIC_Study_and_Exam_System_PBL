'use client';

import '../../styles/library-toolbar.css';
import { type ReactNode, useState } from 'react';

export function SearchForm({
  children,
  filters,
  title,
  total,
  unit,
  placeholder,
  value,
  onSearch,
  onInput,
}: {
  children?: ReactNode;
  filters?: ReactNode;
  title: string;
  total?: number;
  unit: string;
  placeholder: string;
  value: string;
  onInput?: (value: string) => void;
  onSearch: (value: string) => void;
}) {
  const [draft, setDraft] = useState(value);
  return (
    <div className="library-toolbar">
      <div className="library-title">
        <h2>
          {title}{' '}
          {total !== undefined && (
            <span>
              {total.toLocaleString('vi-VN')} {unit}
            </span>
          )}
        </h2>
        {children}
      </div>
      {filters}
      <form
        className="api-search-form"
        onSubmit={(event) => {
          event.preventDefault();
          onSearch(draft.trim());
        }}
      >
        <label className="api-field">
          Từ khóa
          <input
            type="search"
            placeholder={placeholder}
            value={draft}
            onChange={(event) => {
              setDraft(event.target.value);
              onInput?.(event.target.value);
            }}
          />
        </label>
        <button type="submit">Tìm kiếm</button>
      </form>
    </div>
  );
}

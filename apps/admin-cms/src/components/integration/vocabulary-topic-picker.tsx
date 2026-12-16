'use client';

import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { useResource } from '../../../../web/src/components/integration/shared';
import { contentApi } from '../../lib/integration/content-api';

export type VocabularyTopicOption = { id: string; title: string };

function nameKey(name: string) {
  return name.normalize('NFC').trim().toLocaleLowerCase('vi');
}

export function VocabularyTopicPicker({
  value,
  change,
  invalid,
  describedBy,
  label = 'Chủ đề',
  options: suppliedOptions,
}: {
  value: string;
  change: (id: string, title?: string) => void;
  invalid?: boolean;
  describedBy?: string;
  label?: string;
  options?: readonly VocabularyTopicOption[];
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const [choice, setChoice] = useState<VocabularyTopicOption>();
  const [open, setOpen] = useState(false);
  const [highlighted, setHighlighted] = useState<string>();
  const [search, setSearch] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const inputId = useId();
  const resultsId = `${inputId}-results`;
  const keyword = draft?.trim() ?? '';

  useEffect(() => {
    const timer = window.setTimeout(() => setSearch(keyword), 160);
    return () => window.clearTimeout(timer);
  }, [keyword]);

  const topics = useResource(`vocabulary-topic-options:${search}`, async (signal) => {
    if (suppliedOptions) return;
    const params = new URLSearchParams({ keyword: search, page: '1', size: '50' });
    const page = await contentApi.list('topics', params, signal);
    return { ...page, items: page.items.filter((topic) => !topic.deleted) };
  });
  const options = suppliedOptions
    ? suppliedOptions.filter((topic) => nameKey(topic.title).includes(nameKey(keyword)))
    : keyword === search
      ? topics.data?.items
      : undefined;
  const hasMore = !suppliedOptions && !!topics.data && topics.data.total > topics.data.size;
  const currentChoice =
    value && value === choice?.id
      ? choice
      : (suppliedOptions ?? topics.data?.items)?.find((topic) => topic.id === value);

  useEffect(() => {
    if (!keyword || !options?.length || hasMore) return;
    const exact = options.filter((topic) => nameKey(topic.title) === nameKey(keyword));
    const match = exact.length === 1 ? exact[0] : undefined;
    if (!match || match.id === value) return;
    setChoice(match);
    if (document.activeElement !== inputRef.current) setDraft(null);
    change(match.id, match.title);
  }, [change, hasMore, keyword, options, value]);

  function choose(topic: VocabularyTopicOption) {
    setChoice(topic);
    setDraft(null);
    setOpen(false);
    setHighlighted(undefined);
    change(topic.id, topic.title);
  }

  function handleKeys(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing) return;
    if (event.key === 'Escape' && open) {
      event.preventDefault();
      setOpen(false);
      setHighlighted(undefined);
      return;
    }
    if (event.key !== 'Enter' && event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    const active = options?.findIndex((topic) => topic.id === highlighted) ?? -1;
    if (event.key === 'Enter') {
      if (open && options?.length && active >= 0) {
        event.preventDefault();
        choose(options[active]);
      } else if (open && keyword) {
        event.preventDefault();
        const exact = options?.filter((topic) => nameKey(topic.title) === nameKey(keyword));
        if (exact?.length === 1) choose(exact[0]);
      }
      return;
    }
    event.preventDefault();
    setOpen(true);
    if (!options?.length) return;
    const next =
      event.key === 'ArrowDown'
        ? (active + 1) % options.length
        : active <= 0
          ? options.length - 1
          : active - 1;
    setHighlighted(options[next].id);
  }

  const activeId =
    open && options?.some((topic) => topic.id === highlighted)
      ? `${resultsId}-${highlighted}`
      : undefined;
  useEffect(() => {
    if (activeId) document.getElementById(activeId)?.scrollIntoView({ block: 'nearest' });
  }, [activeId]);

  return (
    <div className="api-field cms-vocabulary-topic-picker">
      <label htmlFor={inputId}>
        {label} <span aria-hidden="true">*</span>
      </label>
      <input
        id={inputId}
        ref={inputRef}
        name="topicId"
        type="text"
        role="combobox"
        aria-required="true"
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        aria-autocomplete="list"
        aria-expanded={open}
        aria-controls={open ? resultsId : undefined}
        aria-activedescendant={activeId}
        autoComplete="off"
        placeholder="Tìm theo tên chủ đề"
        value={draft ?? currentChoice?.title ?? ''}
        maxLength={255}
        onFocus={() => setOpen(true)}
        onClick={() => setOpen(true)}
        onBlur={() => {
          setOpen(false);
          setHighlighted(undefined);
          if (value) setDraft(null);
        }}
        onChange={(event) => {
          setDraft(event.target.value);
          setOpen(true);
          setHighlighted(undefined);
          if (value) change('');
        }}
        onKeyDown={handleKeys}
      />
      {open && (
        <div className="cms-vocabulary-topic-results">
          <ul role="listbox" id={resultsId} aria-label="Chủ đề phù hợp">
            {options?.map((topic) => (
              <li key={topic.id} role="presentation">
                <button
                  type="button"
                  className="cms-vocabulary-topic-option"
                  id={`${resultsId}-${topic.id}`}
                  role="option"
                  tabIndex={-1}
                  aria-selected={topic.id === (highlighted ?? value)}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => choose(topic)}
                >
                  {topic.title}
                </button>
              </li>
            ))}
          </ul>
          {topics.error && keyword === search ? (
            <p role="alert">Chưa tải được danh sách chủ đề.</p>
          ) : !options ? (
            <p role="status">Đang tìm chủ đề…</p>
          ) : !options.length ? (
            <p role="status">Không tìm thấy chủ đề phù hợp.</p>
          ) : hasMore ? (
            <p role="status">Nhập thêm ký tự để thu hẹp kết quả.</p>
          ) : null}
        </div>
      )}
    </div>
  );
}

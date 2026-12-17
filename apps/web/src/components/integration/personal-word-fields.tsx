import type { Ref } from 'react';
import type { WordDraft } from '../../lib/learning/personal-word-queue';

export function PersonalWordFields({
  inputRef,
  draft,
  change,
  invalid = [],
}: {
  inputRef?: Ref<HTMLInputElement>;
  draft: WordDraft;
  change: (next: WordDraft) => void;
  invalid?: string[];
}) {
  function fields(name: keyof WordDraft) {
    return {
      name,
      value: draft[name],
      'aria-invalid': invalid.includes(name),
      maxLength: name === 'word' || name === 'phonetic' ? 255 : 10000,
      onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
        change({ ...draft, [name]: e.target.value });
      },
    };
  }
  return (
    <>
      {' '}
      <label className="api-field">
        Từ vựng *
        <input ref={inputRef} required placeholder="Ví dụ: itinerary" {...fields('word')} />
      </label>
      <label className="api-field">
        Phiên âm
        <input placeholder="/aɪˈtɪnərəri/" {...fields('phonetic')} />
      </label>
      <label className="api-field">
        Nghĩa tiếng Việt *
        <textarea required rows={2} placeholder="Lịch trình" {...fields('definition')} />
      </label>
      <label className="api-field">
        Ví dụ
        <textarea rows={2} placeholder="Please check your itinerary." {...fields('example')} />
      </label>
    </>
  );
}

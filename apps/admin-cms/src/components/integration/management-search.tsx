'use client';

export function ManagementSearch({
  value,
  change,
  className,
  placeholder,
}: {
  value: string;
  change: (value: string) => void;
  className?: string;
  placeholder?: string;
}) {
  return (
    <form
      className={className ? `api-search-form ${className}` : 'api-search-form'}
      onSubmit={(event) => {
        event.preventDefault();
        change(String(new FormData(event.currentTarget).get('keyword') ?? '').trim());
      }}
    >
      <label className="api-field">
        Từ khóa
        <input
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

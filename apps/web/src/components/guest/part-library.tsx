'use client';

import { SearchForm } from '../integration/search-form';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { GatewayError } from '../../lib/integration/client';
import {
  guestPart,
  partMinutes,
  type GuestTest,
  type GuestExam,
  type TestPart,
} from '../../lib/integration/guest-part';
import { MemberAction } from '../home/public-page';
import { useResource } from '../integration/shared';
import { Icon } from '../ui/icon';
import { NumberedPagination } from '../ui/numbered-pagination';

export type LibrarySearch = { page: number; keyword: string };

function LoadFailure({ cause, retry }: { cause: unknown; retry: () => void }) {
  return (
    <div className="landing-panel part-empty" role="alert">
      <p>
        {cause instanceof GatewayError
          ? cause.message
          : 'Không thể tải dữ liệu đề thi. Vui lòng thử lại.'}
      </p>
      <button type="button" className="landing-btn" onClick={retry}>
        Thử lại
      </button>
    </div>
  );
}

export function PartLibrary({
  member,
  initial,
  onSelect,
}: {
  member: boolean;
  initial: LibrarySearch;
  onSelect: (test: GuestTest, search: LibrarySearch) => void;
}) {
  const [search, setSearch] = useState(initial);
  const [input, setInput] = useState(initial.keyword);
  const { page, keyword } = search;
  const pending = input.trim() !== keyword;
  const { data, loading, cause, reload } = useResource(
    'guest-tests:' + page + ':' + keyword,
    (signal) => guestPart.tests(page, keyword, signal),
  );
  useEffect(() => {
    if (!pending) return;
    const timeout = window.setTimeout(() => setSearch({ page: 1, keyword: input.trim() }), 300);
    return () => window.clearTimeout(timeout);
  }, [pending, input]);

  function changePage(page: number) {
    setSearch({ keyword, page });
    window.scrollTo(0, 0);
  }

  return (
    <>
      <Link className="landing-link part-back" href="/">
        <Icon name="arrow" />
        Trang chủ
      </Link>
      <div className="landing-heading">
        <div>
          <h1 tabIndex={-1}>Thư viện đề thi</h1>
          <p>Chọn một đề, sau đó chọn một Part bạn muốn luyện.</p>
        </div>
        <MemberAction
          member={member}
          className="landing-link"
          action="thi thử Full Test"
          href="/exam"
        >
          <Icon name={member ? 'clipboard' : 'lock'} width="16" height="16" />
          Thi Full Test
        </MemberAction>
      </div>
      <SearchForm
        title="Danh sách đề"
        total={pending ? undefined : data?.total}
        unit="đề"
        placeholder="Tìm theo tên đề thi"
        value={initial.keyword}
        onInput={setInput}
        onSearch={(value) => setSearch({ keyword: value, page: 1 })}
      />
      {pending || loading ? (
        <p role="status">Đang tải đề thi…</p>
      ) : !data ? (
        <LoadFailure cause={cause} retry={reload} />
      ) : data.items.length ? (
        <>
          <div className="part-list">
            {data.items.map((test) => {
              const number = test.title.match(/\btest\s*(\d{1,3})\b/i)?.[1];
              return (
                <button
                  key={test.testId}
                  type="button"
                  className="landing-panel guest-test-row"
                  onClick={() => onSelect(test, search)}
                >
                  <span className="part-cover" aria-hidden="true">
                    {number ? (
                      <>
                        <b>TEST</b>
                        {number.padStart(2, '0')}
                      </>
                    ) : (
                      <Icon name="clipboard" width="30" height="30" />
                    )}
                  </span>
                  <span>
                    <strong>{test.title}</strong>
                    <small>Xem các Part khả dụng</small>
                  </span>
                  <Icon name="chevron" />
                </button>
              );
            })}
          </div>
          <NumberedPagination
            page={data.page}
            totalPages={Math.ceil(data.total / data.size)}
            onPage={changePage}
          />
        </>
      ) : (
        <div className="landing-panel part-empty" role="status">
          <p>
            {page > 1
              ? 'Trang này không còn đề thi.'
              : keyword
                ? 'Không tìm thấy đề phù hợp. Hãy thử từ khóa khác.'
                : 'Thư viện hiện chưa có đề thi.'}
          </p>
          {page > 1 && (
            <button type="button" className="landing-btn" onClick={() => changePage(1)}>
              Về trang đầu
            </button>
          )}
        </div>
      )}
      <div className="part-extra">
        <span className="landing-note">
          <Icon name="info" width="16" height="16" />
          Kết quả chỉ có trong lượt thi này.
        </span>
        <MemberAction
          member={member}
          className="landing-link"
          action="xem lịch sử làm bài"
          href="/history"
        >
          <Icon name={member ? 'clock' : 'lock'} width="16" height="16" />
          Lịch sử làm bài
        </MemberAction>
      </div>
    </>
  );
}

const partNames = [
  'Mô tả tranh',
  'Hỏi đáp',
  'Đoạn hội thoại',
  'Bài nói ngắn',
  'Hoàn thành câu',
  'Hoàn thành đoạn văn',
  'Đọc hiểu',
];

function PartChoices({
  parts,
  selected,
  choose,
  busy,
}: {
  parts: TestPart[];
  selected: number | undefined;
  choose: (part: number) => void;
  busy: boolean;
}) {
  return (
    <fieldset className="part-choices" disabled={busy}>
      <legend className="sr-only">Chọn một Part</legend>
      {['Listening', 'Reading'].map((group, index) => (
        <div key={group}>
          <h2>
            <Icon name={index === 0 ? 'headphones' : 'book'} />
            {group}
          </h2>
          {parts
            .filter((item) => (index === 0 ? item.part <= 4 : item.part >= 5))
            .map((item) => (
              <label key={item.part} className="landing-panel part-choice">
                <input
                  type="radio"
                  name="part"
                  value={item.part}
                  disabled={!item.available}
                  checked={selected === item.part}
                  onChange={() => choose(item.part)}
                />
                <strong>Part {item.part}</strong>
                <span>{partNames[item.part - 1]}</span>
                <small>{item.available ? item.totalQuestions + ' câu' : 'Chưa sẵn sàng'}</small>
              </label>
            ))}
        </div>
      ))}
    </fieldset>
  );
}

export function PartSetup({
  member,
  test,
  onBack,
  onStart,
}: {
  member: boolean;
  test: GuestTest;
  onBack: () => void;
  onStart: (exam: GuestExam) => void;
}) {
  const { data, loading, cause, reload } = useResource('guest-parts:' + test.testId, (signal) =>
    guestPart.parts(test.testId, signal),
  );
  const [part, setPart] = useState<number>();
  const [minutes, setMinutes] = useState<number>(partMinutes.initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [removed, setRemoved] = useState(false);
  const lock = useRef(false);
  const selected = data?.find((item) => item.part === part && item.available);
  const missing = removed || (cause instanceof GatewayError && cause.status === 404);
  const available = data?.some((item) => item.available);

  async function start() {
    if (!selected || lock.current) return;
    lock.current = true;
    setBusy(true);
    setError('');
    try {
      onStart(await guestPart.start(test.testId, selected, minutes));
    } catch (e) {
      if (e instanceof GatewayError && e.status === 404) {
        setRemoved(true);
      } else if (e instanceof GatewayError && e.status === 409) {
        setPart(undefined);
        setError(e.message);
        reload();
      } else {
        setError(
          e instanceof GatewayError ? e.message : 'Chưa nhận được đề thi hợp lệ. Hãy thử lại.',
        );
      }
      lock.current = false;
      setBusy(false);
    }
  }

  return (
    <>
      <button type="button" className="landing-link part-back" disabled={busy} onClick={onBack}>
        <Icon name="arrow" />
        Thư viện đề thi
      </button>
      <h1 tabIndex={-1}>{test.title}</h1>
      <p className="part-lead">
        Chọn một Part và thời gian làm bài. Khi tải lại hoặc rời trang, bạn sẽ mất lượt thi này.
      </p>
      {missing ? (
        <div className="landing-panel part-empty" role="alert">
          <p>Đề thi này không còn khả dụng. Hãy chọn đề khác.</p>
          <button type="button" className="landing-btn" onClick={onBack}>
            Chọn đề khác
          </button>
        </div>
      ) : loading ? (
        <p role="status">Đang kiểm tra các Part…</p>
      ) : !data ? (
        <LoadFailure cause={cause} retry={reload} />
      ) : (
        <div className="part-setup">
          <PartChoices
            parts={data}
            selected={part}
            choose={(value) => {
              setPart(value);
              setError('');
            }}
            busy={busy}
          />
          <aside className="landing-panel part-settings">
            <h2>Thiết lập lượt thi</h2>
            {available ? (
              <>
                <p aria-live="polite">
                  {selected
                    ? 'Part ' + selected.part + ' · ' + selected.totalQuestions + ' câu'
                    : 'Hãy chọn một Part để bắt đầu.'}
                </p>
                <hr />
                <strong>Thời gian làm bài</strong>
                <div className="part-duration">
                  <button
                    type="button"
                    aria-label="Giảm 5 phút"
                    disabled={busy || minutes <= partMinutes.min}
                    onClick={() => setMinutes(minutes - 5)}
                  >
                    −
                  </button>
                  <output>{minutes} phút</output>
                  <button
                    type="button"
                    aria-label="Thêm 5 phút"
                    disabled={busy || minutes >= partMinutes.max}
                    onClick={() => setMinutes(minutes + 5)}
                  >
                    +
                  </button>
                </div>
                <button
                  type="button"
                  className="landing-btn"
                  disabled={busy || !selected}
                  onClick={start}
                >
                  {busy ? 'Đang tải bài thi…' : 'Bắt đầu thi'}
                  <Icon name="arrow" />
                </button>
                {error && <p role="alert">{error}</p>}
                <p>
                  Nộp bài để xem số câu đúng, sai, bỏ trống và tỷ lệ đúng. Kết quả chỉ có trong lượt
                  này.
                </p>
              </>
            ) : (
              <>
                <p role="status">Đề này chưa có Part nào sẵn sàng. Hãy chọn đề khác.</p>
                <button type="button" className="landing-btn" onClick={onBack}>
                  Chọn đề khác
                </button>
              </>
            )}
            <hr />
            <MemberAction
              member={member}
              className="landing-link"
              action="luyện nhiều Part"
              href="/practice"
            >
              <Icon name={member ? 'layers' : 'lock'} width="16" height="16" />
              Luyện nhiều Part
            </MemberAction>
          </aside>
        </div>
      )}
    </>
  );
}

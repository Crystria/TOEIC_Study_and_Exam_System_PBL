'use client';

import Link from 'next/link';
import { useState } from 'react';
import { GatewayError } from '../../lib/integration/client';
import {
  guestFlashcards,
  type GuestDeck,
  type GuestTopic,
} from '../../lib/integration/guest-flashcards';
import { MemberAction } from '../home/public-page';
import { useResource } from '../integration/shared';
import { Icon } from '../ui/icon';
import { NumberedPagination } from '../ui/numbered-pagination';
import { Confirmation } from './flashcard-controls';

const symbols = ['book', 'target', 'pencil', 'headphones', 'clipboard', 'sparkles'] as const;

function TopicArt({ name, index }: { name: string; index: number }) {
  const icon = /office|văn phòng/i.test(name) ? 'briefcase' : symbols[index % symbols.length];
  return (
    <span className="guest-topic-art" aria-hidden="true">
      <svg viewBox="0 0 190 124">
        <circle cx="24" cy="28" r="5" fill="currentColor" opacity=".45" />
        <path d="M163 33q0 9 9 10-9 0-9 10 0-10-9-10 9-1 9-10" fill="currentColor" />
        <rect
          x="47"
          y="18"
          width="103"
          height="78"
          rx="11"
          transform="rotate(10 99 57)"
          fill="currentColor"
          opacity=".4"
        />
        <rect x="40" y="29" width="108" height="77" rx="10" fill="currentColor" />
        <path d="M47 96h94" stroke="#000" strokeWidth="3" opacity=".1" />
        <Icon name={icon} x="71" y="42" width="46" height="46" color="white" />
      </svg>
    </span>
  );
}

export function FlashcardTopics({
  member,
  onStart,
}: {
  member: boolean;
  onStart: (deck: GuestDeck) => void;
}) {
  const [page, setPage] = useState(1);
  const [topic, setTopic] = useState<GuestTopic>();
  const [message, setMessage] = useState('');
  const { data, loading, error, reload } = useResource('guest-topics:' + page, (signal) =>
    guestFlashcards.topics(page, signal),
  );

  async function start() {
    if (!topic) return;
    try {
      onStart(await guestFlashcards.start(topic));
    } catch (cause) {
      if (!(cause instanceof GatewayError) || ![404, 409].includes(cause.status)) throw cause;
      setTopic(undefined);
      setMessage(cause.message);
      reload();
      window.scrollTo(0, 0);
    }
  }

  function changePage(next: number) {
    setMessage('');
    setPage(next);
    window.scrollTo(0, 0);
  }

  return (
    <>
      <Link className="landing-link guest-back" href="/">
        <Icon name="arrow" />
        Trang chủ
      </Link>
      <h1 tabIndex={-1}>Bạn muốn học chủ đề nào?</h1>
      <p className="guest-lead">
        Học ngẫu nhiên 20 từ trong một chủ đề, sau đó làm quiz với chính 20 từ vừa học.
      </p>
      {message && (
        <p className="guest-alert" role="alert">
          {message}
        </p>
      )}
      {loading && <p role="status">Đang tải chủ đề…</p>}
      {error && (
        <div className="landing-panel guest-empty" role="alert">
          <p>{error}</p>
          <button className="landing-btn" type="button" onClick={reload}>
            Thử lại
          </button>
        </div>
      )}
      {data &&
        (data.items.length ? (
          <>
            <div className="landing-grid guest-topics">
              {data.items.map((item, index) => (
                <button
                  key={item.topicId}
                  className="landing-panel guest-topic"
                  type="button"
                  aria-haspopup="dialog"
                  onClick={() => setTopic(item)}
                >
                  <TopicArt name={item.topicName} index={index} />
                  <strong>{item.topicName}</strong>
                  <small>20 từ · 20 câu quiz</small>
                  <Icon name="arrow" />
                </button>
              ))}
            </div>
            <NumberedPagination
              page={data.page}
              totalPages={Math.ceil(data.total / data.size)}
              onPage={changePage}
            />
          </>
        ) : (
          <div className="landing-panel guest-empty" role="status">
            <p>
              {page > 1
                ? 'Trang này không còn chủ đề nào.'
                : 'Hiện chưa có chủ đề nào đủ 20 từ để học thử.'}
            </p>
            {page > 1 ? (
              <button type="button" className="landing-btn" onClick={() => changePage(1)}>
                Về trang đầu
              </button>
            ) : (
              <Link href="/" className="landing-btn">
                Về trang chủ
              </Link>
            )}
          </div>
        ))}
      <div className="guest-between guest-topics-footer">
        <span className="landing-note">
          <Icon name="info" width="16" height="16" />
          Tiến độ chỉ có trong lượt học này.
        </span>
        <MemberAction
          member={member}
          href="/study/vocabulary?library=personal"
          action="mở thư viện từ vựng cá nhân"
          className="landing-link"
        >
          <Icon name={member ? 'book' : 'lock'} width="16" height="16" />
          Thư viện của tôi
        </MemberAction>
      </div>
      {topic && (
        <Confirmation
          title={topic.topicName}
          icon="layers"
          label="Bắt đầu học 20 từ"
          cancel="Chọn lại"
          onConfirm={start}
          onClose={() => setTopic(undefined)}
        >
          Bạn có 60 phút để học và làm quiz. Tiến độ sẽ mất khi tải lại hoặc rời trang và không
          chuyển vào tài khoản.
        </Confirmation>
      )}
    </>
  );
}

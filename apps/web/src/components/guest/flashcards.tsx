'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { GuestDeck, GuestQuiz } from '../../lib/integration/guest-flashcards';
import { StudentAuthLink } from '../auth/student-auth-panel';
import { PublicPage } from '../home/public-page';
import { useSession } from '../integration/shared';
import { Icon } from '../ui/icon';
import { FlashcardQuiz } from './flashcard-quiz';
import { FlashcardStudy } from './flashcard-study';
import { FlashcardTopics } from './flashcard-topics';
import '@/styles/guest-flashcards.css';

type Screen =
  | { name: 'topics' }
  | { name: 'study'; deck: GuestDeck }
  | { name: 'quiz'; deck: GuestDeck; quiz: GuestQuiz }
  | { name: 'result'; score: number; topic: string }
  | { name: 'expired' };

export function GuestFlashcards({ registrationEnabled }: { registrationEnabled: boolean }) {
  const member = Boolean(useSession().data);
  const [screen, setScreen] = useState<Screen>({ name: 'topics' });
  const inProgress = screen.name === 'study' || screen.name === 'quiz';
  const content = useRef<HTMLElement>(null);

  useEffect(() => {
    const restore = (event: PageTransitionEvent) => {
      if (event.persisted) setScreen({ name: 'topics' });
    };
    window.addEventListener('pageshow', restore);
    return () => window.removeEventListener('pageshow', restore);
  }, []);

  useEffect(() => {
    if (inProgress) return;
    content.current?.querySelector('h1')?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }, [inProgress, screen.name]);

  // A delayed reply from an expired or discarded round cannot replace a fresh one.
  const advance = useCallback(
    (next: Screen) => setScreen((current) => (current === screen ? next : current)),
    [screen],
  );
  const expire = useCallback(() => advance({ name: 'expired' }), [advance]);

  return (
    <PublicPage member={member} registrationEnabled={registrationEnabled} inProgress={inProgress}>
      <section className="landing-wrap guest-learning" data-screen={screen.name} ref={content}>
        {screen.name === 'topics' && (
          <FlashcardTopics member={member} onStart={(deck) => advance({ name: 'study', deck })} />
        )}
        {screen.name === 'study' && (
          <FlashcardStudy
            member={member}
            deck={screen.deck}
            onExpire={expire}
            onQuiz={(quiz) => advance({ name: 'quiz', deck: screen.deck, quiz })}
          />
        )}
        {screen.name === 'quiz' && (
          <FlashcardQuiz
            deck={screen.deck}
            quiz={screen.quiz}
            onExpire={expire}
            onResult={(score) =>
              advance({ name: 'result', topic: screen.deck.topic.topicName, score })
            }
          />
        )}
        {(screen.name === 'result' || screen.name === 'expired') && (
          <>
            <div className="landing-panel guest-result">
              <span className="landing-badge">
                <Icon name={screen.name === 'result' ? 'trophy' : 'clock'} width="32" height="32" />
              </span>
              {screen.name === 'result' ? (
                <>
                  <h1 tabIndex={-1}>Kết quả quiz</h1>
                  <p>Chủ đề {screen.topic}</p>
                  <div
                    className="guest-score"
                    style={{
                      backgroundImage:
                        'conic-gradient(#3262ef ' + screen.score * 5 + '%,var(--soft) 0)',
                    }}
                  >
                    <strong>{screen.score}/20</strong>
                    <small>Câu đúng</small>
                  </div>
                  <p>Kết quả chỉ có trong lượt này và sẽ không được lưu vào tài khoản.</p>
                </>
              ) : (
                <>
                  <h1 tabIndex={-1}>Lượt học đã kết thúc</h1>
                  <p role="alert">Lượt thử không còn khả dụng. Hãy bắt đầu lượt mới.</p>
                </>
              )}
              <div className="landing-actions">
                <button
                  className="landing-btn"
                  type="button"
                  onClick={() => setScreen({ name: 'topics' })}
                >
                  <Icon name="refresh" />
                  Học lượt mới
                </button>
                <Link className="landing-btn landing-outline" href="/">
                  <Icon name="home" />
                  Về trang chủ
                </Link>
              </div>
            </div>
            {member ? (
              <Link className="landing-link" href="/study/vocabulary" prefetch={false}>
                Học trong thư viện của tôi
                <Icon name="arrow" />
              </Link>
            ) : (
              <StudentAuthLink href="/login" className="landing-link">
                Đăng nhập để lưu tiến độ từ lượt sau
                <Icon name="arrow" />
              </StudentAuthLink>
            )}
          </>
        )}
      </section>
    </PublicPage>
  );
}

'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useRef, useState } from 'react';
import { failureMessage } from '../../lib/integration/client';
import { studentVocabularyApi } from '../../lib/integration/repositories';
import { TopicArt } from '../learning/vocabulary-topic-art';
import { Icon } from '../ui/icon';
import { ServerPagination } from './server-pagination';
import { ResourceState, useResource } from './shared';
import { VocabularyTopicProgress } from './vocabulary-topic-progress';
import styles from './vocabulary-saved.module.css';

const vocabularyHref = '/study/vocabulary';
const favoriteHref = `${vocabularyHref}?library=personal&view=favorites`;

function topicHref(topicId: string) {
  return `${vocabularyHref}/${encodeURIComponent(topicId)}`;
}

function wordHref(topicId: string, wordId: string) {
  return `${topicHref(topicId)}/words/${encodeURIComponent(wordId)}`;
}

function useRemoval(reload: () => void) {
  const lock = useRef(false);
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState('');

  async function remove(id: string, request: () => Promise<unknown>) {
    if (lock.current) return;
    lock.current = true;
    setPending(id);
    setError('');
    try {
      await request();
      reload();
    } catch (cause) {
      setError(failureMessage(cause));
    } finally {
      lock.current = false;
      setPending(null);
    }
  }

  return { remove, pending, error };
}

export function RecentVocabularyLists() {
  const recent = useResource('student-vocabulary-recent', studentVocabularyApi.recent);
  const { remove, pending, error } = useRemoval(recent.reload);

  return (
    <section className={styles.recent} aria-labelledby="recent-vocabulary-heading">
      <header className={styles.panelHeader}>
        <h2 id="recent-vocabulary-heading">Danh sách từ vựng vừa xem</h2>
        <Link href={vocabularyHref}>
          Thư viện từ vựng <Icon name="arrow" />
        </Link>
      </header>
      <ResourceState {...recent} retry={recent.reload} />
      {error && (
        <p role="alert" className="api-error">
          {error}
        </p>
      )}
      {recent.data?.items.length === 0 && (
        <p role="status" className="api-state">
          Chưa có danh sách từ vựng vừa xem.
        </p>
      )}
      {Boolean(recent.data?.items.length) && (
        <ul className={styles.rows}>
          {recent.data?.items.map(({ topicId, name, lastWord, resumeUnavailable }, index) => (
            <li key={topicId} className={styles.row}>
              <Link href={topicHref(topicId)} className={styles.itemLink}>
                <TopicArt name={name} index={index} className={styles.topicArt} />
                <div>
                  <strong>{name}</strong>
                  {lastWord && (
                    <span>
                      Đang xem <b lang="en">{lastWord.word}</b>
                    </span>
                  )}
                </div>
              </Link>
              <div className={styles.actions}>
                {lastWord || resumeUnavailable ? (
                  <Link
                    href={
                      lastWord
                        ? wordHref(topicId, lastWord.vocabularyId)
                        : `${topicHref(topicId)}?unavailable=word`
                    }
                    className={styles.resume}
                    aria-label={
                      lastWord ? `Xem tiếp ${lastWord.word} trong ${name}` : `Xem tiếp ${name}`
                    }
                    title="Xem tiếp"
                  >
                    Xem tiếp <Icon name="arrow" />
                  </Link>
                ) : (
                  <button
                    type="button"
                    className={styles.resume}
                    aria-label={`Chưa xem chi tiết từ nào trong ${name}`}
                    title="Chưa xem chi tiết từ nào"
                    disabled
                  >
                    Xem tiếp <Icon name="arrow" />
                  </button>
                )}
                <button
                  type="button"
                  className={styles.hide}
                  aria-label={`Ẩn ${name} khỏi danh sách vừa xem`}
                  title="Ẩn khỏi danh sách vừa xem"
                  disabled={pending !== null}
                  aria-busy={pending === topicId}
                  onClick={() =>
                    void remove(topicId, () => studentVocabularyApi.hideRecent(topicId))
                  }
                >
                  <Icon name="eyeOff" width="17" height="17" /> Ẩn
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function FavoriteVocabularyLibrary() {
  const search = useSearchParams();
  const words = search.get('saved') === 'words';
  const params = new URLSearchParams({ page: search.get('page') ?? '1', size: '12' });
  const saved = useResource(`student-vocabulary-favorites:${words}:${params}`, async (signal) =>
    words
      ? { kind: 'words' as const, page: await studentVocabularyApi.favoriteWords(params, signal) }
      : {
          kind: 'topics' as const,
          page: await studentVocabularyApi.favoriteTopics(params, signal),
        },
  );
  const { remove, pending, error } = useRemoval(saved.reload);

  return (
    <section className={styles.favorites} aria-labelledby="favorite-vocabulary-heading">
      <h2 id="favorite-vocabulary-heading">Yêu thích</h2>
      <nav className={styles.favoriteModes} aria-label="Loại nội dung yêu thích">
        <Link href={favoriteHref} aria-current={!words ? 'page' : undefined}>
          Danh sách
        </Link>
        <Link href={`${favoriteHref}&saved=words`} aria-current={words ? 'page' : undefined}>
          Từ vựng
        </Link>
      </nav>
      <ResourceState {...saved} retry={saved.reload} />
      {error && (
        <p role="alert" className="api-error">
          {error}
        </p>
      )}
      {saved.data?.page.total === 0 && (
        <p role="status" className="api-state">
          Bạn chưa lưu {words ? 'từ vựng' : 'danh sách'} yêu thích.{' '}
          <Link href={vocabularyHref}>Mở thư viện chung</Link>
        </p>
      )}
      {saved.data && saved.data.page.items.length > 0 && (
        <ul className={styles.rows}>
          {saved.data.kind === 'topics'
            ? saved.data.page.items.map((topic) => (
                <li key={topic.id} className={styles.row}>
                  <Link className={styles.itemLink} href={topicHref(topic.id)}>
                    <strong>{topic.name}</strong>
                    <VocabularyTopicProgress progress={topic.progress} compact />
                  </Link>
                  <RemoveFavoriteButton
                    name={topic.name}
                    id={topic.id}
                    pending={pending}
                    onRemove={() =>
                      void remove(topic.id, () =>
                        studentVocabularyApi.favoriteTopic(topic.id, false),
                      )
                    }
                  />
                </li>
              ))
            : saved.data.page.items.map((word) => (
                <li key={word.id} className={styles.row}>
                  <Link className={styles.itemLink} href={wordHref(word.topicId, word.id)}>
                    <strong lang="en">{word.word}</strong>
                    <span>{word.meaning}</span>
                  </Link>
                  <RemoveFavoriteButton
                    name={word.word}
                    id={word.id}
                    pending={pending}
                    onRemove={() =>
                      void remove(word.id, () => studentVocabularyApi.favoriteWord(word.id, false))
                    }
                  />
                </li>
              ))}
        </ul>
      )}
      {saved.data && <ServerPagination result={saved.data.page} />}
    </section>
  );
}

function RemoveFavoriteButton({
  name,
  id,
  onRemove,
  pending,
}: {
  name: string;
  id: string;
  onRemove: () => void;
  pending: string | null;
}) {
  return (
    <button
      type="button"
      className={styles.removeFavorite}
      aria-label={`Bỏ yêu thích ${name}`}
      disabled={pending !== null}
      aria-busy={pending === id}
      onClick={onRemove}
    >
      Bỏ yêu thích
    </button>
  );
}

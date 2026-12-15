'use client';
/* eslint-disable @next/next/no-img-element -- The repository validates server media URLs. */

import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { failureMessage, GatewayError } from '@/lib/integration/client';
import { studentVocabularyApi } from '@/lib/integration/repositories';
import { FlashcardPracticeSettings } from '../learning/flashcard-practice-settings';
import { useFlashcardPracticeLimit } from '../learning/use-flashcard-practice-limit';
import { VocabularyEnglishDefinition } from '../learning/vocabulary-english-definition';
import { VocabularyEntryCard } from '../learning/vocabulary-entry-card';
import { VocabularyListCard } from '../learning/vocabulary-list-card';
import { TopicArt } from '../learning/vocabulary-topic-art';
import { AudioPlayer } from '../ui/audio-player';
import { LearningLibraryNav } from './personal-learning';
import { SearchForm } from './search-form';
import { ServerPagination } from './server-pagination';
import { ResourceState, useResource } from './shared';
import { VocabularyFavoriteButton } from './vocabulary-favorite-button';
import { VocabularySessionStart } from './vocabulary-session';
import { VocabularyTopicProgress } from './vocabulary-topic-progress';

const vocabularyPath = '/study/vocabulary';
const wordFilters = [
  { value: '', label: 'Tất cả' },
  { value: 'unlearned', label: 'Chưa học' },
  { value: 'forgot', label: 'Chưa thuộc' },
  { value: 'uncertain', label: 'Mơ hồ' },
  { value: 'mastered', label: 'Đã thuộc' },
] as const;

type Topic = Awaited<ReturnType<typeof studentVocabularyApi.topic>>;
type Word = Awaited<ReturnType<typeof studentVocabularyApi.word>>;

function topicHref(topicId: string) {
  return `${vocabularyPath}/${encodeURIComponent(topicId)}`;
}

function wordHref(topicId: string, wordId: string) {
  return `${topicHref(topicId)}/words/${encodeURIComponent(wordId)}`;
}

async function missingAsNull<T>(request: Promise<T>) {
  try {
    return await request;
  } catch (error) {
    if (error instanceof GatewayError && error.status === 404) return null;
    throw error;
  }
}

function useUnavailableFallback(unavailable: boolean, destination: string) {
  const router = useRouter();
  useEffect(() => {
    if (unavailable) router.replace(destination);
  }, [destination, router, unavailable]);
}

function useVocabularyQuery(includeStatus = false) {
  const search = useSearchParams();
  const path = usePathname();
  const router = useRouter();
  const params = new URLSearchParams();
  for (const key of ['keyword', 'page', 'size']) {
    const value = search.get(key);
    if (value) params.set(key, value);
  }
  const filter = wordFilters.find(({ value }) => value === search.get('status'))?.value ?? '';
  if (includeStatus && filter) params.set('status', filter);

  function update(changes: Record<string, string>) {
    const next = new URLSearchParams(search.toString());
    next.delete('unavailable');
    next.set('page', '1');
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    router.push(`${path}?${next}`);
  }

  return { filter, params, update, keyword: params.get('keyword') ?? '' };
}

function useVocabularyVisit(topicId: string, wordId?: string) {
  const started = useRef(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');
  const [unavailable, setUnavailable] = useState(false);

  const track = useCallback(async () => {
    if (started.current) return;
    started.current = true;
    setError('');
    try {
      if (wordId) await studentVocabularyApi.view(topicId, wordId);
      else await studentVocabularyApi.visit(topicId);
      setSaved(true);
    } catch (error) {
      started.current = false;
      if (error instanceof GatewayError && error.status === 404) setUnavailable(true);
      else setError(`Chưa lưu được vị trí xem. ${failureMessage(error)}`);
    }
  }, [topicId, wordId]);

  useEffect(() => {
    void track();
  }, [track]);

  return { saved, error, unavailable, retry: track };
}

function VisitError({ error, retry }: { error: string; retry: () => Promise<void> }) {
  return error ? (
    <div className="api-error" role="alert">
      <p>{error}</p>
      <button type="button" onClick={() => void retry()}>
        Lưu lại vị trí xem
      </button>
    </div>
  ) : null;
}

function VocabularyNotice() {
  const value = useSearchParams().get('unavailable');
  if (value !== 'word' && value !== 'topic') return null;
  return (
    <p className="api-state" role="status">
      {value === 'word'
        ? 'Từ vựng này không còn trong danh sách. Bạn có thể chọn từ khác để tiếp tục.'
        : 'Danh sách từ vựng này không còn khả dụng. Bạn có thể mở danh sách khác.'}
    </p>
  );
}

function VocabularyNavigation({ catalog, review }: { catalog: boolean; review: boolean }) {
  return (
    <>
      <LearningLibraryNav kind="vocabulary" />
      <nav className="vocabulary-nav" aria-label="Điều hướng từ vựng">
        <Link href={vocabularyPath} aria-current={catalog && !review ? 'page' : undefined}>
          Danh sách từ vựng
        </Link>
        <span aria-hidden="true">·</span>
        <Link href={`${vocabularyPath}?review=today`} aria-current={review ? 'page' : undefined}>
          Luyện tập bằng flashcard
        </Link>
      </nav>
    </>
  );
}

export function SharedVocabulary({
  topicId,
  wordId,
  ownerId,
}: {
  topicId?: string;
  wordId?: string;
  ownerId: string;
}) {
  if (topicId && wordId) return <VocabularyWordPage topicId={topicId} wordId={wordId} />;
  if (topicId) return <VocabularyTopicPage topicId={topicId} ownerId={ownerId} />;
  return <VocabularyCatalog ownerId={ownerId} />;
}

function VocabularyCatalog({ ownerId }: { ownerId: string }) {
  const review = useSearchParams().get('review') === 'today';
  const { params, keyword, update } = useVocabularyQuery();
  const [limit, setLimit] = useFlashcardPracticeLimit(ownerId);
  const topics = useResource(`shared-vocabulary-topics:${params}`, (signal) =>
    studentVocabularyApi.topics(params, signal),
  );

  return (
    <>
      <h1>Từ vựng &amp; Flashcard</h1>
      <VocabularyNavigation catalog review={review} />
      <VocabularyNotice />
      {review && <h2>Chọn danh sách để luyện tập</h2>}
      <div className="vocabulary-tools">
        <FlashcardPracticeSettings limit={limit} onSave={setLimit} />
        <SearchForm
          key={keyword}
          value={keyword}
          onSearch={(value) => update({ keyword: value })}
        />
      </div>
      <ResourceState {...topics} retry={topics.reload} empty={topics.data?.items.length === 0} />
      <div className="vocabulary-list-grid shared-vocabulary-list-grid">
        {topics.data?.items.map((topic, index) => (
          <VocabularyListCard
            key={topic.id}
            art={<TopicArt className="vocabulary-topic-art" name={topic.name} index={index} />}
            title={topic.name}
            wordCount={topic.wordCount}
            href={`${topicHref(topic.id)}${review ? '?review=today' : ''}`}
            actionLabel={review ? 'Luyện tập' : 'Mở danh sách'}
            summary={<VocabularyTopicProgress progress={topic.progress} compact />}
            cornerActions={<TopicFavorite topic={topic} iconOnly />}
          />
        ))}
      </div>
      {topics.data && <ServerPagination result={topics.data} />}
    </>
  );
}

function TopicFavorite({ topic, iconOnly }: { topic: Topic; iconOnly?: boolean }) {
  return (
    <VocabularyFavoriteButton
      favorite={topic.favorite}
      name={topic.name}
      iconOnly={iconOnly}
      onChange={(saved) => studentVocabularyApi.favoriteTopic(topic.id, saved)}
    />
  );
}

function WordFavorite({ word }: { word: Word }) {
  return (
    <VocabularyFavoriteButton
      favorite={word.favorite}
      name={word.word}
      onChange={(saved) => studentVocabularyApi.favoriteWord(word.id, saved)}
    />
  );
}

function VocabularyTopicPage({ topicId, ownerId }: { topicId: string; ownerId: string }) {
  const review = useSearchParams().get('review') === 'today';
  const [limit, setLimit] = useFlashcardPracticeLimit(ownerId);
  const state = useResource(`shared-vocabulary-topic:${topicId}`, (signal) =>
    missingAsNull(studentVocabularyApi.topic(topicId, signal)),
  );
  useUnavailableFallback(state.data === null, `${vocabularyPath}?unavailable=topic`);

  return (
    <>
      <h1>{state.data?.name ?? 'Từ vựng & Flashcard'}</h1>
      <VocabularyNavigation catalog={false} review={review} />
      <VocabularyNotice />
      <ResourceState {...state} retry={state.reload} />
      {state.data && (
        <>
          <TopicProgressHeader topic={state.data} />
          <FlashcardPracticeSettings limit={limit} onSave={setLimit} />
          <VocabularySessionStart
            topicId={topicId}
            scope="SHARED"
            limit={limit}
            initialMode={review ? 'REVIEW' : 'NEW'}
          />
          {!review && <VocabularyTopicWords topicId={topicId} />}
        </>
      )}
    </>
  );
}

function TopicProgressHeader({ topic }: { topic: Topic }) {
  const visit = useVocabularyVisit(topic.id);
  useUnavailableFallback(visit.unavailable, `${vocabularyPath}?unavailable=topic`);
  return (
    <section className="shared-vocabulary-topic-progress" aria-label="Tiến độ của danh sách">
      <VocabularyTopicProgress progress={topic.progress} />
      <TopicFavorite topic={topic} />
      <VisitError {...visit} />
    </section>
  );
}

function VocabularyTopicWords({ topicId }: { topicId: string }) {
  const { filter, params, keyword, update } = useVocabularyQuery(true);
  const words = useResource(`shared-vocabulary-words:${topicId}:${params}`, (signal) =>
    studentVocabularyApi.words(topicId, params, signal),
  );

  return (
    <>
      <h2>Danh sách từ vựng</h2>
      <SearchForm key={keyword} value={keyword} onSearch={(value) => update({ keyword: value })} />
      <div className="vocabulary-status-filters" role="group" aria-label="Lọc theo trạng thái học">
        {wordFilters.map(({ value, label }) => (
          <button
            key={value}
            type="button"
            className="vocabulary-status-filter"
            aria-pressed={filter === value}
            onClick={() => update({ status: value })}
          >
            {label}
          </button>
        ))}
      </div>
      <ResourceState {...words} retry={words.reload} empty={words.data?.items.length === 0} />
      <div className="vocabulary-entry-list">
        {words.data?.items.map((word) => (
          <VocabularyEntryCard
            key={word.id}
            entry={word}
            image={word.imageUrl && <ServerImage source={word.imageUrl} label={word.word} />}
            status={
              <>
                <WordStatus viewed={word.viewed} learned={word.learned} quality={word.quality} />
                <div className="shared-vocabulary-entry-actions">
                  <Link href={wordHref(topicId, word.id)} aria-label={`Xem chi tiết ${word.word}`}>
                    Xem chi tiết
                  </Link>
                  <WordFavorite word={word} />
                </div>
              </>
            }
          />
        ))}
      </div>
      {words.data && <ServerPagination result={words.data} />}
    </>
  );
}

function WordStatus({
  viewed,
  learned,
  quality,
}: {
  viewed: boolean;
  learned: boolean;
  quality: number | null;
}) {
  const rating =
    quality === null ? null : quality === 5 ? 'Đã thuộc' : quality >= 3 ? 'Mơ hồ' : 'Chưa thuộc';
  return (
    <ul className="vocabulary-word-status" aria-label="Trạng thái học">
      <li data-positive={learned || undefined}>{learned ? 'Đã học' : 'Chưa học'}</li>
      {viewed && <li>Đã xem</li>}
      {rating && <li data-positive={quality === 5 || undefined}>{rating}</li>}
    </ul>
  );
}

function VocabularyWordPage({ topicId, wordId }: { topicId: string; wordId: string }) {
  const state = useResource(`shared-vocabulary-word:${topicId}:${wordId}`, (signal) =>
    missingAsNull(studentVocabularyApi.word(topicId, wordId, signal)),
  );
  useUnavailableFallback(state.data === null, `${topicHref(topicId)}?unavailable=word`);

  return (
    <>
      <Link href={topicHref(topicId)}>← Về danh sách từ vựng</Link>
      <ResourceState {...state} retry={state.reload} />
      {state.data && <VocabularyWordDetail key={state.data.id} word={state.data} />}
    </>
  );
}

function VocabularyWordDetail({ word }: { word: Word }) {
  const visit = useVocabularyVisit(word.topicId, word.id);
  useUnavailableFallback(visit.unavailable, `${topicHref(word.topicId)}?unavailable=word`);
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const pending = useRef(false);
  const learned = word.learned || confirmed;

  async function markLearned() {
    if (learned || pending.current) return;
    pending.current = true;
    setBusy(true);
    setError('');
    try {
      await studentVocabularyApi.learn(word.id);
      setConfirmed(true);
    } catch (error) {
      setError(failureMessage(error));
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  return (
    <>
      <h1 lang="en">{word.word}</h1>
      <VisitError {...visit} />
      <article className="vocabulary-entry-card shared-vocabulary-detail">
        <div className="vocabulary-entry-term">
          {(word.pronunciation || word.partOfSpeech) && (
            <dl>
              {word.pronunciation && (
                <>
                  <dt>Phiên âm</dt>
                  <dd>{word.pronunciation}</dd>
                </>
              )}
              {word.partOfSpeech && (
                <>
                  <dt>Từ loại</dt>
                  <dd>{word.partOfSpeech}</dd>
                </>
              )}
            </dl>
          )}
          <div aria-live="polite">
            <WordStatus
              viewed={word.viewed || visit.saved}
              learned={learned}
              quality={word.quality}
            />
          </div>
          {word.imageUrl && (
            <div className="vocabulary-entry-image">
              <ServerImage source={word.imageUrl} label={word.word} />
            </div>
          )}
        </div>
        <dl className="vocabulary-entry-details">
          <div>
            <dt>Dịch nghĩa</dt>
            <dd>
              {word.meaning}
              <VocabularyEnglishDefinition definition={word.englishDefinition} />
            </dd>
          </div>
          {word.example && (
            <div>
              <dt>Ví dụ</dt>
              <dd lang="en">{word.example}</dd>
            </div>
          )}
        </dl>
      </article>
      {word.audioUrl && (
        <AudioPlayer
          mode="server"
          source={word.audioUrl}
          label={`Nghe phát âm ${word.word}`}
          stopKey={word.id}
          missingMessage="Bạn vẫn có thể học qua văn bản."
        />
      )}
      <div className="shared-vocabulary-entry-actions">
        <WordFavorite word={word} />
        {!learned && (
          <button
            type="button"
            className="api-primary"
            disabled={busy}
            onClick={() => void markLearned()}
          >
            {busy ? 'Đang lưu…' : 'Xác nhận đã học'}
          </button>
        )}
      </div>
      {error && (
        <p className="api-error" role="alert">
          {error}
        </p>
      )}
    </>
  );
}

function ServerImage({ source, label }: { source: string; label: string }) {
  const [failed, setFailed] = useState(false);
  return failed ? (
    <div role="status">
      <p>Chưa tải được hình ảnh.</p>
      <button type="button" onClick={() => setFailed(false)}>
        Tải lại hình ảnh
      </button>
    </div>
  ) : (
    <img src={source} alt={label} loading="lazy" onError={() => setFailed(true)} />
  );
}

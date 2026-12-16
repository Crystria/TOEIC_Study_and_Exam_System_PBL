'use client';
/* eslint-disable @next/next/no-img-element -- The repository validates server media URLs. */

import { ChoiceButtons } from '../ui/choice-buttons';
import { fetchAllTopics, sortTopics } from '@/lib/learning/topic-order';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { failureMessage, GatewayError } from '@/lib/integration/client';
import { studentVocabularyApi } from '@/lib/integration/repositories';
import { FlashcardPracticeSettings } from '../learning/flashcard-practice-settings';
import { useFlashcardPracticeLimit } from '../learning/use-flashcard-practice-limit';
import { VocabularyEnglishDefinition } from '../learning/vocabulary-english-definition';
import { Icon } from '../ui/icon';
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

function LegacyWordLink({ topicId, wordId }: { topicId: string; wordId: string }) {
  const router = useRouter();
  useEffect(() => {
    router.replace(`${topicHref(topicId)}?word=${encodeURIComponent(wordId)}`);
  }, [router, topicId, wordId]);
  return null;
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
    next.delete('word');
    next.set('page', '1');
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    router.push(`${path}?${next}`);
  }

  return { filter, params, update, keyword: params.get('keyword') ?? '' };
}

function useVocabularyVisit(topicId: string, wordId?: string, active = true) {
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
    if (active) void track();
    else started.current = false;
  }, [active, track]);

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
  if (topicId && wordId) return <LegacyWordLink topicId={topicId} wordId={wordId} />;
  if (topicId) return <VocabularyTopicPage key={topicId} topicId={topicId} ownerId={ownerId} />;
  return <VocabularyCatalog ownerId={ownerId} />;
}

function VocabularyCatalog({ ownerId }: { ownerId: string }) {
  const search = useSearchParams();
  const review = search.get('review') === 'today';
  const requested = search.get('sort');
  const sort = requested === 'learned' || requested === 'mastered' ? requested : 'due';
  const ascending = search.get('direction') === 'asc';
  const { params, keyword, update } = useVocabularyQuery();
  const [limit, setLimit] = useFlashcardPracticeLimit(ownerId);
  const page = Number(params.get('page') || 1);
  const size = Number(params.get('size') || 20);
  const serverPage =
    review ||
    !Number.isSafeInteger(page) ||
    page < 1 ||
    !Number.isInteger(size) ||
    size < 1 ||
    size > 50;
  const key = serverPage ? 'page:' + params : 'ranked:' + keyword;
  const topics = useResource('shared-vocabulary-topics:' + ownerId + ':' + key, async (signal) => {
    if (serverPage) return studentVocabularyApi.topics(params, signal);
    const items = await fetchAllTopics((number) =>
      studentVocabularyApi.topics(
        new URLSearchParams({ keyword, page: String(number), size: '50' }),
        signal,
      ),
    );
    return { items, total: items.length, page: 1, size: items.length };
  });
  const result =
    serverPage || !topics.data
      ? topics.data
      : {
          page,
          size,
          total: topics.data.total,
          items: sortTopics(topics.data.items, sort, ascending).slice(
            (page - 1) * size,
            page * size,
          ),
        };

  return (
    <>
      <h1>Từ vựng &amp; Flashcard</h1>
      <VocabularyNavigation catalog review={review} />
      <VocabularyNotice />
      {review && <h2>Chọn danh sách để luyện tập</h2>}
      <div className="vocabulary-tools">
        <FlashcardPracticeSettings limit={limit} onSave={setLimit} />
      </div>
      <SearchForm
        title="Danh sách chủ đề"
        filters={
          !review && (
            <div className="topic-sort">
              <ChoiceButtons
                label="Sắp xếp theo"
                value={sort}
                options={{ due: 'Cần ôn', learned: 'Đã học', mastered: 'Đã thuộc' }}
                onChange={(next) => update({ sort: next })}
              />
              <button
                className="topic-direction"
                type="button"
                title={ascending ? 'Đổi sang giảm dần' : 'Đổi sang tăng dần'}
                onClick={() => update({ direction: ascending ? '' : 'asc' })}
              >
                <span aria-hidden="true">{ascending ? '↑' : '↓'}</span>{' '}
                {ascending ? 'Tăng dần' : 'Giảm dần'}
              </button>
            </div>
          )
        }
        total={topics.data?.total}
        unit="chủ đề"
        placeholder="Tìm chủ đề…"
        key={keyword}
        value={keyword}
        onSearch={(value) => update({ keyword: value })}
      />
      <ResourceState {...topics} retry={topics.reload} empty={result?.items.length === 0} />
      <div className="vocabulary-list-grid shared-vocabulary-list-grid">
        {result?.items.map((topic, index) => (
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
      {result && <ServerPagination result={result} />}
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
      iconOnly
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
  const search = useSearchParams();
  const router = useRouter();
  const selected = search.get('word');
  const fallback = new URLSearchParams(search.toString());
  fallback.delete('word');
  fallback.set('unavailable', 'word');
  const unavailableHref = `${topicHref(topicId)}?${fallback}`;
  function toggle(id: string) {
    const next = new URLSearchParams(search.toString());
    next.delete('unavailable');
    if (selected === id) next.delete('word');
    else next.set('word', id);
    router.replace(topicHref(topicId) + (next.size ? '?' + next : ''), { scroll: false });
  }
  const { filter, params, keyword, update } = useVocabularyQuery(true);
  const words = useResource(`shared-vocabulary-words:${topicId}:${params}`, (signal) =>
    studentVocabularyApi.words(topicId, params, signal),
  );

  // Deep links can target a word outside the current page or filter.
  const outside =
    words.data && selected && !words.data.items.some((word) => word.id === selected)
      ? selected
      : null;
  const pinned = useResource(`pinned:${topicId}:${outside}`, (signal) =>
    outside
      ? missingAsNull(studentVocabularyApi.word(topicId, outside, signal))
      : Promise.resolve(null),
  );
  useUnavailableFallback(Boolean(outside && pinned.data === null), unavailableHref);
  const items = words.data?.items ?? [];
  const rows = outside && pinned.data ? [pinned.data, ...items] : items;
  return (
    <>
      <SearchForm
        title="Danh sách từ vựng"
        total={words.data?.total}
        unit="từ"
        placeholder="Tìm từ hoặc nghĩa…"
        key={keyword}
        value={keyword}
        onSearch={(value) => update({ keyword: value })}
      />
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
      <ResourceState {...words} retry={words.reload} empty={items.length === 0 && !outside} />
      {outside && <ResourceState {...pinned} retry={pinned.reload} />}
      {rows.length > 0 && (
        <div className="word-list">
          <table aria-label="Danh sách từ vựng">
            <thead>
              <tr>
                <th scope="col">Từ vựng</th>
                <th scope="col">Nghĩa</th>
                <th scope="col">Trạng thái học</th>
                <th scope="col">Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((word) => (
                <VocabularyWordRow
                  key={word.id}
                  word={word}
                  expanded={selected === word.id}
                  unavailableHref={unavailableHref}
                  onToggle={() => toggle(word.id)}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}
      {words.data && <ServerPagination result={words.data} clearParam="word" />}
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

function VocabularyWordRow({
  word,
  expanded,
  unavailableHref,
  onToggle,
}: {
  word: Word;
  expanded: boolean;
  unavailableHref: string;
  onToggle: () => void;
}) {
  const panelId = useId();
  const row = useRef<HTMLTableRowElement>(null);
  useEffect(() => {
    if (!expanded || !row.current) return;
    const bounds = row.current.getBoundingClientRect();
    if (bounds.top < 96 || bounds.bottom > window.innerHeight - 120)
      row.current.scrollIntoView({ block: 'start' });
  }, [expanded]);
  const visit = useVocabularyVisit(word.topicId, word.id, expanded);
  useUnavailableFallback(expanded && visit.unavailable, unavailableHref);

  return (
    <>
      <tr ref={row} className="word-summary" data-open={expanded}>
        <th scope="row">
          <button
            type="button"
            className="word-term"
            lang="en"
            aria-expanded={expanded}
            aria-controls={panelId}
            onClick={onToggle}
          >
            {word.word}
          </button>
        </th>
        <td>
          <span className="word-meaning">{word.meaning}</span>
        </td>
        <td>
          <WordStatus
            viewed={word.viewed || visit.saved}
            learned={word.learned}
            quality={word.quality}
          />
        </td>
        <td>
          <div className="word-actions">
            <WordFavorite word={word} />
            <button
              type="button"
              className="word-toggle"
              aria-expanded={expanded}
              aria-controls={panelId}
              aria-label={`${expanded ? 'Thu gọn' : 'Xem chi tiết'} ${word.word}`}
              title={expanded ? 'Thu gọn' : 'Xem chi tiết'}
              onClick={onToggle}
            >
              <Icon name="down" />
            </button>
          </div>
        </td>
      </tr>
      <tr className="word-panel" id={panelId} hidden={!expanded}>
        <td colSpan={4}>
          {expanded && (
            <>
              <VisitError {...visit} />
              <article className="vocabulary-entry-card shared-vocabulary-detail">
                <div className="vocabulary-entry-term">
                  {(word.pronunciation || word.partOfSpeech) && (
                    <dl>
                      {word.pronunciation && (
                        <div>
                          <dt>Phiên âm</dt>
                          <dd>{word.pronunciation}</dd>
                        </div>
                      )}
                      {word.partOfSpeech && (
                        <div>
                          <dt>Từ loại</dt>
                          <dd>{word.partOfSpeech}</dd>
                        </div>
                      )}
                    </dl>
                  )}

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
            </>
          )}
        </td>
      </tr>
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

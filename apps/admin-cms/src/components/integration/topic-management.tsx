'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import {
  Blocked,
  ResourceState,
  useResource,
} from '../../../../web/src/components/integration/shared';
import { Icon } from '../../../../web/src/components/ui/icon';
import { GatewayError, mutationOutcomeUnknown } from '../../../../web/src/lib/integration/client';
import {
  contentApi,
  MAX_TOPIC_VOCABULARY_ASSIGNMENT_SIZE,
} from '../../lib/integration/content-api';
import { topicErrorMessage } from '../../lib/integration/topic-errors';
import { NumberedPagination } from '../ui/numbered-pagination';
import {
  VocabularyWorkspaceHeader,
  VocabularyWorkspaceIcon,
  VocabularyTopicLinks,
} from '../vocabulary/vocabulary-workspace-ui';
import { useCmsLocation, useNumberedManagementResource } from './content-management';
import { ManagementSearch } from './management-search';
import { VocabularyActions } from './vocabulary-actions';
import { VocabularyBatchEditor } from './vocabulary-batch-editor';

type Topic = Awaited<ReturnType<typeof contentApi.read>>;
type Vocabulary = Awaited<ReturnType<typeof contentApi.list>>['items'][number];
type VocabularySelection = Pick<Vocabulary, 'id' | 'title'>;
type TopicWordSearch = { keyword: string; page: number };
type TopicStatusFilter = '' | 'unassigned' | 'assigned';
type TopicMutation =
  { kind: 'deleteTopic' | 'detachWord'; id: string } | { kind: 'assignWords' | 'detachAll' };
const topicNotices = new Map([
  ['created', 'Đã tạo chủ đề từ vựng.'],
  ['updated', 'Đã lưu thay đổi chủ đề.'],
  ['deleted', 'Đã xóa chủ đề từ vựng.'],
]);

export function TopicManagement({ writes }: { writes: boolean }) {
  const location = useCmsLocation();
  const { id, path, params, href, update, router } = location;
  const savedNotice = params.get('topicNotice');
  const [refreshVersion, setRefreshVersion] = useState(0);
  const state = useNumberedManagementResource(
    location,
    'topics',
    (params, signal) => contentApi.list('topics', params, signal),
    (id, signal) => contentApi.read('topics', id, signal),
    refreshVersion,
  );
  params.delete('topicNotice');
  const [search, setSearch] = useState<TopicWordSearch>({ keyword: '', page: 1 }),
    [mutation, setMutation] = useState<TopicMutation | null>(null),
    [error, setError] = useState<{ message: string; assigning: boolean } | null>(null),
    [notice, setNotice] = useState(''),
    mutationLock = useRef(false);
  const edit = id === 'new' || path.endsWith('/edit');
  const detail = state.data?.detail;
  const keyword = params.get('keyword') ?? '';
  const listHref = href();
  const title =
    id === 'new'
      ? 'Thêm chủ đề từ vựng'
      : edit
        ? 'Chỉnh sửa chủ đề'
        : (detail?.title ?? 'Chủ đề từ vựng');
  const refreshTopic = () => setRefreshVersion((version) => version + 1);
  const runMutation = async (operation: TopicMutation, action: () => Promise<void>) => {
    if (mutationLock.current) return false;
    mutationLock.current = true;
    setMutation(operation);
    setError(null);
    setNotice('');
    try {
      await action();
      return true;
    } catch (failure) {
      const assigning = operation.kind === 'assignWords';
      setError({ message: topicErrorMessage(failure, assigning), assigning });
      if (
        mutationOutcomeUnknown(failure) ||
        (failure instanceof GatewayError && failure.status === 409)
      )
        refreshTopic();
      return false;
    } finally {
      mutationLock.current = false;
      setMutation(null);
    }
  };
  const remove = async (topic: Topic) => {
    if (!writes || topic.deleted || !!topic.vocabularyCount || mutationLock.current) return;
    if (!window.confirm(`Xóa chủ đề “${topic.title}”?`)) return;
    await runMutation({ kind: 'deleteTopic', id: topic.id }, async () => {
      await contentApi.remove('topics', topic.id);
      if (id) {
        const next = new URLSearchParams(params);
        next.set('topicNotice', 'deleted');
        router.replace(`/topics?${next}`);
      } else {
        setNotice(`Đã xóa chủ đề “${topic.title}”.`);
        state.reload();
      }
    });
  };
  const detachWords = async (topic: Topic, word?: Vocabulary) => {
    if (!writes || topic.deleted || mutationLock.current || word?.deleted) return;
    const confirmation = word
      ? `Gỡ từ vựng “${word.title}” khỏi chủ đề “${topic.title}”? Từ này vẫn được lưu trong Kho từ vựng.`
      : `Gỡ toàn bộ từ vựng khỏi chủ đề “${topic.title}”, kể cả các từ ngoài kết quả tìm kiếm hiện tại? Các từ này vẫn được lưu trong Kho từ vựng.`;
    if (!window.confirm(confirmation)) return;
    await runMutation(
      word ? { kind: 'detachWord', id: word.id } : { kind: 'detachAll' },
      async () => {
        const detachedCount = await contentApi.removeTopicVocabulary(topic.id, word?.id);
        if (word) {
          setNotice(`Đã gỡ từ “${word.title}” khỏi chủ đề. Từ này vẫn có trong Kho từ vựng.`);
        } else {
          setSearch((current) => ({ ...current, page: 1 }));
          setNotice(
            detachedCount
              ? `Đã gỡ ${detachedCount} từ khỏi chủ đề. Các từ này vẫn có trong Kho từ vựng.`
              : 'Chủ đề đã trống.',
          );
        }
        refreshTopic();
      },
    );
  };
  const assignWords = async (topic: Topic, wordIds: string[]) => {
    if (!writes || topic.deleted || !wordIds.length) return false;
    return runMutation({ kind: 'assignWords' }, async () => {
      await contentApi.assignTopicVocabularies(topic.id, wordIds);
      setNotice(`Đã thêm ${wordIds.length} từ vào chủ đề “${topic.title}”.`);
      refreshTopic();
    });
  };
  const deleteTopic = (topic: Topic, iconOnly = false) => {
    const busy = mutation?.kind === 'deleteTopic' && mutation.id === topic.id;
    const label = busy ? 'Đang xóa…' : 'Xóa chủ đề';
    return (
      <button
        type="button"
        className={
          iconOnly ? 'cms-vocabulary-icon-action cms-vocabulary-icon-delete' : 'api-danger-action'
        }
        aria-label={iconOnly ? label : undefined}
        title={iconOnly ? 'Xóa chủ đề' : undefined}
        disabled={!!mutation || !!topic.vocabularyCount}
        onClick={() => void remove(topic)}
      >
        {iconOnly ? <Icon name="trash" /> : label}
      </button>
    );
  };
  const flash = writes && !edit && (notice || topicNotices.get(savedNotice ?? ''));
  const topicSearch = (
    <ManagementSearch
      value={keyword}
      change={(value) => update('keyword', value)}
      className="vw-search"
      compact
      placeholder="Nhập tên chủ đề"
    />
  );

  return (
    <div className="vw-workspace vw-topic-workspace">
      <VocabularyWorkspaceHeader
        kind="topics"
        title={title}
        description={
          !writes
            ? 'Bạn chỉ có quyền xem chủ đề và tra cứu từ vựng trong từng chủ đề.'
            : !id
              ? 'Tổ chức từ vựng theo chủ đề và quản lý danh sách từ trong từng nhóm.'
              : id === 'new'
                ? 'Tạo một nhóm mới để sắp xếp các từ vựng liên quan.'
                : edit && detail
                  ? detail.title
                  : undefined
        }
        back={id ? { href: listHref, label: 'Danh sách chủ đề' } : undefined}
        actions={
          detail && !edit && !detail.deleted && writes ? (
            <Link className="vw-secondary" href={href(detail.id, true)}>
              <VocabularyWorkspaceIcon name="edit" />
              Chỉnh sửa chủ đề
            </Link>
          ) : undefined
        }
      />
      {flash && (
        <p className="api-success" role="status">
          {flash}
        </p>
      )}
      {error && !error.assigning && (
        <p className="api-error" role="alert">
          {error.message}
        </p>
      )}
      {id ? (
        <ResourceState {...state} retry={state.reload} />
      ) : (
        <section className="vw-surface vw-topic-list" aria-labelledby="topic-list-heading">
          <header className="vw-section-heading">
            <div className="vw-api-heading-title">
              <h2 id="topic-list-heading">Danh sách chủ đề</h2>
              {state.page && <span className="vw-count">{state.page.total} chủ đề</span>}
            </div>
            {writes ? (
              <div className="vw-list-search-actions">
                <Link className="vw-primary" href={href('new')}>
                  <VocabularyWorkspaceIcon name="plus" />
                  Thêm chủ đề từ vựng
                </Link>
                {topicSearch}
              </div>
            ) : (
              topicSearch
            )}
          </header>
          <ResourceState {...state} retry={state.reload} empty={state.page?.items.length === 0} />
          {!!state.page?.items.length && (
            <ul className="vw-list" role="list" aria-label="Chủ đề từ vựng">
              {state.page.items.map((topic) => (
                <li className="vw-list-row vw-topic-row" key={topic.id}>
                  <span className="vw-list-marker vw-list-marker--topic">
                    <VocabularyWorkspaceIcon name="folder" />
                  </span>
                  <div className="vw-list-copy">
                    <Link className="vw-list-title" href={href(topic.id)}>
                      {topic.title}
                    </Link>
                    <div className="vw-topic-row-meta">
                      <TopicStatus topic={topic} />
                      {topic.vocabularyCount != null && (
                        <span>{topic.vocabularyCount} từ vựng</span>
                      )}
                    </div>
                  </div>
                  <div className="vw-row-actions vw-list-row-actions">
                    <Link
                      className="cms-vocabulary-icon-action"
                      href={href(topic.id)}
                      aria-label="Xem chi tiết"
                      title="Xem chi tiết"
                    >
                      <Icon name="eye" />
                    </Link>
                    {!topic.deleted && writes && (
                      <>
                        <Link
                          className="cms-vocabulary-icon-action"
                          href={href(topic.id, true)}
                          aria-label="Chỉnh sửa"
                          title="Chỉnh sửa"
                        >
                          <Icon name="pencil" />
                        </Link>
                        {deleteTopic(topic, true)}
                      </>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
          {state.page && state.totalPages > 1 && (
            <NumberedPagination
              page={state.page.page}
              totalPages={state.totalPages}
              onPage={(nextPage) => update('page', String(nextPage))}
            />
          )}
        </section>
      )}
      {detail && !edit && (
        <>
          <section className="vw-surface" aria-labelledby="topic-overview-heading">
            <header className="vw-section-heading">
              <h2 id="topic-overview-heading">Thông tin chủ đề</h2>
              <TopicStatus topic={detail} />
            </header>
            <div className="vw-topic-summary">
              {detail.vocabularyCount != null && (
                <div className="vw-topic-summary-stat">
                  <span className="vw-list-marker">
                    <VocabularyWorkspaceIcon name="book" />
                  </span>
                  <span>
                    <strong>{detail.vocabularyCount}</strong>
                    <span className="vw-muted">Từ vựng đang sử dụng</span>
                  </span>
                </div>
              )}
              {!detail.deleted && writes && (
                <div className="vw-topic-summary-action">
                  {deleteTopic(detail)}
                  {!!detail.vocabularyCount && (
                    <p className="vw-muted">Gỡ hoặc chuyển hết từ vựng trước khi xóa chủ đề.</p>
                  )}
                </div>
              )}
            </div>
            {detail.deleted && (
              <p className="vw-muted">
                Chủ đề đã xóa được giữ lại để đối chiếu nội dung. Không thể chỉnh sửa hoặc thêm từ
                vựng.
              </p>
            )}
          </section>
          <TopicWords
            key={detail.id}
            topic={detail}
            writes={writes}
            mutation={mutation}
            search={search}
            setSearch={setSearch}
            detach={detachWords}
            assign={assignWords}
            assignmentError={error?.assigning ? error.message : undefined}
            refreshVersion={refreshVersion}
            refreshTopic={refreshTopic}
          />
        </>
      )}
      {edit &&
        (id === 'new' || detail) &&
        (detail?.deleted ? (
          <Blocked>Chủ đề đã xóa không thể chỉnh sửa.</Blocked>
        ) : !writes ? (
          <Blocked>Tài khoản hiện tại không được phép thay đổi chủ đề.</Blocked>
        ) : (
          <TopicEditor
            key={id}
            original={detail ?? undefined}
            cancelHref={id === 'new' ? listHref : href(id)}
            listHref={listHref}
            saved={(topic) => {
              const next = new URLSearchParams(params);
              next.set('topicNotice', id === 'new' ? 'created' : 'updated');
              router.replace(`/topics/${encodeURIComponent(topic.id)}?${next}`);
            }}
          />
        ))}
    </div>
  );
}

function TopicStatus({ topic }: { topic: Topic }) {
  return (
    <span className="vw-topic-status" data-archived={topic.deleted || undefined}>
      {topic.deleted ? 'Đã xóa' : 'Đang sử dụng'}
    </span>
  );
}

function TopicEditor({
  original,
  cancelHref,
  listHref,
  saved,
}: {
  original?: Topic;
  cancelHref: string;
  listHref: string;
  saved: (topic: Topic) => void;
}) {
  const [name, setName] = useState(original?.title ?? ''),
    [busy, setBusy] = useState(false),
    [uncertain, setUncertain] = useState(false),
    [error, setError] = useState(''),
    request = useRef<{ name: string; key: string }>(),
    lock = useRef(false);
  return (
    <section className="vw-surface vw-topic-editor" aria-labelledby="topic-editor-heading">
      <header className="vw-section-heading">
        <h2 id="topic-editor-heading">Thông tin chủ đề</h2>
      </header>
      {original && (
        <p className="vw-muted">Các từ vựng hiện có vẫn thuộc chủ đề này sau khi đổi tên.</p>
      )}
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          if (lock.current) return;
          const topicName = name.trim();
          if (!topicName || topicName.length > 255) {
            setError('Tên chủ đề phải có từ 1 đến 255 ký tự và không chỉ gồm khoảng trắng.');
            return;
          }
          lock.current = true;
          setBusy(true);
          setError('');
          if (!request.current || request.current.name !== topicName)
            request.current = { name: topicName, key: crypto.randomUUID() };
          try {
            saved(
              await contentApi.save('topics', { topicName }, request.current.key, original?.id),
            );
          } catch (failure) {
            setError(topicErrorMessage(failure));
            if (!original && mutationOutcomeUnknown(failure)) setUncertain(true);
          } finally {
            lock.current = false;
            setBusy(false);
          }
        }}
      >
        <label className="api-field">
          Tên chủ đề
          <input
            name="topicName"
            required
            maxLength={255}
            placeholder="Ví dụ: Du lịch và khách sạn"
            value={name}
            disabled={busy || uncertain}
            aria-invalid={!!error}
            aria-describedby={error ? 'topic-name-error' : undefined}
            onChange={(event) => {
              setName(event.target.value);
              setError('');
            }}
          />
        </label>
        {error && (
          <p id="topic-name-error" className="api-error" role="alert">
            {error}
          </p>
        )}
        {uncertain && (
          <p className="api-blocked" role="status">
            Chưa xác định kết quả tạo. Tên chủ đề được giữ nguyên; thử lại sẽ dùng cùng yêu cầu để
            tránh tạo trùng. Có thể mở danh sách để kiểm tra trước.
          </p>
        )}
        <div className="vw-row-actions vw-topic-editor-actions">
          <Link className="vw-secondary" href={cancelHref}>
            Hủy
          </Link>
          {uncertain && (
            <Link className="vw-secondary" href={listHref}>
              Kiểm tra danh sách
            </Link>
          )}
          <button type="submit" className="vw-primary" disabled={busy}>
            {busy
              ? 'Đang lưu…'
              : uncertain
                ? 'Thử lại cùng yêu cầu'
                : original
                  ? 'Lưu thay đổi'
                  : 'Tạo chủ đề'}
          </button>
        </div>
      </form>
    </section>
  );
}

function TopicWords({
  topic,
  writes,
  mutation,
  search,
  setSearch,
  detach,
  assign,
  assignmentError,
  refreshVersion,
  refreshTopic,
}: {
  topic: Topic;
  writes: boolean;
  mutation: TopicMutation | null;
  search: TopicWordSearch;
  setSearch: (search: TopicWordSearch) => void;
  detach: (topic: Topic, word?: Vocabulary) => Promise<void>;
  assign: (topic: Topic, wordIds: string[]) => Promise<boolean>;
  assignmentError?: string;
  refreshVersion: number;
  refreshTopic: () => void;
}) {
  const [showBank, setShowBank] = useState(false);
  const [bankSearch, setBankSearch] = useState<TopicWordSearch>({ keyword: '', page: 1 });
  const [topicStatus, setTopicStatus] = useState<TopicStatusFilter>('');
  const [selectedWords, setSelectedWords] = useState<VocabularySelection[]>([]);
  const selectionLimit = selectedWords.length >= MAX_TOPIC_VOCABULARY_ASSIGNMENT_SIZE;
  const canEdit = writes && !topic.deleted;
  const picking = canEdit && showBank;
  const { keyword, page } = picking ? bankSearch : search;
  const updateSearch = picking ? setBankSearch : setSearch;
  const listTitle = picking ? 'Chọn từ trong Kho từ vựng' : 'Từ vựng thuộc chủ đề';
  const params = new URLSearchParams({
    keyword,
    page: String(page),
    size: '10',
  });
  if (picking) {
    params.set('excludeTopicId', topic.id);
    if (topicStatus) params.set('topicStatus', topicStatus);
  } else {
    params.set('topicId', topic.id);
  }
  const vocabularyNavigation = new URLSearchParams(params);
  vocabularyNavigation.delete('excludeTopicId');
  const state = useResource(`topic-words:${refreshVersion}:${params}`, (signal) =>
    contentApi.list('vocabulary', params, signal),
  );
  const lastPage = state.data ? Math.max(1, Math.ceil(state.data.total / state.data.size)) : page;
  const pageOutOfRange = page > lastPage;
  const result = pageOutOfRange ? undefined : state.data;
  const selectedIds = new Set(selectedWords.map(({ id }) => id));
  const canSelectWord = (word: Vocabulary) =>
    !word.deleted && !word.topics.some(({ topicId }) => topicId === topic.id);
  const pageWordsToSelect =
    result?.items.filter((word) => canSelectWord(word) && !selectedIds.has(word.id)) ?? [];
  const pageWordsOverLimit =
    selectedWords.length + pageWordsToSelect.length - MAX_TOPIC_VOCABULARY_ASSIGNMENT_SIZE;
  useEffect(() => {
    if (pageOutOfRange) updateSearch({ keyword, page: lastPage });
  }, [keyword, lastPage, pageOutOfRange, updateSearch]);

  function addSelectedWords(words: VocabularySelection[]) {
    setSelectedWords((current) => {
      const next = new Map(current.map((word) => [word.id, word]));
      for (const { id, title } of words) next.set(id, { id, title });
      return next.size <= MAX_TOPIC_VOCABULARY_ASSIGNMENT_SIZE ? [...next.values()] : current;
    });
  }

  function setWordSelected(word: VocabularySelection, checked: boolean) {
    if (checked) addSelectedWords([word]);
    else setSelectedWords((current) => current.filter(({ id }) => id !== word.id));
  }

  async function submitSelectedWords() {
    if (
      await assign(
        topic,
        selectedWords.map(({ id }) => id),
      )
    )
      setSelectedWords([]);
  }

  return (
    <>
      {canEdit && <VocabularyBatchEditor workspace fixedTopic={topic} onSaved={refreshTopic} />}
      <section className="vw-surface vw-topic-list" aria-labelledby="topic-words-heading">
        <header className="vw-section-heading">
          <div className="vw-api-heading-title">
            <h2 id="topic-words-heading">{listTitle}</h2>
            {result && <span className="vw-count">{result.total} từ vựng</span>}
          </div>
          {canEdit && (
            <div className="vw-row-actions">
              <button
                type="button"
                className="vw-secondary"
                disabled={!!mutation}
                onClick={() => setShowBank(!picking)}
              >
                {picking ? 'Về danh sách từ trong chủ đề' : 'Thêm từ có sẵn'}
              </button>
              {!picking && (
                <button
                  type="button"
                  className="vw-secondary"
                  disabled={!!mutation || topic.vocabularyCount === 0}
                  onClick={() => void detach(topic)}
                >
                  {mutation?.kind === 'detachAll' ? 'Đang gỡ từ…' : 'Gỡ tất cả từ'}
                </button>
              )}
            </div>
          )}
          <div className="vw-topic-picker-filters">
            <ManagementSearch
              compact
              key={String(picking)}
              value={keyword}
              change={(value) => updateSearch({ keyword: value, page: 1 })}
              className="vw-search"
              placeholder="Tìm từ hoặc nghĩa…"
            />
            {picking && (
              <label className="api-field vw-warehouse-filter">
                <select
                  aria-label="Tình trạng chủ đề"
                  value={topicStatus}
                  disabled={!!mutation}
                  onChange={(event) => {
                    setTopicStatus(event.target.value as TopicStatusFilter);
                    setBankSearch((current) => ({ ...current, page: 1 }));
                  }}
                >
                  <option value="">Tất cả từ vựng</option>
                  <option value="unassigned">Chưa có chủ đề</option>
                  <option value="assigned">Đã có chủ đề</option>
                </select>
              </label>
            )}
          </div>
        </header>
        {picking && (
          <div className="vw-topic-selection">
            <div>
              <p className="vw-muted" role="status">
                Đã chọn {selectedWords.length} từ.
                {selectionLimit &&
                  ` Đã đạt giới hạn ${MAX_TOPIC_VOCABULARY_ASSIGNMENT_SIZE} từ mỗi lượt.`}
                {!selectionLimit &&
                  pageWordsOverLimit > 0 &&
                  ` Bỏ chọn ${pageWordsOverLimit} từ để chọn hết trang này.`}
              </p>
              {!!selectedWords.length && (
                <details className="vw-topic-picked-words">
                  <summary>Xem từ đã chọn</summary>
                  <ul>
                    {selectedWords.map((word) => (
                      <li key={word.id}>
                        <button
                          type="button"
                          className="vw-secondary"
                          aria-label={`Bỏ chọn từ “${word.title}”`}
                          disabled={!!mutation}
                          onClick={() => setWordSelected(word, false)}
                        >
                          <span lang="en">{word.title}</span>
                          <VocabularyWorkspaceIcon name="close" />
                        </button>
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </div>
            <div className="vw-row-actions">
              <button
                type="button"
                className="vw-secondary"
                disabled={
                  !!mutation || state.loading || !pageWordsToSelect.length || pageWordsOverLimit > 0
                }
                onClick={() => addSelectedWords(pageWordsToSelect)}
              >
                Chọn tất cả trên trang này
              </button>
              <button
                type="button"
                className="vw-secondary"
                disabled={!!mutation || !selectedWords.length}
                onClick={() => setSelectedWords([])}
              >
                Bỏ chọn tất cả
              </button>
              <button
                type="button"
                className="vw-primary"
                disabled={!!mutation || !selectedWords.length}
                onClick={() => void submitSelectedWords()}
              >
                {mutation?.kind === 'assignWords' ? 'Đang thêm…' : 'Thêm vào chủ đề'}
              </button>
            </div>
            {assignmentError && (
              <p className="api-error" role="alert">
                {assignmentError}
              </p>
            )}
          </div>
        )}
        <ResourceState
          {...state}
          loading={state.loading || pageOutOfRange}
          retry={state.reload}
          empty={result?.items.length === 0}
        />
        {!!result?.items.length && (
          <ul className="vw-list" role="list" aria-label={listTitle}>
            {result.items.map((word) => {
              const wordPath = `/vocabulary/${encodeURIComponent(word.id)}`;
              const checked = selectedIds.has(word.id);
              const definitionId = `topic-word-definition-${word.id}`;
              return (
                <li className="vw-list-row vw-topic-row" key={word.id}>
                  {picking ? (
                    <label className="vw-topic-check">
                      <input
                        type="checkbox"
                        aria-label={`Chọn từ “${word.title}”`}
                        aria-describedby={word.fields.definition ? definitionId : undefined}
                        checked={checked}
                        disabled={
                          !!mutation || (!checked && (selectionLimit || !canSelectWord(word)))
                        }
                        onChange={(event) => setWordSelected(word, event.target.checked)}
                      />
                    </label>
                  ) : (
                    <span className="vw-list-marker">
                      <VocabularyWorkspaceIcon name="book" />
                    </span>
                  )}
                  <div className="vw-list-copy">
                    <div className="vw-word-heading">
                      <Link
                        className="vw-list-title"
                        href={`${wordPath}?${vocabularyNavigation}`}
                        lang="en"
                      >
                        {word.title}
                      </Link>
                      <div className="vw-api-word-meta">
                        {word.fields.phonetic && <span lang="en">{word.fields.phonetic}</span>}
                        {word.fields.partOfSpeech && (
                          <span className="vw-api-pos" lang="en">
                            {word.fields.partOfSpeech}
                          </span>
                        )}
                      </div>
                    </div>
                    <p className="vw-muted" id={definitionId}>
                      {word.fields.definition}
                    </p>
                    {picking && <VocabularyTopicLinks topics={word.topics} />}
                    {word.deleted && (
                      <span className="vw-topic-status" data-archived>
                        Đã xóa
                      </span>
                    )}
                  </div>
                  {canEdit && !picking && !word.deleted && (
                    <div className="vw-row-actions">
                      <VocabularyActions
                        editHref={`${wordPath}/edit?${params}`}
                        onDelete={() => void detach(topic, word)}
                        busy={!!mutation}
                        deleting={mutation?.kind === 'detachWord' && mutation.id === word.id}
                        detach
                      />
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        {lastPage > 1 && result && (
          <NumberedPagination
            page={result.page}
            totalPages={lastPage}
            onPage={(nextPage) => updateSearch({ keyword, page: nextPage })}
          />
        )}
      </section>
    </>
  );
}

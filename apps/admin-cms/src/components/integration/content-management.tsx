'use client';
/* eslint-disable @next/next/no-img-element -- URLs are supplied and validated by the backend adapter. */
import { LessonFields, LessonReader } from './lesson-workspace';
import { Icon } from '../../../../web/src/components/ui/icon';
import { QuestionBadges } from './question-content';
import editor from './question-editor.module.css';
import notice from './notice-dialog.module.css';
import exam from './test-editor.module.css';
import css from './lesson-workspace.module.css';
import { ManagementList, ManagementHeading } from '../ui/management-list';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import {
  Blocked,
  ResourceState,
  useResource,
} from '../../../../web/src/components/integration/shared';
import { failureMessage, mutationOutcomeUnknown } from '../../../../web/src/lib/integration/client';
import type { Page } from '../../../../web/src/lib/integration/contracts';
import {
  contentApi,
  bankApi,
  emptyQuestion,
  optionalVocabularyFields,
  type ContentKind,
  type QuestionInput,
} from '../../lib/integration/content-api';
import { useQuestionRemoval } from './question-removal';
import { cmsApi } from '../../lib/integration/repositories';
import { QuestionCreator } from './question-creator';
import {
  MediaUpload,
  uploadQuestionFile,
  uploadGroupAudio,
  validateMediaFile,
  type PendingUpload,
} from '../../../../web/src/components/integration/media-upload';
import { ReadingEditor, type ReadingHandle } from './reading-editor';
import { RelationPicker } from './relation-picker';
import { ManagementSearch, PublicationSearch } from './management-search';
import { SafeMarkdown } from '../demo/workspace-primitives';
import { QuestionDetailContent } from './question-content';
import { NumberedPagination } from '../ui/numbered-pagination';
import {
  VocabularyDetailsToggle,
  VocabularyWorkspaceHeader,
  VocabularyWorkspaceIcon,
  VocabularyTopicLinks,
} from '../vocabulary/vocabulary-workspace-ui';
import { VocabularyActions } from './vocabulary-actions';
import { VocabularyBatchEditor } from './vocabulary-batch-editor';
import { VocabularySaveResults } from './vocabulary-save-results';
import { vocabularyFields } from '../../lib/integration/vocabulary-fields';
import {
  rememberVocabularySaveReceipt,
  vocabularyWarehouseHref,
  type VocabularySaveReceipt,
} from '../../lib/integration/vocabulary-save-result';

const MANAGEMENT_PAGE_SIZE = 10;

export function useCmsLocation() {
  const path = usePathname(),
    search = useSearchParams(),
    router = useRouter();
  const section = path.split('/')[1];
  let id = path.split('/')[2];
  try {
    if (id) id = decodeURIComponent(id);
  } catch {
    /* The transport rejects invalid identifiers. */
  }
  const params = new URLSearchParams(search.toString());
  if (section === 'lessons') params.delete('category');
  return {
    path,
    id,
    section,
    params,
    router,
    href: (itemId?: string, edit = false) =>
      `/${section}${itemId ? '/' + encodeURIComponent(itemId) + (edit ? '/edit' : '') : ''}?${params}`,
    update: (key: string, value: string) => {
      params.set(key, value);
      if (key !== 'page') params.set('page', '1');
      router.push(`/${section}?${params}`);
    },
  };
}

export function useNumberedManagementResource<T>(
  { id, path, params, router }: ReturnType<typeof useCmsLocation>,
  key: string,
  list: (params: URLSearchParams, signal: AbortSignal) => Promise<Page<T>>,
  read?: (id: string, signal: AbortSignal) => Promise<T>,
  refreshVersion = 0,
) {
  const search = params.toString();
  const requestParams = new URLSearchParams(search);
  if (!id) {
    const requestedPage = Number(params.get('page') ?? 1);
    const validPage =
      Number.isSafeInteger(requestedPage) && requestedPage >= 1 && requestedPage <= 2_147_483_647;
    requestParams.set('page', String(validPage ? requestedPage : 1));
    requestParams.set('size', String(MANAGEMENT_PAGE_SIZE));
  }
  const state = useResource(
    `${key}:${id}:${requestParams}`,
    async (signal) => {
      if (!id) return { detail: null, page: await list(requestParams, signal) };
      if (id === 'new' || !read) return { detail: null, page: null };
      return { detail: await read(id, signal), page: null };
    },
    refreshVersion,
  );
  const page = state.data?.page;
  const totalPages = Math.max(1, Math.ceil((page?.total ?? 0) / MANAGEMENT_PAGE_SIZE));
  const pageOutOfRange = !!page && page.page > totalPages;
  useEffect(() => {
    if (!pageOutOfRange) return;
    const next = new URLSearchParams(search);
    next.set('page', String(totalPages));
    router.replace(`${path}?${next}`, { scroll: false });
  }, [pageOutOfRange, path, router, search, totalPages]);

  return {
    ...state,
    loading: state.loading || pageOutOfRange,
    page: pageOutOfRange ? null : page,
    totalPages,
  };
}

export function ManagementPager({
  data,
  onPage,
}: {
  data: { page: number; size: number; total: number };
  onPage: (n: number) => void;
}) {
  return (
    <nav className="api-actions" aria-label="Phân trang">
      <button disabled={data.page <= 1} onClick={() => onPage(data.page - 1)}>
        Trang trước
      </button>
      <span>
        Trang {data.page} · {data.total} bản ghi
      </span>
      <button disabled={data.page * data.size >= data.total} onClick={() => onPage(data.page + 1)}>
        Trang sau
      </button>
    </nav>
  );
}
const contentFields = {
  topics: [['topicName', 'Tên chủ đề', 255]],
  vocabulary: [['topicId', 'ID chủ đề', 36], ...vocabularyFields],
  lessons: [
    ['lessonTitle', 'Tiêu đề', 255],
    ['contentMarkdown', 'Nội dung Markdown', 100000],
    ['status', 'Trạng thái', 20],
  ],
} satisfies Record<ContentKind, ReadonlyArray<readonly [string, string, number]>>;
function lessonStatus(status: string) {
  if (status === 'DRAFT') return 'Bản nháp';
  if (status === 'PUBLISHED') return 'Đã xuất bản';
  if (status === 'ARCHIVED') return 'Đã lưu trữ';
  return 'Chưa có trạng thái';
}

type ContentManagementProps = {
  kind: 'vocabulary' | 'lessons';
  writes: boolean;
};

export function ContentManagement(props: ContentManagementProps) {
  const location = useCmsLocation();
  const token = props.kind === 'vocabulary' && !location.id && location.params.get('saved');
  if (props.writes && token) {
    return (
      <VocabularySaveResults
        token={token}
        topicId={location.params.get('topicId') ?? undefined}
        requestedPage={location.params.get('page')}
        detailHref={location.href}
        onPage={(page) => location.update('page', String(page))}
      />
    );
  }
  return <ContentLibrary {...props} location={location} />;
}

function ContentLibrary({
  kind,
  writes,
  location,
}: ContentManagementProps & { location: ReturnType<typeof useCmsLocation> }) {
  const { id, path, section, params, href, update, router } = location;
  if (kind === 'lessons') params.delete('category');
  const state = useNumberedManagementResource(
    location,
    `content:${kind}`,
    (params, signal) => contentApi.list(kind, params, signal),
    (id, signal) => contentApi.read(kind, id, signal),
  );
  const noticeKey = kind === 'vocabulary' ? 'vocabularyNotice' : 'lessonNotice';
  const deleted = writes && params.get(noticeKey) === 'deleted';
  params.delete(noticeKey);
  const [error, setError] = useState(''),
    [deletingId, setDeletingId] = useState(''),
    [listDeleted, setListDeleted] = useState(false),
    lock = useRef(false);
  const detail = state.data?.detail;
  function handleVocabularySaved(receipt?: VocabularySaveReceipt) {
    if (receipt) {
      const token = rememberVocabularySaveReceipt({ ...receipt, topicId: undefined });
      router.replace(vocabularyWarehouseHref(undefined, token));
    } else {
      state.reload();
    }
  }
  const remove = async (item: { id: string; title: string }) => {
    if (
      !writes ||
      lock.current ||
      !window.confirm(
        `Xóa “${item.title}” khỏi nội dung đang sử dụng? Bản ghi được lưu trữ để giữ lịch sử học tập.`,
      )
    )
      return;
    lock.current = true;
    setDeletingId(item.id);
    setError('');
    setListDeleted(false);
    try {
      await contentApi.remove(kind, item.id);
      if (id) {
        const next = new URLSearchParams(params);
        next.set(noticeKey, 'deleted');
        router.replace(`/${section}?${next}`);
      } else {
        setListDeleted(true);
        state.reload();
      }
    } catch (failure) {
      setError(failureMessage(failure));
      if (!id) state.reload();
    } finally {
      lock.current = false;
      setDeletingId('');
    }
  };
  if (kind === 'vocabulary') {
    const isNew = id === 'new';
    const isEditing = path.endsWith('/edit');
    const page = state.page;
    const topicStatus = params.get('topicStatus') ?? (params.has('topicId') ? 'topic' : '');
    const warehouseSearch = (
      <ManagementSearch
        className="vw-search"
        compact
        placeholder="Tìm từ hoặc nghĩa…"
        value={params.get('keyword') ?? ''}
        change={(value) => update('keyword', value)}
      />
    );
    const renderWarehouse = (addAction?: ReactNode) => (
      <>
        {(deleted || listDeleted) && (
          <p role="status" className="api-success">
            Đã xóa từ vựng khỏi thư viện đang sử dụng.
          </p>
        )}
        <section className="vw-surface vw-api-warehouse" aria-labelledby="vw-warehouse-title">
          <div className="vw-section-heading">
            <div className="vw-api-heading-title">
              <h2 id="vw-warehouse-title">Kho từ vựng</h2>
              {page && <span className="vw-count">{page.total.toLocaleString('vi-VN')} từ</span>}
            </div>
            <div className="vw-list-search-actions">
              {addAction}
              <label className="api-field vw-warehouse-filter">
                <select
                  aria-label="Chủ đề"
                  value={topicStatus}
                  onChange={(event) => {
                    const next = new URLSearchParams(params);
                    next.delete('topicId');
                    next.delete('topicStatus');
                    if (event.target.value) next.set('topicStatus', event.target.value);
                    next.set('page', '1');
                    router.push(`/vocabulary?${next}`);
                  }}
                >
                  <option value="">Tất cả chủ đề</option>
                  <option value="assigned">Đã có chủ đề</option>
                  <option value="unassigned">Chưa có chủ đề</option>
                  {topicStatus === 'topic' && <option value="topic">Chủ đề đã chọn</option>}
                </select>
              </label>
              {warehouseSearch}
            </div>
          </div>
          <ResourceState {...state} retry={state.reload} />
          {page?.items.length === 0 && (
            <div className="vw-api-empty" role="status">
              <span className="vw-list-marker">
                <VocabularyWorkspaceIcon name="search" />
              </span>
              <div>
                <strong>Chưa có từ vựng phù hợp.</strong>
                {params.get('keyword') && <p className="vw-muted">Hãy thử một từ khóa khác.</p>}
              </div>
            </div>
          )}
          {!!page?.items.length && (
            <>
              <VocabularyWarehouseRows
                items={page.items}
                href={href}
                deletingId={deletingId}
                onDelete={writes ? (item) => void remove(item) : undefined}
              />
              {state.totalPages > 1 && (
                <NumberedPagination
                  page={page.page}
                  totalPages={state.totalPages}
                  onPage={(pageNumber) => update('page', String(pageNumber))}
                />
              )}
            </>
          )}
        </section>
      </>
    );
    return (
      <div className="vw-workspace vw-api-vocabulary">
        <VocabularyWorkspaceHeader
          kind="vocabulary"
          title={
            isNew ? 'Thêm từ vựng' : isEditing ? 'Chỉnh sửa từ vựng' : (detail?.title ?? 'Từ vựng')
          }
          description={
            !writes
              ? 'Bạn chỉ có quyền xem và tra cứu từ vựng.'
              : !id
                ? 'Tra cứu và quản lý từ vựng TOEIC trong kho.'
                : undefined
          }
          back={id ? { href: href(), label: 'Danh sách từ vựng' } : undefined}
          actions={
            !id ? (
              <Link className="vw-secondary" href="/topics">
                <VocabularyWorkspaceIcon name="topics" />
                Chủ đề từ vựng
              </Link>
            ) : undefined
          }
        />
        {!id ? (
          <>
            {writes ? (
              <VocabularyBatchEditor
                workspace
                onSaved={handleVocabularySaved}
                renderAfterIntake={renderWarehouse}
              />
            ) : (
              renderWarehouse()
            )}
          </>
        ) : (
          <>
            <ResourceState {...state} retry={state.reload} />
            {detail && !isEditing && (
              <VocabularyRecord
                detail={detail}
                editHref={writes && !detail.deleted ? href(id, true) : undefined}
                deleting={!!deletingId}
                onDelete={() => void remove(detail)}
              />
            )}
            {(isNew || (isEditing && detail)) &&
              (detail?.deleted ? (
                <Blocked>Nội dung đã xóa không thể chỉnh sửa.</Blocked>
              ) : writes ? (
                isNew ? (
                  <VocabularyIntakePage
                    topicId={params.get('topicId')}
                    onSaved={handleVocabularySaved}
                  />
                ) : (
                  <ContentEditor
                    key={id}
                    kind={kind}
                    original={detail ?? undefined}
                    saved={(item) => window.location.assign(href(item.id))}
                    cancelHref={href(id)}
                  />
                )
              ) : (
                <Blocked>Thao tác ghi đang tắt.</Blocked>
              ))}
          </>
        )}
        {error && (
          <p role="alert" className="api-error">
            {error}
          </p>
        )}
      </div>
    );
  }
  return (
    <>
      {id ? (
        <>
          <Link href={href()}>← Quay lại danh sách</Link>
          <h1>
            {id === 'new'
              ? 'Tạo bài học ngữ pháp'
              : path.endsWith('/edit')
                ? 'Chỉnh sửa bài học ngữ pháp'
                : 'Chi tiết bài học ngữ pháp'}
          </h1>
        </>
      ) : (
        <ManagementHeading kind="lessons" createHref={writes ? href('new') : undefined}>
          Quản lý bài học ngữ pháp
        </ManagementHeading>
      )}
      {!writes && <p>Bạn chỉ có quyền xem và tra cứu bài học ngữ pháp.</p>}
      {!id && <PublicationSearch params={params} update={update} resetHref="/lessons" />}
      {!id && (deleted || listDeleted) && (
        <p role="status" className="api-success">
          Đã xóa bài học ngữ pháp khỏi thư viện đang sử dụng.
        </p>
      )}
      <ResourceState {...state} retry={state.reload} empty={state.page?.items.length === 0} />
      {state.page && (
        <ManagementList
          kind="lessons"
          total={state.page.total}
          page={state.page.page}
          size={state.page.size}
          deletingId={deletingId}
          rows={state.page.items.map((item) => ({
            id: item.id,
            title: item.title,
            href: href(item.id),
            status: item.deleted ? 'DELETED' : item.fields.status,
            editHref: writes && !item.deleted ? href(item.id, true) : undefined,
            remove: writes && !item.deleted ? () => void remove(item) : undefined,
          }))}
        >
          <NumberedPagination
            page={state.page.page}
            totalPages={state.totalPages}
            onPage={(page) => update('page', String(page))}
          />
        </ManagementList>
      )}
      {detail && !path.endsWith('/edit') && (
        <>
          <article className={'api-card ' + css.summary}>
            <h2>{detail.title}</h2>
            <span className={css.badge} data-status={detail.fields.status}>
              {lessonStatus(detail.fields.status)}
            </span>
            {writes && !detail.deleted && (
              <div className="api-actions">
                <Link className="api-primary-action" href={href(id, true)}>
                  Chỉnh sửa
                </Link>
                <button
                  type="button"
                  className="api-danger-action"
                  disabled={!!deletingId}
                  onClick={() => void remove(detail)}
                >
                  {deletingId ? 'Đang xóa…' : 'Xóa bài học'}
                </button>
              </div>
            )}
          </article>
          <LessonReader text={detail.fields.contentMarkdown} />
        </>
      )}
      {(id === 'new' || (path.endsWith('/edit') && state.data?.detail)) &&
        (state.data?.detail?.deleted ? (
          <Blocked>Nội dung đã xóa không thể chỉnh sửa.</Blocked>
        ) : writes ? (
          <ContentEditor
            key={id}
            kind={kind}
            original={state.data?.detail ?? undefined}
            saved={(item) => window.location.assign(href(item.id))}
            cancelHref={id === 'new' ? href() : href(id)}
          />
        ) : (
          <Blocked>Thao tác ghi đang tắt.</Blocked>
        ))}
      {error && (
        <p role="alert" className="api-error">
          {error}
        </p>
      )}
    </>
  );
}

type VocabularyRecordData = Awaited<ReturnType<typeof contentApi.read>>;

function VocabularyWarehouseRows({
  items,
  href,
  deletingId,
  onDelete,
}: {
  items: VocabularyRecordData[];
  href: (id: string, edit?: boolean) => string;
  deletingId: string;
  onDelete?: (item: VocabularyRecordData) => void;
}) {
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const listId = useId();
  return (
    <ul className="vw-list" role="list">
      {items.map((item) => {
        const expanded = expandedId === item.id;
        const detailsId = `${listId}-${item.id}`;
        const toggleDetails = () =>
          setExpandedId((current) => (current === item.id ? null : item.id));
        return (
          <li className="vw-list-row vw-api-word-row" key={item.id}>
            <span className="vw-list-marker" aria-hidden="true">
              {Array.from(item.title)[0]?.toLocaleUpperCase()}
            </span>
            <div className="vw-list-copy">
              <div className="vw-word-heading">
                <h3 className="vw-list-title" lang="en">
                  <button
                    type="button"
                    className="vw-word-title-toggle"
                    aria-expanded={expanded}
                    aria-controls={detailsId}
                    onClick={toggleDetails}
                  >
                    {item.title}
                  </button>
                </h3>
                <div className="vw-api-word-meta">
                  {item.fields.phonetic && <span lang="en">{item.fields.phonetic}</span>}
                  {item.fields.partOfSpeech && (
                    <span className="vw-api-pos" lang="en">
                      {item.fields.partOfSpeech}
                    </span>
                  )}
                  {item.deleted && <span className="vw-count">Đã xóa</span>}
                </div>
              </div>
              <VocabularyTopicLinks topics={item.topics} />
            </div>
            {item.fields.definition && (
              <p className="vw-api-word-definition">{item.fields.definition}</p>
            )}
            <div className="vw-row-actions vw-list-row-actions">
              <VocabularyDetailsToggle
                expanded={expanded}
                controls={detailsId}
                label="Xem chi tiết"
                onToggle={toggleDetails}
              />
              {onDelete && !item.deleted && (
                <VocabularyActions
                  editHref={href(item.id, true)}
                  onDelete={() => onDelete(item)}
                  busy={!!deletingId}
                  deleting={deletingId === item.id}
                />
              )}
            </div>
            <div className="vw-inline-word-details" id={detailsId} hidden={!expanded}>
              {expanded && <VocabularyRecordFields detail={item} />}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function VocabularyRecord({
  detail,
  editHref,
  deleting,
  onDelete,
}: {
  detail: VocabularyRecordData;
  editHref?: string;
  deleting: boolean;
  onDelete: () => void;
}) {
  return (
    <section className="vw-surface vw-api-record" aria-labelledby="vw-record-title">
      <div className="vw-section-heading">
        <div className="vw-api-heading-title">
          <h2 id="vw-record-title">Thông tin từ vựng</h2>
          {detail.deleted && <span className="vw-count">Đã xóa</span>}
        </div>
        {editHref && (
          <div className="vw-row-actions">
            <Link className="vw-secondary" href={editHref}>
              <VocabularyWorkspaceIcon name="edit" />
              Chỉnh sửa
            </Link>
            <button
              className="api-danger-action"
              type="button"
              onClick={onDelete}
              disabled={deleting}
            >
              {deleting ? 'Đang xóa…' : 'Xóa'}
            </button>
          </div>
        )}
      </div>
      <VocabularyRecordFields detail={detail} />
    </section>
  );
}

function VocabularyRecordFields({ detail }: { detail: VocabularyRecordData }) {
  const topicId = detail.fields.topicId;
  const topic = useResource(`vocabulary-record-topic:${topicId}`, (signal) =>
    topicId && detail.topics.some((topic) => topic.topicId === topicId && !topic.topicName)
      ? contentApi.read('topics', topicId, signal)
      : Promise.resolve(undefined),
  );
  return (
    <dl className="vw-api-record-fields">
      {contentFields.vocabulary
        .filter(([key]) => key !== 'word')
        .map(([key, label]) => (
          <div data-field={key} key={key}>
            <dt>{key === 'topicId' ? 'Chủ đề' : label}</dt>
            <dd
              lang={
                ['englishDefinition', 'example', 'partOfSpeech', 'phonetic'].includes(key) &&
                detail.fields[key]
                  ? 'en'
                  : undefined
              }
            >
              {key === 'topicId' ? (
                <VocabularyTopicLinks
                  topics={detail.topics.map((membership) =>
                    membership.topicId === topicId && !membership.topicName
                      ? { ...membership, topicName: topic.data?.title }
                      : membership,
                  )}
                />
              ) : (
                detail.fields[key] || <span className="vw-muted">Chưa có</span>
              )}
            </dd>
          </div>
        ))}
    </dl>
  );
}

function VocabularyIntakePage({
  topicId,
  onSaved,
}: {
  topicId: string | null;
  onSaved: (receipt?: VocabularySaveReceipt) => void;
}) {
  const topic = useResource(`vocabulary-intake-topic:${topicId ?? ''}`, (signal) =>
    topicId ? contentApi.read('topics', topicId, signal) : Promise.resolve(undefined),
  );
  if (topicId && !topic.data) return <ResourceState {...topic} retry={topic.reload} />;
  if (topic.data?.deleted) return <Blocked>Chủ đề đã xóa không thể thêm từ vựng.</Blocked>;
  return (
    <VocabularyBatchEditor
      key={topicId ?? 'warehouse'}
      fixedTopic={topic.data}
      initiallyOpen
      workspace
      onSaved={onSaved}
    />
  );
}

function ContentEditor({
  kind,
  original,
  saved,
  cancelHref,
}: {
  kind: ContentKind;
  original?: Awaited<ReturnType<typeof contentApi.read>>;
  saved: (v: Awaited<ReturnType<typeof contentApi.read>>) => void;
  cancelHref: string;
}) {
  const [values, setValues] = useState<Record<string, string>>(
    // The learning API still requires a category on creation. Keep existing values on edits.
    original?.fields ??
      (kind === 'lessons' ? { status: 'DRAFT', category: 'Ngữ pháp' } : { status: 'DRAFT' }),
  );
  const vocabulary = kind === 'vocabulary';
  const unassigned = vocabulary && !!original && !original.fields.topicId;
  const [busy, setBusy] = useState(false),
    [uncertain, setUncertain] = useState(false),
    [error, setError] = useState(''),
    [preview, setPreview] = useState(false),
    key = useRef<string>(),
    lock = useRef(false);

  const committed = useRef(false);
  const leaveDialog = useRef<HTMLDialogElement>(null);
  const destination = useRef<HTMLAnchorElement | null>(null);
  const leaving = useRef(false);
  const dirty =
    kind === 'lessons' &&
    contentFields.lessons.some(
      ([field]) =>
        (values[field] ?? '') !== (original?.fields[field] ?? (field === 'status' ? 'DRAFT' : '')),
    );
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      if (!committed.current && !leaving.current) {
        event.preventDefault();
        event.returnValue = '';
      }
    };
    const click = (event: MouseEvent) => {
      const anchor = event.target instanceof Element ? event.target.closest('a') : null;
      if (
        !anchor ||
        leaving.current ||
        !anchor.hasAttribute('href') ||
        anchor.target === '_blank' ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey ||
        event.button !== 0 ||
        committed.current
      )
        return;
      event.preventDefault();
      event.stopPropagation();
      destination.current = anchor;
      leaveDialog.current?.showModal();
    };
    window.addEventListener('beforeunload', warn);
    document.addEventListener('click', click, true);
    return () => {
      window.removeEventListener('beforeunload', warn);
      document.removeEventListener('click', click, true);
    };
  }, [dirty]);
  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (lock.current) return;
    if (kind === 'lessons' && values.contentMarkdown?.length > 100000) {
      setError('Nội dung bài học vượt giới hạn 100.000 ký tự.');
      return;
    }
    const missing = contentFields[kind].find(
      ([name]) =>
        !optionalVocabularyFields.includes(name) &&
        !(name === 'topicId' && unassigned) &&
        !(values[name] ?? '').trim(),
    );
    if (missing) {
      setError(`Vui lòng nhập ${missing[1].toLowerCase()}.`);
      return;
    }
    lock.current = true;
    setBusy(true);
    setError('');
    key.current ??= crypto.randomUUID();
    try {
      const payload = { ...values };
      // A title or status change must not rewrite the stored Markdown.
      if (
        kind === 'lessons' &&
        original &&
        values.contentMarkdown === original.fields.contentMarkdown
      ) {
        delete payload.contentMarkdown;
      }
      if (vocabulary && payload.topicId === original?.fields.topicId) delete payload.topicId;
      const result = await contentApi.save(kind, payload, key.current, original?.id);
      committed.current = true;
      saved(result);
    } catch (e) {
      setError(failureMessage(e));
      if (!original && mutationOutcomeUnknown(e)) setUncertain(true);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };
  if (kind === 'lessons')
    return (
      <>
        <dialog
          ref={leaveDialog}
          className={notice.dialog}
          role="alertdialog"
          aria-labelledby="leave-lesson-title"
          aria-describedby="leave-lesson-description"
          onClose={() => {
            destination.current = null;
          }}
        >
          <div className={notice.heading}>
            <span data-warning>
              <Icon name="info" />
            </span>
            <h2 id="leave-lesson-title">Bài học có thay đổi chưa lưu</h2>
          </div>
          <div className={notice.body}>
            <p id="leave-lesson-description">
              Nếu rời trang bây giờ, bạn sẽ mất những thay đổi chưa lưu trong bài học này.
            </p>
          </div>
          <div className={notice.buttons}>
            <button
              type="button"
              className={notice.primary}
              onClick={() => leaveDialog.current?.close()}
            >
              Tiếp tục soạn
            </button>
            <button
              type="button"
              className={notice.cancel}
              onClick={() => {
                const link = destination.current;
                leaveDialog.current?.close();
                if (!link) return;
                leaving.current = true;
                link.click();
                window.setTimeout(() => {
                  leaving.current = false;
                }, 0);
              }}
            >
              Rời trang
            </button>
          </div>
        </dialog>
        <form onSubmit={submit}>
          <LessonFields
            allowWordImport={!original}
            title={values.lessonTitle ?? ''}
            text={values.contentMarkdown ?? ''}
            disabled={busy || uncertain}
            change={(lessonTitle, contentMarkdown) =>
              setValues({ ...values, lessonTitle, contentMarkdown })
            }
            controls={
              <>
                <div>
                  <strong>Trạng thái</strong>
                  <div className={exam.toggle} role="group" aria-label="Trạng thái">
                    {['DRAFT', 'PUBLISHED'].map((status) => (
                      <button
                        type="button"
                        key={status}
                        disabled={busy || uncertain}
                        aria-pressed={values.status === status}
                        onClick={() => setValues({ ...values, status })}
                      >
                        {status === 'DRAFT' ? 'Bản nháp' : 'Xuất bản'}
                      </button>
                    ))}
                  </div>
                </div>
                {error && (
                  <p className="api-error" role="alert">
                    {error}
                  </p>
                )}
                {uncertain && (
                  <p>
                    Chưa xác định kết quả tạo. Dữ liệu và khóa yêu cầu được giữ nguyên khi thử lại.
                  </p>
                )}
                <button type="submit" disabled={busy}>
                  {busy
                    ? 'Đang lưu…'
                    : uncertain
                      ? 'Thử lại cùng yêu cầu'
                      : original
                        ? 'Lưu thay đổi'
                        : values.status === 'PUBLISHED'
                          ? 'Lưu và xuất bản'
                          : 'Lưu bản nháp'}
                </button>
                <Link href={cancelHref}>Hủy</Link>
              </>
            }
          />
        </form>
      </>
    );
  return (
    <article className={vocabulary ? 'vw-surface vw-api-editor' : 'api-card'}>
      {vocabulary ? (
        <div className="vw-section-heading">
          <h2>Thông tin từ vựng</h2>
        </div>
      ) : (
        <h2>{original ? 'Chỉnh sửa' : 'Tạo mới'}</h2>
      )}
      <form onSubmit={submit}>
        <fieldset
          className={vocabulary ? 'vw-api-editor-fields' : undefined}
          disabled={busy || uncertain}
        >
          {contentFields[kind].map(([name, label, max]) =>
            name === 'topicId' ? (
              <RelationPicker
                key={name}
                kind="topic"
                optional={unassigned}
                value={values[name] ?? ''}
                change={(id) => {
                  setValues((v) => ({ ...v, [name]: id }));
                  setPreview(false);
                }}
              />
            ) : (
              <label className="api-field" key={name} data-field={vocabulary ? name : undefined}>
                {label}
                {['definition', 'example', 'englishDefinition'].includes(name) ? (
                  <textarea
                    aria-label={label}
                    required={!optionalVocabularyFields.includes(name)}
                    maxLength={max}
                    rows={4}
                    value={values[name] ?? ''}
                    onChange={(e) => {
                      setValues((v) => ({ ...v, [name]: e.target.value }));
                      setPreview(false);
                    }}
                  />
                ) : (
                  <input
                    aria-label={label}
                    required={!optionalVocabularyFields.includes(name)}
                    maxLength={max}
                    value={values[name] ?? ''}
                    onChange={(e) => {
                      setValues((v) => ({ ...v, [name]: e.target.value }));
                      setPreview(false);
                    }}
                  />
                )}
              </label>
            ),
          )}
          <button
            className={vocabulary ? 'vw-secondary' : undefined}
            type="button"
            onClick={() => setPreview(true)}
          >
            Xem trước
          </button>
        </fieldset>
        <div className="api-actions">
          <button
            type="submit"
            className={vocabulary ? 'vw-primary' : 'api-primary-action'}
            disabled={busy}
          >
            {busy
              ? 'Đang lưu…'
              : uncertain
                ? 'Thử lại cùng yêu cầu'
                : original
                  ? 'Lưu thay đổi'
                  : 'Tạo mới'}
          </button>
          <Link className={vocabulary ? 'vw-secondary' : undefined} href={cancelHref}>
            Hủy
          </Link>
        </div>
      </form>
      {preview && (
        <>
          <SafeMarkdown
            text={values.contentMarkdown ?? values.definition ?? values.topicName ?? ''}
          />
          {kind === 'vocabulary' && values.englishDefinition?.trim() && (
            <p lang="en">{values.englishDefinition}</p>
          )}
        </>
      )}
      {error && (
        <p role="alert" className="api-error">
          {error}
        </p>
      )}
      {uncertain && (
        <p>Chưa xác định kết quả tạo. Dữ liệu và khóa yêu cầu được giữ nguyên khi thử lại.</p>
      )}
    </article>
  );
}
function QuestionFile({
  sharedLabel,
  kind,
  url,
  pending,
  change,
}: {
  sharedLabel?: string;
  kind: 'IMAGE' | 'AUDIO';
  url?: string | null;
  pending?: PendingUpload;
  change: (file?: PendingUpload) => void;
}) {
  const [issue, setIssue] = useState('');
  const [preview, setPreview] = useState('');
  useEffect(() => {
    if (!pending) {
      setPreview('');
      return;
    }
    const src = URL.createObjectURL(pending.file);
    setPreview(src);
    return () => URL.revokeObjectURL(src);
  }, [pending]);
  const image = kind === 'IMAGE';
  const src = preview || url;
  const title = image ? 'ảnh' : 'audio';
  return (
    <div className={editor.questionFile}>
      <strong>{sharedLabel ?? (image ? 'Ảnh câu hỏi' : 'Audio riêng của câu')}</strong>
      {src &&
        (image ? (
          <img src={src} alt="Ảnh câu hỏi" />
        ) : (
          <audio controls preload="metadata" src={src} aria-label="Audio câu hỏi" />
        ))}
      <div className={editor.imageActions}>
        <label>
          {src ? 'Thay' : 'Thêm'} {title}
          <input
            type="file"
            accept={image ? 'image/jpeg,image/png,image/webp' : 'audio/mpeg,.mp3'}
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (!file) return;
              const error = validateMediaFile(file, kind);
              setIssue(error ?? '');
              if (!error) change({ file, key: crypto.randomUUID() });
            }}
          />
        </label>
        {pending && (
          <button
            type="button"
            onClick={() => {
              change();
              setIssue('');
            }}
          >
            {url ? 'Khôi phục ' + title + ' cũ' : 'Bỏ chọn'}
          </button>
        )}
      </div>
      <small>
        {pending?.file.name ?? (image ? 'JPG, PNG, WebP · Tối đa 2 MB' : 'MP3 · Tối đa 5 MB')}
      </small>
      {issue && <span role="alert">{issue}</span>}
    </div>
  );
}

function ConversationEditor({
  groupId,
  audio,
  change,
  script,
  setScript,
}: {
  groupId: string;
  audio?: PendingUpload;
  change: (file?: PendingUpload) => void;
  script?: string;
  setScript: (text: string) => void;
}) {
  const state = useResource('conversation:' + groupId, (signal) => bankApi.group(groupId, signal));
  const group = state.data;
  if (!group) return <ResourceState {...state} retry={state.reload} />;
  return (
    <>
      <small>
        Audio và nội dung bài nghe dùng chung cho {group.questionIds.length} câu hỏi trong nhóm.
      </small>
      <QuestionFile
        sharedLabel={group.part === 4 ? 'Audio bài nói chung' : 'Audio hội thoại chung'}
        kind="AUDIO"
        url={group.audioUrl}
        pending={audio}
        change={change}
      />
      <label className="api-field">
        {group.part === 4 ? 'Nội dung bài nói' : 'Lời thoại chung'}
        <textarea
          rows={5}
          required={script !== undefined}
          value={script ?? group.transcript}
          onChange={(e) => setScript(e.target.value)}
        />
      </label>
    </>
  );
}

export function QuestionFields({
  mediaEditor,
  input: q,
  change,
  lockPart = false,
  editingQuestion = false,
  fixedPart = false,
  media,
}: {
  input: QuestionInput;
  change: (q: QuestionInput) => void;
  fixedPart?: boolean;
  lockPart?: boolean;
  editingQuestion?: boolean;
  media?: { imageUrl?: string | null; audioUrl?: string | null };
  mediaEditor?: React.ReactNode;
}) {
  const field = (
    name: 'type' | 'questionText' | 'explanation' | 'transcript',
    label: string,
    multiline = false,
  ) => (
    <label className="api-field">
      {label}
      {multiline ? (
        <textarea
          aria-label={label}
          value={q[name] ?? ''}
          onChange={(e) => change({ ...q, [name]: e.target.value })}
        />
      ) : (
        <input
          aria-label={label}
          required
          value={q[name] ?? ''}
          onChange={(e) => change({ ...q, [name]: e.target.value })}
        />
      )}
    </label>
  );

  const partField = (
    <label className="api-field">
      Part
      <select
        aria-label="Part"
        disabled={fixedPart || lockPart}
        value={q.part}
        onChange={(e) => {
          const part = Number(e.target.value);
          change({
            ...q,
            part,
            groupId: null,
            positionInGroup: null,
            options: ['A', 'B', 'C', 'D'].slice(0, part === 2 ? 3 : 4).map(
              (code) =>
                q.options.find((o) => o.optionCode === code) ?? {
                  optionCode: code,
                  optionText: '',
                },
            ),
            correctOption: 'A',
          });
        }}
      >
        {[1, 2, 3, 4, 5, 6, 7].map((p) => (
          <option
            key={p}
            value={p}
            disabled={editingQuestion && !q.groupId && [3, 4, 6, 7].includes(p)}
          >
            {fixedPart ? p : 'Part ' + p}
          </option>
        ))}
      </select>
    </label>
  );
  const options = q.options.map((o, i) => (
    <div key={o.optionCode} data-correct={q.correctOption === o.optionCode}>
      {' '}
      {!fixedPart && (
        <label>
          <input
            type="radio"
            name="correctOption"
            aria-label={'Chọn đáp án ' + o.optionCode}
            checked={q.correctOption === o.optionCode}
            onChange={() => change({ ...q, correctOption: o.optionCode })}
          />
          {o.optionCode}
        </label>
      )}
      <label className="api-field">
        {fixedPart && 'Phương án ' + o.optionCode}
        <input
          aria-label={'Phương án ' + o.optionCode}
          required
          value={o.optionText}
          onChange={(e) =>
            change({
              ...q,
              options: q.options.map((v, n) =>
                n === i ? { ...v, optionText: e.target.value } : v,
              ),
            })
          }
        />
      </label>
    </div>
  ));
  if (fixedPart)
    return (
      <>
        {partField}
        {field('type', 'Loại câu hỏi')}
        {field('questionText', 'Nội dung câu hỏi', true)}
        {options}
        <label className="api-field">
          Đáp án đúng
          <select
            aria-label="Đáp án đúng"
            value={q.correctOption}
            onChange={(e) => change({ ...q, correctOption: e.target.value })}
          >
            {q.options.map((o) => (
              <option key={o.optionCode}>{o.optionCode}</option>
            ))}
          </select>
        </label>

        {field('explanation', 'Giải thích', true)}
        {field('transcript', 'Transcript', true)}
      </>
    );
  return (
    <>
      {!editingQuestion && (
        <div className={editor.settings}>
          {partField}
          {field('type', 'Loại câu hỏi')}
        </div>
      )}
      <div className={editor.columns}>
        <section>
          <h3>Nội dung câu hỏi</h3>
          {editingQuestion && partField}
          {mediaEditor}
          {!mediaEditor && media?.imageUrl && <img src={media.imageUrl} alt="Ảnh câu hỏi" />}
          {!mediaEditor && media?.audioUrl && (
            <audio controls preload="metadata" src={media.audioUrl} aria-label="Audio câu hỏi" />
          )}
          {field('questionText', 'Câu hỏi', true)}
          {((![6, 7].includes(q.part) &&
            !([3, 4].includes(q.part) && q.groupId && editingQuestion)) ||
            q.transcript) &&
            field('transcript', 'Nội dung audio (script)', true)}
          {[3, 4, 6, 7].includes(q.part) && !editingQuestion && (
            <>
              <RelationPicker
                kind="group"
                part={q.part}
                value={q.groupId ?? ''}
                change={(id) => change({ ...q, groupId: id })}
              />
              <label className="api-field">
                Vị trí trong nhóm
                <input
                  type="number"
                  required
                  min={1}
                  value={q.positionInGroup ?? ''}
                  onChange={(e) => change({ ...q, positionInGroup: Number(e.target.value) })}
                />
              </label>
            </>
          )}
        </section>
        <section>
          <h3>Đáp án và giải thích</h3>

          <div>
            <p>Chọn đáp án đúng</p>
            <div className={editor.options}>{options}</div>
          </div>
          {field('explanation', 'Giải thích đáp án', true)}
        </section>
      </div>
    </>
  );
}
export function QuestionManagement({ writes }: { writes: boolean }) {
  const { id, path, params, href, update } = useCmsLocation();
  const edit = id === 'new' || path.endsWith('/edit');
  const editorBlocked = edit && !writes;
  const fromTest = params.get('fromTest')?.trim();
  const returnToTest =
    fromTest && id && id !== 'new'
      ? `/tests/${encodeURIComponent(fromTest)}#question-${encodeURIComponent(id)}`
      : undefined;
  const title = returnToTest ? 'Câu hỏi' : 'Ngân hàng câu hỏi';
  const requestedPart = Number(params.get('part'));
  const initialPart = [1, 2, 3, 4, 5, 6, 7].includes(requestedPart) ? requestedPart : 5;
  const initialGroupId = [3, 4, 6, 7].includes(initialPart) ? params.get('groupId') : null;
  const state = useResource(`bank:${path}:${params}:${editorBlocked}`, async (signal) =>
    editorBlocked || id === 'new'
      ? { detail: null, page: null }
      : id
        ? { detail: await bankApi.question(id, signal), page: null }
        : { detail: null, page: await cmsApi.questions(params, signal) },
  );
  if (editorBlocked)
    return (
      <>
        <h1>{title}</h1>
        <p role="status">Bạn chỉ có quyền xem câu hỏi.</p>
        <div className="api-actions">
          {returnToTest ? (
            <Link href={returnToTest}>Quay lại đề thi</Link>
          ) : (
            <Link href={href()}>Danh sách câu hỏi</Link>
          )}
          {id && id !== 'new' && <Link href={href(id)}>Xem chi tiết câu hỏi</Link>}
        </div>
      </>
    );
  if (id === 'new' && !initialGroupId)
    return (
      <QuestionCreator initial={requestedPart === initialPart ? initialPart : 1} cancel={href()} />
    );
  return (
    <>
      {!id && !edit && <h1>{title}</h1>}
      {returnToTest && (
        <div className="api-actions">
          <Link href={returnToTest}>← Quay lại đề thi</Link>
        </div>
      )}
      {id ? (
        !returnToTest && <Link href={href()}>Danh sách</Link>
      ) : (
        <>
          <ManagementSearch
            value={params.get('keyword') ?? ''}
            change={(v) => update('keyword', v)}
          />
          <label className="api-field">
            Part
            <select
              value={params.get('part') ?? ''}
              onChange={(e) => update('part', e.target.value)}
            >
              <option value="">Tất cả</option>
              {[1, 2, 3, 4, 5, 6, 7].map((p) => (
                <option key={p}>{p}</option>
              ))}
            </select>
          </label>
          {writes && (
            <div className="api-actions">
              <Link className="api-primary-action" href={href('new')}>
                Thêm câu hỏi
              </Link>
            </div>
          )}
        </>
      )}
      <ResourceState {...state} retry={state.reload} empty={state.data?.page?.items.length === 0} />
      {state.data?.page && (
        <>
          <div className="api-grid">
            {state.data.page.items.map((q) => (
              <article className="api-card" key={q.id}>
                <Link href={href(q.id)}>{q.stem || q.id}</Link>
                <p>
                  Part {q.part} · {q.status}
                </p>
                <div className="api-actions">
                  <Link href={href(q.id)}>Xem chi tiết</Link>
                  {writes && <Link href={href(q.id, true)}>Chỉnh sửa</Link>}
                </div>
              </article>
            ))}
          </div>
          <ManagementPager data={state.data.page} onPage={(n) => update('page', String(n))} />
        </>
      )}
      {(id === 'new' || state.data?.detail) && (
        <QuestionEditor
          key={id}
          original={state.data?.detail ?? undefined}
          writes={writes}
          edit={edit}
          saved={(v) => window.location.assign(returnToTest ?? href(v.id))}
          editLink={href(id, true)}
          cancelHref={
            returnToTest ??
            (id === 'new' && initialGroupId
              ? `/groups/${encodeURIComponent(initialGroupId)}`
              : id === 'new'
                ? href()
                : href(id))
          }
          listHref={returnToTest ?? href()}
          initialInput={{ ...emptyQuestion(initialPart), groupId: initialGroupId }}
        />
      )}
      {state.data?.detail && !edit && writes && (
        <details className={editor.uploads}>
          <summary>Thay ảnh và audio</summary>
          <div>
            <MediaUpload
              scope="questions"
              resourceId={state.data.detail.id}
              kind="AUDIO"
              writes={writes}
              saved={state.reload}
            />
            <MediaUpload
              scope="questions"
              resourceId={state.data.detail.id}
              kind="IMAGE"
              writes={writes}
              saved={state.reload}
            />
          </div>
        </details>
      )}
    </>
  );
}
export function QuestionEditor({
  modal,
  original,
  writes,
  edit,
  saved,
  editLink,
  cancelHref,
  listHref,
  initialInput,
}: {
  modal?: { cancel: () => void; lockPart: boolean };
  original?: Awaited<ReturnType<typeof bankApi.question>>;
  writes: boolean;
  edit: boolean;
  saved: (v: Awaited<ReturnType<typeof bankApi.question>>) => void;
  editLink: string;
  cancelHref: string;
  listHref: string;
  initialInput: QuestionInput;
}) {
  const [q, setQ] = useState(original?.input ?? initialInput),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false),
    [uncertain, setUncertain] = useState(false),
    [preview, setPreview] = useState(false),
    lock = useRef(false);
  const { removeQuestion, removalDialog } = useQuestionRemoval();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const previewRef = useRef<HTMLElement>(null);
  const reading = useRef<ReadingHandle>(null);
  const [image, setImage] = useState<PendingUpload>();
  const [audio, setAudio] = useState<PendingUpload>();
  const canEditAudio = q.part === 1 || q.part === 2;
  const conversationId =
    original && [3, 4].includes(original.input.part) ? original.input.groupId : null;
  const [script, setScript] = useState<string>();
  const [conversationVersion, refreshConversation] = useState(0);
  useEffect(() => {
    if (preview) previewRef.current?.scrollIntoView({ block: 'nearest' });
  }, [preview]);
  useEffect(() => {
    dialogRef.current?.showModal();
  }, []);
  const body = (
    <article className={edit ? editor.page : 'api-card cms-test-question ' + editor.detail}>
      {removalDialog}
      {edit && <h1>{original ? 'Chỉnh sửa câu hỏi' : 'Thêm câu hỏi'}</h1>}
      {edit ? (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (lock.current || !writes) return;
            lock.current = true;
            setBusy(true);
            setError('');
            let sharedSaved = false;
            try {
              sharedSaved = (await reading.current?.save()) ?? false;
              if (conversationId && (audio || script !== undefined)) {
                await bankApi.updateConversation(conversationId, {
                  ...(audio ? { audioKey: await uploadGroupAudio(conversationId, audio) } : {}),
                  ...(script !== undefined ? { transcript: script } : {}),
                });
                sharedSaved = true;
                setAudio(undefined);
                setScript(undefined);
                refreshConversation((v) => v + 1);
              }
              const input: QuestionInput & { imageKey?: string; audioKey?: string } = { ...q };
              if (original && q.part === 1 && image)
                input.imageKey = await uploadQuestionFile(original.id, 'IMAGE', image);
              if (original && canEditAudio && audio)
                input.audioKey = await uploadQuestionFile(original.id, 'AUDIO', audio);
              saved(
                sharedSaved && original && q === original.input
                  ? original
                  : await bankApi.saveQuestion(input, original?.id),
              );
            } catch (e) {
              setError(
                (sharedSaved ? 'Đã lưu nội dung chung. Chưa lưu được câu hỏi. ' : '') +
                  failureMessage(e),
              );
              if (!original && mutationOutcomeUnknown(e)) setUncertain(true);
            } finally {
              lock.current = false;
              setBusy(false);
            }
          }}
        >
          <fieldset disabled={!writes || busy || uncertain}>
            {original?.input.groupId && [6, 7].includes(original.input.part) && (
              <ReadingEditor
                position={original.input.positionInGroup}
                key={original.input.groupId}
                ref={reading}
                groupId={original.input.groupId}
              />
            )}
            <QuestionFields
              editingQuestion={!!original}
              lockPart={modal?.lockPart || !!original?.input.groupId}
              media={original}
              mediaEditor={
                conversationId ? (
                  <>
                    {original?.imageUrl && <img src={original.imageUrl} alt="Ảnh câu hỏi" />}
                    <ConversationEditor
                      key={conversationVersion}
                      groupId={conversationId}
                      audio={audio}
                      change={setAudio}
                      script={script}
                      setScript={setScript}
                    />
                    {original?.audioUrl && (
                      <audio
                        controls
                        preload="metadata"
                        src={original.audioUrl}
                        aria-label="Audio riêng của câu"
                      />
                    )}
                  </>
                ) : (
                  original &&
                  canEditAudio && (
                    <>
                      {q.part === 1 && (
                        <QuestionFile
                          kind="IMAGE"
                          url={original.imageUrl}
                          pending={image}
                          change={setImage}
                        />
                      )}
                      <QuestionFile
                        kind="AUDIO"
                        url={original.audioUrl}
                        pending={audio}
                        change={setAudio}
                      />
                    </>
                  )
                )
              }
              input={q}
              change={(v) => {
                setQ(v);
                setPreview(false);
              }}
            />
            <div className={editor.actions}>
              {modal ? (
                <button type="button" onClick={modal.cancel}>
                  Hủy
                </button>
              ) : (
                <Link href={cancelHref}>Hủy</Link>
              )}
              {!original && (
                <button
                  className={editor.previewToggle}
                  type="button"
                  aria-expanded={preview}
                  onClick={() => setPreview(!preview)}
                >
                  <Icon name="eye" />
                  {preview ? 'Ẩn xem trước' : 'Xem trước'}
                </button>
              )}
              <button type="submit" className="api-primary-action">
                {busy ? 'Đang lưu…' : original ? 'Lưu thay đổi' : 'Tạo câu hỏi'}
              </button>
            </div>
          </fieldset>
          {uncertain && <p>Chưa xác định kết quả tạo. Kiểm tra danh sách trước khi tạo lại.</p>}
        </form>
      ) : (
        <>
          <header className="cms-test-question-heading">
            <div>
              <h1>Chi tiết câu hỏi</h1>
              <div className="cms-question-title">
                <span>Part {q.part}</span>
                <QuestionBadges input={q} />
              </div>
            </div>
            {writes && (
              <div className={editor.tools}>
                <Link href={editLink}>
                  <Icon name="pencil" />
                  Chỉnh sửa
                </Link>
                <button
                  type="button"
                  className="api-danger-action"
                  disabled={busy}
                  onClick={async () => {
                    if (lock.current || !original) return;
                    lock.current = true;
                    setBusy(true);
                    setError('');
                    try {
                      if (!(await removeQuestion(original.id, 'Xóa câu hỏi này khỏi ngân hàng?')))
                        return;
                      window.location.assign(listHref);
                    } catch (e) {
                      setError(failureMessage(e));
                    } finally {
                      lock.current = false;
                      setBusy(false);
                    }
                  }}
                >
                  <Icon name="trash" />
                  {busy ? 'Đang xóa…' : 'Xóa câu hỏi'}
                </button>
              </div>
            )}{' '}
          </header>
          {original && <QuestionDetailContent question={original} compact />}
        </>
      )}
      {!original && preview && (
        <section
          ref={previewRef}
          className={`api-card cms-test-question ${editor.previewCard}`}
          aria-label="Xem trước câu hỏi"
        >
          <header className="cms-test-question-heading">
            <div className="cms-question-title">
              <h2>Xem trước câu hỏi</h2>
              <span>Part {q.part}</span>
              <QuestionBadges input={q} />
            </div>
          </header>
          <QuestionDetailContent
            compact
            question={{
              id: 'preview',
              audioUrl: null,
              imageUrl: null,
              input: q,
            }}
          />
        </section>
      )}
      {error && (
        <p role="alert" className="api-error">
          {error}
        </p>
      )}
    </article>
  );
  return modal ? (
    <dialog
      ref={dialogRef}
      className={editor.modal}
      aria-label="Chỉnh sửa câu hỏi"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) modal.cancel();
      }}
    >
      {body}
    </dialog>
  ) : (
    body
  );
}

'use client';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { VocabularyActions } from '@/components/integration/vocabulary-actions';
import { SystemAdminHeading } from '@/components/layout/system-admin-heading';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { canManageAccountRole } from '@/components/users/account-controls';
import { AccountPagination } from '@/components/users/account-pagination';
import { UserAccountsTable } from '@/components/users/user-accounts-table';
import {
  VocabularyDetailsToggle,
  VocabularyWorkspaceHeader,
  VocabularyWorkspaceIcon,
} from '@/components/vocabulary/vocabulary-workspace-ui';
import {
  canManage,
  vocabularyTopicIds,
  type EntityKind,
  type EntityMap,
} from '@/lib/demo/workspace-model';
import {
  ENTITY_LABELS,
  entityTitle,
  workspaceHref,
  workspacePage,
} from '@/lib/demo/workspace-query';
import { canSystemAdminViewContent, parseDemoRole } from '@/lib/demo/cms-fixtures';
import { validateRecord } from '@/lib/demo/workspace-validation';
import {
  EDITABLE_USER_STATUSES,
  USER_ROLES,
  USER_ROLE_LABELS,
  USER_STATUSES,
  USER_STATUS_LABELS,
} from '@/lib/users/types';
import { Icon } from '../../../../web/src/components/ui/icon';
import { useWorkspace } from './workspace-provider';
import { Confirm } from './workspace-primitives';
import { EntityEditor } from './entity-editor';
import { EntityPreview, type VocabularyRemoval } from './entity-preview';
import { MediaImport } from './media-controls';
import { DemoVocabularyBatch } from './vocabulary-batch';

const CONTENT_TABS = ['tests', 'lessons', 'vocabulary', 'topics'] as const;

export function CmsWorkspace({ kind }: { kind: EntityKind }) {
  const { state, store, testDeletionsReady, notice, setNotice } = useWorkspace();
  const search = useSearchParams();
  const params = new URLSearchParams(search.toString());
  const pathname = usePathname();
  const router = useRouter();
  const segment = pathname.split('/')[2];
  let id = segment;
  try {
    if (segment) id = decodeURIComponent(segment);
  } catch {
    /* literal malformed segment remains an unknown ID */
  }
  const isNew = id === 'new' && kind !== 'media';
  const edit = isNew || pathname.endsWith('/edit');
  const role = parseDemoRole(params.get('demoRole'));
  const readOnly = role === 'SYSTEM_ADMIN' && canSystemAdminViewContent(kind);
  const record = state[kind].find((r) => r.id === id);
  const [remove, setRemove] = useState(false);
  const [vocabularyRemoval, setVocabularyRemoval] = useState<VocabularyRemoval | null>(null);
  const [failure, setFailure] = useState('');
  if (kind === 'tests' && !testDeletionsReady) return <p role="status">Đang tải đề thi demo…</p>;
  if (!canManage(kind, role) && !readOnly) return <p>Mục này không thuộc persona demo hiện tại.</p>;
  const href = (nextKind: EntityKind, nextId?: string, nextEdit = false) =>
    workspaceHref(
      nextKind,
      state,
      nextKind === kind ? params : new URLSearchParams({ demoRole: role }),
      nextId,
      nextEdit,
    );
  const fromTest = kind === 'questions' && id && !isNew && params.get('fromTest')?.trim();
  const returnToTest = fromTest ? href('tests', fromTest) : undefined;
  const fromTopic =
    kind === 'vocabulary'
      ? (params.get('fromTopic') ?? (isNew ? params.get('topicId') : null))?.trim()
      : undefined;
  const vocabularyTopic = fromTopic
    ? state.topics.find((topic) => topic.id === fromTopic)
    : undefined;
  const returnToTopic = vocabularyTopic ? href('topics', vocabularyTopic.id) : undefined;
  const backHref = returnToTest ?? returnToTopic ?? href(kind);
  const title = returnToTest ? 'Câu hỏi' : ENTITY_LABELS[kind];
  const vocabularyWorkspace = kind === 'topics' || kind === 'vocabulary';
  const vocabularyTitle = kind === 'topics' ? 'chủ đề' : 'từ vựng';
  let workspaceTitle = record && !edit ? entityTitle(record) : title;
  if (isNew) workspaceTitle = `${kind === 'topics' ? 'Tạo' : 'Thêm'} ${vocabularyTitle}`;
  else if (edit) workspaceTitle = `Chỉnh sửa ${vocabularyTitle}`;
  const activeTab = returnToTest ? 'tests' : returnToTopic ? 'topics' : kind;
  const topicHasWords =
    kind === 'topics' &&
    !!id &&
    state.vocabulary.some((word) => vocabularyTopicIds(word).includes(id));
  const requestVocabularyRemoval = (selection: VocabularyRemoval) => {
    setVocabularyRemoval(selection);
    setFailure('');
  };
  if (readOnly && edit)
    return (
      <section className="ws-root">
        <h1>{title}</h1>
        <p role="status">
          Quản trị hệ thống có quyền xem. Quyền tạo, chỉnh sửa và xóa thuộc Quản trị nội dung.
        </p>
        <div className="ws-actions">
          <Link href={backHref}>{returnToTest ? 'Quay lại đề thi' : 'Về danh sách'}</Link>
          {!isNew && id && <Link href={href(kind, id)}>Xem chi tiết</Link>}
        </div>
      </section>
    );
  const warnings = record && kind !== 'media' ? validateRecord(kind, record, state) : {};
  return (
    <section
      className={
        vocabularyWorkspace
          ? 'ws-root vw-workspace vw-demo'
          : kind === 'users'
            ? `ws-root ${id ? 'sys-account-detail sys-demo-account-detail' : 'sys-accounts-page'}`
            : 'ws-root'
      }
      key={`${kind}:${id ?? 'list'}`}
    >
      {vocabularyWorkspace ? (
        <VocabularyWorkspaceHeader
          kind={kind}
          title={workspaceTitle}
          description={
            readOnly
              ? 'Quản trị hệ thống chỉ có quyền xem nội dung.'
              : id
                ? undefined
                : kind === 'topics'
                  ? 'Sắp xếp từ vựng theo chủ đề và quản lý các từ trong từng chủ đề.'
                  : 'Tra cứu từ, chỉnh sửa nội dung và bổ sung từ mới vào kho.'
          }
          back={
            id
              ? {
                  href: backHref,
                  label: returnToTopic ? 'Quay lại chủ đề' : `Về danh sách ${title.toLowerCase()}`,
                }
              : undefined
          }
        />
      ) : kind === 'users' ? (
        <SystemAdminHeading
          title={id ? (edit ? 'Chỉnh sửa người dùng' : 'Chi tiết người dùng') : title}
          description={
            id
              ? edit
                ? 'Cập nhật thông tin và quyền truy cập của tài khoản mẫu.'
                : 'Xem hồ sơ, vai trò và trạng thái truy cập của tài khoản.'
              : 'Tra cứu tài khoản, phân quyền và quản lý trạng thái truy cập.'
          }
          section="users"
          back={id ? { href: backHref, label: 'Danh sách người dùng' } : undefined}
        />
      ) : (
        <>
          <div className="ws-heading">
            <div>
              <span className="cms-eyebrow">
                {readOnly ? 'NỘI DUNG DEMO' : 'BIÊN TẬP NỘI DUNG DEMO'}
              </span>
              <h1>{title}</h1>
            </div>
            <span className="cms-badge">{readOnly ? 'CHỈ XEM · RAM DEMO' : 'RAM DEMO'}</span>
          </div>
          <p className="ws-banner">
            {kind === 'tests'
              ? readOnly
                ? 'Quản trị hệ thống chỉ có quyền xem. Đề mẫu đã xóa sẽ được ẩn trong trình duyệt này.'
                : 'Đề mẫu đã xóa sẽ được ẩn trong trình duyệt này. Các đề tạo mới và chỉnh sửa chỉ có trong phiên demo hiện tại.'
              : readOnly
                ? 'Quản trị hệ thống chỉ có quyền xem nội dung. Dữ liệu demo chỉ có trong bộ nhớ tab.'
                : 'Mọi cập nhật chỉ có trong bộ nhớ tab hiện tại. Reload khôi phục dữ liệu mẫu. Chưa kết nối API, xác thực hoặc lưu lên server.'}
          </p>
        </>
      )}
      {notice && (
        <p role="status" className="ws-notice">
          {notice}
          <button type="button" aria-label="Đóng thông báo demo" onClick={() => setNotice('')}>
            ×
          </button>
        </p>
      )}
      {kind !== 'users' && (
        <nav className="ws-tabs" aria-label="Điều hướng nội dung">
          {CONTENT_TABS.map((k) => (
            <Link key={k} href={href(k)} aria-current={k === activeTab ? 'page' : undefined}>
              {ENTITY_LABELS[k]}
            </Link>
          ))}
        </nav>
      )}
      {id && kind !== 'users' && !vocabularyWorkspace && (
        <p>
          <Link href={backHref} className="ws-link">
            {returnToTest
              ? '← Quay lại đề thi'
              : returnToTopic
                ? '← Quay lại chủ đề'
                : `← Về danh sách ${ENTITY_LABELS[kind].toLowerCase()}`}
          </Link>
        </p>
      )}
      {id ? (
        isNew || record ? (
          edit && kind !== 'media' ? (
            kind === 'users' && isNew ? (
              <p>Demo không tạo tài khoản mới.</p>
            ) : kind === 'vocabulary' && isNew ? (
              fromTopic && !vocabularyTopic ? (
                <p>Không tìm thấy chủ đề demo.</p>
              ) : (
                <DemoVocabularyBatch
                  topic={vocabularyTopic}
                  initiallyOpen
                  onSaved={() => router.push(backHref)}
                />
              )
            ) : (
              <EntityEditor
                key={`${kind}:${id}`}
                kind={kind}
                original={record}
                returnHref={returnToTest ?? returnToTopic}
              />
            )
          ) : (
            <Card
              className={vocabularyWorkspace ? 'ws-panel vw-surface vw-demo-detail' : 'ws-panel'}
            >
              <div className="ws-actions">
                {kind !== 'media' && !readOnly && (
                  <Link className="cms-link-button" href={href(kind, id, true)}>
                    Chỉnh sửa demo
                  </Link>
                )}
                {kind !== 'users' && !readOnly && (
                  <Button
                    variant="danger"
                    disabled={topicHasWords}
                    onClick={() => {
                      setRemove(true);
                      setFailure('');
                    }}
                  >
                    Xóa demo
                  </Button>
                )}
              </div>
              {topicHasWords && !readOnly && (
                <p>Chủ đề có thể xóa sau khi đã gỡ hoặc chuyển hết từ vựng.</p>
              )}
              {!!Object.keys(warnings).length && (
                <details className="ws-warning">
                  <summary>
                    Bản ghi mẫu còn thiếu dữ liệu · {Object.keys(warnings).length} mục
                  </summary>
                  <ul>
                    {Object.entries(warnings).map(([field, message]) => (
                      <li key={field}>{message}</li>
                    ))}
                  </ul>
                </details>
              )}
              {record && (
                <EntityPreview
                  key={record.id}
                  kind={kind}
                  record={record}
                  pageTitleShown={vocabularyWorkspace}
                  removeVocabulary={
                    kind === 'topics' && !readOnly ? requestVocabularyRemoval : undefined
                  }
                />
              )}
            </Card>
          )
        ) : (
          <Card className="ws-panel">
            <h2>Không tìm thấy bản ghi demo</h2>
            <p>ID này không có trong bộ nhớ hiện tại. Bản ghi tạo mới sẽ mất sau khi reload.</p>
            <Link href={backHref}>{returnToTest ? 'Quay lại đề thi' : 'Về danh sách'}</Link>
          </Card>
        )
      ) : (
        <WorkspaceList
          key={kind}
          kind={kind}
          readOnly={readOnly}
          removeVocabulary={(word) => requestVocabularyRemoval({ word })}
        />
      )}
      {failure && (
        <p role="alert" className="ws-error">
          {failure}
        </p>
      )}
      {!readOnly && remove && record && (
        <Confirm
          title="Xác nhận xóa khỏi dữ liệu demo"
          onClose={() => setRemove(false)}
          onConfirm={() => {
            setRemove(false);
            try {
              store.remove(kind, record.id, role);
              setNotice(
                kind === 'tests'
                  ? 'Đã xóa đề thi khỏi dữ liệu demo.'
                  : 'Đã xóa khỏi RAM demo; chưa xóa dữ liệu server. Reload khôi phục mẫu.',
              );
              router.push(backHref);
            } catch (e) {
              setFailure(e instanceof Error ? e.message : 'Không xóa được bản ghi demo.');
            }
          }}
        >
          <p>
            {entityTitle(record)} · {record.id}
          </p>
          <p>
            {kind === 'topics'
              ? 'Hãy gỡ hoặc chuyển hết từ vựng trước khi xóa chủ đề.'
              : kind === 'media'
                ? 'File sẽ bị gỡ khỏi mọi nội dung demo đang gắn. Nội dung bắt buộc media sẽ cần bổ sung lại.'
                : kind === 'groups'
                  ? 'Câu thành viên được giữ lại và bỏ liên kết nhóm. Nhóm đang dùng trong đề phải được loại khỏi đề trước.'
                  : kind === 'questions'
                    ? 'Câu đang dùng trong đề phải được loại khỏi đề trước.'
                    : kind === 'tests'
                      ? 'Đề đã xóa sẽ ẩn khỏi danh sách demo và kết quả tìm kiếm khi tải lại trang.'
                      : 'Thao tác chỉ tác động bộ nhớ demo.'}
          </p>
        </Confirm>
      )}
      {!readOnly && vocabularyRemoval && (
        <Confirm
          title={
            'topic' in vocabularyRemoval
              ? vocabularyRemoval.word
                ? 'Gỡ từ khỏi chủ đề?'
                : 'Gỡ tất cả từ khỏi chủ đề?'
              : 'Xóa từ vựng?'
          }
          onClose={() => setVocabularyRemoval(null)}
          onConfirm={() => {
            setVocabularyRemoval(null);
            try {
              if ('topic' in vocabularyRemoval) {
                const count = store.detachTopicVocabulary(
                  vocabularyRemoval.topic.id,
                  role,
                  vocabularyRemoval.word?.id,
                );
                setNotice(`Đã gỡ ${count} từ vựng khỏi chủ đề.`);
              } else {
                store.remove('vocabulary', vocabularyRemoval.word.id, role);
                setNotice('Đã xóa từ vựng demo.');
              }
            } catch (e) {
              setFailure(e instanceof Error ? e.message : 'Không cập nhật được từ vựng demo.');
            }
          }}
        >
          <p>
            {'topic' in vocabularyRemoval
              ? vocabularyRemoval.word
                ? `Gỡ từ “${vocabularyRemoval.word.word}” khỏi chủ đề “${vocabularyRemoval.topic.name}”. Từ này vẫn được lưu trong Kho từ vựng.`
                : `Gỡ tất cả từ khỏi chủ đề “${vocabularyRemoval.topic.name}”. Các từ vẫn được lưu trong Kho từ vựng.`
              : `Xóa từ “${vocabularyRemoval.word.word}” khỏi dữ liệu demo.`}
          </p>
        </Confirm>
      )}
    </section>
  );
}

function WorkspaceList({
  kind,
  readOnly = false,
  removeVocabulary,
}: {
  kind: EntityKind;
  readOnly?: boolean;
  removeVocabulary: (word: EntityMap['vocabulary']) => void;
}) {
  const { state, store } = useWorkspace();
  const search = useSearchParams();
  const params = new URLSearchParams(search.toString());
  const router = useRouter();
  const result = workspacePage(kind, state, params);
  const previewKey = `${search}:${kind}`;
  const [recovered, setRecovered] = useState('');
  const [pending, setPending] = useState(result.preview === 'slow');
  const [expandedWordId, setExpandedWordId] = useState<string>();
  const resultsRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (result.canonical !== `/${kind}?${search}`)
      router.replace(result.canonical, { scroll: false });
  }, [result.canonical, kind, search, router]);
  useEffect(() => {
    setPending(result.preview === 'slow');
    setExpandedWordId(undefined);
    const timer = setTimeout(() => setPending(false), result.preview === 'slow' ? 700 : 0);
    return () => clearTimeout(timer);
  }, [previewKey, result.preview]);
  const scenario = recovered === previewKey ? 'normal' : result.preview;
  function goPage(page: number) {
    const next = new URLSearchParams(result.canonical.split('?')[1]);
    next.set('page', String(page));
    router.push(`/${kind}?${next}`, { scroll: false });
    resultsRef.current?.focus();
  }
  const visible = scenario === 'empty' ? [] : result.items;
  const total = scenario === 'empty' ? 0 : result.total;
  const records = visible.flatMap((item) => state[kind].find((r) => r.id === item.id) ?? []);
  const vocabularyCatalog = kind === 'topics' || kind === 'vocabulary';
  const hasPageSizeControl = kind === 'questions' || kind === 'vocabulary' || kind === 'tests';
  const keywordInput = (
    <input
      name="keyword"
      type={vocabularyCatalog || kind === 'users' ? 'search' : undefined}
      defaultValue={params.get('keyword') ?? ''}
      placeholder={
        kind === 'topics'
          ? 'Tên chủ đề…'
          : kind === 'vocabulary'
            ? 'Từ vựng hoặc nghĩa…'
            : kind === 'users'
              ? 'Tìm theo tên hoặc email…'
              : 'Nhập từ khóa…'
      }
    />
  );
  const filterForm = (
    <form
      key={search.toString()}
      className={vocabularyCatalog ? 'ws-filters vw-search vw-demo-filters' : 'ws-filters'}
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        const next = new URLSearchParams();
        next.set('demoRole', parseDemoRole(params.get('demoRole')));
        data.forEach((value, key) => {
          if (typeof value !== 'string' || !value.trim()) return;
          if (key === 'topicFilter') {
            next.set(
              value === 'assigned' || value === 'unassigned' ? 'topicStatus' : 'topicId',
              value,
            );
          } else {
            next.set(key, value.trim());
          }
        });
        router.push(`/${kind}?${next}`, { scroll: false });
      }}
    >
      <label className={vocabularyCatalog ? 'vw-demo-keyword' : undefined}>
        Tìm kiếm
        {vocabularyCatalog ? (
          <span className="vw-search-input">
            <VocabularyWorkspaceIcon name="search" />
            {keywordInput}
          </span>
        ) : (
          keywordInput
        )}
      </label>
      {kind === 'questions' && (
        <>
          <label>
            Part
            <select name="part" defaultValue={params.get('part') ?? ''}>
              <option value="">Tất cả</option>
              {[1, 2, 3, 4, 5, 6, 7].map((p) => (
                <option key={p}>{p}</option>
              ))}
            </select>
          </label>
          <label>
            Độ khó
            <select name="difficulty" defaultValue={params.get('difficulty') ?? ''}>
              <option value="">Tất cả</option>
              {['EASY', 'MEDIUM', 'HARD'].map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </label>
          <label>
            Tag
            <input name="tag" defaultValue={params.get('tag') ?? ''} />
          </label>
        </>
      )}
      {kind === 'vocabulary' && (
        <label>
          Chủ đề
          <select
            name="topicFilter"
            defaultValue={params.get('topicStatus') ?? params.get('topicId') ?? ''}
          >
            <option value="">Tất cả</option>
            <option value="assigned">Đã có chủ đề</option>
            <option value="unassigned">Chưa có chủ đề</option>
            {params.get('topicId') && !state.topics.some((t) => t.id === params.get('topicId')) && (
              <option value={params.get('topicId')!}>Chủ đề không tồn tại</option>
            )}
            {state.topics.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </label>
      )}
      {kind === 'tests' && (
        <>
          <label>
            Loại đề
            <select name="type" defaultValue={params.get('type') ?? ''}>
              <option value="">Tất cả</option>
              <option value="FULL">Full</option>
              <option value="MINI">Mini</option>
            </select>
          </label>
          <label>
            Trạng thái
            <select name="status" defaultValue={params.get('status') ?? ''}>
              <option value="">Tất cả</option>
              {['DRAFT', 'PUBLISHED', 'ARCHIVED'].map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </label>
        </>
      )}
      {kind === 'users' && (
        <label>
          Lọc theo vai trò
          <select name="role" defaultValue={params.get('role') ?? ''}>
            <option value="">Tất cả</option>
            {USER_ROLES.map((role) => (
              <option key={role} value={role}>
                {USER_ROLE_LABELS[role]}
              </option>
            ))}
          </select>
        </label>
      )}
      {kind === 'users' && (
        <label>
          Trạng thái
          <select name="status" defaultValue={params.get('status') ?? ''}>
            <option value="">Tất cả</option>
            {USER_STATUSES.map((s) => (
              <option key={s} value={s}>
                {USER_STATUS_LABELS[s]}
              </option>
            ))}
          </select>
        </label>
      )}
      {hasPageSizeControl && (
        <label>
          Số mục/trang
          <input
            name="size"
            type="number"
            min="1"
            max="50"
            defaultValue={params.get('size') ?? '20'}
          />
        </label>
      )}
      <div className="ws-actions">
        <Button type="submit" className={vocabularyCatalog ? 'vw-primary' : undefined}>
          Áp dụng bộ lọc
        </Button>
        <Link
          className="ws-link"
          href={`/${kind}?demoRole=${parseDemoRole(params.get('demoRole'))}${hasPageSizeControl && params.get('size') ? '&size=' + params.get('size') : ''}`}
        >
          Xóa bộ lọc
        </Link>
      </div>
    </form>
  );
  const filters = vocabularyCatalog ? filterForm : <Card className="ws-panel">{filterForm}</Card>;
  const results = (
    <div ref={resultsRef} tabIndex={-1} aria-busy={pending} className="ws-results">
      {kind === 'users' && (
        <UserAccountsTable
          key={search.toString()}
          items={pending || scenario === 'error' ? undefined : (records as EntityMap['users'][])}
          total={pending || scenario === 'error' ? undefined : total}
          href={(id) => workspaceHref(kind, state, params, id)}
          statuses={EDITABLE_USER_STATUSES}
          statusLabels={USER_STATUS_LABELS}
          writes
          editable={(user) => user.roles.length > 0}
          applyChanges={(user, { role, status }) => {
            const current = store.getSnapshot().users.find((account) => account.id === user.id);
            if (!current) throw new Error('Không tìm thấy tài khoản demo.');
            store.save(
              'users',
              {
                ...current,
                roles: role && canManageAccountRole(current.roles) ? [role] : current.roles,
                status: status ?? current.status,
              },
              'SYSTEM_ADMIN',
            );
          }}
        >
          {filters}
        </UserAccountsTable>
      )}
      {pending ? (
        <p role="status">Đang đọc dữ liệu demo…</p>
      ) : scenario === 'error' ? (
        <Card className="ws-panel">
          <h2>Không đọc được dữ liệu demo (tình huống thử UI)</h2>
          <Button onClick={() => setRecovered(previewKey)}>Thử lại</Button>
        </Card>
      ) : (
        <>
          {kind !== 'users' && (
            <p
              role="status"
              className={vocabularyCatalog ? 'vw-muted vw-demo-results-count' : undefined}
            >
              {total} kết quả · Trang {result.page}/{result.totalPages}
              {kind === 'lessons' ? ' · 6 mục/trang (quy ước demo)' : ''}
            </p>
          )}
          {!records.length && (
            <Card className="ws-panel">
              <h2>Chưa có kết quả</h2>
              <p>
                {readOnly || kind === 'users'
                  ? 'Thử thay đổi bộ lọc.'
                  : 'Thử thay đổi bộ lọc hoặc tạo bản ghi demo.'}
              </p>
            </Card>
          )}
          {vocabularyCatalog && records.length > 0 && (
            <ul className="vw-list" role="list">
              {records.map((record) => (
                <VocabularyCatalogRow
                  key={record.id}
                  record={record as EntityMap[typeof kind]}
                  detailHref={workspaceHref(kind, state, params, record.id)}
                  editHref={
                    readOnly ? undefined : workspaceHref(kind, state, params, record.id, true)
                  }
                  expanded={expandedWordId === record.id}
                  toggleDetails={() =>
                    setExpandedWordId((current) => (current === record.id ? undefined : record.id))
                  }
                  topicNames={
                    kind === 'vocabulary'
                      ? vocabularyTopicIds(record as EntityMap['vocabulary']).map(
                          (id) =>
                            state.topics.find((topic) => topic.id === id)?.name ||
                            'Không tìm thấy chủ đề',
                        )
                      : undefined
                  }
                  wordCount={
                    kind === 'topics'
                      ? state.vocabulary.filter((word) =>
                          vocabularyTopicIds(word).includes(record.id),
                        ).length
                      : undefined
                  }
                  removeVocabulary={removeVocabulary}
                />
              ))}
            </ul>
          )}
          {kind !== 'users' && !vocabularyCatalog && (
            <div className="ws-catalog">
              {records.map((record) => (
                <CatalogCard key={record.id} kind={kind} record={record} />
              ))}
            </div>
          )}
          {kind === 'users' ? (
            <AccountPagination
              page={scenario === 'empty' ? 1 : result.page}
              total={total}
              onPage={goPage}
            />
          ) : (
            (!vocabularyCatalog || result.totalPages > 1) && (
              <nav className="ws-actions" aria-label="Phân trang">
                <Button
                  variant="secondary"
                  disabled={result.page <= 1}
                  onClick={() => goPage(result.page - 1)}
                >
                  Trang trước
                </Button>
                <Button
                  variant="secondary"
                  disabled={result.page >= result.totalPages}
                  onClick={() => goPage(result.page + 1)}
                >
                  Trang sau
                </Button>
              </nav>
            )
          )}
        </>
      )}
    </div>
  );
  if (vocabularyCatalog) {
    const renderCatalog = (addAction?: ReactNode) => (
      <section className="vw-surface vw-demo-catalog">
        <div className="vw-section-heading">
          <h2>{kind === 'topics' ? 'Danh sách chủ đề' : 'Kho từ vựng'}</h2>
          <div className="vw-row-actions">
            <span className="vw-count">
              {state[kind].length} {kind === 'topics' ? 'chủ đề' : 'từ vựng'}
            </span>
            {addAction}
            {kind === 'topics' && !readOnly && (
              <Link className="vw-primary" href={workspaceHref(kind, state, params, 'new')}>
                <VocabularyWorkspaceIcon name="plus" />
                Tạo chủ đề demo
              </Link>
            )}
          </div>
        </div>
        {filters}
        {results}
      </section>
    );
    return kind === 'vocabulary' && !readOnly ? (
      <DemoVocabularyBatch renderAfterIntake={renderCatalog} />
    ) : (
      renderCatalog()
    );
  }
  if (kind === 'users') return results;
  return (
    <>
      <div className="ws-actions">
        {kind !== 'media' && !readOnly && (
          <Link href={workspaceHref(kind, state, params, 'new')} className="cms-link-button">
            Tạo{' '}
            {kind === 'questions'
              ? 'câu hỏi'
              : kind === 'tests'
                ? 'đề thi'
                : kind === 'lessons'
                  ? 'bài học'
                  : 'nhóm câu hỏi'}{' '}
            demo
          </Link>
        )}
        <p>{state[kind].length} bản ghi trong RAM</p>
      </div>
      {kind === 'media' && (
        <Card className="ws-panel">
          <h2>Thêm file vào bộ nhớ</h2>
          <MediaImport />
          <p>
            Chọn media trong các form để gắn, chọn “Không gắn” để bỏ liên kết. Xóa file tại đây sẽ
            bỏ mọi liên kết demo đến file.
          </p>
        </Card>
      )}
      {filters}
      {results}
    </>
  );
}

function VocabularyCatalogRow({
  record,
  detailHref,
  editHref,
  expanded,
  toggleDetails,
  topicNames,
  wordCount,
  removeVocabulary,
}: {
  record: EntityMap['vocabulary' | 'topics'];
  detailHref: string;
  editHref?: string;
  expanded: boolean;
  toggleDetails: () => void;
  topicNames?: string[];
  wordCount?: number;
  removeVocabulary: (word: EntityMap['vocabulary']) => void;
}) {
  const detailsId = useId();
  const word = 'word' in record ? record : undefined;
  const title = entityTitle(record);
  return (
    <li className="ws-catalog-card vw-list-row">
      <span
        className={word ? 'vw-list-marker' : 'vw-list-marker vw-list-marker--topic'}
        aria-hidden="true"
      >
        {word ? (
          Array.from(word.word)[0]?.toUpperCase() || '—'
        ) : (
          <VocabularyWorkspaceIcon name="folder" />
        )}
      </span>
      <div className="vw-list-copy">
        {word ? (
          <>
            <div className="vw-word-heading">
              <h2 className="vw-list-title">
                <button
                  type="button"
                  className="vw-word-title-toggle"
                  lang="en"
                  aria-expanded={expanded}
                  aria-controls={detailsId}
                  onClick={toggleDetails}
                >
                  {title}
                </button>
              </h2>
              <div className="vw-api-word-meta">
                {word.pronunciation && <span lang="en">{word.pronunciation}</span>}
                {word.partOfSpeech && (
                  <span className="vw-api-pos" lang="en">
                    {word.partOfSpeech}
                  </span>
                )}
              </div>
            </div>
            <small className="vw-demo-topic-label">
              {topicNames?.length ? topicNames.join(', ') : 'Chưa có chủ đề'}
            </small>
            <p className="vw-muted">{word.meaning || 'Chưa có nghĩa'}</p>
          </>
        ) : (
          <>
            <h2 className="vw-list-title">
              <Link href={detailHref}>{title}</Link>
            </h2>
            <p className="vw-muted">{wordCount ?? 0} từ vựng</p>
          </>
        )}
      </div>
      <div className="vw-row-actions vw-list-row-actions">
        {word ? (
          <>
            <VocabularyDetailsToggle
              expanded={expanded}
              controls={detailsId}
              label={`Xem chi tiết ${title}`}
              onToggle={toggleDetails}
            />
            {editHref && (
              <VocabularyActions editHref={editHref} onDelete={() => removeVocabulary(word)} />
            )}
          </>
        ) : (
          <>
            <Link
              className="cms-vocabulary-icon-action"
              href={detailHref}
              aria-label={`Xem chi tiết ${title}`}
              title={`Xem chi tiết ${title}`}
            >
              <Icon name="eye" />
            </Link>
            {editHref && (
              <Link
                className="cms-vocabulary-icon-action"
                href={editHref}
                aria-label="Chỉnh sửa demo"
                title={`Chỉnh sửa ${title}`}
              >
                <VocabularyWorkspaceIcon name="edit" />
              </Link>
            )}
          </>
        )}
      </div>
      {word && (
        <div id={detailsId} className="vw-inline-word-details" hidden={!expanded}>
          {expanded && <EntityPreview kind="vocabulary" record={word} pageTitleShown />}
        </div>
      )}
    </li>
  );
}

function CatalogCard({ kind, record }: { kind: EntityKind; record: EntityMap[EntityKind] }) {
  const { state } = useWorkspace();
  const params = new URLSearchParams(useSearchParams().toString());
  let description = '';
  if (kind === 'questions') {
    const r = record as EntityMap['questions'];
    description = `Part ${r.part} · ${r.difficulty} · ${r.groupId ? (state.groups.find((g) => g.id === r.groupId)?.title ?? 'Thiếu nhóm') : 'Câu độc lập'}`;
  }
  if (kind === 'groups') {
    const r = record as EntityMap['groups'];
    description = `Part ${r.part} · ${state.questions.filter((q) => q.groupId === r.id).length} câu`;
  }
  if (kind === 'tests') {
    const r = record as EntityMap['tests'];
    description = `${r.type} · ${r.durationSeconds || 'Chưa có'} giây · ${r.questionIds.length} câu đã chọn · ${r.status || 'Chưa có trạng thái'}`;
  }
  if (kind === 'media') {
    const r = record as EntityMap['media'];
    description = `${r.kind} · ${(r.size / 1024).toFixed(1)} KB · cục bộ`;
  }
  return (
    <Card className="ws-catalog-card">
      <small>{record.id}</small>
      <h2>
        <Link href={workspaceHref(kind, state, params, record.id)}>{entityTitle(record)}</Link>
      </h2>
      {description && <p>{description}</p>}
      <div className="ws-actions">
        <Link className="ws-link" href={workspaceHref(kind, state, params, record.id)}>
          Xem chi tiết
        </Link>
        {kind !== 'media' && canManage(kind, parseDemoRole(params.get('demoRole'))) && (
          <Link className="ws-link" href={workspaceHref(kind, state, params, record.id, true)}>
            Chỉnh sửa demo
          </Link>
        )}
      </div>
    </Card>
  );
}

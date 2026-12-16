'use client';
import { Icon } from '../../../../web/src/components/ui/icon';
import summaryStyles from './test-summary.module.css';
import listStyles from '../ui/management-list.module.css';
import { ManagementList, ManagementHeading } from '../ui/management-list';
import { TestAudio, uploadTestAudio, type AudioSelection } from './test-audio';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { examApi } from '../../../../web/src/lib/integration/repositories';
import {
  gateway,
  failureMessage,
  mutationOutcomeUnknown,
} from '../../../../web/src/lib/integration/client';
import {
  ContractError,
  matchingId,
  parseTest,
  record,
  segment,
} from '../../../../web/src/lib/integration/contracts';
import { ResourceState, useResource } from '../../../../web/src/components/integration/shared';
import { useQuestionRemoval } from './question-removal';
import { cmsApi } from '../../lib/integration/repositories';
import { bankApi } from '../../lib/integration/content-api';
import { NumberedPagination } from '../ui/numbered-pagination';
import {
  QuestionEditor,
  ManagementPager,
  useCmsLocation,
  useNumberedManagementResource,
} from './content-management';
import { PublicationSearch } from './management-search';
import { QuestionRows, SelectedQuestions } from './selected-questions';
import { TestQuestionDetails } from './test-question-details';

import { QuestionCreator } from './question-creator';
import styles from './test-editor.module.css';
const limits = [6, 25, 39, 30, 30, 16, 54];
const names = [
  'Mô tả hình ảnh',
  'Hỏi – đáp',
  'Hội thoại ngắn',
  'Bài nói ngắn',
  'Điền vào câu',
  'Điền vào đoạn văn',
  'Đọc hiểu',
];
type Ref = { questionId: string; part: number; orderNo: number };
export function TestManagement({ writes, userId }: { writes: boolean; userId: string }) {
  const location = useCmsLocation();
  const { id, path, params, href, update } = location;
  const editorRoute = id === 'new' || path.endsWith('/edit');
  const editorBlocked = editorRoute && !writes;
  const state = useNumberedManagementResource(
    location,
    'tests',
    (params, signal) => examApi.list(params, signal, true),
    editorBlocked ? undefined : (id, signal) => examApi.detail(id, signal, true),
  );
  const detail = state.data?.detail;
  const visibleTests = state.page?.items.filter((test) => test.status !== 'ARCHIVED');
  const [deletingId, setDeletingId] = useState<string | null>(null),
    [error, setError] = useState(''),
    lock = useRef(false);
  const remove = async (testId: string) => {
    if (
      lock.current ||
      !writes ||
      !window.confirm(
        'Xóa đề thi này? Đề sẽ ngừng sử dụng; các lượt làm bài đã tạo vẫn được giữ lại.',
      )
    )
      return;
    lock.current = true;
    setDeletingId(testId);
    setError('');
    try {
      if (record(await gateway(`tests/${segment(testId)}`, { method: 'DELETE' })).success !== true)
        throw new ContractError('delete');
      if (id) window.location.assign(href());
      else state.reload();
    } catch (e) {
      setError(failureMessage(e));
    } finally {
      lock.current = false;
      setDeletingId(null);
    }
  };
  if (editorBlocked)
    return (
      <>
        <h1>Đề thi</h1>
        <p role="status">
          Chức năng tạo và chỉnh sửa đề thi không khả dụng với quyền hiện tại. Bạn vẫn có thể xem
          danh sách và nội dung đề thi.
        </p>
        <div className="api-actions">
          <Link href={href()}>Danh sách đề thi</Link>
          {id && id !== 'new' && <Link href={href(id)}>Xem nội dung đề thi</Link>}
        </div>
      </>
    );
  return (
    <>
      {path.endsWith('/edit') && !state.data?.detail && (
        <ResourceState {...state} retry={state.reload} />
      )}
      {!editorRoute && (
        <>
          {id ? (
            <Link className={summaryStyles.back} href={href()}>
              <span aria-hidden="true">←</span> Danh sách đề thi
            </Link>
          ) : (
            <ManagementHeading kind="tests" createHref={writes ? href('new') : undefined}>
              Quản lý đề thi
            </ManagementHeading>
          )}
          {!id && <PublicationSearch params={params} update={update} resetHref="/tests" />}
          <ResourceState {...state} retry={state.reload} empty={visibleTests?.length === 0} />
          {state.page && (
            <ManagementList
              kind="tests"
              total={state.page.total}
              page={state.page.page}
              size={state.page.size}
              deletingId={deletingId}
              rows={(visibleTests ?? []).map((t) => ({
                id: t.id,
                title: t.title,
                href: href(t.id),
                status: t.isDraft ? 'DRAFT' : 'PUBLISHED',
                info: [t.code, t.source].filter(Boolean).join(' · '),

                testType: t.type === 'FULL' ? 'Đề full' : 'Part',
                questions: t.questionCount,
                editHref: writes ? href(t.id, true) : undefined,
                remove: writes ? () => void remove(t.id) : undefined,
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
              <article className={summaryStyles.summary}>
                <header>
                  <div className={summaryStyles.heading}>
                    <h1>{detail.title}</h1>
                    <span
                      className={listStyles.badge}
                      data-status={
                        detail.status === 'ARCHIVED'
                          ? 'ARCHIVED'
                          : detail.isDraft
                            ? 'DRAFT'
                            : 'PUBLISHED'
                      }
                    >
                      {detail.status === 'ARCHIVED'
                        ? 'Đã lưu trữ'
                        : detail.isDraft
                          ? 'Bản nháp'
                          : 'Công khai'}
                    </span>
                  </div>
                  {writes && detail.status !== 'ARCHIVED' && (
                    <div className={summaryStyles.actions}>
                      <Link href={href(id, true)} title="Chỉnh sửa đề và cấu trúc">
                        <Icon name="pencil" />
                        Chỉnh sửa đề
                      </Link>
                      <button
                        type="button"
                        disabled={deletingId !== null}
                        onClick={() => id && void remove(id)}
                      >
                        <Icon name="trash" />
                        {deletingId === id ? 'Đang xóa…' : 'Xóa đề thi'}
                      </button>
                    </div>
                  )}
                </header>
                <div className={summaryStyles.meta}>
                  <span>
                    <strong>{detail.questionCount} câu</strong>
                  </span>
                  <span>{detail.type === 'FULL' ? 'Full Test · 120 phút' : 'Luyện theo Part'}</span>
                  <span>
                    Mã đề <strong>{detail.code ?? detail.id}</strong>
                  </span>
                  {detail.source && (
                    <span>
                      Nguồn <strong>{detail.source}</strong>
                    </span>
                  )}
                </div>
                {detail.fullAudioUrl && (
                  <div className={summaryStyles.audio}>
                    <div>
                      <Icon name="headphones" />
                      <strong>Audio toàn đề</strong>
                      <span>Part 1–4</span>
                    </div>
                    <audio
                      controls
                      preload="metadata"
                      aria-label="Audio toàn đề"
                      src={detail.fullAudioUrl}
                    />
                  </div>
                )}
              </article>
              <TestQuestionDetails
                testId={detail.id}
                references={detail.questions ?? []}
                writes={writes}
              />
            </>
          )}
        </>
      )}
      {writes &&
        (id === 'new' || (path.endsWith('/edit') && state.data?.detail?.status === 'ACTIVE')) && (
          <TestEditor
            key={userId + id}
            draftKey={`toeic:test-draft:${userId}`}
            writes={writes}
            original={state.data?.detail ?? undefined}
            saved={(v) => window.location.assign(href(v.id))}
            cancelHref={id === 'new' ? href() : href(id)}
          />
        )}
      {state.data?.detail?.status === 'ARCHIVED' && (
        <p role="status">Đề thi đã bị xóa và ngừng sử dụng. Bạn có thể xem lại thông tin đề.</p>
      )}
      {path.endsWith('/edit') && state.data?.detail?.status === 'ARCHIVED' && (
        <Link href={href(id)}>Xem chi tiết đề thi</Link>
      )}
      {error && (
        <p role="alert" className="api-error">
          {error}
        </p>
      )}
    </>
  );
}
function TestEditor({
  draftKey,
  writes,
  original,
  saved,
  cancelHref,
}: {
  writes: boolean;
  draftKey: string;
  original?: Awaited<ReturnType<typeof examApi.detail>>;
  saved: (v: Awaited<ReturnType<typeof examApi.detail>>) => void;
  cancelHref: string;
}) {
  const [audio, setAudio] = useState<AudioSelection>();
  const [title, setTitle] = useState(original?.title ?? ''),
    [refs, setRefs] = useState<Ref[]>(original?.questions ?? []),
    [keyword, setKeyword] = useState(''),
    [part, setPart] = useState('1'),
    [creating, setCreating] = useState(true),
    [page, setPage] = useState(1),
    [busy, setBusy] = useState(false),
    [uncertain, setUncertain] = useState(false),
    [error, setError] = useState(''),
    [code, setCode] = useState(original?.code ?? ''),
    [source, setSource] = useState(original?.source ?? ''),
    [publish, setPublish] = useState(!!original && !original.isDraft),
    [notice, setNotice] = useState(''),
    dialog = useRef<HTMLDialogElement>(null),
    beforeBank = useRef<Ref[]>([]),
    lock = useRef(false);
  const [editing, setEditing] = useState<Awaited<ReturnType<typeof bankApi.question>>>();
  const [revision, refresh] = useState(0);
  const picker = useResource(`picker:${keyword}:${part}:${page}`, (signal) =>
    cmsApi.questions(
      new URLSearchParams({ keyword, part, page: String(page), size: '50' }),
      signal,
    ),
  );

  useEffect(() => {
    if (original) return;
    try {
      const raw = localStorage.getItem(draftKey);
      if (!raw) return;
      const d = JSON.parse(raw);
      if (
        typeof d.title !== 'string' ||
        typeof d.code !== 'string' ||
        typeof d.source !== 'string' ||
        !Array.isArray(d.refs) ||
        !d.refs.every(
          (r: Ref) =>
            typeof r.questionId === 'string' && Number.isInteger(r.part) && limits[r.part - 1],
        )
      )
        throw Error();
      setTitle(d.title);
      setCode(d.code);
      setSource(d.source);
      setRefs(d.refs);
      setNotice('Đã mở bản nháp trên trình duyệt này.');
    } catch {
      setError('Không đọc được bản nháp trên trình duyệt.');
    }
  }, [draftKey, original]);
  const counts = limits.map((_, i) => refs.filter((q) => q.part === i + 1).length);
  const complete = limits.map((n, i) => counts[i] === n);
  const done = complete.filter(Boolean).length;
  const active = Number(part);
  const replace = (items: Ref[]) => {
    setRefs(items.sort((a, b) => a.part - b.part).map((q, i) => ({ ...q, orderNo: i + 1 })));
    setNotice('');
    setError('');
  };

  const { removeQuestion, removalDialog } = useQuestionRemoval();
  async function manageQuestion(id: string, number: number, action: 'edit' | 'delete') {
    if (!writes || lock.current) return;
    const selected = refs.some((r) => r.questionId === id);
    lock.current = true;
    setBusy(true);
    setError('');
    try {
      if (action === 'edit') {
        dialog.current?.querySelectorAll('audio').forEach((a) => a.pause());
        setEditing(await bankApi.question(id));
      } else {
        const removed = await removeQuestion(
          id,
          'Xóa câu ' +
            number +
            ' của Part ' +
            active +
            ' khỏi ngân hàng?' +
            (selected ? ' Câu này cũng sẽ bị gỡ khỏi đề đang soạn.' : ''),
        );
        if (!removed) return;
        beforeBank.current = beforeBank.current.filter((r) => r.questionId !== id);
        if (selected) replace(refs.filter((r) => r.questionId !== id));
        if (page > 1 && picker.data?.items.length === 1) setPage(page - 1);
        else picker.reload();
      }
    } catch (e) {
      setError(failureMessage(e));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return (
    <>
      {removalDialog}
      {editing && (
        <QuestionEditor
          key={editing.id}
          original={editing}
          initialInput={editing.input}
          edit
          writes={writes}
          modal={{
            cancel: () => setEditing(undefined),
            lockPart: [...refs, ...beforeBank.current].some((r) => r.questionId === editing.id),
          }}
          editLink={'/questions/' + editing.id + '/edit'}
          cancelHref={'/questions/' + editing.id}
          listHref="/questions"
          saved={() => {
            setEditing(undefined);
            refresh((v) => v + 1);
            picker.reload();
          }}
        />
      )}
      <div className={styles.editor}>
        <header>
          <div>
            <h1>{original ? 'Chỉnh sửa đề thi' : 'Tạo đề thi mới'}</h1>
            <p>Chọn từng Part để luyện riêng hoặc ghép thành Full Test.</p>
          </div>
          <small>CONTENT_ADMIN</small>
        </header>
        <form
          className={styles.layout}
          onChange={() => setNotice('')}
          onSubmit={async (e) => {
            e.preventDefault();
            if (lock.current || !writes) return;
            setError('');
            setNotice('');
            if (!title.trim() || (!code.trim() && !original)) {
              setError('Nhập mã đề và tên đề.');
              return;
            }
            if (publish && (!done || counts.some((count, i) => count && !complete[i]))) {
              setError(
                'Để xuất bản, hãy hoàn thành ít nhất một Part và điền đủ các Part đã chọn. Bạn có thể lưu nháp để làm tiếp.',
              );
              return;
            }
            lock.current = true;
            setBusy(true);
            setError('');
            try {
              let fullAudioKey;
              try {
                if (audio && !audio.uploadedKey) setNotice('Đang tải audio toàn đề…');
                fullAudioKey = await uploadTestAudio(audio);
              } catch {
                setError(
                  'Không tải được audio toàn đề. Vui lòng kiểm tra tệp và kết nối rồi thử lại.',
                );
                return;
              } finally {
                setNotice('');
              }
              const q = parseTest(
                await gateway(`tests${original ? '/' + segment(original.id) : ''}`, {
                  method: original ? 'PATCH' : 'POST',
                  body: {
                    fullAudioKey,
                    title: title.trim(),
                    code: code.trim(),
                    source: source.trim(),
                    isDraft: !publish,
                    durationSeconds: 7200,
                    questions: refs,
                  },
                }),
              );
              if (!original) {
                try {
                  localStorage.removeItem(draftKey);
                } catch {
                  /* Publication succeeded even if storage is unavailable. */
                }
              }
              saved(original ? matchingId(q, original.id) : q);
            } catch (e) {
              setError(failureMessage(e));
              if (!original && mutationOutcomeUnknown(e)) setUncertain(true);
            } finally {
              lock.current = false;
              setBusy(false);
            }
          }}
        >
          <fieldset disabled={!writes || busy || uncertain} className={styles.info}>
            <div className={styles.heading}>
              <h2>Thông tin đề</h2>
              <span>200 câu · 120 phút</span>
            </div>
            <label>
              Mã đề
              <input
                required={!original || !!original.code}
                maxLength={80}
                placeholder="ETS-2026-06"
                value={code}
                onChange={(e) => setCode(e.target.value)}
              />
            </label>
            <label>
              Tên đề
              <input
                required
                placeholder="ETS 2026 – Đề 06"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </label>
            <label>
              Nguồn / Năm
              <input
                maxLength={200}
                placeholder="ETS 2026"
                value={source}
                onChange={(e) => setSource(e.target.value)}
              />
            </label>
            <TestAudio existing={original?.fullAudioUrl} selection={audio} change={setAudio} />
            <div>
              <strong>Trạng thái</strong>
              <div className={styles.toggle} role="group" aria-label="Trạng thái đề">
                {['Nháp', 'Xuất bản'].map((v, i) => (
                  <button
                    key={v}
                    type="button"
                    aria-pressed={publish === !!i}
                    onClick={() => {
                      setPublish(!!i);
                      setNotice('');
                    }}
                  >
                    {v}
                  </button>
                ))}
              </div>
            </div>
            <div className={styles.progressBox}>
              <div className={styles.line}>
                <strong>Tiến độ hoàn thành</strong>
                <b>{done}/7 Part</b>
              </div>
              <progress aria-label="Tiến độ đề" value={done} max={7} />
              {['Listening (Part 1–4)', 'Reading (Part 5–7)'].map((v, i) => {
                const n = complete.slice(i ? 4 : 0, i ? 7 : 4).filter(Boolean).length;
                return (
                  <div className={styles.line} key={v}>
                    {v}
                    <b data-full={n === 4 - i}>
                      {n} / {4 - i}
                    </b>
                  </div>
                );
              })}
            </div>
            <aside>
              {publish
                ? done === 7
                  ? 'Đủ 7 Part. Học viên có thể thi Full Test hoặc luyện từng Part.'
                  : 'Học viên có thể làm riêng các Part đã xuất bản. Khi đủ 7 Part, hệ thống tự ghép thành Full Test.'
                : 'Bản nháp được lưu trên hệ thống và chưa hiển thị cho học viên.'}
            </aside>
            {notice && <div role="status">{notice}</div>}
            <button type="submit">
              {busy ? 'Đang lưu…' : publish ? 'Lưu và xuất bản' : 'Lưu bản nháp'}
            </button>
            <Link href={cancelHref}>Hủy</Link>
          </fieldset>
          <section className={styles.parts}>
            <header>
              <h2>Các bài test theo Part</h2>
              <span>{refs.length} / 200 câu</span>
            </header>
            <div style={{ overflowX: 'auto' }}>
              <table className={styles.partTable}>
                <thead>
                  <tr>
                    {['Part', 'Nội dung', 'Yêu cầu', 'Đã chọn', 'Tiến độ', 'Thao tác'].map((v) => (
                      <th key={v}>{v}</th>
                    ))}
                  </tr>
                </thead>
                {['Listening', 'Reading'].map((v, k) => (
                  <tbody key={v}>
                    <tr>
                      <th colSpan={6}>{v.toUpperCase()} · 100 câu</th>
                    </tr>
                    {limits.map(
                      (n, i) =>
                        i < 4 === (k === 0) && (
                          <tr key={i}>
                            <td>
                              <strong>Part {i + 1}</strong>
                            </td>
                            <td>{names[i]}</td>
                            <td>{n}</td>
                            <td>
                              <b
                                data-full={complete[i]}
                                style={{ color: counts[i] && !complete[i] ? '#cc6500' : undefined }}
                              >
                                {counts[i]} / {n}
                              </b>
                            </td>
                            <td>
                              <progress aria-label={'Part ' + (i + 1)} value={counts[i]} max={n} />
                            </td>
                            <td>
                              <button
                                disabled={busy || uncertain}
                                type="button"
                                data-full={complete[i]}
                                onClick={() => {
                                  beforeBank.current = refs;
                                  setCreating(!complete[i]);
                                  setPart(String(i + 1));
                                  setKeyword('');
                                  setPage(1);
                                  setError('');
                                  dialog.current?.showModal();
                                  dialog.current?.scrollTo(0, 0);
                                }}
                              >
                                {complete[i] ? 'Chỉnh sửa' : 'Chọn câu hỏi'}
                              </button>
                            </td>
                          </tr>
                        ),
                    )}
                  </tbody>
                ))}
              </table>
            </div>
            <footer>
              Mở lại đề theo mã để bổ sung Part. Đủ 7 Part sẽ tự tạo Full Test 200 câu.
            </footer>
          </section>
        </form>
        <dialog
          onCancel={(e) => {
            if (busy) e.preventDefault();
          }}
          ref={dialog}
          aria-label="Chọn câu hỏi"
          onClose={(e) => {
            setError('');
            e.currentTarget.querySelectorAll('audio').forEach((player) => player.pause());
          }}
        >
          <header>
            <h2>
              Part {part} · {counts[active - 1]} / {limits[active - 1]} câu
            </h2>
            <div className={styles.modes}>
              <button
                disabled={busy}
                aria-pressed={creating}
                onClick={() => {
                  setCreating(true);
                  dialog.current?.scrollTo(0, 0);
                }}
              >
                Thêm câu hỏi mới
              </button>
              <button
                disabled={busy}
                aria-pressed={!creating}
                onClick={() => {
                  if (creating) beforeBank.current = refs;
                  setCreating(false);
                  picker.reload();
                  dialog.current?.scrollTo(0, 0);
                }}
              >
                Ngân hàng câu hỏi
              </button>
              {!creating && (
                <button
                  type="button"
                  className={styles.cancelBank}
                  disabled={busy}
                  onClick={() => {
                    setRefs(beforeBank.current);
                    dialog.current?.close();
                  }}
                >
                  Hủy
                </button>
              )}
              <button disabled={busy} onClick={() => dialog.current?.close()}>
                Xong
              </button>
            </div>
          </header>
          <div hidden={!creating}>
            <QuestionCreator
              initial={active}
              cancel={cancelHref}
              exam={{
                part: active,
                busy,
                setBusy,
                remaining: limits.map((n, i) => n - counts[i]),
                close: () => dialog.current?.close(),
                select: (n) => {
                  setPart(String(n));
                  setPage(1);
                  setKeyword('');
                  setError('');
                },
                add: (ids, more, reused) => {
                  if (ids.some((id) => refs.some((q) => q.questionId === id))) {
                    setNotice('Câu hỏi hoặc nhóm này đã có trong đề. Không thêm trùng.');
                    dialog.current?.close();
                    return;
                  }
                  replace([
                    ...refs,
                    ...ids.map((questionId) => ({ questionId, part: active, orderNo: 0 })),
                  ]);
                  if (reused)
                    setNotice('Đã dùng lại câu hỏi có sẵn trong ngân hàng. Không tạo bản sao.');
                  if (!more || counts[active - 1] + ids.length === limits[active - 1])
                    dialog.current?.close();
                  else dialog.current?.scrollTo(0, 0);
                },
              }}
            />
          </div>
          <div hidden={creating}>
            <fieldset disabled={busy || uncertain}>
              {!creating && (
                <SelectedQuestions
                  key={active}
                  revision={revision}
                  refs={refs}
                  active={active}
                  onEdit={(id, number) => void manageQuestion(id, number, 'edit')}
                  replace={replace}
                />
              )}
              <label>
                Từ khóa
                <input
                  value={keyword}
                  onChange={(e) => {
                    setKeyword(e.target.value);
                    setPage(1);
                  }}
                />
              </label>
              {error && <p role="alert">{error}</p>}
              <ResourceState
                {...picker}
                retry={picker.reload}
                empty={picker.data?.items.length === 0}
              />
              {!creating && picker.data && picker.data.items.length > 0 && (
                <section className={styles.selection} aria-label="Kết quả ngân hàng câu hỏi">
                  <QuestionRows
                    revision={revision}
                    rows={picker.data.items.map((q, i) => {
                      const selected = refs.some((r) => r.questionId === q.id);
                      const actionLabel = selected
                        ? 'Đã chọn'
                        : q.groupId
                          ? 'Thêm toàn nhóm'
                          : 'Thêm câu';
                      const number = (page - 1) * picker.data!.size + i + 1;
                      return {
                        ref: { questionId: q.id, part: q.part, orderNo: number },
                        number,
                        groupId: q.groupId,
                        fallback: q.stem.trim() || q.transcript?.trim(),
                        warning:
                          q.status !== 'COMPLETE'
                            ? 'Câu hỏi chưa đủ nội dung hoặc media để đưa vào đề thi.'
                            : undefined,
                        actions: (
                          <div className={styles.bankActions}>
                            {writes && (
                              <>
                                <button
                                  type="button"
                                  className={styles.editQuestion}
                                  title="Chỉnh sửa câu hỏi"
                                  aria-label={'Chỉnh sửa câu ' + number}
                                  onClick={() => void manageQuestion(q.id, number, 'edit')}
                                >
                                  <Icon name="pencil" />
                                </button>
                                <button
                                  type="button"
                                  className={styles.deleteQuestion}
                                  title="Xóa khỏi ngân hàng"
                                  aria-label={'Xóa câu ' + number + ' khỏi ngân hàng'}
                                  onClick={() => void manageQuestion(q.id, number, 'delete')}
                                >
                                  <Icon name="trash" />
                                </button>
                              </>
                            )}
                            <button
                              type="button"
                              className={styles.addQuestion}
                              title={actionLabel}
                              aria-label={actionLabel}
                              data-selected={selected}
                              disabled={
                                q.status !== 'COMPLETE' ||
                                selected ||
                                q.part !== active ||
                                complete[active - 1]
                              }
                              onClick={async () => {
                                if (lock.current) return;
                                lock.current = true;
                                setBusy(true);
                                setError('');
                                try {
                                  let add: Ref[];
                                  if (q.groupId) {
                                    const g = await bankApi.group(q.groupId);
                                    add = g.questionIds.map((questionId, i) => ({
                                      questionId,
                                      part: q.part,
                                      orderNo: i + 1,
                                    }));
                                  } else add = [{ questionId: q.id, part: q.part, orderNo: 1 }];
                                  const next = [
                                    ...refs,
                                    ...add.filter(
                                      (q) => !refs.some((r) => r.questionId === q.questionId),
                                    ),
                                  ];
                                  if (
                                    next.filter((r) => r.part === active).length >
                                    limits[active - 1]
                                  ) {
                                    setError('Nhóm vượt số câu còn lại của Part này.');
                                    return;
                                  }
                                  replace(next);
                                } catch (e) {
                                  setError(failureMessage(e));
                                } finally {
                                  lock.current = false;
                                  setBusy(false);
                                }
                              }}
                            >
                              <Icon name={selected ? 'check' : 'plus'} />
                            </button>
                          </div>
                        ),
                      };
                    })}
                  />
                </section>
              )}
              {picker.data && <ManagementPager data={picker.data} onPage={setPage} />}
            </fieldset>
          </div>
        </dialog>
        {error && (
          <p role="alert" className="api-error">
            {error}
          </p>
        )}
        {uncertain && (
          <p>Chưa xác định kết quả tạo đề. Giữ bản nháp và kiểm tra danh sách trước khi tạo lại.</p>
        )}
      </div>
    </>
  );
}

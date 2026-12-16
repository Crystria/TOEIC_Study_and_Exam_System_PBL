'use client';
import Link from 'next/link';
import { AccountAnalytics } from './account-analytics';
import { PasswordForm } from './password-forms';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useRef, useState, type ReactNode } from 'react';
import { rendersPublicPage } from '../../lib/integration/public-access';
import { AccessPage } from '../home/public-page';
import { learningApi, examApi, analyticsApi, profileApi } from '../../lib/integration/repositories';
import { failureMessage, validationFields } from '../../lib/integration/client';
import { matchingId, type User } from '../../lib/integration/contracts';
import { StudentShell } from '../layout/student-shell';
import { GrammarContent } from './grammar-content';
import { RecentAttempts, ServerExamDetail, ServerHistory, ServerAttemptScreen } from './exam-flow';
import { ExamLibraryCard } from '../exams/exam-library-card';
import { flashcardTopicHref, VocabularySession } from './vocabulary-session';
import { SharedVocabulary } from './shared-vocabulary';
import { MediaUpload } from './media-upload';
import { AccountAvatar } from '../profile/account-avatar';
import { ProfileUpdateStatus } from '../profile/profile-update-status';
import { EmailActivation } from './email-activation';
import { Blocked, ResourceState, SessionGate, useResource } from './shared';
import { SearchForm } from './search-form';
import { LearningLibraryNav, PersonalLearningLibrary } from './personal-learning';
import { GrammarRow, GrammarTable } from '../learning/grammar-table';
import { Icon } from '../ui/icon';
import { ServerPagination } from './server-pagination';
import { RecentVocabularyLists } from './vocabulary-saved';

type ProfileChanges = Partial<Pick<User, 'fullName' | 'phoneNumber' | 'avatarUrl'>>;

export function ApiStudentApplication({
  children,
  writes = false,
  registrationEnabled,
  examWrites = false,
}: {
  children: ReactNode;
  writes?: boolean;
  registrationEnabled: boolean;
  examWrites?: boolean;
}) {
  const path = usePathname();
  if (rendersPublicPage(path)) return <>{children}</>;
  if (path === '/verify-email') return <EmailActivation enabled={registrationEnabled} />;
  return (
    <SessionGate
      key={path}
      denied={(issue, retry) => (
        <AccessPage issue={issue} retry={retry} registrationEnabled={registrationEnabled} />
      )}
    >
      {(user) => (
        <AuthenticatedStudent
          key={user.id}
          initial={user}
          writes={writes}
          examWrites={examWrites}
        />
      )}
    </SessionGate>
  );
}
function AuthenticatedStudent({
  initial,
  writes,
  examWrites,
}: {
  initial: User;
  writes: boolean;
  examWrites: boolean;
}) {
  const [user, setUser] = useState(initial),
    path = usePathname(),
    search = useSearchParams();
  const viewParams = new URLSearchParams(search.toString());
  viewParams.delete('page');
  if (
    /^\/study\/vocabulary(?:\/[^/]+)?$/.test(path) &&
    !search.has('session') &&
    !search.has('flashcardSession') &&
    search.get('library') !== 'personal'
  ) {
    viewParams.delete('keyword');
    viewParams.delete('status');
    viewParams.delete('word');
    viewParams.delete('size');
    viewParams.delete('sort');
    viewParams.delete('direction');
    viewParams.delete('unavailable');
  }
  const practiceEntry = /^\/exam\/[^/]+$/.test(path) && search.get('entry') === 'practice';
  const hideReadOnlyNotice = [
    '/analytics',
    '/dashboard',
    '/study/vocabulary',
    '/study/grammar',
    '/history',
  ].some((section) => path === section || path.startsWith(`${section}/`));
  return (
    <StudentShell apiAccount={user} activeSection={practiceEntry ? '/practice' : undefined}>
      <div
        className={`api-root${/^\/exam\/[^/]+\/take$/.test(path) ? ' api-root-exam' : ''}`}
        key={`${path}?${viewParams}`}
      >
        {!writes &&
          !hideReadOnlyNotice &&
          !path.startsWith('/exam') &&
          path !== '/practice' &&
          search.get('library') !== 'personal' && (
            <Blocked>
              Chưa bật cập nhật hồ sơ, phiên học kèm quiz hoặc hoàn thành bài học cho tài khoản.
            </Blocked>
          )}
        <StudentDomain
          user={user}
          onProfile={(changes) => setUser((current) => ({ ...current, ...changes }))}
          writes={writes}
          examWrites={examWrites}
          practiceEntry={practiceEntry}
        />
      </div>
    </StudentShell>
  );
}
function StudentDomain({
  user,
  onProfile,
  writes,
  examWrites,
  practiceEntry,
}: {
  user: User;
  onProfile: (changes: ProfileChanges) => void;
  writes: boolean;
  examWrites: boolean;
  practiceEntry: boolean;
}) {
  const path = usePathname(),
    search = useSearchParams(),
    parts = path.split('/').filter(Boolean);
  for (let i = 0; i < parts.length; i++) {
    try {
      parts[i] = decodeURIComponent(parts[i]);
    } catch {
      /* transport rejects invalid IDs */
    }
  }
  if (path === '/dashboard') return <ApiDashboard name={user.fullName} />;
  if (path.startsWith('/study/vocabulary')) {
    const personal = search.get('library') === 'personal';
    const topicId = personal ? search.get('topic') : parts[2];
    if (parts[3] === 'words' && parts[2] && parts[4]) {
      return <SharedVocabulary topicId={parts[2]} wordId={parts[4]} ownerId={user.id} />;
    }
    const flashcardSession = search.get('flashcardSession');
    const legacySession = search.get('session');
    const session = flashcardSession || legacySession;
    if (session && topicId)
      return (
        <VocabularySession
          id={session}
          legacy={!flashcardSession}
          writes={Boolean(flashcardSession) || writes}
          backHref={flashcardTopicHref(topicId, personal ? 'PERSONAL' : 'SHARED')}
        />
      );
    if (personal) return <PersonalLearningLibrary kind="vocabulary" ownerId={user.id} />;
    return <SharedVocabulary topicId={parts[2]} ownerId={user.id} />;
  }
  if (path.startsWith('/study/grammar')) {
    if (search.get('library') === 'personal')
      return <PersonalLearningLibrary kind="grammar" ownerId={user.id} />;
    return parts[2] ? <GrammarLesson id={parts[2]} writes={writes} /> : <GrammarLibrary />;
  }
  if (path === '/exam' || path === '/practice')
    return <ExamLibrary practice={path === '/practice'} />;
  if (parts[0] === 'exam' && parts[1]) {
    if (['result', 'review', 'take'].includes(parts[2]))
      return <ServerAttemptScreen writes={examWrites} review={parts[2] === 'review'} />;
    return <ServerExamDetail id={parts[1]} writes={examWrites} practiceEntry={practiceEntry} />;
  }
  if (path === '/history') return <ServerHistory />;
  if (path.startsWith('/history/example'))
    return (
      <>
        <h1>Kết quả</h1>
        <Blocked>
          Ví dụ minh họa chỉ có trong chế độ DEMO. Chế độ API không dùng dữ liệu mẫu.
        </Blocked>
      </>
    );
  if (path === '/analytics') return <AccountAnalytics />;
  if (path === '/profile') return <Profile user={user} onSaved={onProfile} writes={writes} />;
  if (path === '/settings')
    return (
      <>
        <h1>Cài đặt học tập</h1>
        <Blocked>
          Backend chưa có API mục tiêu từ vựng, thời gian học, điểm mục tiêu, ngày thi và nhắc học.
          Các cài đặt chưa thể đọc hoặc lưu cho tài khoản.
        </Blocked>
      </>
    );
  if (path === '/ai-chat')
    return (
      <>
        <h1>Trợ lý học tập AI</h1>
        <Blocked>
          Chưa thể gửi tin: AI service hiện nhận user_id từ client và chưa kiểm tra người sở hữu hội
          thoại bằng JWT. Cần hoàn thiện xác thực, phản hồi quota và timeout trước khi bật. Không có
          lượt chat hoặc phản hồi mẫu trong chế độ API.
        </Blocked>
      </>
    );
  return (
    <>
      <h1>Không tìm thấy trang</h1>
      <Link href="/dashboard">Về tổng quan</Link>
    </>
  );
}
function usePageQuery() {
  const search = useSearchParams(),
    router = useRouter(),
    path = usePathname();
  const update = (values: Record<string, string>) => {
    const params = new URLSearchParams(search.toString());
    for (const [key, value] of Object.entries(values)) {
      if (value) params.set(key, value);
      else params.delete(key);
    }
    router.push(`${path}?${params}`);
  };
  return { params: new URLSearchParams(search.toString()), update };
}
function ProgressCards() {
  const state = useResource('learning-progress', (signal) => learningApi.progress(signal));
  return (
    <>
      <ResourceState {...state} retry={state.reload} />
      {state.data && (
        <div className="api-grid study-progress">
          <article className="api-card study-metric">
            <h2>
              <Icon name="layers" /> Từ vựng
            </h2>
            <p className="study-metric-value">
              <strong>
                {state.data.vocabulary.reviewed + (state.data.libraries?.PERSONAL.reviewed ?? 0)}
              </strong>{' '}
              từ đã ôn
            </p>
            <p>{state.data.vocabulary.dueToday} từ thư viện chung đến lịch ôn</p>
            <Link href="/study/vocabulary?review=today">
              Luyện tập bằng flashcard <Icon name="arrow" />
            </Link>
          </article>
          <article className="api-card study-metric study-metric-grammar">
            <h2>
              <Icon name="book" /> Ngữ pháp
            </h2>
            <p className="study-metric-value">
              <strong>{state.data.lessons.completed}</strong> bài đã hoàn thành
            </p>
            <Link href="/study/grammar">
              Đọc bài học <Icon name="arrow" />
            </Link>
          </article>
        </div>
      )}
    </>
  );
}

function LatestFullTest() {
  const state = useResource('dashboard-full-test', (signal) =>
    analyticsApi.progress('ALL_TIME', signal),
  );
  const summary = state.data;
  // Trend pages run oldest first. For equal completion times the API picks the first attempt ID.
  const last = summary?.scoreTrend.at(-1);
  const score =
    summary && !summary.trendTruncated && last
      ? summary.scoreTrend.find((row) => row.completedAt === last.completedAt)
      : undefined;
  return (
    <article className="api-card study-metric study-metric-score">
      <h2>
        <Icon name="trophy" /> Full Test gần nhất
      </h2>
      <ResourceState {...state} retry={state.reload} />
      {summary &&
        (summary.latest === null ? (
          <>
            <p>Chưa có điểm Full Test</p>
            <Link href="/exam">
              Thi thử ngay <Icon name="arrow" />
            </Link>
          </>
        ) : (
          <>
            <p className="study-metric-value">
              <strong>{summary.latest}</strong> / 990
            </p>
            {score?.totalScore === summary.latest && (
              <p>
                Listening {score.scoreListening} · Reading {score.scoreReading}
              </p>
            )}
          </>
        ))}
    </article>
  );
}

const shortcuts = [
  ['layers', 'Flashcard', '/study/vocabulary?review=today'],
  ['target', 'Quiz', '/study/vocabulary'],
  ['clipboard', 'Thi thử', '/exam'],
  ['book', 'Ngữ pháp', '/study/grammar'],
] as const;

function ApiDashboard({ name }: { name: string }) {
  const state = useResource('streak', (signal) => analyticsApi.streak(signal));
  return (
    <section className="member-dashboard">
      <header>
        <h1>{name.trim() ? `Xin chào, ${name.trim()}!` : 'Xin chào!'}</h1>
        <Link href="/analytics">
          <Icon name="chart" /> Xem thống kê chi tiết <Icon name="arrow" />
        </Link>
      </header>
      <div className="dashboard-metrics">
        <ResourceState {...state} retry={state.reload} />
        {state.data && (
          <article className="api-card study-metric study-metric-streak">
            <h2>
              <Icon name="flame" /> Chuỗi ngày học
            </h2>
            <p className="study-metric-value">
              <strong>{state.data.current}</strong> ngày liên tiếp
            </p>
            <p>Dài nhất {state.data.longest} ngày</p>
          </article>
        )}
        <ProgressCards />
        <LatestFullTest />
      </div>
      <nav className="dashboard-shortcuts" aria-label="Truy cập nhanh">
        {shortcuts.map(([icon, label, href]) => (
          <Link key={label} href={href}>
            <Icon name={icon} />
            {label}
            <Icon name="chevron" width="16" height="16" />
          </Link>
        ))}
      </nav>
      <RecentVocabularyLists />
      <RecentAttempts />
    </section>
  );
}
function GrammarLibrary() {
  const { params, update } = usePageQuery();
  const state = useResource(`lessons:${params}`, (signal) => learningApi.lessons(params, signal));
  return (
    <section className="grammar-library">
      <h1>Thư viện ngữ pháp</h1>
      <LearningLibraryNav kind="grammar" />
      <div className="personal-learning-filters">
        <SearchForm
          key={params.get('keyword') ?? ''}
          title="Danh sách bài học"
          total={state.data?.total}
          unit="bài"
          placeholder="Tìm bài học…"
          value={params.get('keyword') ?? ''}
          onSearch={(keyword) => update({ keyword, page: '1' })}
        />
      </div>
      <ResourceState {...state} retry={state.reload} empty={state.data?.items.length === 0} />
      {!!state.data?.items.length && (
        <GrammarTable label="Thư viện ngữ pháp chung">
          {state.data.items.map((lesson) => (
            <GrammarRow
              key={lesson.id}
              title={lesson.title}
              href={`/study/grammar/${encodeURIComponent(lesson.id)}`}
            />
          ))}
        </GrammarTable>
      )}
      {state.data && <ServerPagination result={state.data} />}
    </section>
  );
}
function GrammarLesson({ id, writes }: { id: string; writes: boolean }) {
  const state = useResource(`lesson:${id}`, (signal) => learningApi.lesson(id, signal));
  const progress = useResource(`lesson-progress:${id}`, (signal) =>
    learningApi.entityProgress(id, signal),
  );
  const operation = useRef<string>();
  const [busy, setBusy] = useState(false),
    [completed, setCompleted] = useState(''),
    [error, setError] = useState(''),
    lock = useRef(false);
  return (
    <section className="grammar-reader">
      <Link href="/study/grammar">← Thư viện ngữ pháp</Link>
      <ResourceState {...state} retry={state.reload} />
      {state.data &&
        (state.data.status !== 'PUBLISHED' ? (
          <Blocked>Bài học chưa được công bố. Cần backend kiểm soát trạng thái truy cập.</Blocked>
        ) : (
          <article className="api-card grammar-paper">
            <header>
              <h1>{state.data.title}</h1>
            </header>
            {state.data.content ? (
              <GrammarContent key={id} content={state.data.content} />
            ) : (
              <p>Server chưa có nội dung bài học.</p>
            )}
            <button
              className="api-primary grammar-complete"
              disabled={
                busy ||
                !writes ||
                !!completed ||
                !!progress.data?.completedAt ||
                !progress.data ||
                !state.data.content
              }
              onClick={async () => {
                if (lock.current || !writes) return;
                lock.current = true;
                setBusy(true);
                setError('');
                try {
                  if (!progress.data)
                    throw new Error('Chưa đọc được revision tiến độ. Hãy thử lại.');
                  operation.current ??= crypto.randomUUID();
                  const result = await learningApi.complete(
                    id,
                    progress.data.revision,
                    operation.current,
                  );
                  setCompleted(new Date(result.completedAt!).toLocaleString('vi-VN'));
                } catch (e) {
                  setError(failureMessage(e));
                } finally {
                  lock.current = false;
                  setBusy(false);
                }
              }}
            >
              {busy
                ? 'Đang gửi…'
                : completed || progress.data?.completedAt
                  ? 'Đã hoàn thành'
                  : 'Đánh dấu hoàn thành'}
            </button>
            {completed && (
              <>
                <p role="status">Server xác nhận hoàn thành lúc {completed}.</p>
                <ProgressCards />
              </>
            )}
            {!completed && progress.data?.completedAt && (
              <p role="status">
                Đã hoàn thành lúc {new Date(progress.data.completedAt).toLocaleString('vi-VN')}.
              </p>
            )}
            {error && (
              <p role="alert" className="api-error">
                {error}
              </p>
            )}
            <ResourceState {...progress} retry={progress.reload} />
          </article>
        ))}
    </section>
  );
}
function ExamLibrary({ practice }: { practice: boolean }) {
  const { params, update } = usePageQuery();
  const state = useResource(`tests:${params}`, (signal) =>
    examApi.list(
      new URLSearchParams({ ...Object.fromEntries(params), status: 'PUBLISHED' }),
      signal,
    ),
  );
  return (
    <section className="member-exam-library">
      <h1>Thư viện đề thi</h1>
      <p>
        {practice
          ? 'Chọn đề để luyện một hoặc nhiều Part theo thời lượng bạn đặt.'
          : 'Chọn đề để thi Full Test hoặc luyện theo Part.'}
      </p>
      <SearchForm
        key={params.get('keyword') ?? ''}
        title="Danh sách đề"
        total={state.data?.total}
        unit="đề"
        placeholder="Tìm tên đề thi…"
        value={params.get('keyword') ?? ''}
        onSearch={(keyword) => update({ keyword, page: '1' })}
      />
      <ResourceState {...state} retry={state.reload} empty={state.data?.items.length === 0} />
      <div className="member-exam-list">
        {state.data?.items.map((test) => (
          <ExamLibraryCard test={test} key={test.id} practice={practice} />
        ))}
      </div>
      {state.data && <ServerPagination result={state.data} />}
    </section>
  );
}
function Profile({
  user,
  onSaved,
  writes,
}: {
  user: User;
  onSaved: (changes: ProfileChanges) => void;
  writes: boolean;
}) {
  const [fullName, setName] = useState(user.fullName),
    [phone, setPhone] = useState(user.phoneNumber ?? '');
  const [busy, setBusy] = useState(false),
    [saveStatus, setSaveStatus] = useState<'success' | 'error' | null>(null),
    lock = useRef(false),
    form = useRef<HTMLFormElement>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  return (
    <section className="member-profile">
      <h1>Hồ sơ của bạn</h1>
      <article className="api-card profile-account">
        <h2>
          <Icon name="user" /> Thông tin tài khoản
        </h2>
        <dl className="profile-identity" aria-label="Thông tin chỉ đọc">
          <div>
            <dt>Email</dt>
            <dd className="email-value">
              <Icon name="mail" width="16" height="16" />
              {user.email}
            </dd>
          </div>
          <div>
            <dt>Vai trò</dt>
            <dd className="profile-role">{user.roles.join(', ')}</dd>
          </div>
          <div>
            <dt>Trạng thái</dt>
            <dd data-status={user.status}>{user.status}</dd>
          </div>
        </dl>
        <form
          ref={form}
          onSubmit={async (e) => {
            e.preventDefault();
            if (lock.current || !writes) return;
            setSaveStatus(null);
            setErrors({});
            if (fullName.trim().length < 2) {
              setErrors({ fullName: 'Họ tên cần ít nhất hai ký tự.' });
              setSaveStatus('error');
              form.current?.querySelector('input')?.focus();
              return;
            }
            lock.current = true;
            setBusy(true);
            try {
              const result = matchingId(await profileApi.update(fullName, phone), user.id);
              onSaved({ fullName: result.fullName, phoneNumber: result.phoneNumber });
              setName(result.fullName);
              setPhone(result.phoneNumber ?? '');
              setSaveStatus('success');
            } catch (cause) {
              setSaveStatus('error');
              setErrors(validationFields(cause, ['fullName', 'phoneNumber']));
              requestAnimationFrame(() =>
                form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus(),
              );
            } finally {
              lock.current = false;
              setBusy(false);
            }
          }}
        >
          <fieldset disabled={busy || !writes}>
            <label className="api-field">
              Họ và tên
              <input
                autoComplete="name"
                value={fullName}
                aria-invalid={!!errors.fullName}
                aria-describedby={errors.fullName ? 'profile-name-error' : undefined}
                onChange={(e) => {
                  setName(e.target.value);
                  setSaveStatus(null);
                }}
              />
              {errors.fullName && (
                <span id="profile-name-error" className="api-error">
                  {errors.fullName}
                </span>
              )}
            </label>
            <label className="api-field">
              Số điện thoại
              <input
                type="tel"
                autoComplete="tel"
                value={phone}
                aria-invalid={!!errors.phoneNumber}
                aria-describedby={errors.phoneNumber ? 'profile-phone-error' : undefined}
                onChange={(e) => {
                  setPhone(e.target.value);
                  setSaveStatus(null);
                }}
              />
              {errors.phoneNumber && (
                <span id="profile-phone-error" className="api-error">
                  {errors.phoneNumber}
                </span>
              )}
            </label>
          </fieldset>
          <button disabled={busy || !writes}>{busy ? 'Đang lưu…' : 'Lưu hồ sơ'}</button>
        </form>
        {saveStatus && <ProfileUpdateStatus status={saveStatus} />}
      </article>
      <article className="api-card profile-photo">
        <h2>
          <Icon name="pencil" /> Ảnh đại diện
        </h2>
        <div className="profile-current-photo">
          <AccountAvatar
            source={user.avatarUrl}
            name={user.fullName}
            label="Ảnh đại diện của bạn"
            large
          />
          <div>
            <strong>Ảnh hiện tại</strong>
            <p>PNG, JPEG hoặc WebP, tối đa 2 MB.</p>
          </div>
        </div>
        <MediaUpload
          scope="avatar"
          resourceId={user.id}
          kind="IMAGE"
          writes={writes}
          saved={async () => {
            const { avatarUrl } = matchingId(await profileApi.read(), user.id);
            onSaved({ avatarUrl });
          }}
        />
      </article>
      <article className="api-card profile-password">
        <Icon name="lock" />
        <PasswordForm mode="change" profileUpdateFeedback />
      </article>
    </section>
  );
}

'use client';

import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { StudentAuthLink, StudentAuthProvider } from '../auth/student-auth-panel';
import { useSession } from '../integration/shared';
import { Icon, type IconName } from '../ui/icon';
import { ThemeToggle } from '../ui/theme-toggle';
import { useDialogBackdropDismiss } from '../ui/use-dialog-backdrop-dismiss';
import {
  memberAction,
  trials,
  type SessionIssue,
  type Trial,
} from '../../lib/integration/public-access';
import { inactiveAccountMessage } from '../../lib/integration/client';
import '@/styles/public-home.css';

type Notice = {
  icon: IconName;
  heading: string;
  detail: string;
  trigger: HTMLElement;
};
const NoticeContext = createContext<(notice: Notice) => void>(() => {});

function AccountActions({ close, trigger }: { close?: () => void; trigger?: HTMLElement }) {
  return (
    <div className="landing-actions">
      <StudentAuthLink className="landing-btn" href="/login" returnFocus={trigger} onClick={close}>
        Đăng nhập
      </StudentAuthLink>
      <StudentAuthLink
        className="landing-btn landing-outline"
        href="/register"
        returnFocus={trigger}
        onClick={close}
      >
        Đăng ký
      </StudentAuthLink>
    </div>
  );
}

function NoticeDialog({ notice, dismiss }: { notice: Notice; dismiss: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const close = () => {
    dialog.current?.close();
    notice.trigger.focus({ preventScroll: true });
    dismiss();
  };
  const backdrop = useDialogBackdropDismiss(close);
  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);
  return (
    <dialog
      ref={dialog}
      className="landing-dialog landing-panel"
      aria-labelledby="notice-heading"
      aria-describedby="notice-detail"
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
      {...backdrop}
    >
      <button type="button" className="landing-close" aria-label="Đóng thông báo" onClick={close}>
        <Icon name="close" />
      </button>
      <span className="landing-badge">
        <Icon name={notice.icon} width="26" height="26" />
      </span>
      <h2 id="notice-heading">{notice.heading}</h2>
      <p id="notice-detail">{notice.detail}</p>
      <AccountActions close={close} trigger={notice.trigger} />
    </dialog>
  );
}

export function MemberAction({
  member,
  href,
  action,
  className,
  children,
}: {
  member: boolean;
  href: string;
  action: string;
  className: string;
  children: ReactNode;
}) {
  const show = useContext(NoticeContext);
  if (member)
    return (
      <Link href={href} prefetch={false} className={className}>
        {children}
      </Link>
    );
  return (
    <button
      type="button"
      className={className}
      aria-haspopup="dialog"
      onClick={(event) =>
        show({
          icon: 'lock',
          heading: 'Cần đăng nhập',
          trigger: event.currentTarget,
          detail: 'Bạn cần đăng nhập để ' + action + '.',
        })
      }
    >
      {children}
    </button>
  );
}

export function TrialAction({
  kind,
  member,
  nav = false,
}: {
  kind: Trial;
  member: boolean;
  nav?: boolean;
}) {
  const trial = trials[kind];
  const show = useContext(NoticeContext);
  const active = usePathname() === trial.href;
  const label = member ? (kind === 'flashcards' ? 'Học từ vựng' : 'Luyện theo Part') : trial.label;
  const content = nav ? (
    trial.nav
  ) : (
    <>
      <Icon name={trial.icon} width="22" height="22" />
      {label}
    </>
  );
  const className = nav ? undefined : 'landing-btn' + (kind === 'part' ? ' landing-outline' : '');
  if (member)
    return (
      <Link href={trial.memberHref} className={className} prefetch={false}>
        {content}
      </Link>
    );
  // Enter a trial in its own document so Back also triggers the browser's
  // beforeunload warning. A client-side history traversal would bypass it.
  if (trial.enabled)
    return (
      <a
        href={active ? '#main-content' : trial.href}
        className={className}
        aria-current={active ? 'page' : undefined}
      >
        {content}
      </a>
    );
  return (
    <button
      type="button"
      className={className}
      aria-haspopup="dialog"
      aria-current={active ? 'page' : undefined}
      onClick={(event) =>
        show({
          icon: trial.icon,
          heading: trial.label + ' · Tạm dừng',
          detail:
            trial.description + ' Hiện tại bạn có thể đăng nhập để sử dụng thư viện học viên.',
          trigger: event.currentTarget,
        })
      }
    >
      {content}
      <span className="sr-only"> · Tạm dừng, xem giới thiệu</span>
    </button>
  );
}

function Brand() {
  return (
    <Link href="/" className="landing-brand">
      <svg width="40" height="40" viewBox="0 0 40 40" fill="none" aria-hidden="true">
        <path d="M2 9.5Q2 8 4 8l13 5v22L4 30q-2-.5-2-2z" fill="#2559E9" />
        <path d="M38 9.5q0-1.5-2-1.5l-13 5v22l13-5q2-.5 2-2z" fill="#1546C6" />
        <path d="M8 3l12 5 12-5v4L20 12 8 7z" fill="#75a4ff" />
        <path d="M17 13l3 1 3-1v22l-3 1-3-1z" fill="#4281FF" />
      </svg>
      <span>
        TOEIC <b>Master</b>
      </span>
    </Link>
  );
}

export function PublicPage({
  member,
  registrationEnabled,
  initialAuth,
  inProgress = false,
  children,
}: {
  member: boolean;
  registrationEnabled: boolean;
  initialAuth?: 'login' | 'register';
  // Set by F03/E04 only while the current trial still has unsaved work.
  inProgress?: boolean;
  children: ReactNode;
}) {
  const home = usePathname() === '/';
  const [notice, setNotice] = useState<Notice>();
  useEffect(() => {
    if (!inProgress) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = true;
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [inProgress]);
  return (
    <StudentAuthProvider api registrationEnabled={registrationEnabled} initialIntent={initialAuth}>
      <NoticeContext.Provider value={setNotice}>
        <div
          className="landing"
          onClickCapture={(event) => {
            if (
              !inProgress ||
              event.button !== 0 ||
              event.ctrlKey ||
              event.metaKey ||
              event.shiftKey ||
              event.altKey
            )
              return;
            const link = event.target instanceof Element ? event.target.closest('a') : null;
            if (
              !link ||
              link.target === '_blank' ||
              // Plain trial links already get the native beforeunload prompt.
              Object.values(trials).some((trial) => trial.href === link.pathname && !link.hash) ||
              (link.pathname === location.pathname && link.search === location.search && link.hash)
            )
              return;
            if (
              !window.confirm(
                'Rời lượt thử? Tiến độ đang làm sẽ mất và không chuyển vào tài khoản.',
              )
            ) {
              event.preventDefault();
              event.stopPropagation();
            }
          }}
        >
          <a className="skip-link" href="#main-content">
            Đến nội dung chính
          </a>
          <header className="landing-header">
            <div className="landing-wrap landing-top">
              <Brand />
              <nav aria-label="Điều hướng chính">
                <Link href="/" aria-current={home ? 'page' : undefined}>
                  Trang chủ
                </Link>
                <TrialAction kind="flashcards" member={member} nav />
                <TrialAction kind="part" member={member} nav />
                <Link href="/#thanh-vien">Thành viên</Link>
              </nav>
              <div className="landing-account">
                <ThemeToggle />
                {member ? (
                  <Link href="/dashboard" prefetch={false} className="landing-btn">
                    Vào học
                  </Link>
                ) : (
                  <>
                    <StudentAuthLink href="/login">Đăng nhập</StudentAuthLink>
                    <StudentAuthLink className="landing-btn" href="/register">
                      Đăng ký
                    </StudentAuthLink>
                  </>
                )}
              </div>
            </div>
          </header>
          <main tabIndex={-1} id="main-content">
            {children}
          </main>
          <footer className="landing-wrap landing-foot">
            <span>© 2026 TOEIC Master</span>
            <span>Listening &amp; Reading</span>
          </footer>
          {notice && <NoticeDialog notice={notice} dismiss={() => setNotice(undefined)} />}
        </div>
      </NoticeContext.Provider>
    </StudentAuthProvider>
  );
}

const accessMessages = {
  guest: ['Cần đăng nhập', 'Chức năng này dành cho thành viên.'],
  expired: ['Phiên đăng nhập đã hết hạn', 'Hãy đăng nhập lại để tiếp tục.'],
  inactive: ['Tài khoản chưa sẵn sàng', inactiveAccountMessage],
  forbidden: ['Bạn chưa có quyền truy cập', 'Vui lòng kiểm tra lại tài khoản đang sử dụng.'],
  unavailable: ['Chưa thể kiểm tra phiên đăng nhập', 'Vui lòng kiểm tra kết nối và thử lại.'],
} as const;

export function AccessPage({
  issue,
  retry,
  registrationEnabled,
}: {
  issue: SessionIssue;
  retry: () => void;
  registrationEnabled: boolean;
}) {
  const path = usePathname();
  const action = memberAction(path, useSearchParams());
  const [title, detail] = accessMessages[issue];
  return (
    <PublicPage member={false} registrationEnabled={registrationEnabled}>
      <section className="landing-panel landing-access" aria-labelledby="access-title">
        <span className="landing-badge">
          <Icon name={issue === 'unavailable' ? 'refresh' : 'lock'} width="28" height="28" />
        </span>
        <h1 id="access-title">{title}</h1>
        <p role="status">{issue === 'guest' ? 'Bạn cần đăng nhập để ' + action + '.' : detail}</p>
        {issue === 'unavailable' ? (
          <button type="button" className="landing-btn" onClick={retry}>
            Thử lại
          </button>
        ) : (
          <AccountActions />
        )}
        <Link className="landing-link" href="/">
          Về trang chủ
        </Link>
      </section>
    </PublicPage>
  );
}

export function TrialIntroduction({
  kind,
  registrationEnabled,
}: {
  kind: Trial;
  registrationEnabled: boolean;
}) {
  const member = Boolean(useSession().data);
  const trial = trials[kind];
  return (
    <PublicPage member={member} registrationEnabled={registrationEnabled}>
      <section className="landing-panel landing-access">
        <span className="landing-badge">
          <Icon name={trial.icon} width="28" height="28" />
        </span>
        <h1>{trial.label}</h1>
        <p>{trial.description}</p>
        <p>
          <strong>Tạm dừng.</strong> Hiện chưa thể bắt đầu lượt mới. Bạn có thể quay lại sau hoặc sử
          dụng thư viện học viên.
        </p>
        {member ? (
          <Link className="landing-btn" href={trial.memberHref} prefetch={false}>
            {kind === 'flashcards' ? 'Mở thư viện từ vựng' : 'Luyện theo Part'}
          </Link>
        ) : (
          <AccountActions />
        )}
        <Link className="landing-link" href="/">
          Về trang chủ
        </Link>
      </section>
    </PublicPage>
  );
}

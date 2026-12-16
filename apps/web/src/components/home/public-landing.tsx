'use client';

import Image from 'next/image';
import Link from 'next/link';
import { trials } from '../../lib/integration/public-access';
import { StudentAuthLink } from '../auth/student-auth-panel';
import { useSession } from '../integration/shared';
import { Icon } from '../ui/icon';
import { MemberAction, PublicPage, TrialAction } from './public-page';

const benefits = [
  {
    title: 'Thi thử Full Test',
    action: 'thi thử Full Test',
    href: '/exam',
    icon: 'clipboard',
    description: 'Làm đủ 7 Part trong 120 phút, xem lại từng câu và đọc lời giải.',
  },
  {
    title: 'Học ngữ pháp',
    action: 'học ngữ pháp',
    href: '/study/grammar',
    icon: 'book',
    description: 'Ôn kiến thức theo chủ điểm và luyện cách dùng trong ngữ cảnh.',
  },
  {
    title: 'Theo dõi tiến độ',
    action: 'theo dõi tiến độ',
    href: '/analytics',
    icon: 'chart',
    description: 'Xem lịch sử làm bài và nhận biết những kỹ năng cần luyện thêm.',
  },
] as const;

function StudyIllustration() {
  return (
    <div className="landing-art" aria-hidden="true">
      <div className="landing-halo" />
      <svg className="landing-orbit" viewBox="0 0 600 480" fill="none">
        <path
          d="M84 309C-11 99 246 10 410 61C595 119 652 320 483 373"
          stroke="#8fb2fa"
          strokeWidth="2"
          strokeDasharray="6 9"
          strokeLinecap="round"
        />
        <g fill="#ffb525">
          <path d="M92 48q1 19 19 21-17 3-19 21-2-18-19-21 17-2 19-21Z" />
          <path d="M534 224q2 16 17 18-15 3-17 18-3-15-18-18 15-2 18-18Z" />
        </g>
        <circle cx="552" cy="294" r="5" fill="#5d8dff" />
        <circle cx="85" cy="247" r="6" fill="#94b9ff" />
        <circle cx="467" cy="50" r="5" fill="#8cafff" />
      </svg>
      <Image
        priority
        src="/toeic-study.png"
        alt=""
        width={1402}
        height={1122}
        sizes="(max-width: 800px) 90vw, (max-width: 1260px) 44vw, 525px"
      />
      <span className="landing-float landing-letter">Aa</span>
      <span className="landing-float landing-audio">
        <Icon name="headphones" width="26" height="26" />
        <svg
          width="65"
          height="32"
          viewBox="0 0 65 32"
          fill="none"
          stroke="currentColor"
          strokeWidth="3"
          strokeLinecap="round"
        >
          <path d="M2 12v8m6-11v14m6-19v24m6-20v16m6-12v8m6-13v18m6-23v28m6-22v16m6-13v10m6-15v20m6-15v10" />
        </svg>
      </span>
    </div>
  );
}

export function PublicLanding({
  registrationEnabled,
  initialAuth,
}: {
  registrationEnabled: boolean;
  initialAuth?: 'login' | 'register';
}) {
  const member = Boolean(useSession().data);
  const paused = Object.values(trials).filter((trial) => !trial.enabled);
  return (
    <PublicPage member={member} registrationEnabled={registrationEnabled} initialAuth={initialAuth}>
      <section className="landing-hero">
        <div className="landing-wrap landing-intro">
          <div>
            <div className="landing-eyebrow">
              <Icon name="sparkles" />
              {member ? 'TOEIC Listening & Reading' : 'Luyện thi TOEIC miễn phí'}
            </div>
            <h1>
              Học từng bước.
              <br />
              <span>
                Tự tin thi{' '}
                <b>
                  TOEIC.
                  <svg viewBox="0 0 220 20" aria-hidden="true" preserveAspectRatio="none">
                    <path
                      d="M4 16Q91 -6 216 10Q94 4 4 16"
                      fill="#FFBD38"
                      stroke="#FFBD38"
                      strokeWidth="5"
                      strokeLinejoin="round"
                    />
                  </svg>
                </b>
              </span>
            </h1>
            <p>
              {member
                ? 'Tiếp tục học từ vựng qua flashcard hoặc chọn một Part để luyện kỹ năng nghe và đọc.'
                : 'Học 20 từ qua flashcard rồi làm quiz với chính 20 từ đó. Hoặc thi thử một Part để xem số câu đúng, sai, bỏ trống và tỷ lệ đúng.'}
            </p>
            <div className="landing-actions">
              <TrialAction kind="flashcards" member={member} />
              <TrialAction kind="part" member={member} />
            </div>
            {member ? (
              <Link href="/dashboard" className="landing-link" prefetch={false}>
                Vào không gian học tập <Icon name="arrow" />
              </Link>
            ) : (
              <div className="landing-note">
                <Icon name="info" width="17" height="17" />
                <span>
                  Không cần đăng nhập · Kết quả chỉ lưu trong phiên
                  {paused.length === 1 && (
                    <strong className="block">{paused[0].label} đang tạm dừng.</strong>
                  )}
                  {paused.length === 2 && (
                    <strong className="block">Cả hai tính năng dùng thử đang tạm dừng.</strong>
                  )}
                </span>
              </div>
            )}
          </div>
          <StudyIllustration />
        </div>
      </section>
      <section className="landing-wrap landing-members" id="thanh-vien">
        <div className="landing-heading">
          <div>
            <h2>{member ? 'Không gian học tập của bạn' : 'Học nhiều hơn với tài khoản'}</h2>
            <p>
              {member
                ? 'Chọn nội dung bạn muốn luyện tập hôm nay.'
                : 'Đăng nhập để sử dụng các tính năng dành cho thành viên.'}
            </p>
          </div>
          {!member && registrationEnabled && (
            <StudentAuthLink className="landing-link" href="/register">
              Tạo tài khoản miễn phí <Icon name="arrow" />
            </StudentAuthLink>
          )}
        </div>
        <div className="landing-grid">
          {benefits.map(({ title, action, href, icon, description }) => (
            <MemberAction
              key={href}
              className="landing-panel landing-benefit"
              member={member}
              action={action}
              href={href}
            >
              <span className="landing-badge">
                <Icon name={icon} width="26" height="26" />
              </span>
              {member ? (
                <Icon name="arrow" />
              ) : (
                <span className="landing-lock">
                  <Icon name="lock" width="15" height="15" />
                  Cần đăng nhập
                </span>
              )}
              <strong>{title}</strong>
              <span>{description}</span>
            </MemberAction>
          ))}
        </div>
      </section>
    </PublicPage>
  );
}

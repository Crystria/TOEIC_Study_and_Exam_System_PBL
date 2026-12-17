import Link from 'next/link';
import type { GuestPartResult } from '../../lib/integration/guest-part';
import { StudentAuthLink } from '../auth/student-auth-panel';
import { Icon } from '../ui/icon';

const percent = new Intl.NumberFormat('vi-VN', { style: 'percent', maximumFractionDigits: 1 });

export function PartResult({
  member,
  outcome,
  onRestart,
}: {
  member: boolean;
  outcome?: { title: string; part: number; result: GuestPartResult };
  onRestart: () => void;
}) {
  return (
    <>
      <div className="landing-panel part-result">
        <span className="landing-badge">
          <Icon name={outcome ? 'trophy' : 'clock'} width="32" height="32" />
        </span>
        {outcome ? (
          <>
            <h1 tabIndex={-1}>Kết quả thi thử</h1>
            <p>
              {outcome.title} · Part {outcome.part}
            </p>
            <div
              className="part-score"
              style={{
                backgroundImage:
                  'conic-gradient(#3262ef ' + outcome.result.accuracy * 100 + '%,var(--soft) 0)',
              }}
            >
              <strong>{percent.format(outcome.result.accuracy)}</strong>
              <small>Tỷ lệ đúng</small>
            </div>
            <div className="part-metrics">
              <div>
                <strong>{outcome.result.correctCount}</strong>Đúng
              </div>
              <div>
                <strong>{outcome.result.wrongCount}</strong>Sai
              </div>
              <div>
                <strong>{outcome.result.unansweredCount}</strong>Bỏ trống
              </div>
            </div>
            <p>Kết quả chỉ có trong lượt này và sẽ không được lưu vào tài khoản.</p>
          </>
        ) : (
          <>
            <h1 tabIndex={-1}>Lượt thi đã kết thúc</h1>
            <p role="alert">Lượt thử không còn khả dụng. Hãy bắt đầu lượt mới.</p>
          </>
        )}
        <div className="landing-actions">
          <button type="button" className="landing-btn" onClick={onRestart}>
            <Icon name="refresh" />
            Thi lượt mới
          </button>
          <Link href="/" className="landing-btn landing-outline">
            <Icon name="home" />
            Về trang chủ
          </Link>
        </div>
      </div>
      {member ? (
        <Link href="/practice" prefetch={false} className="landing-link">
          Luyện thi trong tài khoản của tôi
          <Icon name="arrow" />
        </Link>
      ) : (
        <StudentAuthLink href="/login" className="landing-link">
          Đăng nhập để lưu tiến độ từ lượt sau
          <Icon name="arrow" />
        </StudentAuthLink>
      )}
    </>
  );
}

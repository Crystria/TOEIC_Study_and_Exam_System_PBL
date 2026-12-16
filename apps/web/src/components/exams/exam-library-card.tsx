import Link from 'next/link';
import { Icon } from '../ui/icon';

interface LibraryTest {
  id: string;
  title: string;
  type: string;
  questionCount: number;
  durationSeconds: number;
}

export function ExamLibraryCard({ test, practice }: { test: LibraryTest; practice: boolean }) {
  const number = test.title.match(/\btest\s*(\d{1,3})\b/i)?.[1];
  return (
    <Link
      href={`/exam/${encodeURIComponent(test.id)}${practice || test.type === 'PART' ? '?entry=practice' : ''}`}
      className="api-card api-exam-card"
      aria-label={`Mở đề thi: ${test.title}`}
    >
      <span className="member-exam-cover" aria-hidden="true">
        <b>TEST</b>
        {number?.padStart(2, '0') ?? <Icon name="clipboard" />}
      </span>
      <div>
        <h2>{test.title}</h2>
        <p>
          {test.type === 'PART' ? 'Luyện theo Part' : 'Full Test'} · {test.questionCount} câu{' '}
          {test.type === 'FULL' && '· ' + test.durationSeconds / 60 + ' phút'}
        </p>
      </div>
      <Icon name="arrow" />
    </Link>
  );
}

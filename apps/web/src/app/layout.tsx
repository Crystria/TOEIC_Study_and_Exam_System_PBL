import type { Metadata } from 'next';
import { Suspense } from 'react';
import { ApiStudentApplication } from '@/components/integration/student-application';
import { examWritesEnabled } from '@/lib/integration/exam-access';
import { studentRegistrationEnabled } from '@/lib/integration/registration-access';
import { sidebarInitializationScript } from '@/lib/sidebar';
import { themeInitializationScript } from '@/lib/theme';

import { StudentShell } from '@/components/layout/student-shell';
import { ExamSessionProvider } from '@/components/exams/exam-session-provider';
import { ExamHistoryProvider } from '@/components/exams/exam-history-provider';

import './globals.css';
import '@/styles/student.css';
import '@/styles/exams.css';
import '@/styles/exam-player.css';
import '@/styles/exam-results.css';
import '@/styles/integration.css';
import '@/styles/exam-taking.css';
import '@/styles/attempt-result.css';
import '@/styles/attempt-review-dialog.css';
import '@/styles/vocabulary.css';
import '@/styles/numbered-pagination.css';
import '@/styles/theme.css';
import '@/styles/member-exam.css';
import '@/styles/member-grammar.css';
import '@/styles/member-dashboard.css';
import '@/styles/member-profile.css';
import '@/styles/theme-toggle.css';
import '@/styles/sidebar-toggle.css';

export const metadata: Metadata = {
  title: {
    default: 'TOEIC Master — Học và ôn luyện TOEIC',
    template: '%s | TOEIC Master',
  },
  description:
    'Học từ vựng, luyện ngữ pháp và ôn thi TOEIC Listening & Reading theo mục tiêu cá nhân.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="vi" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitializationScript }} />
        <script dangerouslySetInnerHTML={{ __html: sidebarInitializationScript }} />
      </head>
      <body>
        {process.env.NEXT_PUBLIC_DATA_MODE === 'api' ? (
          <Suspense fallback={<p role="status">Đang tải giao diện…</p>}>
            <ApiStudentApplication
              writes={process.env.FRONTEND_TEST_WRITES === 'enabled'}
              registrationEnabled={studentRegistrationEnabled()}
              examWrites={examWritesEnabled(
                process.env.FRONTEND_API_ENV,
                process.env.FRONTEND_EXAM_WRITES,
              )}
            >
              {children}
            </ApiStudentApplication>
          </Suspense>
        ) : (
          <ExamHistoryProvider>
            <ExamSessionProvider>
              <StudentShell>{children}</StudentShell>
            </ExamSessionProvider>
          </ExamHistoryProvider>
        )}
      </body>
    </html>
  );
}

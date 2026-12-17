import { GatewayError } from './client';

export function trialAccess(mode: string | undefined) {
  const enabled = mode === undefined || mode === 'on';
  return { enabled, continuing: enabled || mode === 'drain' };
}

export const trials = {
  flashcards: {
    ...trialAccess(process.env.NEXT_PUBLIC_GUEST_LEARNING_MODE),
    href: '/guest/flashcards',
    memberHref: '/study/vocabulary',
    label: 'Học thử 20 từ',
    nav: 'Flashcard',
    icon: 'layers',
    description:
      'Chọn một chủ đề và học 20 từ khác nhau. Khi xem đủ 20 thẻ, bạn sẽ làm quiz gồm 20 câu về chính những từ vừa học.',
  },
  part: {
    ...trialAccess(process.env.NEXT_PUBLIC_GUEST_EXAM_MODE),
    href: '/guest/part',
    memberHref: '/practice',
    label: 'Thi thử một Part',
    nav: 'Thi thử',
    icon: 'clipboard',
    description:
      'Chọn đề và một Part Listening hoặc Reading. Sau khi nộp, bạn sẽ thấy số câu đúng, sai, bỏ trống và tỷ lệ đúng.',
  },
} as const;
export type Trial = keyof typeof trials;

const publicPaths = new Set([
  '/',
  '/login',
  '/register',
  '/forgot-password',
  '/reset-password',
  trials.flashcards.href,
  trials.part.href,
]);

// Email activation has its own public renderer in ApiStudentApplication.
export function rendersPublicPage(pathname: string) {
  return publicPaths.has(pathname);
}

export function memberAction(path: string, query: Pick<URLSearchParams, 'has' | 'get'>) {
  if (path.startsWith('/study/vocabulary')) {
    if (query.has('flashcardSession') || query.has('session')) return 'tiếp tục phiên học';
    if (query.get('library') === 'personal') return 'mở thư viện từ vựng cá nhân';
    if (query.get('review') === 'today') return 'ôn tập theo lịch';
    if (query.has('favorites') || query.get('view') === 'favorites') return 'xem mục yêu thích';
    return 'mở thư viện từ vựng';
  }
  if (path.startsWith('/study/grammar'))
    return query.get('library') === 'personal' ? 'mở thư viện ngữ pháp cá nhân' : 'học ngữ pháp';
  if (path.endsWith('/review')) return 'xem lại bài thi và lời giải';
  if (path.startsWith('/history')) return 'xem lịch sử thi';
  if (path.endsWith('/result')) return 'xem kết quả bài thi';
  if (path.endsWith('/take')) return 'làm bài thi của bạn';
  if (path === '/practice' || (path.startsWith('/exam/') && query.get('entry') === 'practice'))
    return 'luyện thi theo nhiều Part';
  if (path === '/exam' || path.startsWith('/exam/')) return 'thi thử Full Test';
  switch (path) {
    case '/dashboard':
      return 'vào không gian học tập';
    case '/analytics':
      return 'theo dõi tiến độ';
    case '/profile':
      return 'xem hồ sơ cá nhân';
    case '/settings':
      return 'truy cập trang cài đặt';
    case '/ai-chat':
      return 'truy cập trang trợ lý học tập';
    default:
      return 'truy cập trang này';
  }
}

export type SessionIssue = 'guest' | 'expired' | 'inactive' | 'forbidden' | 'unavailable';

export function sessionIssue(error: unknown): SessionIssue {
  if (!(error instanceof GatewayError)) return 'unavailable';
  const body = error.details as { code?: string; details?: { code?: string } } | undefined;
  const code = body?.details?.code ?? body?.code;
  if (error.status === 401) return code === 'SESSION_REQUIRED' ? 'guest' : 'expired';
  if (error.status === 403) return code === 'ACCOUNT_NOT_ACTIVE' ? 'inactive' : 'forbidden';
  return 'unavailable';
}

import { guestOperationAllowed } from '@toeic/common';

// Every D02 operation must be reviewed separately when its handler is ready.
const operations = {
  'GET learning/topics': 'read',
  'POST learning/start': 'start',
  'POST learning/quiz': 'answer',
  'POST learning/submit': 'answer',
  'GET exam/tests': 'read',
  'GET exam/parts': 'read',
  'POST exam/start': 'start',
  'POST exam/draft': 'draft',
  'POST exam/submit': 'answer',
} as const;

type GuestOperation = keyof typeof operations;
export const releasedGuestOperations: ReadonlySet<GuestOperation> = new Set([
  'GET learning/topics',
  'POST learning/start',
  'POST learning/quiz',
  'POST learning/submit',
  'GET exam/tests',
  'GET exam/parts',
  'POST exam/start',
  'POST exam/draft',
  'POST exam/submit',
]);

// Capacity and sustained refill per minute, shared by all browsers behind one IP.
const perMinute = { read: 120, start: 30, draft: 300, answer: 60 };
const prefix = '/api/v1/guest/';

export function guestRoute(method: string | undefined, path: string) {
  // Keep the original spelling. A trailing slash, encoded alias or a nested
  // path must never turn an unreviewed route into a public operation.
  if (!method || !path.startsWith(prefix)) return;
  const pathname = path.split('?', 1)[0];
  const key = `${method} ${pathname.slice(prefix.length)}` as GuestOperation;
  if (!Object.hasOwn(operations, key) || !releasedGuestOperations.has(key)) return;
  const flow = pathname.startsWith(prefix + 'learning/') ? 'learning' : 'exam';
  if (!guestOperationAllowed(flow, pathname.slice(prefix.length + flow.length + 1))) return;
  const tier = operations[key];
  const capacity = perMinute[tier];
  return {
    prefix: pathname,
    upstream: flow === 'learning' ? 'LEARNING_SERVICE_URL' : 'EXAM_SERVICE_URL',
    auth: 'public',
    limit: {
      bucket: 'guest-' + tier,
      scope: 'ip',
      capacity,
      refillPerSecond: capacity / 60,
      failClosed: true,
    },
  } as const;
}

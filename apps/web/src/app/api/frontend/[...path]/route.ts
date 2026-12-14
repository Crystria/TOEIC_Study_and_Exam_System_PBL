import { handleBridge } from '../../../../lib/integration/bridge';
import { examWritesEnabled } from '../../../../lib/integration/exam-access';
import { studentRegistrationEnabled } from '../../../../lib/integration/registration-access';
import { trials } from '../../../../lib/integration/public-access';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
function handler(request: Request, context: { params: { path: string[] } }) {
  const operation = context.params.path.join('/');
  return handleBridge(request, context.params.path, {
    app: 'web',
    enabled: process.env.NEXT_PUBLIC_DATA_MODE === 'api',
    environment: process.env.FRONTEND_API_ENV,
    gatewayUrl: process.env.FRONTEND_GATEWAY_URL,
    writesEnabled: process.env.FRONTEND_TEST_WRITES === 'enabled',
    registrationEnabled: studentRegistrationEnabled(),
    guestFlashcardsEnabled:
      operation === 'guest/learning/quiz' || operation === 'guest/learning/submit'
        ? trials.flashcards.continuing
        : trials.flashcards.enabled,
    guestPartEnabled:
      operation === 'guest/exam/draft' || operation === 'guest/exam/submit'
        ? trials.part.continuing
        : trials.part.enabled,
    examWritesEnabled: examWritesEnabled(
      process.env.FRONTEND_API_ENV,
      process.env.FRONTEND_EXAM_WRITES,
    ),
  });
}
export { handler as GET, handler as POST, handler as PATCH, handler as PUT, handler as DELETE };

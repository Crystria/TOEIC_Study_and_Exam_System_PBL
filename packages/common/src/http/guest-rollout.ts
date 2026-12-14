import { ServiceUnavailableException } from '@nestjs/common';

type GuestFlow = 'learning' | 'exam';

// Unset preserves the two already released local flows. Unknown values fail closed.
// Draining keeps only operations that require an existing browser-bound session.
export function guestOperationAllowed(flow: GuestFlow, operation: string): boolean {
  const mode = flow === 'learning' ? process.env.GUEST_LEARNING_MODE : process.env.GUEST_EXAM_MODE;
  if (mode === undefined || mode === 'on') return true;
  return (
    mode === 'drain' &&
    (operation === 'submit' || operation === (flow === 'learning' ? 'quiz' : 'draft'))
  );
}

export function requireGuestOperation(flow: GuestFlow, operation: string): void {
  if (!guestOperationAllowed(flow, operation)) throw new ServiceUnavailableException();
}

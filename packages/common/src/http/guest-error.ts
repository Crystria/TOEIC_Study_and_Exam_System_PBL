import type { Response } from 'express';

const conflicts = new Set([
  'TOPIC_UNAVAILABLE',
  'PART_UNAVAILABLE',
  'STALE_DRAFT',
  'ALREADY_SUBMITTED',
  'QUIZ_NOT_STARTED',
  'DEADLINE_PASSED',
  'SESSION_CHANGED',
]);

// D02 never exposes exception text, request URLs, user data or arbitrary error codes.
export function sendGuestError(res: Response, status: number, code: unknown): void {
  res.setHeader('Cache-Control', 'no-store');
  const send = (httpStatus: number, safeCode: string, message: string) => {
    res.status(httpStatus).json({ code: safeCode, message });
  };
  if (status >= 500) return send(503, 'DEPENDENCY_UNAVAILABLE', 'Service temporarily unavailable');
  if (status === 401 || status === 403 || status === 404)
    return send(404, 'NOT_FOUND', 'Content or session unavailable');
  if (status === 409)
    return send(
      409,
      typeof code === 'string' && conflicts.has(code) ? code : 'GUEST_CONFLICT',
      'Guest session or content changed',
    );
  if (status === 410) return send(410, 'GUEST_EXPIRED', 'Start a new session');
  if (status === 429) return send(429, 'RATE_LIMITED', 'Too many requests');
  return send(400, 'VALIDATION_ERROR', 'Invalid guest request');
}

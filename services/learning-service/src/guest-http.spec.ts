import { ArgumentsHost, HttpException } from '@nestjs/common';
import { LearningHttpFilter } from './http';

function handle(path: string, status: number, code: string) {
  const res = {
    getHeader: jest.fn(),
    setHeader: jest.fn(),
    status: jest.fn().mockReturnThis(),
    json: jest.fn(),
  };
  const host = {
    switchToHttp: () => ({ getRequest: () => ({ path }), getResponse: () => res }),
  } as unknown as ArgumentsHost;
  const body = { code, message: 'private', currentProgress: { learned: 9 } };
  new LearningHttpFilter().catch(new HttpException(body, status), host);
  return res;
}

it.each([
  [400, 'internal', 'VALIDATION_ERROR'],
  [404, 'internal', 'NOT_FOUND'],
  [409, 'TOPIC_UNAVAILABLE', 'TOPIC_UNAVAILABLE'],
  [409, 'internal', 'GUEST_CONFLICT'],
  [410, 'internal', 'GUEST_EXPIRED'],
  [429, 'internal', 'RATE_LIMITED'],
  [503, 'internal', 'DEPENDENCY_UNAVAILABLE'],
] as const)('returns only safe guest fields for %i %s', (status, code, expected) => {
  const res = handle('/api/v1/guest/learning/start', status, code);
  expect(res.status).toHaveBeenCalledWith(status);
  expect(res.setHeader).toHaveBeenCalledWith('Cache-Control', 'no-store');
  expect(res.json).toHaveBeenCalledWith({ code: expected, message: expect.any(String) });
  expect(JSON.stringify(res.json.mock.calls)).not.toContain('private');
});

it('retains the member envelope outside the guest namespace', () => {
  const path = '/api/v1/learning/vocabulary-topics';
  const res = handle(path, 409, 'PROGRESS_CHANGED');
  expect(res.json).toHaveBeenCalledWith(
    expect.objectContaining({
      statusCode: 409,
      code: 'PROGRESS_CHANGED',
      currentProgress: { learned: 9 },
      path,
    }),
  );
});

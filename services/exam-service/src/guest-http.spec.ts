import { ArgumentsHost, HttpException } from '@nestjs/common';
import { HttpErrorFilter } from './http-error.filter';

function handle(path: string, error: Error) {
  const req = { path, originalUrl: path + '?private', headers: {} };
  const res = { setHeader: jest.fn(), status: jest.fn().mockReturnThis(), json: jest.fn() };
  const host = {
    switchToHttp: () => ({ getRequest: () => req, getResponse: () => res }),
  } as unknown as ArgumentsHost;
  new HttpErrorFilter().catch(error, host);
  return res;
}

it.each(['PART_UNAVAILABLE', 'STALE_DRAFT'])('preserves %s without member details', (code) => {
  const error = new HttpException({ code, message: 'private', details: { private: true } }, 409);
  const res = handle('/api/v1/guest/exam/start', error);
  expect(res.status).toHaveBeenCalledWith(409);
  expect(res.setHeader).toHaveBeenCalledWith('Cache-Control', 'no-store');
  expect(res.json).toHaveBeenCalledWith({ code, message: expect.any(String) });
  expect(JSON.stringify(res.json.mock.calls)).not.toContain('private');
});

it('maps unexpected exceptions to a safe 503 for guests', () => {
  const res = handle('/api/v1/guest/exam/submit', new Error('private'));
  expect(res.status).toHaveBeenCalledWith(503);
  expect(res.json).toHaveBeenCalledWith({
    code: 'DEPENDENCY_UNAVAILABLE',
    message: 'Service temporarily unavailable',
  });
});

it.each(['/api/v1/attempts/example/submit', '/api/v1/guestbook'])(
  'preserves the existing non-guest response on %s',
  (path) => {
    const res = handle(
      path,
      new HttpException({ code: 'STALE_DRAFT', details: { version: 2 } }, 409),
    );
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({
        statusCode: 409,
        code: 'CONFLICT',
        path: path + '?private',
        details: { version: 2 },
      }),
    );
  },
);

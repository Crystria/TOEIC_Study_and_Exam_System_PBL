import {
  BadRequestException,
  Controller,
  Get,
  Header,
  HttpCode,
  NotFoundException,
  Post,
  Req,
} from '@nestjs/common';
import { GuestExamChoice, Public, requireGuestOperation } from '@toeic/common';
import type { Request } from 'express';
import { GuestExamService } from './guest-exam.service';

function check(ok: boolean): asserts ok {
  if (!ok) throw new BadRequestException();
}

function id(input: unknown) {
  check(typeof input === 'string' && input.trim().length > 0 && !input.includes('\0'));
  return input;
}

function fields(value: unknown, ...keys: string[]) {
  check(
    typeof value === 'object' &&
      value !== null &&
      !Array.isArray(value) &&
      Object.keys(value).length === keys.length &&
      keys.every((key) => Object.hasOwn(value, key)),
  );
  return value as Record<string, unknown>;
}

function query(request: Request, ...allowed: string[]) {
  check(
    !request.headers['transfer-encoding'] && Number(request.headers['content-length'] ?? 0) === 0,
  );
  const params = new URL(request.originalUrl, 'http://localhost').searchParams;
  for (const [key, value] of params) {
    check(allowed.includes(key) && params.getAll(key).length === 1);
    if (key === 'page' || key === 'size')
      check(/^[1-9]\d*$/.test(value) && Number.isSafeInteger(Number(value)));
    else id(value);
  }
  return params;
}

function post(request: Request, ...keys: string[]) {
  const secret = request.headers['x-guest-secret'];
  if (typeof secret !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(secret))
    throw new NotFoundException();
  check(!request.originalUrl.includes('?') && !!request.is('application/json'));
  return { secret, body: fields(request.body, ...keys) };
}

function choices(value: unknown): GuestExamChoice[] {
  check(Array.isArray(value) && value.length <= 200);
  const seen = new Set<string>();
  return value.map((entry) => {
    const row = fields(entry, 'questionId', 'selectedOption');
    const questionId = id(row.questionId);
    check(!seen.has(questionId));
    seen.add(questionId);
    const option = row.selectedOption;
    check(option === null || option === 'A' || option === 'B' || option === 'C' || option === 'D');
    return { questionId, selectedOption: option };
  });
}

@Controller('guest/exam')
export class GuestExamController {
  constructor(private readonly exams: GuestExamService) {}

  @Public()
  @Get('tests')
  @Header('Cache-Control', 'no-store')
  tests(@Req() request: Request) {
    requireGuestOperation('exam', 'tests');
    const params = query(request, 'page', 'size', 'keyword');
    const page = Number(params.get('page') ?? 1);
    const size = Number(params.get('size') ?? 20);
    check(size <= 50);
    return this.exams.list(page, size, params.get('keyword') ?? undefined);
  }

  @Public()
  @Get('parts')
  @Header('Cache-Control', 'no-store')
  parts(@Req() request: Request) {
    requireGuestOperation('exam', 'parts');
    return this.exams.parts(id(query(request, 'testId').get('testId')));
  }

  @Public()
  @Post('start')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  start(@Req() request: Request) {
    requireGuestOperation('exam', 'start');
    const { secret, body } = post(request, 'testId', 'part', 'durationSeconds');
    const { part, durationSeconds } = body;
    check(typeof part === 'number' && typeof durationSeconds === 'number');
    return this.exams.start(secret, id(body.testId), part, durationSeconds);
  }

  @Public()
  @Post('draft')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  draft(@Req() request: Request) {
    requireGuestOperation('exam', 'draft');
    const { secret, body } = post(request, 'sessionId', 'version', 'answers');
    const { version } = body;
    check(typeof version === 'number' && Number.isSafeInteger(version) && version > 0);
    return this.exams.draft(
      { secret, sessionId: id(body.sessionId) },
      version,
      choices(body.answers),
    );
  }

  @Public()
  @Post('submit')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  submit(@Req() request: Request) {
    requireGuestOperation('exam', 'submit');
    const { secret, body } = post(request, 'sessionId', 'answers');
    return this.exams.submit({ secret, sessionId: id(body.sessionId) }, choices(body.answers));
  }
}

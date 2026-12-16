import { Controller, Get, Header, HttpCode, Post, Req } from '@nestjs/common';
import { Public, requireGuestOperation } from '@toeic/common';
import type { Request } from 'express';
import { fail } from '../../core';
import { CARD_COUNT, GuestLearningService } from './guest-learning.service';

function check(ok: boolean): asserts ok {
  if (!ok) fail(400, 'VALIDATION_ERROR');
}

function id(value: unknown): string {
  check(typeof value === 'string' && value.trim().length > 0 && !value.includes('\0'));
  return value;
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

function post(request: Request, ...keys: string[]) {
  const secret = request.headers['x-guest-secret'];
  if (typeof secret !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(secret)) fail(404, 'NOT_FOUND');
  check(!request.originalUrl.includes('?') && !!request.is('application/json'));
  return { secret, body: fields(request.body, ...keys) };
}

@Controller('guest/learning')
export class GuestLearningController {
  constructor(private readonly learning: GuestLearningService) {}

  @Public()
  @Get('topics')
  @Header('Cache-Control', 'no-store')
  topics(@Req() request: Request) {
    requireGuestOperation('learning', 'topics');
    check(
      !request.headers['transfer-encoding'] && Number(request.headers['content-length'] ?? 0) === 0,
    );
    // Inspect the raw keys before Express can coerce or collapse query parameters.
    const query = new URL(request.originalUrl, 'http://localhost').searchParams;
    for (const [key, value] of query) {
      check(
        (key === 'page' || key === 'size') &&
          query.getAll(key).length === 1 &&
          /^[1-9]\d*$/.test(value) &&
          Number.isSafeInteger(Number(value)),
      );
    }
    const page = Number(query.get('page') ?? 1);
    const size = Number(query.get('size') ?? 20);
    check(size <= 50);
    return this.learning.topics(page, size);
  }

  @Public()
  @Post('start')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  start(@Req() request: Request) {
    requireGuestOperation('learning', 'start');
    const { secret, body } = post(request, 'topicId');
    return this.learning.start(secret, id(body.topicId));
  }

  @Public()
  @Post('quiz')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  quiz(@Req() request: Request) {
    requireGuestOperation('learning', 'quiz');
    const { secret, body } = post(request, 'sessionId', 'vocabularyIds');
    const ids = body.vocabularyIds;
    check(Array.isArray(ids) && ids.length === CARD_COUNT && new Set(ids).size === CARD_COUNT);
    return this.learning.quiz({ secret, sessionId: id(body.sessionId) }, ids.map(id));
  }

  @Public()
  @Post('submit')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  submit(@Req() request: Request) {
    requireGuestOperation('learning', 'submit');
    const { secret, body } = post(request, 'sessionId', 'answers');
    check(Array.isArray(body.answers) && body.answers.length === CARD_COUNT);
    const answers = body.answers.map((answer) => {
      const { questionId, selectedOption } = fields(answer, 'questionId', 'selectedOption');
      check(typeof selectedOption === 'string' && /^[ABCD]$/.test(selectedOption));
      return { questionId: id(questionId), selectedOption };
    });
    check(new Set(answers.map((a) => a.questionId)).size === CARD_COUNT);
    return this.learning.submit({ secret, sessionId: id(body.sessionId) }, answers);
  }
}

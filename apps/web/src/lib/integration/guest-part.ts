import { gateway } from './client';
import { ContractError } from './contracts';
import {
  parseGuestExam,
  parseGuestTests,
  parseGuestParts,
  type parseGuestExamResult,
} from './guest-contracts';
import { query } from './query';

export type GuestTest = ReturnType<typeof parseGuestTests>['items'][number];
export type TestPart = ReturnType<typeof parseGuestParts>['parts'][number];
export type GuestExam = ReturnType<typeof parseGuestExam>;
export type GuestPartResult = ReturnType<typeof parseGuestExamResult>;

export const partMinutes = { min: 5, max: 180, initial: 30 } as const;

export const guestPart = {
  async tests(page: number, keyword: string, signal: AbortSignal) {
    const params = new URLSearchParams({ page: String(page), size: '4', keyword });
    const data = await gateway('guest/exam/tests?' + query('tests', params), { signal });
    return parseGuestTests(data);
  },

  async parts(testId: string, signal: AbortSignal) {
    const params = new URLSearchParams({ testId });
    const data = await gateway('guest/exam/parts?' + params, { signal });
    const result = parseGuestParts(data);
    if (result.testId !== testId) throw new ContractError('guest.parts.testId');
    return result.parts.sort((a, b) => a.part - b.part);
  },

  async start(testId: string, choice: TestPart, minutes: number) {
    const { part, available } = choice;
    if (!available || !Number.isInteger(part) || part < 1 || part > 7)
      throw new ContractError('guest.part');
    if (!Number.isInteger(minutes) || minutes < partMinutes.min || minutes > partMinutes.max)
      throw new ContractError('guest.duration');
    const data = await gateway('guest/exam/start', {
      method: 'POST',
      body: { testId, part, durationSeconds: minutes * 60 },
    });
    return parseGuestExam(data, part);
  },
};

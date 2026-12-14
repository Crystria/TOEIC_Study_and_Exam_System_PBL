import { buildListeningAudioTracks } from '../exams/listening-audio';
import { formatPassageBlanks } from '../exams/passage';
import { remainingTime } from './attempt-contract';
import { gateway, GatewayError } from './client';
import { ContractError } from './contracts';
import { parseGuestDraft, type parseGuestExam, parseGuestExamResult } from './guest-contracts';

export type GuestExam = ReturnType<typeof parseGuestExam>;
export type GuestExamResult = ReturnType<typeof parseGuestExamResult>;
export type PartOption = GuestExam['questions'][number]['options'][number]['optionCode'];
export type Selections = ReadonlyMap<string, PartOption>;

export function toggleChoice(previous: Selections, questionId: string, code: PartOption) {
  const next = new Map(previous);
  if (next.get(questionId) === code) next.delete(questionId);
  else next.set(questionId, code);
  return next;
}

// Only the public fields required for rendering. Neither member attempts nor
// account-backed drafts are involved in a guest practice session.
export function partContent(exam: GuestExam) {
  const questions = [...exam.questions].sort((a, b) => a.orderNo - b.orderNo);
  const groups = exam.groups.map((group) => {
    let passage = group.passageText;
    if (exam.part === 6 && passage) {
      const numbers = new Map<number, number>();
      for (const q of questions)
        if (q.groupId === group.groupId && q.positionInGroup)
          numbers.set(q.positionInGroup, q.orderNo);
      passage = formatPassageBlanks(passage, group.instruction, numbers);
    }
    return {
      id: group.groupId,
      instruction: group.instruction,
      passage,
      audioUrl: group.audioUrl,
      assets: [...group.assets]
        .sort((a, b) => a.orderNo - b.orderNo)
        .map((asset) => ({
          id: group.groupId + '-' + asset.orderNo,
          kind: asset.kind,
          content: asset.content,
          url: asset.publicUrl,
        })),
    };
  });
  const tracks = buildListeningAudioTracks(
    questions.map((q) => ({
      id: q.questionId,
      part: exam.part,
      orderNo: q.orderNo,
      groupId: q.groupId,
      audioUrl: q.audioUrl,
    })),
    groups,
  );
  return { questions, groups, tracks };
}

function answers(choices: Selections) {
  // A draft is a full replacement. Omitting a cleared choice removes it.
  return Array.from(choices, ([questionId, selectedOption]) => ({ questionId, selectedOption }));
}

export function expiredPart(error: unknown) {
  return error instanceof GatewayError && [401, 404, 410].includes(error.status);
}

export function draftClosed(error: unknown) {
  if (!(error instanceof GatewayError) || error.status !== 409) return false;
  const code = (error.details as { code?: string } | undefined)?.code;
  return code === 'DEADLINE_PASSED' || code === 'ALREADY_SUBMITTED';
}

export function partError(error: unknown) {
  return error instanceof GatewayError
    ? error.message
    : 'Chưa nhận được dữ liệu hợp lệ. Hãy thử lại.';
}

export function createPartSession(exam: GuestExam, now = () => performance.now()) {
  const received = now();
  const duration = Math.ceil((Date.parse(exam.deadlineAt) - Date.parse(exam.serverTime)) / 1000);
  const remaining = () => remainingTime(duration, now() - received);
  const { sessionId } = exam;
  let version = 0;
  let saved = { version: 0, answers: answers(new Map()) };
  let submitted: ReturnType<typeof answers> | undefined;
  let sending: Promise<GuestExamResult> | undefined;

  async function draft(choices: Selections) {
    if (submitted || !remaining()) return;
    const snapshot = { version: ++version, answers: answers(choices) };
    const ack = parseGuestDraft(
      await gateway('guest/exam/draft', {
        method: 'POST',
        body: { sessionId, ...snapshot },
      }),
    );
    if (ack.version !== snapshot.version) throw new ContractError('guest.draft.version');
    if (ack.version > saved.version) saved = snapshot;
  }

  function submit(choices: Selections) {
    // Freeze the first payload even on a lost response. After the server
    // deadline Redis grades its own last accepted draft regardless of input.
    submitted ??= remaining() ? answers(choices) : saved.answers;
    sending ??= gateway('guest/exam/submit', {
      method: 'POST',
      body: { sessionId, answers: submitted },
    })
      .then((response) => parseGuestExamResult(response, exam.questions.length))
      .catch((error) => {
        sending = undefined;
        throw error;
      });
    return sending;
  }
  return { remaining, draft, submit };
}

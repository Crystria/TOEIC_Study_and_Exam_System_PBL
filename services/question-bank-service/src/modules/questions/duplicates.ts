import { ConflictException } from '@nestjs/common';
import type { Prisma } from '../../generated/prisma';
import type { CreateGroupDto } from '../groups/group.dto';
import type { CreateQuestionDto } from './dto/create-question.dto';

type Item = Pick<
  CreateQuestionDto,
  'part' | 'type' | 'questionText' | 'transcript' | 'correctOption' | 'options'
>;
const clean = (s?: string | null) => s?.trim().replace(/\s+/g, ' ').toLowerCase() ?? '';
// Narrow the indexed Part first, then compare the entire normalized text and ordered choices.
function fragment(value: string) {
  const word = value.split(' ').reduce((a, b) => (a.length > b.length ? a : b));
  return { contains: word.replace(/[\\%_]/g, '\\$&'), mode: 'insensitive' as const };
}
function choices(q: Item) {
  return JSON.stringify(
    q.options
      .map((o) => [o.optionCode, clean(o.optionText)])
      .sort(([a], [b]) => a.localeCompare(b)),
  );
}
export function sameQuestions(existing: Item[], incoming: Item[]) {
  if (
    existing.length !== incoming.length ||
    !existing.every((q, i) => {
      const other = incoming[i];
      return (
        q.part === other.part &&
        q.type === other.type &&
        clean(q.questionText) === clean(other.questionText) &&
        clean(q.transcript) === clean(other.transcript) &&
        choices(q) === choices(other)
      );
    })
  )
    return false;
  if (existing.some((q, i) => q.correctOption !== incoming[i].correctOption))
    throw new ConflictException(
      'Câu hỏi đã có trong ngân hàng nhưng khác đáp án đúng. Vui lòng kiểm tra lại.',
    );
  return true;
}
export async function existingQuestion(tx: Prisma.TransactionClient, q: CreateQuestionDto) {
  const script = clean(q.transcript),
    stem = clean(q.questionText);
  if (!script && !stem) return;
  const candidates = await tx.question.findMany({
    where: {
      part: q.part,
      type: q.type,
      deletedAt: null,
      groupId: q.groupId ?? null,
      ...(script ? { transcript: fragment(script) } : { questionText: fragment(stem) }),
    },
    include: { options: true },
    orderBy: { createdAt: 'asc' },
  });
  return candidates.find((row) => sameQuestions([row], [q]))?.id;
}
export async function existingGroup(tx: Prisma.TransactionClient, g: CreateGroupDto) {
  const script = clean(g.transcript),
    passage = clean(g.passageText);
  if ((!script && !passage) || g.assets?.length) return;
  const groups = await tx.questionGroup.findMany({
    where: {
      part: g.part,
      type: g.type,
      deletedAt: null,
      assets: { none: { kind: 'TEXT' } },
      ...(script ? { transcript: fragment(script) } : { passageText: fragment(passage) }),
    },
    include: {
      questions: {
        where: { deletedAt: null },
        include: { options: true },
        orderBy: { positionInGroup: 'asc' },
      },
    },
    orderBy: { createdAt: 'asc' },
  });
  const incoming = g.questions
    .map((q, i) => ({ ...q, positionInGroup: q.positionInGroup ?? i + 1 }))
    .sort((a, b) => a.positionInGroup - b.positionInGroup);
  return groups.find(
    (row) =>
      clean(row.transcript) === script &&
      clean(row.passageText) === passage &&
      clean(row.instruction) === clean(g.instruction) &&
      sameQuestions(row.questions, incoming),
  )?.id;
}

import { ConflictException } from '@nestjs/common';
import type { QuestionBundle, QuestionGroup } from '../../grpc/question-bank.client';
import type { TestItem } from '../tests/test-rules';

function requireContent(valid: unknown): asserts valid {
  if (!valid) throw new ConflictException({ code: 'PART_UNAVAILABLE' });
}

function mediaUrl(base: string, key: string) {
  const segments = key.split('/');
  requireContent(
    !key.includes('\\') &&
      !key.includes('\0') &&
      !/^[a-z][a-z0-9+.-]*:/i.test(key) &&
      segments.every((s) => s.trim() && s !== '.' && s !== '..'),
  );
  const url = new URL(base);
  if (
    !['http:', 'https:'].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  )
    throw new Error('Invalid public media base');
  return url.href.replace(/\/$/, '') + '/' + segments.map(encodeURIComponent).join('/');
}

function groupView(group: QuestionGroup, base: string) {
  const assets = group.assets ?? [];
  requireContent(
    assets.length <= 200 && new Set(assets.map((a) => a.order_no)).size === assets.length,
  );
  return {
    groupId: group.group_id,
    instruction: group.instruction || null,
    passageText: group.part >= 6 ? group.passage_text || null : null,
    audioUrl: group.part <= 4 ? mediaUrl(base, group.audio_key) : null,
    assets: [...assets]
      .sort((a, b) => a.order_no - b.order_no)
      .map((asset) => {
        const { kind, order_no: orderNo } = asset;
        requireContent(Number.isSafeInteger(orderNo) && orderNo > 0);
        if (kind === 'TEXT') {
          requireContent(asset.content?.trim());
          return { kind, orderNo, content: asset.content };
        }
        requireContent(kind === 'IMAGE' || kind === 'AUDIO');
        return { kind, orderNo, publicUrl: mediaUrl(base, asset.storage_key) };
      }),
  };
}

// Use only the test's selected IDs, in its order. Never forward RPC objects or
// raw storage keys, even inside assets or options.
export function guestExamView(items: TestItem[], bundle: QuestionBundle, base: string) {
  const byId = new Map(bundle.questions.map((q) => [q.id, q]));
  const byGroup = new Map(bundle.groups.map((g) => [g.group_id, g]));
  requireContent(
    items.length &&
      items.length <= 200 &&
      new Set(items.map((item) => item.orderNo)).size === items.length &&
      byId.size === bundle.questions.length &&
      byGroup.size === bundle.groups.length,
  );
  const usedGroups = new Set<string>();
  const questions = items.map(({ questionId, orderNo }) => {
    const q = byId.get(questionId)!;
    requireContent(questionId.trim() && Number.isSafeInteger(orderNo) && orderNo > 0);
    if (q.group_id) {
      requireContent(
        q.group_id.trim() && Number.isSafeInteger(q.position_in_group) && q.position_in_group > 0,
      );
      usedGroups.add(q.group_id);
    }
    return {
      questionId,
      orderNo,
      questionText: q.question_text || q.stem || '',
      options: q.options.map(({ option_key, content }) => ({
        optionCode: option_key,
        optionText: content,
      })),
      groupId: q.group_id || null,
      positionInGroup: q.group_id ? q.position_in_group : null,
      audioUrl: q.part <= 2 ? mediaUrl(base, q.audio_key) : null,
      imageUrl: q.image_key ? mediaUrl(base, q.image_key) : null,
    };
  });
  return { questions, groups: Array.from(usedGroups, (id) => groupView(byGroup.get(id)!, base)) };
}

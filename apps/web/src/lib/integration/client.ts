import { ContractError } from './contracts';

export const inactiveAccountMessage =
  'Tài khoản chưa hoạt động hoặc đã bị khóa. Vui lòng kiểm tra với quản trị viên.';

function guestFailure(path: string, status: number, code: unknown) {
  if (code === 'GUEST_DISABLED') return 'Tính năng dùng thử này đang tạm dừng.';
  if (status === 429) return 'Bạn thao tác quá nhanh. Vui lòng chờ rồi thử lại.';
  if (status >= 500) return 'Dịch vụ dùng thử tạm thời gián đoạn. Vui lòng thử lại sau.';
  if (status === 401 || status === 410 || (status === 404 && /\/(quiz|draft|submit)$/.test(path)))
    return 'Lượt thử không còn khả dụng. Hãy bắt đầu lượt mới.';
  if (status === 404) return 'Nội dung không còn khả dụng. Hãy chọn lại.';
  if (status === 409 && code === 'PART_UNAVAILABLE')
    return 'Part này không còn khả dụng. Hãy chọn Part khác.';
  if (status === 409 && code === 'TOPIC_UNAVAILABLE')
    return 'Chủ đề này hiện chưa đủ 20 từ. Hãy chọn chủ đề khác.';
  if (status === 409 && code === 'STALE_DRAFT') return 'Đã có bản nháp mới hơn.';
  if (status === 409 && code === 'DEADLINE_PASSED') return 'Đã hết giờ làm bài.';
  if (status === 409 && code === 'ALREADY_SUBMITTED') return 'Bài đã được nộp.';
  if (status === 409) return 'Dữ liệu lượt thử đã thay đổi. Vui lòng kiểm tra và thử lại.';
  return 'Không thể thực hiện yêu cầu dùng thử. Vui lòng kiểm tra lại.';
}

export class GatewayError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
  }
}
/** These failures can happen after the server has committed a mutation. */
export function mutationOutcomeUnknown(error: unknown): boolean {
  return (
    error instanceof ContractError ||
    (error instanceof GatewayError &&
      (error.status === 0 || error.status === 408 || error.status >= 500))
  );
}
export async function gateway(
  path: string,
  options: {
    method?: string;
    body?: unknown;
    signal?: AbortSignal;
    idempotencyKey?: string;
    timeoutMs?: number;
  } = {},
): Promise<unknown> {
  const controller = new AbortController();
  const cancel = () => controller.abort();
  options.signal?.addEventListener('abort', cancel, { once: true });
  if (options.signal?.aborted) controller.abort();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? 25_000);
  try {
    const response = await fetch(`/api/frontend/${path}`, {
      method: options.method ?? 'GET',
      credentials: 'same-origin',
      cache: 'no-store',
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        ...(options.idempotencyKey ? { 'Idempotency-Key': options.idempotencyKey } : {}),
        ...(options.body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
    });
    const payload: unknown =
      response.status === 204 ? null : await response.json().catch(() => null);
    if (!response.ok) {
      const messages: Record<number, string> = {
        400: 'Dữ liệu chưa hợp lệ. Vui lòng kiểm tra các trường.',
        401: 'Phiên đã hết hạn. Vui lòng đăng nhập lại.',
        403: 'Tài khoản không có quyền hoặc chưa hoạt động.',
        404: 'Không tìm thấy dữ liệu.',
        409: 'Dữ liệu đang được sử dụng hoặc đã thay đổi.',
        429: 'Đã đạt giới hạn yêu cầu. Vui lòng thử lại sau.',
        502: 'Chưa kết nối được Gateway.',
        503: 'Kết nối API local/test chưa được cấu hình.',
        504: 'Server phản hồi quá chậm. Chưa xác nhận thao tác thành công.',
      };
      let code = payload && typeof payload === 'object' && 'code' in payload ? payload.code : null;
      if (
        code === 'GATEWAY_ERROR' &&
        options.method === 'DELETE' &&
        path.startsWith('questions/') &&
        payload &&
        typeof payload === 'object' &&
        'details' in payload &&
        payload.details &&
        typeof payload.details === 'object' &&
        'code' in payload.details
      ) {
        code = payload.details.code;
      }
      if (path.startsWith('guest/'))
        throw new GatewayError(
          response.status,
          guestFailure(path.split('?')[0], response.status, code),
          payload,
        );
      const codeMessages: Record<string, string> = {
        QUESTION_IN_USE:
          'Không thể xóa câu hỏi vì câu này đang thuộc đề đã xuất bản hoặc bản nháp đã lưu. Hãy gỡ câu khỏi các đề đó và lưu thay đổi trước khi xóa.',
        QUESTION_USAGE_UNAVAILABLE:
          'Chưa kiểm tra được câu hỏi có thuộc đề thi nào không. Câu hỏi chưa bị xóa. Vui lòng thử lại.',
        ISOLATED_TEST_WRITES_NOT_ENABLED:
          'Thao tác ghi đang tắt. Chưa thể cập nhật dữ liệu tài khoản.',
        METADATA_RUNTIME_VERIFICATION_REQUIRED:
          'Metadata chưa được kiểm chứng trên Gateway thực tế.',
        CONTRACT_BLOCKED: 'Chức năng chưa có đủ hợp đồng API để thực hiện.',
      };
      const inactive =
        response.status === 403 &&
        payload !== null &&
        typeof payload === 'object' &&
        'code' in payload &&
        payload.code === 'ACCOUNT_NOT_ACTIVE';
      if (
        (response.status === 401 || inactive) &&
        ![
          'auth/session',
          'auth/login',
          'auth/register',
          'auth/forgot-password',
          'auth/reset-password',
          'auth/verify-email',
          'auth/resend-verification',
        ].includes(path) &&
        typeof window !== 'undefined'
      )
        window.dispatchEvent(
          new CustomEvent('toeic-session-expired', {
            detail: inactive ? inactiveAccountMessage : messages[401],
          }),
        );
      throw new GatewayError(
        response.status,
        (typeof code === 'string' && codeMessages[code]) ||
          messages[response.status] ||
          'Server gặp lỗi. Dữ liệu nhập được giữ lại.',
        payload,
      );
    }
    return payload;
  } catch (error) {
    if (error instanceof GatewayError || options.signal?.aborted) throw error;
    throw new GatewayError(
      controller.signal.aborted ? 504 : 0,
      controller.signal.aborted
        ? 'Yêu cầu hết thời gian chờ. Chưa xác nhận thao tác thành công.'
        : 'Mất kết nối. Chưa xác nhận thao tác thành công.',
    );
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener('abort', cancel);
  }
}
export const failureMessage = (error: unknown) =>
  error instanceof Error ? error.message : 'Không thể tải dữ liệu.';

/** Only map known field identifiers, never render arbitrary database/server details. */
export function validationFields(
  error: unknown,
  allowed: readonly string[],
): Record<string, string> {
  if (!(error instanceof GatewayError) || ![400, 409, 422].includes(error.status)) return {};
  const envelope = error.details;
  if (!envelope || typeof envelope !== 'object' || !('details' in envelope)) return {};
  const detail = envelope.details;
  if (!detail || typeof detail !== 'object' || !('message' in detail)) return {};
  const messages =
    typeof detail.message === 'string'
      ? [detail.message]
      : Array.isArray(detail.message)
        ? detail.message
        : [];
  const fields: Record<string, string> = {};
  for (const message of messages) {
    if (typeof message !== 'string') continue;
    for (const field of allowed)
      if (message.toLowerCase().includes(field.toLowerCase()))
        fields[field] = 'Server từ chối giá trị này. Vui lòng kiểm tra lại.';
  }
  return fields;
}

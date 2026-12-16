import { failureMessage, GatewayError } from '../../../../web/src/lib/integration/client';

/** Accept the direct service error and the same error wrapped by the frontend bridge. */
export function topicErrorMessage(error: unknown, assigningWords = false): string {
  if (error instanceof GatewayError && error.details && typeof error.details === 'object') {
    const envelope = error.details;
    const payload =
      'code' in envelope &&
      envelope.code === 'GATEWAY_ERROR' &&
      'details' in envelope &&
      envelope.details !== null &&
      typeof envelope.details === 'object'
        ? envelope.details
        : envelope;
    const code = 'code' in payload ? payload.code : undefined;
    if (code === 'TOPIC_NOT_EMPTY')
      return 'Chủ đề còn từ vựng đang sử dụng. Hãy gỡ hoặc chuyển các từ sang chủ đề khác trước khi xóa chủ đề.';
    if (code === 'VOCABULARY_TOPIC_CHANGED')
      return assigningWords
        ? 'Danh sách chủ đề của một số từ vừa thay đổi. Vui lòng kiểm tra lựa chọn và thử lại.'
        : 'Danh sách chủ đề của từ vựng vừa thay đổi. Vui lòng kiểm tra và thử lại.';
    if (code === 'DUPLICATE_CONTENT')
      return assigningWords
        ? 'Trong các từ đã chọn có từ trùng nhau hoặc trùng với từ trong chủ đề. Hãy kiểm tra lại lựa chọn.'
        : 'Dữ liệu này bị trùng với nội dung đã có. Vui lòng kiểm tra lại thông tin chủ đề.';
    if (code === 'CONTENT_NOT_FOUND' && assigningWords)
      return 'Không tìm thấy chủ đề hoặc một số từ đã chọn. Hãy kiểm tra lại danh sách.';
    if (code === 'CONTENT_ARCHIVED')
      return 'Chủ đề đã được xóa và không thể chỉnh sửa hoặc thêm từ vựng.';
    if (code === 'IDEMPOTENCY_CONFLICT')
      return 'Yêu cầu tạo đã được xử lý với dữ liệu khác. Hãy kiểm tra danh sách chủ đề trước khi tạo lại.';
  }
  return failureMessage(error);
}

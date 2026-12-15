# ADR 0023 — Đồng bộ tiến độ bằng server version và entity revision

- **Ngày quyết định** — 2026-10-31
- **Trạng thái** — Accepted. Backend triển khai từ P4 và bật bằng `SYNC_ENABLED=true`.
- **Tài liệu gốc** — SRS FK-04/UC-03, CSDL user_sync_states và lựa chọn giữ tiến độ server mới hơn khi xung đột.
- **Liên quan** — [ADR 0022](0022-polling-outbox-and-versioned-contracts.md) về truyền nhận sự kiện.

## Chủ sở hữu

Learning sở hữu progress và entity revision. Auth tiếp nhận lệnh, cấp thứ tự và lưu projection đọc. Mỗi service ghi dữ liệu vào DB của mình. Client gửi thao tác theo schema, Learning tự tính EF, interval và điểm quiz. [Mô hình Auth](../../services/auth-service/prisma/schema.prisma) · [Mô hình Learning](../../services/learning-service/prisma/schema.prisma)

`syncVersion` là số thứ tự lệnh được Auth chấp nhận, bắt đầu từ `0`. `resolvedVersion` là mốc cao nhất của chuỗi lệnh liên tiếp đã `APPLIED` hoặc `REJECTED`. `appliedVersion` là version `APPLIED` lớn nhất, có thể thấp hơn `resolvedVersion`. Cursor của thiết bị ghi nhận version đã được cấp cho thiết bị đó. Các version và revision là BIGINT không âm, truyền dưới dạng chuỗi thập phân tối đa `9223372036854775807`. Khi không thể cấp version tiếp theo, Auth trả 503.

## Tiếp nhận lệnh ở Auth

1. `POST /api/v1/sync/users` lấy user từ JWT. Body có `deviceId`, `operationId`, `baseVersion`, `clientOccurredAt` và một operation. Mỗi user có tối đa một operation `PENDING`. Nộp một vocabulary session là một operation nhiều item xử lý nguyên tử. Auth giới hạn JSON body ở 256 KiB. [Sync controller](../../services/auth-service/src/sync/sync.controller.ts) · [Cấu hình HTTP Auth](../../services/auth-service/src/http.ts)
2. Auth chuẩn hóa thao tác theo hợp đồng rồi băm JSON với thứ tự khóa ổn định. Auth và Learning dùng cùng phạm vi `(userId, operationId)`. Auth kiểm tra replay trước version và thời gian. Cùng khóa và hash trả trạng thái hiện tại. Khác hash trả `409 IDEMPOTENCY_CONFLICT`.
3. Auth khóa bản ghi `syncHead`. Nếu `baseVersion` thấp hơn head, trả `200` với `accepted=false`, `status=CONFLICT` và projection hiện có. Nếu lớn hơn head, trả `400 FUTURE_VERSION`. Nếu version khớp nhưng đã có operation đang chờ, trả `200` với `accepted=false`, `status=BUSY`. Auth chỉ cấp version kế tiếp khi version khớp và không có thao tác đang chờ, rồi ghi operation và outbox trong cùng transaction.
4. Auth trả `200` với `accepted=true`, `status=PENDING`, version và các watermark. Projection trong phản hồi có thể trễ so với thao tác online vừa commit tại Learning. Dùng `projectedAt`, revision và kết quả `APPLIED` để hiển thị trạng thái đồng bộ.
5. `GET /api/v1/sync/users/me` trả head, watermark, `pendingOperationId`, trạng thái projection và trang tối đa 50 entity. `GET /api/v1/sync/operations/{operationId}` tra cứu operation theo user đã xác thực và trả 404 nếu không tìm thấy trong phạm vi đó. [Admission và đọc trạng thái](../../services/auth-service/src/sync/sync.service.ts)

## Áp dụng lệnh ở Learning

Backend sync nhận ba loại thao tác của nội dung dùng chung: `REVIEW_FLASHCARD` (quality, vocabularyId, baseEntityRevision), `COMPLETE_LESSON` (lessonId, baseEntityRevision) và `SUBMIT_VOCABULARY_SESSION` (sessionId, năm reviews và năm answers, expected revisions từ snapshot server). Nộp offline dùng vocabulary session đã tạo trên server và còn hạn. API `flashcard-sessions` với số thẻ linh hoạt được mô tả ở [ADR 0024](0024-learning-and-analytics-calculations.md). [Hợp đồng sync](../../packages/common/src/sync/protocol.ts) · [Consumer Learning](../../services/learning-service/src/sync/learning-sync.service.ts)

Learning có inbox và ledger `(user_id, operation_id)` dùng chung cho REST trực tiếp và đồng bộ. Nếu operation đã commit cùng hash, Learning dùng kết quả đã lưu và tạo phản hồi sync khi cần. Hash khác trả `REJECTED` với lý do `IDEMPOTENCY_CONFLICT`. Hash chỉ bao gồm thao tác nghiệp vụ để nhận ra cùng một thao tác đi qua REST hoặc sync.

Trong transaction, Learning khóa theo user, kiểm tra quyền, nội dung và revision, áp dụng thao tác nguyên tử, rồi ghi ledger/inbox và outbox. Mỗi thay đổi tiến độ được commit sẽ tăng revision. Hoàn thành lại một bài đã hoàn thành giữ nguyên `completedAt` và trả tiến độ hiện tại nếu revision hợp lệ. [Tiến độ Learning](../../services/learning-service/src/modules/learning/progress.service.ts)

Thao tác online yêu cầu `operationId` và `baseEntityRevision` hoặc revision từ snapshot phiên. Nếu thao tác online commit trước, Learning từ chối lệnh sync cũ với `ENTITY_REVISION_CONFLICT` và trả snapshot server. Nếu sync commit trước, yêu cầu REST với revision cũ nhận 409. Commit và revision của server xác định thứ tự áp dụng SM-2.

Lỗi nghiệp vụ như hết hạn phiên hoặc xung đột revision ghi kết quả `REJECTED` và sự kiện kết quả. Lỗi hạ tầng rollback để thử lại. Bản tin sai schema vào DLQ. Khi đối soát bản tin đó, dùng bản ghi outbox gốc để xác định operation đang chờ.

## Phản hồi và hội tụ

`LearningSyncResolvedEvent.v2` có user, operation, syncVersion, kết quả `APPLIED` hoặc `REJECTED`, lý do và snapshot progress. Với tiến độ dùng chung thuộc giao thức sync, Learning phát `LearningProgressChangedEvent.v2` khi có thay đổi mới từ REST hoặc sync. Hai sự kiện có thể đến đảo thứ tự.

Auth ghi inbox, cập nhật trạng thái cuối và cập nhật watermark trong một transaction. Snapshot chỉ cập nhật projection khi revision lớn hơn. Cùng revision nhưng khác nội dung được cách ly để đối soát. Hai kết quả cuối cho cùng operation phải có cùng hash.

Watermark đi qua các operation đã có kết quả liên tiếp, gồm cả `REJECTED`. Operation vẫn `PENDING` sau 30 giây được đánh dấu chậm. Auth đối soát với ledger của Learning qua API nội bộ có xác thực service. Nếu chưa tìm thấy kết quả khớp, Auth lên lịch gửi lại bản ghi outbox gốc khi có thể. [Đối soát Auth](../../services/auth-service/src/sync/sync.service.ts) · [API nội bộ Learning](../../services/learning-service/src/sync/internal-learning.controller.ts)

Auth dựng hoặc sửa projection qua API nội bộ Learning có phân trang và revision watermark để kiểm tra tính nhất quán giữa các trang. Việc nhận progress hoặc kết quả chỉ cập nhật projection và trạng thái operation. Client có thể đọc API Learning cho dữ liệu tại thời điểm hiện tại.

## Thời gian hoạt động khi offline

Server đặt `activityAt` cho thao tác online. Với sync, Auth chấp nhận `clientOccurredAt` từ 30 ngày trước đến 5 phút sau `acceptedAt`. Thời điểm trong 5 phút tương lai được đưa về `acceptedAt`. Ngoài khoảng này trả 400. Ngày ôn và streak dùng `activityAt` theo giờ Việt Nam, nên review offline cũ có thể đã đến hạn khi đồng bộ. Server kiểm tra hạn phiên theo thời gian hiện tại của mình.

Thiết kế P0 đặt mốc lưu ledger/idempotency tối thiểu 90 ngày. Các đường xử lý sync hiện giữ bản ghi để replay và đối soát. Revision bằng `0` biểu thị chưa có hàng tiến độ cho nội dung còn tồn tại. [Thông số P0](../../packages/contracts/p0/defaults.json)

## Phạm vi sử dụng ở client và kiểm chứng

Mobile ở chế độ Backend lưu nhật ký thao tác theo user để gửi lại cùng ID qua API Learning trực tiếp khi lỗi mạng. Revision của server vẫn quyết định xung đột. API `/api/v1/sync` là luồng tiếp nhận lệnh riêng ở backend. [Repository Learning trên mobile](../../apps/mobile/lib/features/learning/repositories/learning_repository.dart) · [Nhật ký thao tác](../../apps/mobile/lib/features/learning/repositories/learning_sync_journal.dart)

CI P4 kiểm thử luồng Auth → RabbitMQ → Learning → Auth, gồm idempotency, tranh chấp revision và đối soát. [CI P4](../../.github/workflows/p4-sync.yml) · [Kiểm thử tích hợp sync](../../services/learning-service/src/sync.p4.integration.spec.ts)

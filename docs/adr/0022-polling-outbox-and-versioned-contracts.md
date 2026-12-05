# ADR 0022 — Polling outbox và hợp đồng sự kiện phiên bản hai

- **Ngày quyết định** — 2026-10-31
- **Trạng thái** — Accepted. Polling outbox và hợp đồng V2 đã có trong các luồng RabbitMQ của dự án.
- **Bổ sung** — [ADR 0017](0017-rabbitmq-message-broker.md) và [ADR 0018](0018-event-schema-json.md).

## Quyết định

Với sự kiện nghiệp vụ V2 của Auth, Learning và Exam, ghi thay đổi nghiệp vụ và envelope đầy đủ vào outbox trong cùng transaction. Polling relay phát sự kiện sau khi transaction nghiệp vụ commit. Event ID trùng khóa outbox. Khi gửi lại, giữ nguyên ID, payload, timestamp và phiên bản hợp đồng.

Auth và Learning dùng relay chung, poll mỗi 500 ms và xử lý tối đa 100 hàng mỗi lượt. Relay claim từng hàng bằng `FOR UPDATE SKIP LOCKED` với lease 30 giây, commit claim rồi mới publish. Cập nhật kết quả yêu cầu đúng lease owner. Lease hết hạn cho phép worker khác claim lại, nên consumer phải xử lý trùng lặp. Retry dùng backoff có jitter, từ khoảng 1 giây đến tối đa 60 giây. Relay cảnh báo từ lần thất bại thứ 20 và tiếp tục thử. [Relay chung](../../packages/common/src/outbox/polling-relay.ts) · [Store PostgreSQL](../../packages/common/src/outbox/prisma-outbox-store.ts)

Exam và Question Bank dùng relay riêng, lấy tối đa 50 hàng bằng `FOR UPDATE SKIP LOCKED` và chờ publish trong transaction của relay. Khi số lần gửi thất bại đạt ngưỡng 10, các relay này chuyển bản ghi sang hàng đợi giữ sự kiện lỗi của producer. [Relay Exam](../../services/exam-service/src/modules/outbox/outbox-relay.ts) · [Relay Question Bank](../../services/question-bank-service/src/modules/outbox/outbox-relay.ts)

Publisher dùng confirm channel, durable topic exchange mặc định `toeic.events`, JSON persistent và `messageId=eventId`. Chỉ đánh dấu đã phát sau khi có confirm và bản tin định tuyến thành công. AMQP timestamp tính theo giây. V2 vẫn giữ `occurredAt` ở UTC trong JSON. Kết nối lại đăng ký lại consumer. [Messaging](../../packages/common/src/messaging/messaging.service.ts)

Consumer cập nhật inbox cùng transaction với nghiệp vụ trước khi ack. Lỗi tạm thời chuyển qua hàng đợi retry riêng của consumer với độ trễ 1, 5 và 30 giây. Schema sai hoặc hết retry thì chuyển DLQ. Consumer chỉ ack bản gốc sau khi broker xác nhận bản tin chuyển tiếp. Cùng `eventId` và cùng hash có thể được bỏ qua an toàn. Cùng ID với nội dung khác là lỗi dữ liệu. Revision và idempotency xử lý bản tin đến trùng hoặc đảo thứ tự. [Consumer đồng bộ Learning](../../services/learning-service/src/sync/learning-sync.service.ts) · [Consumer Analytics](../../services/analytics-service/src/modules/analytics/events.consumer.ts)

## Cách ly legacy

Envelope V2 có `version=2`, `eventType` kết thúc bằng `.v2`, `producer`, `occurredAt` theo ISO UTC và `payload`. Correlation ID và causation ID là trường tùy chọn. Các phiên bản dữ liệu tăng dần như `syncVersion` và `entityRevision` được truyền dưới dạng chuỗi thập phân trong miền BIGINT không âm. Khi xóa trường, đổi ngữ nghĩa hoặc thêm trường bắt buộc, tạo phiên bản hợp đồng mới. [Schema V2](../../packages/contracts/events/v2)

Routing key vật lý có hậu tố `.v2`. Analytics nhận sự kiện Full, Part, ôn từ vựng dùng chung và cá nhân, hoàn thành bài ngữ pháp và quiz flashcard qua `analytics-service.v2`. `learning-sync.v2` nhận `user.sync.accepted.v2`. `auth-learning-projection.v2` nhận `learning.sync.resolved.v2` và `learning.progress.changed.v2`. Các consumer invalidation đăng ký `authorization.changed.v2` theo service, mặc định qua `authorization.<service>.v2`. Các consumer cũ giữ routing key phiên bản cũ. [Danh mục sự kiện](../../packages/contracts/p0/events.json) · [Đăng ký invalidation](../../packages/common/src/auth/authorization.module.ts)

`UserSyncAcceptedEvent.v2` biểu thị Auth đã lưu yêu cầu. Kết quả áp dụng hoặc từ chối đến sau qua `LearningSyncResolvedEvent.v2`. [ADR 0023](0023-server-versioned-learning-sync.md)

Khi nâng phiên bản, triển khai schema và queue/consumer mới trước khi chuyển producer theo từng aggregate. Đối soát các sự kiện đã xử lý trước khi dừng consumer cũ. Mỗi thao tác chỉ được tính một lần trong cùng projection. [Schema V2](../../packages/contracts/events/v2) · [ADR 0018](0018-event-schema-json.md)

## Dữ liệu bổ sung và hệ quả

Outbox lưu ID, aggregate ID, loại sự kiện, payload JSON và trạng thái gửi hoặc thử lại. Auth và Learning bổ sung `lease_owner` và `lease_until`. Routing key V2 được suy từ danh mục hợp đồng. Inbox lưu ID, loại sự kiện, hash và thời điểm xử lý. [Ghi outbox](../../packages/common/src/outbox/outbox.ts) · [Xác thực envelope và routing key](../../packages/common/src/messaging/event-validation.ts)

CI P1 có kiểm thử lease PostgreSQL, retry, DLQ và kết nối lại RabbitMQ. CDC thuộc kế hoạch tương lai. Nếu chuyển sang CDC, cần checkpoint và kế hoạch dừng polling trên từng bảng. Thông lượng và độ trễ phải được xác nhận bằng đo tải. [CI P1](../../.github/workflows/p1-infrastructure.yml) · [CI P6](../../.github/workflows/p6-acceptance.yml)

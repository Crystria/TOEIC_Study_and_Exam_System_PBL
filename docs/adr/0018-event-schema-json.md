# ADR 0018 — Hợp đồng sự kiện JSON trên RabbitMQ

- **Trạng thái** — Accepted, đã triển khai.
- **Thay thế** — [ADR 0008 về Avro và Schema Registry](0008-avro-schema-registry.md).
- **Ngày quyết định** — 2026-10-13

## Bối cảnh

Sau khi chọn RabbitMQ, hệ thống dùng JSON để chia sẻ sự kiện giữa các dịch vụ. Auth, Learning, Exam và Analytics cần tiến hóa hợp đồng mà vẫn giữ luồng lập chỉ mục Question Bank hiện hành.

## Quyết định

- Message body là JSON, với `contentType` là `application/json`, `persistent: true` và `messageId` bằng `eventId`. Routing key là chuỗi AMQP ánh xạ từ loại sự kiện, ví dụ `QuestionCreatedEvent` dùng `question.created` và `TestSubmittedEvent.v2` dùng `test.submitted.v2`. [MessagingService](../../packages/common/src/messaging/messaging.service.ts) · [Outbox relay Question Bank](../../services/question-bank-service/src/modules/outbox/outbox-relay.ts) · [Hợp đồng V2](../../packages/contracts/p0/events.json)
- Envelope legacy của Question Bank có `eventId`, `eventType`, `aggregateId`, `occurredAt` theo mili giây Unix và `payload`. Envelope V2 bổ sung `version: 2`, `producer`, dùng `occurredAt` theo ISO UTC và có hậu tố `.v2` ở cả `eventType` lẫn routing key. Queue V2 đăng ký key V2 tương ứng. [ADR 0022](0022-polling-outbox-and-versioned-contracts.md) · [Schema JSON V2](../../packages/contracts/events/v2)
- V2 được kiểm tra schema, ngữ nghĩa và routing key khi publish và khi nhận sự kiện bằng bộ kiểm tra dùng chung. CI chạy kiểm chứng hợp đồng và fixture. Các tệp `.avsc` được giữ làm tham chiếu legacy và được CI kiểm tra cú pháp JSON. [Bộ kiểm tra runtime](../../packages/contracts/p0/runtime.cjs) · [Bộ kiểm chứng hợp đồng](../../packages/contracts/p0/verify.cjs) · [Workflow kiểm tra hợp đồng](../../.github/workflows/contracts-compat.yml)

## Hệ quả

Có thể bổ sung trường tùy chọn khi các consumer hiện hành vẫn đọc được hợp đồng. Thay đổi phá vỡ tương thích cần version, routing key và queue mới, cùng kế hoạch chuyển producer và consumer. Event ID giữ nguyên khi gửi lại. [ADR 0022](0022-polling-outbox-and-versioned-contracts.md)

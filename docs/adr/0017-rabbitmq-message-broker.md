# ADR 0017 — RabbitMQ làm message broker

- **Trạng thái** — Accepted, đã triển khai.
- **Thay thế** — [ADR 0007 về Kafka](0007-apache-kafka-message-broker.md).
- **Ngày quyết định** — 2026-10-13

## Bối cảnh

Dịch vụ cần trao đổi sự kiện bất đồng bộ cho tìm kiếm câu hỏi, phân tích, thay đổi quyền và đồng bộ tiến độ. RabbitMQ đáp ứng việc định tuyến theo nhóm consumer, retry có độ trễ và hàng đợi lỗi ở quy mô đồ án.

## Quyết định

- Dùng RabbitMQ, với image `rabbitmq:3-management` trong Compose và thư viện `amqplib` qua MessagingService của `@toeic/common`. Publisher gửi JSON bền vững vào topic exchange `toeic.events` theo routing key như `question.created` hoặc `test.submitted.v2`. Confirm channel và mandatory publish giúp relay nhận biết khi broker từ chối hoặc sự kiện không khớp queue. [Cấu hình Compose](../../docker-compose.yml) · [MessagingService](../../packages/common/src/messaging/messaging.service.ts) · [ADR 0018](0018-event-schema-json.md)
- Ghi sự kiện cùng giao dịch với nghiệp vụ và phát bằng polling outbox relay. Question Bank Search dùng queue `question-bank-search` cho sự kiện legacy. Analytics, đồng bộ Learning và cập nhật quyền sử dụng các queue V2 riêng. [ADR 0022 về outbox và V2](0022-polling-outbox-and-versioned-contracts.md) · [SearchIndexer](../../services/question-bank-service/src/modules/search/search-indexer.ts) · [Consumer Analytics](../../services/analytics-service/src/modules/analytics/events.consumer.ts)
- Consumer xác nhận sau khi handler hoàn tất. Lỗi xử lý chạy lại trên queue retry của chính nhóm sau 1, 5 và 30 giây, sau đó chuyển sang hàng đợi lỗi. V2 chuyển thẳng sự kiện sai schema hoặc routing key vào DLQ của nhóm. Với queue legacy, lỗi hết lượt retry đi qua dead-letter exchange dùng chung. [MessagingService](../../packages/common/src/messaging/messaging.service.ts)

## Hệ quả

Consumer có thể nhận lại sự kiện và nhận sai thứ tự khi có retry hoặc nhiều worker. Analytics và Learning dùng inbox để xử lý lặp. Search cập nhật từ bản ghi hiện hành và phiên bản của tài liệu chỉ mục. Việc điều tra và phục hồi dựa vào outbox, DLQ hoặc dựng lại dữ liệu dẫn xuất từ DB. [Consumer Analytics](../../services/analytics-service/src/modules/analytics/events.consumer.ts) · [Consumer Learning Sync](../../services/learning-service/src/sync/learning-sync.service.ts) · [ADR 0016](0016-search-strategy.md)

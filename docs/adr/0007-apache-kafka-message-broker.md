# ADR 0007 — Apache Kafka làm message broker

- **Trạng thái** — Superseded theo [ADR 0017 về RabbitMQ](0017-rabbitmq-message-broker.md).
- **Tài liệu gốc** — [Thiết kế hệ thống](../Thi%E1%BA%BFt%20k%E1%BA%BF%20h%E1%BB%87%20th%E1%BB%91ng.docx).

## Bối cảnh

Hệ thống cần gửi sự kiện bất đồng bộ để các dịch vụ cập nhật dữ liệu phân tích và chỉ mục tìm kiếm sau khi giao dịch nghiệp vụ hoàn tất.

## Quyết định ban đầu

Thiết kế ban đầu chọn Apache Kafka được quản lý, kết hợp Transactional Outbox và Change Data Capture (CDC). Kafka cung cấp cơ chế đọc lại theo offset, consumer group và thứ tự trong từng partition. Consumer vẫn phải xử lý được giao nhận lặp.

## Quyết định thay thế

RabbitMQ phù hợp với lưu lượng và cách vận hành của đồ án. Các relay hiện hành đọc outbox theo chu kỳ và gửi sự kiện tới RabbitMQ. Luồng publish, retry và dead-letter được mô tả tại [ADR 0017](0017-rabbitmq-message-broker.md) và [ADR 0022](0022-polling-outbox-and-versioned-contracts.md). [Cấu hình Compose](../../docker-compose.yml)

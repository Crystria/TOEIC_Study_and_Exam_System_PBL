# ADR 0008 — Avro và Schema Registry cho sự kiện

- **Trạng thái** — Superseded theo [ADR 0018 về JSON](0018-event-schema-json.md).
- **Tài liệu gốc** — [Thiết kế hệ thống](../Thi%E1%BA%BFt%20k%E1%BA%BF%20h%E1%BB%87%20th%E1%BB%91ng.docx).

## Bối cảnh

Đổi tên trường, đổi kiểu dữ liệu hoặc thêm trường bắt buộc có thể làm consumer hiện hành đọc sai sự kiện do một phiên bản producer mới gửi.

## Quyết định ban đầu

Thiết kế Kafka ban đầu chọn Avro cho payload và Schema Registry để quản lý phiên bản, kiểm tra tương thích schema trước khi triển khai.

## Quyết định thay thế

RabbitMQ truyền envelope JSON. Hợp đồng V2 được lưu dưới dạng JSON Schema và kiểm tra trong CI cũng như lúc publish và nhận sự kiện. Các tệp `.avsc` được giữ làm tài liệu tham chiếu cho hợp đồng cũ, với bước kiểm tra cú pháp JSON trong CI. [ADR 0018](0018-event-schema-json.md) · [Hợp đồng sự kiện](../../packages/contracts/events) · [Workflow kiểm tra hợp đồng](../../.github/workflows/contracts-compat.yml)

# @toeic/contracts

Hợp đồng dùng chung giữa các service.

- `proto/` — định nghĩa gRPC (giao tiếp nội bộ, HTTP/2).
- `events/` — JSON event contracts cho RabbitMQ (routing key = tên event, xem ADR 0018).
  - File `.avsc` là contract chuẩn đang được CI validate.
  - Runtime gửi JSON envelope `{ eventId, eventType, occurredAt, payload }`.
- `openapi/` — spec OpenAPI cho REST API (qua API Gateway).
- [API khách v1](./guest/README.md) — hợp đồng D02 và ví dụ ngoại tuyến cho hai luồng dùng thử trên web. Kiểm tra bằng `npm run validate:guest -w @toeic/contracts`.
- `p0/` — đặc tả đích Auth/Learning/Analytics, fixture và kiểm chứng offline; xem [P0 contracts](p0/README.md). Chưa phản ánh service đã triển khai.

## Quy ước thay đổi

- Thay đổi proto/event schema phải giữ tương thích (compatibility) — kiểm tra ở CI.
- Không xóa field cũ; chỉ thêm field mới có default.
- Thay đổi phá vỡ phải có version/routing key/queue mới và kế hoạch rollout. Bộ P0 V2 giữ nguyên file Avro và spec legacy; không phát payload mới vào consumer cũ.
- Kiểm tra specification P0: `npm run validate:p0 -w @toeic/contracts`. P1 đã tích hợp vào CI; `p0/runtime.cjs` kiểm tra schema và semantics V2 tại publisher/consumer qua `@toeic/common`.
- Proto canonical nằm trong `packages/contracts/proto`; service không giữ bản copy.
- P3: `Question.revision` và `AnswerKeyItem.revision` phải khớp trước khi Exam lưu snapshot.
  Các field legacy và field number cũ được giữ nguyên; mismatch trả 409 để retry start.

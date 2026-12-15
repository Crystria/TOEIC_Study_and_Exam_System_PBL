# ADR 0012 — gRPC giữa Exam và Question Bank

- **Trạng thái** — Accepted, đã triển khai.

## Bối cảnh

Exam Service cần đọc câu hỏi, ngữ liệu nhóm và đáp án từ Question Bank Service để xác thực đề và tạo snapshot của lượt thi theo [ADR 0019](0019-question-group-dynamic-part-test-snapshot.md).

## Quyết định

- Exam gọi Question Bank qua gRPC trên HTTP/2. Hai dịch vụ dùng chung protobuf `toeic.questionbank.v1` trong `packages/contracts/proto`. `GetQuestions` nhận danh sách ID và trả câu hỏi, nhóm cùng ID còn thiếu. `GetAnswerKey` trả đáp án và revision riêng. [Hợp đồng protobuf](../../packages/contracts/proto/question_bank.proto) · [gRPC controller](../../services/question-bank-service/src/grpc/question-bank.grpc.controller.ts)
- Exam đặt thời gian chờ 5 giây cho mỗi RPC và trả lỗi 503 khi lời gọi thất bại. Question Bank chạy listener gRPC riêng với cổng mặc định 50052. [Exam client](../../services/exam-service/src/grpc/question-bank.client.ts) · [Khởi động Question Bank](../../services/question-bank-service/src/main.ts) · [Cấu hình Compose](../../docker-compose.apps.yml)

## Hệ quả

Hai dịch vụ cần giữ tương thích protobuf khi bổ sung trường hoặc thay đổi contract. Giao diện ứng dụng khách dùng REST qua API Gateway. Các luồng đọc trạng thái quyền và đối soát Learning dùng HTTP nội bộ có xác thực dịch vụ. Giao tiếp bất đồng bộ đi qua RabbitMQ. [Kết nối Auth nội bộ](../../packages/common/src/auth/authorization.module.ts) · [Learning client nội bộ](../../services/auth-service/src/sync/learning-client.ts) · [ADR 0017](0017-rabbitmq-message-broker.md)

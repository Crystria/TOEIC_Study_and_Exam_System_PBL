# ADR 0003 — NestJS và TypeScript cho các dịch vụ backend

- **Trạng thái** — Accepted
- **Tài liệu gốc** — [Thiết kế hệ thống](<../Thiết kế hệ thống.docx>)

## Bối cảnh

Dự án cần một cổng vào cho Web, CMS và Mobile. Auth, Question Bank, Exam, Learning và Analytics có nghiệp vụ và dữ liệu riêng nhưng dùng chung hạ tầng xác thực, messaging, cấu hình và quan sát request. [Cấu trúc monorepo](../../README.md)

## Quyết định

Dùng NestJS và TypeScript cho API Gateway và năm dịch vụ nghiệp vụ. Mỗi dịch vụ nghiệp vụ có module, cấu hình, schema và migration riêng theo trách nhiệm. NestJS cung cấp dependency injection và các điểm tích hợp cho kiểm tra dữ liệu, xác thực, phân quyền và xử lý lỗi. Đặt thành phần dùng chung trong `packages/common` và contract trong `packages/contracts`. AI Tutor dùng FastAPI theo ADR riêng. [Compose ứng dụng](../../docker-compose.apps.yml), [Mã dùng chung](../../packages/common/src/index.ts), [Contracts](../../packages/contracts/README.md), [ADR 0004](0004-python-fastapi-ai-tutor.md)

## Hệ quả

- Client gửi REST qua Gateway. Exam gọi Question Bank qua gRPC. Các luồng kiểm tra trạng thái phân quyền và đối soát Learning dùng HTTP nội bộ có xác thực. [ADR 0012](0012-grpc-internal-communication.md), [ADR 0015](0015-api-gateway.md)
- Các luồng bất đồng bộ dùng RabbitMQ và transactional outbox. Hợp đồng sự kiện JSON được quản lý theo phiên bản. [ADR 0017](0017-rabbitmq-message-broker.md), [ADR 0018](0018-event-schema-json.md), [ADR 0022](0022-polling-outbox-and-versioned-contracts.md)
- Dùng OpenAPI và test theo contract của từng dịch vụ để duy trì tương thích khi API thay đổi. [OpenAPI của Auth, Learning và Analytics](../../packages/contracts/openapi/auth-learning-analytics.v1.json), [Kiểm tra contract](../../packages/contracts/p0/README.md)

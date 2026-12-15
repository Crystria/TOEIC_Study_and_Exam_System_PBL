# ADR 0005 — PostgreSQL làm cơ sở dữ liệu nghiệp vụ

- **Trạng thái** — Accepted
- **Tài liệu gốc** — [Thiết kế hệ thống](<../Thiết kế hệ thống.docx>)

## Bối cảnh

Tài khoản, câu hỏi, đề thi, lượt làm bài và tiến độ học cần giao dịch, khóa và ràng buộc dữ liệu. Một số luồng còn cần ghi bản ghi idempotency, audit hoặc outbox nguyên tử với thay đổi nghiệp vụ. [Schema Auth](../../services/auth-service/prisma/schema.prisma), [Schema Exam](../../services/exam-service/prisma/schema.prisma), [Schema Learning](../../services/learning-service/prisma/schema.prisma)

## Quyết định

Dùng PostgreSQL với mô hình database-per-service. Compose local dùng chung một instance PostgreSQL 16 và tạo các database logic `auth_db`, `question_db`, `exam_db`, `learning_db`, `analytics_db` và `ai_db`. Năm dịch vụ NestJS dùng Prisma với schema và migration riêng. AI Tutor kết nối `ai_db` bằng SQLAlchemy. Việc chọn dịch vụ PostgreSQL managed thuộc quyết định triển khai production. [Compose hạ tầng](../../docker-compose.yml), [Khởi tạo database](../../scripts/init-db/01-create-databases.sql), [Compose ứng dụng](../../docker-compose.apps.yml), [Kết nối AI](../../services/ai-chatbox-service/app/db/session.py)

## Hệ quả

- Giữ ràng buộc và giao dịch trong phạm vi cơ sở dữ liệu của service. Tích hợp liên service qua API và sự kiện. [ADR 0012](0012-grpc-internal-communication.md), [ADR 0022](0022-polling-outbox-and-versioned-contracts.md)
- Exam ghi kết quả nộp bài và outbox trong cùng transaction. Sau commit, relay đọc outbox và gửi sự kiện đến broker. Việc thử gửi lại diễn ra độc lập với thao tác nộp bài. [Xử lý lượt thi](../../services/exam-service/src/modules/attempts/attempts.service.ts), [Exam outbox relay](../../services/exam-service/src/modules/outbox/outbox-relay.ts)
- Job migrate của Compose áp dụng migration cho từng dịch vụ NestJS trước khi khởi động. Overlay QA dùng các database riêng với dữ liệu kiểm thử. Phân công giữa truy vấn PostgreSQL và chỉ mục tìm kiếm được ghi tại ADR 0016. [Compose ứng dụng](../../docker-compose.apps.yml), [Compose QA](../../docker-compose.qa.yml), [ADR 0016](0016-search-strategy.md)

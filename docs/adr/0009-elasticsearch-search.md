# ADR 0009 — Elasticsearch cho tìm kiếm câu hỏi

- **Trạng thái** — Accepted, đã triển khai trong Question Bank Service.

## Bối cảnh

Ngân hàng câu hỏi cần tìm theo từ khóa trên nội dung câu hỏi, transcript, lời giải và ngữ liệu nhóm, kết hợp bộ lọc part, độ khó, tag, nhóm câu hỏi và phân trang.

## Quyết định

- Chọn Elasticsearch 8 làm công cụ tìm kiếm. Question Bank Service giữ chỉ mục cấu hình được, mặc định là `questions-v2`. PostgreSQL giữ bản ghi gốc. [Cấu hình Compose](../../docker-compose.yml) · [SearchService](../../services/question-bank-service/src/modules/search/search.service.ts)
- Truy vấn Elasticsearch để lấy ID theo điểm liên quan, sau đó đọc bản ghi hiện hành từ PostgreSQL. Khi Elasticsearch trả lỗi hoặc hết thời gian chờ, truy vấn dự phòng dùng Prisma để tìm chuỗi con không phân biệt hoa thường trong PostgreSQL. [SearchService](../../services/question-bank-service/src/modules/search/search.service.ts)
- Cập nhật chỉ mục qua Transactional Outbox và RabbitMQ khi câu hỏi hoặc nhóm câu hỏi được tạo, sửa hoặc xóa. SearchIndexer đọc lại dữ liệu gốc trước khi lập chỉ mục. [ADR 0016 về mô-đun tìm kiếm](0016-search-strategy.md) · [SearchIndexer](../../services/question-bank-service/src/modules/search/search-indexer.ts)

## Hệ quả

Chỉ mục có thể trễ so với giao dịch ghi. Hai đường truy vấn dùng cách so khớp và sắp xếp khác nhau, nên kết quả và thứ tự có thể thay đổi khi hệ thống chuyển sang PostgreSQL. API hiện trả bản ghi và thông tin phân trang. [Bộ kiểm thử tìm kiếm](../../services/question-bank-service/src/modules/search/search.service.spec.ts)

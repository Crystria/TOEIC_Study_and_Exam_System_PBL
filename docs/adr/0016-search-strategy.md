# ADR 0016 — Tìm kiếm thuộc Question Bank Service

- **Trạng thái** — Accepted, đã triển khai.

## Bối cảnh

Question Bank sở hữu câu hỏi và ngữ liệu nhóm. Chỉ mục tìm kiếm có thể dựng lại từ dữ liệu này, nên cùng một dịch vụ chịu trách nhiệm về thay đổi nội dung, tìm kiếm và khôi phục chỉ mục.

## Quyết định

- SearchModule nằm trong Question Bank Service. `GET /api/v1/questions` gọi mô-đun này để tìm kiếm, lọc và phân trang. Question Bank dựng chỉ mục Elasticsearch từ PostgreSQL và dùng PostgreSQL để phục vụ truy vấn khi Elasticsearch lỗi. [ADR 0009 về Elasticsearch](0009-elasticsearch-search.md) · [SearchModule](../../services/question-bank-service/src/modules/search/search.module.ts) · [API câu hỏi](../../services/question-bank-service/src/modules/questions/questions.controller.ts)
- Giao dịch sửa câu hỏi hoặc nhóm ghi sự kiện vào outbox. Relay đọc outbox, phát qua RabbitMQ. SearchIndexer đăng ký sáu routing key tạo, sửa và xóa của `question` và `question-group` trên queue mặc định `question-bank-search`. Consumer đọc dữ liệu hiện hành từ PostgreSQL để cập nhật câu hỏi liên quan. [Outbox relay](../../services/question-bank-service/src/modules/outbox/outbox-relay.ts) · [SearchIndexer](../../services/question-bank-service/src/modules/search/search-indexer.ts)

## Hệ quả

Thay đổi chỉ mục diễn ra bất đồng bộ. SearchService ghi dấu xóa và dùng phiên bản Elasticsearch để hạn chế dữ liệu cũ ghi đè khi sự kiện tới lặp hoặc sai thứ tự. `SYSTEM_ADMIN` có thể gọi `POST /api/v1/questions/reindex` để dựng lại tài liệu chỉ mục từ PostgreSQL. [SearchService](../../services/question-bank-service/src/modules/search/search.service.ts) · [API reindex](../../services/question-bank-service/src/modules/questions/questions.controller.ts)

## Khi nào xem lại

Xem xét tách dịch vụ khi tìm kiếm phục vụ nhiều miền nghiệp vụ, có tải cần mở rộng độc lập hoặc việc dựng lại chỉ mục thường xuyên ảnh hưởng CRUD. Question Bank tiếp tục sở hữu dữ liệu câu hỏi nếu chỉ mục được chuyển sang một dịch vụ riêng.

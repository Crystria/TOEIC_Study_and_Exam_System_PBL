# ADR 0006 — MinIO cho lưu trữ ảnh và audio

- **Trạng thái** — Accepted
- **Tài liệu gốc** — [Thiết kế hệ thống](<../Thiết kế hệ thống.docx>), [Thiết kế Storage](../Thiet_ke_kien_truc_Storage.docx)

## Bối cảnh

Ngân hàng câu hỏi, nhóm câu hỏi, từ vựng và hồ sơ người dùng cần lưu ảnh hoặc audio. Tách dữ liệu tệp khỏi PostgreSQL và cho client upload trực tiếp giúp giảm lưu lượng tệp qua Gateway. Avatar có yêu cầu truy cập riêng tư. [Mô-đun media Question Bank](../../services/question-bank-service/src/modules/media/media.service.ts), [Mô-đun media Learning](../../services/learning-service/src/modules/learning/media.service.ts), [Mô-đun avatar Auth](../../services/auth-service/src/modules/users/avatar.service.ts)

## Quyết định

Dùng MinIO tự vận hành qua Docker Compose, với API tương thích S3. Service sinh object key và URL PUT có chữ ký. Client gửi dữ liệu tệp trực tiếp đến MinIO, sau đó gọi endpoint xác nhận hoặc gắn media. Service kiểm tra key thuộc đúng tài nguyên và metadata đối tượng trước khi lưu tham chiếu. PostgreSQL giữ object key. [Compose hạ tầng](../../docker-compose.yml), [Storage adapter](../../packages/common/src/storage/storage.ts), [MinIO adapter](../../packages/common/src/storage/minio-adapter.ts)

Media câu hỏi và từ vựng dùng bucket `toeic-media`. Compose dev cấp quyền đọc công khai cho bucket này. Auth lưu avatar dưới prefix `avatars/` trong bucket riêng tư `toeic-user` và cấp URL GET có chữ ký. QA dùng bucket riêng có hậu tố `-p6`. [Khởi tạo media dev](../../scripts/init-media.mjs), [Avatar service](../../services/auth-service/src/modules/users/avatar.service.ts), [Compose QA](../../docker-compose.qa.yml)

## Hệ quả

- Auth và Learning lưu upload ticket có chủ sở hữu và thời hạn. Hai service kiểm tra lại ticket cùng metadata trước khi xác nhận, đồng thời quản lý dọn tệp hết hạn hoặc bị thay thế trong phạm vi riêng. Question Bank xác minh đối tượng khi gắn media vào câu hỏi hoặc nhóm. [Auth avatar](../../services/auth-service/src/modules/users/avatar.service.ts), [Learning media](../../services/learning-service/src/modules/learning/media.service.ts), [Question Bank media](../../services/question-bank-service/src/modules/media/media.service.ts)
- Compose cấu hình endpoint nội bộ cho service và endpoint ký URL mà client truy cập được. Cấu hình bucket, quyền đọc và vòng đời tệp cần được xác định riêng trước khi triển khai production. AWS S3 là một lựa chọn cho môi trường đó nhờ giao diện tương thích S3. [Compose ứng dụng](../../docker-compose.apps.yml), [Hướng dẫn backend](../backend-quickstart.md)

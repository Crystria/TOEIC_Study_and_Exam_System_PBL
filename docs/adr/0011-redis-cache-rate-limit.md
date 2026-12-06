# ADR 0011 — Redis cho giới hạn tần suất và cache ngắn hạn

- **Trạng thái** — Accepted, đã triển khai.

## Bối cảnh

Gateway cần chia sẻ bộ đếm giới hạn tần suất giữa các instance. AI Chatbox cần hạn mức tin nhắn riêng theo người dùng. Một số thao tác ngắn hạn cần lưu kết quả để xử lý yêu cầu lặp.

## Quyết định

- API Gateway dùng Redis và Lua để cập nhật Token Bucket nguyên tử. Các tuyến Auth công khai áp hạn mức theo IP. Các tuyến đã xác thực áp hạn mức theo người dùng, gồm nộp bài, presign và lưu lượng AI. Khi vượt hạn mức, Gateway trả HTTP 429 và `Retry-After`. Khi Redis lỗi hoặc truy vấn quá 250 ms, middleware tiếp tục xử lý request. [Chính sách giới hạn](../../services/api-gateway/src/gateway/route-policy.ts) · [Middleware Gateway](../../services/api-gateway/src/gateway/rate-limit.middleware.ts) · [RedisService](../../packages/common/src/redis/redis.service.ts)
- AI Chatbox Service tự kiểm soát hạn mức mặc định 20 tin nhắn/người dùng/ngày bằng bộ đếm Redis theo cửa sổ cố định 24 giờ UTC, cấu hình qua `AI_DAILY_MESSAGE_LIMIT`. Service hoàn lượt Redis khi trả phản hồi dự phòng do LLM timeout hoặc lỗi LLM. Bảng `chat_usage` trong PostgreSQL lưu số lần xử lý tin nhắn, gồm cả phản hồi dự phòng. [Cấu hình AI](../../services/ai-chatbox-service/app/core/config.py) · [Bộ đếm Redis của AI](../../services/ai-chatbox-service/app/core/redis.py) · [Chat service](../../services/ai-chatbox-service/app/services/chat_service.py)
- Exam lưu bản nháp đáp án theo lượt làm trong Redis. Lua dùng thời gian Redis để kiểm tra deadline trước khi ghi và đặt hạn của bản nháp sau deadline một giờ. Exam ghi kết quả cuối cùng vào PostgreSQL. [Kho bản nháp Exam](../../services/exam-service/src/modules/attempts/draft.store.ts) · [ADR 0019](0019-question-group-dynamic-part-test-snapshot.md)
- Question Bank Service cache kết quả presign theo idempotency key. Khi cache không khả dụng, service cấp đích upload mới. Trạng thái phân quyền do Auth DB sở hữu và được cache trong bộ nhớ từng tiến trình. [MediaService](../../services/question-bank-service/src/modules/media/media.service.ts) · [ADR 0010 về xác thực](0010-jwt-oauth2-authentication.md)

## Hệ quả

Giới hạn lưu lượng ở Gateway và hạn mức chat có vòng đời độc lập. Việc hoàn lượt hiện áp dụng cho hai nhánh lỗi LLM có phản hồi dự phòng. Số đếm trong `chat_usage` có thể khác số lượt Redis dùng để giới hạn. [Luồng xử lý tin nhắn](../../services/ai-chatbox-service/app/services/chat_service.py)

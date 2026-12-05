# ADR 0004 — Python và FastAPI cho AI Tutor

- **Trạng thái** — Accepted cho lựa chọn công nghệ. Tích hợp AI Tutor cho người học còn chờ xác thực quyền sở hữu hội thoại.
- **Tài liệu gốc** — [Thiết kế hệ thống](<../Thiết kế hệ thống.docx>)

## Bối cảnh

AI Tutor hỗ trợ giải thích nội dung TOEIC theo ngữ cảnh câu hỏi, từ vựng hoặc ngữ pháp. Dịch vụ cần lưu hội thoại, quản lý hạn mức theo người dùng và xử lý khi nhà cung cấp mô hình trả lỗi hoặc hết thời gian chờ. [Hướng dẫn AI Tutor](../../services/ai-chatbox-service/README.md)

## Quyết định

Dùng Python và FastAPI cho `ai-chatbox-service`. REST và các schema Pydantic là ranh giới với backend NestJS. Service dùng SQLAlchemy và PostgreSQL `ai_db` cho hội thoại và Redis cho hạn mức tin nhắn theo ngày. Gọi LLM qua HTTP với timeout, circuit breaker và phản hồi dự phòng. API hiện trả kết quả hoàn chỉnh dưới dạng JSON. Streaming token vẫn là yêu cầu thiết kế. [API hội thoại](../../services/ai-chatbox-service/app/api/routes_conversations.py), [Xử lý tin nhắn](../../services/ai-chatbox-service/app/services/chat_service.py), [Tích hợp LLM](../../services/ai-chatbox-service/app/services/llm.py)

## Hệ quả

- Service có quy trình phát triển và workflow CI Python riêng dùng `uv`. Compose full-stack hiện chỉ khai báo URL upstream tại Gateway. Service Python chạy riêng theo hướng dẫn trong repository. [Workflow AI](../../.github/workflows/ai-service-ci.yml), [Compose ứng dụng](../../docker-compose.apps.yml), [Hướng dẫn AI Tutor](../../services/ai-chatbox-service/README.md)
- Gateway yêu cầu JWT cho `/api/v1/ai`. API hội thoại còn nhận `user_id` từ client. Web và Mobile ở chế độ tích hợp backend giữ tính năng ở trạng thái chưa khả dụng cho đến khi service xác định danh tính từ JWT và thi hành quyền sở hữu cho từng hội thoại. [Chính sách Gateway](../../services/api-gateway/src/gateway/route-policy.ts), [API hội thoại](../../services/ai-chatbox-service/app/api/routes_conversations.py), [Phạm vi Web](../../apps/web/README.md), [Cấu hình Mobile](../../apps/mobile/lib/core/config/app_config.dart)

# ADR 0015 — API Gateway là một service riêng

- **Trạng thái** — Accepted, đã triển khai trong `services/api-gateway`.
- **Tài liệu gốc** — [Thiết kế hệ thống](../Thi%E1%BA%BFt%20k%E1%BA%BF%20h%E1%BB%87%20th%E1%BB%91ng.docx).
- **Liên quan** — [ADR 0010](0010-jwt-oauth2-authentication.md), [ADR 0011](0011-redis-cache-rate-limit.md), [ADR 0013](0013-docker-kubernetes-deployment.md).

## Bối cảnh

Web, Admin CMS và Mobile cần cùng một hợp đồng truy cập backend. Quy tắc xác thực và kiểm soát lưu lượng cần được áp dụng nhất quán trước khi request đến service nghiệp vụ.

## Quyết định

- Dùng một NestJS Gateway stateless, chạy độc lập, dùng chung cho ba client. Auth, Question Bank, Exam, Learning, Analytics và AI Chatbox chịu trách nhiệm về nghiệp vụ và dữ liệu của mình.
- Định tuyến REST theo tiền tố `/api/v1`. Gateway xác minh access JWT RS256, khai báo các đường dẫn và phương thức public, kiểm tra vai trò theo route, áp dụng CORS và giới hạn request body. Rate limiting dùng Redis token bucket theo IP hoặc người dùng tùy route. Gateway giữ hoặc tạo `X-Correlation-ID` và chuyển ID sang upstream và response.
- Gateway proxy HTTP hoặc HTTPS theo URL upstream đã cấu hình. TLS ở cổng vào thuộc cấu hình triển khai. Mỗi service tiếp tục áp dụng quy tắc phân quyền nghiệp vụ, như kiểm tra người sở hữu lượt làm bài ở Exam.
- Gateway cung cấp `/health`, `/status` và `/ready`. Readiness kiểm tra Redis và năm upstream NestJS. Gateway có route `/api/v1/ai` và cấu hình đích riêng cho AI Chatbox, service này chạy ngoài bộ Compose ứng dụng hiện tại.

## Lý do và hệ quả

Một Gateway NestJS cho phép dùng chung thư viện hạ tầng và thay chính sách ở cổng vào độc lập với logic nghiệp vụ. Định tuyến ở proxy hạ tầng hoặc gộp Gateway vào một service nghiệp vụ đã được cân nhắc khi thiết kế. Chính sách router và readiness là cấu hình của Gateway nên cần được rà soát khi bổ sung upstream mới.

## Đối chiếu

- [Khởi tạo Gateway](../../services/api-gateway/src/main.ts), [chính sách route](../../services/api-gateway/src/gateway/route-policy.ts), [proxy](../../services/api-gateway/src/gateway/proxy.ts).
- [Rate limit](../../services/api-gateway/src/gateway/rate-limit.middleware.ts), [readiness](../../services/api-gateway/src/health/readiness.controller.ts), [kiểm thử Gateway](../../services/api-gateway/src/gateway/gateway.e2e.spec.ts).
- [Compose ứng dụng](../../docker-compose.apps.yml), [cấu hình API trên Mobile](../../apps/mobile/lib/core/config/app_config.dart).

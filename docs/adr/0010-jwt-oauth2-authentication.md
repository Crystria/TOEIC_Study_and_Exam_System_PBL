# ADR 0010 — Xác thực email, JWT và phân quyền theo vai trò

- **Trạng thái** — Accepted, đã triển khai luồng xác thực email.
- Thiết kế phiên và phân quyền được bổ sung tại [ADR 0021](0021-auth-learning-analytics-baseline.md).

## Bối cảnh

Ứng dụng web, CMS và mobile cần đăng nhập cùng một tài khoản, duy trì phiên và kiểm tra quyền tại Gateway và các dịch vụ xử lý nghiệp vụ. OAuth 2.0 từng được đề cập trong thiết kế ban đầu và nằm ngoài phạm vi bản triển khai hiện tại.

## Quyết định

- Auth & User Service sở hữu tài khoản, hồ sơ, vai trò và phiên. Đăng ký bằng email và mật khẩu BCrypt cost 12. Tài khoản mới cần xác minh email trước khi đăng nhập. Tài khoản bị khóa 15 phút sau 5 lần nhập sai mật khẩu. Auth cũng xử lý yêu cầu quên, đặt lại và đổi mật khẩu. [AuthService](../../services/auth-service/src/modules/auth/auth.service.ts) · [API xác thực](../../services/auth-service/src/modules/auth/auth.controller.ts)
- Access token là JWT ký RS256, hiệu lực 15 phút. Auth giữ private key. Gateway và các dịch vụ NestJS có xác thực dùng public key và kiểm tra issuer, audience cùng các claim bắt buộc. Refresh token là UUID ngẫu nhiên, lưu dưới dạng băm SHA-256 trong PostgreSQL. Khi làm mới, Auth đọc lại trạng thái tài khoản và vai trò, thu hồi token cũ và cấp token mới trong cùng giao dịch. Lần đăng nhập và mỗi lần refresh hợp lệ đặt hạn phiên là 7 ngày. [Cấu hình JWT](../../packages/common/src/auth/access-config.ts) · [AuthService](../../services/auth-service/src/modules/auth/auth.service.ts) · [Schema Auth](../../services/auth-service/prisma/schema.prisma)
- RBAC dùng `USER`, `CONTENT_ADMIN` và `SYSTEM_ADMIN`. Gateway kiểm tra quyền theo tuyến. Các dịch vụ NestJS kiểm tra JWT, trạng thái phiên và quyền theo nghiệp vụ. Logout yêu cầu access token và refresh token thuộc cùng người dùng và phiên. [Chính sách Gateway](../../services/api-gateway/src/gateway/route-policy.ts) · [JWT guard](../../packages/common/src/auth/jwt-auth.guard.ts) · [Role guard](../../packages/common/src/auth/roles.guard.ts)

## Hệ quả

Trạng thái quyền và phiên lấy từ Auth DB qua API nội bộ có xác thực. Bộ xác minh cache nội bộ theo từng tiến trình tối đa 30 giây và xóa cache theo sự kiện `authorization.changed.v2`. Khi cần kiểm tra lại và Auth không trả được trạng thái, guard trả 503. [Bộ xác minh trạng thái](../../packages/common/src/auth/authorization-state.ts) · [Kết nối Auth nội bộ và sự kiện](../../packages/common/src/auth/authorization.module.ts)

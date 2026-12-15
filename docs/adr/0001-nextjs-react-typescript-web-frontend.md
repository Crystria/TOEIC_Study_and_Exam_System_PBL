# ADR 0001 — Next.js, React và TypeScript cho Web và Admin CMS

- **Trạng thái** — Accepted
- **Tài liệu gốc** — [Thiết kế hệ thống](<../Thiết kế hệ thống.docx>)

## Bối cảnh

Học viên cần giao diện học từ vựng, đọc bài ngữ pháp và luyện thi TOEIC Listening & Reading. Quản trị viên cần giao diện riêng để quản lý nội dung, đề thi, tài khoản và nhật ký theo quyền được cấp. Hai ứng dụng dùng các API nghiệp vụ của dự án. [Web](../../apps/web/README.md), [Admin CMS](../../apps/admin-cms/README.md)

## Quyết định

Dùng Next.js 14 App Router, React 18 và TypeScript cho hai workspace độc lập `apps/web` và `apps/admin-cms`. Mỗi ứng dụng có route, cấu hình và quy trình build riêng. Next.js cung cấp routing và Route Handlers trong cùng codebase với giao diện. [Web package](../../apps/web/package.json), [CMS package](../../apps/admin-cms/package.json)

Trong chế độ API local/test, trình duyệt gọi `/api/frontend/*` cùng origin. Route Handler trên server gọi API Gateway và giữ token trong cookie riêng cho từng ứng dụng với `HttpOnly` và `SameSite=Strict`. CMS dùng vai trò từ backend để điều khiển giao diện. Gateway và các service thực thi quyền truy cập. [Bridge dùng chung](../../apps/web/src/lib/integration/bridge.ts), [ADR 0015](0015-api-gateway.md)

## Hệ quả

- Tệp cấu hình mẫu của Web và CMS bật API cho môi trường local. Ứng dụng vẫn có chế độ demo để xem dữ liệu mẫu. Ở chế độ API, giao diện hiển thị lỗi nếu backend không đáp ứng. [Mẫu cấu hình Web](../../apps/web/.env.local.example), [Mẫu cấu hình CMS](../../apps/admin-cms/.env.local.example)
- Web render Markdown bài ngữ pháp qua bộ xử lý của ứng dụng. Phạm vi tích hợp AI theo quyết định riêng của AI Tutor. [Bộ hiển thị Markdown](../../apps/web/src/components/learning/lesson-markdown.tsx), [ADR 0004](0004-python-fastapi-ai-tutor.md)
- Bridge hiện phục vụ local/test và điều phối refresh trong một tiến trình Node.js. Kiến trúc phiên cho triển khai production còn mở. [Cấu hình phiên Web](../../apps/web/README.md)

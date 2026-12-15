# ADR 0014 — GitHub Actions cho CI trong monorepo

- **Trạng thái** — Accepted cho monorepo và GitHub Actions. CD production thuộc định hướng triển khai.
- **Tài liệu gốc** — [Thiết kế hệ thống](../Thi%E1%BA%BFt%20k%E1%BA%BF%20h%E1%BB%87%20th%E1%BB%91ng.docx).
- **Liên quan** — [ADR 0013](0013-docker-kubernetes-deployment.md), [ADR 0022](0022-polling-outbox-and-versioned-contracts.md).

## Bối cảnh

Các ứng dụng và dịch vụ chia sẻ `packages/common` và `packages/contracts`. Thay đổi ở gói dùng chung có thể ảnh hưởng nhiều workspace. CI cần kiểm tra các nhóm workspace liên quan và giữ được khả năng build từng thành phần.

## Quyết định

- Dùng một monorepo và GitHub Actions. Workflow lọc theo đường dẫn ở cấp nhóm công việc. Backend CI chạy lint, build và test cho ma trận sáu service NestJS, kiểm tra migration và chạy QA qua Docker Compose. Frontend CI chạy lint và build Web, Admin CMS. AI có workflow riêng cho Ruff và pytest.
- Các workflow P1–P6 kiểm tra các mốc backend. P6 chạy hồi quy nghiệp vụ P2–P5, E2E qua Gateway, kịch bản lỗi, khôi phục và kiểm thử tải. Báo cáo P6 đặt ngưỡng bao phủ dòng trên 80% cho phạm vi nghiệp vụ đã cấu hình.
- Workflow hợp đồng chạy `validate:p0`, test hạ tầng dùng chung và biên dịch các tệp proto. Các tệp Avro lưu từ thiết kế cũ được kiểm tra cú pháp JSON. Các hợp đồng sự kiện runtime dùng JSON Schema có phiên bản theo ADR 0022.

## Hệ quả

Các workflow hiện tại tạo kết quả CI và artefact QA. Thiết kế ban đầu dự kiến Terraform cho hạ tầng, Helm cho gói triển khai và Argo CD cho đồng bộ GitOps trên Kubernetes. Quét image, phát hành qua staging và production, rollback và triển khai không gián đoạn trong 10 phút là các mục tiêu của quy trình phát hành production. Mã nguồn hiện có xác định các bước kiểm thử và build. Bí mật được truyền qua cấu hình môi trường và tệp khóa dành cho từng môi trường.

## Đối chiếu

- [Backend CI](../../.github/workflows/backend-ci.yml), [Frontend CI](../../.github/workflows/frontend-ci.yml), [AI Service CI](../../.github/workflows/ai-service-ci.yml).
- [Kiểm tra hợp đồng](../../.github/workflows/contracts-compat.yml), [P6 Acceptance](../../.github/workflows/p6-acceptance.yml), [điều kiện báo cáo P6](../../scripts/qa/p6-report.mjs).

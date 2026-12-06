# ADR 0013 — Đóng gói bằng Docker và chạy bằng Docker Compose

- **Trạng thái** — Accepted cho Docker và Docker Compose. Kubernetes thuộc định hướng triển khai production.
- **Tài liệu gốc** — [Thiết kế hệ thống](../Thi%E1%BA%BFt%20k%E1%BA%BF%20h%E1%BB%87%20th%E1%BB%91ng.docx).
- **Liên quan** — [ADR 0014](0014-github-actions-argocd-helm-terraform-cicd.md), [ADR 0015](0015-api-gateway.md).

## Bối cảnh

Monorepo có nhiều tiến trình cần chạy cùng PostgreSQL, Redis, RabbitMQ, MinIO và Elasticsearch. Môi trường phát triển cần khởi động lặp lại được. QA cần dùng bản backend đã build và bộ dữ liệu riêng để kiểm thử qua Gateway.

## Quyết định

- Docker là định dạng đóng gói. Các ứng dụng Next.js và các service có Dockerfile trong workspace. Compose dev chạy Web, Admin CMS và từng backend NestJS trong container riêng từ image Node dùng chung.
- `docker-compose.yml` cấu hình hạ tầng local. `docker-compose.apps.yml` bổ sung Gateway, năm service NestJS nghiệp vụ, Web, Admin CMS và các job chạy migration, khởi tạo media. AI Chatbox chạy riêng theo [ADR 0004](0004-python-fastapi-ai-tutor.md).
- `docker-compose.qa.yml` bổ sung cấu hình QA cho sáu tiến trình NestJS dùng mã đã build và cơ sở dữ liệu riêng. `docker-compose.p6-perf.yml` dựng PostgreSQL và RabbitMQ riêng cho profile kiểm thử tải P6.
- Compose dùng health check và thứ tự phụ thuộc để chờ khởi tạo. Liveness của Gateway ở `/health`. Gateway kiểm tra Redis và năm upstream NestJS qua `/ready`, upstream cung cấp `/api/v1/ready`.

## Hệ quả

Docker Compose là cấu hình vận hành đã có trong repo cho local và QA. Các cổng publish trong Compose phục vụ môi trường này. Kubernetes, HPA theo tài nguyên, VPC private subnet và lối vào công khai qua Gateway/CDN vẫn là định hướng production trong thiết kế ban đầu. Mục tiêu 10.000 người dùng đồng thời của Exam cần được đánh giá bằng bằng chứng tải phù hợp với môi trường triển khai.

## Đối chiếu

- [Compose hạ tầng](../../docker-compose.yml), [Compose ứng dụng](../../docker-compose.apps.yml), [image Node dùng chung](../../infra/docker/dev-node.Dockerfile).
- [Compose QA](../../docker-compose.qa.yml), [Compose tải P6](../../docker-compose.p6-perf.yml), [bộ chạy QA](../../scripts/qa/p6-run.mjs).
- [Hướng dẫn chạy backend](../backend-quickstart.md), [readiness của Gateway](../../services/api-gateway/src/health/readiness.controller.ts).

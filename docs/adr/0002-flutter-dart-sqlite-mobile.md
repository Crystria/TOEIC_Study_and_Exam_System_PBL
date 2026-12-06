# ADR 0002 — Flutter, Dart và lưu trữ cục bộ cho Mobile

- **Trạng thái** — Accepted
- **Tài liệu gốc** — [Thiết kế hệ thống](<../Thiết kế hệ thống.docx>)

## Bối cảnh

Ứng dụng di động phục vụ học từ vựng, ngữ pháp, làm bài TOEIC và phát audio. Dự án cần chia sẻ mã giao diện giữa Android và iOS, lưu bản nháp trên thiết bị và gửi lại an toàn khi một thao tác học chưa nhận được phản hồi. [Hướng dẫn Mobile](../../apps/mobile/README.md)

## Quyết định

Dùng Flutter và Dart. Chọn `SharedPreferences` cho dữ liệu cục bộ có giới hạn, gồm trạng thái học theo tài khoản, bản nháp thi và nhật ký thao tác đang chờ. Lưu access token và refresh token qua `flutter_secure_storage`. Phát audio bằng `just_audio`. SQLite, thông báo cục bộ và lập lịch retry nền là các phương án từ thiết kế ban đầu. [Dependencies](../../apps/mobile/pubspec.yaml), [Lưu token](../../apps/mobile/lib/core/storage/token_storage.dart), [Bản nháp thi](../../apps/mobile/lib/features/mock_test/data_sources/local/exam_attempt_local_data_source.dart)

Chế độ phát triển cho phép bật API theo tính năng. Entry point release yêu cầu HTTPS và bật API Auth, Learning, Mock Test, Analytics. Cấu hình iOS đặt mức tối thiểu 15.0. Cấu hình Android lấy `minSdk` từ Flutter. [Cấu hình Mobile](../../apps/mobile/lib/core/config/app_config.dart), [Entry point release](../../apps/mobile/lib/main_release.dart), [Android](../../apps/mobile/android/app/build.gradle.kts), [iOS](../../apps/mobile/ios/Runner.xcodeproj/project.pbxproj)

## Hệ quả

- Nhật ký giữ nguyên `operationId` và payload để gửi lại qua API Learning sau lỗi mạng hoặc timeout. Khi có xung đột, app dùng revision từ server cho lần thử lại do người dùng thực hiện. Backend có giao thức đồng bộ liên thiết bị riêng dùng version và revision của server. Thiết kế ban đầu đề xuất Last-Write-Wins. [Nhật ký thao tác](../../apps/mobile/lib/features/learning/repositories/learning_sync_journal.dart), [ADR 0023](0023-server-versioned-learning-sync.md)
- Trạng thái trên thiết bị hỗ trợ khôi phục luồng thao tác. Trong chế độ API, backend giữ tiến độ và kết quả bài thi có thẩm quyền. [Learning API repository](../../apps/mobile/lib/features/learning/repositories/api_learning_session_repository.dart), [Exam API repository](../../apps/mobile/lib/features/mock_test/repositories/api_mock_test_attempt_repository.dart)

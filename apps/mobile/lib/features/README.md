# Feature packages

`lib/features` chứa các package nghiệp vụ của TOEIC Mobile. Mỗi feature tổ chức theo trách nhiệm Presentation, State Management, Repository, Data Source, Service, Model/DTO và Request khi cần. Provider tiêu thụ Repository contract; composition root trong `lib/core/di` quyết định implementation API, Test Data hay unavailable.

## Danh mục feature

| Package | Trách nhiệm | README |
|---|---|---|
| `ai_chat` | Trợ lý hội thoại, lịch sử và ngữ cảnh từ các màn hình học/thi | [ai_chat/README.md](ai_chat/README.md) |
| `analytics` | Thống kê tiến độ, lịch sử, streak, điểm dự đoán và vùng yếu | [analytics/README.md](analytics/README.md) |
| `auth` | Đăng ký, đăng nhập, xác minh, phiên, hồ sơ, avatar và đổi mật khẩu | [auth/README.md](auth/README.md) |
| `home` | Dashboard và tổng hợp dữ liệu từ Analytics/Learning | [home/README.md](home/README.md) |
| `learning` | Vocabulary, Flashcard Session, thư viện, từ cá nhân và Grammar | [learning/README.md](learning/README.md) |
| `mock_test` | Danh mục đề, attempt Full/Part, làm bài, nộp và lịch sử | [mock_test/README.md](mock_test/README.md) |
| `profile` | Màn hình cá nhân, chỉnh sửa hồ sơ và cài đặt | [profile/README.md](profile/README.md) |

## Quy ước kiến trúc chung

```text
Screen / Widget
      │ đọc/hiển thị state, gửi intent
      ▼
Provider (ChangeNotifier)
      │ gọi use case / Repository contract
      ▼
Repository
      │ điều phối nghiệp vụ, scope, mapping, journal/cache khi cần
      ▼
Data Source / Service
      │ lấy dữ liệu từ API hoặc Test Data
      ▼
Backend API Gateway / local storage / fixture
```

Không phải feature nào cũng cần đủ mọi thư mục. Ví dụ `home` có Repository tổng hợp từ nhiều feature; `profile` chủ yếu là Presentation và tích hợp Auth; `ai_chat` có adapter unavailable do cổng an toàn Backend chưa được thông qua.

## Lựa chọn nguồn dữ liệu

- Development không bật API: feature sử dụng Test Data/local adapter được cấu hình tường minh.
- Development bật API: `AppFeatureDependencies` chọn API implementation cho các feature có cờ tương ứng.
- Release: `ProductionFeatureDependencies` chỉ tạo API repositories cho Auth, Learning, Mock Test và Analytics; AI Chat dùng unavailable repository, không fallback sang dữ liệu mô phỏng.
- Lỗi khi gọi Backend không phải lý do để tự chuyển sang fixture. Feature cần thể hiện lỗi/unavailable một cách rõ ràng.

## Phân vùng theo tài khoản

Các feature chứa state riêng của người học nhận `currentUserId` từ composition root và/hoặc reset callback khi phiên chuyển đổi. Response cũ phải bị bỏ nếu user scope đổi trong lúc request đang chạy. Dữ liệu local theo user không được lấy làm dữ liệu của tài khoản khác.

Chi tiết endpoint, data flow, state machine, giới hạn và test được mô tả trong README của từng package.

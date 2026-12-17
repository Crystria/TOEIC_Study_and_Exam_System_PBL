# Home feature

## 1. Tổng quan

`home` chịu trách nhiệm dashboard sau đăng nhập và điều phối trải nghiệm điều hướng cấp màn hình chính. Dashboard không tự gọi Analytics/Learning API; nó phụ thuộc vào `HomeRepository` và sử dụng adapter để tổng hợp dữ liệu từ các feature khác.

## 2. Chức năng

- Chào người học bằng tên lấy từ `AuthSessionProvider`.
- Hiển thị điểm TOEIC dự đoán, streak, tổng từ vựng đã học, bài Grammar hoàn thành, số lần thi và hoạt động hôm nay.
- Hiển thị số flashcard đến hạn từ dữ liệu Learning nếu có.
- Hiển thị vùng yếu và các quick action sang Vocabulary, Grammar, Mock Test, Analytics hoặc History.
- Duy trì các stack con cho từng tab, đồng thời xử lý logout/session expiry để trở về Login.

## 3. Cấu trúc package

```text
home/
├── models/dashboard_data.dart
├── providers/home_provider.dart
├── repositories/
│   ├── home_repository.dart
│   └── analytics_home_repository.dart
├── screens/home_screen.dart
└── widgets/
    ├── prediction_score_card.dart
    ├── quick_action_tile.dart
    └── section_title.dart
```

## 4. Kiến trúc

| Thành phần | Trách nhiệm |
|---|---|
| `DashboardData` | Mô hình dữ liệu đã tổng hợp cho Dashboard |
| `HomeRepository` | Contract duy nhất mà Provider tiêu thụ |
| `AnalyticsHomeRepository` | Adapter kết hợp Analytics và Learning thành DashboardData |
| `HomeProvider` | Trạng thái idle/loading/loaded/error, chống tải đồng thời và bỏ response cũ |
| `HomeScreen` | Container 5 tab, nested Navigator, dashboard tab và điều hướng |
| Home widgets | Các khối UI nhỏ cho prediction, quick actions và heading |

## 5. Luồng tải Dashboard

```text
HomeScreen / Dashboard tab
          │ init hoặc pull-to-refresh
          ▼
HomeProvider.loadDashboard()
          ▼
AnalyticsHomeRepository.loadDashboard()
          ├── AnalyticsRepository.getProgress(LAST_30_DAYS)
          │       └── counters, streak, prediction, daily activity, weak areas
          └── LearningRepository.getProgressSummary()
                  └── due shared/personal flashcards, learned vocabulary
          ▼
DashboardData
          ▼
HomeProvider
          ▼
HomeScreen render
```

Analytics là nguồn tổng hợp chính. Phần Learning summary là dữ liệu bổ sung: nếu request Learning thất bại, Dashboard vẫn có thể hiển thị phần Analytics đã tải. Đây là một phần dữ liệu optional của Dashboard, không phải cơ chế đổi API sang Test Data.

`AnalyticsHomeRepository` diễn giải ngày hoạt động theo timezone `Asia/Ho_Chi_Minh` như hợp đồng Analytics hiện tại. Tên người dùng được truyền qua callback để adapter không cần phụ thuộc trực tiếp vào Auth Provider.

## 6. Quản lý state và điều hướng

`HomeProvider` chia sẻ một Future nếu nhiều lời gọi initial load/refresh đồng thời, giữ RefreshIndicator cho đến khi request thật sự hoàn tất và dùng request revision để bỏ response cũ khi user scope đổi. `resetForUserScopeChange()` xóa DashboardData, error và request đang chạy.

`HomeScreen` sử dụng `IndexedStack` với năm nested Navigator:

1. Trang chủ.
2. Từ vựng.
3. Thi thử.
4. Trợ lý AI.
5. Cá nhân.

Hành vi:
- Chuyển tab thông thường giữ nguyên stack con của tab.
- Chạm lại tab đang chọn sẽ pop về root của tab đó.
- Quick action hoặc yêu cầu điều hướng liên feature có thể yêu cầu tab đích và pop tab đó về root trước khi mở route.
- `FullScreenFlowScope` có thể ẩn bottom navigation trong luồng toàn màn hình như làm bài thi.
- Nếu `AuthSessionProvider.isAuthenticated` chuyển false, Home không render nội dung cá nhân và điều hướng root sang Login.

## 7. Phụ thuộc

- Analytics: progress, score prediction, streak, activities, weak areas.
- Learning: learned/due vocabulary summary.
- Auth: tên người dùng và trạng thái phiên.
- Core Navigation: tab request và full-screen scope.
- Shared widgets: thẻ thống kê, badge, bottom navigation.

## 8. Kiểm thử

Các test:
- `test/features/home/home_provider_test.dart`
- `test/features/home/analytics_home_repository_test.dart`
- `test/features/home_profile_settings_architecture_test.dart`

```powershell
flutter test test/features/home
flutter test test/features/home_profile_settings_architecture_test.dart
```

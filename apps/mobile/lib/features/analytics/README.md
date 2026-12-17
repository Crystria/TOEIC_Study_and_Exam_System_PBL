# Analytics feature

## 1. Tổng quan

`analytics` cung cấp góc nhìn tổng hợp về hoạt động học và kết quả luyện thi của tài khoản đang đăng nhập. Feature trình bày bộ đếm học tập, hoạt động theo thời gian, streak, xu hướng điểm TOEIC, điểm dự đoán, vùng yếu và lịch sử Full Mock Test/Part Practice.

Đây là feature đọc dữ liệu. Các thao tác làm bài thi và đánh giá từ vựng thuộc `mock_test` và `learning`; Analytics đọc dữ liệu đã được Backend ghi nhận hoặc fixture minh họa ở Development.

## 2. Chức năng

- Chọn khoảng thống kê: 7 ngày, 30 ngày hoặc toàn bộ.
- Xem lifetime counters và in-range counters.
- Xem số ngày học liên tiếp và kỷ lục streak.
- Xem xu hướng điểm Listening/Reading/Total.
- Xem điểm TOEIC dự đoán và lý do chưa đủ điều kiện nếu Backend trả về.
- Xem độ chính xác theo Part và các vùng yếu.
- Xem thư viện từ vựng Shared/Personal nếu response cung cấp breakdown.
- Phân trang lịch sử bài thi và luyện tập.

## 3. Cấu trúc package

```text
analytics/
├── data_sources/
│   ├── analytics_data_source.dart
│   ├── remote/api_analytics_data_source.dart
│   └── test_data/analytics_test_data_source.dart
├── models/
│   ├── analytics_dtos.dart
│   └── analytics_models.dart
├── providers/analytics_provider.dart
├── repositories/
│   ├── analytics_repository.dart
│   └── test_data/test_data_analytics_repository.dart
├── screens/analytics_screen.dart
└── services/analytics_api_service.dart
```

## 4. Kiến trúc và thành phần

| Thành phần | Trách nhiệm |
|---|---|
| `AnalyticsScreen` | Render tổng quan, bộ chọn range, chart/card, vùng yếu và lịch sử |
| `AnalyticsProvider` | Quản lý load, refresh, pagination, trạng thái lỗi và request revision |
| `AnalyticsRepository` | Contract truy vấn progress, scores, practices, streak, prediction, weak areas |
| `ApiAnalyticsRepository` | Kiểm tra user scope, gọi remote source và bỏ response cũ sau khi đổi tài khoản |
| `TestDataAnalyticsRepository` | Đọc dữ liệu demo qua Test Data Source, không giả vờ là API response |
| `AnalyticsDataSource` | Hợp đồng lấy domain data từ adapter |
| `ApiAnalyticsDataSource` | Chuyển tiếp đến API service và map DTO sang model |
| `AnalyticsApiService` | HTTP GET/query parameters và parse DTO |
| `analytics_dtos.dart` | Parse/validate JSON response |
| `analytics_models.dart` | Domain/presentation models độc lập transport |

### Model quan trọng

- `AnalyticsTimeRange`: `LAST_7_DAYS`, `LAST_30_DAYS`, `ALL_TIME`.
- `AnalyticsCounters`, `AnalyticsProgress`, `AnalyticsDailyActivity`.
- `AnalyticsScoreTrendPoint`, `AnalyticsFullScores`.
- `AnalyticsWeakArea`, `AnalyticsWeakAreaSummary`.
- `AnalyticsLibraryCounters`, `AnalyticsLibraryBreakdown`.
- `AnalyticsHistoryItem`, `AnalyticsHistoryPage`.
- `AnalyticsStreak`, `AnalyticsPrediction`.

## 5. Luồng dữ liệu

```text
AnalyticsScreen
      │ user action / init
      ▼
AnalyticsProvider.load(range)
      │ gọi song song progress + scores + practices
      ▼
AnalyticsRepository
      │
      ├── ApiAnalyticsRepository
      │      └── ApiAnalyticsDataSource
      │             └── AnalyticsApiService -> ApiClient -> API Gateway
      │
      └── TestDataAnalyticsRepository
             └── AnalyticsTestDataSource -> fixture
```

`AnalyticsApiService` gọi các route tương ứng với `Endpoints.analytics`: progress, scores, practices, streak, prediction và weak areas. Service chỉ phụ trách HTTP và DTO; Repository mới chịu trách nhiệm kiểm tra account scope.

API identity được suy ra từ JWT ở Backend. `ApiAnalyticsRepository` không gửi user ID trong query để chọn dữ liệu tài khoản. Mỗi request chụp user ID và scope revision; nếu tài khoản đổi trước khi response hoàn tất, response bị loại bằng lỗi cancelled.

## 6. State và phân trang

- `AnalyticsStatus`: idle, loading, loaded, error.
- `load()` tăng request revision, hủy hiệu lực các thao tác pagination đang chạy và tải progress/scores/practices đầu tiên.
- `loadMoreScores()` và `loadMorePractices()` lấy trang kế tiếp theo `page`, `size`, nối item và cập nhật metadata.
- `loadMoreScoreTrend()` dùng cursor trong progress model; dữ liệu hợp nhất theo `attemptId` để tránh bản ghi lặp.
- Repository kiểm tra page >= 1, size từ 1 đến 50.
- `resetForUserScopeChange()` làm mất hiệu lực request đang chạy và xóa dữ liệu người dùng trước.

## 7. Diễn giải dữ liệu

- `isIllustrative` xác định response là dữ liệu minh họa. UI hiển thị notice khi true; không được diễn giải số demo thành kết quả thật của học viên.
- Điểm dự đoán là ước tính, không phải điểm chính thức của ETS.
- Vùng yếu có thể trả trạng thái chưa đủ dữ liệu; UI cần giữ trạng thái “chưa khả dụng” thay vì tự tính bằng một sample nhỏ.
- History phân biệt Full và Part bằng `AnalyticsAttemptMode` và `partStats`.

## 8. Phụ thuộc và tích hợp

- Home dùng `AnalyticsHomeRepository` để tổng hợp progress cho Dashboard.
- Mock Test không gọi Analytics để chấm bài; dữ liệu attempt được ghi qua Exam/Mock Test flow rồi Analytics đọc sau.
- Feature yêu cầu Auth API khi chạy Backend, vì dữ liệu Analytics là per-user.

## 9. Kiểm thử

Các test trong `test/features/analytics/` kiểm tra source architecture, DTO parsing, Provider state/pagination và Repository scope. Chạy:

```powershell
flutter test test/features/analytics
```

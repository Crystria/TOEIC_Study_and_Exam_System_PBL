# Mock Test feature

## 1. Tổng quan

`mock_test` quản lý danh mục đề thi TOEIC, cấu trúc Part, việc tạo và thực hiện bài thi Full/Part, lưu câu trả lời, nộp bài, kết quả và lịch sử. Feature tách catalog repository khỏi attempt repository; các Provider làm việc qua interface thay vì biết dữ liệu đến từ API hay Test Data.

## 2. Chức năng

- Tải danh sách đề và cấu trúc Part; lọc Full Test hoặc luyện Part.
- Tạo Full Attempt hoặc Part Attempt.
- Tải lại attempt/session đang diễn ra.
- Hiển thị câu hỏi, passage, audio và hình minh họa.
- Chọn đáp án, lưu từng answer hoặc draft.
- Đánh dấu câu cần xem lại và highlight nội dung Reading.
- Đếm ngược theo deadline; tự nộp khi hết giờ.
- Nộp bài, xem điểm/đáp án/lời giải và lịch sử.

## 3. Quy tắc thi

`MockTestExamRules` định nghĩa:

| Part | Số câu |
|---:|---:|
| 1 | 6 |
| 2 | 25 |
| 3 | 39 |
| 4 | 30 |
| 5 | 30 |
| 6 | 16 |
| 7 | 54 |
| **Tổng** | **200** |

- Full TOEIC: Parts 1–7, 200 câu, 120 phút (`7200` giây).
- Part practice: chọn một hoặc nhiều Part khả dụng; thời lượng từ 5 phút đến 3 giờ (`300–10800` giây).
- Full Attempt chỉ được tạo khi đề có đủ 7 Part, đúng số câu quy định và toàn bộ Part khả dụng.

Các rule được kiểm tra trong repository engine trước khi tạo attempt local/test-data; API mode còn chịu validation của Backend.

## 4. Cấu trúc package

```text
mock_test/
├── data_sources/
│   ├── local/
│   ├── remote/
│   └── test_data/
├── models/
├── providers/
├── repositories/
│   ├── mappers/
│   └── mock_test_attempt_repository_engine.dart
├── requests/
├── screens/
├── services/
└── widgets/
```

## 5. Kiến trúc và thành phần

| Thành phần | Trách nhiệm |
|---|---|
| `MockTestRepository` | Danh mục đề, chi tiết đề và Part structure |
| `ApiMockTestRepository` | API catalog, pagination và scope guard |
| `TestDataMockTestRepository` | Catalog từ Test Data |
| `MockTestAttemptRepository` | Contract cho start/load/save/submit/history/session |
| `ApiMockTestAttemptRepository` | API adapter, delegate engine với remote source |
| `TestDataMockTestAttemptRepository` | Test Data/local implementation của attempt |
| `MockTestAttemptRepositoryEngine` | Quy tắc và workflow attempt được dùng chung phía sau repository implementations |
| `ExamApiService` | HTTP transport cho Exam API |
| `MockTestTakingProvider` | Countdown, questions, answers, flags, highlights và submit state |
| Các provider khác | Chọn đề/Part, lịch sử, history detail, kết quả và lời giải |

### Model chính

- `MockTest`, `TestPart`: catalog.
- `TestAttempt`, `TestAttemptSession`, `TestAttemptQuestion`, `TestAttemptGroup`: phiên làm bài và snapshot câu hỏi.
- `MockTestSubmission`: kết quả nộp bài.
- `TestHistoryItem`, `TestAttemptGroup`: dữ liệu lịch sử/nhóm câu.
- `MockTestExamRules`, `MockTestScoreReference`: quy tắc và tham chiếu điểm.
- `Exam API DTOs`: parse và validate JSON từ Backend.

## 6. Luồng Full/Part Attempt

```text
MockTestSelectScreen
        │ chọn đề
        ▼
SelectTestPartsScreen (nếu luyện theo Part)
        │ tạo attempt
        ▼
MockTestAttemptRepository
        │
        ├── API: ApiMockTestAttemptRepository
        │       └── MockTestAttemptRepositoryEngine
        │              └── Exam API remote data source -> ExamApiService
        │
        └── Test Data: TestDataMockTestAttemptRepository
                └── engine + local Test Data question bank
        ▼
MockTestTakingProvider.loadAttempt(attemptId)
        │ tải session, answers, flags, highlights
        ▼
MockTestTakingScreen
        │ chọn đáp án / lưu draft / review flag / highlight
        ▼
submitAttempt hoặc auto-submit khi deadline hết
        ▼
Submission -> MockTestResultScreen / History
```

API start attempt sử dụng idempotency key được ghi vào `ExamAttemptStartJournal`. Nếu client không chắc request start đã commit hay chưa, journal cho phép phục hồi intent thay vì tạo một attempt khác bằng key mới. API repository yêu cầu remote source; lỗi API không chuyển sang question bank Test Data.

## 7. Lưu state và lifecycle

- `MockTestTakingProvider` quản lý countdown và tính remaining time từ deadline.
- Khi app chuyển inactive/paused, provider yêu cầu lưu draft.
- Khi app resumed, provider reconcile thời gian/attempt; nếu deadline đã qua, flow submit expiry.
- `saveAnswer` và `saveDraft` đi qua Attempt repository.
- Review flags và Reading highlights được load/save qua repository; `ExamAttemptLocalDataSource` lưu dữ liệu local hỗ trợ trải nghiệm.
- Khi account scope thay đổi, repository/provider xóa in-memory attempts, drafts, submissions và request đang chạy, không trộn attempt của hai tài khoản.

## 8. Screens và widgets

Screens nằm trong:

- `screens/test_selection`: chọn đề, chọn Part.
- `screens/test_taking`: màn hình làm bài.
- `screens/test_result`: kết quả và lời giải.
- `screens/test_history`: danh sách và chi tiết lịch sử.

Widgets tách các khối nội dung: header/countdown, điều khiển, Part selector, question navigator, question content, Reading passage, image, audio player, score/result cards và explanation navigator.

## 9. Tích hợp

- Auth xác định user và cung cấp Bearer token.
- API route được khai báo trong `Endpoints.mockTest` và phục vụ qua API Gateway.
- Analytics đọc kết quả thi đã được Backend ghi nhận; Mock Test không tự tạo dashboard analytics.
- Home chỉ cung cấp quick action điều hướng tới chọn đề/lịch sử.

## 10. Kiểm thử

Các test trong `test/features/mock_test/` bao gồm DTO, repository, attempt lifecycle, availability, review flags và Reading passage widget.

```powershell
flutter test test/features/mock_test
```

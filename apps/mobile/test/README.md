# Test – Hướng dẫn và cấu trúc kiểm thử Mobile

## 1. Mục tiêu

`test/` chứa unit tests, widget tests, architecture tests và test support/fixtures cho Flutter Mobile. Test kiểm tra hành vi Provider/Repository/Data Source/DTO, quy tắc dependency, vòng đời account scope và một số UI flow. Test fixtures trong `test/support` chỉ phục vụ test process, không phải runtime repository của ứng dụng.

## 2. Cấu trúc

```text
test/
├── core/
│   ├── config/
│   ├── di/
│   ├── errors/
│   ├── navigation/
│   ├── network/
│   ├── session/
│   └── storage/
├── features/
│   ├── ai_chat/
│   ├── analytics/
│   ├── architecture/
│   ├── auth/
│   ├── home/
│   ├── learning/
│   ├── mock_test/
│   └── profile/
├── support/
│   └── fixtures/
└── widget_test.dart
```

Snapshot branch `mobile` ở commit `ab4611f52618f634463b22d7ea04f5b4d7b18f5c` có 60 file test `*_test.dart`, cùng hai fixture helper trong `test/support/fixtures/`. Số lượng test file có thể thay đổi khi thêm/bớt test.

## 3. Phân lớp kiểm thử

### 3.1. Core tests

Kiểm tra cấu hình environment/Release, dependency composition, lỗi, navigation, API client/endpoints, user-scoped coordinator và secure token storage.

### 3.2. Feature tests

- `ai_chat`: architecture, Test Data data source và Repository.
- `analytics`: Data Source architecture, DTO parsing, Provider state và Repository.
- `auth`: token refresh concurrency, account switch, avatar upload, architecture boundaries, capabilities, request DTO, Auth session lifecycle và transport.
- `home`: aggregation Repository và HomeProvider.
- `learning`: Flashcard Session state/journal/Repository, no-fallback, local state, DTO/requests, Personal Vocabulary, Student Vocabulary, topic provider và offline fixtures.
- `mock_test`: Exam DTO, attempt Repository, availability, lifecycle, review flags và Reading passage widget.
- `profile`: avatar image source và profile avatar flow.
- `architecture`: import boundaries, composition root và dependency constraints liên feature.

### 3.3. Widget tests

`test/widget_test.dart` kiểm tra entry/login UI ở mức ứng dụng. Các feature-specific widget tests nằm cạnh test của feature tương ứng.

### 3.4. Test support fixtures

- `OfflineFixtureLoader` cung cấp allow-list các JSON fixture nội dung Vocabulary/Grammar.
- `OfflineLearningFixtures` parse và validate catalog count, dữ liệu topic, grammar section và ID duy nhất.
- Helper fixture chỉ load dữ liệu nội dung dùng trong test. Progress, session, credential, answer key và attempt state không được lấy từ loader này.

## 4. Quy ước kiểm thử kiến trúc

Architecture tests bảo vệ một số quy tắc quan trọng:

- Provider không import trực tiếp `data_sources`, `storage`, `test_data`, `mock_data`, `services` hoặc AppConfig để tự chọn nguồn dữ liệu.
- Repository không import Screen/Widget.
- Composition root tạo Provider và Repository; Provider không tự khởi tạo Data Source.
- Production dependency graph chỉ dùng API implementations đã được duyệt và không kéo Test Data adapter vào Release import graph.
- Obsolete dependency wrappers không được tái xuất hiện.

Khi thêm file mới, đặt file trong đúng package test; tránh kiểm tra implementation bằng chuỗi source khi có thể kiểm tra behavior qua public contract. Với invariant kiến trúc, source-level assertion có thể được sử dụng có chủ đích.

## 5. Chạy test

Thực hiện từ `apps/mobile`:

```powershell
# Toàn bộ test
flutter test

# Test của một package
flutter test test/features/auth
flutter test test/features/learning

# Core tests
flutter test test/core

# Static analysis
flutter analyze

# Kiểm tra format mà không tự sửa file
 dart format --output=none --set-exit-if-changed lib test
```

Định dạng lại các file đã sửa:

```powershell
dart format lib test
```

Nếu test cần SharedPreferences giả lập, dùng `SharedPreferences.setMockInitialValues(...)` trong `setUp`. Với API Repository tests, có thể dùng Dio `HttpClientAdapter` giả và `SecureKeyValueStore` in-memory để kiểm tra route/body/header mà không gọi Backend thật.

## 6. Kiểm thử bất đồng bộ và account scope

Với thao tác liên quan user/session:

- Tạo request, đổi user hoặc token trước khi release response có kiểm soát (Completer).
- Xác nhận response cũ không ghi state vào user mới.
- Xác nhận token compare-and-set không overwrite hoặc clear login mới.
- Với journal/idempotency, xác nhận retry dùng cùng operation ID và payload; không tạo intent mới khi chưa xác định request cũ đã commit hay chưa.
- Luôn dispose ChangeNotifier/ApiClient/test resources trong tearDown hoặc addTearDown.

## 7. Những khoảng trống cần bổ sung sau commit mới nhất

Commit `ab4611f5` thêm luồng đổi mật khẩu API và form inline ở Settings, nhưng test hiện tại chưa bao phủ đầy đủ feature mới. Đề xuất bổ sung:

1. DTO test cho `ChangePasswordRequestDto.toJson()` đủ đúng 3 trường.
2. `AuthApiService` test xác nhận `POST auth/change-password`, JSON body và Bearer token; endpoint không được đánh dấu public.
3. `ApiAuthRepository` test cho success, lỗi mật khẩu hiện tại, token cleanup và session invalidation callback.
4. Race test: account/token đổi khi request đang chạy thì repository không được xóa token của phiên mới.
5. Widget test `SettingsScreen`: expand/collapse, validator, loading, cancel, thông báo thành công và phản ứng khi AuthSessionProvider bị invalidated.
6. Test failure khi secure storage không đọc/xóa được sau khi Backend đã đổi mật khẩu; cần xác định thông điệp/trạng thái UX mong muốn.

## 8. Phân biệt Test Data và Backend trong test

Test Data tests kiểm tra adapter mô phỏng và fixtures. API tests kiểm tra contract/transport qua fake adapter hoặc Backend test environment. Không dùng Test Data pass để kết luận API thật hoạt động. Khi kiểm thử integration thật, ghi rõ API Gateway/Backend build, environment flags và dữ liệu tài khoản dùng để xác nhận.

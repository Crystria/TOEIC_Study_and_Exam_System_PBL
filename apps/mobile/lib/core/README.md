# Core – Hạ tầng và cơ chế dùng chung của ứng dụng

## 1. Mục đích và phạm vi

`lib/core` chứa các thành phần nền tảng phục vụ nhiều feature. Package này chịu trách nhiệm cấu hình ứng dụng, tạo dependency graph, giao tiếp HTTP, chuẩn hóa lỗi, lưu trữ credential an toàn, điều phối dữ liệu theo tài khoản và một số trạng thái điều hướng cấp ứng dụng.

Core **không** chứa nghiệp vụ TOEIC cụ thể như học từ vựng, quản lý đề thi hay thống kê. Những nghiệp vụ đó thuộc `lib/features/` và được Core cung cấp hạ tầng để vận hành.

## 2. Cấu trúc package

```text
core/
├── config/
│   └── app_config.dart
├── di/
│   ├── app_bootstrap.dart
│   ├── app_dependencies.dart
│   ├── app_feature_dependencies.dart
│   ├── app_feature_graph.dart
│   └── production_feature_dependencies.dart
├── errors/
│   └── app_exception.dart
├── navigation/
│   ├── app_navigation_state.dart
│   └── full_screen_flow_scope.dart
├── network/
│   ├── api_client.dart
│   └── endpoints.dart
├── session/
│   └── user_scoped_data_coordinator.dart
├── storage/
│   ├── grammar_progress_storage.dart
│   ├── token_storage.dart
│   └── vocabulary_progress_storage.dart
└── utils/
    └── media_url_resolver.dart
```

## 3. Các trách nhiệm chính

### 3.1. Cấu hình môi trường – `config/app_config.dart`

`AppConfig` đọc các giá trị compile-time được truyền bằng `--dart-define`, sau đó chuẩn hóa và kiểm tra cấu hình trước khi ứng dụng khởi chạy.

| Biến | Ý nghĩa | Giá trị mặc định / quy tắc |
|---|---|---|
| `APP_ENV` | Môi trường chạy | `development` |
| `API_ENABLED` | Cờ API tổng hợp tương thích lệnh chạy cũ | `false` |
| `API_AUTH_ENABLED` | Bật Auth/Profile API | Kế thừa `API_ENABLED` nếu không khai báo |
| `API_LEARNING_ENABLED` | Bật Learning API | Kế thừa `API_ENABLED` nếu không khai báo |
| `API_MOCK_TEST_ENABLED` | Bật Mock Test API | Kế thừa `API_ENABLED` nếu không khai báo |
| `API_ANALYTICS_ENABLED` | Bật Analytics API | Kế thừa `API_ENABLED` nếu không khai báo |
| `API_BASE_URL` | Base URL của API Gateway | Bắt buộc khi có bất kỳ API feature nào bật |
| `CONNECT_TIMEOUT_MS` | Thời gian chờ kết nối | 15.000 ms |
| `SEND_TIMEOUT_MS` | Thời gian chờ gửi request | 20.000 ms |
| `RECEIVE_TIMEOUT_MS` | Thời gian chờ nhận response | 20.000 ms |

Các feature Learning, Mock Test và Analytics không được bật độc lập khi Auth API đang tắt, vì những luồng này yêu cầu danh tính đã xác thực. URL base chỉ chấp nhận HTTP(S) tuyệt đối; Production yêu cầu HTTPS.

`validateForRelease()` yêu cầu `APP_ENV=production`, cả bốn nhóm API được hỗ trợ đều bật và `API_BASE_URL` dùng HTTPS. AI Chat không nằm trong danh sách API feature này vì có cổng an toàn riêng.

### 3.2. Dependency Injection – `di/`

Core chia việc khởi tạo thành hai lớp:

- `AppDependencies`: tạo dependency hạ tầng dùng chung như `AppConfig`, `TokenStorage` và `ApiClient`.
- `AppFeatureGraph`: hợp đồng tổng hợp các Repository mà tầng bootstrap cần, không tiết lộ lựa chọn Data Source.
- `AppFeatureDependencies`: composition graph cho Development; chọn API hoặc Test Data theo `AppConfig` và chặn Test Data ở Staging/Production/Release.
- `ProductionFeatureDependencies`: graph dành riêng cho Release; chỉ khởi tạo các Repository API đã được duyệt và không import Test Data adapters.
- `app_bootstrap.dart`: tạo Provider tree dùng chung, khởi tạo các Provider, kết nối callbacks và bắt đầu khôi phục phiên đăng nhập.

Luồng khởi tạo:

```text
main.dart / main_release.dart
          │
          ▼
 AppDependencies.fromEnvironment
          │
          ├── AppConfig
          ├── TokenStorage
          └── ApiClient
          │
          ▼
 AppFeatureDependencies hoặc ProductionFeatureDependencies
          │
          ▼
       AppFeatureGraph
          │
          ▼
    startToeicApp()
          │
          ├── Tạo feature Providers
          ├── Tạo UserScopedDataCoordinator
          ├── Bind Auth session invalidation
          ├── Đăng ký MultiProvider
          └── AuthSessionProvider.restoreSession()
```

Provider chỉ nhận Repository contract; Provider không tự chọn API/Test Data và không import trực tiếp Data Source, storage hay service. Quy tắc này được kiểm tra trong nhóm architecture tests.

### 3.3. HTTP client – `network/`

`ApiClient` là Dio wrapper dùng chung cho các API feature. Các service phải truyền path tương đối, không có dấu `/` ở đầu, để giữ nguyên prefix `/api/v1` trong base URL.

Các nhiệm vụ chính:

1. Cấu hình base URL, timeout, JSON content type và adapter kiểm thử.
2. Đọc access token từ `TokenStorage` và thêm Bearer token vào request cần xác thực.
3. Hỗ trợ bỏ gắn token cho endpoint công khai bằng `ApiClient.skipAuthExtraKey`.
4. Khi nhận 401, gọi Auth repository để refresh token; chỉ retry một lần và ghim retry vào đúng access token vừa refresh.
5. Nếu retry vẫn 401, gọi handler để chỉ xóa token pair bị từ chối, tránh xóa nhầm phiên đăng nhập mới.
6. Chuyển Dio/HTTP/timeout/parsing failures thành `AppException`.
7. Chỉ log metadata an toàn ở debug; không log nội dung Authorization token hoặc body nhạy cảm.

`endpoints.dart` tập trung khai báo path của Auth, Learning, Mock Test, Analytics và các nhóm route khác. Việc khai báo route không đồng nghĩa route đó đã được bật hoặc an toàn để gọi; mỗi feature vẫn phải đi qua Repository tương ứng.

### 3.4. Chuẩn hóa lỗi – `errors/app_exception.dart`

`AppException` là mô hình lỗi độc lập với Dio. Các loại lỗi gồm network, timeout, unauthorized, forbidden, notFound, validation, conflict, rateLimited, serviceUnavailable, server, cancelled, parsing và unknown.

Lớp này giữ `code`, `statusCode`, `details`, `retryAfter`, `correlationId` và nguyên nhân để phục vụ xử lý/QA. UI chỉ nên hiển thị `message` đã được chuẩn hóa, không render trực tiếp `details`, stack trace hoặc payload chưa kiểm tra.

### 3.5. Lưu trữ – `storage/`

| Thành phần | Công nghệ | Dữ liệu |
|---|---|---|
| `TokenStorage` | `flutter_secure_storage` | Access token, refresh token và thời điểm hết hạn |
| `VocabularyProgressStorage` | SharedPreferences | Tiến trình từ vựng cục bộ, mục tiêu ngày, tùy chọn nhắc học; phân vùng theo user ID |
| `GrammarProgressStorage` | SharedPreferences | Trạng thái bắt đầu/hoàn thành bài Grammar, revision; phân vùng theo user ID |

`TokenStorage` chỉ xóa bundle credential của ứng dụng, không gọi `deleteAll()`. Các thao tác thay token và xóa có so sánh token để bảo vệ phiên đăng nhập mới khỏi kết quả bất đồng bộ của phiên cũ.

`VocabularyProgressStorage` không tự gán dữ liệu từ khóa legacy cho tài khoản vừa đăng nhập. Dữ liệu cũ được chuyển vào vùng quarantine; chỉ nhập sau khi người dùng xác nhận quyền sở hữu và storage kiểm tra không ghi đè dữ liệu hiện có của tài khoản.

### 3.6. Phân vùng theo tài khoản – `session/user_scoped_data_coordinator.dart`

`UserScopedDataCoordinator` điều phối việc chuyển tài khoản:

1. Tuần tự hóa các lần chuyển scope.
2. Reset state trong bộ nhớ của các Provider/Repository qua callback.
3. Bind user ID vào local vocabulary storage.
4. Chạy các callback nạp dữ liệu của tài khoản mới.
5. Không xóa dữ liệu đã lưu của tài khoản khác.

Các Repository có dữ liệu riêng theo user cũng giữ revision/scope guard. Response đến muộn sau khi user thay đổi sẽ bị bỏ, không ghi đè state của tài khoản hiện tại.

### 3.7. Điều hướng và media – `navigation/`, `utils/`

- `AppNavigationState` cung cấp `ValueNotifier` để yêu cầu chuyển tab từ feature khác và theo dõi các route cần ẩn bottom navigation.
- `FullScreenFlowScope` đăng ký/hủy một route full-screen theo lifecycle animation; owner token giúp nhiều route có thể cùng quản lý trạng thái.
- `MediaUrlResolver` kiểm tra URL HTTP(S) và chỉ chuyển `localhost`, `127.0.0.1`, `::1` thành `10.0.2.2` trên Android Emulator. Utility này không phải URL resolver chung cho mọi môi trường; thiết bị thật vẫn cần host/IP có thể truy cập.

## 4. Các nguyên tắc thiết kế

- **Composition root:** lựa chọn implementation chỉ diễn ra ở `di/`, không diễn ra bên trong Screen/Provider.
- **Contract-first:** feature tiêu thụ Repository interface, không lệ thuộc transport cụ thể.
- **Secure credential storage:** token chỉ nằm trong secure storage.
- **Fail closed:** các feature không có backend an toàn/được duyệt phải trả trạng thái unavailable thay vì tự rơi sang mock data trong Release.
- **User scope isolation:** state trong bộ nhớ và local data được phân vùng theo tài khoản.
- **No hidden fallback:** lỗi API không được tự chuyển sang fixture để giả lập thành công.

## 5. Các entry point

| Entry point | Mục đích |
|---|---|
| `lib/main.dart` | Entry point thông thường; Development dùng graph chọn theo flags, AOT Release được kiểm tra và dùng Production graph |
| `lib/main_release.dart` | Entry point Production chuyên biệt; kiểm tra config trước khi tạo ứng dụng và không đưa Test Data graph vào import graph |

## 6. Kiểm thử liên quan

Các kiểm thử Core nằm trong `test/core/`:

- `config/`: parse môi trường, validate flags và Release config.
- `di/`: xác nhận graph tạo đúng API repositories và production graph không import Test Data.
- `errors/`: kiểm tra chuẩn hóa AppException.
- `navigation/`: trạng thái chuyển tab/full-screen.
- `network/`: request, token interceptor, refresh/retry, endpoint paths.
- `session/`: chuyển user scope, reset và load callbacks.
- `storage/`: secure token bundle, compare-and-set và xóa credential có điều kiện.

Chạy từ `apps/mobile`:

```powershell
flutter test test/core
flutter analyze
```

## 7. Ranh giới trách nhiệm

Core không nên import Screen/Widget của feature. Feature có thể dùng Core qua API hạ tầng đã công bố, nhưng không nên tự tạo một ApiClient hoặc TokenStorage độc lập. Nếu cần thêm dependency dùng chung, hãy mở rộng composition root/contract ở Core thay vì inject trực tiếp implementation vào nhiều feature.

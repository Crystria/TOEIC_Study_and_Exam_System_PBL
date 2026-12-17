# TOEIC Mobile – Flutter Application

Ứng dụng di động hỗ trợ học tập và luyện thi TOEIC Listening & Reading (L&R), được phát triển bằng Flutter. Source được tổ chức theo các feature package; trạng thái giao diện sử dụng Provider; nghiệp vụ và truy cập dữ liệu được tách qua Repository, Data Source và Service.

> **Source dùng để biên soạn:** branch `mobile`, commit `ab4611f52618f634463b22d7ea04f5b4d7b18f5c` (`feat: Thay đổi mật khẩu`, 17/12/2026). README này mô tả cấu trúc và hành vi đã kiểm tra ở commit đó. Khi branch có commit mới, cần rà soát lại các luồng API và lệnh build trước khi coi tài liệu là cập nhật.

## 1. Tổng quan

### 1.1. Các nhóm chức năng

| Feature | Chức năng chính | Ghi chú về dữ liệu |
| --- | --- | --- |
| **Auth** | Đăng ký, xác minh email, đăng nhập, khôi phục phiên, đăng xuất, đổi mật khẩu. | API Auth đăng nhập bằng email; API chưa hỗ trợ đặt lại mật khẩu. Development có Test Data riêng. |
| **Home** | Dashboard tổng hợp hoạt động học, số từ đã học, streak, điểm TOEIC dự đoán và vùng yếu. | Tổng hợp Analytics và Learning; một số thông tin Learning là dữ liệu bổ sung. |
| **Learning** | Từ vựng theo chủ đề, thư viện từ vựng học viên, từ vựng cá nhân, Flashcard Session, Grammar và tiến trình học. | API và Test Data được chọn tại Composition Root; Flashcard Session và Personal Vocabulary cần Learning API. |
| **Mock Test** | Chọn đề, thi TOEIC Full hoặc luyện theo Part, lưu câu trả lời, nộp bài, xem kết quả và lịch sử. | Có Repository cho API và Test Data; dữ liệu phiên thi được quản lý theo tài khoản. |
| **Analytics** | Thống kê tiến độ, hoạt động theo thời gian, streak, xu hướng điểm, dự đoán TOEIC, vùng yếu và lịch sử. | API hoặc Test Data tùy cấu hình môi trường. |
| **AI Chat** | Hội thoại, lịch sử hội thoại, đổi tên/xóa cuộc trò chuyện và ngữ cảnh học tập. | Backend AI đang bị khóa bởi security gate. Chỉ Development không phải Release mới dùng Test Data; Staging/Production/Release fail-closed. |
| **Profile** | Xem/cập nhật hồ sơ, ảnh đại diện, cài đặt học tập, đổi mật khẩu và đăng xuất. | Hồ sơ/ảnh/đổi mật khẩu đi qua Auth Repository; mục tiêu và tùy chọn nhắc học hiện được lưu cục bộ. |

### 1.2. Luồng học từ vựng hiện hành

Luồng học từ vựng theo chủ đề dùng **Flashcard Session** với hai mode:

- `NEW`: các từ mới chưa có tiến trình học.
- `REVIEW`: các từ đến hạn ôn tập.

Người học chọn số lượng từ 1–50 (mặc định 10). Trong Session, người học đánh giá mức độ ghi nhớ bằng quality `1`, `3` hoặc `5`; sau phần Flashcard, ứng dụng chuyển sang Quiz được Backend tạo cùng Session. Session được lưu trên Backend và có cơ chế khôi phục giao dịch đang thực hiện.

Không nên xem các fixture hoặc tên file Test Data cũ có chữ `quick_quiz` là bằng chứng cho thấy Quick Quiz cũ vẫn là luồng học chính. Source UI hiện tại điều hướng tới Flashcard Session. Các chức năng ôn tổng hợp nhiều chủ đề nếu cần phát triển phải được xem là nghiệp vụ riêng, không tự động quy đổi thành Session theo một `topicId`.

## 2. Kiến trúc ứng dụng

### 2.1. Các lớp chính

| Lớp | Thành phần | Trách nhiệm |
| --- | --- | --- |
| **Presentation** | Screens, Widgets | Hiển thị UI, nhận thao tác và điều hướng. |
| **State management** | Providers (`ChangeNotifier`) | Quản lý trạng thái tải, dữ liệu, lỗi, thao tác và thông báo UI. |
| **Domain boundary** | Repository contracts, domain models | Định nghĩa dữ liệu và nghiệp vụ mà Provider cần; không phụ thuộc HTTP/UI. |
| **Data access** | Repository implementations, Data Sources | Chọn/điều phối nguồn dữ liệu, xác thực ngữ cảnh tài khoản, ánh xạ DTO sang model. |
| **Transport** | Services, `ApiClient`, Dio | Tạo HTTP request, serialize/parse payload và chuẩn hóa lỗi transport. |
| **Composition Root** | `core/di/*`, entry points | Khởi tạo dependency graph, chọn API/Test Data và cung cấp Provider vào widget tree. |
| **Local infrastructure** | Secure Storage, Shared Preferences, journals | Lưu token, tiến trình cục bộ và trạng thái giao dịch cần khôi phục. |

### 2.2. Nguyên tắc phụ thuộc

- Screen phụ thuộc Provider và các thành phần UI dùng chung, không tự tạo HTTP client.
- Provider phụ thuộc Repository contract; Provider không tự chọn API hay Test Data Data Source.
- Repository điều phối nghiệp vụ, kiểm tra user scope, phân trang, xử lý cache/journal khi cần.
- API Data Source gọi Service; Service dùng `ApiClient` dùng chung.
- Test Data Data Source là adapter phục vụ Development/test, không phải fallback tự động khi API lỗi.
- Composition Root là nơi duy nhất chọn implementation cho các Repository.
- Repository không import Screens/Widgets; Provider không import Data Sources, Services hoặc `test_data` trực tiếp. Các ranh giới này có architecture tests bảo vệ.

### 2.3. Sơ đồ khởi động và phân tầng

```mermaid
flowchart TD
    A[main.dart hoặc main_release.dart] --> B[AppDependencies]
    B --> C[AppConfig + TokenStorage + ApiClient]
    C --> D{Chọn Feature Graph}
    D -->|Development| E[AppFeatureDependencies]
    D -->|Release| F[ProductionFeatureDependencies]
    E --> G[startToeicApp]
    F --> G
    G --> H[UserScopedDataCoordinator]
    G --> I[Providers + MultiProvider]
    I --> J[AuthGate / Login / Home]
    H --> K[Bind hoặc reset dữ liệu theo user]
```

Khi một feature gọi API, luồng dữ liệu thường đi theo chuỗi:

```mermaid
flowchart LR
    A[Screen] --> B[Provider]
    B --> C[Repository]
    C --> D[API Data Source]
    D --> E[Feature Service]
    E --> F[ApiClient / Dio]
    F --> G[API Gateway / Backend]
    G --> F --> E --> D --> C --> B --> A
```

Với Test Data, Repository dùng Test Data Data Source/fixture thay vì API Data Source. Việc chọn nguồn diễn ra khi tạo Feature Graph, không diễn ra trong Screen hoặc Provider.

## 3. Cấu trúc thư mục

```text
apps/mobile/
├── lib/
│   ├── app.dart
│   ├── main.dart
│   ├── main_release.dart
│   ├── core/
│   │   ├── config/       # App environment, feature flags, validation
│   │   ├── di/           # Application dependencies và feature graph
│   │   ├── errors/       # AppException dùng chung
│   │   ├── navigation/   # Tab request và full-screen route scope
│   │   ├── network/      # ApiClient, endpoints, interceptor
│   │   ├── session/      # Chuyển user scope và reset state
│   │   ├── storage/      # Secure token và local progress storage
│   │   └── utils/        # Media URL resolver
│   ├── features/
│   │   ├── ai_chat/
│   │   ├── analytics/
│   │   ├── auth/
│   │   ├── home/
│   │   ├── learning/
│   │   ├── mock_test/
│   │   └── profile/
│   ├── shared/
│   │   ├── models/
│   │   └── widgets/
│   └── theme/
├── test/
│   ├── core/
│   ├── features/
│   ├── support/
│   └── widget_test.dart
├── test_data/
├── android/
├── ios/
├── pubspec.yaml
└── pubspec.lock
```

### 3.1. Tài liệu package chi tiết

Các README dưới đây mô tả riêng trách nhiệm, thành phần, luồng xử lý và kiểm thử từng package:

- [Core](lib/core/README.md)
- [Features – tổng quan](lib/features/README.md)
  - [AI Chat](lib/features/ai_chat/README.md)
  - [Analytics](lib/features/analytics/README.md)
  - [Auth](lib/features/auth/README.md)
  - [Home](lib/features/home/README.md)
  - [Learning](lib/features/learning/README.md)
  - [Mock Test](lib/features/mock_test/README.md)
  - [Profile](lib/features/profile/README.md)
- [Shared](lib/shared/README.md)
- [Test](test/README.md)

## 4. Composition Root và quản lý môi trường dữ liệu

### 4.1. Entry points

| Entry point | Mục đích | Dependency graph |
| --- | --- | --- |
| `lib/main.dart` | Chạy Development; khi build AOT Release, nhánh `kReleaseMode` chuyển sang graph Production. | `AppFeatureDependencies` trong Development; `ProductionFeatureDependencies` trong Release mode. |
| `lib/main_release.dart` | Entry point riêng cho APK Release. | Chỉ import và sử dụng `ProductionFeatureDependencies`; kiểm tra cấu hình trước `runApp()`. |

`startToeicApp()` trong `core/di/app_bootstrap.dart` tạo các local storage/repository/provider cần thiết, kết nối callback invalidation của Auth, đăng ký `MultiProvider`, khởi chạy `ToeicMobileApp` và yêu cầu `AuthSessionProvider.restoreSession()` sau frame đầu tiên.

### 4.2. Chính sách chọn nguồn dữ liệu

| Feature | Development, API tắt | Development, API bật | Production/Release |
| --- | --- | --- | --- |
| Auth | `TestDataAuthRepository` | `ApiAuthRepository` | `ApiAuthRepository` |
| Learning nội dung/Grammar | `TestDataLearningRepository` | `ApiLearningRepository` | `ApiLearningRepository` |
| Student Vocabulary | Test Data adapter | API repository | API repository |
| Flashcard Session | Unavailable | API repository | API repository |
| Personal Vocabulary | Unavailable | API repository | API repository |
| Analytics | Test Data repository | API repository | API repository |
| Mock Test/Attempts | Test Data repositories | API repositories | API repositories |
| AI Chat | Test Data + local storage nếu Development và không phải Release | Vẫn là Test Data độc lập | Unavailable repository |

**Lưu ý:** bật API cho một feature không làm AI Chat tự động dùng Backend. Flashcard Session và Personal Vocabulary không có Test Data fallback khi Learning API tắt. API bị lỗi cũng không khiến Repository âm thầm chuyển sang fixture.

### 4.3. User-scoped data

`UserScopedDataCoordinator` điều phối chuyển đổi tài khoản:

1. Khi user đăng nhập/khôi phục phiên thành công, Coordinator reset state đang giữ trong bộ nhớ.
2. Tiến trình local được bind theo `userId`.
3. Các callback của Repository/Provider được reset để vô hiệu hóa request cũ và cache của tài khoản trước.
4. Những dữ liệu cần nạp lại được load cho user hiện tại.
5. Khi đăng xuất hoặc mất phiên, dữ liệu bộ nhớ được reset và local storage được unbind; dữ liệu đã lưu của tài khoản khác không bị xóa.

Vocabulary progress được lưu theo user. Dữ liệu từ khóa legacy chưa gắn tài khoản được cách ly và chỉ được nhập sau khi người dùng xác nhận quyền sở hữu; ứng dụng không tự gán dữ liệu cũ cho tài khoản đăng nhập đầu tiên.

## 5. Các feature

### 5.1. Auth

- Đăng ký, yêu cầu gửi lại email xác minh, xác minh email, đăng nhập, khôi phục phiên và đăng xuất.
- Access/refresh token được lưu qua `TokenStorage` và `SecureAuthLocalDataSource`.
- `ApiClient` gắn Bearer token; khi request xác thực nhận `401`, Auth Repository phối hợp refresh theo cơ chế single-flight, sau đó chỉ retry request một lần với token vừa refresh.
- Có cập nhật thông tin hồ sơ, upload avatar qua luồng presign → upload object storage → confirm và đổi mật khẩu.
- API Auth hiện đăng nhập bằng email, chưa hỗ trợ username login và chưa hỗ trợ password reset. Không mô tả chức năng reset password Test Data như API capability.
- Sau khi đổi mật khẩu thành công, luồng API xử lý invalidation phiên/token; giao diện yêu cầu đăng nhập lại khi phiên hiện tại bị thu hồi.

### 5.2. Home

- Dashboard không tự gọi API trực tiếp.
- `AnalyticsHomeRepository` tổng hợp Analytics progress và Learning progress summary thành `DashboardData`.
- `HomeProvider` quản lý trạng thái tải/lỗi và chống trùng request tải Dashboard.
- Dashboard có quick actions điều hướng tới Vocabulary, Grammar, Mock Test, Analytics và lịch sử bài thi.

### 5.3. Learning

- **Shared vocabulary:** danh sách chủ đề, nội dung từ, tiến trình học viên, từ yêu thích, chủ đề yêu thích, lịch sử truy cập và trạng thái viewed/learned/quality.
- **Personal vocabulary:** tạo/sửa/xóa chủ đề và từ vựng cá nhân. API Repository có journal cho thao tác tạo để khôi phục request chưa được xác nhận.
- **Flashcard Session:** tạo/lấy/tiếp tục/hủy/nộp Session theo `topicId`, `scope`, `mode`, `limit`; từng đánh giá được lưu Backend trước khi chuyển thẻ. Journal hỗ trợ phục hồi create/submit khi request gặp lỗi mạng không xác định.
- **Quiz:** dữ liệu quiz được trả cùng Flashcard Session; hỗ trợ các hướng câu hỏi `MEANING_CONFIRMATION` và `WORD_TO_MEANING`, mỗi câu có 2–4 đáp án.
- **Grammar:** tải danh sách/nội dung bài học, đánh dấu bắt đầu/hoàn thành và quản lý bài Grammar cá nhân.
- **Local Learning state:** daily goal, reminder preference và một số tiến trình được lưu local theo user thông qua Shared Preferences. Việc ghi local daily-goal từ Flashcard Session là best-effort, không thay thế dữ liệu review chính thức ở Backend.

### 5.4. Mock Test

- Danh mục đề và cấu trúc Part được tải qua Mock Test Repository.
- Hỗ trợ Full Test 200 câu trong 120 phút và luyện một hoặc nhiều Part.
- Cấu trúc 200 câu theo quy tắc hiện tại: Part 1: 6; Part 2: 25; Part 3: 39; Part 4: 30; Part 5: 30; Part 6: 16; Part 7: 54.
- Luyện theo Part yêu cầu ít nhất một Part hợp lệ và thời lượng từ 5 phút đến 3 giờ.
- Attempt hỗ trợ tải phiên, khôi phục câu trả lời, đồng hồ đếm ngược theo deadline, lưu/nộp bài, tự nộp khi hết giờ và xem kết quả/lịch sử.
- Có review flags cho câu cần xem lại và Reading highlights theo group.
- `MockTestAttemptRepositoryEngine` dùng chung luồng nghiệp vụ cho API và Test Data; implementation được chọn tại Composition Root.

### 5.5. Analytics

- Hỗ trợ các khoảng thống kê 7 ngày, 30 ngày và toàn bộ thời gian.
- Tổng hợp hoạt động học, vocabulary/grammar, số lần thi/luyện, streak, xu hướng điểm TOEIC, điểm dự đoán, vùng yếu và lịch sử Full Test/Part Practice.
- Provider quản lý pagination của lịch sử, trạng thái tải và vô hiệu hóa response cũ khi phạm vi request thay đổi.
- Test Data có đánh dấu `isIllustrative`; UI hiển thị thông báo dữ liệu minh họa, không trình bày như dữ liệu thật từ Backend.

### 5.6. AI Chat

- Quản lý danh sách hội thoại, nội dung tin nhắn, usage preview, quota UI và các context liên kết từ Grammar/Mock Test.
- Development không phải Release dùng fixture và local storage tách theo user; đây là phản hồi mô phỏng, không phải mô hình AI đang chạy.
- `backendIntegrationSafetyPassed` hiện là `false`. Staging/Production/Release dùng `UnavailableAiChatRepository` và không đọc fixture/local mock làm fallback.
- Không có `API_AI_CHAT_ENABLED`; không tự thêm flag này nếu chưa hoàn thành security review và triển khai API Repository được duyệt.

### 5.7. Profile

- Hiển thị thông tin user, chỉnh sửa tên/số điện thoại, cập nhật ảnh đại diện, đổi mật khẩu, cài đặt review reminder và đăng xuất.
- Avatar được chọn qua system photo picker; giới hạn upload 2 MiB và định dạng JPEG/PNG/WebP trước khi gửi API.
- Email hiện không chỉnh sửa từ UI vì Backend chưa hỗ trợ endpoint thay đổi email.
- Reminder setting hiện là một tùy chọn được lưu local; không đồng nghĩa ứng dụng đã đăng ký thông báo định kỳ với hệ điều hành.

## 6. Core infrastructure

| Package | Vai trò |
| --- | --- |
| `core/config` | `AppEnvironment`, `AppConfig`, đọc `--dart-define`, validate feature flags và Release config. |
| `core/di` | `AppDependencies`, `AppFeatureGraph`, Development/Production Feature Dependencies và bootstrap. |
| `core/network` | `ApiClient`, endpoint constants, Bearer interceptor, refresh/retry handling và logging an toàn ở debug. |
| `core/errors` | Chuẩn hóa HTTP/Dio/timeout/parsing thành `AppException` dùng chung. |
| `core/session` | Điều phối reset và bind dữ liệu khi tài khoản thay đổi. |
| `core/storage` | Secure token bundle, vocabulary progress và grammar progress. |
| `core/navigation` | Yêu cầu chuyển tab và ẩn bottom navigation trong full-screen flow. |
| `core/utils` | Chuẩn hóa media URL, gồm ánh xạ localhost sang host machine trên Android Emulator. |

`ApiClient` dùng Dio với timeout cấu hình được. API path phải là relative path không có dấu `/` ở đầu để giữ nguyên prefix trong `API_BASE_URL`. `AppException` phân loại các lỗi mạng, timeout, unauthorized, validation, conflict, rate limit, server, parsing và các trường hợp khác; không hiển thị raw diagnostic/cause cho người dùng.

## 7. Yêu cầu môi trường

| Thành phần | Yêu cầu |
| --- | --- |
| Flutter SDK | Flutter stable tương thích với Dart SDK khai báo trong project. |
| Dart SDK | `>=3.13.5 <4.0.0` theo `pubspec.yaml`. |
| Android toolchain | Android SDK, Platform/Build Tools và Android Emulator nếu chạy giả lập. |
| Java/JDK | JDK 17 theo cấu hình Android Gradle/Kotlin JVM target. |
| Thiết bị | Android Emulator hoặc Android device đã bật Developer options/USB debugging. |
| IDE | VS Code hoặc Android Studio. |
| Git | Clone/cập nhật repository. |

Kiểm tra môi trường:

```powershell
flutter --version
flutter doctor -v
adb version
adb devices
```

## 8. Dependencies chính

Các phiên bản dưới đây lấy từ `apps/mobile/pubspec.yaml` tại commit được ghi ở đầu tài liệu. `pubspec.lock` là căn cứ phân giải phiên bản thực tế.

| Package | Version constraint | Mục đích |
| --- | ---: | --- |
| `provider` | `^6.1.5+1` | State management và cung cấp dependency cho widget tree. |
| `dio` | `^5.11.1` | HTTP transport. |
| `shared_preferences` | `^2.5.6` | Local preferences/progress không nhạy cảm. |
| `flutter_secure_storage` | `^11.2.0` | Lưu token bundle. |
| `image_picker` | `^1.2.4` | Chọn ảnh đại diện từ thiết bị. |
| `just_audio` | `^0.10.6` | Phát audio từ vựng và audio bài thi. |
| `flutter_markdown_plus` | `^1.0.12` | Render Markdown content. |
| `markdown` | `^7.3.1` | Markdown parsing. |
| `cupertino_icons` | `^2.0.0` | Cupertino icon set. |
| `flutter_test` | Flutter SDK | Unit/widget tests. |
| `flutter_lints` | `^6.0.0` | Dart/Flutter lint rules. |

Không cần cài từng package thủ công; `flutter pub get` sẽ giải quyết dependencies từ `pubspec.yaml` và `pubspec.lock`.

## 9. Cài đặt

Chạy từ repository root:

```powershell
Set-Location apps/mobile
flutter doctor -v
flutter pub get
```

Xem dependency graph:

```powershell
flutter pub deps
```

## 10. Cấu hình Backend API

### 10.1. Feature flags

| Build define | Chức năng | Default/Quy tắc |
| --- | --- | --- |
| `APP_ENV` | `development`, `staging`, `production` | `development` |
| `API_BASE_URL` | Base URL tuyệt đối của API Gateway, thông thường kết thúc bằng `/api/v1` | Rỗng; bắt buộc khi bật bất kỳ API feature nào |
| `API_ENABLED` | Legacy global fallback cho các feature flag không khai báo riêng | `false` |
| `API_AUTH_ENABLED` | Auth/Profile API | Kế thừa `API_ENABLED` nếu không khai báo |
| `API_LEARNING_ENABLED` | Learning API | Kế thừa `API_ENABLED` nếu không khai báo |
| `API_MOCK_TEST_ENABLED` | Mock Test/Exam API | Kế thừa `API_ENABLED` nếu không khai báo |
| `API_ANALYTICS_ENABLED` | Analytics API | Kế thừa `API_ENABLED` nếu không khai báo |
| `CONNECT_TIMEOUT_MS` | Connection timeout | `15000` |
| `SEND_TIMEOUT_MS` | Request-send timeout | `20000` |
| `RECEIVE_TIMEOUT_MS` | Response-receive timeout | `20000` |

Các feature flag nhận `true`/`false` hoặc `1`/`0`. Auth phải bật khi bật Learning, Mock Test hoặc Analytics. Nếu bật API nhưng thiếu `API_BASE_URL`, cấu hình sẽ bị từ chối.

**AI Chat không có feature flag API.** Tích hợp AI Backend có cổng kiểm tra bảo mật độc lập.

### 10.2. Khởi động Backend local

Tại repository root, nếu sử dụng cấu hình Compose tích hợp của monorepo:

```powershell
Set-Location <repository-root>
docker compose -f docker-compose.yml -f docker-compose.apps.yml up -d --build
```

Kiểm tra các service:

```powershell
docker compose -f docker-compose.yml -f docker-compose.apps.yml ps
```

Theo cấu hình Compose của repository ở commit được rà soát, API Gateway dùng port `3000`; media public endpoint có thể được expose qua MinIO port `19000`. Kiểm tra `.env`, health status và tài liệu Backend trước khi chạy Mobile. Compose tích hợp này không khởi chạy AI chatbot Python service.

Xem log Gateway:

```powershell
docker compose -f docker-compose.yml -f docker-compose.apps.yml logs -f api-gateway
```

### 10.3. API URL theo thiết bị

| Môi trường | Ví dụ `API_BASE_URL` |
| --- | --- |
| Android Emulator | `http://10.0.2.2:3000/api/v1` |
| Android thật cùng LAN | `http://<LAN-IP-may-backend>:3000/api/v1` |
| Staging/Production | `https://<api-domain>/api/v1` |

`10.0.2.2` là địa chỉ Android Emulator dùng để truy cập máy host; không dùng trên thiết bị thật. Trên điện thoại thật, thay bằng IP LAN hoặc domain mà thiết bị truy cập được. `localhost` trên điện thoại luôn trỏ về chính điện thoại.

## 11. Chạy ứng dụng

### 11.1. Development/Test Data mặc định

Từ `apps/mobile`:

```powershell
flutter run -t lib/main.dart
```

Mặc định `APP_ENV=development`, tất cả feature API flags đều tắt. Các feature có Test Data adapter sử dụng dữ liệu mô phỏng/local theo graph Development. Những tính năng không có Test Data adapter riêng (ví dụ Flashcard Session và Personal Vocabulary) sẽ báo không khả dụng thay vì giả lập thành công.

Chọn thiết bị cụ thể:

```powershell
flutter devices
flutter run -d <device-id> -t lib/main.dart
```

### 11.2. Development kết nối Backend API

Khởi động Backend trước. Ví dụ với Android Emulator:

```powershell
flutter run -t lib/main.dart `
  --dart-define=APP_ENV=development `
  --dart-define=API_BASE_URL=http://10.0.2.2:3000/api/v1 `
  --dart-define=API_AUTH_ENABLED=true `
  --dart-define=API_LEARNING_ENABLED=true `
  --dart-define=API_MOCK_TEST_ENABLED=true `
  --dart-define=API_ANALYTICS_ENABLED=true
```

Với Android device thật, thay `10.0.2.2` bằng IP LAN của máy chạy Backend:

```powershell
flutter run -t lib/main.dart `
  --dart-define=APP_ENV=development `
  --dart-define=API_BASE_URL=http://192.168.1.10:3000/api/v1 `
  --dart-define=API_AUTH_ENABLED=true `
  --dart-define=API_LEARNING_ENABLED=true `
  --dart-define=API_MOCK_TEST_ENABLED=true `
  --dart-define=API_ANALYTICS_ENABLED=true
```

Đây là Development build kết nối bốn nhóm Backend API. AI Chat vẫn là Test Data local trong Development; nó không gửi request tới AI Backend.

## 12. Build APK

### 12.1. Debug APK – Backend local

```powershell
flutter build apk --debug -t lib/main.dart `
  --dart-define=APP_ENV=development `
  --dart-define=API_BASE_URL=http://10.0.2.2:3000/api/v1 `
  --dart-define=API_AUTH_ENABLED=true `
  --dart-define=API_LEARNING_ENABLED=true `
  --dart-define=API_MOCK_TEST_ENABLED=true `
  --dart-define=API_ANALYTICS_ENABLED=true
```

APK đầu ra:

```text
build/app/outputs/flutter-apk/app-debug.apk
```

Cài APK lên thiết bị đang kết nối:

```powershell
adb install -r build/app/outputs/flutter-apk/app-debug.apk
```

Đối với điện thoại thật, thay URL `10.0.2.2` bằng IP LAN có thể truy cập.

### 12.2. Release APK

Release dùng entry point `lib/main_release.dart`. `AppConfig.validateForRelease()` yêu cầu:

- `APP_ENV=production`.
- Auth, Learning, Mock Test và Analytics API đều được bật.
- `API_BASE_URL` là URL HTTPS tuyệt đối.
- Không sử dụng Test Data graph.
- AI Chat tiếp tục sử dụng `UnavailableAiChatRepository` cho tới khi security gate được phê duyệt.

Ví dụ:

```powershell
flutter build apk --release -t lib/main_release.dart `
  --dart-define=APP_ENV=production `
  --dart-define=API_BASE_URL=https://<api-domain>/api/v1 `
  --dart-define=API_AUTH_ENABLED=true `
  --dart-define=API_LEARNING_ENABLED=true `
  --dart-define=API_MOCK_TEST_ENABLED=true `
  --dart-define=API_ANALYTICS_ENABLED=true
```

APK đầu ra:

```text
build/app/outputs/flutter-apk/app-release.apk
```

Không dùng HTTP hoặc `10.0.2.2` cho Release. Dùng HTTPS domain mà thiết bị cài APK có thể truy cập.

### 12.3. Ký APK Release

Cấu hình Android không dùng debug signing key cho Release. Khi chưa có keystore và `android/key.properties`, APK có thể chưa được ký đúng để phân phối/cập nhật.

Ví dụ cấu hình `apps/mobile/android/key.properties`:

```properties
storeFile=app/upload-keystore.jks
storePassword=<keystore-password>
keyAlias=<key-alias>
keyPassword=<key-password>
```

Đặt keystore ở vị trí an toàn và xác nhận `storeFile` được tính tương đối từ thư mục `apps/mobile/android`. Không commit `key.properties`, keystore, mật khẩu hay signing credentials lên Git. Không truyền credential qua `--dart-define`.

## 13. Kiểm tra chất lượng và test

Từ `apps/mobile`:

```powershell
flutter analyze
flutter test
dart format --output=none --set-exit-if-changed lib test
```

- `flutter analyze`: kiểm tra static analysis.
- `flutter test`: chạy unit, provider, repository, DTO, architecture và widget tests.
- `dart format --output=none --set-exit-if-changed lib test`: xác nhận code đã được format mà không ghi lại file.

Test suite tại commit tham chiếu có 60 file `*_test.dart`, gồm kiểm thử Core, từng feature, dependency boundary, offline fixture và widget. Số lượng có thể thay đổi theo commit.

Kiểm thử UI qua Appium/pytest được hướng dẫn tại [QA Mobile – Appium](../../qa/mobile/appium/README.md). Tổng quan tài liệu QA: [QA Documentation](../../qa/README.md).

Chi tiết phạm vi test, fixtures và test support: [test/README.md](test/README.md).

## 14. Giới hạn và lưu ý nghiệp vụ hiện tại

| Khu vực | Giới hạn đã xác nhận |
| --- | --- |
| AI Chat | Backend integration chưa được duyệt; Release không dùng Test Data fallback. |
| Auth | API login email-only; API password reset chưa được hỗ trợ. Change Password đã có API flow. |
| Profile | Không hỗ trợ đổi email qua ứng dụng tại thời điểm source được rà soát. |
| Learning – Flashcard | Flashcard Session cần Learning API; không có Test Data Session fallback. |
| Learning – Personal Vocabulary | CRUD cá nhân cần Learning API; khi API tắt, repository được cấu hình Unavailable. |
| Daily goal/reminder | Preference và một phần tiến trình được lưu local theo user; reminder toggle chưa tự tạo lịch thông báo hệ điều hành. |
| Dashboard | Một số chỉ số cần Analytics API; Learning summary là phần dữ liệu bổ sung và có thể không có khi Learning request lỗi. |
| Release | Bắt buộc HTTPS và đầy đủ bốn API feature flags; không dùng Development/Test Data graph. |

Các giới hạn này phản ánh implementation ở commit tham chiếu, không phải cam kết Backend sẽ luôn giữ nguyên.

## 15. Troubleshooting

| Hiện tượng | Nguyên nhân/cách xử lý |
| --- | --- |
| `flutter pub get` thất bại | Kiểm tra Internet, Flutter/Dart SDK và `pubspec.lock`; sau đó chạy lại `flutter pub get`. |
| Không nhận thiết bị | Chạy `flutter devices`, `adb devices`; khởi động Emulator hoặc bật USB debugging. |
| Emulator không kết nối API | Dùng `10.0.2.2`, kiểm tra Gateway và port `3000`; không dùng `localhost`. |
| Điện thoại thật không kết nối API | Dùng IP LAN/domain truy cập được, kiểm tra cùng mạng, firewall và port Gateway. |
| `api_disabled` | Truyền đúng `--dart-define` cho feature cần gọi API. |
| Learning/Mock Test/Analytics không khởi tạo | Bật `API_AUTH_ENABLED=true` cùng feature flag tương ứng; kiểm tra `API_BASE_URL`. |
| Flashcard Session không khả dụng ở Test Data | Đây là hành vi có chủ ý; bật Learning API để sử dụng Session. |
| Release từ chối cấu hình | Kiểm tra `APP_ENV=production`, HTTPS URL và đủ bốn API flags. |
| Release APK cài đặt/phân phối lỗi | Kiểm tra APK đã ký bằng keystore đúng và build config Android. |
| Ảnh/audio không tải | Kiểm tra media URL, quyền truy cập object storage và khả năng truy cập host từ thiết bị. |

## 16. Bảo mật và dữ liệu

- Không hard-code secret, password, token hoặc signing key trong source.
- `--dart-define` được đóng gói vào ứng dụng; chỉ dùng cho cấu hình không bí mật như environment, URL và feature flags.
- Token được lưu trong `flutter_secure_storage`; không lưu access/refresh token bằng Shared Preferences.
- Dữ liệu local theo user không được tự gán chéo giữa các tài khoản; khi đổi user, in-memory caches/requests được reset.
- Không hiển thị raw exception details, stack trace hoặc sensitive request payload cho người dùng.
- Không đưa fixture chứa đáp án/QA reference vào release content nếu không có nhu cầu runtime rõ ràng; kiểm tra `pubspec.yaml` assets khi thêm dữ liệu mới.

## 17. Thông tin tham chiếu

- Flutter package: `apps/mobile/`.
- App config: `lib/core/config/app_config.dart`.
- Composition Root: `lib/core/di/app_bootstrap.dart`, `app_feature_dependencies.dart`, `production_feature_dependencies.dart`.
- API transport: `lib/core/network/api_client.dart` và `endpoints.dart`.
- Provider registration: `lib/core/di/app_bootstrap.dart`.
- Test suite: `test/`.
- Fixture data: `test_data/`.

---

**Lưu ý cập nhật tài liệu:** Khi thêm feature/API hoặc thay đổi hợp đồng Backend, cần cập nhật đồng thời README tổng và README package tương ứng; sau đó chạy `flutter analyze`, `flutter test` và kiểm tra lại lệnh Development/Release.

# TOEIC Mobile – Flutter Application

Ứng dụng di động hỗ trợ học tập và luyện thi TOEIC Listening & Reading (L&R). Ứng dụng được phát triển bằng Flutter, tổ chức theo các feature độc lập và sử dụng Provider để quản lý trạng thái, Repository/Data Source để tách biệt nghiệp vụ với nguồn dữ liệu.

## 1. Tổng quan ứng dụng

Các nhóm chức năng chính:

| Nhóm chức năng       | Mô tả                                                                                                                                              |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| Xác thực và hồ sơ    | Đăng ký, đăng nhập, xác minh email, khôi phục mật khẩu, quản lý phiên đăng nhập và thông tin hồ sơ.                                                |
| Vocabulary           | Học từ vựng theo chủ đề, theo dõi tiến độ và ôn tập từ đã học.                                                                                     |
| Grammar              | Danh sách và nội dung bài học ngữ pháp.                                                                                                            |
| Review và Quick Quiz | Ôn tập từ vựng và làm quiz ngắn dựa trên nội dung đã học.                                                                                          |
| Mock Test            | Chọn bài thi/phần thi, làm bài Listening & Reading, lưu câu trả lời, nộp bài và xem lịch sử/lời giải.                                              |
| Analytics            | Theo dõi tiến độ học tập, kết quả luyện thi và các chỉ số thống kê.                                                                                |
| AI Chat              | Trợ lý hội thoại. Tích hợp Backend AI hiện đang bị khóa; bản Development có thể dùng Test Data, còn bản Release sử dụng repository không khả dụng. |

### Kiến trúc và quản lý dữ liệu

- **Presentation:** Flutter Screens, Widgets và Provider.
- **Domain/Data access:** Repository, Service và Data Source theo từng feature.
- **Backend communication:** Dio thông qua `ApiClient` dùng chung và API Gateway.
- **Local storage:** Shared Preferences cho dữ liệu cục bộ và `flutter_secure_storage` cho thông tin phiên/token.
- **Media:** `just_audio` phát audio; `image_picker` hỗ trợ chọn ảnh; `MediaUrlResolver` điều chỉnh URL localhost cho Android Emulator.
- **Reading content:** `flutter_markdown_plus` và `markdown` hiển thị nội dung Markdown.

Ứng dụng có hai kiểu cấu hình dữ liệu:

1. **Development/Test Data:** mặc định khi chạy `lib/main.dart` mà không bật API. Dữ liệu mẫu được đóng gói trong `test_data/` và các Data Source tương ứng.
2. **Backend API:** bật độc lập từng nhóm API qua `--dart-define`. Bản Release sử dụng API cho Auth, Learning, Mock Test và Analytics; AI Chat vẫn bị vô hiệu hóa.

## 2. Yêu cầu môi trường

### 2.1. Phát triển Mobile

| Thành phần     | Yêu cầu                                                                                                   |
| -------------- | --------------------------------------------------------------------------------------------------------- |
| Flutter SDK    | Flutter stable, tương thích với Dart SDK của dự án.                                                       |
| Dart SDK       | `>=3.13.5 <4.0.0` (theo `environment.sdk` trong `pubspec.yaml`).                                          |
| Android Studio | Cài Android SDK, Android SDK Platform/Build Tools và Android Emulator nếu cần.                            |
| Java/JDK       | JDK 17 (Android Gradle cấu hình `sourceCompatibility`, `targetCompatibility` và Kotlin JVM target là 17). |
| Thiết bị chạy  | Android Emulator hoặc thiết bị Android bật Developer options/USB debugging.                               |
| IDE            | VS Code hoặc Android Studio.                                                                              |
| Git            | Dùng để clone/cập nhật repository.                                                                        |

Kiểm tra cài đặt:

```powershell
flutter --version
flutter doctor -v
adb version
adb devices
```

Đảm bảo `flutter doctor -v` không còn lỗi ở Flutter SDK, Android toolchain và thiết bị mục tiêu trước khi build.

### 2.2. Khi kết nối Backend API

Nếu chạy Backend từ repository này, cần thêm:

- Docker Desktop và Docker Compose.
- Node.js/npm theo yêu cầu của Backend monorepo.
- Các biến môi trường, secret/key và cấu hình Backend theo tài liệu Backend hiện hành.
- Các dịch vụ Backend và API Gateway ở trạng thái healthy.

Mobile gọi API qua API Gateway, mặc định là cổng `3000`. Không cần chạy AI Chat Backend cho luồng Mobile được hướng dẫn trong README này.

## 3. Dependencies

Các dependencies được khai báo trong `apps/mobile/pubspec.yaml`.

### 3.1. Dependencies chính

| Package                  | Phiên bản khai báo | Mục đích                                                           |
| ------------------------ | -----------------: | ------------------------------------------------------------------ |
| `provider`               |         `^6.1.5+1` | Quản lý state và inject dependencies vào widget tree.              |
| `shared_preferences`     |           `^2.5.6` | Lưu các thiết lập và dữ liệu cục bộ không nhạy cảm.                |
| `flutter_secure_storage` |          `^11.2.0` | Lưu token/thông tin phiên trong vùng lưu trữ bảo mật của thiết bị. |
| `dio`                    |          `^5.11.1` | HTTP client để giao tiếp với Backend API.                          |
| `image_picker`           |           `^1.2.4` | Chọn ảnh từ thiết bị.                                              |
| `just_audio`             |          `^0.10.6` | Phát audio trong bài thi và phần xem lại.                          |
| `flutter_markdown_plus`  |          `^1.0.12` | Render nội dung Markdown trong giao diện.                          |
| `markdown`               |           `^7.3.1` | Parse Markdown.                                                    |
| `cupertino_icons`        |           `^2.0.0` | Bộ biểu tượng Cupertino.                                           |

### 3.2. Development dependencies

| Package         | Phiên bản khai báo | Mục đích                          |
| --------------- | -----------------: | --------------------------------- |
| `flutter_test`  |        Flutter SDK | Unit/widget testing.              |
| `flutter_lints` |           `^6.0.0` | Bộ quy tắc lint cho Dart/Flutter. |

Không cần cài từng package thủ công. `flutter pub get` sẽ tải các package theo `pubspec.yaml` và `pubspec.lock`.

## 4. Cài đặt ứng dụng

Thực hiện từ thư mục gốc repository:

```powershell
Set-Location apps/mobile
flutter doctor -v
flutter pub get
```

Kiểm tra dependencies đã được phân giải:

```powershell
flutter pub deps
```

Nếu vừa clone repository hoặc thay đổi package, chạy lại `flutter pub get` trước khi chạy/build.

## 5. Cấu hình Backend API

### 5.1. Các API được hỗ trợ

| Feature flag            | Nhóm API        | Trạng thái trong APK tích hợp API |
| ----------------------- | --------------- | --------------------------------- |
| `API_AUTH_ENABLED`      | Auth/Profile    | Bật                               |
| `API_LEARNING_ENABLED`  | Learning        | Bật                               |
| `API_MOCK_TEST_ENABLED` | Mock Test/Exam  | Bật                               |
| `API_ANALYTICS_ENABLED` | Analytics       | Bật                               |
| AI Chat                 | AI Chat Backend | Tắt/không khả dụng                |

Các nhóm API được bật độc lập nhưng Auth phải được bật khi bật Learning, Mock Test hoặc Analytics. `API_BASE_URL` phải là URL tuyệt đối HTTP(S), thường có dạng `/api/v1` ở cuối.

**AI Chat không có flag `API_AI_CHAT_ENABLED`.** Không thêm hoặc truyền flag này. Trong bản Release, `ProductionFeatureDependencies` gán `UnavailableAiChatRepository`, không gọi AI Chat Backend và không dùng Test Data thay thế.

### 5.2. Khởi động Backend local (nếu sử dụng API)

Tại thư mục gốc repository, chạy hạ tầng và các ứng dụng Backend bằng hai file Compose:

```powershell
Set-Location <repository-root>
docker compose -f docker-compose.yml -f docker-compose.apps.yml up -d --build
```

Kiểm tra trạng thái container:

```powershell
docker compose -f docker-compose.yml -f docker-compose.apps.yml ps
```

Theo cấu hình Compose hiện tại, API Gateway được expose ở cổng `3000`; MinIO public endpoint thường dùng cổng `19000` cho media. `docker-compose.apps.yml` hiện không khởi chạy AI chatbot service Python.

Chỉ chuyển sang bước chạy Mobile với API khi API Gateway và các service mà feature cần đã healthy. Có thể xem log API Gateway bằng:

```powershell
docker compose -f docker-compose.yml -f docker-compose.apps.yml logs -f api-gateway
```

### 5.3. Địa chỉ API theo thiết bị

| Môi trường chạy Mobile                | `API_BASE_URL` ví dụ                               |
| ------------------------------------- | -------------------------------------------------- |
| Android Emulator                      | `http://10.0.2.2:3000/api/v1`                      |
| Điện thoại Android thật cùng mạng LAN | `http://<LAN-IP-cua-may-chay-backend>:3000/api/v1` |
| Server Staging/Production             | `https://<api-domain>/api/v1`                      |

`10.0.2.2` là địa chỉ để Android Emulator truy cập máy host; không dùng địa chỉ này trên điện thoại thật. Với thiết bị thật, máy chạy Backend phải cho phép kết nối qua mạng LAN/firewall. URL media cũng phải truy cập được từ thiết bị; `localhost` trên điện thoại thật trỏ về chính điện thoại, không phải máy tính.

## 6. Hướng dẫn chạy ứng dụng

### 6.1. Chạy mặc định bằng Development/Test Data

Từ `apps/mobile`:

```powershell
flutter run -t lib/main.dart
```

Mặc định:

- `APP_ENV` là `development`.
- Các Backend API tắt vì `API_ENABLED` mặc định là `false`.
- Các feature sử dụng Test Data/local data theo cấu hình Development.
- AI Chat Development có thể sử dụng Test Data từ asset/local storage; đây không phải AI Chat Backend.

Chạy trên thiết bị cụ thể:

```powershell
flutter devices
flutter run -d <device-id> -t lib/main.dart
```

### 6.2. Chạy Development và kết nối tất cả API trừ AI Chat Backend

Khởi động Backend trước, sau đó chạy từ `apps/mobile`.

**Android Emulator:**

```powershell
flutter run -t lib/main.dart `
  --dart-define=APP_ENV=development `
  --dart-define=API_BASE_URL=http://10.0.2.2:3000/api/v1 `
  --dart-define=API_AUTH_ENABLED=true `
  --dart-define=API_LEARNING_ENABLED=true `
  --dart-define=API_MOCK_TEST_ENABLED=true `
  --dart-define=API_ANALYTICS_ENABLED=true
```

**Android device thật:** thay `10.0.2.2` bằng địa chỉ LAN của máy đang chạy Backend, ví dụ `192.168.1.10`:

```powershell
flutter run -t lib/main.dart `
  --dart-define=APP_ENV=development `
  --dart-define=API_BASE_URL=http://192.168.1.10:3000/api/v1 `
  --dart-define=API_AUTH_ENABLED=true `
  --dart-define=API_LEARNING_ENABLED=true `
  --dart-define=API_MOCK_TEST_ENABLED=true `
  --dart-define=API_ANALYTICS_ENABLED=true
```

Trong Development, AI Chat vẫn có thể hiện dữ liệu mẫu local. Cấu hình trên chỉ bật bốn nhóm Backend API nêu trong bảng; không bật AI Chat Backend.

## 7. Build APK

Trước khi build, thực hiện:

```powershell
Set-Location apps/mobile
flutter pub get
```

### 7.1. Build Debug APK – dùng Backend local

Dùng cho kiểm thử trên Emulator/thiết bị Android khi Backend đang chạy local qua HTTP:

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

Cài vào thiết bị đang kết nối:

```powershell
adb install -r build/app/outputs/flutter-apk/app-debug.apk
```

Lưu ý: APK Debug dùng `lib/main.dart`, nên AI Chat ở Development có thể dùng Test Data local. AI Chat Backend không được gọi.

### 7.2. Build Release APK

Đây là cấu hình dành cho APK tích hợp Backend theo môi trường Staging/Production. `main_release.dart` kiểm tra các điều kiện sau trước khi khởi chạy:

- `APP_ENV=production`.
- Auth, Learning, Mock Test và Analytics API đều được bật.
- `API_BASE_URL` là URL HTTPS tuyệt đối.
- AI Chat sử dụng `UnavailableAiChatRepository` và không có Test Data fallback.

Thay `<api-domain>` bằng domain HTTPS thực tế của API Gateway:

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

**Không thay URL bằng `http://10.0.2.2` khi build Release.** `AppConfig.validateForRelease()` từ chối API URL không dùng HTTPS. Để kiểm thử Backend local bằng HTTP, dùng lệnh Debug ở mục 7.1.

### 7.3. Ký Release APK

Cấu hình Android hiện tại không dùng debug signing key cho Release. Nếu chưa có `apps/mobile/android/key.properties` và keystore, lệnh Release có thể tạo APK chưa ký; APK chưa ký không phù hợp để cài đặt/phân phối như bản Release hoàn chỉnh.

Để ký Release:

1. Tạo hoặc được cấp một Android keystore dùng cho ứng dụng.
2. Đặt keystore ở vị trí an toàn, ví dụ `apps/mobile/android/app/upload-keystore.jks`.
3. Tạo file `apps/mobile/android/key.properties` với nội dung mẫu sau và thay bằng thông tin thật:

```properties
storeFile=app/upload-keystore.jks
storePassword=<keystore-password>
keyAlias=<key-alias>
keyPassword=<key-password>
```

4. Kiểm tra `storeFile` là đường dẫn tương đối từ thư mục `apps/mobile/android` hoặc dùng đường dẫn tuyệt đối phù hợp với máy build.
5. Chạy lại lệnh Release ở mục 7.2.

Không commit `key.properties`, keystore, mật khẩu hoặc khóa ký lên Git. Sao lưu keystore và thông tin ký ở nơi an toàn; mất keystore có thể ảnh hưởng khả năng cập nhật ứng dụng đã phát hành.

### 7.4. Build APK cho điện thoại thật

Đối với Debug APK kết nối Backend local, thay `10.0.2.2` bằng IP LAN của máy Backend trong `API_BASE_URL`. Đối với Release APK, dùng domain HTTPS mà điện thoại truy cập được. Không dùng `localhost` hoặc `127.0.0.1` làm địa chỉ Backend trong APK cài trên điện thoại thật.

## 8. Kiểm tra chất lượng mã nguồn

Thực hiện từ `apps/mobile`:

```powershell
flutter analyze
flutter test
dart format --output=none --set-exit-if-changed lib test
```

Các lệnh lần lượt kiểm tra static analysis, chạy test và xác nhận các file Dart đã đúng định dạng.

## 9. Kiểm thử giao diện Mobile

Bộ kiểm thử tự động giao diện sử dụng Appium và pytest. Hướng dẫn cài đặt, cấu hình môi trường và thực thi test cases:

[QA Mobile – Appium](../../qa/mobile/appium/README.md)

Xem danh mục kiểm thử và các tài liệu QA tại:

[QA Documentation](../../qa/README.md)

## 10. Một số lỗi thường gặp

| Hiện tượng                                  | Nguyên nhân thường gặp / cách xử lý                                                                                |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `flutter pub get` thất bại                  | Kiểm tra kết nối Internet, Flutter/Dart version và `pubspec.lock`; chạy lại `flutter pub get`.                     |
| Không tìm thấy thiết bị                     | Chạy `flutter devices` và `adb devices`; kiểm tra Emulator đã khởi động hoặc bật USB debugging trên thiết bị thật. |
| Không kết nối được API trên Emulator        | Kiểm tra Backend/API Gateway đang chạy; dùng `10.0.2.2`, không dùng `localhost` trong `API_BASE_URL`.              |
| Không kết nối được API trên điện thoại thật | Dùng IP LAN của máy Backend, kiểm tra cùng mạng và firewall/cổng 3000.                                             |
| API trả lỗi `api_disabled`                  | Kiểm tra các `--dart-define` tương ứng có được truyền vào đúng lệnh `flutter run`/`flutter build` hay không.       |
| Learning/Mock Test/Analytics không khởi tạo | Đảm bảo `API_AUTH_ENABLED=true` khi bật một trong các API này; kiểm tra đủ bốn feature flag nếu build Release.     |
| Release từ chối URL API                     | Release yêu cầu `APP_ENV=production` và `API_BASE_URL` dùng HTTPS. HTTP local chỉ dùng cho Development/Debug.      |
| Release APK cài đặt thất bại                | Kiểm tra APK đã được ký bằng keystore hợp lệ; xem mục 7.3.                                                         |
| Ảnh/audio không tải được                    | Kiểm tra URL media public, quyền truy cập MinIO và địa chỉ host có thể truy cập từ Emulator/thiết bị.              |

## 11. Thông tin cấu hình quan trọng

Các biến build-time được đọc trong `lib/core/config/app_config.dart`:

| Biến                    | Ý nghĩa                                                                       | Mặc định              |
| ----------------------- | ----------------------------------------------------------------------------- | --------------------- |
| `APP_ENV`               | `development`, `staging` hoặc `production`                                    | `development`         |
| `API_BASE_URL`          | Base URL Backend API, thường kết thúc bằng `/api/v1`                          | Rỗng                  |
| `API_ENABLED`           | Cờ API tổng hợp kiểu cũ; làm giá trị fallback cho feature flag không khai báo | `false`               |
| `API_AUTH_ENABLED`      | Bật Auth/Profile API                                                          | Kế thừa `API_ENABLED` |
| `API_LEARNING_ENABLED`  | Bật Learning API                                                              | Kế thừa `API_ENABLED` |
| `API_MOCK_TEST_ENABLED` | Bật Mock Test API                                                             | Kế thừa `API_ENABLED` |
| `API_ANALYTICS_ENABLED` | Bật Analytics API                                                             | Kế thừa `API_ENABLED` |
| `CONNECT_TIMEOUT_MS`    | Timeout kết nối (milliseconds)                                                | `15000`               |
| `SEND_TIMEOUT_MS`       | Timeout gửi request (milliseconds)                                            | `20000`               |
| `RECEIVE_TIMEOUT_MS`    | Timeout nhận response (milliseconds)                                          | `20000`               |

Các giá trị truyền qua `--dart-define` được đóng gói vào ứng dụng. Không truyền mật khẩu, API secret, token hoặc thông tin ký ứng dụng bằng `--dart-define`.

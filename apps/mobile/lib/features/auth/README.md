# Auth feature

## 1. Tổng quan

`auth` quản lý danh tính, xác thực, đăng ký, phiên đăng nhập và các thao tác hồ sơ của người học. Đây là feature nền tảng: các API feature có dữ liệu cá nhân như Learning, Mock Test và Analytics yêu cầu Auth được bật để gửi Bearer token và xác định user scope.

Credential không thuộc `AppUser` và không được lưu trong SharedPreferences. Access/refresh token được lưu qua Core `TokenStorage` dựa trên secure storage.

## 2. Chức năng hiện tại

- Đăng ký bằng email, họ tên, mật khẩu và xác nhận mật khẩu.
- Đăng nhập bằng email/password trong API mode; Test Data có thể hỗ trợ username theo adapter.
- Xác minh email, gửi lại email xác minh.
- Khôi phục phiên khi ứng dụng khởi động.
- Đăng xuất và thu hồi token/phiên.
- Cập nhật họ tên và số điện thoại.
- Cập nhật ảnh đại diện qua presign → upload object → confirm.
- Đổi mật khẩu ngay trong phần Bảo mật tài khoản của `SettingsScreen`.

### Các chức năng chưa được API Auth Mobile hỗ trợ

- Đổi email: `EditProfileScreen` đang hiển thị email chỉ đọc. `PATCH /users/me` trong hợp đồng hiện tại chỉ cập nhật `fullName` và `phoneNumber`; chưa có quy trình xác minh email mới.
- Forgot/reset password trong API mode: `ApiAuthRepository.supportsPasswordReset` hiện là `false`; các method request/reset vẫn trả lỗi chưa hỗ trợ. Test Data có thể mô phỏng luồng này trong Development.
- Username login trong API mode: `supportsUsernameLogin=false`, chỉ dùng email.

## 3. Cấu trúc package

```text
 auth/
├── data_sources/
│   ├── auth_remote_data_source.dart
│   ├── local/
│   │   ├── auth_local_data_source.dart
│   │   └── secure_auth_local_data_source.dart
│   ├── remote/api_auth_remote_data_source.dart
│   └── test_data/
├── models/
├── providers/
├── repositories/
├── requests/auth_request_dtos.dart
├── screens/
├── services/
└── widgets/
```

## 4. Kiến trúc và thành phần

| Thành phần | Trách nhiệm |
|---|---|
| `AuthRepository` | Contract nghiệp vụ cho login/register/verify/reset/change/logout/profile/avatar và capability flags |
| `ApiAuthRepository` | Tích hợp Auth Backend, điều phối token, refresh, scope và session invalidation |
| `TestDataAuthRepository` | Implementation Development với dữ liệu mô phỏng rõ ràng |
| `AuthRemoteDataSource` | Hợp đồng transport giữa Repository và service |
| `ApiAuthRemoteDataSource` | Adapter HTTP cho Auth API service |
| `AuthApiService` | Gửi HTTP request và parse Auth/Profile DTO |
| `AuthLocalDataSource` | Hợp đồng lưu credential cục bộ |
| `SecureAuthLocalDataSource` | Adapter Core `TokenStorage` qua secure storage |
| `AuthSessionProvider` | Nắm current user/session và trạng thái authenticated |
| Các Provider thao tác | `LoginProvider`, `RegisterProvider`, `EmailVerificationProvider`, `ForgotPasswordProvider`, `ResetPasswordProvider`, `ChangePasswordProvider` |
| Screens | Auth gate, login, register, verify/check email, reset/forgot, change-password screen cũ |

`ProfileScreen`, `EditProfileScreen` và `SettingsScreen` thuộc feature `profile`, nhưng chúng sử dụng `AuthSessionProvider` và `AuthRepository` để xử lý hồ sơ/phiên.

## 5. Luồng đăng nhập và khôi phục phiên

```text
LoginScreen
    │ email/password
    ▼
LoginProvider
    ▼
AuthRepository
    ├── TestDataAuthRepository (Development)
    └── ApiAuthRepository
           ▼
       AuthRemoteDataSource
           ▼
       AuthApiService -> ApiClient -> Auth API
           │ token response
           ▼
       SecureAuthLocalDataSource
           ▼
       TokenStorage (secure storage)
           │ AppUser
           ▼
AuthSessionProvider.setCurrentUser()
           ▼
UserScopedDataCoordinator.activateUser(userId)
           ▼
AuthGateScreen / HomeScreen
```

Khi app khởi động, `startToeicApp()` gọi `AuthSessionProvider.restoreSession()`. API repository đọc credential, kiểm tra thời hạn, refresh nếu cần rồi gọi `GET users/me`. Nếu Backend từ chối session, token bundle hiện hành được xóa có điều kiện và ứng dụng trở về trạng thái chưa xác thực.

## 6. Refresh token và bảo vệ phiên

- `ApiClient` chuyển 401 cho `ApiAuthRepository.refreshAfterUnauthorized`.
- Các refresh đồng thời được hợp nhất qua một Future (`single-flight`).
- Token pair được thay thế theo compare-and-set với refresh token kỳ vọng.
- Request cũ chỉ được retry bằng đúng access token vừa được refresh; không mượn token của user mới.
- Khi retry tiếp tục bị 401, repository xóa đúng token pair bị từ chối và thông báo `AuthSessionProvider`.
- Logout cố gắng revoke phía Backend và vẫn xóa đúng token local đã ghi nhận tại thời điểm bắt đầu; không xóa nhầm login mới.

## 7. Đổi mật khẩu

Trong API mode, `ApiAuthRepository.supportsPasswordChange=true`. Request sử dụng:

```http
POST /api/v1/auth/change-password
Authorization: Bearer <access-token>
Content-Type: application/json
```

```json
{
  "currentPassword": "...",
  "newPassword": "...",
  "confirmPassword": "..."
}
```

Luồng:

1. `SettingsScreen` mở rộng form inline trong mục Bảo mật tài khoản.
2. UI và `ChangePasswordProvider` kiểm tra mật khẩu hiện tại, mật khẩu mới, confirm; chính sách client yêu cầu tối thiểu 8 ký tự, chữ hoa, chữ thường và chữ số.
3. Repository chụp token snapshot và xác nhận `_activeUserId` đúng người dùng đang thực hiện.
4. `AuthApiService` gửi request có Bearer token.
5. Khi Backend xác nhận đổi thành công và thu hồi các session/refresh token, repository chỉ xóa token pair thuộc phiên đã thực hiện request (bao gồm token được refresh trong chính repository), rồi gọi session invalidation callback.
6. `AuthSessionProvider.invalidateSessionForUser()` xóa state người dùng và gọi `UserScopedDataCoordinator` reset scope; Home điều hướng về Login.

Màn hình cần yêu cầu người học đăng nhập lại bằng mật khẩu mới. Không mô tả thao tác này là giữ phiên đăng nhập hiện tại.

## 8. Hồ sơ và avatar

`ApiAuthRepository.updateProfile()` gửi `PATCH users/me` với fullName và phoneNumber. Email không được gửi vì hợp đồng ProfilePatch không hỗ trợ đổi email.

Avatar flow:

1. `AvatarImageSource` mở photo picker, không yêu cầu camera.
2. Kiểm tra byte thực tế và Content-Type theo signature; hỗ trợ JPEG/PNG/WebP, tối đa 2 MiB.
3. Backend cấp upload ticket qua `PATCH users/me/avatar/presign`.
4. `AvatarUploadTransport` PUT bytes trực tiếp tới object storage theo required headers trong ticket.
5. App gọi `POST users/me/avatar/confirm`, sau đó đọc lại hồ sơ có signed avatar URL từ Backend.

Repository kiểm tra user/session trước và sau từng bước để không gắn ảnh từ tài khoản cũ vào tài khoản mới.

## 9. Kiểm thử

Các test trong `test/features/auth/` bao gồm token refresh/session race, avatar upload, source boundaries, capabilities, DTO, AuthSessionProvider và dependency composition.

```powershell
flutter test test/features/auth
```

### Nhận xét review ở commit hiện tại

Commit `ab4611f5` đã bổ sung endpoint DTO/service/data source/repository và form đổi mật khẩu inline trong Settings. Tuy nhiên, bộ test hiện tại chưa có test chuyên biệt xác nhận `ChangePasswordRequestDto`, POST request có Bearer token, token invalidation sau đổi thành công, race khi account đổi trong request, hoặc widget validation của form Settings. Nên bổ sung các case này trước khi coi luồng đổi mật khẩu đã được kiểm thử hồi quy đầy đủ.

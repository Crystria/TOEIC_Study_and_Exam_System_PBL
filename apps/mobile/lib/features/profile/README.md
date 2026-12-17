# Profile feature

## 1. Tổng quan

`profile` là vùng giao diện quản lý thông tin người học và cài đặt ứng dụng. Package sử dụng `AuthSessionProvider` để đọc user/phiên, gọi các thao tác hồ sơ thông qua Auth session/repository và dùng `VocabularyTopicsProvider` cho tùy chọn nhắc học/mục tiêu ngày.

Package không sở hữu credential hoặc định nghĩa một Auth repository riêng. Credential vẫn do `auth` + Core `TokenStorage` quản lý.

## 2. Chức năng

- Hiển thị tên, email và avatar của người đang đăng nhập.
- Chọn và upload ảnh đại diện.
- Chỉnh sửa họ tên và số điện thoại.
- Hiển thị email dạng chỉ đọc vì Backend ProfilePatch hiện không hỗ trợ đổi email.
- Mở Settings để cấu hình reminder preference, bảo mật, phiên đăng nhập và phiên bản ứng dụng.
- Đổi mật khẩu inline ngay trong Settings.
- Đăng xuất và chuyển root navigation về Login.

## 3. Cấu trúc package

```text
profile/
├── screens/
│   ├── profile_screen.dart
│   ├── edit_profile_screen.dart
│   └── settings_screen.dart
└── services/
    └── avatar_image_source.dart
```

## 4. Thành phần

| Thành phần | Trách nhiệm |
|---|---|
| `ProfileScreen` | Thông tin cá nhân, avatar, mở chỉnh sửa/Settings và logout |
| `EditProfileScreen` | Form cập nhật fullName/phoneNumber, email chỉ đọc |
| `SettingsScreen` | Reminder preference, inline change-password form, session metadata và app version |
| `AvatarImageSource` | Hợp đồng chọn ảnh tách khỏi UI |
| `DeviceAvatarImageSource` | Dùng `image_picker`, không yêu cầu camera; resize và đọc bytes |
| `avatarSelectionFromBytes` | Kiểm tra signature file JPEG/PNG/WebP và giới hạn dung lượng |

UI dùng các thành phần ở `shared/widgets` như `UserAvatar`, theme `AppColors` và các Provider từ Auth/Learning.

## 5. Luồng cập nhật hồ sơ

### Profile fields

```text
EditProfileScreen
       │ validate name/phone
       ▼
AuthSessionProvider.updateProfile()
       ▼
AuthRepository.updateProfile()
       ├── ApiAuthRepository -> PATCH users/me
       └── TestDataAuthRepository -> Test Data adapter
       ▼
AppUser mới -> cập nhật AuthSessionProvider.currentUser
```

Phone number là optional; UI cho phép bỏ trống. API request gửi `phoneNumber: null` rõ ràng khi muốn xóa số điện thoại; nếu muốn giữ nguyên field thì DTO có thể bỏ hẳn field bằng `includePhoneNumber=false`.

Email không thể thay đổi trong UI hiện tại. Không bỏ trạng thái disabled cho email cho đến khi có endpoint Backend và workflow verify email mới.

### Avatar upload

1. Người dùng nhấn avatar hoặc nút đổi avatar.
2. `DeviceAvatarImageSource` mở photo picker.
3. Kiểm tra size và magic bytes; chỉ JPEG/PNG/WebP, tối đa 2 MiB.
4. Auth provider gọi repository để presign → PUT → confirm → fetch user.
5. UI cập nhật avatarUrl do Backend trả về; không tự xây signed URL.

## 6. Luồng Settings và đổi mật khẩu

`SettingsScreen` tải reminder state/progress gắn với user hiện tại. Reminder toggle gọi `VocabularyTopicsProvider.saveReviewSettings()`; cài đặt được lưu local theo tài khoản. Subtitle trong UI nêu rõ thông báo thiết bị chưa được lập lịch. Đây **chưa phải** notification scheduler của Android/iOS.

Mục Bảo mật tài khoản mở rộng form inline khi nhấn “Đổi mật khẩu”. Form dùng `ChangePasswordProvider` để validate và gọi Auth repository. API mode gửi request đến `POST auth/change-password`. Khi Backend thu hồi các phiên, Auth repository xóa token local của phiên tương ứng và gọi callback invalidation; AuthSessionProvider reset user scope, Home đưa app về Login. Người học cần đăng nhập lại bằng mật khẩu mới.

Settings cũng hiển thị account email, device label và thời điểm tạo local session metadata. Mã session này là metadata local trên thiết bị, không phải Backend session ID.

## 7. Logout

`ProfileScreen` hiển thị confirmation dialog trước khi gọi `AuthSessionProvider.logout()`. Provider xóa user state và reset account-scoped data trước khi chờ remote revoke; sau đó Profile thay root route bằng Login. Repository phải tránh xóa nhầm credential của một tài khoản mới đăng nhập đồng thời.

## 8. Kiểm thử

- `test/features/profile/avatar_image_source_test.dart`: kiểm tra validation bytes/Content-Type.
- `test/features/profile/profile_avatar_flow_test.dart`: kiểm tra luồng avatar từ UI tới provider.
- `test/features/home_profile_settings_architecture_test.dart`: ranh giới Profile/Home/Settings.

```powershell
flutter test test/features/profile
flutter test test/features/home_profile_settings_architecture_test.dart
```

## 9. Lưu ý phát triển

- Không đưa token hoặc dữ liệu password vào Profile model/UI state.
- Không tự thêm email editing khi chưa có Backend verification flow.
- Không mô tả reminder preference là scheduled notification.
- Với thao tác async, kiểm tra user/session snapshot trước và sau I/O để tránh áp dụng kết quả cho tài khoản khác.

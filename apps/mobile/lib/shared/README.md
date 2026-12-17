# Shared – Model và widget tái sử dụng

## 1. Tổng quan

`lib/shared` chứa các thành phần dùng chung giữa nhiều feature nhưng không thuộc riêng nghiệp vụ Auth, Learning, Mock Test hay Analytics. Hiện package tập trung vào domain model người dùng và các widget UI cơ bản.

Shared nên giữ các abstraction thực sự dùng chung. Không đặt API call, repository điều phối nghiệp vụ hoặc state đặc thù của một feature vào đây.

## 2. Cấu trúc

```text
shared/
├── models/
│   └── app_user.dart
└── widgets/
    ├── answer_option_tile.dart
    ├── app_badge.dart
    ├── app_bottom_nav.dart
    ├── app_card.dart
    ├── chip_button.dart
    ├── data_source_notice.dart
    ├── icon_badge_circle.dart
    ├── progress_row.dart
    ├── section_title.dart
    ├── stat_card.dart
    ├── success_check.dart
    ├── text_link_button.dart
    └── user_avatar.dart
```

## 3. Domain model

### `AppUser`

`AppUser` là immutable domain model cho người dùng đã xác thực. Các field gồm:

- `id`, `fullName`, `email`, `emailVerified`;
- `phoneNumber`, `avatarKey`, `avatarUrl`;
- `status`, `roles`, `createdAt`, `updatedAt`.

Credential không thuộc `AppUser`: access token và refresh token nằm trong Core `TokenStorage`. `copyWith()` hỗ trợ chủ động clear nullable field như phone/avatar thông qua tham số `clear...`.

## 4. Shared widgets

| Widget | Mục đích |
|---|---|
| `AnswerOptionTile` | Hiển thị lựa chọn đáp án trung tính/đã chọn/đúng/sai |
| `AppBadge` | Badge nhỏ cho nhãn/trạng thái |
| `AppBottomNav` | NavigationBar 5 tab của Home |
| `AppCard` | Card Material có padding, màu nền và border đồng nhất |
| `ChipButton` | Nút dạng chip dùng cho thao tác/filters |
| `DataSourceNotice` | Cảnh báo khi response được đánh dấu illustrative, không phải dữ liệu Backend |
| `IconBadgeCircle` | Icon trong nền tròn |
| `ProgressRow` | Label + progress indicator |
| `SectionTitle` | Heading cho vùng nội dung |
| `StatCard` | Giá trị số và nhãn thống kê |
| `SuccessCheck` | Trạng thái hoàn tất thành công |
| `TextLinkButton` | Nút liên kết dạng text |
| `UserAvatar` | Avatar tròn; fallback nếu URL thiếu/sai hoặc tải ảnh lỗi |

`UserAvatar` chỉ render URL HTTP(S), không nhận URL có userinfo; ảnh không tải được sẽ hiển thị placeholder.

## 5. Quy tắc phụ thuộc

- Shared widget có thể dùng Flutter Material và theme `AppColors`.
- Shared không nên import Provider/Repository của feature.
- Nếu widget chỉ phục vụ một flow hoặc chứa trạng thái nghiệp vụ riêng, giữ widget trong feature sở hữu.
- Widget cần biết dữ liệu nên nhận qua constructor thay vì tự gọi API.
- Các thay đổi UI nền tảng cần kiểm tra các feature đang dùng widget để tránh hồi quy.

## 6. Kiểm thử

Shared widget hiện được kiểm thử gián tiếp qua widget tests của các feature, ví dụ answer option/reading passage và profile avatar. Khi bổ sung behavior stateful hoặc accessibility quan trọng, nên thêm test riêng dưới `test/shared/` (nếu thư mục này được tạo) hoặc test tại feature owner.

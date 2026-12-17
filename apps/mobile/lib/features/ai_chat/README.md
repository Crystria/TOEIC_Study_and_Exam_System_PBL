# AI Chat feature

## 1. Tổng quan

`ai_chat` cung cấp giao diện trợ lý hội thoại hỗ trợ người học trao đổi về nội dung TOEIC. Feature quản lý hội thoại, tin nhắn, quota sử dụng, lịch sử, đổi tên/xóa hội thoại và thông tin ngữ cảnh khi mở Chat từ một bài Grammar hoặc một nội dung Mock Test.

**Trạng thái Backend:** AI Chat Backend chưa được bật trong Mobile. Cổng an toàn `AiChatDependencies.backendIntegrationSafetyPassed` hiện là `false`. Development non-release có thể dùng Test Data; Staging, Production và mọi Release build dùng `UnavailableAiChatRepository`, không đọc fixture và không giả lập câu trả lời.

## 2. Chức năng

- Mở cuộc trò chuyện hiện tại và gửi tin nhắn.
- Tạo cuộc trò chuyện mới từ màn hình lịch sử.
- Xem, tìm kiếm, mở, đổi tên và xóa hội thoại.
- Hiển thị mức sử dụng/quota và trạng thái giới hạn gửi.
- Nhận ngữ cảnh điều hướng như bài Grammar, kết quả Mock Test hoặc một câu hỏi cụ thể.
- Lưu lịch sử riêng theo tài khoản trong Development Test Data.

Các thao tác trên được bảo đảm bởi repository đang được chọn. Trong Release, các thao tác cần repository đều trả trạng thái dịch vụ không khả dụng do Backend security gate chưa được thông qua.

## 3. Cấu trúc package

```text
ai_chat/
├── ai_chat_dependencies.dart
├── data_sources/
│   ├── local/
│   └── test_data/
├── mappers/
├── mock_data/
├── models/
├── providers/
├── repositories/
│   ├── test_data/
│   └── unavailable_ai_chat_repository.dart
├── screens/
└── widgets/
```

## 4. Kiến trúc và thành phần

| Thành phần | Trách nhiệm |
|---|---|
| `AiChatRepository` | Hợp đồng cho usage, conversation, messages, create/send/rename/delete và reset user scope |
| `TestDataAiChatRepository` | Implementation Development dùng fixture bất biến cộng lưu trữ runtime per-user |
| `UnavailableAiChatRepository` | Implementation fail-closed; mọi thao tác cần dữ liệu đều trả `serviceUnavailable` |
| `AiChatDependencies` | Quyết định Test Data hay unavailable; chứa cổng an toàn Backend riêng |
| `AiChatProvider` | State của hội thoại hiện tại, messages, gửi tin, usage/quota và lỗi |
| `AiChatHistoryProvider` | Tải, tìm kiếm và thao tác trên danh sách hội thoại |
| `AiChatScreen` | Giao diện hội thoại và nhập/gửi tin nhắn |
| `AiChatHistoryScreen` | Danh sách lịch sử, tạo mới, tìm kiếm, đổi tên và xóa |
| `AiChatContext` | Biểu diễn ngữ cảnh liên feature |
| `AiChatDataMapper` | Chuyển snapshot fixture/local persisted data thành domain state và ngược lại |

### Model chính

- `AiConversation`: tiêu đề, preview tin nhắn cuối, thời điểm cập nhật và context.
- `ChatMessage`: vai trò, nội dung, ID, thời gian và trạng thái gửi.
- `AiChatUsage`: quota, số đã dùng, số còn lại và reset time.
- `AiChatFailure`: loại lỗi và chính sách retry/block gửi.
- `AiChatContext`: context hierarchy cho Grammar lesson, Mock Test summary và Mock Test question.
- `AiChatDataSnapshot`: trạng thái hội thoại/tin nhắn/quota dùng trong Test Data.

## 5. Luồng hoạt động

### 5.1. Chọn implementation

```text
AppFeatureDependencies
        │
        ▼
AiChatDependencies.create(environment, currentUserId)
        │
        ├── Development + non-release
        │       └── TestDataAiChatRepository
        │              ├── AssetAiChatTestDataSource
        │              └── SharedPreferencesAiChatLocalDataSource
        │
        └── Staging / Production / Release
                └── UnavailableAiChatRepository
```

Cổng `backendIntegrationSafetyPassed` phải được đánh giá độc lập. Không được suy ra rằng bật Auth API hoặc `API_ENABLED` đồng nghĩa AI Chat API đã an toàn.

### 5.2. Tải lịch sử và mở cuộc trò chuyện

1. `AiChatHistoryScreen` yêu cầu `AiChatHistoryProvider` tải conversations.
2. Provider gọi `AiChatRepository.getConversations()`.
3. Khi người học chọn hội thoại, Provider Chat nạp conversation và messages.
4. Nếu record vừa bị xóa hoặc không còn thuộc scope hiện tại, UI báo lỗi, làm mới lịch sử và không hiển thị state cũ.

### 5.3. Gửi tin nhắn

1. Screen gửi nội dung hợp lệ cho `AiChatProvider`.
2. Provider kiểm tra trạng thái, quota, conversation và điều kiện gửi.
3. Repository gửi message theo implementation đã inject.
4. Provider cập nhật messages, usage, conversation preview và lỗi nếu có.

Trong Test Data, repository tạo phản hồi mô phỏng có ghi chú đây là phản hồi Development. Nó không phải phản hồi do mô hình AI hoặc Backend sinh ra.

### 5.4. Cô lập tài khoản

`TestDataAiChatRepository` lấy user ID từ callback. State persisted được lưu theo user scope; mỗi thao tác chụp revision và kiểm tra scope trước/sau I/O. Khi tài khoản chuyển, `resetForUserScopeChange()` tăng revision và bỏ state đang giữ trong bộ nhớ. Scope khách (`__guest__`) chỉ dùng trong Test Data khi không có user ID.

## 6. Điều hướng liên feature

Các feature khác có thể ghi yêu cầu chuyển tab bằng `AppNavigationState.requestTab(...)` và gắn context thích hợp. Ví dụ mở trợ lý từ bài Grammar hoặc câu hỏi Mock Test. HomeScreen tiêu thụ yêu cầu tab và đưa navigator của tab đích về root theo quy tắc điều hướng hiện tại.

## 7. Giới hạn và lưu ý bảo mật

- Không có API repository AI Chat được triển khai trong graph hiện tại.
- Release không được chọn Test Data hoặc fallback sang mock response.
- Không thêm `API_AI_CHAT_ENABLED` vào build defines khi chưa có thiết kế Backend được duyệt.
- Trước khi mở cổng cần review Auth identity, conversation ownership và authorization; Backend phải xác định quyền sở hữu conversation từ JWT, không tin user ID do client gửi.
- Nội dung hội thoại là dữ liệu người dùng; không đưa message hoặc credential vào debug log không an toàn.

## 8. Kiểm thử

Các test trong `test/features/ai_chat/`:

- `ai_chat_architecture_test.dart`: ranh giới kiến trúc.
- `ai_chat_data_source_test.dart`: hành vi Data Source.
- `ai_chat_repository_test.dart`: repository và state của Test Data.

Chạy:

```powershell
flutter test test/features/ai_chat
```

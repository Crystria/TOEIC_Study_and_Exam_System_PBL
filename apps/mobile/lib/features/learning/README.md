# Learning feature

## 1. Tổng quan

`learning` là feature nghiệp vụ học tập lớn nhất của Mobile. Package bao gồm từ vựng dùng chung, tiến trình theo từng người học, Flashcard Session, thư viện từ vựng, từ vựng cá nhân và Grammar dùng chung/cá nhân.

Ở nhánh `mobile` hiện tại, các luồng học mới và ôn tập được tổ chức theo **chủ đề và Flashcard Session**. Các luồng Mobile cũ “Học từ ngẫu nhiên” trộn nhiều chủ đề, “Ôn tất cả từ đã học” dạng chọn tập từ tổng hợp và Quick Quiz 5 câu độc lập đã được loại khỏi flow hiện hành. Không nên mô tả chúng là chức năng đang được hỗ trợ.

## 2. Chức năng

### Vocabulary và Student Vocabulary Library

- Tải danh sách chủ đề, chi tiết chủ đề và nội dung từ vựng.
- Hiển thị số từ, tiến trình học, số từ đến hạn và mức độ mastered theo trạng thái mà API trả về.
- Tìm kiếm/lọc từ theo topic và trạng thái.
- Quản lý yêu thích chủ đề/từ, lịch sử mở chủ đề và từ đã xem.
- Phân trang catalog và danh sách từ.

### Flashcard Session

- Bắt đầu phiên `NEW` (từ chưa có tiến trình) hoặc `REVIEW` (từ đến hạn) theo một topic.
- Chọn số thẻ từ 1 đến 50.
- Hỗ trợ scope `SHARED` hoặc `PERSONAL` theo phiên bản Backend.
- Đánh giá mức độ nhớ bằng quality `1`, `3`, `5`; gửi đánh giá lên Backend trước khi chuyển thẻ.
- Sau phần flashcard, thực hiện Quiz trong cùng session; câu hỏi có hướng `MEANING_CONFIRMATION` hoặc `WORD_TO_MEANING` và 2–4 lựa chọn.
- Nộp session và xem kết quả; khôi phục session đang hoạt động khi mở lại app.

### Personal Vocabulary

- Tạo/sửa/xóa topic từ vựng cá nhân.
- Tạo/sửa/xóa từ thuộc topic cá nhân.
- Tìm kiếm topic/từ và tải danh sách theo scope tài khoản.

### Grammar

- Xem danh sách/chủ đề bài Grammar và nội dung bài học.
- Theo dõi trạng thái bắt đầu/hoàn thành theo user.
- Tạo/sửa/xóa bài Grammar cá nhân.

## 3. Cấu trúc package

```text
learning/
├── data_sources/
│   ├── remote/
│   ├── local/
│   └── test_data/
├── mappers/
├── models/
├── providers/
├── repositories/
├── requests/
├── screens/
├── services/
└── widgets/
```

Các nhóm chính:

| Nhóm | Thành phần tiêu biểu |
|---|---|
| Topic/catalog | `LearningRepository`, `LearningApiService`, `LearningRemoteDataSource`, `VocabularyTopicsProvider` |
| Student library | `StudentVocabularyRepository`, `StudentVocabularyLibraryProvider`, `StudentVocabularyApiService` |
| Flashcard Session | `FlashcardSessionRepository`, `ApiFlashcardSessionRepository`, `FlashcardSessionProvider`, `FlashcardSessionJournal`, `FlashcardSessionApiService` |
| Personal vocabulary | `PersonalVocabularyRepository`, `ApiPersonalVocabularyRepository`, `PersonalVocabularyProvider`, `PersonalContentJournal` |
| Grammar | `GrammarListProvider`, `GrammarLessonProvider`, `PersonalGrammarProvider` |
| Local progress | `LearningLocalStateRepository`, `LearningLocalDataSource`, `ScopedLearningLocalStateRepository` |

## 4. Kiến trúc và trách nhiệm

### Repository layer

- `LearningRepository`: contract chung cho topic/vocabulary/grammar/due progress, mutation review, complete grammar và Personal Grammar.
- `ApiLearningRepository`: phân trang API theo giới hạn page size 50, ghép review snapshots với content, cache catalog, gắn scope theo current user, và dùng `LearningSyncJournal`/`PersonalContentJournal` để quản lý mutation.
- `TestDataLearningRepository`: adapter nội dung/tiến trình mô phỏng chỉ được chọn trong Development theo composition graph.
- `StudentVocabularyRepository`: hợp đồng riêng cho thư viện từ vựng người học, favorite/recent/viewed. `DataSourceStudentVocabularyRepository` kiểm tra scope và map DTO.
- `FlashcardSessionRepository`: hợp đồng transaction session; API implementation không tự fallback sang Test Data.
- `PersonalVocabularyRepository`: CRUD nội dung cá nhân, ownership lấy theo JWT/user scope.

### Provider layer

| Provider | State/role |
|---|---|
| `VocabularyTopicsProvider` | Chủ đề, sorting/search/page, progress summary, daily goal/reminder local, legacy progress import |
| `StudentVocabularyLibraryProvider` | Trang topic, word page, word detail, favorite topics/words và recents |
| `FlashcardSessionProvider` | State machine của Flashcard Session, rating, quiz, submit/recovery |
| `PersonalVocabularyProvider` | CRUD và state danh sách topic/từ cá nhân |
| `GrammarListProvider` | Danh sách Grammar và tiến trình bắt đầu/hoàn thành |
| `GrammarLessonProvider` | Nội dung một bài Grammar, mark done và xử lý revision |
| `PersonalGrammarProvider` | CRUD bài Grammar cá nhân |

Provider chỉ phụ thuộc Repository contract. Provider không tự gọi Dio, không tự chọn API/Test Data và không import Data Source.

## 5. Luồng Flashcard Session

```text
Vocabulary topic / Personal vocabulary topic
                 │ chọn NEW hoặc REVIEW, limit 1..50
                 ▼
FlashcardSessionStartDialog
                 ▼
FlashcardSessionProvider.startSession()
                 │
                 ▼
FlashcardSessionRepository
                 │
                 ├── resumeActiveSession()
                 │       ├── đọc user-scoped journal
                 │       └── GET session hiện hoạt nếu có
                 │
                 └── createSession(topicId, scope, mode, limit)
                         ├── journal pending create + idempotency key
                         └── POST learning/flashcard-sessions
                 ▼
FlashcardSessionDto (server snapshot)
                 ▼
Màn Flashcard: rate từng thẻ (1/3/5)
                 │ POST /:id/reviews
                 ▼
Màn Quiz trong cùng Session
                 │ answers lưu state trong UI; Backend không có quiz draft API
                 ▼
Submit Session
                 │ pending submit journal giữ nguyên operationId/body khi retry
                 ▼
Kết quả từ Backend -> acknowledge completed session -> xóa journal active
```

Các route chính được khai báo trong `Endpoints.learning`:

- `POST learning/flashcard-sessions`
- `GET learning/flashcard-sessions/:id`
- `POST learning/flashcard-sessions/:id/reviews`
- `POST learning/flashcard-sessions/:id/submit`
- `POST learning/flashcard-sessions/:id/cancel`

Repository kiểm tra session trả về khớp create intent (topic/mode/scope). Một account có thể có transaction active; nếu resume session có context khác lựa chọn hiện tại, Provider lưu requested context riêng và UI hiển thị context thật của session khôi phục. `NO_ELIGIBLE_FLASHCARDS` được xử lý thành state riêng, không sinh dữ liệu thay thế.

## 6. User scope và local progress

`ScopedLearningLocalStateRepository` kết nối `LearningLocalDataSource` với current user ID và revision guard. Dữ liệu cục bộ chứa các phần Backend chưa cung cấp endpoint đầy đủ:

- daily goal;
- reminder preference;
- local learning snapshot dùng để hỗ trợ trải nghiệm/hiển thị;
- grammar started/completed state và revision theo user.

`VocabularyTopicsProvider.saveReviewSettings()` lưu mục tiêu và tùy chọn nhắc học qua local repository. **Reminder hiện chỉ là tùy chọn lưu cục bộ; chưa có lịch thông báo hệ điều hành được tạo.** Một số con số new/review/time preview là ước lượng UI, không phải lịch phân bổ do Backend xác nhận.

Legacy vocabulary progress được quarantine và chỉ import khi người dùng xác nhận quyền sở hữu; không tự gán snapshot legacy cho user đầu tiên đăng nhập.

## 7. Giới hạn hiện tại và lưu ý đồng bộ Web

- Học và ôn tập theo topic (`NEW`/`REVIEW`) là luồng chính tương thích hợp đồng Web/Backend.
- Các luồng random gộp nhiều topic, review-all tập hợp nhiều topic và Quick Quiz cũ không còn được xem là API flow hiện hành.
- Quiz nằm trong Flashcard Session snapshot và kết quả submit thuộc Backend session; không mô tả nó như quiz độc lập 5 câu.
- Progress và favorite/recent thuộc user; shared vocabulary content là dữ liệu catalog.
- Daily goal/reminder setting vẫn local trên thiết bị, không phải Backend analytics event hoặc notification scheduling hoàn chỉnh.

## 8. Kiểm thử

Nhóm Learning có test cho:

- Flashcard Session Provider/Repository và journal.
- API no-fallback policy.
- Local state repository và tiến trình.
- DTO/Request validation cho Flashcard, Student Vocabulary, Personal Vocabulary.
- Student Vocabulary library/provider/repository/service.
- Personal Vocabulary Provider và mutation journal.
- Grammar Test Data repository.
- Vocabulary Topics Provider và offline source-aligned fixtures.

```powershell
flutter test test/features/learning
```

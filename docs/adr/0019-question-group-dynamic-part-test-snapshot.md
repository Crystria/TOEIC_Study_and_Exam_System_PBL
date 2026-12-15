# ADR 0019 — QuestionGroup, luyện Part và snapshot lượt làm bài

- **Trạng thái** — Accepted, đã triển khai trong Question Bank và Exam.
- **Ngày quyết định** — 2026-10-27
- **Liên quan** — [ADR 0005](0005-postgresql-database.md), [ADR 0012](0012-grpc-internal-communication.md), [ADR 0020](0020-ets-sample-conversion.md), [ADR 0022](0022-polling-outbox-and-versioned-contracts.md), [ADR 0024](0024-learning-and-analytics-calculations.md).

## Bối cảnh

Một đề TOEIC Listening & Reading có bảy Part. Part 3, 4, 6 và 7 có nhiều câu dùng chung ngữ liệu. Người học có thể chọn luyện một số Part của một đề cụ thể. Nội dung dùng để chấm và xem lại cần được giữ xuyên suốt lượt làm bài, kể cả khi đề hoặc câu hỏi đã được cập nhật.

## Quyết định

### Đề thi và chế độ làm bài

- `Test` là đề đầy đủ bảy Part, 200 câu, gồm 100 Listening và 100 Reading, với thời lượng 7.200 giây. Exam kiểm tra thứ tự Part, vị trí liên tục và ID câu duy nhất. Đề được xóa mềm bằng `deletedAt`. Migration đánh dấu xóa mềm các đề Mini và đề có trạng thái `ARCHIVED`, rồi bỏ `TestType` và cột trạng thái cũ.
- `Attempt.mode` xác định `FULL` hoặc `PART`. `POST /api/v1/tests/:testId/attempts` mở Full Test. `POST /api/v1/tests/:testId/part-attempts` nhận từ một tới bảy Part khác nhau thuộc đúng đề đã chọn, với một đồng hồ đếm ngược chung. Giới hạn mặc định là 300–10.800 giây, cấu hình có thể thu hẹp trong khoảng này. Chọn đủ bảy Part vẫn giữ `mode=PART`.
- Full Test trả điểm tham khảo theo ADR 0020. Kết quả Part Test có số câu đúng, tổng số câu và accuracy chung và theo Part. Các trường điểm quy đổi là `null` ở chế độ Part.

### Ngữ liệu dùng chung

- Question Bank lưu `QuestionGroup` và `QuestionGroupAsset` cho Part 3, 4, 6, 7. Group chứa ngữ liệu dùng chung. Asset có loại `AUDIO`, `IMAGE` hoặc `TEXT` và có thứ tự. Các Part 1, 2, 5 dùng câu độc lập. Part 2 có đáp án A–C, các Part khác có A–D.
- Part 3/4 cần audio và transcript. Part 6 cần passage với các placeholder `[[1]]`, `[[2]]`… khớp với `positionInGroup`. Part 7 hỗ trợ passage hoặc asset có thứ tự. Question Bank kiểm tra thành viên, Part và tính hoàn chỉnh của group. Khi xóa group, Question Bank xóa mềm group cùng các câu con đang hoạt động.
- Exam kiểm tra bundle của các câu trong đề hoặc các Part được chọn. Nếu có câu đã xóa mềm, ngữ liệu thiếu, group thiếu thành viên hoặc đáp án và nội dung có revision khác nhau, Exam từ chối tạo lượt làm mới.

### Snapshot, deadline và sự kiện

- Khi bắt đầu, Exam lấy bundle nội dung và đáp án qua hai RPC gRPC của Question Bank. Exam ghi `AttemptPart`, `AttemptGroupSnapshot` và `AttemptQuestionSnapshot` cùng lượt làm trong một giao dịch. Snapshot giữ nội dung câu, lựa chọn, đáp án, ngữ liệu và key media. API lấy tiêu đề từ bản ghi đề thi và tạo URL từ key media đã lưu.
- Exam chấm theo snapshot. Chỉ lượt đã kết thúc mới trả đáp án đúng, giải thích và transcript. Lượt cũ được giữ ở `mode=FULL`, `snapshotVersion=0` và ở chế độ chỉ đọc, với dữ liệu đã lưu trước migration.
- Exam lưu `durationSeconds`, `deadlineAt` và `completedAt`. Redis giữ bản nháp và kiểm tra deadline khi ghi. Sau hạn, Exam dùng bản nháp hợp lệ để hoàn tất lượt làm thành `EXPIRED`. Job định kỳ và các đường dẫn đọc hoặc nộp lượt có thể kích hoạt xử lý hết hạn.
- Exam ghi kết quả và sự kiện vào outbox trong cùng giao dịch. `TestSubmittedEvent.v2` mang điểm tham khảo và nguồn bảng quy đổi cho Full. `PartPracticeSubmittedEvent.v2` mang số câu, accuracy và thống kê Part để Analytics xử lý riêng.

## Phương án đã cân nhắc

Mini Test tạo loại đề riêng trong khi nhu cầu luyện Part chọn trực tiếp từ một đề đã có. Đặt Full/Part trên lượt làm cho phép dùng cùng đề ở cả hai chế độ. Snapshot phát sinh thêm dung lượng và giữ được nội dung làm căn cứ chấm điểm sau mỗi lần cập nhật đề.

## Đối chiếu

- [Mô hình Question Bank](../../services/question-bank-service/prisma/schema.prisma), [quy tắc ngữ liệu](../../services/question-bank-service/src/modules/questions/question-rules.ts), [quy tắc đề](../../services/exam-service/src/modules/tests/test-rules.ts).
- [Mô hình Exam](../../services/exam-service/prisma/schema.prisma), [migration Mini và snapshot](../../services/exam-service/prisma/migrations/20261027090100_p0_attempt_mode_snapshot/migration.sql), [vòng đời lượt làm](../../services/exam-service/src/modules/attempts/attempts.service.ts), [quy tắc hiển thị](../../services/exam-service/src/modules/attempts/attempt-view.ts).
- [Sự kiện Full](../../packages/contracts/events/v2/TestSubmittedEvent.schema.json), [sự kiện Part](../../packages/contracts/events/v2/PartPracticeSubmittedEvent.schema.json).

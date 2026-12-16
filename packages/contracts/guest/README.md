# API khách v1 của TOEIC Master

**Giai đoạn 05 · Kiểm soát riêng hai luồng dùng thử.** [OpenAPI](../openapi/guest.v1.json) ở trạng thái `RUNTIME` gồm bốn thao tác học từ và năm thao tác thi một Part. API thành viên giữ nguyên yêu cầu xác thực.

## Trạng thái triển khai

- [Cầu nối web](../../../apps/web/src/lib/integration/guest-bridge.ts) kiểm tra yêu cầu và phản hồi. [Giao diện](../../../apps/web/src/lib/integration/public-access.ts) và [route web](../../../apps/web/src/app/api/frontend/[...path]/route.ts) dùng chung cấu hình. Khi thao tác tạm dừng, cầu nối trả 503 `GUEST_DISABLED` cho yêu cầu hợp lệ và không chuyển tiếp.
- [Gateway](../../../services/api-gateway/src/gateway/guest-policy.ts) chỉ công khai cặp phương thức và đường dẫn đã được thêm vào `releasedGuestOperations`. [Controller khách của Learning](../../../services/learning-service/src/modules/learning/guest-learning.controller.ts) kiểm tra dữ liệu đầu vào. [Dịch vụ học thử](../../../services/learning-service/src/modules/learning/guest-learning.service.ts) chỉ đọc học liệu chung và giữ lượt trong Redis.
- [Controller khách của Exam](../../../services/exam-service/src/modules/attempts/guest-exam.controller.ts) chỉ nhận yêu cầu cho một Part. [Dịch vụ thi thử](../../../services/exam-service/src/modules/attempts/guest-exam.service.ts) dùng thư viện học viên, đọc Question Bank và [lọc nội dung gửi về web](../../../services/exam-service/src/modules/attempts/guest-exam-view.ts). Redis quyết định thời điểm hết giờ và giữ bản nháp, kết quả tạm.
- [Chính sách dùng chung](../../common/src/http/guest-rollout.ts) kiểm tra lại quyền ở cả Gateway và hai controller. Việc tắt lối vào trên web không thay thế kiểm tra ở máy chủ.
- [GuestSessionStore](../../common/src/redis/guest-session.store.ts) do RedisModule cung cấp cho hai dịch vụ. Các dịch vụ dùng `GuestSessionRef` và chỉ trả dữ liệu công khai theo OpenAPI. Các hàm kiểm tra và chấm điểm truyền cho store phải đồng bộ, không có tác dụng phụ vì có thể chạy lại khi có cập nhật đồng thời.
- Giới hạn ban đầu tính theo mỗi IP trong một phút gồm 120 lượt đọc, 30 lượt bắt đầu, 300 lượt lưu nháp và 60 lượt mở quiz hoặc nộp. Các trình duyệt qua cùng IP của cầu nối dùng chung hạn mức. Đo lại với lưu lượng thực trước khi phát hành.

## Tắt riêng từng luồng trên local/test

Dùng `GUEST_LEARNING_MODE` cho flashcard và quiz, `GUEST_EXAM_MODE` cho thi một Part. Đặt cùng giá trị ở Gateway, dịch vụ tương ứng và môi trường build web. [Cấu hình Next](../../../apps/web/next.config.mjs) đóng gói hai giá trị công khai vào giao diện và cầu nối. Khi thay đổi, người vận hành cần build lại web và nạp lại cấu hình của các tiến trình liên quan. Không đưa bí mật vào các biến này.

| Giá trị | Bắt đầu và xem danh sách | Thao tác với lượt đang có |
| --- | --- | --- |
| `on` hoặc chưa đặt | Cho phép | Vẫn cần đúng phiên |
| `drain` | Tạm dừng | Chỉ `learning/quiz`, `learning/submit` hoặc `exam/draft`, `exam/submit` của luồng tương ứng |
| `off` hoặc giá trị khác | Tạm dừng | Chặn toàn bộ luồng |

Khi bảo trì, chuyển sang `drain`, chờ lượt cũ kết thúc rồi đặt `off`. Khi có lỗi phân quyền hoặc lộ nội dung, chặn ngay ở Gateway và dịch vụ bằng `off`. Gateway loại đường dẫn bị tắt khỏi danh sách công khai và định tuyến. Controller từ chối trước khi đọc dữ liệu. Không đổi chế độ DEMO, quyền đăng ký hoặc quyền ghi tài khoản. Giữ nguyên cờ của luồng còn lại. Bật lại theo thứ tự dịch vụ, Gateway rồi web và kiểm tra trên trình duyệt mới.

## Phạm vi

Trình duyệt gọi `/api/frontend/guest/` trên web học viên. Cầu nối phía máy chủ ánh xạ sang `/api/v1/guest/` tại Gateway. Chỉ chấp nhận 9 cặp phương thức và đường dẫn dưới đây. Từ chối khóa query trùng, trường ngoài danh sách kể cả trong đối tượng lồng và sai kiểu. GET nhận query, POST nhận JSON. Hai danh sách phân trang mặc định `page=1`, `size=20`, tối đa 50 mục mỗi trang.

| Phương thức và đường dẫn | Đầu vào | Kết quả HTTP 200 |
| --- | --- | --- |
| `GET learning/topics` | `page`, `size` tùy chọn | Chủ đề chung đủ từ, chỉ mã và tên cùng thông tin phân trang |
| `POST learning/start` | `topicId` | `sessionId`, `expiresAt`, 20 thẻ trong `vocabularies` |
| `POST learning/quiz` | `sessionId`, `vocabularyIds` | `quiz` gồm 20 câu kèm lựa chọn |
| `POST learning/submit` | `sessionId`, `answers` đủ 20 câu | `correctCount` trong khoảng 0–20 |
| `GET exam/tests` | `page`, `size`, `keyword` tùy chọn | Mã và tên đề cùng thông tin phân trang |
| `GET exam/parts` | `testId` | `testId`, 7 Part kèm số câu và khả năng chọn |
| `POST exam/start` | `testId`, một số nguyên `part` từ 1 đến 7, `durationSeconds` từ 300 đến 10.800 | Mã lượt, Part, giờ máy chủ, hạn nộp, các câu và nhóm của Part đã chọn |
| `POST exam/draft` | `sessionId`, `version` nguyên dương, `answers` | `version` của bản nháp đã lưu |
| `POST exam/submit` | `sessionId`, `answers` có thể rỗng | Chỉ `correctCount`, `wrongCount`, `unansweredCount`, `accuracy` |

## Ràng buộc khi kết nối

- Cầu nối kiểm tra môi trường, Origin khi ghi, kích thước và đường dẫn. Không nhận định danh người học, không gửi Bearer của thành viên hoặc tự làm mới phiên thành viên. CMS không chuyển tiếp các thao tác này. Giới hạn tần suất tại Gateway và tắt cache phản hồi phiên.
- Cầu nối tạo bí mật ngẫu nhiên cho trình duyệt, giữ trong cookie phiên `HttpOnly`, `SameSite=Strict`, `Path=/api/frontend/guest`, thêm `Secure` trên HTTPS. Với POST, chính cầu nối đặt header `X-Guest-Secret` gửi lên Gateway. Bỏ mọi giá trị header thay thế từ phía trình duyệt. Không đưa bí mật vào JavaScript, URL hoặc log.
- Mỗi lượt gắn với bản băm bí mật, loại lượt và hạn tuyệt đối trong Redis. Web chỉ giữ `sessionId` trong bộ nhớ trang. Tách khóa khách khỏi khóa tài khoản. Khi đăng nhập thành công, xóa liên kết phiên khách. Tải lại hay bắt đầu lượt mới không khôi phục kết quả cũ.
- Dùng kho học liệu sẵn có. Không tạo tài khoản, ghi tiến độ, lịch sử, thống kê hay phát sự kiện học của thành viên. Không cần migration. Giữ nguyên xác thực và phân quyền cho các chức năng khác.

## Quy tắc ngoài JSON Schema

**Flashcard.** Kiểm tra lại chủ đề khi bắt đầu. Chọn ngẫu nhiên 20 `wordKey` khác nhau trong cùng chủ đề chung, loại bản ghi đã xóa, thiếu từ hoặc nghĩa. Cố định bộ thẻ cho lượt trong 60 phút. Khi mở quiz, so sánh đủ 20 mã từ phân biệt với bộ thẻ, mỗi từ chỉ hỏi một lần. Giữ câu hỏi và khóa chấm trên máy chủ để yêu cầu lặp trả cùng bộ câu. Chỉ nộp sau khi mở quiz.

**Thi thử.** Dùng điều kiện liệt kê đề chưa xóa của thư viện học viên. Xác minh lại đề và Part khi bắt đầu. Web mặc định gửi 1.800 giây. Chỉ trả dữ liệu của Part đã chọn. Giữ `orderNo`, mã nhóm và `positionInGroup` duy nhất trong mỗi nhóm. Part 6 phải khớp các vị trí `[[n]]` trong đoạn đọc. Part 7 có thể dùng nhiều tài nguyên `TEXT` theo thứ tự ngay cả khi `passageText` rỗng. Chỉ trả URL media công khai cần dùng. Loại khóa lưu trữ, đáp án, transcript và lời giải ở mọi cấp.

**Nộp bài.** Mỗi phần tử của `answers` chứa `questionId` duy nhất thuộc lượt và `selectedOption` có trong câu. Riêng thi thử cho phép bỏ qua câu hoặc gửi `null`. Nháp và bài nộp là toàn bộ lựa chọn tại thời điểm gửi. Nháp cũ không ghi đè phiên bản mới. Khi hết giờ, chấm bản nháp cuối đã xác nhận, bỏ qua lựa chọn gửi muộn. Khi chưa nộp, giữ lượt thi đến hạn cộng 15 phút để xử lý hết giờ. Tính `accuracy` bằng số đúng chia tổng số câu của Part, bao gồm câu bỏ trống. Web hiển thị phần trăm.

**Nộp lại và lỗi.** Chuyển sang đã nộp đúng một lần. Chỉ giữ kết quả tối đa 15 phút sau khi nộp để trả lại nếu mất phản hồi. Lỗi trả JSON gồm `code` và `message` an toàn. Mã HTTP nằm ngoài thân phản hồi.

| HTTP | Cách xử lý |
| --- | --- |
| 400 | Từ chối đầu vào không hợp lệ. |
| 404 | Không tìm thấy nội dung hoặc lượt, sai bí mật hoặc Redis đã dọn khóa. |
| 409 | Dữ liệu đã đổi, sai bước, Part không khả dụng hoặc phiên bản nháp cũ. |
| 410 | Xác định được lượt đã hết hạn. Với 404 hoặc 410 của lượt, mời người dùng bắt đầu lượt mới. |
| 429 | Báo giới hạn yêu cầu và hướng dẫn thử lại. |
| 503 | Báo phụ thuộc tạm thời không sẵn sàng. Không chuyển sang DEMO hay lưu thay thế vào CSDL. |

## Kiểm chứng ngoại tuyến

[Ví dụ tổng hợp](./examples.cjs) dùng cùng `operationId` với OpenAPI. Mỗi mục có `request`, `response`, `error` kèm HTTP `status`, `forbiddenRequest` và `forbiddenResponse`. Query được biểu diễn sau bước phân tích kiểu dữ liệu. Các trường bị cấm được ghép vào ví dụ hợp lệ để kiểm tra từ chối.

Từ thư mục gốc, chạy `npm run validate:guest -w @toeic/contracts` để [kiểm tra](./verify.cjs) các ví dụ với phần JSON Schema dùng trong hợp đồng, giới hạn trường và quan hệ giữa các mẫu. Chạy `npm test -w @toeic/web` để kiểm tra [bộ phân tích web](../../../apps/web/src/lib/integration/guest-contracts.ts) trên [cùng bộ mẫu](../../../apps/web/tests/guest-contracts.test.ts). Chạy `npm test -w @toeic/learning-service -- --runInBand guest-learning.spec.ts` để kiểm tra [xử lý lượt và chấm quiz](../../../services/learning-service/src/modules/learning/guest-learning.spec.ts). Chạy `npm test -w @toeic/exam-service -- --runInBand guest-exam.spec.ts` để kiểm tra [thư viện, lượt thi và chấm một Part](../../../services/exam-service/src/modules/attempts/guest-exam.spec.ts). Các lệnh này không khởi động dịch vụ.

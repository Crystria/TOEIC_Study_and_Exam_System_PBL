# ADR 0020 — Bảng điểm tham khảo cho Full Test

- **Trạng thái** — Accepted, đã triển khai. Quyết định ban đầu yêu cầu duyệt bảng mẫu trước khi phát hành Full Test.
- **Ngày quyết định** — 2026-10-27
- **Liên quan** — [ADR 0019](0019-question-group-dynamic-part-test-snapshot.md), [ADR 0024](0024-learning-and-analytics-calculations.md).

## Bối cảnh

Full Test cần trả điểm tham khảo theo thang TOEIC Listening & Reading. Dùng bảng phiên bản hóa giúp kết quả có thể truy về cấu hình chấm điểm tại thời điểm hoàn tất lượt làm và cho phép cập nhật dữ liệu quy đổi độc lập với thuật toán chấm.

## Quyết định

- Exam dùng hai bảng JSON riêng cho Listening (Part 1–4) và Reading (Part 5–7). Mỗi bảng có 101 giá trị ứng với 0–100 câu đúng. Điểm mỗi kỹ năng từ 5 đến 495, theo bội số của 5, rồi cộng thành điểm tổng 10–990. Bảng hiện tại cho 5 điểm mỗi kỹ năng tại mốc 0 câu đúng.
- Hai tệp có cùng phiên bản `2026.10-sample`, cờ `official: false`, trường `source` ghi nguồn 990prep và trường `note` ghi đây là bảng mẫu. Giá trị trong hai tệp là dữ liệu Exam tra cứu khi chấm.
- Khi khởi tạo, Exam đọc hai tệp và kiểm tra metadata bắt buộc, số lượng giá trị, kiểu số nguyên, miền 5–495, bội số của 5 và tính không giảm. Production dừng khởi động nếu bước đọc hoặc kiểm tra thất bại. Môi trường ngoài production có thể nạp công thức qua `ETS_ALLOW_DEV_FALLBACK=true`. Hoàn tất Full Test yêu cầu cả hai kỹ năng dùng bảng cùng phiên bản, nên dữ liệu `dev-formula` chỉ phục vụ việc khởi tạo và thử tra điểm.
- Kết quả Full Test và `TestSubmittedEvent.v2` lưu thông tin chấm `method: LOOKUP`, `tableVersion` và `official: false`. API trả thông báo điểm quy đổi mang tính tham khảo để Web và Mobile hiển thị. Kết quả Part Test chỉ tính số câu đúng, tổng số câu và accuracy.

## Phương án đã cân nhắc

Nội suy từ các mốc rời rạc khiến giá trị giữa các mốc phụ thuộc cách chọn công thức. Dùng chung một bảng cho hai kỹ năng làm mất đường quy đổi riêng của Listening và Reading. Hai bảng đầy đủ cho phép tra trực tiếp và kiểm thử các mốc tham chiếu.

## Hệ quả

Khi thay bảng tham khảo, cập nhật đồng thời hai tệp JSON, tăng phiên bản và kiểm tra lại mốc tham chiếu. Kết quả đã chấm giữ điểm và phiên bản đã lưu. Release Full Test vẫn theo điều kiện duyệt bảng trong quyết định ban đầu.

## Đối chiếu

- [Bảng Listening](../../services/exam-service/src/scoring/ets-listening.json), [bảng Reading](../../services/exam-service/src/scoring/ets-reading.json), [trình kiểm tra bảng](../../services/exam-service/src/scoring/ets-score-table.ts).
- [Dịch vụ chấm điểm](../../services/exam-service/src/scoring/scoring.service.ts), [kiểm thử bảng và giá trị mốc](../../services/exam-service/src/scoring/ets-score-table.spec.ts), [kết quả API](../../services/exam-service/src/modules/attempts/attempt-view.ts).
- [Hiển thị kết quả Web](../../apps/web/src/components/integration/attempt-result.tsx), [hiển thị kết quả Mobile](../../apps/mobile/lib/features/mock_test/screens/test_result/mock_test_result_screen.dart).

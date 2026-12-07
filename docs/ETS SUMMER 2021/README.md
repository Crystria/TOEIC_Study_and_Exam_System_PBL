# Link làm đề ETS SUMMER 2021

Các link dưới đây mở trang chi tiết đề trên Web của dự án. Chạy hệ thống và khôi phục gói dữ liệu trước khi mở link. Với bản demo dùng chung, thay `http://localhost:3006` bằng địa chỉ Web của nhóm và sử dụng cùng snapshot để giữ nguyên ID đề.

| Đề | Link làm bài trên máy local | Dữ liệu câu hỏi |
| --- | --- | --- |
| Test 01 | [Mở Test 01](http://localhost:3006/exam/102614c6-e637-4d6a-85e3-4d6eb4e3fc2f) | [JSON](../../data/toeic/ets-2021-summer/test-01.json) |
| Test 02 | [Mở Test 02](http://localhost:3006/exam/ffde533e-69dd-4a12-aacd-58b73f4cfbba) | [JSON](../../data/toeic/ets-2021-summer/test-02.json) |
| Test 03 | [Mở Test 03](http://localhost:3006/exam/d6c73938-f232-41f4-922c-3c11deed36f7) | [JSON](../../data/toeic/ets-2021-summer/test-03.json) |
| Test 04 | [Mở Test 04](http://localhost:3006/exam/30d28b11-dc9c-473b-81fe-761f53153fbb) | [JSON](../../data/toeic/ets-2021-summer/test-04.json) |
| Test 05 | [Mở Test 05](http://localhost:3006/exam/13872d60-7142-4102-a4a9-873e57f32bdb) | [JSON](../../data/toeic/ets-2021-summer/test-05.json) |

Mỗi đề Full có 200 câu và 120 phút. Các file JSON chứa đáp án, dùng để đối chiếu nội dung khi bàn giao nhóm.

## Tài liệu theo từng test

[Test 01](Test%2001/) · [Test 02](Test%2002/) · [Test 03](Test%2003/) · [Test 04](Test%2004/) · [Test 05](Test%2005/)

Mỗi thư mục có PDF đề Listening và Reading, MP3 nguyên bài, 54 clip Listening theo câu hoặc nhóm câu, ảnh đáp án, và PDF lời giải Listening và Reading từ bộ nguồn. Bộ nguồn này không có bảng quy đổi điểm riêng.

## Bàn giao cho nhóm

1. Commit thư mục tài liệu này và [bộ JSON](../../data/toeic/ets-2021-summer/) cùng nhánh code. Chia sẻ riêng file ZIP `handoff-ets-summer-2021-*.zip` từ thư mục `private/` với người cần dựng bản demo. ZIP chứa dữ liệu tài khoản và lịch sử sử dụng của môi trường nguồn. Chỉ chia sẻ bản snapshot phù hợp với phạm vi nhóm.
2. Trên máy nhận, lấy code và làm theo mục 2–7 của [hướng dẫn chạy dự án](../HUONG_DAN_CHAY_DU_AN_VA_NHAP_DE.md). Giải nén sao cho file `exam_db.dump` nằm ngay dưới `private/handoff/`. Dùng database mới và giữ nguyên cây thư mục `toeic-media/`.
3. Dùng tài khoản học viên test để mở [thư viện đề thi](http://localhost:3006/exam), chọn một đề rồi phát thử audio. Nếu chỉ cần nhóm xem trực tiếp qua một link từ máy khác, nhóm cần địa chỉ Web có thể truy cập từ máy đó.

Các file JSON là bản nội dung để đọc và đối chiếu. Việc khởi động app dùng dữ liệu từ snapshot đã khôi phục.

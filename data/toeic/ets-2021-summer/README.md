# Dữ liệu ETS SUMMER 2021

`test-01.json` đến `test-05.json` lưu câu hỏi và nhóm theo thứ tự làm bài. Mỗi file có tên đề, thời lượng theo giây và ID của đề trong snapshot. Phần `payload` là nội dung gửi lên CMS khi nhập đề. Audio và ảnh có `storageKey` tương đối với bucket `toeic-media` cùng mã SHA-256 của tệp. Các tệp tương ứng nằm trong thư mục `toeic-media/` của gói snapshot.

Bộ dữ liệu có 200 câu mỗi test, theo thứ tự 6 / 25 / 39 / 30 / 30 / 16 / 54 câu cho Part 1–7. Một số câu và transcript lấy từ PDF scan và nhận dạng audio nên có thể còn lỗi chữ hoặc khoảng trắng.

Xem [link làm bài và cách khôi phục snapshot](../../../docs/ETS%20SUMMER%202021/README.md).

# Retest WEB-001 Database

Folder chứa file test WEB-001 với chế độ kiểm tra DATABASE (sử dụng user thật từ PostgreSQL).

## Mục đích
Kiểm tra chức năng "Đăng nhập hợp lệ" (WEB-001) bằng dữ liệu thực tế từ database,
khác với test mặc định ở chế độ DEMO (mock data).

## Cách chuẩn bị

### 1. Tạo user trong database
Chạy script tạo user ACTIVE (chỉ cần 1 lần):
```bash
# Hoặc dùng SQL trực tiếp:
INSERT INTO users (email, password_hash, full_name, status, email_verified, created_at)
VALUES (
  'hai@toeic.test',
  '\$2b\$10\$N.zQqo3RVmTV28.REmOJjuuVBE92u.8SIGZlF.AKBjJG1oX6m3GUK',
  'Ngô Ngọc Hải',
  'ACTIVE',
  true,
  NOW()
);
```

### 2. Đảm bảo backend chạy với DATABASE mode
Kiểm tra cấu hình BE: đảm biến `NEXT_PUBLIC_DATA_MODE=db` hoặc equivalent,
ví dụ trong `.env` hoặc docker-compose.

### 3. Chạy test
```bash
# Từ thư mục project
npx playwright test tests/web/retest/WEB-001-retest-db.spec.js --project=chromium
```

## Kết quả dự kiến

### Chế độ DATABASE (BE dùng DB auth):
- ✅ Login thành công với `hai@toeic.test` / `123456`
- 🔐 Có cookie `toeic_web_*` thực tế
- 📊 Kết quả test: Passed

### Chế độ DEMO (mặc định, không có DB auth):
- ⚠️ Login nhưng hiển thị "Khách xem thử"
- 📭 Không có cookie token thật
- 📊 Kết quả test: Mô tả hành vi DEMO (không coi là failed, chỉ ghi nhận)

## Ghi chú
File này được tạo để đối chiếu kết quả giữa DEMO mode và DATABASE mode.
File test gốc `WEB-001.spec.js` vẫn dùng DEMO mode như cũ.
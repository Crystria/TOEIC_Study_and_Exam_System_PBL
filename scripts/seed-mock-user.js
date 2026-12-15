// scripts/seed-mock-user.js
// Script tạo user mock ACTIVE cho WEB-001 (Đăng nhập hợp lệ)
// Chạy: node scripts/seed-mock-user.js
//
// Yêu cầu test WEB-001:
// - Pre-condition: User ACTIVE; chưa đăng nhập
// - Test procedure: Mở login, nhập tài khoản ACTIVE đúng, Submit
// - Expected: Chuyển vào vùng đã đăng nhập đúng user

import { PrismaClient } from '../services/auth-service/src/generated/prisma';
import bcrypt from 'bcrypt';

const DATABASE_URL = process.env.DATABASE_URL || `postgresql://${process.env.POSTGRES_USER}:${process.env.POSTGRES_PASSWORD}@localhost:${process.env.POSTGRES_PORT}/auth_db`;

async function main() {
  console.log('🔗 Kết nối database...');
  const prisma = new PrismaClient({ datasourceUrl: DATABASE_URL });

  // 1. Hash password (WEB-001 thường dùng password '123456' hoặc tương tự)
  const passwordPlain = '123456';
  const hash = await bcrypt.hash(passwordPlain, 12);

  // 2. Tạo user ACTIVE (đây là user chính WEB-001 sẽ test)
  const user = await prisma.user.create({
    data: {
      email: 'hai@toeic.test',              // email dùng test WEB-001
      passwordHash: hash,                    // password đã hash
      fullName: 'Ngô Ngọc Hải',              // tên hiển thị
      status: 'ACTIVE',                      // QUAN TRỌNG: ACTIVE để test WEB-001 pass
      // Nếu có thể thêm role qua UserRole, có thể enable ở đây
      // roles: { create: [{ roleCode: 'USER' }] },
    },
  });

  console.log('✅ Đã tạo user ACTIVE cho WEB-001:');
  console.log('   📧 Email: ', user.email);
  console.log('   🔑 Mật khẩu (plaintext): ', passwordPlain);
  console.log('   👥 Tên: ', user.fullName);
  console.log('   ✅ Trạng thái: ', user.status);
  console.log('   🆔 ID: ', user.id);

  // 3. (Tùy chọn) Tạo role USER cho user này nếu bảng user_roles tồn tại
  // await prisma.user_role.create({
  //   data: {
  //     userId: user.id,
  //     roleCode: 'USER',
  //   },
  // });

  console.log('\n📋 Ghi chú cho test WEB-001:');
  console.log('   - User có status ACTIVE để test "Đăng nhập hợp lệ"');
  console.log('   - Password "123456" sẽ login thành công trong DEMO mode');
  console.log('   - Trong DEMO, không cần API thật, test thông qua UI/Web');
  console.log('   - User này có thể dùng cho các test khác: WEB-002 (sai pass), WEB-004 (duy trì phiên)...');

  await prisma.$disconnect();
}

main()
  .catch((e) => {
    console.error('❌ Lỗi seed:', e);
    process.exit(1);
  });
// scripts/seed-user-sql.mjs
// Sử dụng psql client trực tiếp để tạo user ACTIVE cho WEB-001
// Không phụ thuộc Prisma ES modules - chạy qua PostgreSQL CLI
//
// Chạy: node scripts/seed-user-sql.mjs
//      hoặc: docker exec -i toeic-postgres psql -U toeic -d auth_db -f seed-user-sql.txt

import { execSync } from 'node:child_process';
import { createReadStream } from 'node:fs';

async function main() {
  console.log('🔗 Tạo user ACTIVE cho test WEB-001 (Đăng nhập hợp lệ)');
  console.log('');

  // 1. Tạo password hash bằng bcrypt (tạo qua node)
  const { hashSync } = await import('bcrypt');
  const passwordPlain = '123456';
  const passwordHash = hashSync(passwordPlain, 12);

  console.log('📋 Thông tin user sẽ tạo:');
  console.log('   Email: hai@toeic.test');
  console.log('   Mật khẩu (plaintext): ', passwordPlain);
  console.log('   Trạng thái: ACTIVE');
  console.log('');

  // 2. Sử dụng psql để INSERT vào database
  // Cách 1: Nếu psql có sẵn trong PATH
  try {
    const sql = `
      INSERT INTO users (email, password_hash, full_name, status, email_verified, created_at)
      VALUES (
        'hai@toeic.test',
        '${passwordHash}',
        'Ngô Ngọc Hải',
        'ACTIVE',
        true,
        NOW()
      )
      ON CONFLICT (email) DO UPDATE
      SET password_hash = EXCLUDED.password_hash,
          full_name = EXCLUDED.full_name,
          status = EXCLUDED.status,
          updated_at = NOW();
    `;

    execSync(`psql -U toeic -d auth_db -c "${sql.replace(/\n/g, ' ')}"`, { stdio: 'inherit' });
    console.log('✅ Đã INSERT user vào database auth_db thành công!');
  } catch (err1) {
    // Cách 2: Nếu không có psql trong PATH nhưng có docker exec
    console.log('⚠️  psql không sẵn sàng, thử qua docker exec...');
    try {
      const sql = `
        INSERT INTO users (email, password_hash, full_name, status, email_verified, created_at)
        VALUES (
          'hai@toeic.test',
          '${passwordHash}',
          'Ngô Ngọc Hải',
          'ACTIVE',
          true,
          NOW()
        )
        ON CONFLICT (email) DO UPDATE
        SET password_hash = EXCLUDED.password_hash,
            full_name = EXCLUDED.full_name,
            status = EXCLUDED.status,
            updated_at = NOW();
      `;
      execSync(`docker exec toeic-postgres psql -U toeic -d auth_db -c "${sql.replace(/\n/g, ' ')}"`, { stdio: 'inherit' });
      console.log('✅ Đã INSERT user qua docker exec!');
    } catch (err2) {
      console.log('⚠️  Cách thứ 2 cũng thất bại, cung cấp SQL thủ công:');
      console.log('');
      console.log('--- SQL CẦN CHẠY TRỰC TIẾP ---');
      console.log(`INSERT INTO users (email, password_hash, full_name, status, email_verified, created_at)
VALUES (
  'hai@toeic.test',
  '${passwordHash}',
  'Ngô Ngọc Hải',
  'ACTIVE',
  true,
  NOW()
);
`);
      console.log('---');
      console.log('Sau khi chạy SQL trên, user đã sẵn sàng dùng cho test WEB-001.');
    }
  }

  console.log('');
  console.log('📋 Ghi chú test WEB-001:');
  console.log('   - Mở login page, nhập hai@toeic.test / 123456');
  console.log('   - Kết quả: Chuyển vào vùng đã đăng nhập đúng user');
  console.log('   - Password "123456" sẽ login thành công trong DEMO mode');
}

main().catch(console.error);
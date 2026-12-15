# PowerShell script to run the seed
param($DbUrl)

$ErrorActionPreference = "Stop"

# Build DATABASE_URL if not provided
if (-not $DbUrl) {
    $DbUrl = "postgresql://$env:POSTGRES_USER:$env:POSTGRES_PASSWORD@localhost:$env:POSTGRES_PORT/auth_db"
}

Write-Host "🔗 Đang kết nối database: $DbUrl" -ForegroundColor Cyan

# Chạy script seed
& node "D:\DaiHoc\kỳ 9\PBL\project\TOEIC_Study_and_Exam_System_PBL\scripts\seed-mock-user.mjs" -DbUrl $DbUrl

Write-Host "✅ Hoàn thành tạo user mock cho WEB-001" -ForegroundColor Green
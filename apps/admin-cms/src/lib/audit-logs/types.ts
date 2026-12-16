export interface AuditDisplayEntry {
  id: string;
  action: string | null;
  actorName: string | null;
  targetName: string | null;
  createdAt: string | null;
}
export interface AuditLogSummary extends AuditDisplayEntry {
  userId: string | null;
  targetType: string | null;
  targetId: string | null;
}
export type AuditPreview = 'normal' | 'slow' | 'empty' | 'error';
export interface AuditQuery {
  keyword: string;
  action: string;
  page: number;
  size: number;
}
export interface AuditPage {
  items: AuditLogSummary[];
  total: number;
  catalogTotal: number;
  page: number;
  size: number;
  totalPages: number;
}
// Local UI choices only. The audit endpoint defaults to 1/20 and has no DTO bounds.
export const AUDIT_DEMO_PAGE_SIZES = [6, 12, 24] as const;
export const DEFAULT_AUDIT_QUERY: AuditQuery = { keyword: '', action: '', page: 1, size: 6 };

const auditActionLabels = new Map([
  ['USER_LOGIN', 'Đăng nhập'],
  ['USER_REGISTERED', 'Đăng ký tài khoản'],
  ['USER_ROLES_CHANGED', 'Thay đổi vai trò'],
  ['USER_STATUS_CHANGED', 'Thay đổi trạng thái tài khoản'],
  ['PASSWORD_CHANGED', 'Đổi mật khẩu'],
  ['PASSWORD_RESET', 'Đặt lại mật khẩu'],
  ['BOOTSTRAP_SYSTEM_ADMIN', 'Khởi tạo quản trị hệ thống'],
  ['DEV_CONTENT_ADMIN_CREATED', 'Tạo tài khoản quản trị nội dung'],
]);

export function auditActionLabel(action: string | null): string {
  const code = action?.trim();
  if (!code) return 'Chưa có thông tin hành động';
  return auditActionLabels.get(code) ?? 'Hành động chưa xác định';
}
export function formatAuditTime(value: string | null): string {
  if (!value || !Number.isFinite(Date.parse(value))) return 'Chưa có dữ liệu';
  return new Intl.DateTimeFormat('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).format(new Date(value));
}

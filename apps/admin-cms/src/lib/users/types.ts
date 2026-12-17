// Minimal CMS read model, not an auth entity, authoring DTO or server response.
export const ACCOUNT_PAGE_SIZE = 9;
export const EDITABLE_USER_STATUSES = ['ACTIVE', 'LOCKED', 'DISABLED'] as const;
export const USER_STATUSES = [...EDITABLE_USER_STATUSES, 'PENDING'] as const;
export type UserStatus = (typeof USER_STATUSES)[number];
export const USER_ROLES = ['SYSTEM_ADMIN', 'CONTENT_ADMIN', 'USER'] as const;
export type UserRoleCode = (typeof USER_ROLES)[number];
export const USER_STATUS_LABELS: Record<UserStatus, string> = {
  ACTIVE: 'Hoạt động',
  LOCKED: 'Tạm khóa',
  DISABLED: 'Vô hiệu',
  PENDING: 'Chờ xử lý',
};
export const USER_ROLE_LABELS: Record<UserRoleCode, string> = {
  SYSTEM_ADMIN: 'Quản trị hệ thống',
  CONTENT_ADMIN: 'Quản trị nội dung',
  USER: 'Học viên',
};
export interface UserSummary {
  id: string;
  fullName: string | null;
  email: string | null;
  roles: readonly UserRoleCode[] | null;
  status: UserStatus | null;
}
export type UserPreview = 'normal' | 'slow' | 'empty' | 'error';
export interface UserQuery {
  keyword: string;
  role: UserRoleCode | '';
  status: UserStatus | '';
  page: number;
  size: number;
}
export interface UserPage {
  items: UserSummary[];
  total: number;
  catalogTotal: number;
  page: number;
  size: number;
  totalPages: number;
}
// Independently verified in Auth/User ListUsersQueryDto: page>=1, size 1..50.
export const DEFAULT_USER_QUERY: UserQuery = {
  keyword: '',
  role: '',
  status: '',
  page: 1,
  size: 20,
};

'use client';
import Link from 'next/link';
import { Icon, type IconName } from '../../../../web/src/components/ui/icon';
import {
  CMS_DESTINATIONS,
  DEMO_PERSONAS,
  canViewDemoDestination,
  demoHref,
  type DemoRole,
  type CmsPath,
} from '@/lib/demo/cms-fixtures';

const destinationIcons = {
  '/media': 'headphones',
  '/questions': 'clipboard',
  '/tests': 'clipboard',
  '/lessons': 'book',
  '/vocabulary': 'bookmark',
  '/topics': 'layers',
  '/users': 'user',
  '/audit-logs': 'clock',
} satisfies Record<CmsPath, IconName>;

export function Sidebar({
  pathname,
  role,
  onNavigate,
  roles,
  systemAdmin = false,
}: {
  pathname: string;
  role: DemoRole;
  onNavigate?: () => void;
  roles?: readonly string[];
  systemAdmin?: boolean;
}) {
  const destinations = CMS_DESTINATIONS.filter(
    (item) =>
      !item.hiddenFromNavigation &&
      (roles?.includes(item.role) || canViewDemoDestination(item, role)),
  );
  const link = (path: Parameters<typeof demoHref>[0]) => (roles ? path : demoHref(path, role));
  const groups = systemAdmin
    ? [
        { label: 'Hệ thống', items: destinations.filter((item) => item.role === 'SYSTEM_ADMIN') },
        { label: 'Nội dung', items: destinations.filter((item) => item.role === 'CONTENT_ADMIN') },
      ]
    : [{ label: roles ? 'Quyền tài khoản' : destinations[0]?.group, items: destinations }];
  return (
    <>
      <Link
        className="cms-brand"
        href={link(DEMO_PERSONAS[systemAdmin ? 'SYSTEM_ADMIN' : role].home)}
        onClick={onNavigate}
      >
        <span className="cms-brand-mark" aria-hidden="true">
          T
        </span>
        <span>
          TOEIC <strong>Master</strong>
          <small>{systemAdmin ? 'ADMIN CMS' : 'KHÔNG GIAN QUẢN TRỊ'}</small>
        </span>
      </Link>
      <nav aria-label="Điều hướng CMS" className="cms-navigation">
        {groups.map(({ label, items }) => (
          <div key={label} className="cms-nav-group">
            <p className="cms-nav-label">{label}</p>
            <ul>
              {items.map((item) => (
                <li key={item.href}>
                  <Link
                    href={link(item.href)}
                    onClick={onNavigate}
                    aria-current={pathname === item.href ? 'page' : undefined}
                  >
                    <span className="cms-nav-icon" aria-hidden="true">
                      {systemAdmin ? <Icon name={destinationIcons[item.href]} /> : item.shortLabel}
                    </span>
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>
      {!roles && !systemAdmin && (
        <div className="cms-sidebar-note">
          <span className="cms-badge">BẢN XEM THỬ</span>
          <p>Khám phá giao diện theo vai trò minh họa. Chưa kết nối dữ liệu quản trị.</p>
          <Link href="/login" onClick={onNavigate}>
            Về trang đăng nhập <span aria-hidden="true">↗</span>
          </Link>
        </div>
      )}
      {!systemAdmin && <p className="cms-sidebar-footer">TOEIC Master · Admin CMS</p>}
    </>
  );
}

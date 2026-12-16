import { Icon } from '../../../../web/src/components/ui/icon';
import { auditActionLabel, formatAuditTime, type AuditDisplayEntry } from '@/lib/audit-logs/types';

export function AuditRows({ items, label }: { items: AuditDisplayEntry[]; label: string }) {
  return (
    <>
      <div className="audit-list-heading" aria-hidden="true">
        <span>Hành động</span>
        <span>Người thực hiện</span>
        <span>Đối tượng</span>
        <span>Thời gian ghi</span>
      </div>
      <ul className="audit-list" aria-label={label}>
        {items.map((item) => (
          <li key={item.id} data-audit-id={item.id}>
            <div className="audit-name">
              <span className="audit-event-icon">
                <Icon
                  name={item.action === 'USER_LOGIN' ? 'lock' : 'clipboard'}
                  width={17}
                  height={17}
                />
              </span>
              <div>
                <span className="audit-cell-label">Hành động</span>
                <h3>{auditActionLabel(item.action)}</h3>
              </div>
            </div>
            <div>
              <span className="audit-cell-label">Người thực hiện</span>
              {item.actorName?.trim() || 'Không rõ người thực hiện'}
            </div>
            <div>
              <span className="audit-cell-label">Đối tượng</span>
              {item.targetName?.trim() || 'Không rõ đối tượng'}
            </div>
            <div>
              <span className="audit-cell-label">Thời gian ghi</span>
              {item.createdAt ? (
                <time dateTime={item.createdAt}>{formatAuditTime(item.createdAt)}</time>
              ) : (
                'Chưa có dữ liệu'
              )}
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}

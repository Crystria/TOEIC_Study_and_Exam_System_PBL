import { NumberedPagination } from '@/components/ui/numbered-pagination';
import { ACCOUNT_PAGE_SIZE } from '@/lib/users/types';

export function AccountPagination({
  page,
  total,
  onPage,
}: {
  page: number;
  total: number;
  onPage: (page: number) => void;
}) {
  const totalPages = Math.max(1, Math.ceil(total / ACCOUNT_PAGE_SIZE));
  const first = (page - 1) * ACCOUNT_PAGE_SIZE + 1;
  const last = Math.min(total, first + ACCOUNT_PAGE_SIZE - 1);
  return (
    <div className="account-pagination">
      {total > 0 && first <= last && (
        <p>
          Hiển thị {first}–{last} trong {total} tài khoản
        </p>
      )}
      <NumberedPagination page={page} totalPages={totalPages} onPage={onPage} />
    </div>
  );
}

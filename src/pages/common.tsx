import type { ReactNode } from 'react';
import type { AsyncState } from '../state/hooks';
import { Empty, ErrorBox, Loading, Pager } from '../ui/kit';

/** Danh sách phân trang: đang tải, lỗi (có nút thử lại), rỗng, hoặc dữ liệu. */
export function ListView<T>({ q, rows, page, onPage, empty, hint, children }: {
  q: AsyncState<unknown>; rows: T[] | undefined; page: number; onPage: (p: number) => void; empty: string; hint?: string; children: (rows: T[]) => ReactNode;
}) {
  if (q.error) return <ErrorBox error={q.error} onRetry={q.reload} />;
  if (!rows) return <Loading />;
  if (rows.length === 0 && page === 0) return <Empty title={empty} hint={hint} />;
  return (
    <>
      {children(rows)}
      <Pager page={page} totalPages={q.page?.totalPages ?? 1} total={q.page?.totalElements ?? rows.length} onPage={onPage} />
    </>
  );
}

/** Số trong đường dẫn hoặc query; undefined nếu không hợp lệ. */
export const idParam = (v: string | null | undefined): number | undefined => (v && /^\d+$/.test(v) ? Number(v) : undefined);

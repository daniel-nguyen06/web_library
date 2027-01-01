import { Link, useNavigate } from 'react-router-dom';
import * as api from '../api/real';
import * as F from '../domain/fmt';
import { useApp } from '../state/app';
import { useAsync } from '../state/hooks';
import { TxTable } from '../ui/domain';
import { Button, Empty, ErrorBox, Loading, PageHeader, Panel, Stat } from '../ui/kit';

export function Dashboard() {
  const { user } = useApp();
  const nav = useNavigate();
  const stats = useAsync(() => api.dashboard(), []);
  const tx = useAsync(() => api.listTransactions({ size: 7, sort: 'transactedAt,desc' }), []);
  const overdue = useAsync(() => api.listLoans({ status: 'OVERDUE', size: 5, sort: 'dueAt,asc' }), []);
  const s = stats.data;
  const reload = () => { stats.reload(); tx.reload(); overdue.reload(); };
  return (
    <>
      <PageHeader title={`Xin chào, ${user?.username}`} subtitle={s ? `Số liệu lúc ${F.isoDateTime(s.generatedAt)}` : undefined} actions={<>
        <Button variant="primary" onClick={() => nav('/borrow')}>Mượn sách</Button>
        <Button onClick={() => nav('/return')}>Trả sách</Button>
        <Button onClick={() => nav('/finance')}>Nạp tiền, nộp phạt</Button>
        <Button onClick={reload}>Tải lại</Button>
      </>} />
      {stats.error ? <ErrorBox error={stats.error} onRetry={stats.reload} /> : !s ? <Loading /> : (
        <div className="grid grid-4" style={{ marginBottom: 18 }}>
          <Stat label="Mượn hôm nay" value={s.today.borrowed} hint={`Trả hôm nay: ${s.today.returned}`} to="/transactions" />
          <Stat label="Sách đang mượn" value={s.openLoans} to="/loans" />
          <Stat label="Sách quá hạn" value={s.overdueLoans} tone={s.overdueLoans ? 'red' : undefined} to="/loans?status=OVERDUE" />
          <Stat label="Cần đối soát" value={s.unknownOperations + s.openIssues} tone={s.unknownOperations + s.openIssues ? 'amber' : undefined}
            hint={`${s.unknownOperations} chưa xác định, ${s.openIssues} cảnh báo`} to="/reconciliation" />
          <Stat label="Sinh viên" value={s.students} to="/students" />
          <Stat label="Thẻ đang dùng" value={s.activeCards} to="/cards?filter=active" />
          <Stat label="Đầu sách" value={s.books} hint={`${s.copies.AVAILABLE} bản sẵn sàng, ${s.copies.LOST + s.copies.DAMAGED} mất hoặc hỏng`} to="/books" />
          <Stat label="Nạp tiền hôm nay" value={F.money(s.today.topupVnd)} hint={`Thu phạt: ${F.money(s.today.finePaidVnd)}`} to="/transactions?type=TOPUP" />
        </div>
      )}
      <div className="grid grid-main">
        <Panel title="Giao dịch gần đây" actions={<Link to="/transactions">Xem tất cả</Link>}>
          {tx.error ? <ErrorBox error={tx.error} onRetry={tx.reload} /> : !tx.data ? <Loading /> : tx.data.length ? <TxTable rows={tx.data} /> : <Empty title="Chưa có giao dịch" />}
        </Panel>
        <Panel title="Quá hạn lâu nhất" actions={<Link to="/loans?status=OVERDUE">Xem tất cả</Link>}>
          {overdue.error ? <ErrorBox error={overdue.error} onRetry={overdue.reload} /> : !overdue.data ? <Loading /> : overdue.data.length === 0 ? <Empty title="Không có sách quá hạn" /> : (
            <div className="stack">
              {overdue.data.map((l) => (
                <Link key={l.id} to={`/loans/${l.id}`} style={{ textDecoration: 'none', color: 'inherit' }}>
                  <strong>{l.bookTitle}</strong><br /><small className="muted">{l.studentName} · quá hạn {l.lateDays} ngày</small>
                </Link>
              ))}
            </div>
          )}
        </Panel>
      </div>
    </>
  );
}

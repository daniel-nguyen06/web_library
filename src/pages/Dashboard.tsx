import { Link, useNavigate } from 'react-router-dom';
import { demoBackend } from '../demo/backend';
import * as F from '../domain/fmt';
import { useDemo } from '../state/hooks';
import { useApp } from '../state/app';
import { CardPill, TxStatusPill, TxTypeLabel } from '../ui/domain';
import { Button, DataTable, Empty, Note, PageHeader, Panel, Pill, Stat } from '../ui/kit';

export function Dashboard() {
  const { user, mode } = useApp();
  const nav = useNavigate();
  const stats = useDemo(() => demoBackend.stats());
  const notices = useDemo(() => demoBackend.notices());
  const tx = useDemo(() => demoBackend.journal('all'));
  const loans = useDemo(() => demoBackend.listActiveLoans('overdue'));
  const cards = useDemo(() => demoBackend.listCards('', 'PIN_BLOCKED'));
  const s = stats.ok ? stats.data : null;

  return (
    <>
      <PageHeader
        title={`Xin chào, ${user?.name ?? 'Thủ thư'}`}
        subtitle={new Date().toLocaleDateString('vi-VN', { weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric' })}
        actions={<>
          <Button variant="primary" onClick={() => nav('/borrow')}>Mượn sách</Button>
          <Button onClick={() => nav('/return')}>Trả sách</Button>
          <Button onClick={() => nav('/finance')}>Nạp tiền / Phạt</Button>
        </>}
      />
      {mode === 'real' && <Note tone="blue" title="Số liệu trên trang này là mô phỏng">Backend chưa có API thống kê, sách, mượn/trả, ví và đối soát. Phần Sinh viên và Đầu đọc thẻ dùng dữ liệu thật.</Note>}

      {s && (
        <div className="grid grid-4" style={{ marginBottom: 18 }}>
          <Stat label="Lượt mượn hôm nay" value={s.borrowsToday} hint={`${s.activeLoans} sách đang mượn`} to="/loans" />
          <Stat label="Sách quá hạn" value={s.overdueLoans} tone={s.overdueLoans ? 'red' : undefined} to="/loans?filter=overdue" />
          <Stat label="Cần đối soát" value={s.reconOpen} tone={s.reconOpen ? 'amber' : undefined} to="/reconciliation" />
          <Stat label="Thẻ khóa PIN" value={s.blockedCards} tone={s.blockedCards ? 'amber' : undefined} to="/cards?filter=PIN_BLOCKED" />
          <Stat label="Sinh viên" value={s.readers} hint={`${s.activeCards} thẻ hoạt động`} to="/students" />
          <Stat label="Đầu sách" value={s.titles} to="/books" />
          <Stat label="Tổng số dư trên thẻ" value={F.money(s.totalBalance)} hint={`Nạp hôm nay ${F.money(s.topUpToday)}`} to="/wallet" />
          <Stat label="Tổng nợ phạt" value={F.money(s.totalDebt)} hint={`Thu phạt hôm nay ${F.money(s.finesToday)}`} tone={s.totalDebt ? 'red' : undefined} to="/wallet" />
        </div>
      )}

      <div className="grid grid-main">
        <Panel title="Giao dịch gần đây" actions={<Link to="/transactions">Xem tất cả</Link>}>
          {tx.ok && tx.data.length ? (
            <DataTable
              caption="Giao dịch gần đây" rows={tx.data.slice(0, 7)} rowKey={(t) => t.id}
              onRowClick={(t) => nav(`/transactions/${encodeURIComponent(t.id)}`)}
              columns={[
                { key: 'id', header: 'Mã', render: (t) => <span className="mono">{t.id}</span> },
                { key: 'type', header: 'Loại', render: (t) => <TxTypeLabel type={t.type} /> },
                { key: 'who', header: 'Chủ thẻ', render: (t) => t.readerName ?? '—' },
                { key: 'time', header: 'Thời gian', render: (t) => F.dateTime(t.time) },
                { key: 'st', header: 'Trạng thái', render: (t) => <TxStatusPill status={t.status} /> },
              ]}
            />
          ) : <Empty title="Chưa có giao dịch" />}
        </Panel>

        <div>
          <Panel title="Cần xử lý" actions={<Link to="/notifications">Thông báo</Link>}>
            <div className="stack">
              {notices.ok && notices.data.filter((n) => !n.read).slice(0, 4).map((n) => (
                <Link key={n.id} to={n.targetIssueId ? `/reconciliation/${n.targetIssueId}` : n.targetCardId ? `/cards/${n.targetCardId}` : '/notifications'} style={{ textDecoration: 'none', color: 'inherit' }}>
                  <Pill tone={n.level === 'error' ? 'red' : n.level === 'warning' ? 'amber' : 'blue'}>{n.level === 'error' ? 'Lỗi' : n.level === 'warning' ? 'Cảnh báo' : 'Thông tin'}</Pill>
                  <div><strong>{n.title}</strong></div>
                  <small className="muted">{n.body}</small>
                </Link>
              ))}
              {notices.ok && !notices.data.some((n) => !n.read) && <Empty title="Không có thông báo mới" />}
            </div>
          </Panel>
          {loans.ok && loans.data.length > 0 && (
            <Panel title="Sách quá hạn" tone="danger">
              <div className="stack">
                {loans.data.slice(0, 4).map((l) => (
                  <Link key={l.id} to={`/loans/${l.id}`} style={{ textDecoration: 'none', color: 'inherit' }}>
                    <strong>{l.bookTitle}</strong><br /><small className="muted">{l.readerName} · {F.dueText(l.dueAt)}</small>
                  </Link>
                ))}
              </div>
            </Panel>
          )}
          {cards.ok && cards.data.length > 0 && (
            <Panel title="Thẻ bị khóa PIN" tone="warn">
              <div className="stack">
                {cards.data.map((c) => (
                  <Link key={c.id} to={`/cards/${c.id}`} className="row-between" style={{ textDecoration: 'none', color: 'inherit' }}>
                    <span><strong>{c.holderName}</strong><br /><small className="mono">{c.cardNo}</small></span><CardPill status={c.status} />
                  </Link>
                ))}
              </div>
            </Panel>
          )}
        </div>
      </div>
    </>
  );
}

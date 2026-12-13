import type { ReactNode } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { demoBackend } from '../demo/backend';
import * as F from '../domain/fmt';
import { isLoanOverdue } from '../domain/rules';
import { useDemo } from '../state/hooks';
import { BookCover } from '../ui/domain';
import { Chips, DataTable, Empty, KV, PageHeader, Panel, Pill } from '../ui/kit';
import { Res } from './common';

export function LoanList() {
  const nav = useNavigate();
  const [sp, setSp] = useSearchParams();
  const filter = sp.get('filter') ?? 'all';
  const r = useDemo(() => demoBackend.listActiveLoans(filter), [filter]);
  return (
    <>
      <PageHeader title="Khoản mượn" subtitle="Sách đang được mượn (dữ liệu mô phỏng)" />
      <div className="toolbar"><Chips label="Lọc" value={filter} onChange={(v) => setSp(v === 'all' ? {} : { filter: v })} options={[{ value: 'all', label: 'Tất cả' }, { value: 'overdue', label: 'Quá hạn' }, { value: 'soon', label: 'Sắp đến hạn (≤3 ngày)' }]} /></div>
      <Res r={r}>{(ls) => ls.length === 0 ? <Empty title="Không có khoản mượn" /> : (
        <DataTable caption="Khoản mượn" rows={ls} rowKey={(l) => l.id} onRowClick={(l) => nav('/loans/' + l.id)} columns={[
          { key: 't', header: 'Sách', render: (l) => <strong>{l.bookTitle}</strong> }, { key: 'r', header: 'Người mượn', render: (l) => l.readerName ?? '—' },
          { key: 'c', header: 'Bản', render: (l) => <span className="mono">{l.copyId}</span> }, { key: 'b', header: 'Mượn', render: (l) => F.date(l.borrowedAt) },
          { key: 'd', header: 'Hạn trả', render: (l) => F.date(l.dueAt) },
          { key: 's', header: 'Tình trạng', render: (l) => <Pill tone={isLoanOverdue(l, Date.now()) ? 'red' : 'green'}>{F.dueText(l.dueAt)}</Pill> },
        ]} />
      )}</Res>
    </>
  );
}

export function LoanDetail() {
  const { id = '' } = useParams();
  const r = useDemo(() => demoBackend.getLoan(id), [id]);
  return (
    <Res r={r}>{(l) => (
      <>
        <PageHeader title={l.bookTitle} subtitle={l.bookAuthor} back={{ to: '/loans', label: 'Khoản mượn' }} />
        <div className="grid grid-main">
          <Panel title="Chi tiết"><KV rows={[
            ['Người mượn', l.readerName ?? '—'], ['Bản sách', <span className="mono">{l.copyId}</span>], ['Ngày mượn', F.date(l.borrowedAt)], ['Hạn trả', F.date(l.dueAt)],
            ['Ngày trả', l.returnedAt ? F.date(l.returnedAt) : F.dueText(l.dueAt)], ['Tiền phạt', F.money(l.fine)],
            ['Thẻ', <Link to={'/cards/' + l.cardId}>Xem thẻ</Link>],
            ...(l.borrowTxId ? [['Giao dịch mượn', <Link to={'/transactions/' + l.borrowTxId}>{l.borrowTxId}</Link>] as [string, ReactNode]] : []),
            ...(l.returnTxId ? [['Giao dịch trả', <Link to={'/transactions/' + l.returnTxId}>{l.returnTxId}</Link>] as [string, ReactNode]] : []),
          ]} />
            {l.returnedAt === 0 && <Link className="btn btn-primary" to={'/return?card=' + l.cardId}>Trả sách</Link>}</Panel>
          <BookCover title={l.bookTitle} bg={l.coverBg} fg={l.coverFg} large />
        </div>
      </>
    )}</Res>
  );
}

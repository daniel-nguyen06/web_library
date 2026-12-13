import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { demoBackend } from '../demo/backend';
import * as F from '../domain/fmt';
import { useDemo } from '../state/hooks';
import { Chips, Empty, KV, Note, PageHeader, Panel, SearchBox } from '../ui/kit';
import { TxStatusPill, TxTypeLabel } from '../ui/domain';
import { TxTable } from './Cards';
import { Res } from './common';

export function TransactionList() {
  const [q, setQ] = useState(''); const [g, setG] = useState('all');
  const r = useDemo(() => demoBackend.journal(g, undefined, q), [g, q]);
  return (
    <>
      <PageHeader title="Nhật ký giao dịch" subtitle="Nhật ký MySQL mô phỏng — chỉ thêm, không sửa" />
      <div className="toolbar"><SearchBox value={q} onChange={setQ} placeholder="Mã GD, số thẻ, sách…" />
        <Chips label="Nhóm" value={g} onChange={setG} options={[{ value: 'all', label: 'Tất cả' }, { value: 'loan', label: 'Mượn/Trả' }, { value: 'money', label: 'Tiền' }, { value: 'card', label: 'Thẻ' }, { value: 'pending', label: 'Chờ xác định' }]} /></div>
      <Res r={r}>{(t) => t.length === 0 ? <Empty title="Chưa có giao dịch" /> : <TxTable txs={t} />}</Res>
    </>
  );
}

export function TransactionDetail() {
  const { id = '' } = useParams();
  const r = useDemo(() => demoBackend.getTx(decodeURIComponent(id)), [id]);
  return (
    <Res r={r}>{(t) => (
      <>
        <PageHeader title={`Giao dịch ${t.id}`} back={{ to: '/transactions', label: 'Nhật ký' }} actions={<TxStatusPill status={t.status} />} />
        <Panel title="Chi tiết"><KV rows={[
          ['Loại', <TxTypeLabel type={t.type} />], ['Thời gian', F.dateTime(t.time)], ['Thẻ', <Link to={'/cards/' + t.cardId}>{t.cardNo}</Link>],
          ['Đầu đọc', t.readerName ?? '—'], ['Người thực hiện', t.operator ?? '—'], ['Số tiền', t.amount ? F.money(t.amount) : '—'],
          ['Số dư', `${F.money(t.balanceBefore)} → ${F.money(t.balanceAfter)}`], ['Nợ', `${F.money(t.debtBefore)} → ${F.money(t.debtAfter)}`],
          ['Bộ đếm', `${F.counter(t.counterBefore)} → ${F.counter(t.counterAfter)}`],
          ...(t.bookTitle ? [['Sách', t.bookTitle] as [string, string]] : []), ...(t.detail ? [['Ghi chú', t.detail] as [string, string]] : []),
        ]} />
          {t.status === 'PENDING' && <Note tone="amber" title="Chưa xác định kết quả"><Link to="/reconciliation">Mở trung tâm đối soát</Link> — không thực hiện lại giao dịch.</Note>}</Panel>
      </>
    )}</Res>
  );
}

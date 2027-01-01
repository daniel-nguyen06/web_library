import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import * as api from '../api/real';
import { TX_TYPES, opLabel } from '../domain/types';
import { useAsync } from '../state/hooks';
import { TxReceipt, TxTable } from '../ui/domain';
import { Chips, ErrorBox, Loading, Note, PageHeader, Panel, TextField } from '../ui/kit';
import { ListView, idParam } from './common';

export const TX_OPTIONS = [{ value: 'ALL', label: 'Tất cả' }, ...TX_TYPES.map((t) => ({ value: t as string, label: opLabel(t) }))];

export function TransactionList() {
  const [sp, setSp] = useSearchParams();
  const raw = sp.get('type') ?? 'ALL';
  const type = TX_OPTIONS.some((o) => o.value === raw) ? raw : 'ALL';
  const cardId = idParam(sp.get('cardId')), studentId = idParam(sp.get('studentId'));
  const [from, setFrom] = useState(''); const [to, setTo] = useState('');
  const [page, setPage] = useState(0);
  const badRange = !!from && !!to && from > to;
  useEffect(() => setPage(0), [type, cardId, studentId, from, to]);
  const q = useAsync(() => api.listTransactions({
    type: type === 'ALL' ? undefined : type, cardId, studentId, from: badRange ? undefined : from, to: badRange ? undefined : to, page, sort: 'transactedAt,desc',
  }), [type, cardId, studentId, from, to, page], true);
  return (
    <>
      <PageHeader title="Nhật ký giao dịch" subtitle={(cardId || studentId) ? <>Chỉ của {cardId ? `thẻ #${cardId}` : `sinh viên #${studentId}`}. <Link to="/transactions">Xem tất cả</Link></> : undefined} />
      <div className="toolbar">
        <div className="grow"><Chips label="Loại giao dịch" value={type} options={TX_OPTIONS} onChange={(v) => { const n = new URLSearchParams(sp); if (v === 'ALL') n.delete('type'); else n.set('type', v); setSp(n); }} /></div>
        <TextField label="Từ ngày" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        <TextField label="Đến ngày" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
      </div>
      {badRange && <Note tone="amber">"Từ ngày" phải trước hoặc bằng "Đến ngày". Đang bỏ qua lọc ngày.</Note>}
      <ListView q={q} rows={q.data} page={page} onPage={setPage} empty="Không có giao dịch">{(rows) => <TxTable rows={rows} />}</ListView>
    </>
  );
}

export function TransactionDetail() {
  const id = Number(useParams().id);
  const r = useAsync(() => api.getTransaction(id), [id]);
  const back = { to: '/transactions', label: 'Nhật ký giao dịch' };
  if (r.error) return <><PageHeader title="Giao dịch" back={back} /><ErrorBox error={r.error} onRetry={r.reload} /></>;
  if (!r.data) return <Loading />;
  const t = r.data;
  return (
    <>
      <PageHeader title={`${opLabel(t.type)} #${t.id}`} back={back} />
      <Panel>
        <TxReceipt tx={t} extra={[['Bộ đếm trên thẻ', String(t.counter)], ['Mã thao tác', `#${t.operationId}`]]} />
        <div className="row" style={{ marginTop: 14 }}><Link className="btn" to={`/students/${t.studentId}`}>Hồ sơ sinh viên</Link><Link className="btn" to={`/cards/${t.cardId}`}>Chi tiết thẻ</Link></div>
      </Panel>
    </>
  );
}

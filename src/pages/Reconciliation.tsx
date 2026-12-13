import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { demoBackend } from '../demo/backend';
import * as F from '../domain/fmt';
import { TX_TYPES, type Fail } from '../domain/types';
import { useDemo } from '../state/hooks';
import { ReconPill } from '../ui/domain';
import { Button, DataTable, Empty, FailNote, KV, Note, PageHeader, Panel, useToast } from '../ui/kit';
import { Res, sleep } from './common';

export function ReconList() {
  const nav = useNavigate();
  const r = useDemo(() => demoBackend.listIssues(), []);
  return (
    <>
      <PageHeader title="Đối soát" subtitle="Giao dịch chưa xác định và thẻ lệch bộ đếm (dữ liệu mô phỏng)" />
      <Res r={r}>{(is) => is.length === 0 ? <Empty title="Không có vấn đề cần đối soát" /> : (
        <DataTable caption="Vấn đề đối soát" rows={is} rowKey={(i) => i.id} onRowClick={(i) => nav('/reconciliation/' + i.id)} columns={[
          { key: 'i', header: 'Mã', render: (i) => <span className="mono">{i.id}</span> }, { key: 'k', header: 'Loại', render: (i) => (i.kind === 'UNKNOWN_RESULT' ? 'Kết quả chưa xác định' : 'Lệch bộ đếm') },
          { key: 'c', header: 'Thẻ', render: (i) => <span className="mono">{i.cardNo}</span> }, { key: 't', header: 'Giao dịch', render: (i) => TX_TYPES[i.txType].label },
          { key: 'd', header: 'Phát hiện', render: (i) => F.dateTime(i.detectedAt) }, { key: 's', header: 'Trạng thái', render: (i) => <ReconPill status={i.status} /> },
        ]} />
      )}</Res>
    </>
  );
}

export function ReconDetail() {
  const { id = '' } = useParams();
  const toast = useToast();
  const r = useDemo(() => demoBackend.getIssue(id), [id]);
  const [busy, setBusy] = useState(false); const [err, setErr] = useState<Fail | null>(null);
  const act = async (fn: () => { ok: boolean; message?: string }, msg: string) => {
    setBusy(true); setErr(null); await sleep(500);
    const res = fn(); setBusy(false);
    if (res.ok) toast(msg); else setErr(res as Fail);
  };
  return (
    <Res r={r}>{(i) => (
      <>
        <PageHeader title={`Đối soát ${i.id}`} back={{ to: '/reconciliation', label: 'Đối soát' }} actions={<ReconPill status={i.status} />} />
        <div className="grid grid-main">
          <div>
            <Panel title="So sánh nhật ký và thẻ"><KV rows={[
              ['Thẻ', <Link to={'/cards/' + i.cardId}>{i.cardNo}</Link>], ['Giao dịch', <Link to={'/transactions/' + i.txId}>{i.txId}</Link>],
              ['Bộ đếm nhật ký', F.counter(i.journalCounter)], ['Bộ đếm trên thẻ', i.cardCounter < 0 ? 'Chưa đọc được' : F.counter(i.cardCounter)],
              ['Số dư nhật ký', F.money(i.journalBalance)], ['Số dư trên thẻ', i.cardCounter < 0 ? '—' : F.money(i.cardBalance)],
              ['Số lần kiểm tra', String(i.checks)], ...(i.resolution ? [['Kết luận', i.resolution] as [string, string]] : []),
            ]} /></Panel>
            <Panel title="Dòng thời gian"><ul className="timeline">{i.timeline.map((t, k) => <li key={k}>{t}</li>)}</ul></Panel>
          </div>
          <Panel title="Xử lý">
            <Note tone="amber">Kiểm tra lại chỉ đọc thẻ để so sánh — <strong>không tự sửa bộ đếm</strong> và không thực hiện lại giao dịch.</Note>
            <FailNote error={err} />
            <div className="stack">
              <Button variant="primary" busy={busy} disabled={i.status === 'CONFIRMED'} onClick={() => void act(() => demoBackend.recheck(i.id), 'Đã kiểm tra lại.')}>Kiểm tra lại với thẻ</Button>
              <Button disabled={busy || i.status === 'CONFIRMED' || i.status === 'INVESTIGATING'} onClick={() => void act(() => demoBackend.escalate(i.id), 'Đã chuyển điều tra.')}>Chuyển cần điều tra</Button>
            </div>
          </Panel>
        </div>
      </>
    )}</Res>
  );
}

import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { isUnknown, unknownText } from '../api/outcome';
import * as api from '../api/real';
import * as F from '../domain/fmt';
import { normalizeCopyCode } from '../domain/rules';
import type { Fail, Loan } from '../domain/types';
import { useAsync, useDebounced } from '../state/hooks';
import { AdminFail, LoanPill, LoanTable, Receipt, fineText } from '../ui/domain';
import { Button, Chips, ErrorBox, KV, Loading, Note, PageHeader, Panel, SearchBox, TextArea } from '../ui/kit';
import { ListView, idParam } from './common';

const STATUS = [{ value: 'BORROWED', label: 'Chưa trả' }, { value: 'OVERDUE', label: 'Quá hạn' }, { value: 'RETURNED', label: 'Đã trả' }, { value: 'ALL', label: 'Tất cả' }];
const SORT: Record<string, string> = { BORROWED: 'dueAt,asc', OVERDUE: 'dueAt,asc', RETURNED: 'returnedAt,desc', ALL: 'borrowedAt,desc' };

export function LoanList() {
  const [sp, setSp] = useSearchParams();
  const raw = sp.get('status') ?? 'BORROWED';
  const status = raw in SORT ? raw : 'BORROWED';
  const studentId = idParam(sp.get('studentId'));
  const [code, setCode] = useState('');
  const [page, setPage] = useState(0);
  const dcode = useDebounced(code.trim());
  const copyCode = normalizeCopyCode(dcode) ?? undefined;
  useEffect(() => setPage(0), [status, copyCode, studentId]);
  const q = useAsync(() => api.listLoans({ status: status === 'ALL' ? undefined : status, studentId, copyCode, page, sort: SORT[status] }), [status, studentId, copyCode, page], true);
  return (
    <>
      <PageHeader title="Khoản mượn" subtitle={studentId ? <>Của sinh viên #{studentId}. <Link to="/loans">Xem tất cả</Link></> : undefined} />
      <div className="toolbar">
        <div className="grow"><SearchBox value={code} onChange={setCode} placeholder="Quét hoặc nhập mã bản sách (16 ký tự)…" /></div>
        <Chips label="Tình trạng" value={status} options={STATUS} onChange={(v) => { const n = new URLSearchParams(sp); n.set('status', v); setSp(n); }} />
      </div>
      {dcode && !copyCode && <Note tone="amber">Mã bản sách gồm đúng 16 ký tự 0–9, A–F. Đang hiển thị mọi bản.</Note>}
      <ListView q={q} rows={q.data} page={page} onPage={setPage} empty="Không có khoản mượn">{(rows) => <LoanTable rows={rows} />}</ListView>
    </>
  );
}

export function LoanDetail() {
  const id = Number(useParams().id);
  const r = useAsync(() => api.getLoan(id), [id]);
  const back = { to: '/loans', label: 'Khoản mượn' };
  if (r.error) return <><PageHeader title="Khoản mượn" back={back} /><ErrorBox error={r.error} onRetry={r.reload} /></>;
  if (!r.data) return <Loading />;
  const l = r.data;
  const open = l.status !== 'RETURNED';
  return (
    <>
      <PageHeader title={l.bookTitle} subtitle={<span className="mono">{l.copyCode}</span>} back={back} actions={<LoanPill loan={l} />} />
      <Panel title="Chi tiết">
        <KV rows={[
          ['Người mượn', <Link to={`/students/${l.studentId}`}>{l.studentName} ({l.studentCode})</Link>],
          ['Thẻ đã mượn', <Link to={`/cards/${l.cardId}`}>{l.cardRevoked ? 'Thẻ đã thu hồi' : 'Xem thẻ'}</Link>],
          ['Ngày mượn', F.isoDateTime(l.borrowedAt)], ['Hạn trả', F.isoDateTime(l.dueAt)],
          ['Ngày trả', open ? 'Chưa trả' : F.isoDateTime(l.returnedAt)], ['Tiền phạt', fineText(l)],
          ...(l.returnedWithoutCard ? [['Cách trả', 'Không có thẻ'], ['Ghi chú', l.returnNote ?? '—']] as [string, string][] : []),
        ]} />
        {open && !l.cardRevoked && <div style={{ marginTop: 14 }}><Link className="btn btn-primary" to={`/return?copy=${l.copyCode}`}>Trả sách bằng thẻ</Link></div>}
      </Panel>
      {open && l.cardRevoked && <ReturnWithoutCard loan={l} onDone={r.reload} />}
    </>
  );
}

/** Chỉ dùng khi thẻ của khoản mượn đã thu hồi: không đụng tới thẻ, phạt thu tiền mặt. */
export function ReturnWithoutCard({ loan, onDone }: { loan: Loan; onDone: () => void }) {
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false); const [err, setErr] = useState<Fail | null>(null);
  const [done, setDone] = useState<Loan | null>(null);
  const [unsure, setUnsure] = useState(false);
  const submit = async () => {
    if (!note.trim() || busy) return;
    setBusy(true); setErr(null);
    const r = await api.returnWithoutCard(loan.id, note.trim());
    setBusy(false);
    if (r.ok) setDone(r.data); else { setErr(r); setUnsure(isUnknown(r)); }
  };
  /** Mất phản hồi: đọc lại khoản mượn để biết kết quả thật rồi mới cho làm tiếp. */
  const check = async () => {
    setBusy(true);
    const r = await api.getLoan(loan.id);
    setBusy(false);
    if (!r.ok) { setErr(r); return; }
    setErr(null); setUnsure(false);
    if (r.data.status === 'RETURNED') setDone(r.data);
  };
  if (done) {
    return (
      <Panel title="Đã trả sách">
        <Note tone="green" title={done.fineVnd ? `Thu tiền mặt ${F.money(done.fineVnd)}` : 'Không có tiền phạt'} />
        <Receipt title="Biên nhận: Trả sách không có thẻ" rows={[
          ['Khoản mượn', `#${done.id}`], ['Sinh viên', `${done.studentName} (${done.studentCode})`], ['Sách', done.bookTitle], ['Mã bản sách', done.copyCode],
          ['Trả lúc', F.isoDateTime(done.returnedAt)], ['Tiền phạt thu tiền mặt', F.money(done.fineVnd ?? 0)], ['Ghi chú', done.returnNote ?? note],
        ]} />
        <div style={{ marginTop: 12 }}><Button onClick={onDone}>Xong</Button></div>
      </Panel>
    );
  }
  return (
    <Panel title="Trả sách không có thẻ">
      <KV rows={[['Sách', loan.bookTitle], ['Người mượn', `${loan.studentName} (${loan.studentCode})`], ['Hạn trả', F.isoDate(loan.dueAt)], ['Tiền phạt tạm tính', F.money(loan.estimatedFineVnd)]]} />
      <p className="muted" style={{ margin: '10px 0 14px' }}>Thẻ đã thu hồi nên không cần thẻ hay PIN. Tiền phạt, nếu có, thu bằng tiền mặt.</p>
      <TextArea label="Ghi chú (bắt buộc)" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ví dụ: Thu phạt tiền mặt" />
      {unsure ? <Note tone="amber" title="Chưa rõ đã lưu hay chưa">{err && unknownText(err)} <Button onClick={() => void check()} disabled={busy}>Xem trạng thái thật</Button></Note> : <AdminFail error={err} />}
      <Button variant="primary" busy={busy} disabled={!note.trim() || unsure} onClick={() => void submit()}>Xác nhận trả sách</Button>
    </Panel>
  );
}

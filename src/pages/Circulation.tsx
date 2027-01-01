import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { isUnknown } from '../api/outcome';
import * as api from '../api/real';
import * as F from '../domain/fmt';
import { normalizeCopyCode } from '../domain/rules';
import type { Fail, Loan, LoanTx, Precheck, Result } from '../domain/types';
import { useAsync } from '../state/hooks';
import { useReader } from '../state/reader';
import { CardSlot, useCardLock } from '../ui/CardSlot';
import { AdminFail, LoanPill, Steps, TxReceipt, UnknownPanel, fineText } from '../ui/domain';
import { Button, Chips, DataTable, Empty, ErrorBox, KV, Loading, Note, PageHeader, Panel, TextField } from '../ui/kit';
import { PinModal } from '../ui/PinGate';
import { ReturnWithoutCard } from './Loans';

function CopyCodeForm({ busy, disabled, onSubmit, label, initial = '' }: { busy: boolean; disabled?: boolean; onSubmit: (code: string) => void; label: string; initial?: string }) {
  const [raw, setRaw] = useState(initial);
  const [bad, setBad] = useState(false);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const code = normalizeCopyCode(raw);
    setBad(!code);
    if (code && !busy && !disabled) onSubmit(code);
  };
  return (
    <form onSubmit={submit}>
      <TextField label="Mã bản sách" value={raw} onChange={(e) => { setRaw(e.target.value); setBad(false); }} disabled={disabled} autoComplete="off" spellCheck={false}
        error={bad ? 'Mã gồm đúng 16 ký tự 0–9, A–F.' : undefined} hint="Quét mã trên sách hoặc nhập tay rồi nhấn Enter." />
      <Button variant="primary" type="submit" busy={busy} disabled={disabled || !raw.trim()}>{label}</Button>
    </form>
  );
}

function Done({ data, again, label }: { data: LoanTx; again: () => void; label: string }) {
  const nav = useNavigate();
  return (
    <Panel title="Giao dịch thành công">
      <TxReceipt tx={data.transaction} extra={data.transaction.type === 'BORROW' ? [['Hạn trả', F.isoDateTime(data.loan.dueAt)]] : []} />
      <div className="row" style={{ marginTop: 14 }}>
        <Button variant="primary" onClick={again}>{label}</Button>
        <Button onClick={() => nav(`/transactions/${data.transaction.id}`)}>Mở trong nhật ký</Button>
      </div>
    </Panel>
  );
}

// ======================================================================
// Mượn sách: quét mã → kiểm tra điều kiện → PIN → biên nhận
// ======================================================================
export function BorrowPage() {
  const rd = useReader();
  const lock = useCardLock('write');
  const [check, setCheck] = useState<Precheck | null>(null);
  const [checking, setChecking] = useState(false);
  const [err, setErr] = useState<Fail | null>(null);
  const [asking, setAsking] = useState(false);
  const [done, setDone] = useState<LoanTx | null>(null);
  const [unknown, setUnknown] = useState<Fail | null>(null);
  const cardId = rd.chip?.cardId ?? null;
  const usable = !!rd.session && !!cardId && !lock;

  // Đổi thẻ thì kết quả kiểm tra cũ không còn giá trị.
  const sid = rd.session?.sessionId;
  useEffect(() => { setCheck(null); if (sid) { setUnknown(null); setErr(null); } }, [sid]);

  const precheck = async (code: string) => {
    if (!cardId) return;
    setChecking(true); setErr(null); setCheck(null);
    const r = await api.precheckLoan(cardId, code);
    setChecking(false);
    if (r.ok) setCheck(r.data); else setErr(r);
  };
  const submit = async (pin: string): Promise<Result<unknown>> => {
    const r = await rd.borrow(check!.copy.copyCode, pin);
    if (r.ok) { setDone(r.data); setCheck(null); }
    else if (isUnknown(r)) setUnknown(r);
    else if (r.code !== 'CARD_PIN_INCORRECT') { setErr(r); setCheck(null); }
    return r;
  };

  return (
    <>
      <PageHeader title="Mượn sách" />
      <Steps labels={['Cắm thẻ', 'Quét sách và kiểm tra', 'Nhập PIN', 'Biên nhận']} current={done || unknown ? 3 : asking ? 2 : usable ? 1 : 0} />
      {done ? <Done data={done} again={() => { setDone(null); setErr(null); }} label="Mượn cuốn tiếp theo" /> : unknown ? <UnknownPanel what="mượn" error={unknown} /> : (
        <div className="grid grid-2">
          <CardSlot action="write" />
          <div>
            <Panel title="Sách cần mượn">
              {!usable && <Note tone="gray">{rd.session ? 'Xử lý cảnh báo của thẻ trước khi quét sách.' : 'Cắm thẻ của sinh viên trước khi quét sách.'}</Note>}
              <CopyCodeForm busy={checking} disabled={!usable} onSubmit={(c) => void precheck(c)} label="Kiểm tra điều kiện" />
              <AdminFail error={err} />
            </Panel>
            {check && usable && (
              <Panel title={check.allowed ? 'Đủ điều kiện mượn' : 'Chưa đủ điều kiện mượn'} tone={check.allowed ? undefined : 'danger'}>
                <KV rows={[['Sinh viên', `${check.student.fullName} (${check.student.studentCode})`], ['Sách', check.copy.bookTitle], ['Đang mượn', `${check.openLoans} cuốn`], ['Hạn trả nếu mượn bây giờ', F.isoDateTime(check.dueAtIfBorrowedNow)]]} />
                <ul className="check-list" style={{ margin: '14px 0' }}>
                  {check.checks.map((c) => <li key={c.code} className={c.passed ? 'pass' : 'fail'}><span>{c.message}</span><strong>{c.passed ? 'Đạt' : 'Không đạt'}</strong></li>)}
                </ul>
                <Button variant="primary" disabled={!check.allowed || rd.busy} onClick={() => { setErr(null); setAsking(true); }}>Nhập PIN và mượn</Button>
              </Panel>
            )}
          </div>
        </div>
      )}
      {asking && check && <PinModal title="Xác nhận mượn sách" confirm="Mượn sách" onSubmit={submit} onClose={() => setAsking(false)}><p>{check.copy.bookTitle}</p></PinModal>}
    </>
  );
}

// ======================================================================
// Trả sách: bằng thẻ trong đầu đọc, hoặc không có thẻ khi thẻ đã thu hồi
// ======================================================================
export function ReturnPage() {
  const [mode, setMode] = useState<'card' | 'nocard'>('card');
  return (
    <>
      <PageHeader title="Trả sách" />
      <div className="toolbar"><Chips label="Cách trả" value={mode} onChange={setMode} options={[{ value: 'card', label: 'Có thẻ' }, { value: 'nocard', label: 'Không có thẻ' }]} /></div>
      {mode === 'card' ? <ReturnByCard /> : <ReturnNoCard />}
    </>
  );
}

function ReturnByCard() {
  const rd = useReader();
  const [sp] = useSearchParams();
  const lock = useCardLock('write');
  const [loan, setLoan] = useState<Loan | null>(null);
  const [asking, setAsking] = useState(false);
  const [err, setErr] = useState<Fail | null>(null);
  const [miss, setMiss] = useState(false);
  const [done, setDone] = useState<LoanTx | null>(null);
  const [unknown, setUnknown] = useState<Fail | null>(null);
  const cardId = rd.chip?.cardId ?? null, studentId = rd.chip?.studentId ?? null;
  const usable = !!rd.session && !!cardId && !!studentId && !lock;
  const q = useAsync<Loan[]>(() => (usable ? api.listLoans({ status: 'BORROWED', studentId: studentId!, size: 100, sort: 'dueAt,asc' }) : Promise.resolve({ ok: true as const, data: [] })), [usable, studentId]);
  const rows = q.data?.filter((l) => l.cardId === cardId) ?? [];
  const sid = rd.session?.sessionId;
  useEffect(() => { setLoan(null); setMiss(false); if (sid) { setUnknown(null); setErr(null); } }, [sid]);

  const pick = (code: string) => {
    const l = rows.find((x) => x.copyCode === code) ?? null;
    setLoan(l); setMiss(!l); setErr(null);
  };
  const submit = async (pin: string): Promise<Result<unknown>> => {
    const r = await rd.returnLoan(loan!.id, pin);
    if (r.ok) { setDone(r.data); setLoan(null); }
    else if (isUnknown(r)) setUnknown(r);
    else if (r.code !== 'CARD_PIN_INCORRECT') setErr(r);
    return r;
  };
  if (done) return <Done data={done} again={() => { setDone(null); q.reload(); }} label="Trả cuốn tiếp theo" />;
  if (unknown) return <UnknownPanel what="trả" error={unknown} />;
  return (
    <div className="grid grid-2">
      <CardSlot action="write" />
      <div>
        <Panel title="Sách cần trả">
          {!usable && <Note tone="gray">{rd.session ? 'Xử lý cảnh báo của thẻ trước khi trả sách.' : 'Cắm thẻ đã dùng để mượn sách.'}</Note>}
          <CopyCodeForm busy={false} disabled={!usable || !q.data || q.loading} onSubmit={pick} label="Chọn sách" initial={sp.get('copy') ?? ''} />
          {miss && <Note tone="amber">Thẻ này không có khoản mượn nào với mã vừa nhập. Kiểm tra lại mã, hoặc cắm đúng thẻ đã mượn.</Note>}
          {usable && (q.error ? <ErrorBox error={q.error} onRetry={q.reload} /> : q.loading ? <Loading /> : rows.length === 0 ? <Empty title="Thẻ này không mượn sách nào" /> : (
            <div style={{ marginTop: 14 }}><DataTable caption="Sách đang mượn bằng thẻ này" rows={rows} rowKey={(l) => String(l.id)} onRowClick={(l) => { setLoan(l); setMiss(false); setErr(null); }} columns={[
              { key: 't', header: 'Sách', render: (l) => <><strong>{l.bookTitle}</strong><br /><small className="mono muted">{l.copyCode}</small></> },
              { key: 's', header: 'Tình trạng', render: (l) => <LoanPill loan={l} /> }, { key: 'f', header: 'Phạt', align: 'right', render: fineText },
            ]} /></div>
          ))}
          <AdminFail error={err} />
        </Panel>
        {loan && usable && (
          <Panel title="Xác nhận trả">
            <KV rows={[['Sách', loan.bookTitle], ['Hạn trả', F.isoDateTime(loan.dueAt)], ['Trễ', loan.lateDays ? `${loan.lateDays} ngày` : 'Không trễ'], ['Phạt tạm tính', F.money(loan.estimatedFineVnd)]]} />
            {loan.estimatedFineVnd > 0 && <Note tone="amber">Tiền phạt trừ vào số dư trên thẻ trước, phần thiếu cộng vào nợ. Số chính thức hiện trên biên nhận.</Note>}
            <div style={{ marginTop: 14 }}><Button variant="primary" disabled={rd.busy} onClick={() => { setErr(null); setAsking(true); }}>Nhập PIN và trả</Button></div>
          </Panel>
        )}
      </div>
      {asking && loan && <PinModal title="Xác nhận trả sách" confirm="Trả sách" onSubmit={submit} onClose={() => setAsking(false)}><p>{loan.bookTitle}</p></PinModal>}
    </div>
  );
}

function ReturnNoCard() {
  const nav = useNavigate();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<Fail | null>(null);
  const [loan, setLoan] = useState<Loan | null | undefined>(undefined);
  const find = async (copyCode: string) => {
    setBusy(true); setErr(null); setLoan(undefined);
    const r = await api.listLoans({ status: 'BORROWED', copyCode, size: 1 });
    setBusy(false);
    if (r.ok) setLoan(r.data[0] ?? null); else setErr(r);
  };
  return (
    <div className="grid grid-2">
      <Panel title="Tìm khoản mượn">
        <p className="muted" style={{ marginBottom: 12 }}>Chỉ dùng khi thẻ đã mượn sách bị mất hoặc hỏng và đã được thu hồi.</p>
        <CopyCodeForm busy={busy} onSubmit={(c) => void find(c)} label="Tìm" />
        <AdminFail error={err} />
        {loan === null && <Note tone="amber">Không có khoản mượn nào đang mở với mã này. Kiểm tra lại mã.</Note>}
      </Panel>
      {loan && (loan.cardRevoked ? <ReturnWithoutCard key={loan.id} loan={loan} onDone={() => setLoan(undefined)} /> : (
        <Panel title="Thẻ vẫn đang dùng" tone="warn">
          <p>{loan.studentName} ({loan.studentCode}) mượn sách này bằng thẻ chưa thu hồi. Nếu còn thẻ, hãy trả bằng thẻ. Nếu thẻ đã mất hoặc hỏng, thu hồi thẻ trước rồi quay lại đây.</p>
          <div className="row" style={{ marginTop: 12 }}><Button onClick={() => nav(`/cards/${loan.cardId}`)}>Mở thẻ để thu hồi</Button></div>
        </Panel>
      ))}
    </div>
  );
}

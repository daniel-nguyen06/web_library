import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { demoBackend } from '../demo/backend';
import * as F from '../domain/fmt';
import { ok, type BookCopy, type Eligibility, type Fail, type LibraryTransaction, type Loan, type ReturnQuote, type SmartCard } from '../domain/types';
import { useDemo } from '../state/hooks';
import { BookCover, CardPicker, Receipt, SmartCardView, Steps } from '../ui/domain';
import { Button, DataTable, Empty, FailNote, KV, Note, PageHeader, Panel, SearchBox } from '../ui/kit';
import { usePinGate } from '../ui/PinGate';
import { Res, sleep } from './common';

function useCardParam(): [SmartCard | null, (c: SmartCard | null) => void] {
  const [sp] = useSearchParams();
  const id = sp.get('card');
  const initial = id ? demoBackend.getCard(id) : null;
  const [card, setCard] = useState<SmartCard | null>(initial && initial.ok ? initial.data : null);
  return [card, setCard];
}

function Done({ tx, title, rows, again }: { tx: LibraryTransaction; title: string; rows: [string, string][]; again: () => void }) {
  const nav = useNavigate();
  return (
    <Panel title="Hoàn tất">
      <Note tone="green" title="Giao dịch thành công">Bộ đếm thẻ: {F.counter(tx.counterBefore)} → {F.counter(tx.counterAfter)}</Note>
      <Receipt title={title} rows={[['Mã giao dịch', tx.id], ['Thẻ', tx.cardNo], ['Thời gian', F.dateTime(tx.time)], ...rows]} />
      <div className="row" style={{ marginTop: 12 }}>
        <Button variant="primary" onClick={again}>Giao dịch tiếp</Button>
        <Button onClick={() => nav('/transactions/' + tx.id)}>Xem nhật ký</Button>
      </div>
    </Panel>
  );
}

// ---------------- Mượn sách ----------------
export function BorrowPage() {
  const [card, setCard] = useCardParam();
  const [step, setStep] = useState(card ? 1 : 0);
  const [copy, setCopy] = useState<BookCopy | null>(null);
  const [q, setQ] = useState('');
  const pin = usePinGate();
  const [busy, setBusy] = useState(false); const [err, setErr] = useState<Fail | null>(null);
  const [tx, setTx] = useState<LibraryTransaction | null>(null);
  const elig = useDemo<Eligibility | null>(() => (card ? demoBackend.checkEligibility(card.id) : ok(null)), [card?.id]);
  const copies = useDemo(() => demoBackend.listBorrowableCopies(q), [q]);

  const reset = () => { setCard(null); setCopy(null); setTx(null); setErr(null); setStep(0); };
  const submit = async () => {
    if (!card || !copy) return;
    const t = await pin.ask(card.id, 'Xác thực PIN của chủ thẻ để mượn sách');
    if (!t) return;
    setBusy(true); setErr(null);
    await sleep(500);
    const r = demoBackend.borrow(card.id, copy.id, t);
    setBusy(false);
    if (r.ok) { setTx(r.data); setStep(3); } else setErr(r);
  };

  return (
    <>
      <PageHeader title="Mượn sách" subtitle="Chế độ Demo — quầy mượn" />
      <Steps labels={['Chọn thẻ', 'Kiểm tra điều kiện & chọn sách', 'Xác nhận', 'Kết quả']} current={step} />
      {step === 0 && <Panel title="Chọn thẻ"><CardPicker value={card?.id} onPick={setCard} filter={(c) => c.status !== 'UNISSUED'} />
        <div style={{ marginTop: 12 }}><Button variant="primary" disabled={!card} onClick={() => setStep(1)}>Tiếp tục</Button></div></Panel>}
      {step === 1 && card && (
        <div className="grid grid-2">
          <div>
            <Panel title="Điều kiện mượn"><Res r={elig}>{(e) => e && (
              <>
                <DataTable caption="Điều kiện" rows={e.checks} rowKey={(c) => c.label} columns={[
                  { key: 'l', header: 'Điều kiện', render: (c) => c.label }, { key: 'v', header: 'Giá trị', render: (c) => c.value },
                  { key: 'p', header: '', render: (c) => (c.passed ? '✔' : '✘') },
                ]} />
                {!e.eligible && <Note tone="red" title="Không đủ điều kiện">{e.firstFailure}</Note>}
              </>
            )}</Res></Panel>
            <SmartCardView card={card} />
          </div>
          <Panel title="Chọn bản sách (còn trên kệ)">
            <SearchBox value={q} onChange={setQ} placeholder="Tên sách, mã bản…" />
            <Res r={copies}>{(cs) => cs.length === 0 ? <Empty title="Không có bản phù hợp" /> : (
              <div className="stack" style={{ maxHeight: 360, overflowY: 'auto', marginTop: 8 }}>
                {cs.map((x) => (
                  <button key={x.id} type="button" className={`btn ${copy?.id === x.id ? 'btn-primary' : ''}`} style={{ justifyContent: 'flex-start', textAlign: 'left' }} onClick={() => setCopy(x)}>
                    <span className="mono">{x.id}</span>&nbsp;·&nbsp;{x.bookTitle}&nbsp;<small>({x.shelf})</small>
                  </button>
                ))}
              </div>
            )}</Res>
          </Panel>
          <div className="row"><Button onClick={reset}>Đổi thẻ</Button>
            <Button variant="primary" disabled={!copy || !(elig.ok && elig.data?.eligible)} onClick={() => setStep(2)}>Tiếp tục</Button></div>
        </div>
      )}
      {step === 2 && card && copy && (
        <Panel title="Xác nhận mượn">
          <div className="row"><BookCover title={copy.bookTitle ?? ''} bg={copy.coverBg} fg={copy.coverFg} /><KV rows={[['Sách', copy.bookTitle ?? ''], ['Bản', copy.id], ['Chủ thẻ', card.holderName ?? ''], ['Hạn trả dự kiến', F.date(Date.now() + 14 * F.DAY)]]} /></div>
          <FailNote error={err} />
          <div className="row"><Button onClick={() => setStep(1)}>Quay lại</Button><Button variant="primary" busy={busy} onClick={() => void submit()}>Xác thực PIN & mượn</Button></div>
        </Panel>
      )}
      {step === 3 && tx && <Done tx={tx} title="Phiếu mượn sách" again={reset} rows={[['Sách', tx.bookTitle ?? ''], ['Bản', tx.copyId ?? ''], ['Hạn trả', F.date(tx.dueAt)]]} />}
      {pin.dialog}
    </>
  );
}

// ---------------- Trả sách ----------------
export function ReturnPage() {
  const [card, setCard] = useCardParam();
  const [step, setStep] = useState(card ? 1 : 0);
  const [loan, setLoan] = useState<Loan | null>(null);
  const pin = usePinGate();
  const [busy, setBusy] = useState(false); const [err, setErr] = useState<Fail | null>(null);
  const [tx, setTx] = useState<LibraryTransaction | null>(null);
  const loans = useDemo<Loan[]>(() => (card ? demoBackend.loansOfCard(card.id) : ok([])), [card?.id]);
  const quote = useDemo<ReturnQuote | null>(() => (loan ? demoBackend.quoteReturn(loan.id) : ok(null)), [loan?.id]);

  const reset = () => { setCard(null); setLoan(null); setTx(null); setErr(null); setStep(0); };
  const submit = async () => {
    if (!card || !loan) return;
    const t = await pin.ask(card.id, 'Xác thực PIN để trả sách');
    if (!t) return;
    setBusy(true); setErr(null);
    await sleep(500);
    const r = demoBackend.returnBook(card.id, loan.id, t);
    setBusy(false);
    if (r.ok) { setTx(r.data); setStep(3); } else setErr(r);
  };
  const active = loans.ok ? loans.data.filter((l) => l.returnedAt === 0) : [];

  return (
    <>
      <PageHeader title="Trả sách" subtitle="Chế độ Demo — quầy trả" />
      <Steps labels={['Chọn thẻ', 'Chọn sách trả', 'Xác nhận & tính phạt', 'Kết quả']} current={step} />
      {step === 0 && <Panel title="Chọn thẻ"><CardPicker value={card?.id} onPick={setCard} filter={(c) => c.status !== 'UNISSUED'} />
        <div style={{ marginTop: 12 }}><Button variant="primary" disabled={!card} onClick={() => setStep(1)}>Tiếp tục</Button></div></Panel>}
      {step === 1 && card && (
        <Panel title={`Sách đang mượn của ${card.holderName ?? card.cardNo}`}>
          {active.length === 0 ? <Empty title="Thẻ này không mượn sách nào" /> : (
            <DataTable caption="Sách đang mượn" rows={active} rowKey={(l) => l.id} onRowClick={(l) => setLoan(l)} columns={[
              { key: 's', header: '', width: '40px', render: (l) => (loan?.id === l.id ? '●' : '○') },
              { key: 't', header: 'Sách', render: (l) => l.bookTitle }, { key: 'c', header: 'Bản', render: (l) => <span className="mono">{l.copyId}</span> },
              { key: 'd', header: 'Hạn trả', render: (l) => F.date(l.dueAt) }, { key: 'x', header: 'Tình trạng', render: (l) => F.dueText(l.dueAt) },
            ]} />
          )}
          <div className="row" style={{ marginTop: 12 }}><Button onClick={reset}>Đổi thẻ</Button><Button variant="primary" disabled={!loan} onClick={() => setStep(2)}>Tiếp tục</Button></div>
        </Panel>
      )}
      {step === 2 && card && loan && (
        <Panel title="Xác nhận trả & phí phạt"><Res r={quote}>{(qt) => qt && (
          <>
            <KV rows={[
              ['Sách', loan.bookTitle], ['Hạn trả', F.date(loan.dueAt)], ['Số ngày quá hạn', String(qt.overdueDays)],
              ['Tiền phạt', F.money(qt.fine)], ['Trừ từ số dư', F.money(qt.fromBalance)], ['Ghi vào nợ', F.money(qt.toDebt)],
              ['Số dư sau', F.money(qt.balanceAfter)], ['Nợ sau', F.money(qt.debtAfter)],
            ]} />
            {qt.toDebt > 0 && <Note tone="amber">Số dư không đủ: {F.money(qt.toDebt)} ghi vào nợ phạt.</Note>}
            <FailNote error={err} />
            <div className="row"><Button onClick={() => setStep(1)}>Quay lại</Button><Button variant="primary" busy={busy} onClick={() => void submit()}>Xác thực PIN & trả</Button></div>
          </>
        )}</Res></Panel>
      )}
      {step === 3 && tx && <Done tx={tx} title="Phiếu trả sách" again={reset} rows={[['Sách', tx.bookTitle ?? ''], ['Tiền phạt', F.money(tx.fine)], ['Trừ từ số dư', F.money(tx.finePaidFromBalance)]]} />}
      {pin.dialog}
      <p><Link to="/loans">Danh sách khoản mượn</Link></p>
    </>
  );
}

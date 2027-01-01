// Cổng sinh viên. Dữ liệu đồng bộ luôn kèm "Cập nhật lúc …"; dữ liệu từ chip ghi rõ "Đọc trực tiếp từ thẻ".
import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { isUnknown } from '../api/outcome';
import * as api from '../api/real';
import * as F from '../domain/fmt';
import { isValidPin } from '../domain/rules';
import { opLabel, type CardRead, type Fail, type Loan, type Overview, type Transaction } from '../domain/types';
import { useAsync } from '../state/hooks';
import { useReader } from '../state/reader';
import { BookCover, LoanPill, SmartCardView, SyncedAt, TxReceipt, fineText } from '../ui/domain';
import { Button, Chips, Empty, ErrorBox, FailNote, KV, Loading, Modal, Note, PageHeader, Panel, Pill, SecretField, Stat, type Tone } from '../ui/kit';
import { PinModal } from '../ui/PinGate';
import { ListView } from './common';
import { TX_OPTIONS } from './Transactions';

// ---------------- Lời nhắc dành cho sinh viên ----------------

/** Thông điệp chung viết cho thủ thư; sinh viên cần biết việc mình làm được. */
const STUDENT_MSG: Record<string, string> = {
  CARD_MISMATCH: 'Thẻ trong đầu đọc không phải thẻ hiện hành của bạn. PIN chưa được gửi tới thẻ. Đặt đúng thẻ của bạn rồi làm lại.',
  CARD_READER_BUSY: 'Thủ thư đang dùng đầu đọc. Đợi thủ thư làm xong rồi thử lại.',
  CARD_NOT_PRESENT: 'Không có thẻ trong đầu đọc. Đặt thẻ của bạn vào đầu đọc tại quầy rồi thử lại.',
  CARD_READER_UNAVAILABLE: 'Đầu đọc tại quầy chưa sẵn sàng. Nhờ thủ thư kiểm tra.',
  CARD_READER_NOT_FOUND: 'Đầu đọc tại quầy chưa sẵn sàng. Nhờ thủ thư kiểm tra.',
  CARD_NOT_FOUND: 'Bạn chưa có thẻ hiện hành. Gặp thủ thư để được cấp thẻ.',
  CARD_PIN_BLOCKED: 'PIN đã bị khóa do nhập sai nhiều lần. Mang thẻ và giấy tờ tới quầy để thủ thư mở khóa.',
  CARD_DESTROYED: 'Thẻ đã bị hủy và không dùng lại được. Gặp thủ thư để được cấp thẻ mới.',
  CARD_RECONCILE_REQUIRED: 'Thẻ còn thao tác chưa rõ kết quả. Mang thẻ tới quầy để thủ thư kiểm tra trước khi đổi PIN.',
  CARD_NOT_ACTIVE: 'Thẻ chưa dùng được hoặc đã bị thu hồi. Gặp thủ thư.',
  CARD_NOT_ISSUED: 'Thẻ trong đầu đọc chưa được phát hành. Đặt đúng thẻ của bạn.',
  CARD_NOT_REGISTERED: 'Thẻ trong đầu đọc không có trong hồ sơ thư viện. Đặt đúng thẻ của bạn.',
  CARD_NOT_ENROLLED: 'Thẻ chưa hoàn tất phát hành. Mang thẻ tới quầy để thủ thư xử lý.',
  CARD_NOT_AUTHENTIC: 'Không xác nhận được đây là thẻ thật. Đưa thẻ cho thủ thư kiểm tra.',
};
const mine = (f: Fail | null): Fail | null => (f && STUDENT_MSG[f.code] ? { ...f, message: STUDENT_MSG[f.code] } : f);

const WARNING: Record<string, { tone: Tone; title: string; body: string }> = {
  NO_CARD: { tone: 'amber', title: 'Bạn chưa có thẻ', body: 'Mang giấy tờ tới quầy thủ thư để được cấp thẻ.' },
  CARD_PIN_BLOCKED: { tone: 'red', title: 'PIN của thẻ đang bị khóa', body: 'Mang thẻ và giấy tờ tới quầy để thủ thư mở khóa.' },
  CARD_DESTROYED: { tone: 'red', title: 'Thẻ đã bị hủy', body: 'Thẻ không dùng lại được. Gặp thủ thư để được cấp thẻ mới.' },
  CARD_EXPIRED: { tone: 'red', title: 'Thẻ đã hết hạn', body: 'Mang thẻ tới quầy để gia hạn. Thẻ hết hạn không mượn được sách.' },
  LOAN_OVERDUE: { tone: 'red', title: 'Có sách quá hạn', body: 'Trả sách sớm: tiền phạt tăng theo số ngày trễ, và bạn chưa mượn thêm được.' },
  DEBT: { tone: 'amber', title: 'Bạn còn nợ phạt', body: 'Mang thẻ tới quầy để nộp phạt từ số dư trên thẻ.' },
};

function myCardStatus(c: NonNullable<Overview['card']>): { label: string; tone: Tone } {
  if (c.issuanceStatus !== 'ISSUED') return { label: 'Chưa phát hành xong', tone: 'amber' };
  if (c.appletState === 'DESTROYED') return { label: 'Đã bị hủy', tone: 'red' };
  if (c.appletState === 'PIN_BLOCKED') return { label: 'Khóa PIN', tone: 'amber' };
  if (c.expiresOn && c.expiresOn < F.todayIso()) return { label: 'Hết hạn', tone: 'amber' };
  return { label: 'Hoạt động', tone: 'green' };
}

// ======================================================================
// Trang chủ
// ======================================================================
export function MyHome() {
  const q = useAsync(() => api.myOverview(), []);
  const loans = useAsync(() => api.myLoans({ status: 'BORROWED', size: 3, sort: 'dueAt,asc' }), []);
  if (q.error) return <ErrorBox error={mine(q.error)!} onRetry={q.reload} />;
  if (!q.data) return <Loading />;
  const o = q.data;
  const st = o.card && myCardStatus(o.card);
  return (
    <>
      <PageHeader title={`Xin chào, ${o.student.fullName}`} subtitle={[o.student.studentCode, o.student.classDepartment].filter(Boolean).join(' · ')}
        actions={<Button disabled={q.loading} onClick={() => { q.reload(); loans.reload(); }}>Tải lại</Button>} />
      {o.warnings.map((w) => {
        const x = WARNING[w] ?? { tone: 'amber' as const, title: 'Thẻ cần được kiểm tra', body: `Gặp thủ thư và báo mã ${w}.` };
        return <Note key={w} tone={x.tone} title={x.title}>{x.body}</Note>;
      })}
      <div className="grid grid-4 grid-tight">
        <Stat label="Thẻ" value={st ? <Pill tone={st.tone}>{st.label}</Pill> : 'Chưa có'} hint={o.card?.expiresOn ? `Hạn ${F.isoDate(o.card.expiresOn)}` : undefined} to="/me/card" />
        <Stat label="Sách đang mượn" value={o.borrowedCount} hint={o.nearestDueAt ? `Gần nhất: ${F.isoDate(o.nearestDueAt)}, ${F.dueText(o.nearestDueAt)}` : undefined} to="/me/loans" />
        <Stat label="Số dư" value={F.money(o.balanceVnd)} to="/me/wallet" />
        <Stat label="Nợ phạt" value={F.money(o.debtVnd)} tone={o.debtVnd ? 'red' : undefined} to="/me/wallet" />
      </div>
      <SyncedAt at={o.lastSyncedAt} />
      <div style={{ height: 18 }} />
      <Panel title="Sách sắp đến hạn" actions={<Link to="/me/loans">Xem tất cả</Link>}>
        {loans.error ? <ErrorBox error={mine(loans.error)!} onRetry={loans.reload} /> : !loans.data ? <Loading />
          : loans.data.items.length ? <LoanItems rows={loans.data.items} /> : <Empty title="Bạn không mượn sách nào" action={<Link className="btn" to="/me/books">Tìm sách</Link>} />}
      </Panel>
    </>
  );
}

// ======================================================================
// Thẻ và hồ sơ
// ======================================================================
export function MyCard() {
  const ov = useAsync(() => api.myOverview(), []);
  const pf = useAsync(() => api.myProfile(), []);
  const [asking, setAsking] = useState(false);
  const [chip, setChip] = useState<CardRead | null>(null);
  const [err, setErr] = useState<Fail | null>(null);
  const error = ov.error ?? pf.error;
  if (error) return <><PageHeader title="Thẻ và hồ sơ" /><ErrorBox error={mine(error)!} onRetry={() => { ov.reload(); pf.reload(); }} /></>;
  if (!ov.data || !pf.data) return <Loading />;
  const c = ov.data.card, s = pf.data;
  const st = c && myCardStatus(c);
  return (
    <>
      <PageHeader title="Thẻ và hồ sơ" actions={c && <Link className="btn" to="/me/card/pin">Đổi PIN</Link>} />
      <div className="grid grid-2">
        <div>
          <Panel title="Thẻ của tôi" actions={st && <Pill tone={st.tone}>{st.label}</Pill>}>
            {c ? <SmartCardView uid={c.cardUid} holder={s.fullName} code={s.studentCode} expiresOn={c.expiresOn} off={c.appletState === 'DESTROYED'} />
              : <Empty title="Bạn chưa có thẻ" hint="Mang giấy tờ tới quầy thủ thư để được cấp thẻ." />}
            <div style={{ marginTop: 10 }}><SyncedAt at={ov.data.lastSyncedAt} /></div>
          </Panel>
          <Panel title="Hồ sơ trên hệ thống">
            <KV rows={[['Họ tên', s.fullName], ['MSSV', s.studentCode], ['Ngày sinh', F.isoDate(s.dateOfBirth)], ['Lớp / khoa', s.classDepartment || '—']]} />
            <p className="field-hint" style={{ marginTop: 10 }}>{s.updatedAt && `Cập nhật lúc ${F.isoDateTime(s.updatedAt)}. `}Thông tin sai thì báo thủ thư sửa.</p>
          </Panel>
        </div>
        {c && (
          <Panel title="Đọc trực tiếp từ thẻ">
            <p className="muted" style={{ marginBottom: 12 }}>Đặt thẻ của bạn vào đầu đọc tại quầy, rồi nhập PIN để xem hồ sơ và ảnh đang lưu trên chip.</p>
            <FailNote error={mine(err)} />
            {chip && <ChipData d={chip} />}
            <div className="row" style={{ marginTop: 12 }}>
              <Button variant={chip ? 'default' : 'primary'} onClick={() => { setErr(null); setAsking(true); }}>{chip ? 'Đọc lại' : 'Đọc trực tiếp từ thẻ'}</Button>
              {chip && <Button onClick={() => setChip(null)}>Ẩn</Button>}
            </div>
          </Panel>
        )}
      </div>
      {asking && (
        <PinModal title="Đọc trực tiếp từ thẻ" confirm="Đọc thẻ" onClose={() => setAsking(false)} onSubmit={async (pin) => {
          setChip(null);
          const r = await api.myReadCard(pin);
          if (r.ok) setChip(r.data); else if (r.code !== 'CARD_PIN_INCORRECT') setErr(r);
          return r;
        }}><p style={{ marginBottom: 12 }}>Thẻ phải đang nằm trong đầu đọc tại quầy.</p></PinModal>
      )}
    </>
  );
}

function ChipData({ d }: { d: CardRead }) {
  const p = d.profile;
  return (
    <>
      <div className="book-head">
        {d.photo ? <img className="photo-box" src={`data:image/jpeg;base64,${d.photo.base64}`} alt={`Ảnh trên thẻ của ${p.fullName}`} style={{ objectFit: 'cover' }} /> : <div className="photo-box">Thẻ chưa có ảnh</div>}
        <div className="grow"><KV rows={[
          ['Họ tên', p.fullName], ['MSSV', p.studentCode], ['Ngày sinh', F.isoDate(p.birthDate)], ['Lớp / khoa', p.classDepartment || '—'],
          ['Hạn thẻ', F.isoDate(p.expiryDate)], ['Mã trên thẻ', <span className="mono">{p.cardUid}</span>],
        ]} /></div>
      </div>
      <Note tone="green">Đọc trực tiếp từ thẻ lúc {F.isoDateTime(p.readAt)}</Note>
    </>
  );
}

// ======================================================================
// Đổi PIN
// ======================================================================
export function MyPin() {
  const rd = useReader();
  const [o, setO] = useState(''); const [n, setN] = useState(''); const [n2, setN2] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<Fail | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const unsure = rd.unknowns.some((u) => u.kind === 'CHANGE_PIN');
  const bad = !isValidPin(o) || !isValidPin(n) || n === o || n !== n2;
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (bad || busy || unsure) return;
    const old = o, next = n;
    setO(''); setN(''); setN2(''); setErr(null); setBusy(true);
    const r = await rd.myChangePin(old, next);
    setBusy(false);
    if (r.ok) setDone(r.data.changedAt); else if (!isUnknown(r)) setErr(r); // chưa xác định: rd.unknowns giữ lại
  };
  const back = { to: '/me/card', label: 'Thẻ và hồ sơ' };
  if (unsure) {
    const u = rd.unknowns.find((x) => x.kind === 'CHANGE_PIN')!;
    return (
      <>
        <PageHeader title="Đổi PIN" back={back} />
        <Panel title="Chưa xác định kết quả" tone="danger">
          <Note tone="red" title="Không đổi PIN lại">{u.message} PIN trên thẻ có thể là PIN cũ hoặc PIN mới.</Note>
          <p>Mang thẻ tới quầy và báo thủ thư đối soát lần đổi PIN lúc {F.dateTime(u.at)}. Đừng thử nhiều PIN: nhập sai liên tiếp sẽ khóa PIN.</p>
        </Panel>
      </>
    );
  }
  if (done) {
    return (
      <>
        <PageHeader title="Đổi PIN" back={back} />
        <Panel title="Đã đổi PIN"><Note tone="green">PIN mới có hiệu lực từ {F.isoDateTime(done)}. Lấy thẻ ra khỏi đầu đọc.</Note></Panel>
      </>
    );
  }
  return (
    <>
      <PageHeader title="Đổi PIN" back={back} />
      <form className="panel" onSubmit={submit} noValidate style={{ maxWidth: 460 }}>
        <Note tone="blue" title="Đặt thẻ vào đầu đọc tại quầy trước">Giữ thẻ trong đầu đọc cho tới khi có kết quả.</Note>
        {busy ? <p role="status" style={{ margin: '14px 0' }}>Đang đổi PIN trên thẻ. Không rút thẻ, không đóng trang.</p> : (
          <div style={{ marginTop: 14 }}>
            <SecretField label="PIN hiện tại" value={o} onChange={setO} max={6} />
            <SecretField label="PIN mới" value={n} onChange={setN} max={6} hint="4–6 chữ số." error={n && !isValidPin(n) ? 'PIN gồm 4–6 chữ số.' : n && n === o ? 'PIN mới phải khác PIN hiện tại.' : undefined} />
            <SecretField label="Nhập lại PIN mới" value={n2} onChange={setN2} max={6} error={n2 && n !== n2 ? 'Hai PIN không khớp.' : undefined} />
          </div>
        )}
        <FailNote error={mine(err)} />
        <Button variant="primary" type="submit" busy={busy} disabled={bad}>Đổi PIN</Button>
      </form>
    </>
  );
}

// ======================================================================
// Mượn trả
// ======================================================================
const LOAN_FILTER = [{ value: 'BORROWED', label: 'Đang mượn' }, { value: 'RETURNED', label: 'Đã trả' }];

export function MyLoans() {
  const [status, setStatus] = useState('BORROWED');
  const [page, setPage] = useState(0);
  const q = useAsync(() => api.myLoans({ status, page, sort: status === 'BORROWED' ? 'dueAt,asc' : 'returnedAt,desc' }), [status, page]);
  return (
    <>
      <PageHeader title="Sách đã mượn" subtitle="Mượn và trả sách tại quầy thủ thư." />
      <div className="toolbar"><Chips label="Tình trạng" value={status} options={LOAN_FILTER} onChange={(v) => { setStatus(v); setPage(0); }} /></div>
      <ListView q={{ ...q, error: mine(q.error ?? null) ?? undefined }} rows={q.data?.items} page={page} onPage={setPage} empty={status === 'BORROWED' ? 'Bạn không mượn sách nào' : 'Chưa có sách đã trả'}>{(rows) => <LoanItems rows={rows} />}</ListView>
      {q.data && <SyncedAt at={q.data.lastSyncedAt} />}
    </>
  );
}

function LoanItems({ rows }: { rows: Loan[] }) {
  return (
    <ul className="item-list">
      {rows.map((l) => {
        const fine = fineText(l);
        return (
          <li key={l.id} className="item">
            <BookCover title={l.bookTitle} />
            <span className="item-body">
              <strong>{l.bookTitle}</strong>
              <small className="muted">Mượn {F.isoDate(l.borrowedAt)} · {l.status === 'RETURNED' ? `trả ${F.isoDate(l.returnedAt)}` : `hạn trả ${F.isoDate(l.dueAt)}`}</small>
              {fine !== '—' && <small className="tone-red">Phạt {fine}</small>}
            </span>
            <LoanPill loan={l} />
          </li>
        );
      })}
    </ul>
  );
}

// ======================================================================
// Số dư, nợ, giao dịch
// ======================================================================
export function MyWalletPage() {
  const w = useAsync(() => api.myWallet(), []);
  const [type, setType] = useState('ALL');
  const [page, setPage] = useState(0);
  useEffect(() => setPage(0), [type]);
  const q = useAsync(() => api.myTransactions({ type: type === 'ALL' ? undefined : type, page, sort: 'transactedAt,desc' }), [type, page], true);
  const [open, setOpen] = useState<Transaction | null>(null);
  return (
    <>
      <PageHeader title="Số dư và giao dịch" subtitle="Nạp tiền và nộp phạt tại quầy thủ thư." />
      {w.error ? <ErrorBox error={mine(w.error)!} onRetry={w.reload} /> : !w.data ? <Loading /> : (
        <>
          <div className="grid grid-2 grid-tight">
            <Stat label="Số dư" value={F.money(w.data.balanceVnd)} />
            <Stat label="Nợ phạt" value={F.money(w.data.debtVnd)} tone={w.data.debtVnd ? 'red' : undefined} />
          </div>
          <SyncedAt at={w.data.lastSyncedAt} />
        </>
      )}
      <h2 style={{ margin: '22px 0 12px' }}>Giao dịch</h2>
      <div className="toolbar"><Chips label="Loại giao dịch" value={type} options={TX_OPTIONS} onChange={setType} /></div>
      <ListView q={{ ...q, error: mine(q.error ?? null) ?? undefined }} rows={q.data?.items} page={page} onPage={setPage} empty="Chưa có giao dịch">{(rows) => (
        <ul className="item-list">
          {rows.map((t) => (
            <li key={t.id}><button type="button" className="item item-link" onClick={() => setOpen(t)}>
              <span className="item-body"><strong>{opLabel(t.type)}</strong><small className="muted">{F.isoDateTime(t.transactedAt)}{t.bookTitle && ` · ${t.bookTitle}`}</small></span>
              <span className="item-end">{t.amountVnd > 0 && <strong>{F.money(t.amountVnd)}</strong>}<br /><small className="muted">Số dư {F.money(t.balanceAfterVnd)}</small></span>
            </button></li>
          ))}
        </ul>
      )}</ListView>
      {q.data && <SyncedAt at={q.data.lastSyncedAt} />}
      {open && <Modal title="Biên nhận" onClose={() => setOpen(null)} footer={<Button variant="primary" onClick={() => setOpen(null)}>Đóng</Button>}><TxReceipt tx={open} /></Modal>}
    </>
  );
}

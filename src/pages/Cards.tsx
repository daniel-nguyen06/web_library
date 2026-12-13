import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { demoBackend } from '../demo/backend';
import * as F from '../domain/fmt';
import { preparePhoto, type PreparedPhoto } from '../domain/photo';
import { isValidPin, isValidPuk } from '../domain/rules';
import { CARD_STATUS_LABEL, TX_TYPES, type CardStatus, type Fail, type LibraryTransaction, type SmartCard } from '../domain/types';
import { generatePuk, useDemo } from '../state/hooks';
import { Button, Chips, DataTable, Empty, FailNote, KV, Modal, Note, PageHeader, Panel, SearchBox, SecretField, SelectField, TextArea, TextField, useToast } from '../ui/kit';
import { CardPicker, CardPill, Receipt, SmartCardView, Steps, TxStatusPill, TxTypeLabel } from '../ui/domain';
import { usePinGate } from '../ui/PinGate';
import { Res, sleep } from './common';

const FILTERS: { value: string; label: string }[] = [
  { value: 'ALL', label: 'Tất cả' }, { value: 'ACTIVE', label: 'Hoạt động' }, { value: 'PIN_BLOCKED', label: 'Khóa PIN' },
  { value: 'EXPIRED', label: 'Hết hạn' }, { value: 'REVOKED', label: 'Thu hồi' }, { value: 'UNISSUED', label: 'Thẻ trắng' },
];

export function CardList() {
  const nav = useNavigate();
  const [sp, setSp] = useSearchParams();
  const filter = sp.get('filter') ?? 'ALL';
  const [q, setQ] = useState('');
  const r = useDemo(() => demoBackend.listCards(q, filter), [q, filter]);
  return (
    <>
      <PageHeader title="Thẻ thông minh" subtitle="Quản lý thẻ (dữ liệu mô phỏng)" actions={<Button variant="primary" onClick={() => nav('/cards/issue')}>Phát hành thẻ</Button>} />
      <div className="toolbar">
        <SearchBox value={q} onChange={setQ} placeholder="Số thẻ, tên, MSSV…" />
        <Chips label="Lọc theo trạng thái" value={filter} onChange={(v) => setSp(v === 'ALL' ? {} : { filter: v })} options={FILTERS} />
      </div>
      <Res r={r}>{(cards) => cards.length === 0 ? <Empty title="Không có thẻ phù hợp" /> : (
        <DataTable caption="Danh sách thẻ" rows={cards} rowKey={(c) => c.id} onRowClick={(c) => nav('/cards/' + c.id)} columns={[
          { key: 'no', header: 'Số thẻ', render: (c) => <span className="mono">{c.cardNo}</span> },
          { key: 'h', header: 'Chủ thẻ', render: (c) => c.holderName ?? <em>Thẻ trắng</em> },
          { key: 'sc', header: 'MSSV', render: (c) => c.studentCode ?? '—' },
          { key: 's', header: 'Trạng thái', render: (c) => <CardPill status={c.status} /> },
          { key: 'b', header: 'Số dư', align: 'right', render: (c) => F.money(c.balance) },
          { key: 'd', header: 'Nợ', align: 'right', render: (c) => F.money(c.debt) },
          { key: 'e', header: 'Hết hạn', render: (c) => c.expiresAt ? F.date(c.expiresAt) : '—' },
        ]} />
      )}</Res>
    </>
  );
}

type Modal_ = null | 'renew' | 'revoke' | 'unblock' | 'pin' | 'profile' | 'photo';

export function CardDetail() {
  const { id = '' } = useParams();
  const r = useDemo(() => demoBackend.getCard(id), [id]);
  const loans = useDemo(() => demoBackend.loansOfCard(id), [id]);
  const jr = useDemo(() => demoBackend.journal(undefined, id), [id]);
  const [m, setM] = useState<Modal_>(null);
  const toast = useToast();
  const pin = usePinGate();
  const [err, setErr] = useState<Fail | null>(null);

  const done = (res: { ok: boolean; message?: string }, okMsg: string) => {
    if (res.ok) { toast(okMsg); setM(null); setErr(null); } else setErr(res as Fail);
    return res.ok;
  };

  return (
    <Res r={r}>{(c) => (
      <>
        <PageHeader title={`Thẻ ${c.cardNo}`} subtitle={c.holderName ?? 'Thẻ trắng'} back={{ to: '/cards', label: 'Danh sách thẻ' }} actions={<CardPill status={c.status} />} />
        <div className="grid grid-main">
          <div>
            <Panel title="Thẻ"><SmartCardView card={c} /></Panel>
            <Panel title="Thông tin">
              <KV rows={[
                ['Chủ thẻ', c.holderName ?? '—'], ['MSSV', c.studentCode ?? '—'], ['Khoa / Khóa', `${c.faculty ?? '—'} / ${c.cohort ?? '—'}`],
                ['Số dư', F.money(c.balance)], ['Nợ phạt', F.money(c.debt)],
                ['Bộ đếm chip / nhật ký', <span className={c.counter !== c.journalCounter ? 'text-red' : ''}>{F.counter(c.counter)} / {F.counter(c.journalCounter)}</span>],
                ['PIN còn lại', `${c.pinTriesLeft}/3`], ['PUK còn lại', `${c.pukTriesLeft}/5`],
                ['Phát hành', c.issuedAt ? F.date(c.issuedAt) : '—'], ['Hết hạn', c.expiresAt ? F.date(c.expiresAt) : '—'],
                ...(c.revokeReason ? [['Lý do thu hồi', c.revokeReason] as [string, string]] : []),
              ]} />
              {c.counter !== c.journalCounter && <Note tone="red" title="Lệch bộ đếm"><Link to="/reconciliation">Mở trung tâm đối soát</Link> — không tự sửa bộ đếm.</Note>}
            </Panel>
            <Panel title="Sách đang mượn">
              <Res r={loans}>{(ls) => ls.length === 0 ? <Empty title="Không có" /> : (
                <DataTable caption="Khoản mượn của thẻ" rows={ls} rowKey={(l) => l.id} columns={[
                  { key: 't', header: 'Sách', render: (l) => <Link to={'/loans/' + l.id}>{l.bookTitle}</Link> },
                  { key: 'd', header: 'Hạn trả', render: (l) => F.date(l.dueAt) },
                  { key: 'r', header: 'Ngày trả', render: (l) => l.returnedAt ? F.date(l.returnedAt) : F.dueText(l.dueAt) },
                ]} />
              )}</Res>
            </Panel>
            <Panel title="Nhật ký giao dịch">
              <Res r={jr}>{(txs) => txs.length === 0 ? <Empty title="Chưa có giao dịch" /> : <TxTable txs={txs.slice(0, 15)} />}</Res>
            </Panel>
          </div>
          <div>
            <Panel title="Thao tác">
              <div className="stack">
                {c.status === 'ACTIVE' && <>
                  <Button onClick={() => setM('pin')}>Đổi PIN</Button>
                  <Button onClick={async () => { const t = await pin.ask(c.id, 'Xác thực PIN để sửa hồ sơ thẻ'); if (t) { sessionStorageToken = t; setM('profile'); } }}>Sửa hồ sơ trên thẻ</Button>
                  <Button onClick={async () => { const t = await pin.ask(c.id, 'Xác thực PIN để đổi ảnh thẻ'); if (t) { sessionStorageToken = t; setM('photo'); } }}>Đổi ảnh thẻ</Button>
                </>}
                {c.status === 'PIN_BLOCKED' && <Button variant="primary" onClick={() => setM('unblock')}>Mở khóa bằng PUK</Button>}
                {['ACTIVE', 'PIN_BLOCKED', 'EXPIRED'].includes(c.status) && <Button onClick={() => setM('renew')}>Gia hạn thẻ (PUK)</Button>}
                {['ACTIVE', 'PIN_BLOCKED', 'EXPIRED'].includes(c.status) && <Button variant="danger" onClick={() => setM('revoke')}>Thu hồi thẻ</Button>}
                {c.status === 'UNISSUED' && <Button variant="primary" onClick={() => location.assign('#/cards/issue?card=' + c.id)}>Phát hành thẻ này</Button>}
                {c.status === 'ACTIVE' && <><Link className="btn" to={'/borrow?card=' + c.id}>Mượn sách</Link><Link className="btn" to={'/finance?card=' + c.id}>Nạp tiền / phạt</Link></>}
              </div>
            </Panel>
            <Panel title="Lịch sử trên thẻ (30 gần nhất)">
              {c.history.length === 0 ? <Empty title="Trống" /> : (
                <ul className="timeline">{c.history.slice(0, 10).map((h) => <li key={h.counter}><span className="mono">#{F.counter(h.counter)}</span> {TX_TYPES[h.type].label}</li>)}</ul>
              )}
            </Panel>
          </div>
        </div>
        {m === 'renew' && <RenewModal card={c} onClose={() => { setM(null); setErr(null); }} err={err} done={done} />}
        {m === 'revoke' && <RevokeModal card={c} onClose={() => { setM(null); setErr(null); }} err={err} done={done} />}
        {m === 'unblock' && <UnblockModal card={c} onClose={() => { setM(null); setErr(null); }} err={err} done={done} />}
        {m === 'pin' && <ChangePinModal card={c} onClose={() => { setM(null); setErr(null); }} err={err} done={done} />}
        {m === 'profile' && <ProfileModal card={c} onClose={() => { setM(null); setErr(null); }} err={err} done={done} />}
        {m === 'photo' && <PhotoModal card={c} onClose={() => { setM(null); setErr(null); }} err={err} done={done} />}
        {pin.dialog}
      </>
    )}</Res>
  );
}

// Mã PIN một lần cho đúng một thao tác ghi; dùng xong xóa.
let sessionStorageToken = '';
const takeToken = () => { const t = sessionStorageToken; sessionStorageToken = ''; return t; };

interface MP { card: SmartCard; onClose: () => void; err: Fail | null; done: (r: { ok: boolean; message?: string }, m: string) => boolean }

function RenewModal({ card, onClose, err, done }: MP) {
  const [puk, setPuk] = useState('');
  const [years, setYears] = useState('4');
  const base = Math.max(Date.now(), card.expiresAt);
  const exp = base + Number(years) * 365 * F.DAY;
  return (
    <Modal title="Gia hạn thẻ" onClose={onClose} width={420} footer={<><Button onClick={onClose}>Hủy</Button><Button variant="primary" disabled={!isValidPuk(puk)} onClick={() => { const r = demoBackend.renewCard(card.id, puk, exp); setPuk(''); done(r, 'Đã gia hạn thẻ.'); }}>Gia hạn</Button></>}>
      <SelectField label="Thời hạn thêm" value={years} onChange={(e) => setYears(e.target.value)}>{['1', '2', '4'].map((y) => <option key={y} value={y}>{y} năm</option>)}</SelectField>
      <p>Hạn mới: <strong>{F.date(exp)}</strong></p>
      <SecretField label="PUK (8 chữ số)" value={puk} onChange={setPuk} max={8} />
      <FailNote error={err} />
    </Modal>
  );
}
function RevokeModal({ card, onClose, err, done }: MP) {
  const [reason, setReason] = useState('');
  const nav = useNavigate();
  return (
    <Modal title="Thu hồi thẻ" onClose={onClose} width={440} footer={<><Button onClick={onClose}>Hủy</Button><Button variant="danger" disabled={reason.trim().length < 3} onClick={() => { if (done(demoBackend.revokeCard(card.id, reason.trim()), 'Đã thu hồi thẻ.')) nav('/cards/' + card.id); }}>Thu hồi</Button></>}>
      <Note tone="red">Thẻ bị thu hồi không dùng được nữa. Thẻ còn nợ hoặc đang mượn sách sẽ bị từ chối.</Note>
      <TextArea label="Lý do (bắt buộc)" value={reason} onChange={(e) => setReason(e.target.value)} />
      <FailNote error={err} />
    </Modal>
  );
}
function UnblockModal({ card, onClose, err, done }: MP) {
  const [puk, setPuk] = useState(''); const [n, setN] = useState(''); const [n2, setN2] = useState('');
  const bad = !isValidPuk(puk) || !isValidPin(n) || n !== n2;
  return (
    <Modal title="Mở khóa PIN bằng PUK" onClose={onClose} width={420} footer={<><Button onClick={onClose}>Hủy</Button><Button variant="primary" disabled={bad} onClick={() => { const r = demoBackend.unblockPin(card.id, puk, n); setPuk(''); setN(''); setN2(''); done(r, 'Đã mở khóa.'); }}>Mở khóa</Button></>}>
      <Note tone="amber">PUK còn lại {card.pukTriesLeft}/5. Sai 5 lần thẻ bị hủy.</Note>
      <SecretField label="PUK" value={puk} onChange={setPuk} max={8} />
      <SecretField label="PIN mới" value={n} onChange={setN} max={6} />
      <SecretField label="Nhập lại PIN mới" value={n2} onChange={setN2} max={6} error={n2 && n !== n2 ? 'Không khớp' : undefined} />
      <FailNote error={err} />
    </Modal>
  );
}
function ChangePinModal({ card, onClose, err, done }: MP) {
  const [o, setO] = useState(''); const [n, setN] = useState(''); const [n2, setN2] = useState('');
  const bad = !isValidPin(o) || !isValidPin(n) || n !== n2 || o === n;
  return (
    <Modal title="Đổi PIN" onClose={onClose} width={420} footer={<><Button onClick={onClose}>Hủy</Button><Button variant="primary" disabled={bad} onClick={() => { const r = demoBackend.changePin(card.id, o, n); setO(''); setN(''); setN2(''); done(r, 'Đã đổi PIN.'); }}>Đổi PIN</Button></>}>
      <SecretField label="PIN hiện tại" value={o} onChange={setO} max={6} />
      <SecretField label="PIN mới" value={n} onChange={setN} max={6} />
      <SecretField label="Nhập lại PIN mới" value={n2} onChange={setN2} max={6} error={n2 && n !== n2 ? 'Không khớp' : undefined} />
      <FailNote error={err} />
    </Modal>
  );
}
function ProfileModal({ card, onClose, err, done }: MP) {
  const [token] = useState(takeToken);
  const [name, setName] = useState(card.holderName ?? ''); const [fac, setFac] = useState(card.faculty ?? ''); const [coh, setCoh] = useState(card.cohort ?? '');
  return (
    <Modal title="Sửa hồ sơ trên thẻ" onClose={onClose} footer={<><Button onClick={onClose}>Hủy</Button><Button variant="primary" disabled={name.trim().length < 2} onClick={() => done(demoBackend.updateProfile(card.id, token, name.trim(), fac.trim(), coh.trim()), 'Đã cập nhật hồ sơ.')}>Ghi lên thẻ</Button></>}>
      <TextField label="Họ tên" value={name} onChange={(e) => setName(e.target.value)} />
      <TextField label="Khoa" value={fac} onChange={(e) => setFac(e.target.value)} />
      <TextField label="Khóa" value={coh} onChange={(e) => setCoh(e.target.value)} />
      <FailNote error={err} />
    </Modal>
  );
}
function PhotoModal({ card, onClose, err, done }: MP) {
  const [token] = useState(takeToken);
  const [p, setP] = useState<PreparedPhoto | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <Modal title="Đổi ảnh thẻ" onClose={onClose} footer={<><Button onClick={onClose}>Hủy</Button><Button variant="primary" disabled={!p} onClick={() => p && done(demoBackend.updatePhoto(card.id, token, p.bytes.length), 'Đã ghi ảnh.')}>Ghi ảnh</Button></>}>
      <div className="photo-box" style={p ? { backgroundImage: `url(${p.previewUrl})` } : undefined}>{!p && 'Chưa chọn ảnh'}</div>
      <label className="btn" style={{ marginTop: 8 }}>Chọn ảnh…<input type="file" hidden accept="image/jpeg,image/png" onChange={async (e) => { const f = e.target.files?.[0]; if (!f) return; const r = await preparePhoto(f); if (r.ok) { setP(r); setMsg(null); } else { setP(null); setMsg(r.message); } }} /></label>
      <p className="field-hint">Ảnh được cắt 3×4 và nén ≤ 3.072 byte. {p && `Kết quả: ${F.bytes(p.bytes.length)}`}</p>
      {msg && <Note tone="amber">{msg}</Note>}
      <FailNote error={err} />
    </Modal>
  );
}

export function TxTable({ txs }: { txs: LibraryTransaction[] }) {
  const nav = useNavigate();
  return (
    <DataTable caption="Giao dịch" rows={txs} rowKey={(t) => t.id} onRowClick={(t) => nav('/transactions/' + t.id)} columns={[
      { key: 'time', header: 'Thời gian', render: (t) => F.dateTime(t.time) },
      { key: 'type', header: 'Loại', render: (t) => <TxTypeLabel type={t.type} /> },
      { key: 'card', header: 'Thẻ', render: (t) => <span className="mono">{t.cardNo}</span> },
      { key: 'amt', header: 'Số tiền', align: 'right', render: (t) => t.amount ? F.money(t.amount) : '—' },
      { key: 'st', header: 'Trạng thái', render: (t) => <TxStatusPill status={t.status} /> },
    ]} />
  );
}

// ---------------- Phát hành thẻ (demo) ----------------

export function IssueDemoCard() {
  const [sp] = useSearchParams();
  const nav = useNavigate();
  const toast = useToast();
  const [step, setStep] = useState(0);
  const [card, setCard] = useState<SmartCard | null>(null);
  const [readerId, setReaderId] = useState(sp.get('reader') ?? '');
  const [years, setYears] = useState('4');
  const [pin, setPin] = useState(''); const [pin2, setPin2] = useState('');
  const [puk, setPuk] = useState(() => generatePuk()); const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false); const [err, setErr] = useState<Fail | null>(null);
  const [tx, setTx] = useState<LibraryTransaction | null>(null);
  const initial = sp.get('card');
  const blanks = useDemo(() => ({ ok: true as const, data: demoBackend.blankCards() }), []);
  const readers = useDemo(() => ({ ok: true as const, data: demoBackend.readersWithoutCard() }), [step]);
  const preset = useMemo(() => (initial && blanks.ok ? blanks.data.find((c) => c.id === initial) ?? null : null), [initial, blanks]);
  const c = card ?? preset;
  const reader = readers.ok ? readers.data.find((r) => r.id === readerId) : undefined;
  const pinOk = isValidPin(pin) && pin === pin2;

  const submit = async () => {
    if (!c || !reader) return;
    setBusy(true); setErr(null);
    await sleep(600);
    const r = demoBackend.issueCard(c.id, reader.id, pin, puk, Number(years));
    setBusy(false);
    if (r.ok) { setTx(r.data); setStep(3); setPin(''); setPin2(''); setPuk(''); toast('Đã phát hành thẻ.'); } else setErr(r);
  };

  return (
    <>
      <PageHeader title="Phát hành thẻ" subtitle="Chế độ Demo" back={{ to: '/cards', label: 'Danh sách thẻ' }} />
      <Steps labels={['Chọn thẻ trắng & sinh viên', 'PIN & PUK', 'Xác nhận', 'Kết quả']} current={step} />
      {step === 0 && (
        <div className="grid grid-2">
          <Panel title="Thẻ trắng"><CardPicker value={c?.id} onPick={setCard} filter={(x) => x.status === 'UNISSUED'} /></Panel>
          <Panel title="Sinh viên chưa có thẻ">
            <SelectField label="Sinh viên" value={readerId} onChange={(e) => setReaderId(e.target.value)}>
              <option value="">— chọn —</option>
              {readers.ok && readers.data.map((r) => <option key={r.id} value={r.id}>{r.fullName} · {r.studentCode}</option>)}
            </SelectField>
            <SelectField label="Thời hạn" value={years} onChange={(e) => setYears(e.target.value)}>{['1', '2', '4'].map((y) => <option key={y} value={y}>{y} năm</option>)}</SelectField>
            <Button variant="primary" disabled={!c || !reader} onClick={() => setStep(1)}>Tiếp tục</Button>
          </Panel>
        </div>
      )}
      {step === 1 && (
        <Panel title="PIN & PUK">
          <SecretField label="PIN (4–6 chữ số)" value={pin} onChange={setPin} max={6} />
          <SecretField label="Nhập lại PIN" value={pin2} onChange={setPin2} max={6} error={pin2 && pin !== pin2 ? 'Không khớp' : undefined} />
          <Note tone="amber" title="PUK chỉ hiện một lần"><span className="mono" style={{ fontSize: 22, letterSpacing: 3 }}>{puk}</span></Note>
          <label className="check"><input type="checkbox" checked={saved} onChange={(e) => setSaved(e.target.checked)} /> <span>Tôi đã ghi lại PUK</span></label>
          <div className="row" style={{ marginTop: 12 }}><Button onClick={() => setStep(0)}>Quay lại</Button><Button variant="primary" disabled={!pinOk || !saved} onClick={() => setStep(2)}>Tiếp tục</Button></div>
        </Panel>
      )}
      {step === 2 && c && reader && (
        <Panel title="Xác nhận">
          <KV rows={[['Thẻ', <span className="mono">{c.cardNo}</span>], ['Sinh viên', `${reader.fullName} (${reader.studentCode})`], ['Thời hạn', `${years} năm`]]} />
          <FailNote error={err} />
          <div className="row"><Button onClick={() => setStep(1)}>Quay lại</Button><Button variant="primary" busy={busy} onClick={() => void submit()}>Phát hành</Button></div>
        </Panel>
      )}
      {step === 3 && tx && (
        <Panel title="Hoàn tất">
          <Receipt title="Phát hành thẻ" rows={[['Mã giao dịch', tx.id], ['Thẻ', tx.cardNo], ['Thời gian', F.dateTime(tx.time)], ['Trạng thái', 'Thành công']]} />
          <div className="row"><Button variant="primary" onClick={() => nav('/cards/' + tx.cardId)}>Xem thẻ</Button></div>
        </Panel>
      )}
    </>
  );
}

export const cardStatusOptions = Object.keys(CARD_STATUS_LABEL) as CardStatus[];

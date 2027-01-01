import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { demoBackend } from '../demo/backend';
import * as F from '../domain/fmt';
import { preparePhoto, type PreparedPhoto } from '../domain/photo';
import { isValidPin, isValidPuk } from '../domain/rules';
import { ERR, type CardProtectedData, type Fail, type SmartCard } from '../domain/types';
import { useApp } from '../state/app';
import { useReader } from '../state/reader';
import { CardPicker, CardPill, SmartCardView } from '../ui/domain';
import {
  Button, DataTable, Empty, FailNote, KV, Modal, Note, PageHeader, Panel, Pill, SecretField, TextField, useToast,
} from '../ui/kit';
import { usePinGate } from '../ui/PinGate';

export function ReaderPage() {
  const { mode } = useApp();
  return mode === 'real' ? <RealReader /> : <DemoReader />;
}

const APPLET: Record<string, { label: string; tone: 'green' | 'amber' | 'red' | 'gray' }> = {
  BLANK: { label: 'Thẻ trắng (BLANK)', tone: 'gray' },
  ACTIVE: { label: 'Hoạt động (ACTIVE)', tone: 'green' },
  PIN_BLOCKED: { label: 'Khóa PIN (PIN_BLOCKED)', tone: 'amber' },
  DESTROYED: { label: 'Đã hủy (DESTROYED)', tone: 'red' },
};

// ======================================================================
// Backend thật: Virtual Reader + Card Session
// ======================================================================
function RealReader() {
  const r = useReader();
  const toast = useToast();
  const [modal, setModal] = useState<null | 'pin' | 'change' | 'unblock' | 'profile' | 'photo'>(null);

  useEffect(() => { if (!r.readers) void r.loadReaders(); }, [r]);

  const connected = r.phase === 'connected' && r.session && r.chip;
  const chip = r.chip;
  const applet = chip ? APPLET[chip.appletState] ?? { label: chip.appletState, tone: 'gray' as const } : null;
  const led = r.phase === 'connected' ? 'led-on' : r.phase === 'connecting' || r.phase === 'removing' ? 'led-busy' : r.phase === 'error' ? 'led-err' : '';

  return (
    <>
      <PageHeader title="Đầu đọc thẻ" subtitle="Đầu đọc ảo của Backend — mỗi lần chỉ một phiên thẻ, không tự thử lại." />
      <div className="grid grid-main">
        <div>
          <Panel title={<><span className={`led ${led}`} aria-hidden="true" />Đầu đọc</>}
            actions={<Button onClick={() => void r.loadReaders()} disabled={r.busy}>Tải lại danh sách</Button>}>
            {r.readersError && <FailNote error={r.readersError} />}
            {r.readers && r.readers.length === 0 && <Empty title="Backend chưa cấu hình đầu đọc ảo" />}
            {r.readers && r.readers.length > 0 && (
              <div className="stack" role="radiogroup" aria-label="Chọn đầu đọc">
                {r.readers.map((d) => (
                  <label key={d.name} className="check" style={{ opacity: d.configured ? 1 : 0.6 }}>
                    <input type="radio" name="reader" checked={r.selected === d.name} disabled={!!r.session || r.busy}
                      onChange={() => r.select(d.name)} />
                    <span><strong>{d.name}</strong>{' '}
                      {d.cardPresent ? <Pill tone="green">Có thẻ</Pill> : <Pill>Chưa có thẻ</Pill>}{' '}
                      {d.configured && <Pill tone="blue">Đầu đọc Backend</Pill>}</span>
                  </label>
                ))}
              </div>
            )}
            <div className="row" style={{ marginTop: 12 }}>
              {!r.session ? (
                <Button variant="primary" busy={r.phase === 'connecting'} disabled={!r.selected || r.busy} onClick={async () => { const x = await r.insert(); if (!x.ok) toast(x.message, 'error'); }}>Cắm thẻ / mở phiên</Button>
              ) : (
                <>
                  <Button onClick={async () => { const x = await r.refresh(); if (!x.ok) toast(x.message, 'error'); }} disabled={r.busy}>Đọc lại trạng thái</Button>
                  <Button variant="danger" onClick={() => void r.eject()} disabled={r.busy}>Rút thẻ</Button>
                </>
              )}
            </div>
          </Panel>

          {r.error && r.phase === 'error' && <FailNote error={r.error} />}
          {r.error && r.phase === 'idle' && <Note tone="amber">{r.error.message}</Note>}

          {connected && chip && applet && (
            <>
              <Panel title="JAVA CARD · GET_STATUS" tone={chip.appletState === 'PIN_BLOCKED' ? 'warn' : undefined}>
                <KV rows={[
                  ['Card UID', <span className="mono">{chip.cardUid}</span>],
                  ['Trạng thái applet', <Pill tone={applet.tone}>{applet.label}</Pill>],
                  ['PIN còn lại', `${chip.pinTriesLeft}/3`],
                  ['PUK còn lại', `${chip.pukTriesLeft}/5`],
                  ['Đọc lúc', F.isoDateTime(chip.readAt)],
                  ['Hết hạn phiên (idle)', F.isoDateTime(r.session!.idleExpiresAt)],
                ]} />
                {chip.appletState === 'BLANK' && <Note tone="blue" title="Thẻ trắng">Phát hành thẻ từ trang hồ sơ sinh viên (nút "Phát hành thẻ") để dùng đúng đầu đọc này.</Note>}
                {chip.appletState === 'DESTROYED' && <Note tone="red" title="Thẻ đã bị hủy">Cần phát hành thẻ mới.</Note>}
              </Panel>
              <Panel title="BACKEND · MYSQL">
                <KV rows={[
                  ['Mã thẻ (cards.id)', chip.cardId ? String(chip.cardId) : 'Chưa đăng ký'],
                  ['Sinh viên', chip.studentId ? <Link to={`/students/${chip.studentId}`}>Hồ sơ #{chip.studentId}</Link> : '—'],
                  ['Phiên', <span className="mono">{r.session!.sessionId.slice(0, 8)}…</span>],
                  ['Đầu đọc', r.session!.readerName],
                ]} />
              </Panel>

              <Panel title="TRÊN THẺ · ĐỌC SAU XÁC THỰC PIN" actions={
                chip.appletState === 'PIN_BLOCKED'
                  ? <Button variant="primary" onClick={() => setModal('unblock')}>Mở khóa PIN</Button>
                  : chip.appletState === 'ACTIVE' && !r.pinVerified
                    ? <Button variant="primary" onClick={() => setModal('pin')} disabled={r.busy}>Xác thực PIN</Button> : undefined
              }>
                {chip.appletState === 'ACTIVE' && !r.pinVerified && <Note tone="gray" title="Đang khóa">Hồ sơ trên chip chỉ đọc được sau khi xác thực PIN của chủ thẻ.</Note>}
                {r.pinVerified && (
                  <>
                    <div className="row" style={{ marginBottom: 10 }}>
                      <Pill tone="green">PIN đã xác thực</Pill>
                      <Button onClick={async () => { const x = await r.loadProfile(); if (!x.ok) { toast(x.message, 'error'); if (x.code === 'CARD_PIN_NOT_VERIFIED') setModal('pin'); } }} disabled={r.busy}>Đọc hồ sơ trên thẻ</Button>
                      <Button onClick={() => setModal('profile')} disabled={r.busy}>Sửa hồ sơ trên thẻ</Button>
                      <Button onClick={() => setModal('photo')} disabled={r.busy}>Ảnh thẻ</Button>
                      <Button onClick={() => setModal('change')} disabled={r.busy}>Đổi PIN</Button>
                    </div>
                    {r.profile && (
                      <KV rows={[
                        ['Họ tên', r.profile.fullName], ['MSSV', <span className="mono">{r.profile.studentCode}</span>],
                        ['Ngày sinh', F.isoDate(r.profile.birthDate)], ['Lớp / khoa', r.profile.classDepartment],
                        ['Hạn thẻ', F.isoDate(r.profile.expiryDate)], ['Nguồn', r.profile.source],
                      ]} />
                    )}
                  </>
                )}
              </Panel>
            </>
          )}
        </div>
        <div>
          <Panel title="Lưu ý an toàn">
            <ul className="timeline">
              <li>Web không gửi lệnh APDU; Backend điều phối thẻ.</li>
              <li>PIN/PUK chỉ nằm trong ô nhập, xóa ngay sau khi gửi, không lưu.</li>
              <li>Lệnh ghi mất phản hồi: <strong>không tự gửi lại</strong>; cắm lại thẻ, xác thực PIN và đọc thẻ để đối chiếu.</li>
              <li>Rút thẻ hoặc đăng xuất sẽ đóng phiên trên Backend.</li>
            </ul>
          </Panel>
        </div>
      </div>

      {modal === 'pin' && <VerifyPinModal onClose={() => setModal(null)} />}
      {modal === 'change' && <ChangePinModal onClose={() => setModal(null)} />}
      {modal === 'unblock' && <UnblockModal onClose={() => setModal(null)} />}
      {modal === 'profile' && <ProfileModal onClose={() => setModal(null)} />}
      {modal === 'photo' && <PhotoModal onClose={() => setModal(null)} />}
    </>
  );
}

function VerifyPinModal({ onClose }: { onClose: () => void }) {
  const r = useReader();
  const [pin, setPin] = useState('');
  const [err, setErr] = useState<Fail | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!isValidPin(pin) || busy) return;
    setBusy(true); setErr(null);
    const res = await r.verifyPin(pin); // một request; PIN xóa ngay
    setPin(''); setBusy(false);
    if (res.ok) { void r.loadProfile(); onClose(); } else setErr(res);
  };
  const blocked = err?.code === 'CARD_PIN_BLOCKED';
  return (
    <Modal title="Xác thực PIN của thẻ" onClose={onClose} width={400} footer={<>
      <Button onClick={onClose}>{blocked ? 'Đóng' : 'Hủy'}</Button>
      {!blocked && <Button variant="primary" busy={busy} disabled={!isValidPin(pin)} onClick={submit}>Xác thực</Button>}
    </>}>
      <form onSubmit={submit}>
        {!blocked && <SecretField label="PIN (4–6 chữ số)" value={pin} onChange={setPin} max={6} autoFocus />}
        {err && <Note tone="red">{err.message}{err.triesLeft !== undefined && err.code === 'CARD_PIN_INCORRECT' ? ` Còn ${err.triesLeft} lần thử.` : ''}</Note>}
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}

function ChangePinModal({ onClose }: { onClose: () => void }) {
  const r = useReader();
  const toast = useToast();
  const [o, setO] = useState(''); const [n, setN] = useState(''); const [n2, setN2] = useState('');
  const [err, setErr] = useState<Fail | null>(null); const [busy, setBusy] = useState(false);
  const bad = !isValidPin(o) || !isValidPin(n) || n !== n2 || o === n;
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (bad || busy) return;
    setBusy(true); setErr(null);
    const res = await r.changePin(o, n);
    setO(''); setN(''); setN2(''); setBusy(false);
    if (res.ok) { toast('Đã đổi PIN.'); onClose(); } else setErr(res);
  };
  return (
    <Modal title="Đổi PIN của thẻ" onClose={onClose} width={420} dismissible={!busy} footer={<><Button onClick={onClose} disabled={busy}>Hủy</Button><Button variant="primary" busy={busy} disabled={bad} onClick={submit}>Đổi PIN</Button></>}>
      <form onSubmit={submit}>
        <SecretField label="PIN hiện tại" value={o} onChange={setO} max={6} autoFocus />
        <SecretField label="PIN mới" value={n} onChange={setN} max={6} error={n && o === n ? 'PIN mới phải khác PIN hiện tại.' : undefined} />
        <SecretField label="Nhập lại PIN mới" value={n2} onChange={setN2} max={6} error={n2 && n !== n2 ? 'Hai PIN không khớp.' : undefined} />
        <FailNote error={err} /><button type="submit" hidden />
      </form>
    </Modal>
  );
}

function UnblockModal({ onClose }: { onClose: () => void }) {
  const r = useReader();
  const toast = useToast();
  // Chỉ hiện ô PUK khi Backend báo đây là thẻ cũ (phát hành trước khi có PUK dẫn xuất).
  const [needPuk, setNeedPuk] = useState(false);
  const [puk, setPuk] = useState(''); const [n, setN] = useState(''); const [n2, setN2] = useState('');
  const [err, setErr] = useState<Fail | null>(null); const [busy, setBusy] = useState(false);
  const bad = (needPuk && !isValidPuk(puk)) || !isValidPin(n) || n !== n2;
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (bad || busy) return;
    setBusy(true); setErr(null);
    const res = await r.unblock(n, needPuk ? puk : undefined);
    setBusy(false);
    // Chưa có lệnh nào gửi lên thẻ: giữ PIN mới vừa nhập, chỉ hỏi thêm PUK.
    if (!res.ok && res.code === 'CARD_PUK_REQUIRED') { setNeedPuk(true); return; }
    setPuk(''); setN(''); setN2('');
    if (res.ok) { toast('Đã mở khóa PIN.'); onClose(); } else setErr(res);
  };
  return (
    <Modal title="Mở khóa PIN" onClose={onClose} width={420} dismissible={!busy} footer={<><Button onClick={onClose} disabled={busy}>Hủy</Button><Button variant="primary" busy={busy} disabled={bad} onClick={submit}>Mở khóa</Button></>}>
      <form onSubmit={submit}>
        <Note tone="amber" title="Kiểm tra người cầm thẻ">Đối chiếu sinh viên với ảnh hoặc giấy tờ trước khi mở khóa, rồi để sinh viên tự nhập PIN mới.</Note>
        {needPuk && <Note tone="red" title="Thẻ cũ: cần PUK đã ghi lại">Thẻ này phát hành trước khi có PUK dẫn xuất. Nhập sai PUK 5 lần thẻ sẽ bị hủy vĩnh viễn. PUK còn lại: {r.chip?.pukTriesLeft ?? '?'}/5.</Note>}
        {needPuk && <SecretField label="PUK (8 chữ số)" value={puk} onChange={setPuk} max={8} autoFocus />}
        <SecretField label="PIN mới" value={n} onChange={setN} max={6} autoFocus={!needPuk} />
        <SecretField label="Nhập lại PIN mới" value={n2} onChange={setN2} max={6} error={n2 && n !== n2 ? 'Hai PIN không khớp.' : undefined} />
        <FailNote error={err} /><button type="submit" hidden />
      </form>
    </Modal>
  );
}

function ProfileModal({ onClose }: { onClose: () => void }) {
  const r = useReader();
  const toast = useToast();
  const p = r.profile;
  const [name, setName] = useState(p?.fullName ?? '');
  const [dob, setDob] = useState(p?.birthDate ? F.isoDate(p.birthDate) : '');
  const [dept, setDept] = useState(p?.classDepartment ?? '');
  const [err, setErr] = useState<Fail | null>(null); const [busy, setBusy] = useState(false);
  const [local, setLocal] = useState<string | null>(null);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const nb = new TextEncoder().encode(name.trim()).length;
    if (name.trim().length < 2) return setLocal('Nhập họ tên.');
    if (nb > 48) return setLocal('Họ tên tối đa 48 byte UTF-8 trên chip.');
    if (new TextEncoder().encode(dept.trim()).length > 32) return setLocal('Lớp/khoa tối đa 32 byte trên chip.');
    let iso: string | null = null;
    if (dob.trim()) { iso = F.parseVnDate(dob); if (!iso) return setLocal('Ngày sinh dạng dd/MM/yyyy.'); }
    setLocal(null); setBusy(true); setErr(null);
    const res = await r.updateProfile({ fullName: name.trim(), dateOfBirth: iso, classDepartment: dept.trim() || null });
    setBusy(false);
    if (res.ok) { toast('Đã ghi hồ sơ lên thẻ.'); onClose(); } else setErr(res);
  };
  return (
    <Modal title="Sửa hồ sơ trên thẻ" onClose={onClose} dismissible={!busy} footer={<><Button onClick={onClose} disabled={busy}>Hủy</Button><Button variant="primary" busy={busy} onClick={submit}>Ghi lên thẻ</Button></>}>
      <form onSubmit={submit}>
        <TextField label="Họ tên (≤ 48 byte)" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
        <TextField label="Ngày sinh" value={dob} onChange={(e) => setDob(e.target.value)} placeholder="dd/MM/yyyy" />
        <TextField label="Lớp / khoa (≤ 32 byte)" value={dept} onChange={(e) => setDept(e.target.value)} />
        {local && <Note tone="red">{local}</Note>}
        <FailNote error={err} /><button type="submit" hidden />
      </form>
    </Modal>
  );
}

function PhotoModal({ onClose }: { onClose: () => void }) {
  const r = useReader();
  const toast = useToast();
  const [prepared, setPrepared] = useState<PreparedPhoto | null>(null);
  const [current, setCurrent] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<Fail | null>(null);
  const [busy, setBusy] = useState(false);

  const readCurrent = async () => {
    setErr(null); setMsg(null);
    const res = await r.readPhoto();
    if (res.ok) setCurrent(URL.createObjectURL(new Blob([res.data as unknown as BlobPart], { type: 'image/jpeg' })));
    else if (res.code === 'CARD_PHOTO_NOT_FOUND') setMsg('Chip chưa có ảnh.');
    else setErr(res);
  };
  const choose = async (f: File | undefined) => {
    if (!f) return;
    setMsg(null); setErr(null);
    const p = await preparePhoto(f);
    if (p.ok) setPrepared(p); else { setPrepared(null); setMsg(p.message); }
  };
  const write = async () => {
    if (!prepared) return;
    setBusy(true); setErr(null);
    const res = await r.writePhoto(prepared.bytes); // một request
    setBusy(false);
    if (res.ok) { toast(`Đã ghi ảnh ${F.bytes(prepared.bytes.length)} lên thẻ.`); onClose(); } else setErr(res);
  };
  return (
    <Modal title="Ảnh thẻ" onClose={onClose} width={560} dismissible={!busy} footer={<><Button onClick={onClose} disabled={busy}>Đóng</Button><Button variant="primary" busy={busy} disabled={!prepared} onClick={write}>Ghi ảnh lên thẻ</Button></>}>
      <div className="row" style={{ alignItems: 'flex-start', gap: 20 }}>
        <div><div className="photo-box" style={current ? { backgroundImage: `url(${current})` } : undefined}>{!current && 'Ảnh trên chip'}</div>
          <Button onClick={readCurrent} style={{ marginTop: 8 }}>Đọc ảnh từ thẻ</Button></div>
        <div><div className="photo-box" style={prepared ? { backgroundImage: `url(${prepared.previewUrl})` } : undefined}>{!prepared && 'Ảnh mới'}</div>
          <label className="btn" style={{ marginTop: 8 }}>Chọn ảnh…<input type="file" accept="image/jpeg,image/png" hidden onChange={(e) => void choose(e.target.files?.[0])} /></label></div>
      </div>
      <p className="field-hint" style={{ marginTop: 10 }}>JPG/PNG ≤ 2 MB. Ảnh được cắt 3×4 và nén cho tới khi ≤ 3.072 byte (giới hạn trên chip).{prepared && ` Kết quả: ${prepared.width}×${prepared.height}, ${F.bytes(prepared.bytes.length)}, q=${prepared.quality}.`}</p>
      {msg && <Note tone="amber">{msg}</Note>}
      <FailNote error={err} />
    </Modal>
  );
}

// ======================================================================
// Chế độ Demo
// ======================================================================
function DemoReader() {
  const nav = useNavigate();
  const pin = usePinGate();
  const [picked, setPicked] = useState<SmartCard | null>(null);
  const [inserted, setInserted] = useState<SmartCard | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<Fail | null>(null);
  const [prot, setProt] = useState<CardProtectedData | null>(null);

  const insert = async (c: SmartCard) => {
    setBusy(true); setErr(null); setProt(null);
    await new Promise((r) => setTimeout(r, 450));
    const r = demoBackend.readInsertedCard(c.id);
    setBusy(false);
    if (r.ok) setInserted(r.data); else { setErr(r); setInserted(null); }
  };
  const eject = () => { setInserted(null); setProt(null); setErr(null); setPicked(null); };
  const unlock = async () => {
    if (!inserted) return;
    const t = await pin.ask(inserted.id, 'Xác thực PIN để xem dữ liệu trên thẻ');
    if (!t) return;
    setBusy(true);
    await new Promise((r) => setTimeout(r, 300));
    const r = demoBackend.readProtectedData(inserted.id, t);
    setBusy(false);
    if (r.ok) { setProt(r.data); setInserted(r.data.card); } else setErr(r);
  };

  const c = inserted;
  return (
    <>
      <PageHeader title="Đầu đọc thẻ" subtitle="Đầu đọc ảo (Chế độ Demo): chọn một thẻ mẫu để cắm vào." />
      <div className="grid grid-main">
        <div>
          {!c ? (
            <Panel title="Chọn thẻ để cắm vào đầu đọc">
              <CardPicker value={picked?.id} onPick={setPicked} />
              <div className="row" style={{ marginTop: 12 }}><Button variant="primary" busy={busy} disabled={!picked} onClick={() => picked && void insert(picked)}>Cắm thẻ</Button></div>
              {err && <FailNote error={err} />}
            </Panel>
          ) : (
            <>
              <Panel title="Thẻ trong đầu đọc" actions={<Button variant="danger" onClick={eject}>Rút thẻ</Button>}>
                <SmartCardView card={c} />
              </Panel>
              <Panel title="JAVA CARD · GET_STATUS">
                <KV rows={[['Số thẻ', <span className="mono">{c.cardNo}</span>], ['Trạng thái', <CardPill status={c.status} />], ['PIN còn lại', `${c.pinTriesLeft}/3`], ['PUK còn lại', `${c.pukTriesLeft}/5`]]} />
              </Panel>
              <Panel title="BACKEND · MYSQL">
                <KV rows={[['Họ tên', c.holderName ?? '—'], ['MSSV', c.studentCode ?? '—'], ['Lần đồng bộ', F.dateTime(c.lastSyncAt)]]} />
              </Panel>
              <Panel title="TRÊN THẺ · ĐỌC SAU XÁC THỰC PIN" actions={!prot && c.status === 'ACTIVE' ? <Button variant="primary" busy={busy} onClick={() => void unlock()}>Xác thực PIN</Button> : undefined}>
                {err && <FailNote error={err} />}
                {c.status === 'UNISSUED' && <Note tone="blue" title="Thẻ trắng"><Button variant="primary" onClick={() => nav('/cards/issue?card=' + c.id)}>Phát hành thẻ này</Button></Note>}
                {c.status === 'PIN_BLOCKED' && <Note tone="amber" title="PIN đã bị khóa"><Button variant="primary" onClick={() => nav('/cards/' + c.id)}>Mở khóa bằng PUK</Button></Note>}
                {c.status === 'ACTIVE' && !prot && <Note tone="gray" title="Đang khóa">Cần PIN của chủ thẻ để xem sách đang mượn, số dư và nợ trên chip.</Note>}
                {['EXPIRED', 'REVOKED', 'CANCELLED'].includes(c.status) && <Note tone="red">Thẻ ở trạng thái "{c.status}" — chỉ xem chi tiết hoặc xử lý ở trang thẻ.</Note>}
                {prot && (
                  <>
                    <KV rows={[['Số dư', F.money(prot.card.balance)], ['Nợ phạt', F.money(prot.card.debt)], ['Bộ đếm giao dịch', F.counter(prot.card.counter)], ['Hạn thẻ', F.date(prot.card.expiresAt)]]} />
                    <h3 style={{ margin: '14px 0 8px' }}>Sách đang mượn trên thẻ ({prot.books.length}/5)</h3>
                    {prot.books.length ? <DataTable caption="Sách trên thẻ" rows={prot.books} rowKey={(b) => b.id} columns={[{ key: 'i', header: 'Mã', render: (b) => <span className="mono">{b.id}</span> }, { key: 't', header: 'Sách', render: (b) => b.bookTitle }]} /> : <Empty title="Không mượn sách nào" />}
                  </>
                )}
              </Panel>
            </>
          )}
        </div>
        <div>
          <Panel title="Thao tác nhanh">
            <div className="stack">
              <Button disabled={!c} onClick={() => c && nav('/borrow?card=' + c.id)}>Mượn sách</Button>
              <Button disabled={!c} onClick={() => c && nav('/return?card=' + c.id)}>Trả sách</Button>
              <Button disabled={!c} onClick={() => c && nav('/finance?card=' + c.id)}>Nạp tiền / Thanh toán phạt</Button>
              <Button disabled={!c} onClick={() => c && nav('/cards/' + c.id)}>Chi tiết thẻ</Button>
              {c && c.counter !== c.journalCounter && <Note tone="red" title="Lệch bộ đếm"><Link to="/reconciliation">Mở trung tâm đối soát</Link></Note>}
            </div>
          </Panel>
          <Note tone="gray">Chế độ Demo không dùng thẻ thật và không có APDU. PIN demo của mọi thẻ: <span className="mono">1234</span>.</Note>
        </div>
      </div>
      {pin.dialog}
    </>
  );
}

export { ERR };

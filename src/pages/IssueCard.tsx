import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { unknownText } from '../api/outcome';
import * as api from '../api/real';
import * as F from '../domain/fmt';
import { isValidPin } from '../domain/rules';
import type { Fail, IssuedCard } from '../domain/types';
import { useAsync } from '../state/hooks';
import { useReader, type IssueAttempt } from '../state/reader';
import { CardSlot } from '../ui/CardSlot';
import { AdminFail, Steps } from '../ui/domain';
import { Button, ErrorBox, FailNote, KV, Loading, Note, PageHeader, Panel, SecretField, TextField } from '../ui/kit';

/**
 * Phát hành thẻ. Trạng thái của lần phát hành (khóa chống trùng, mã thao tác, kết quả) nằm ở ReaderProvider
 * nên không mất khi chuyển trang; PIN chỉ nằm ở trang này và bị xóa ngay khi gửi.
 */
export function IssueCard() {
  const sid = Number(useParams().id);
  const rd = useReader();
  const student = useAsync(() => api.getStudent(sid), [sid]);
  const cards = useAsync(() => api.listCards({ studentId: sid, size: 100, sort: 'createdAt,desc' }), [sid, rd.opSeq], true);
  const attempt = rd.issues[sid];

  const error = student.error ?? cards.error;
  if (error) return <><PageHeader title="Phát hành thẻ" back={{ to: '/students', label: 'Danh sách sinh viên' }} /><ErrorBox error={error} onRetry={() => { student.reload(); cards.reload(); }} /></>;
  if (!student.data || !cards.data) return <Loading />;
  const s = student.data;
  const current = cards.data.find((c) => c.managementStatus === 'ACTIVE' && c.issuanceStatus !== 'FAILED');
  const unsettled = cards.data.find((c) => c.settlement?.required && !c.settlement.settledAt);

  return (
    <>
      <PageHeader title="Phát hành thẻ" subtitle={`${s.fullName} · ${s.studentCode}`} back={{ to: `/students/${s.id}`, label: 'Hồ sơ sinh viên' }} />
      {attempt && attempt.state !== 'sending' ? <IssueOutcome a={attempt} />
        : !attempt && current ? (
          <Panel title="Sinh viên đang có thẻ hiện hành" tone="warn">
            <p>{current.issuanceStatus === 'ISSUED' ? 'Muốn cấp lại, hãy thu hồi thẻ đang dùng trước.' : 'Lần phát hành trước chưa có kết quả. Đối soát trước, không phát hành lại.'}</p>
            <div className="row" style={{ marginTop: 12 }}>
              {current.issuanceStatus !== 'ISSUED' && <Link className="btn btn-primary" to="/reconciliation">Mở Đối soát</Link>}
              <Link className="btn" to={`/cards/${current.id}`}>Mở thẻ hiện tại</Link>
            </div>
          </Panel>
        ) : !attempt && unsettled ? (
          <Panel title="Thẻ cũ chưa tất toán" tone="warn">
            <p>Tất toán thẻ cũ xong mới phát hành được thẻ mới.</p>
            <div className="row" style={{ marginTop: 12 }}><Link className="btn btn-primary" to={`/cards/${unsettled.id}`}>Mở thẻ cũ để tất toán</Link></div>
          </Panel>
        ) : <IssueForm student={s} sending={!!attempt} />}
    </>
  );
}

function IssueForm({ student: s, sending }: { student: Parameters<ReturnType<typeof useReader>['issue']>[0]; sending: boolean }) {
  const rd = useReader();
  const [step, setStep] = useState<'form' | 'review'>('form');
  const [expiry, setExpiry] = useState(() => F.todayIso(4));
  const [pin, setPin] = useState(''); const [pin2, setPin2] = useState('');
  const [err, setErr] = useState<Fail | null>(null);

  const blank = rd.chip?.appletState === 'BLANK';
  const expiryErr = !/^\d{4}-\d{2}-\d{2}$/.test(expiry) || expiry <= F.todayIso() ? 'Ngày hết hạn phải sau hôm nay.' : expiry > F.todayIso(10) ? 'Tối đa 10 năm kể từ hôm nay.' : undefined;
  const pinOk = isValidPin(pin) && pin === pin2;
  const ready = !!rd.session && blank && !expiryErr && pinOk;
  const reviewing = sending || step === 'review';

  const send = async () => {
    if (!ready) { setErr({ ok: false, code: 'NOT_READY', message: 'Thẻ trắng, PIN hoặc ngày hết hạn không còn hợp lệ. Quay lại kiểm tra.' }); return; }
    const once = pin;
    setPin(''); setPin2(''); setErr(null);
    const r = await rd.issue(s, once, expiry);
    // Đã gửi thì kết quả nằm ở IssueOutcome. Tới đây còn lỗi nghĩa là yêu cầu chưa được gửi.
    if (!r.ok) { setErr(r); setStep('form'); }
  };

  return (
    <>
      <Steps labels={['Thẻ trắng và PIN', 'Xác nhận', 'Kết quả']} current={reviewing ? 1 : 0} />
      <div className="grid grid-2">
        <div>
          <CardSlot action="none" locked={reviewing} />
          {rd.chip && !blank && <Note tone="red" title="Không phải thẻ trắng">{rd.chip.appletState === 'DESTROYED' ? 'Thẻ này đã bị hủy.' : 'Thẻ này đã phát hành.'} Rút ra và cắm một thẻ trắng.</Note>}
          {rd.chip && blank && <Note tone="green">Đã nhận thẻ trắng, sẵn sàng phát hành.</Note>}
        </div>
        {!reviewing ? (
          <Panel title="Thông tin phát hành">
            <TextField label="Ngày hết hạn" type="date" value={expiry} max={F.todayIso(10)} onChange={(e) => setExpiry(e.target.value)} error={expiryErr} />
            <SecretField label="PIN (sinh viên nhập, 4–6 chữ số)" value={pin} onChange={setPin} max={6} error={pin && !isValidPin(pin) ? 'PIN gồm 4–6 chữ số.' : undefined} />
            <SecretField label="Nhập lại PIN" value={pin2} onChange={setPin2} max={6} error={pin2 && pin !== pin2 ? 'Hai PIN không khớp.' : undefined} />
            <AdminFail error={err} />
            <Button variant="primary" disabled={!ready || rd.busy} onClick={() => { setErr(null); setStep('review'); }}>Tiếp tục</Button>
          </Panel>
        ) : (
          <Panel title="Xác nhận phát hành">
            <KV rows={[
              ['Sinh viên', `${s.fullName} (${s.studentCode})`], ['Ngày sinh', F.isoDate(s.dateOfBirth)], ['Lớp / khoa', s.classDepartment ?? '—'],
              ['Hết hạn', F.isoDate(expiry)], ['PIN', 'Sinh viên đã nhập và khớp hai lần'],
            ]} />
            {sending
              ? <Note tone="blue" title="Đang ghi thẻ">Có thể mất tới 60 giây. Không rút thẻ, không tắt trang.</Note>
              : <Note tone="amber">Không rút thẻ khi đang ghi.</Note>}
            <AdminFail error={err} />
            <div className="row">
              <Button onClick={() => setStep('form')} disabled={sending || rd.busy}>Quay lại sửa</Button>
              <Button variant="primary" busy={sending || rd.busy} onClick={() => void send()}>Phát hành thẻ</Button>
            </div>
          </Panel>
        )}
      </div>
    </>
  );
}

/** Kết quả của lần phát hành: thành công, thất bại chắc chắn, hoặc chưa xác định (không có nút gửi lại). */
function IssueOutcome({ a }: { a: IssueAttempt }) {
  const rd = useReader();
  const nav = useNavigate();
  return (
    <>
      <Steps labels={['Thẻ trắng và PIN', 'Xác nhận', 'Kết quả']} current={2} />
      {a.state === 'done' && a.result && (
        <Panel title="Phát hành thành công">
          {a.result.cardAuth === 'NOT_ENROLLED'
            ? <Note tone="amber" title="Còn một bước: ghi danh khóa">Thẻ đã phát hành nhưng Backend chưa lưu được khóa công khai, nên thẻ chưa giao dịch được. Cắm lại thẻ rồi bấm "Ghi danh lại khóa".</Note>
            : <Note tone="green" title="Thẻ đã sẵn sàng">Giao thẻ cho sinh viên. Cắm lại thẻ nếu muốn giao dịch ngay.</Note>}
          <KV rows={[
            ['Mã trên thẻ', <span className="mono">{a.result.cardUid}</span>], ['Hết hạn', F.isoDate(a.result.expiresOn)],
            ['Phát hành lúc', F.isoDateTime(a.result.issuedAt)], ['Mã thao tác', `#${a.result.operationId}`],
          ]} />
          {a.result.cardAuth === 'NOT_ENROLLED' && <div style={{ marginTop: 14 }}><CardSlot action="none" /><EnrollButton operationId={a.result.operationId} /></div>}
          <div className="row" style={{ marginTop: 14 }}>
            <Button variant="primary" onClick={() => { rd.clearIssue(a.studentId); nav(`/cards/${a.result!.cardId}`); }}>Mở chi tiết thẻ</Button>
            <Button onClick={() => { rd.clearIssue(a.studentId); nav(`/students/${a.studentId}`); }}>Về hồ sơ sinh viên</Button>
          </div>
        </Panel>
      )}
      {a.state === 'failed' && (
        <Panel title="Phát hành không thành công" tone="danger">
          <AdminFail error={a.error ?? { ok: false, code: 'CARD_OPERATION_FAILED', message: 'Thẻ chắc chắn chưa được ghi.' }} />
          <div className="row">
            <Button variant="primary" onClick={() => rd.clearIssue(a.studentId)}>Bắt đầu lần phát hành mới</Button>
            <Button onClick={() => nav(`/students/${a.studentId}`)}>Về hồ sơ sinh viên</Button>
          </div>
        </Panel>
      )}
      {a.state === 'unknown' && <IssueUnknown a={a} />}
    </>
  );
}

export function IssueUnknown({ a }: { a: IssueAttempt }) {
  const rd = useReader();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<Fail | null>(null);
  const [asked, setAsked] = useState(false);
  const lookup = async () => {
    setBusy(true); setErr(null);
    const r = await rd.lookupIssue(a.studentId);
    setBusy(false); setAsked(true);
    if (!r.ok) setErr(r);
  };
  const reconcile = async () => {
    setErr(null);
    const r = await rd.reconcileIssue(a.operationId!);
    if (!r.ok) setErr(r);
  };
  return (
    <Panel title="Chưa xác định kết quả phát hành" tone="danger">
      <Note tone="red" title="Không phát hành lại">{a.error ? unknownText(a.error) : 'Chưa biết thẻ đã được ghi hay chưa.'} Giữ riêng thẻ này và đối soát để biết kết quả thật.</Note>
      <KV rows={[['Mã thao tác', a.operationId ? `#${a.operationId}` : 'Chưa nhận được'], ['Gửi lúc', F.dateTime(a.sentAt)]]} />
      {a.operationId === null ? (
        <>
          <p style={{ margin: '12px 0' }}>Hỏi Backend xem lần phát hành này đã được ghi nhận chưa.</p>
          {asked && !err && <Note tone="amber">Backend chưa có kết quả cho lần này. Đợi khoảng 90 giây kể từ lúc gửi rồi kiểm tra lại.</Note>}
          <Button variant="primary" busy={busy} onClick={() => void lookup()}>Kiểm tra với Backend</Button>
        </>
      ) : (
        <div style={{ marginTop: 14 }}>
          <p style={{ marginBottom: 10 }}>Cắm lại <strong>đúng thẻ vừa phát hành</strong> rồi bấm Đối soát. Đối soát chỉ đọc thẻ, không cần PIN.</p>
          <CardSlot action="none" />
          <Button variant="primary" busy={rd.busy && !!rd.session} disabled={!rd.session || rd.busy} onClick={() => void reconcile()}>Đối soát</Button>
        </div>
      )}
      <FailNote error={err} />
      <p style={{ marginTop: 12 }}><Link to="/reconciliation">Xem tất cả việc cần đối soát</Link></p>
    </Panel>
  );
}

/** Ghi danh lại khóa công khai: gọi lại đối soát của thao tác phát hành. Cần thẻ trong đầu đọc. */
export function EnrollButton({ operationId, onDone }: { operationId: number; onDone?: (r: IssuedCard) => void }) {
  const rd = useReader();
  const [err, setErr] = useState<Fail | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <>
      <Button variant="primary" disabled={!rd.session || rd.busy} onClick={async () => {
        setErr(null); setMsg(null);
        const r = await rd.reconcileIssue(operationId);
        if (!r.ok) setErr(r);
        else { setMsg(r.data.cardAuth === 'VERIFIED' ? 'Đã ghi danh khóa. Cắm lại thẻ để giao dịch.' : 'Vẫn chưa ghi danh được khóa. Cắm lại thẻ rồi thử lại; nếu vẫn lỗi, thu hồi và cấp lại thẻ.'); onDone?.(r.data); }
      }}>Ghi danh lại khóa</Button>
      <FailNote error={err} />
      {msg && <Note tone="blue">{msg}</Note>}
    </>
  );
}

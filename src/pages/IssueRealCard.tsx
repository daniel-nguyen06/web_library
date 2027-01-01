import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import * as api from '../api/real';
import { numberDetail } from '../api/http';
import * as F from '../domain/fmt';
import { isValidPin } from '../domain/rules';
import type { Fail, IssuedCard, Student } from '../domain/types';
import { generatePuk, uuid, useAsync } from '../state/hooks';
import { useReader } from '../state/reader';
import { Button, ErrorBox, FailNote, KV, Loading, Note, PageHeader, Panel, Pill, SecretField, TextField, useToast } from '../ui/kit';
import { Steps } from '../ui/domain';

type Phase = 'form' | 'review' | 'sending' | 'done' | 'retry' | 'unknown' | 'reconciling' | 'failed';

const defaultExpiry = () => {
  const d = new Date(); d.setFullYear(d.getFullYear() + 4);
  return d.toISOString().slice(0, 10);
};

/**
 * Phát hành thẻ cho sinh viên qua Backend thật (M2 v1.0).
 * - idempotencyKey sinh một lần cho mỗi lần phát hành; RETRY_SAME dùng lại cùng key + cùng PIN/PUK.
 * - PUK 8 số sinh ở client, hiện MỘT lần, phải xác nhận đã ghi lại trước khi gửi.
 * - Kết quả UNKNOWN: KHÔNG phát hành lại; đối soát bằng phiên thẻ mới.
 */
export function IssueRealCard() {
  const { id } = useParams();
  const sid = Number(id);
  const nav = useNavigate();
  const toast = useToast();
  const rd = useReader();
  const student = useAsync<Student>(() => api.getStudent(sid), [sid]);

  const [phase, setPhase] = useState<Phase>('form');
  const [expiry, setExpiry] = useState(defaultExpiry);
  const [pin, setPin] = useState(''); const [pin2, setPin2] = useState('');
  const [puk, setPuk] = useState(() => generatePuk());
  const [saved, setSaved] = useState(false);
  const [showPuk, setShowPuk] = useState(true);
  const [result, setResult] = useState<IssuedCard | null>(null);
  const [err, setErr] = useState<Fail | null>(null);
  const [opId, setOpId] = useState<number | null>(null);
  const key = useRef(uuid());

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (!rd.readers) void rd.loadReaders(); }, []);

  const blank = rd.chip?.appletState === 'BLANK';
  const today = new Date().toISOString().slice(0, 10);
  const expiryOk = /^\d{4}-\d{2}-\d{2}$/.test(expiry) && expiry > today;
  const pinErr = pin && !isValidPin(pin) ? 'PIN gồm 4–6 chữ số.' : undefined;
  const pin2Err = pin2 && pin !== pin2 ? 'Hai PIN không khớp.' : undefined;
  const formOk = !!rd.session && blank && expiryOk && isValidPin(pin) && pin === pin2;

  const send = async () => {
    if (!rd.session) return;
    setPhase('sending'); setErr(null);
    const res = await api.issueCard({ idempotencyKey: key.current, sessionId: rd.session.sessionId, studentId: sid, pin, puk, expiresOn: expiry });
    if (res.ok) {
      setResult(res.data);
      const st = res.data.operationStatus;
      setOpId(res.data.operationId);
      if (st === 'SUCCEEDED' || st === 'SUCCESS') { setPhase('done'); setPin(''); setPin2(''); setPuk(''); }
      else if (st === 'UNKNOWN' || st === 'RECONCILING' || st === 'UNVERIFIED') setPhase('unknown');
      else if (st === 'RETRY_SAME') setPhase('retry');
      else setPhase('failed');
      return;
    }
    setErr(res);
    const op = numberDetail(res.details, 'operationId');
    if (op !== undefined) setOpId(op);
    if (/UNKNOWN|TIMEOUT|COMMUNICATION/.test(res.code)) setPhase('unknown');
    else if (res.code === 'CARD_ISSUE_RETRY_SAME' || res.details?.retrySame === true) setPhase('retry');
    else setPhase('failed');
  };

  const reconcile = async () => {
    // Cần phiên thẻ MỚI, cắm lại đúng thẻ vừa phát hành.
    if (opId === null) return toast('Chưa có mã thao tác để đối soát. Xem trang sinh viên rồi kiểm tra thẻ.', 'error');
    if (!rd.session) return toast('Hãy cắm lại thẻ để mở phiên mới trước khi đối soát.', 'error');
    setPhase('reconciling');
    const res = await api.reconcileIssue(opId, rd.session.sessionId);
    if (res.ok) {
      setResult(res.data); setErr(null);
      if (res.data.operationStatus === 'SUCCEEDED') { setPhase('done'); setPin(''); setPin2(''); setPuk(''); }
      else setPhase('unknown');
    } else { setErr(res); setPhase('unknown'); }
  };

  if (student.loading) return <Loading />;
  if (!student.data) return <ErrorBox error={student.error ?? ({ ok: false, code: 'UNKNOWN', message: 'Không tải được hồ sơ.' } as Fail)} onRetry={student.reload} />;
  const s = student.data;
  const stepIdx = phase === 'form' ? 0 : phase === 'review' || phase === 'sending' ? 1 : 2;

  return (
    <>
      <PageHeader title="Phát hành thẻ" subtitle={`${s.fullName} · ${s.studentCode}`} back={{ to: `/students/${s.id}`, label: 'Hồ sơ sinh viên' }} />
      <Steps labels={['Thẻ & thông tin', 'Xác nhận', 'Kết quả']} current={stepIdx} />

      {(phase === 'form' || phase === 'review' || phase === 'sending') && (
        <div className="grid grid-main">
          <div>
            <Panel title="1 · Thẻ trắng trong đầu đọc ảo" actions={<Link to="/reader">Mở trang đầu đọc</Link>}>
              {rd.readersError ? <ErrorBox error={rd.readersError} onRetry={() => void rd.loadReaders()} /> : !rd.readers && <Loading />}
              {rd.readers && (
                <div className="stack">
                  {rd.readers.map((d) => (
                    <label key={d.name} className="check">
                      <input type="radio" name="r" checked={rd.selected === d.name} disabled={!!rd.session || rd.busy || phase !== 'form'} onChange={() => rd.select(d.name)} />
                      <span><strong>{d.name}</strong> {d.cardPresent ? <Pill tone="green">Có thẻ</Pill> : <Pill>Chưa có thẻ</Pill>}</span>
                    </label>
                  ))}
                </div>
              )}
              <div className="row" style={{ marginTop: 10 }}>
                {!rd.session
                  ? <Button variant="primary" busy={rd.phase === 'connecting'} disabled={!rd.selected || rd.busy} onClick={async () => { const r = await rd.insert(); if (!r.ok) toast(r.message, 'error'); }}>Cắm thẻ / mở phiên</Button>
                  : <Button onClick={() => void rd.eject()} disabled={rd.busy || phase !== 'form'}>Rút thẻ</Button>}
              </div>
              {rd.chip && !blank && <Note tone="red" title="Không phải thẻ trắng">Thẻ trong đầu đọc ở trạng thái <strong>{rd.chip.appletState}</strong>. Chỉ thẻ BLANK mới phát hành được; hãy đổi thẻ.</Note>}
              {rd.chip && blank && <Note tone="green">Thẻ trắng, UID <span className="mono">{rd.chip.cardUid}</span>.</Note>}
              {rd.error && <FailNote error={rd.error} />}
            </Panel>

            <Panel title="2 · Thông tin phát hành">
              <TextField label="Ngày hết hạn" type="date" value={expiry} min={today} onChange={(e) => setExpiry(e.target.value)}
                disabled={phase !== 'form'} error={!expiryOk ? 'Ngày hết hạn phải sau hôm nay.' : undefined} />
              <SecretField label="PIN ban đầu (4–6 chữ số)" value={pin} onChange={setPin} max={6} error={pinErr} />
              <SecretField label="Nhập lại PIN" value={pin2} onChange={setPin2} max={6} error={pin2Err} />
              <div className="note note-amber" role="group" aria-label="Mã PUK">
                <strong>Mã PUK (chỉ hiện một lần)</strong>
                <div className="row" style={{ marginTop: 6 }}>
                  <span className="mono" style={{ fontSize: 22, letterSpacing: 3 }}>{showPuk ? puk : '••••••••'}</span>
                  <Button onClick={() => setShowPuk((v) => !v)}>{showPuk ? 'Ẩn' : 'Hiện'}</Button>
                  <Button onClick={() => { setPuk(generatePuk()); setSaved(false); }} disabled={phase !== 'form'}>Sinh lại</Button>
                </div>
                <p style={{ margin: '8px 0' }}>PUK dùng để mở khóa PIN và gia hạn thẻ. Sau khi phát hành sẽ không xem lại được; Backend và web không lưu PUK. Hãy giao PUK cho chủ thẻ / ghi vào phong bì niêm phong.</p>
                <label className="check"><input type="checkbox" checked={saved} onChange={(e) => setSaved(e.target.checked)} /> <span>Tôi đã ghi lại mã PUK này</span></label>
              </div>
              <div className="row" style={{ marginTop: 12 }}>
                <Button variant="primary" disabled={!formOk || !saved || phase !== 'form'} onClick={() => setPhase('review')}>Tiếp tục</Button>
              </div>
            </Panel>
          </div>
          <div>
            {phase !== 'form' && (
              <Panel title="3 · Xác nhận phát hành">
                <KV rows={[
                  ['Sinh viên', `${s.fullName} (${s.studentCode})`],
                  ['Card UID', <span className="mono">{rd.chip?.cardUid ?? '—'}</span>],
                  ['Hết hạn', F.isoDate(expiry)], ['Đầu đọc', rd.session?.readerName ?? '—'],
                ]} />
                <Note tone="amber">Thao tác ghi lên thẻ. Nếu mất phản hồi, web sẽ <strong>không</strong> tự gửi lại; bạn đối soát bằng cách cắm lại thẻ.</Note>
                <div className="row">
                  <Button onClick={() => setPhase('form')} disabled={phase === 'sending'}>Quay lại</Button>
                  <Button variant="primary" busy={phase === 'sending'} onClick={() => void send()}>Phát hành thẻ</Button>
                </div>
              </Panel>
            )}
            <Note tone="gray">PIN và PUK chỉ nằm trong bộ nhớ trang này, không ghi nhật ký, không lưu trình duyệt.</Note>
          </div>
        </div>
      )}

      {phase === 'done' && result && (
        <Panel title="Phát hành thành công" tone={undefined}>
          <Note tone="green" title="Thẻ đã sẵn sàng">{result.replayed ? 'Kết quả được phát lại từ lần phát hành trước (cùng idempotencyKey).' : 'Thẻ đã được ghi và Backend đã xác minh.'}</Note>
          <KV rows={[
            ['Mã thẻ', String(result.cardId)], ['Card UID', <span className="mono">{result.cardUid}</span>],
            ['Trạng thái', result.issuanceStatus], ['Hết hạn', F.isoDate(result.expiresOn)],
            ['Mã thao tác', String(result.operationId)],
          ]} />
          <div className="row" style={{ marginTop: 12 }}>
            <Button variant="primary" onClick={() => nav(`/students/${s.id}`)}>Về hồ sơ sinh viên</Button>
            <Button onClick={() => void rd.eject()}>Rút thẻ</Button>
          </div>
        </Panel>
      )}

      {phase === 'retry' && (
        <Panel title="Chưa phát hành xong — có thể gửi lại" tone="warn">
          <Note tone="amber" title="RETRY_SAME">Backend xác định có thể thử lại <strong>cùng thao tác</strong> (cùng khóa, cùng PIN/PUK). Không đổi thông tin.</Note>
          <FailNote error={err} />
          <div className="row">
            <Button variant="primary" onClick={() => void send()}>Gửi lại cùng thao tác</Button>
            <Button onClick={() => nav(`/students/${s.id}`)}>Để sau</Button>
          </div>
        </Panel>
      )}

      {(phase === 'unknown' || phase === 'reconciling') && (
        <Panel title="Kết quả chưa xác định (UNKNOWN)" tone="danger">
          <Note tone="red" title="Không phát hành lại">Chưa biết thẻ đã được ghi hay chưa. Phát hành lại có thể tạo thẻ trùng hoặc ghi đè. Cắm lại đúng thẻ này để Backend đối soát.</Note>
          <FailNote error={err} />
          {result && <KV rows={[['Mã thao tác', String(result.operationId)], ['Trạng thái', result.operationStatus]]} />}
          {opId !== null && <p className="mono">Mã thao tác: {opId}</p>}
          <div className="row">
            {!rd.session
              ? <Button variant="primary" busy={rd.phase === 'connecting'} onClick={async () => { const r = await rd.insert(); if (!r.ok) toast(r.message, 'error'); }}>Cắm lại thẻ (phiên mới)</Button>
              : <Button variant="primary" busy={phase === 'reconciling'} onClick={() => void reconcile()}>Đối soát</Button>}
          </div>
        </Panel>
      )}

      {phase === 'failed' && (
        <Panel title="Phát hành không thành công" tone="danger">
          <FailNote error={err} />
          {result && <KV rows={[['Trạng thái', result.operationStatus], ['Mã thao tác', String(result.operationId)]]} />}
          <div className="row">
            <Button onClick={() => { key.current = uuid(); setPhase('form'); setErr(null); }}>Làm lại với khóa mới</Button>
            <Button onClick={() => nav(`/students/${s.id}`)}>Về hồ sơ</Button>
          </div>
        </Panel>
      )}
    </>
  );
}

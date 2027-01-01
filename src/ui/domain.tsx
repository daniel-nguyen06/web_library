import type { ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { unknownText } from '../api/outcome';
import type { CardLock } from '../domain/cardLock';
import * as F from '../domain/fmt';
import {
  COPY_STATUS_LABEL, opLabel,
  type CardInfo, type CopyStatus, type Fail, type Loan, type Transaction,
} from '../domain/types';
import { DataTable, FailNote, Note, Panel, Pill, type Tone } from './kit';

// ---------------- Nhãn trạng thái ----------------
export const APPLET: Record<string, { label: string; tone: Tone }> = {
  BLANK: { label: 'Thẻ trắng', tone: 'gray' },
  ACTIVE: { label: 'Hoạt động', tone: 'green' },
  PIN_BLOCKED: { label: 'Khóa PIN', tone: 'amber' },
  DESTROYED: { label: 'Đã bị hủy', tone: 'red' },
};
export const AppletPill = ({ state }: { state: string }) => {
  const a = APPLET[state] ?? { label: state, tone: 'gray' as const };
  return <Pill tone={a.tone}>{a.label}</Pill>;
};

export function cardStatus(c: CardInfo): { label: string; tone: Tone } {
  if (c.managementStatus !== 'ACTIVE') return { label: 'Đã thu hồi', tone: 'red' };
  if (c.issuanceStatus === 'FAILED') return { label: 'Phát hành lỗi', tone: 'gray' };
  if (c.issuanceStatus !== 'ISSUED') return { label: 'Phát hành chưa xác định', tone: 'amber' };
  if (c.expiresOn && c.expiresOn < F.todayIso()) return { label: 'Hết hạn', tone: 'amber' };
  return { label: 'Hoạt động', tone: 'green' };
}
export const CardPill = ({ card }: { card: CardInfo }) => { const s = cardStatus(card); return <Pill tone={s.tone}>{s.label}</Pill>; };

export const CopyPill = ({ status }: { status: CopyStatus }) => (
  <Pill tone={status === 'AVAILABLE' ? 'green' : status === 'LOST' ? 'red' : status === 'DAMAGED' ? 'amber' : 'blue'}>{COPY_STATUS_LABEL[status] ?? status}</Pill>
);
export const LoanPill = ({ loan }: { loan: Loan }) => (
  loan.status === 'RETURNED' ? <Pill>Đã trả</Pill>
    : <Pill tone={loan.status === 'OVERDUE' ? 'red' : 'green'}>{loan.status === 'OVERDUE' ? `Quá hạn ${loan.lateDays} ngày` : F.dueText(loan.dueAt)}</Pill>
);
const OP_STATUS: Record<string, { label: string; tone: Tone }> = {
  PREPARED: { label: 'Đang chuẩn bị', tone: 'amber' }, IN_FLIGHT: { label: 'Đang xử lý', tone: 'amber' }, SUCCEEDED: { label: 'Thành công', tone: 'green' },
  FAILED: { label: 'Thất bại, chưa ghi', tone: 'gray' }, UNKNOWN: { label: 'Chưa xác định', tone: 'red' }, RECONCILED: { label: 'Đã ghi (qua đối soát)', tone: 'green' },
};
export const OpPill = ({ status }: { status: string }) => {
  const s = OP_STATUS[status] ?? { label: status, tone: 'gray' as const };
  return <Pill tone={s.tone}>{s.label}</Pill>;
};

/** Phân biệt dữ liệu đồng bộ trong MySQL với dữ liệu đọc trực tiếp từ chip. */
export function SyncedAt({ at }: { at?: string | null }) {
  return <p className="field-hint">{at ? `Cập nhật lúc ${F.isoDateTime(at)}` : 'Chưa có lần đồng bộ nào từ thẻ'}</p>;
}

// ---------------- Kết quả ----------------

/** Lỗi chắc chắn kèm đường dẫn tới nơi xử lý (chỉ dùng ở cổng thủ thư). */
export function AdminFail({ error }: { error: Fail | null | undefined }) {
  if (!error) return null;
  const cardId = typeof error.details?.cardId === 'number' ? error.details.cardId : null;
  const next = error.code === 'CARD_RECONCILE_REQUIRED' || error.code === 'COPY_NOT_ON_CARD' ? { to: '/reconciliation', label: 'Mở Đối soát' }
    : error.code === 'CARD_PIN_BLOCKED' ? { to: '/reader', label: 'Mở khóa tại Đầu đọc thẻ' }
      : error.code === 'CARD_SETTLEMENT_REQUIRED' && cardId ? { to: `/cards/${cardId}`, label: 'Mở thẻ cũ để tất toán' } : null;
  return <FailNote error={error}>{next && <div style={{ marginTop: 6 }}><Link to={next.to}>{next.label}</Link></div>}</FailNote>;
}

/** Kết quả CHƯA XÁC ĐỊNH của lệnh ghi thẻ: không có nút gửi lại, chỉ dẫn tới Đối soát. */
export function UnknownPanel({ what, error }: { what: string; error: Fail }) {
  return (
    <Panel title="Chưa xác định kết quả" tone="danger">
      <Note tone="red" title={`Không ${what} lại`}>
        {unknownText(error)} Thẻ có thể đã được ghi. Giữ thẻ lại và đối soát để biết kết quả thật.
      </Note>
      <Link className="btn btn-primary" to="/reconciliation">Chuyển tới Đối soát</Link>
    </Panel>
  );
}

export function LockNote({ lock }: { lock: CardLock | null }) {
  if (!lock) return null;
  return (
    <Note tone="red" title={lock.title}>
      {lock.reason}
      {lock.next && <div style={{ marginTop: 6 }}><Link to={lock.next.to}>{lock.next.label}</Link></div>}
    </Note>
  );
}

// ---------------- Giao dịch, khoản mượn ----------------

export function Receipt({ rows, title }: { rows: [string, string][]; title: string }) {
  return (
    <div className="receipt" role="group" aria-label={title}>
      <h3 style={{ marginBottom: 10 }}>{title}</h3>
      <dl>{rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
    </div>
  );
}

export const amountText = (t: Transaction): string => (t.amountVnd ? F.money(t.amountVnd) : '—');

export function TxReceipt({ tx, extra = [] }: { tx: Transaction; extra?: [string, string][] }) {
  const amountLabel = tx.type === 'RETURN' ? 'Phạt trả trễ' : 'Số tiền';
  return (
    <>
      <Receipt title={`Biên nhận: ${opLabel(tx.type)}`} rows={[
        ['Mã giao dịch', `#${tx.id}`], ['Thời gian', F.isoDateTime(tx.transactedAt)], ['Sinh viên', `${tx.studentName} (${tx.studentCode})`], ['Thẻ', tx.cardUid],
        ...(tx.bookTitle ? [['Sách', tx.bookTitle] as [string, string]] : []), ...(tx.copyCode ? [['Mã bản sách', tx.copyCode] as [string, string]] : []),
        ...extra,
        ...(tx.amountVnd ? [[amountLabel, F.money(tx.amountVnd)] as [string, string]] : []),
        ['Số dư sau giao dịch', F.money(tx.balanceAfterVnd)], ['Nợ sau giao dịch', F.money(tx.debtAfterVnd)],
        ...(tx.actorUsername ? [['Người thực hiện', tx.actorUsername] as [string, string]] : []),
      ]} />
      {tx.rebuilt && <Note tone="blue">Biên nhận gốc đã mất; bản này được dựng lại khi đối soát.</Note>}
      {tx.reconciliationStatus !== 'MATCHED' && <Note tone="amber" title="Bộ đếm giao dịch bị lệch">Giao dịch đã thành công nhưng hệ thống đã tạo cảnh báo đối soát cho thẻ này.</Note>}
    </>
  );
}

export function TxTable({ rows, showStudent = true }: { rows: Transaction[]; showStudent?: boolean }) {
  const nav = useNavigate();
  return (
    <DataTable caption="Giao dịch" rows={rows} rowKey={(t) => String(t.id)} onRowClick={(t) => nav(`/transactions/${t.id}`)} columns={[
      { key: 'time', header: 'Thời gian', render: (t) => F.isoDateTime(t.transactedAt) },
      { key: 'type', header: 'Loại', render: (t) => <>{opLabel(t.type)}{t.reconciliationStatus !== 'MATCHED' && <> <Pill tone="amber">Lệch bộ đếm</Pill></>}</> },
      ...(showStudent ? [{ key: 'who', header: 'Sinh viên', render: (t: Transaction): ReactNode => <>{t.studentName}<br /><small className="muted">{t.studentCode}</small></> }] : []),
      { key: 'book', header: 'Sách', render: (t) => t.bookTitle ?? '—' },
      { key: 'amt', header: 'Số tiền', align: 'right', render: amountText },
      { key: 'bal', header: 'Số dư sau', align: 'right', render: (t) => F.money(t.balanceAfterVnd) },
    ]} />
  );
}

export function LoanTable({ rows, showStudent = true }: { rows: Loan[]; showStudent?: boolean }) {
  const nav = useNavigate();
  return (
    <DataTable caption="Khoản mượn" rows={rows} rowKey={(l) => String(l.id)} onRowClick={(l) => nav(`/loans/${l.id}`)} columns={[
      { key: 't', header: 'Sách', render: (l) => <><strong>{l.bookTitle}</strong><br /><small className="mono muted">{l.copyCode}</small></> },
      ...(showStudent ? [{ key: 'r', header: 'Người mượn', render: (l: Loan): ReactNode => <>{l.studentName}<br /><small className="muted">{l.studentCode}</small></> }] : []),
      { key: 'b', header: 'Ngày mượn', render: (l) => F.isoDate(l.borrowedAt) },
      { key: 'd', header: 'Hạn trả', render: (l) => F.isoDate(l.dueAt) },
      { key: 's', header: 'Tình trạng', render: (l) => <>{<LoanPill loan={l} />}{l.cardRevoked && l.status !== 'RETURNED' && <> <Pill tone="amber">Thẻ đã thu hồi</Pill></>}</> },
      { key: 'f', header: 'Phạt', align: 'right', render: (l) => fineText(l) },
    ]} />
  );
}
export const fineText = (l: Loan): string =>
  (l.status === 'RETURNED' ? (l.fineVnd ? F.money(l.fineVnd) : '—') : l.estimatedFineVnd ? `${F.money(l.estimatedFineVnd)} (tạm tính)` : '—');

// ---------------- Hình ảnh ----------------
const COVERS = ['#1b3254', '#2f5f9e', '#14603a', '#8a5a00', '#7d1b15', '#4b5563'];
export function BookCover({ title, large }: { title: string; large?: boolean }) {
  const n = [...title].reduce((a, c) => a + c.charCodeAt(0), 0);
  return (
    <span className={`cover ${large ? 'cover-lg' : ''}`} style={{ background: COVERS[n % COVERS.length], color: '#fff' }} aria-hidden="true">
      {title.trim().slice(0, 1).toUpperCase()}
    </span>
  );
}

export function SmartCardView({ uid, holder, code, expiresOn, off }: { uid: string; holder?: string | null; code?: string | null; expiresOn?: string | null; off?: boolean }) {
  return (
    <div className={`smartcard ${off ? 'is-off' : ''}`}>
      <div className="row-between"><span className="chip-icon" aria-hidden="true" /><span style={{ fontSize: '0.75rem', opacity: 0.85 }}>SMART LIBRARY</span></div>
      <div>
        <div className="no">{uid}</div>
        <div style={{ marginTop: 6, fontWeight: 600 }}>{holder ?? '—'}</div>
      </div>
      <div className="meta"><span>{code ?? ''}</span><span>{`Hạn ${F.isoDate(expiresOn)}`}</span></div>
    </div>
  );
}

/** Các bước của wizard. */
export function Steps({ labels, current }: { labels: string[]; current: number }) {
  return (
    <ol className="steps" aria-label="Các bước" style={{ listStyle: 'none', padding: 0 }}>
      {labels.map((l, i) => (
        <li key={l} className={`step ${i === current ? 'step-on' : i < current ? 'step-done' : ''}`} aria-current={i === current ? 'step' : undefined}>
          {i + 1}. {l}
        </li>
      ))}
    </ol>
  );
}

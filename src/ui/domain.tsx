import { useMemo, useState } from 'react';
import { demoBackend } from '../demo/backend';
import * as F from '../domain/fmt';
import {
  CARD_STATUS_LABEL, COPY_STATUS_LABEL, RECON_STATUS_LABEL, TX_STATUS_LABEL, TX_TYPES,
  type CardStatus, type CopyStatus, type ReconStatus, type SmartCard, type TxStatus, type TxType,
} from '../domain/types';
import { useDemo } from '../state/hooks';
import { Avatar, Empty, Pill, SearchBox, type Tone } from './kit';

export const cardTone: Record<CardStatus, Tone> = {
  UNISSUED: 'gray', ACTIVE: 'green', PIN_BLOCKED: 'amber', EXPIRED: 'amber', REVOKED: 'red', CANCELLED: 'red',
};
export const CardPill = ({ status }: { status: CardStatus }) => <Pill tone={cardTone[status]}>{CARD_STATUS_LABEL[status]}</Pill>;

export const CopyPill = ({ status }: { status: CopyStatus }) => (
  <Pill tone={status === 'AVAILABLE' ? 'green' : status === 'BORROWED' ? 'blue' : status === 'DAMAGED' ? 'amber' : 'red'}>{COPY_STATUS_LABEL[status]}</Pill>
);
export const TxStatusPill = ({ status }: { status: TxStatus }) => (
  <Pill tone={status === 'SUCCESS' ? 'green' : status === 'PENDING' ? 'amber' : 'red'}>{TX_STATUS_LABEL[status]}</Pill>
);
export const TxTypeLabel = ({ type }: { type: TxType }) => <>{TX_TYPES[type].label}</>;
export const ReconPill = ({ status }: { status: ReconStatus }) => (
  <Pill tone={status === 'CONFIRMED' ? 'green' : status === 'INVESTIGATING' ? 'blue' : status === 'STILL_MISMATCH' ? 'red' : 'amber'}>
    {RECON_STATUS_LABEL[status]}
  </Pill>
);

export function BookCover({ title, bg, fg, large }: { title: string; bg?: string; fg?: string; large?: boolean }) {
  return (
    <span className={`cover ${large ? 'cover-lg' : ''}`} style={{ background: bg, color: fg }} aria-hidden="true">
      {title.trim().slice(0, 1).toUpperCase()}
    </span>
  );
}

/** Hình thẻ thông minh (chỉ hiển thị dữ liệu MySQL/Backend; không có PIN/PUK). */
export function SmartCardView({ card }: { card: SmartCard }) {
  const off = ['REVOKED', 'CANCELLED', 'EXPIRED'].includes(card.status);
  return (
    <div className={`smartcard ${off ? 'is-off' : ''} ${card.status === 'UNISSUED' ? 'is-blank' : ''}`} aria-label={`Thẻ ${card.cardNo}`}>
      <div className="row-between"><span className="chip-icon" aria-hidden="true" /><span style={{ fontSize: '0.75rem', opacity: 0.85 }}>SMART LIBRARY</span></div>
      <div>
        <div className="no">{card.cardNo}</div>
        <div style={{ marginTop: 6, fontWeight: 600 }}>{card.holderName ?? 'Thẻ trắng — chưa phát hành'}</div>
      </div>
      <div className="meta">
        <span>{card.studentCode ?? ''}</span>
        <span>{card.status === 'UNISSUED' ? CARD_STATUS_LABEL.UNISSUED : `HSD ${F.date(card.expiresAt)}`}</span>
      </div>
    </div>
  );
}

/** Bộ chọn thẻ (Chế độ Demo): ô tìm kiếm + danh sách. */
export function CardPicker({ value, onPick, filter, disabledReason }: {
  value?: string | null; onPick: (c: SmartCard) => void; filter?: (c: SmartCard) => boolean;
  disabledReason?: (c: SmartCard) => string | null;
}) {
  const [q, setQ] = useState('');
  const list = useDemo(() => demoBackend.listCards(q), [q]);
  const rows = useMemo(() => (list.ok ? list.data.filter((c) => (filter ? filter(c) : true)) : []), [list, filter]);
  return (
    <div>
      <SearchBox value={q} onChange={setQ} placeholder="Tìm theo số thẻ, tên, MSSV…" />
      <div className="stack" style={{ marginTop: 10, maxHeight: 340, overflowY: 'auto' }} role="listbox" aria-label="Danh sách thẻ">
        {rows.length === 0 && <Empty title="Không có thẻ phù hợp" />}
        {rows.map((c) => {
          const why = disabledReason?.(c) ?? null;
          return (
            <button
              key={c.id} type="button" role="option" aria-selected={value === c.id} disabled={!!why}
              className={`btn ${value === c.id ? 'btn-primary' : ''}`} style={{ justifyContent: 'space-between', textAlign: 'left' }}
              onClick={() => onPick(c)} title={why ?? undefined}
            >
              <span className="row"><Avatar text={F.initials(c.holderName)} tone="gray" />
                <span><strong>{c.holderName ?? 'Thẻ trắng'}</strong><br /><small className="mono">{c.cardNo}</small></span>
              </span>
              <span>{why ? <small>{why}</small> : <CardPill status={c.status} />}</span>
            </button>
          );
        })}
      </div>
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

export function Receipt({ rows, title }: { rows: [string, string][]; title: string }) {
  return (
    <div className="receipt" role="group" aria-label={title}>
      <h3 style={{ marginBottom: 10 }}>{title}</h3>
      <dl>{rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
    </div>
  );
}

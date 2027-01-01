import {
  createContext, useCallback, useContext, useEffect, useId, useRef, useState,
  type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react';
import { Link } from 'react-router-dom';
import type { Fail } from '../domain/types';

// ============================== Layout blocks ==============================

export function PageHeader({ title, subtitle, actions, back }: { title: string; subtitle?: ReactNode; actions?: ReactNode; back?: { to: string; label: string } }) {
  return (
    <header className="page-header">
      <div>
        {back && <Link to={back.to} className="back-link">← {back.label}</Link>}
        <h1>{title}</h1>
        {subtitle && <p className="muted">{subtitle}</p>}
      </div>
      {actions && <div className="page-actions">{actions}</div>}
    </header>
  );
}

export function Panel({ title, actions, children, tone, className = '' }: { title?: ReactNode; actions?: ReactNode; children: ReactNode; tone?: 'warn' | 'danger'; className?: string }) {
  return (
    <section className={`panel ${tone ? 'panel-' + tone : ''} ${className}`}>
      {(title || actions) && (
        <div className="panel-head">
          {title && <h2>{title}</h2>}
          {actions && <div className="panel-actions">{actions}</div>}
        </div>
      )}
      {children}
    </section>
  );
}

export function KV({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <dl className="kv">
      {rows.map(([k, v]) => (
        <div key={k}>
          <dt>{k}</dt>
          <dd>{v ?? '—'}</dd>
        </div>
      ))}
    </dl>
  );
}

export type Tone = 'gray' | 'green' | 'amber' | 'red' | 'blue';
export function Pill({ tone = 'gray', children }: { tone?: Tone; children: ReactNode }) {
  return <span className={`pill pill-${tone}`}>{children}</span>;
}

export function Note({ tone = 'gray', title, children }: { tone?: Tone; title?: string; children?: ReactNode }) {
  return (
    <div className={`note note-${tone}`} role={tone === 'red' ? 'alert' : undefined}>
      {title && <strong>{title}</strong>}
      {children && <div>{children}</div>}
    </div>
  );
}

export function Stat({ label, value, hint, tone, to }: { label: string; value: ReactNode; hint?: ReactNode; tone?: Tone; to?: string }) {
  const body = (
    <>
      <span className="stat-label">{label}</span>
      <span className={`stat-value ${tone ? 'tone-' + tone : ''}`}>{value}</span>
      {hint && <span className="stat-hint">{hint}</span>}
    </>
  );
  return to ? <Link to={to} className="stat stat-link">{body}</Link> : <div className="stat">{body}</div>;
}

export function Avatar({ text, tone = 'blue' }: { text: string; tone?: Tone }) {
  return <span className={`avatar avatar-${tone}`} aria-hidden="true">{text}</span>;
}

// ============================== States ==============================

export function Loading({ label = 'Đang tải…' }: { label?: string }) {
  return <div className="state" role="status"><span className="spinner" aria-hidden="true" />{label}</div>;
}
export function Empty({ title, hint, action }: { title: string; hint?: string; action?: ReactNode }) {
  return (
    <div className="state state-empty">
      <strong>{title}</strong>
      {hint && <span className="muted">{hint}</span>}
      {action}
    </div>
  );
}
export function ErrorBox({ error, onRetry }: { error: Fail; onRetry?: () => void }) {
  return (
    <div className="state state-error" role="alert">
      <strong>{error.message}</strong>
      {error.httpStatus ? <span className="muted">Mã lỗi: {error.code} · HTTP {error.httpStatus}</span> : <span className="muted">Mã lỗi: {error.code}</span>}
      {onRetry && <Button onClick={onRetry}>Thử lại</Button>}
    </div>
  );
}

// ============================== Form controls ==============================

export function Button({ variant = 'default', busy, children, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'default' | 'primary' | 'danger' | 'ghost'; busy?: boolean }) {
  return (
    <button type="button" {...rest} disabled={rest.disabled || busy} className={`btn btn-${variant} ${rest.className ?? ''}`}>
      {busy && <span className="spinner spinner-sm" aria-hidden="true" />}
      {children}
    </button>
  );
}

interface FieldProps { label: string; error?: string; hint?: ReactNode; children: (id: string, describedBy?: string) => ReactNode; className?: string }
export function Field({ label, error, hint, children, className = '' }: FieldProps) {
  const id = useId();
  const desc = error ? id + '-err' : hint ? id + '-hint' : undefined;
  return (
    <div className={`field ${error ? 'field-error' : ''} ${className}`}>
      <label htmlFor={id}>{label}</label>
      {children(id, desc)}
      {error ? <span id={id + '-err'} className="field-msg">{error}</span> : hint ? <span id={id + '-hint'} className="field-hint">{hint}</span> : null}
    </div>
  );
}

export function TextField({ label, error, hint, className, ...rest }: InputHTMLAttributes<HTMLInputElement> & { label: string; error?: string; hint?: ReactNode }) {
  return (
    <Field label={label} error={error} hint={hint} className={className}>
      {(id, d) => <input id={id} aria-describedby={d} aria-invalid={!!error} {...rest} />}
    </Field>
  );
}
export function TextArea({ label, error, hint, ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement> & { label: string; error?: string; hint?: ReactNode }) {
  return (
    <Field label={label} error={error} hint={hint}>
      {(id, d) => <textarea id={id} aria-describedby={d} aria-invalid={!!error} rows={3} {...rest} />}
    </Field>
  );
}
export function SelectField({ label, error, hint, children, ...rest }: SelectHTMLAttributes<HTMLSelectElement> & { label: string; error?: string; hint?: ReactNode }) {
  return (
    <Field label={label} error={error} hint={hint}>
      {(id, d) => <select id={id} aria-describedby={d} aria-invalid={!!error} {...rest}>{children}</select>}
    </Field>
  );
}

/** Ô nhập PIN: chỉ nhận chữ số, ẩn giá trị, không tự điền, không gợi ý. */
export function SecretField({ label, value, onChange, max, error, hint, autoFocus }: {
  label: string; value: string; onChange: (v: string) => void; max: number; error?: string; hint?: ReactNode; autoFocus?: boolean;
}) {
  return (
    <TextField
      label={label} type="password" inputMode="numeric" autoComplete="off" autoCorrect="off" spellCheck={false}
      maxLength={max} value={value} error={error} hint={hint} autoFocus={autoFocus}
      onChange={(e) => onChange(e.target.value.replace(/\D/g, '').slice(0, max))}
    />
  );
}

export function SearchBox({ value, onChange, placeholder = 'Tìm kiếm…' }: { value: string; onChange: (v: string) => void; placeholder?: string }) {
  return (
    <div className="search">
      <input type="search" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} aria-label={placeholder} />
    </div>
  );
}

export function Chips<T extends string>({ value, onChange, options, label }: { value: T; onChange: (v: T) => void; options: { value: T; label: string }[]; label: string }) {
  return (
    <div className="chips" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} type="button" className={`chip ${o.value === value ? 'chip-on' : ''}`} aria-pressed={o.value === value} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

// ============================== Table ==============================

export interface Column<T> { key: string; header: string; render: (row: T) => ReactNode; align?: 'right'; width?: string }
export function DataTable<T>({ rows, columns, rowKey, onRowClick, caption }: {
  rows: T[]; columns: Column<T>[]; rowKey: (r: T) => string; onRowClick?: (r: T) => void; caption: string;
}) {
  return (
    <div className="table-wrap">
      <table className="table">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>{columns.map((c) => <th key={c.key} scope="col" style={{ width: c.width, textAlign: c.align }}>{c.header}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr
              key={rowKey(r)} className={onRowClick ? 'row-click' : ''}
              onClick={onRowClick ? () => onRowClick(r) : undefined}
              onKeyDown={onRowClick ? (e) => { if (e.key === 'Enter') onRowClick(r); } : undefined}
              tabIndex={onRowClick ? 0 : undefined}
            >
              {columns.map((c) => <td key={c.key} style={{ textAlign: c.align }}>{c.render(r)}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function Pager({ page, totalPages, total, onPage }: { page: number; totalPages: number; total: number; onPage: (p: number) => void }) {
  if (totalPages <= 1) return <div className="pager muted">{total} kết quả</div>;
  return (
    <div className="pager">
      <span className="muted">{total} kết quả · trang {page + 1}/{totalPages}</span>
      <div>
        <Button disabled={page <= 0} onClick={() => onPage(page - 1)}>‹ Trước</Button>
        <Button disabled={page + 1 >= totalPages} onClick={() => onPage(page + 1)}>Sau ›</Button>
      </div>
    </div>
  );
}

// ============================== Modal ==============================

export function Modal({ title, onClose, children, footer, width = 480, dismissible = true }: {
  title: string; onClose: () => void; children: ReactNode; footer?: ReactNode; width?: number; dismissible?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const titleId = useId();
  // Giữ callback mới nhất trong ref để hiệu ứng chỉ chạy một lần: trang cha vẽ lại không làm con trỏ nhảy ô.
  const live = useRef({ onClose, dismissible });
  live.current = { onClose, dismissible };
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    const el = ref.current;
    const focusable = () => el?.querySelectorAll<HTMLElement>('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])');
    (el?.querySelector<HTMLElement>('[autofocus], input, select, textarea') ?? focusable()?.[0])?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && live.current.dismissible) { e.stopPropagation(); live.current.onClose(); }
      if (e.key === 'Tab') {
        const f = [...(focusable() ?? [])].filter((x) => !x.hasAttribute('disabled'));
        if (!f.length) return;
        const first = f[0], last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    };
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('keydown', onKey); prev?.focus(); };
  }, []);
  return (
    <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget && dismissible) onClose(); }}>
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby={titleId} style={{ maxWidth: width }} ref={ref}>
        <div className="modal-head">
          <h2 id={titleId}>{title}</h2>
          {dismissible && <button type="button" className="icon-btn" aria-label="Đóng" onClick={onClose}>✕</button>}
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>
  );
}

// ============================== Toast ==============================

type ToastKind = 'ok' | 'error' | 'info';
interface ToastItem { id: number; msg: string; kind: ToastKind }
const ToastCtx = createContext<(msg: string, kind?: ToastKind) => void>(() => undefined);
export const useToast = () => useContext(ToastCtx);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const n = useRef(0);
  const push = useCallback((msg: string, kind: ToastKind = 'ok') => {
    const id = ++n.current;
    setItems((x) => [...x, { id, msg, kind }]);
    setTimeout(() => setItems((x) => x.filter((i) => i.id !== id)), kind === 'error' ? 7000 : 3500);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="toasts" aria-live="polite">
        {items.map((t) => <div key={t.id} className={`toast toast-${t.kind}`}>{t.msg}</div>)}
      </div>
    </ToastCtx.Provider>
  );
}

// ============================== Confirm ==============================

export function useConfirm() {
  const [state, setState] = useState<{ title: string; body: ReactNode; confirm: string; danger?: boolean; resolve: (v: boolean) => void } | null>(null);
  const ask = useCallback((title: string, body: ReactNode, confirm = 'Xác nhận', danger = false) =>
    new Promise<boolean>((resolve) => setState({ title, body, confirm, danger, resolve })), []);
  const done = (v: boolean) => { state?.resolve(v); setState(null); };
  const dialog = state ? (
    <Modal title={state.title} onClose={() => done(false)}
      footer={<><Button onClick={() => done(false)}>Hủy</Button><Button variant={state.danger ? 'danger' : 'primary'} onClick={() => done(true)}>{state.confirm}</Button></>}>
      {state.body}
    </Modal>
  ) : null;
  return { ask, dialog };
}

const FIELD_LABEL: Record<string, string> = {
  studentCode: 'MSSV', fullName: 'Họ tên', dateOfBirth: 'Ngày sinh', classDepartment: 'Lớp / khoa', avatarUrl: 'Ảnh đại diện',
  expiresOn: 'Ngày hết hạn', pin: 'PIN', oldPin: 'PIN hiện tại', newPin: 'PIN mới', note: 'Ghi chú', amountVnd: 'Số tiền',
  copyCode: 'Mã bản sách', title: 'Tên sách', author: 'Tác giả', category: 'Thể loại', publisher: 'Nhà xuất bản', isbn: 'ISBN',
  quantity: 'Số bản', username: 'Tên đăng nhập', password: 'Mật khẩu', profile: 'Hồ sơ',
};

/** Thất bại chắc chắn: nêu lý do, số lần thử còn lại và các trường sai. Kết quả chưa xác định dùng UnknownNote. */
export function FailNote({ error, children }: { error: Fail | null | undefined; children?: ReactNode }) {
  if (!error) return null;
  return (
    <Note tone="red" title="Không thực hiện được">
      {error.message}
      {error.code === 'CARD_PIN_INCORRECT' && error.triesLeft !== undefined && ` Còn ${error.triesLeft} lần thử.`}
      {error.fieldErrors && <ul style={{ margin: '4px 0 0', paddingLeft: 18 }}>{Object.entries(error.fieldErrors).map(([k, v]) => <li key={k}>{FIELD_LABEL[k] ?? k}: {v}</li>)}</ul>}
      {children}
    </Note>
  );
}

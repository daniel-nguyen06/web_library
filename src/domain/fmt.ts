// Định dạng hiển thị tiếng Việt (tương đương utils/Fmt.java).

export const DAY = 24 * 60 * 60 * 1000;

const pad = (n: number, w = 2) => String(n).padStart(w, '0');

export function money(v: number): string {
  const sign = v < 0 ? '-' : '';
  return sign + Math.abs(Math.round(v)).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.') + 'đ';
}

export function date(ms: number | undefined | null): string {
  if (!ms) return '—';
  const d = new Date(ms);
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
}

export function time(ms: number | undefined | null): string {
  if (!ms) return '—';
  const d = new Date(ms);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function dateTime(ms: number | undefined | null): string {
  if (!ms) return '—';
  return `${date(ms)} ${time(ms)}`;
}

/** ISO (yyyy-MM-dd hoặc Instant) → dd/MM/yyyy [HH:mm]. */
export function isoDate(iso: string | undefined | null): string {
  if (!iso) return '—';
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : iso;
}
export function isoDateTime(iso: string | undefined | null): string {
  if (!iso) return '—';
  const t = Date.parse(iso);
  return Number.isNaN(t) ? iso : dateTime(t);
}

/** dd/MM/yyyy → yyyy-MM-dd; trả null nếu sai định dạng hoặc ngày không tồn tại. */
export function parseVnDate(s: string): string | null {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s.trim());
  if (!m) return null;
  const d = +m[1], mo = +m[2], y = +m[3];
  const dt = new Date(y, mo - 1, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== d) return null;
  return `${y}-${pad(mo)}-${pad(d)}`;
}

export function counter(n: number): string {
  return pad(n, 4);
}

export function bytes(n: number): string {
  return n >= 1024 ? `${(n / 1024).toFixed(1).replace('.', ',')} KB` : `${n} B`;
}

/** Bỏ dấu + chữ thường, dùng cho tìm kiếm. */
export function fold(s: string | undefined | null): string {
  return (s ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase();
}

export function initials(name: string | undefined | null): string {
  if (!name || !name.trim()) return '?';
  const p = name.trim().split(/\s+/);
  if (p.length === 1) return p[0].slice(0, 1).toUpperCase();
  return (p[p.length - 2].slice(0, 1) + p[p.length - 1].slice(0, 1)).toUpperCase();
}

/** Số ngày/giờ còn lại hoặc quá hạn, dạng "còn 3 ngày" / "quá 6 ngày". */
export function dueText(dueAt: number, now = Date.now()): string {
  const diff = dueAt - now;
  const days = Math.floor(Math.abs(diff) / DAY);
  if (diff >= 0) return days === 0 ? 'hết hạn hôm nay' : `còn ${days} ngày`;
  return days === 0 ? 'quá hạn hôm nay' : `quá hạn ${days} ngày`;
}

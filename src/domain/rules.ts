// Luật nghiệp vụ thuần — chuyển nguyên từ demo/LibraryRules.java.
// Chỉ dùng cho Chế độ Demo. Với Backend thật, Backend là nguồn sự thật.

import { DAY, bytes, date, money } from './fmt';
import type { Eligibility, Loan, SmartCard } from './types';

export const MAX_PIN_TRIES = 3;
export const MAX_PUK_TRIES = 5;
export const MAX_LOANS = 5;
export const LOAN_DAYS = 14;
export const DEBT_LIMIT = 50_000;
export const FINE_PER_DAY = 2_000;
export const MAX_BALANCE = 5_000_000;
export const MIN_TOP_UP = 10_000;
export const MAX_CARD_HISTORY = 30;
/** Giới hạn ảnh gốc ở mức giao diện. */
export const MAX_SOURCE_PHOTO_BYTES = 2 * 1024 * 1024;
/** Kích thước tối đa của ảnh JPEG ghi lên chip. */
export const MAX_CARD_PHOTO_BYTES = 3072;

export const isValidPin = (pin: string | null | undefined): boolean => !!pin && /^\d{4,6}$/.test(pin);
export const isValidPuk = (puk: string | null | undefined): boolean => !!puk && /^\d{8}$/.test(puk);

/** Số ngày quá hạn, làm tròn lên theo ngày. */
export function overdueDays(dueAt: number, returnAt: number): number {
  if (returnAt <= dueAt) return 0;
  return Math.ceil((returnAt - dueAt) / DAY);
}

export const fineForDays = (days: number): number => days * FINE_PER_DAY;

/** Trừ phạt vào số dư trước; phần còn lại ghi nợ. Trả về [trừ từ số dư, ghi nợ]. */
export function settleFine(fine: number, balance: number): [number, number] {
  const fromBalance = Math.min(Math.max(balance, 0), fine);
  return [fromBalance, fine - fromBalance];
}

export const isLoanActive = (l: Loan): boolean => l.returnedAt === 0;
export const isLoanOverdue = (l: Loan, now: number): boolean => isLoanActive(l) && now > l.dueAt;

export function isExpired(c: SmartCard, now: number): boolean {
  return c.status === 'EXPIRED' || (c.expiresAt > 0 && c.expiresAt < now);
}

export function checkBorrow(c: SmartCard, activeLoans: Loan[], now: number): Eligibility {
  const checks: Eligibility['checks'] = [];
  const active = c.status === 'ACTIVE';
  const labels: Record<string, string> = {
    UNISSUED: 'Thẻ trắng', ACTIVE: 'Hoạt động', PIN_BLOCKED: 'Khóa PIN',
    EXPIRED: 'Hết hạn', REVOKED: 'Đã thu hồi', CANCELLED: 'Đã hủy',
  };
  checks.push({ label: 'Trạng thái thẻ', value: labels[c.status], passed: active });
  const notExpired = !isExpired(c, now);
  checks.push({ label: 'Hạn sử dụng thẻ', value: notExpired ? 'Đến ' + date(c.expiresAt) : 'Đã hết hạn', passed: notExpired });
  const pinOk = c.pinTriesLeft > 0 && c.status !== 'PIN_BLOCKED';
  checks.push({ label: 'PIN', value: pinOk ? `${c.pinTriesLeft}/3 lần thử` : 'Đã khóa', passed: pinOk });
  const n = activeLoans.length;
  checks.push({ label: 'Số sách đang mượn', value: `${n}/${MAX_LOANS}`, passed: n < MAX_LOANS });
  const overdue = activeLoans.filter((l) => isLoanOverdue(l, now)).length;
  checks.push({ label: 'Sách quá hạn', value: overdue === 0 ? 'Không có' : `${overdue} cuốn`, passed: overdue === 0 });
  checks.push({
    label: 'Nợ phạt',
    value: money(c.debt) + (c.debt > DEBT_LIMIT ? ' > 50.000đ' : ' ≤ 50.000đ'),
    passed: c.debt <= DEBT_LIMIT,
  });
  const failed = checks.find((x) => !x.passed);
  return { checks, eligible: !failed, firstFailure: failed ? `${failed.label}: ${failed.value}` : undefined };
}

/** null nếu hợp lệ, ngược lại là thông điệp lỗi. */
export function validateTopUp(balance: number, amount: number): string | null {
  if (!(amount > 0)) return 'Số tiền nạp phải lớn hơn 0.';
  if (amount < MIN_TOP_UP) return 'Số tiền nạp tối thiểu 10.000đ.';
  if (amount % 1000 !== 0) return 'Số tiền nạp phải là bội số của 1.000đ.';
  if (balance + amount > MAX_BALANCE) {
    return `Vượt số dư tối đa 5.000.000đ. Chỉ có thể nạp thêm ${money(MAX_BALANCE - balance)}.`;
  }
  return null;
}

export function validateFinePayment(balance: number, debt: number, amount: number): string | null {
  if (debt <= 0) return 'Thẻ không có nợ phạt.';
  if (!(amount > 0)) return 'Số tiền thanh toán phải lớn hơn 0.';
  if (amount > debt) return `Không được thanh toán vượt số nợ (${money(debt)}).`;
  if (amount > balance) {
    return `Số dư không đủ (${money(balance)}). Cần nạp tiền trước — nạp tiền là giao dịch riêng.`;
  }
  return null;
}

export { bytes };

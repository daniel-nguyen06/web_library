// Kiểm tra nhập liệu ở phía web. Luật nghiệp vụ (điều kiện mượn, tính phạt, giới hạn nợ) do Backend và thẻ quyết định.
import { money } from './fmt';

export const MAX_AMOUNT = 5_000_000;
/** Giới hạn ảnh gốc ở mức giao diện. */
export const MAX_SOURCE_PHOTO_BYTES = 2 * 1024 * 1024;
/** Kích thước tối đa của ảnh JPEG ghi lên chip. */
export const MAX_CARD_PHOTO_BYTES = 3072;

export const isValidPin = (pin: string | null | undefined): boolean => !!pin && /^\d{4,6}$/.test(pin);
export const isValidPuk = (puk: string | null | undefined): boolean => !!puk && /^\d{8}$/.test(puk);

/** Mã bản sao: 16 ký tự hex, viết hoa. null nếu sai. */
export function normalizeCopyCode(raw: string): string | null {
  const s = raw.trim().toUpperCase();
  return /^[0-9A-F]{16}$/.test(s) ? s : null;
}

/** null nếu hợp lệ, ngược lại là thông điệp lỗi. Số dư và nợ thật do thẻ kiểm tra. */
export function validateAmount(amount: number): string | null {
  if (!Number.isInteger(amount) || amount <= 0) return 'Số tiền phải lớn hơn 0.';
  if (amount > MAX_AMOUNT) return `Mỗi lần tối đa ${money(MAX_AMOUNT)}.`;
  return null;
}

// Quy tắc kết quả của lệnh GHI THẺ: Thành công | Thất bại chắc chắn | CHƯA XÁC ĐỊNH.
import { ERR, type Fail } from '../domain/types';

/**
 * Các mã 5xx mà contract bảo đảm lệnh ghi CHƯA được thực hiện (NOT_SENT hoặc thẻ trả SW từ chối).
 * Mất phản hồi sau khi gửi luôn là *_UNKNOWN. Mọi 5xx khác đều coi là chưa xác định.
 */
const SURELY_NOT_APPLIED = new Set([
  'CARD_COMMAND_REJECTED', 'CARD_COMMUNICATION_FAILED', 'CARD_TIMEOUT', 'CARD_READER_UNAVAILABLE',
  'CARD_APPLET_NOT_FOUND', 'CARD_KEYS_UNAVAILABLE',
]);

/** Lời giải thích cho kết quả chưa xác định; không dùng thông điệp chung vì chúng khuyên "thử lại". */
export const unknownText = (f: Fail): string =>
  (/UNKNOWN/.test(f.code) || f.code === 'CARD_OPERATION_IN_PROGRESS' || f.code === 'CARD_WRITE_VERIFY_FAILED'
    ? f.message : 'Đã gửi yêu cầu nhưng không nhận được kết quả rõ ràng từ máy chủ.');

export function isUnknown(f: Fail): boolean {
  if (f.code === ERR.NETWORK || f.code === ERR.CLIENT_TIMEOUT || f.code === ERR.BAD_RESPONSE) return true;
  if (/UNKNOWN/.test(f.code) || f.details?.outcome === 'UNKNOWN') return true;
  if (f.code === 'CARD_OPERATION_IN_PROGRESS' || f.code === 'CARD_WRITE_VERIFY_FAILED') return true;
  return (f.httpStatus ?? 0) >= 500 && !SURELY_NOT_APPLIED.has(f.code);
}

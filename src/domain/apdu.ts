// Diễn giải log APDU bằng tiếng Việt cho trang Đầu đọc.
import type { ApduLogEntry } from './types';
import { opLabel } from './types';
import type { Tone } from '../ui/kit';

const COMMANDS: Record<string, string> = {
  SELECT: 'Chọn applet thư viện', GET_STATUS: 'Đọc trạng thái thẻ', VERIFY_PIN: 'Xác thực PIN', VERIFY: 'Xác thực PIN',
  GET_INFO: 'Đọc hồ sơ', GET_PHOTO: 'Đọc ảnh', GET_WALLET: 'Đọc ví', GET_BORROWED: 'Đọc sách đang mượn', GET_HISTORY: 'Đọc lịch sử',
  GET_PUBLIC_KEY: 'Đọc khóa công khai RSA', INTERNAL_AUTHENTICATE: 'Thẻ ký RSA để chứng minh thẻ thật', INTERNAL_AUTH: 'Thẻ ký RSA để chứng minh thẻ thật',
  SIGN_CHALLENGE: 'Thẻ ký RSA để chứng minh thẻ thật',
};
/** Tên dễ hiểu; lệnh lạ thì trả null để chỉ hiện tên gốc. */
export function commandLabel(command: string): string | null {
  return COMMANDS[command] ?? (opLabel(command) !== command ? opLabel(command) : null);
}

const SW: Record<string, string> = {
  '9000': 'Thành công', '6700': 'Sai độ dài dữ liệu', '6901': 'Thẻ đã hết hạn', '6902': 'Đã mượn đủ số sách tối đa',
  '6903': 'Nợ phạt vượt mức cho phép', '6904': 'Đang có sách quá hạn', '6905': 'Đang mượn đúng bản sách này', '6906': 'Vượt số dư tối đa',
  '6982': 'Chưa xác thực PIN', '6983': 'Đã khóa vì nhập sai quá số lần', '6985': 'Trạng thái thẻ không cho phép lệnh',
  '6A80': 'Dữ liệu không hợp lệ', '6A82': 'Không tìm thấy applet', '6A84': 'Không đủ chỗ lưu', '6A86': 'Tham số P1/P2 sai',
  '6A88': 'Không tìm thấy dữ liệu trên thẻ', '6D00': 'Thẻ không hỗ trợ lệnh', '6E00': 'Thẻ không hỗ trợ loại lệnh', '6F00': 'Lỗi trong applet',
};
export function swMeaning(e: ApduLogEntry): { text: string; tone: Tone } {
  const sw = e.sw?.toUpperCase();
  if (!sw) return { text: 'Không nhận được phản hồi', tone: 'red' };
  if (sw === '9000') return { text: SW[sw], tone: 'green' };
  if (/^63C[0-9A-F]$/.test(sw)) return { text: `Sai mã, còn ${parseInt(sw[3], 16)} lần thử`, tone: 'amber' };
  if (sw.startsWith('61')) return { text: 'Còn dữ liệu chờ đọc', tone: 'blue' };
  if (sw.startsWith('6C')) return { text: 'Cần đọc lại với độ dài khác', tone: 'blue' };
  return { text: SW[sw] ?? 'Thẻ từ chối lệnh', tone: 'amber' };
}

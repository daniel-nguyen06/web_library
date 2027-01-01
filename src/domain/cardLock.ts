// Quyết định một thao tác có được làm với thẻ đang trong đầu đọc hay không, kèm lý do và bước tiếp theo.
import type { CardInfo, ChipStatus } from './types';

/** read: xác thực PIN và đọc; write: mọi lệnh ghi có PIN; reconcile: đối soát bằng thẻ. */
export type CardAction = 'read' | 'write' | 'renew' | 'unblock' | 'reconcile';
export interface CardLock { title: string; reason: string; next?: { to: string; label: string } }
/** Thao tác ghi web đã gửi nhưng chưa biết kết quả. */
export interface UnknownOp { key: string; kind: string; cardId: number | null; cardText: string; operationId: number | null; at: number; message: string }

const RECON = { to: '/reconciliation', label: 'Mở Đối soát' };
/** Lệnh thay đổi PIN: chưa rõ kết quả thì không được mở khóa tiếp. */
const PIN_KINDS = new Set(['UNBLOCK', 'CHANGE_PIN']);

export function cardLock(action: CardAction, chip: ChipStatus, card: CardInfo | null, unknowns: UnknownOp[]): CardLock | null {
  const detail = chip.cardId ? { to: `/cards/${chip.cardId}`, label: 'Mở chi tiết thẻ' } : undefined;
  // Xét trạng thái chip TRƯỚC cardAuth: thẻ DESTROYED cũng trả cardAuth = FAILED nhưng không phải thẻ giả.
  if (chip.appletState === 'DESTROYED') {
    return { title: 'Thẻ đã bị hủy', reason: 'Thẻ này đã bị hủy vĩnh viễn và không dùng lại được. Thu hồi thẻ rồi cấp lại thẻ mới cho sinh viên.', next: detail };
  }
  if (chip.appletState === 'BLANK') {
    return { title: 'Thẻ trắng', reason: 'Thẻ chưa phát hành nên chưa giao dịch được. Mở hồ sơ sinh viên và chọn "Phát hành thẻ".', next: { to: '/students', label: 'Chọn sinh viên' } };
  }
  if (chip.cardAuth === 'FAILED') {
    return { title: 'Không xác nhận được thẻ thật', reason: 'Thẻ không chứng minh được khóa của mình. Giữ thẻ lại, không giao dịch, và thu hồi thẻ nếu cần cấp lại.', next: detail };
  }
  if (!chip.cardId) {
    return { title: 'Thẻ không thuộc thư viện', reason: 'Không tìm thấy thẻ này trong hồ sơ thư viện. Rút thẻ và dùng thẻ do thư viện phát hành.' };
  }
  if (chip.cardAuth !== 'VERIFIED') {
    return { title: 'Thẻ chưa ghi danh khóa', reason: 'Backend chưa lưu khóa công khai của thẻ nên chưa xác thực được. Mở chi tiết thẻ và bấm "Ghi danh lại khóa".', next: detail };
  }
  if (!card) return { title: 'Chưa tải được hồ sơ thẻ', reason: 'Chưa kiểm tra được thẻ có bị thu hồi hay không. Bấm "Tải lại hồ sơ thẻ".' };
  if (card.managementStatus !== 'ACTIVE') {
    return { title: 'Thẻ đã thu hồi', reason: 'Thẻ này không còn dùng được. Giữ thẻ lại và hoàn tất tất toán, cấp lại ở trang chi tiết thẻ.', next: detail };
  }
  if (card.issuanceStatus !== 'ISSUED') {
    return { title: 'Thẻ chưa phát hành xong', reason: 'Kết quả phát hành thẻ này chưa được xác định. Đối soát lần phát hành trước.', next: RECON };
  }
  if (chip.appletState === 'PIN_BLOCKED' && action !== 'unblock' && action !== 'renew') {
    return { title: 'PIN đang bị khóa', reason: 'Kiểm tra giấy tờ của sinh viên rồi mở khóa PIN trước khi làm tiếp.', next: { to: '/reader', label: 'Mở khóa tại Đầu đọc thẻ' } };
  }
  const mine = unknowns.filter((u) => u.cardId === chip.cardId);
  const blocked = action === 'write' || action === 'renew' ? chip.reconcileRequired || mine.length > 0
    : action === 'unblock' ? mine.some((u) => PIN_KINDS.has(u.kind)) : false;
  if (blocked) {
    return { title: 'Thẻ cần đối soát', reason: 'Thẻ còn thao tác chưa xác định hoặc cảnh báo chưa xử lý. Xử lý xong ở trang Đối soát rồi mới giao dịch tiếp.', next: RECON };
  }
  return null;
}

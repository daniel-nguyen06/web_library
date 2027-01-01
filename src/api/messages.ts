// Thông điệp tiếng Việt theo mã lỗi Backend: nói rõ chuyện gì xảy ra và cần làm gì tiếp.
import { ERR } from '../domain/types';
import { money } from '../domain/fmt';

const M: Record<string, string> = {
  [ERR.NETWORK]: 'Không kết nối được tới máy chủ. Kiểm tra mạng hoặc Backend rồi thử lại.',
  [ERR.CLIENT_TIMEOUT]: 'Máy chủ không trả lời trong thời gian chờ. Kiểm tra Backend rồi thử lại.',
  [ERR.BAD_RESPONSE]: 'Phản hồi từ máy chủ không đúng định dạng. Tải lại trang; nếu vẫn lỗi, báo người quản trị.',
  BUSY: 'Đang xử lý thao tác trước đó. Đợi giây lát.',
  NO_SESSION: 'Chưa có phiên thẻ. Đặt thẻ vào đầu đọc và bấm "Cắm thẻ".',

  INVALID_CREDENTIALS: 'Tên đăng nhập hoặc mật khẩu không đúng.',
  ACCOUNT_LOCKED: 'Tài khoản đã bị khóa. Liên hệ thủ thư để mở lại.',
  ACCOUNT_DISABLED: 'Tài khoản đã bị vô hiệu hóa. Liên hệ thủ thư.',
  AUTHENTICATION_REQUIRED: 'Phiên đăng nhập không còn hợp lệ. Vui lòng đăng nhập lại.',
  ACCESS_DENIED: 'Tài khoản này không có quyền thực hiện chức năng.',
  VALIDATION_FAILED: 'Dữ liệu không hợp lệ. Sửa các trường được báo rồi gửi lại.',
  MALFORMED_REQUEST: 'Yêu cầu gửi lên không hợp lệ. Kiểm tra lại dữ liệu đã nhập.',
  INVALID_SORT: 'Backend không hỗ trợ cách sắp xếp này. Chọn cách khác.',
  DATA_CONFLICT: 'Dữ liệu vừa bị thay đổi ở nơi khác. Tải lại trang rồi thử lại.',
  RESOURCE_NOT_FOUND: 'Không tìm thấy dữ liệu yêu cầu.',
  UNSUPPORTED_MEDIA_TYPE: 'Máy chủ không nhận định dạng dữ liệu đã gửi (cần ảnh JPEG).',
  NOT_ACCEPTABLE: 'Máy chủ không trả được định dạng yêu cầu.',

  STUDENT_NOT_FOUND: 'Không tìm thấy sinh viên.',
  STUDENT_PROFILE_NOT_FOUND: 'Tài khoản chưa được gắn với hồ sơ sinh viên. Liên hệ thủ thư.',
  STUDENT_CODE_ALREADY_EXISTS: 'MSSV đã tồn tại.',
  USERNAME_ALREADY_EXISTS: 'Tên đăng nhập đã tồn tại. Chọn tên khác.',
  STUDENT_ALREADY_LINKED: 'Sinh viên này đã có tài khoản đăng nhập.',
  PASSWORD_TOO_LONG: 'Mật khẩu quá dài (tối đa 72 byte).',
  USER_NOT_FOUND: 'Không tìm thấy tài khoản.',
  CANNOT_CHANGE_OWN_STATUS: 'Không thể tự khóa tài khoản đang đăng nhập.',

  CARD_READER_BUSY: 'Đầu đọc đang được phiên khác dùng. Đợi phiên đó đóng (tối đa 2 phút) rồi thử lại.',
  CARD_READER_NOT_FOUND: 'Không tìm thấy đầu đọc đã cấu hình trên Backend. Tải lại danh sách đầu đọc.',
  CARD_READER_UNAVAILABLE: 'Đầu đọc không khả dụng. Kiểm tra JCIDE/PC-SC và cấu hình Backend.',
  CARD_NOT_PRESENT: 'Không có thẻ trong đầu đọc. Đặt thẻ vào rồi thử lại.',
  CARD_SESSION_NOT_FOUND: 'Phiên thẻ đã hết hạn hoặc đã đóng. Cắm lại thẻ để mở phiên mới.',
  CARD_MISMATCH: 'Thẻ trong đầu đọc không phải thẻ cần thao tác. Cắm đúng thẻ rồi thử lại.',
  CARD_NOT_FOUND: 'Không tìm thấy thẻ.',
  CARD_TIMEOUT: 'Thẻ không phản hồi kịp và lệnh chưa được thực hiện. Cắm lại thẻ rồi làm lại.',
  CARD_COMMUNICATION_FAILED: 'Mất liên lạc với thẻ trước khi lệnh được thực hiện. Cắm lại thẻ rồi làm lại.',
  CARD_APPLET_NOT_FOUND: 'Thẻ chưa cài applet Thư viện. Dùng thẻ khác.',
  CARD_RESPONSE_INVALID: 'Thẻ trả dữ liệu không đúng định dạng. Cắm lại thẻ để kiểm tra.',
  CARD_NOT_ISSUED: 'Đây là thẻ trắng, chưa phát hành. Phát hành thẻ từ hồ sơ sinh viên.',
  CARD_PIN_INCORRECT: 'PIN không đúng.',
  CARD_PIN_BLOCKED: 'PIN đã bị khóa. Thủ thư cần mở khóa PIN tại trang Đầu đọc thẻ.',
  CARD_PIN_NOT_VERIFIED: 'Phiên PIN trên thẻ không còn. Nhập lại PIN.',
  CARD_DESTROYED: 'Thẻ đã bị hủy vĩnh viễn. Thu hồi thẻ này rồi cấp lại thẻ mới.',
  CARD_NOT_REGISTERED: 'Thẻ không có trong hồ sơ thư viện. Không dùng thẻ này.',
  CARD_NOT_ACTIVE: 'Thẻ chưa phát hành xong hoặc đã bị thu hồi. Xem trang chi tiết thẻ để biết bước tiếp theo.',
  CARD_NOT_ENROLLED: 'Thẻ chưa ghi danh khóa công khai. Mở trang chi tiết thẻ và bấm "Ghi danh lại khóa".',
  CARD_NOT_AUTHENTIC: 'Thẻ không chứng minh được là thẻ thật. Giữ thẻ lại để kiểm tra, không tiếp tục giao dịch.',
  CARD_RECONCILE_REQUIRED: 'Thẻ còn thao tác hoặc cảnh báo chưa xử lý. Vào Đối soát xử lý trước, rồi làm lại.',
  CARD_KEYS_UNAVAILABLE: 'Backend chưa sẵn sàng khóa quản lý thẻ. Báo người quản trị; thẻ chưa bị thay đổi.',
  CARD_CLOCK_BACKWARDS: 'Đồng hồ máy chủ đang chậm hơn giao dịch gần nhất của thẻ. Chỉnh giờ máy chủ rồi làm lại.',
  PUK_NOT_MANAGED: 'Thẻ phát hành từ phiên bản cũ nên Backend không giữ PUK. Thu hồi thẻ này và cấp lại.',
  PUK_MISMATCH: 'Thẻ từ chối PUK do Backend quản lý. Không thử tiếp: thu hồi thẻ này và cấp lại.',

  CARD_PIN_CHANGE_UNKNOWN: 'Chưa xác định PIN đã đổi hay chưa vì mất phản hồi từ thẻ. Không đổi lại.',
  CARD_WRITE_UNKNOWN: 'Đã gửi lệnh ghi nhưng không nhận được phản hồi từ thẻ. Không gửi lại.',
  CARD_WRITE_VERIFY_FAILED: 'Thẻ báo ghi xong nhưng dữ liệu đọc lại không khớp. Không gửi lại.',
  CARD_OPERATION_UNKNOWN: 'Chưa xác định thẻ đã được ghi hay chưa. Không phát hành lại.',
  CARD_OPERATION_IN_PROGRESS: 'Thao tác này vẫn đang được xử lý nên chưa có kết quả. Không gửi lại.',
  CARD_OPERATION_FAILED: 'Thao tác đã thất bại và chắc chắn chưa ghi lên thẻ. Có thể làm lại từ đầu.',
  CARD_OPERATION_NOT_FOUND: 'Không tìm thấy thao tác cần đối soát. Tải lại danh sách.',
  OPERATION_NOT_RECONCILABLE: 'Thao tác này không đối soát bằng thẻ được. Tải lại danh sách và dùng "Kết luận thủ công".',
  OPERATION_NOT_CLOSABLE: 'Thao tác này phải đối soát bằng thẻ. Tải lại danh sách và dùng "Đối soát".',
  RECONCILIATION_ISSUE_NOT_FOUND: 'Không tìm thấy cảnh báo. Tải lại danh sách.',
  ISSUE_ALREADY_RESOLVED: 'Cảnh báo này đã được xử lý. Tải lại danh sách.',

  CARD_PHOTO_INVALID: 'Ảnh không hợp lệ: phải là JPEG, tối đa 3.072 byte. Chọn ảnh khác.',
  CARD_PHOTO_NOT_FOUND: 'Thẻ chưa có ảnh.',
  CARD_PROFILE_NOT_ENCODABLE: 'Hồ sơ không ghi được lên thẻ. Sửa các trường được báo trong hồ sơ sinh viên rồi làm lại.',
  STUDENT_ALREADY_HAS_CARD: 'Sinh viên đang có thẻ hiện hành. Muốn cấp lại, hãy thu hồi thẻ cũ trước.',
  CARD_NOT_BLANK: 'Thẻ trong đầu đọc không phải thẻ trắng. Đổi sang thẻ trắng.',
  IDEMPOTENCY_KEY_REUSED: 'Mã lần phát hành đã được dùng cho yêu cầu khác. Bắt đầu lần phát hành mới.',
  CARD_SETTLEMENT_REQUIRED: 'Thẻ cũ của sinh viên chưa tất toán. Mở thẻ cũ, tất toán xong rồi phát hành.',
  CARD_ALREADY_REVOKED: 'Thẻ đã được thu hồi trước đó. Tải lại trang.',
  CARD_NOT_REVOKED: 'Thẻ chưa thu hồi nên chưa tất toán được. Thu hồi thẻ trước.',
  CARD_ALREADY_SETTLED: 'Thẻ đã được tất toán trước đó. Tải lại trang.',

  CARD_EXPIRED: 'Thẻ đã hết hạn. Gia hạn thẻ trước khi mượn.',
  BORROW_LIMIT_REACHED: 'Thẻ đã mượn đủ số sách tối đa. Trả bớt sách trước.',
  DEBT_OVER_THRESHOLD: 'Nợ phạt vượt mức cho phép. Nộp phạt trước khi mượn.',
  LOAN_OVERDUE: 'Thẻ đang có sách quá hạn. Trả sách quá hạn trước khi mượn.',
  COPY_ALREADY_BORROWED: 'Thẻ đang mượn đúng bản sách này rồi.',
  BALANCE_LIMIT_EXCEEDED: 'Số dư sau khi nạp vượt 5.000.000đ. Giảm số tiền nạp.',
  COPY_NOT_ON_CARD: 'Trên thẻ không ghi nhận đang mượn bản sách này. Đối soát thẻ để kiểm tra.',
  FINE_AMOUNT_INVALID: 'Số tiền nộp phải không vượt số dư và không vượt số nợ trên thẻ. Sửa số tiền, hoặc nạp thêm trước.',
  COPY_NOT_AVAILABLE: 'Bản sách không còn sẵn để mượn. Chọn bản khác.',
  COPY_IN_USE: 'Bản sách đang được mượn hoặc đang giữ. Trả sách trước khi đổi trạng thái.',
  BOOK_HAS_COPIES: 'Đầu sách còn bản sao nên không xóa được.',
  BOOK_NOT_FOUND: 'Không tìm thấy đầu sách.',
  BOOK_COPY_NOT_FOUND: 'Không tìm thấy bản sách có mã này. Kiểm tra lại mã 16 ký tự.',
  LOAN_NOT_FOUND: 'Không tìm thấy khoản mượn.',
  LOAN_ALREADY_RETURNED: 'Sách này đã được trả. Tải lại danh sách.',
  LOAN_CARD_MISMATCH: 'Sách được mượn bằng thẻ khác. Cắm đúng thẻ đã mượn.',
  LOAN_CARD_NOT_REVOKED: 'Thẻ của khoản mượn chưa thu hồi. Trả bằng thẻ, hoặc thu hồi thẻ trước nếu thẻ đã mất.',
  TRANSACTION_NOT_FOUND: 'Không tìm thấy giao dịch.',
};

export function messageFor(code: string, httpStatus?: number, requestId?: string, details?: Record<string, unknown>): string {
  const ref = requestId ? ` Mã yêu cầu: ${requestId}.` : '';
  if (code === 'CARD_COMMAND_REJECTED') {
    const sw = typeof details?.sw === 'string' ? ` (SW ${details.sw})` : '';
    const photo = details?.chipPhoto === 'NONE' ? ' Ảnh cũ trên thẻ đã mất, cần ghi lại ảnh từ đầu.' : '';
    return `Thẻ từ chối lệnh${sw}, thao tác không được thực hiện.${photo} Cắm lại thẻ rồi kiểm tra trước khi làm lại.`;
  }
  if (code === 'CARD_SETTLEMENT_REQUIRED' && typeof details?.balanceVnd === 'number' && typeof details.debtVnd === 'number') {
    return `${M[code]} Số dư ${money(details.balanceVnd)}, nợ ${money(details.debtVnd)}.`;
  }
  const m = M[code];
  if (m) return m;
  if (httpStatus && httpStatus >= 500) return `Máy chủ gặp lỗi. Kiểm tra Backend rồi thử lại.${ref}`;
  return `Yêu cầu bị từ chối (${code}). Tải lại trang rồi thử lại; nếu vẫn lỗi, báo người quản trị.${ref}`;
}

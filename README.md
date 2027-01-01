# Smart Library — Cổng quản trị Web (React + TypeScript + Vite)

Bản web trên máy tính dành cho **quản trị viên / thủ thư**, chuyển từ app Android `smartCard`.
Phạm vi: cổng Thủ thư/Admin (không gồm giao diện sinh viên).

## Chạy
```bash
cd web
npm install
npm run dev          # http://localhost:5173
npm run build        # tsc + vite build  → dist/
npm run preview      # chạy bản build
npm test             # vitest (quy tắc nghiệp vụ + Demo backend)
```
Cần Node.js 20+.

## Hai chế độ (chọn ở màn hình đăng nhập)
- **Backend thật**: gọi Spring Boot qua `/api/v1/...`, xác thực HTTP Basic (`GET /api/v1/auth/me`, chỉ nhận role ADMIN).
  Khi `npm run dev`, Vite proxy `/api` → `VITE_BACKEND_URL` (mặc định `http://localhost:8080`), nên **không cần CORS**.
  Khi deploy bản build, đặt web và `/api` cùng origin (reverse proxy), hoặc bật CORS ở Backend (không sửa Backend trong repo này).
- **Demo**: toàn bộ dữ liệu mẫu trong trình duyệt (tài khoản `TT-0042` / `matkhau123`, PIN thẻ mẫu `1234`, PUK `12345678`).

| Mục | Backend thật | Ghi chú |
|---|---|---|
| Đăng nhập, Sinh viên (xem/tạo/sửa), tài khoản sinh viên | ✔ | PATCH không xóa được trường (CC-22) |
| Đầu đọc ảo, phiên thẻ, xác thực PIN, đọc/sửa hồ sơ & ảnh thẻ, đổi PIN, mở khóa PIN (Backend tự tính PUK; chỉ hỏi PUK với thẻ cũ) | ✔ | một request một lúc, không tự thử lại |
| Phát hành thẻ (idempotencyKey, PUK do Backend dẫn xuất, UNKNOWN → đối soát) | ✔ | `/students/:id/issue` |
| Sách, khoản mượn, ví/giao dịch, đối soát, thông báo, quản lý thẻ (gia hạn/thu hồi) | ✘ mô phỏng | Backend chưa có API; hiện banner "CHẾ ĐỘ MÔ PHỎNG" |

## An toàn
- Mật khẩu chỉ giữ trong bộ nhớ trang (tải lại là đăng nhập lại); không lưu localStorage/log.
- PIN/PUK chỉ nằm trong ô nhập, xóa ngay sau khi gửi; web **không** gửi APDU/NFC.
- Giao dịch ghi lên thẻ mất phản hồi (UNKNOWN) **không** tự gửi lại — đối soát.
- Router dùng HashRouter nên host tĩnh không cần cấu hình rewrite.

## Giới hạn đã biết
- Chưa kiểm thử với Backend thật (chỉ với Backend giả lập đủ các endpoint chính); hình dạng request/response lấy theo tài liệu và code Android.
- Phần mô phỏng không đồng bộ với Backend.

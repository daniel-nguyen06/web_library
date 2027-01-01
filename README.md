# Smart Library — Web (React + TypeScript + Vite)

Một ứng dụng, hai cổng theo vai trò của tài khoản: **Thủ thư** (`ADMIN`) và **Sinh viên** (`STUDENT`).
Mọi dữ liệu lấy từ Backend Spring Boot (`/api/v1`, HTTP Basic). Bản giao diện demo cũ nằm ở git tag `demo-ui`.

## Chạy
```bash
npm install
npm run dev          # http://localhost:5173, proxy /api → VITE_BACKEND_URL (mặc định http://localhost:8080)
npm test             # vitest
npm run build        # typecheck + build → dist/
npm run preview      # chạy bản build
```
Cần Node.js 22.12 trở lên. Sao chép `.env.example` thành `.env` nếu Backend ở địa chỉ khác. Khi triển khai, đặt web và `/api` cùng origin.

## Quy tắc quan trọng
- Lệnh ghi thẻ chỉ có ba kết quả: thành công, thất bại chắc chắn, **chưa xác định**. Chưa xác định thì không gửi lại mà chuyển sang Đối soát ([src/api/outcome.ts](src/api/outcome.ts)).
- Mỗi lệnh ghi gửi đúng một request. Timeout: phát hành và đối soát phát hành 90 giây, còn lại 30 giây.
- Mật khẩu và PIN chỉ ở trong bộ nhớ trang; PIN bị xóa ngay khi gửi. Web không giữ hay hiển thị PUK.
- Mỗi lần chỉ một phiên thẻ. Đăng xuất hoặc hết phiên thì xóa ngay dữ liệu thẻ.

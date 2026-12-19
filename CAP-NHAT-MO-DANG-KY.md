# Bản 2026-12-19.7 — Đăng nhập Google là vào đội, quản trị xóa/chặn

## Đã đổi
- **Vào app không cần chờ thêm email.** Ai mở link và đăng nhập Google (email đã xác minh) thì app tự ghi dòng `members/{email}` lần đầu (`email, uid, ten, t, tuVao`). Người dùng không tự bật được quyền sếp.
- **Bảng "Bạn là ai?"** hiện ngay khi người mới vào mà chưa gắn tên: chọn một tên còn trống (gắn `uid` + `email` vào `people`), hoặc tạo tên mới (vai trò KTS hoặc Chuyên viên). Có nút "Để sau"; trang Đội vẫn có nút "Không thấy tên mình? Tạo tên mới".
- **Quản trị (trang Đội › Mời nhập đội):** danh sách người đã đăng nhập, kèm tên đã gắn. Mỗi dòng có ô **Gắn tên / Đổi tên**, **Cho làm sếp**, **Xóa khỏi đội**.
  - Xóa khỏi đội = xóa `members/{email}`, ghi `blocked/{email}`, gỡ tài khoản khỏi tên (tên và việc vẫn giữ). Người bị chặn đăng nhập lại sẽ thấy thông báo bị khóa, không tự vào lại được.
  - Mục **Đã chặn** có nút **Bỏ chặn**; sau đó người đó đăng nhập lại là vào được.
  - Ô "Thêm trước email" vẫn còn (gấp lại, không bắt buộc).
- **Trang Đội:** mỗi thẻ người hiện "Đã gắn tài khoản" hoặc "Chưa gắn tài khoản"; quản trị thấy luôn email đã gắn.
- **Lời mời Zalo và hướng dẫn** đổi thành: mở link → Đăng nhập bằng Google → chọn tên.

## Luật Firestore (CẦN DÁN LẠI)
- Thêm `notBlocked()`; `isMember()` và `isBoss()` đều kiểm tra không bị chặn.
- `members/{e}`: người đăng nhập được **tạo** đúng dòng của mình (chỉ các khóa `email, uid, ten, t, tuVao`, không có `sep`, không bị chặn); sửa/xóa chỉ quản trị.
- `blocked/{e}`: chỉ quản trị ghi; người đó đọc được dòng của mình.
- `people`: thành viên được tự tạo một tên gắn `uid` + `email` của chính mình (vai trò KTS/Chuyên viên, khóa giới hạn). Khi nhận tên trống được ghi thêm `email` (chỉ email của chính mình).

## Tệp đổi
index.html, app-shim.js, firestore.rules, version.json (2026-12-19.7), sw.js (qlda-hp-v8).

## Đã kiểm tra (jsdom)
Người mới vào ngay, hiện bảng chọn tên, nhận tên; tạo tên mới; "Để sau" rồi mở lại; quản trị gắn/đổi tên, xóa khỏi đội (bị chặn không vào lại được), bỏ chặn rồi vào lại được; bảng công tác ngày và nhập Excel vẫn chạy.

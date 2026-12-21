# Bản 2026-12-21.1 — Tự sửa tên, phân cấp Quản lý

## 1. Mỗi người tự đặt, sửa tên của mình
- Mở hồ sơ của mình (trang Đội, bấm vào tên mình) → nút **Sửa tên** cạnh tên, hoặc thẻ **Hồ sơ** (trước gọi là "Linh vật & Zalo") → ô **Tên hiển thị** → **Lưu tên**.
- Tên 2–60 ký tự, không trùng tên người khác. Đổi tên không làm mất việc, nhật ký, hộp thư (việc gắn theo mã người, không theo tên).
- Quản trị sửa được tên của mọi người ở cùng chỗ đó.

## 2. Phân cấp vai trò
- **Chức danh** (KTS, Kỹ sư, Chuyên viên, Thực tập sinh): mỗi người tự chọn trong Cài đặt › Vai trò và quyền, có hiệu lực ngay.
- **Quyền Quản lý** (trước gọi là "Sếp"): được xem, theo dõi và duyệt mọi dự án, giao việc, xem việc và nhật ký cả đội (không đọc hộp thư riêng của người khác).
  - Nhân viên bấm **Xin quyền Quản lý** trong Cài đặt, hoặc tích ô "Tôi thuộc cấp quản lý" lúc chọn tên lần đầu → thành "chờ duyệt".
  - Quản trị thấy nhãn "N người xin quyền Quản lý" ở trang Đội, mở **Mời nhập đội** → **Duyệt quản lý** hoặc **Từ chối**; vẫn cấp/thu quyền bất kỳ ai bằng nút **Cho làm quản lý / Bỏ quyền quản lý**.
  - Duyệt xong, người đó có quyền ngay, không cần tải lại app. Người đó cũng tự **Thôi quyền Quản lý** được.
- **Duyệt gói**: nhân viên bấm "Hoàn thành" một gói thì gói chuyển sang **Chờ duyệt**. Quản lý và quản trị thấy nút **Duyệt** ở danh sách việc cần xử lý (trang Điều hành) hoặc bấm Hoàn thành trong dự án; nhật ký dự án ghi "duyệt bởi …".

## Luật Firestore (CẦN DÁN LẠI)
- `members/{e}`: người đó chỉ được tự đổi `xinQL` và đặt `sep = false`; không ai tự bật `sep = true` (chỉ quản trị).
- `people`: nhận tên trống chỉ đổi `uid, email, linhVat, zalo, sua`; tên đã gắn với mình được đổi thêm `ten` (2–60 ký tự) và `vaiTro` (KTS, Kỹ sư, Chuyên viên, Thực tập sinh). Tự tạo tên mới cũng theo 4 chức danh này.

## Tệp đổi
index.html, firestore.rules, version.json (2026-12-21.1), sw.js (qlda-hp-v9).

## Đã kiểm tra (jsdom)
Tự sửa tên, chặn trùng tên, quản trị sửa tên người khác; xin quyền, hủy, anh duyệt → quyền bật ngay; nhân viên bấm Hoàn thành → Chờ duyệt; quản lý bấm Duyệt → Hoàn thành; quản lý xem hồ sơ người khác (không có hộp thư). Bản .7 (đăng nhập, chặn) không hồi quy.

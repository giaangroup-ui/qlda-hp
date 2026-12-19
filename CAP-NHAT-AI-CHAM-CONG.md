# Bản cập nhật 2026-12-19.2: Trợ lý AI Claude, báo bản mới, chấm công

## Tệp thay đổi
- `hp-extra.js` (mới): trợ lý AI bằng khóa của quản trị, báo "Có bản mới, chạm để cập nhật", chấm công định vị.
- `version.json` (mới): số phiên bản. Mỗi lần đẩy bản mới, tăng số này (và `VER` trong `sw.js`) để máy mọi người hiện dòng cập nhật.
- `index.html`: thêm ô chấm công ở trang Điều hành, mục cài đặt mới, nạp `hp-extra.js`.
- `app-shim.js`: trợ lý AI lấy từ `hp-extra.js` (chỉ máy quản trị).
- `sw.js`: phiên bản v3, không tự chuyển bản mà chờ người dùng chạm.
- `firestore.rules`: thêm `config`, `secret`, `chamcong`.

## Thứ tự triển khai
1. Dán `firestore.rules` mới vào Firebase Console > Firestore > Rules > Publish (làm trước, nếu không ô khóa và chấm công sẽ báo chưa lưu được).
2. Đẩy các tệp trên lên kho `giaangroup-ui/qlda-hp`, nhánh main.
3. Anh Gia Ân mở app, đăng nhập bằng giaangroup@gmail.com. Lần đầu mở, app tự tạo cấu hình chấm công mặc định.

## Khóa Claude (anh Gia Ân tự làm, không gửi khóa qua chat)
1. Vào console.anthropic.com, đăng nhập, nạp tiền và đặt hạn mức chi tiêu hằng tháng (Billing / Limits).
2. Tạo khóa ở mục API keys, chép khóa (bắt đầu bằng sk-ant-).
3. Mở app > Cài đặt > Trợ lý AI Claude > dán khóa > Lưu. App kiểm tra khóa (không tốn tiền) rồi mới lưu.
- Khóa lưu ở Firestore `secret/claude`, chỉ tài khoản quản trị đọc được, không nằm trong mã hay kho GitHub.
- Trợ lý chỉ chạy trên máy quản trị. Máy nhân viên không nhận khóa (đưa khóa cho máy nhân viên là lộ khóa); muốn cả đội dùng chung an toàn thì cần một trạm trung gian giữ khóa.
- Có giới hạn lượt gọi mỗi ngày (mặc định 60) và nút Xóa khóa.

## Chấm công
- Tâm mặc định 10.76778, 106.69172 (theo bản đồ địa chỉ 275E Phạm Ngũ Lão sát vách), bán kính 100 m, giờ vào 08:00, giờ ra 17:00, cho phép trễ 5 phút. Quản trị chỉnh trong Cài đặt, có nút "Lấy vị trí hiện tại làm tâm".
- App lấy GPS một lần lúc bấm, không theo dõi liên tục, không lưu tọa độ, chỉ lưu khoảng cách, sai số GPS, giờ máy chủ.
- Giới hạn: vị trí do điện thoại báo, người rành kỹ thuật có thể giả vị trí; GPS trong nhà có thể lệch vài chục mét.

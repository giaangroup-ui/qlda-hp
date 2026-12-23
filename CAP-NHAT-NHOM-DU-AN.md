# Bản 2026-12-23.2 (sw qlda-hp-v18) — nhóm dự án, chấm công, bộ môn

LUẬT BẢO MẬT (firestore.rules) CÓ ĐỔI: phải dán luật mới vào Firebase trước hoặc cùng lúc đẩy mã.

## 1. Nhóm dự án như nhóm Zalo
- Thành viên (cấp 1) chỉ thấy dự án có tên mình trong danh sách Tham gia; Giám sát, Quản trị, quản trị chính thấy mọi dự án.
- Tin nhắn nhóm dự án: projects/{id}/msgs; tệp kho theo dự án: projects/{id}/kho. Phòng chung, kho chung vẫn ở chat, kho (chỉ room 'chung' / duAn '').
- who/{uid} = {pid}: mỗi người tự ghi thẻ nhân sự của mình (luật kiểm people/{pid}.uid), để luật biết ai tham gia dự án nào.
- Thêm/bỏ người hoặc đổi chủ trì: quản trị chính, Quản trị, chủ trì dự án. Nút "Thêm, bỏ người" ở đầu nhóm chat; thẻ Tổng quan của dự án vẫn có.
- Danh sách tham gia đã lưu luôn gồm chủ trì, người phụ trách gói, người đang nhận việc (app tự bổ sung khi người có quyền lưu dự án; máy anh và Quản trị tự rà khi mở app).
- Một lần: máy anh tự chuyển tin nhắn phòng dự án và tệp kho theo dự án cũ vào trong từng dự án.
- Gộp dự án: chép tin nhắn, tệp sang dự án đích; gộp danh sách tham gia.

## 2. Chấm công
- Vào đến hết 8:10 là đúng giờ; sau 8:10 tính trễ phần vượt 8:10.
- Ra từ 16:50 là đủ giờ; trước 16:50 tính về sớm phần thiếu so với 16:50.
- Vào sau 12:00 là "vào buổi chiều", tính nửa ngày, không tính trễ; app hỏi lại trước khi chấm.
- Ngày công: 1 (vào sáng) / 0,5 (vào chiều, ra trước 12:00, hoặc chỉ có giờ ra). Bảng và CSV có cột Công.
- Tính lại từ giờ thật mỗi lần mở bảng nên các dòng cũ cũng đúng. Cài đặt: Vào trễ không tính, Về sớm không tính, Mốc buổi chiều.

## 3. Bộ môn
- Mỗi gói có thể chia bộ môn (Kiến trúc, Kết cấu, Điện nước, PCCC, Hạ tầng kỹ thuật, Điều hòa thông gió, Dự toán, Nội thất, Cảnh quan): % và người làm.
- Gói CS, TC mặc định 5 bộ môn chính. Tiến độ gói = trung bình các bộ môn.
- Hiện ở Tổng quan (dưới Tuyến dịch vụ) và trong từng gói ở thẻ Gói dịch vụ. Dữ liệu: projects/{id}.goi.{k}.bm.

## 4. Kiến Vàng
- Bay trên cả trang dự án mở to (z-index 45).

Thử: /tmp/t/run38.js (+ hồi quy run25, 27, 29, 31, 32, 33, 35, 36, 37).

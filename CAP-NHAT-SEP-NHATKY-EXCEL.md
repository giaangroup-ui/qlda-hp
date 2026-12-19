# Bản cập nhật 2026-12-19.4: giao việc có giờ, vai trò Sếp, nhật ký công việc, phân công bằng Excel

## Sửa lỗi "Chưa kết nối được kho dữ liệu" / "Đang tải…"
- Nguyên nhân: khi máy đã có dữ liệu lưu sẵn, Firestore gửi bản lưu trên máy trước; nếu máy chủ không có gì mới thì không gửi thêm sự kiện, mà app lại chờ bản từ máy chủ mới thôi "Đang tải". Đã tái hiện được trên trình duyệt giả lập.
- Sửa trong `index.html`: listener dự án và nhân sự dùng includeMetadataChanges; có dữ liệu (kể cả bản lưu trên máy) là hiện ngay, chỉ báo nhẹ "Đang đồng bộ" tới khi máy chủ xác nhận.
- `seed.json`: bỏ hai dự án (VIPESCO, Concept KTX V09) như bản công khai đang chạy, để không đưa tên dự án lên kho công khai.

## Tệp thay đổi so với bản 2026-12-19.2
- `index.html`: giao việc có Bắt đầu và Kết thúc (ngày giờ), lịch hiện việc theo khung giờ; vai trò Sếp (giao việc, xem việc cả đội); tab Nhật ký trong bảng của từng người; khối "Phân công bằng Excel" và "Nhật ký công việc cả đội" ở trang Đội; nút "Cho làm sếp" trong danh sách thành viên.
- `hp-extra.js`: nhật ký công việc, bảng tổng hợp cho sếp (theo người, dự án, tuần, tháng, xuất CSV), nhập, xuất, tải mẫu Excel (thư viện SheetJS 0.20.3 tải từ cdn.sheetjs.com khi bấm nút).
- `app-shim.js`: đọc quyền sếp từ members/{email}.sep; tệp kèm nhật ký gắn nhãn riêng.
- `sw.js`: VER qlda-hp-v4. `version.json`: 2026-12-19.4.
- `mau-phan-cong.xlsx` (mới): mẫu chung có danh sách chọn gói, nhân sự, ưu tiên (không ghi tên dự án vì kho công khai). Trong app, nút "Tải file mẫu" tạo file có sẵn dự án hiện tại.
- `firestore.rules`: CÓ ĐỔI. Thêm hàm isBoss(); sếp đọc, tạo, sửa inbox/{u}/tasks; collection nhatky (người ghi và sếp xem); tệp có scope 'nk' chỉ người gửi và sếp mở được.

## Thứ tự triển khai
1. Dán `firestore.rules` mới vào Firebase Console > Firestore > Rules > Publish.
2. Đẩy các tệp trên lên kho, nhánh main.
3. Anh Gia Ân vào trang Đội > Mời nhập đội > bấm "Cho làm sếp" cạnh email người được làm sếp.

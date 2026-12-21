# Bản 2026-12-21.8 — Rà soát liên thông dữ liệu, tên dự án bắt buộc

## Chỗ lệch tìm được và đã sửa
1. **Tên dự án:** dự án mới tạo mang tên cứng "Dự án mới"; ô tên là chữ to không có nhãn nên trông như tiêu đề không sửa được. Nay có nhãn "Tên dự án", dự án mới để trống tên và báo "bắt buộc"; không đóng được bảng dự án khi chưa có tên. Sửa tên lúc nào cũng được. Dự án mới tự lấy người tạo làm chủ trì.
2. **Tham gia ↔ thẻ cá nhân:** người có tên trong Tham gia mà chưa có việc thì thẻ ghi "Không có việc". Nay thẻ cá nhân có mục **Dự án đang tham gia**, dự án nào chưa có việc thì ghi "chưa có việc" và nhắc bấm + Thêm công việc con. Kiến Vàng cũng nhắc câu này.
3. **Tham gia ↔ thẻ Đội:** thẻ Đội có dòng "Chủ trì a · Tham gia b dự án" và liệt kê "Tham gia · <dự án> · chưa có việc".
4. **Tham gia thiếu khi nhân viên xem:** danh sách Tham gia trước đây dựa vào việc mà người xem thấy được, nhân viên chỉ thấy việc của mình nên thấy thiếu người. Nay mỗi lần giao việc, nhập Excel hoặc tự nạp việc con, người nhận được ghi bền vào Tham gia của dự án; quản trị/giám sát mở app sẽ tự bổ sung cho các việc cũ.
5. **Việc xong ↔ gói ↔ nhật ký dự án:** trước đây đánh dấu xong chỉ đổi việc của người đó. Nay xong (hoặc mở lại) một việc sẽ tích việc con tương ứng trong gói và ghi nhật ký dự án "X xong việc …". Khi mọi việc của gói đã xong, gói tự sang **Chờ duyệt** để quản lý duyệt.
6. **Ý nghĩa các số:** trang Đội có chú thích ngắn: việc đang làm, gói đang làm, chờ duyệt, chưa làm, trễ, Tham gia.

## Đã chạy thử theo luồng thực tế (jsdom)
Tạo dự án (chặn đóng khi chưa tên, gõ tên) → thêm Thi Thi vào Tham gia → thẻ Đội và thẻ cá nhân hiện "Tham gia · … · chưa có việc" → giao việc cho Thi Thi (gói Thiết kế thi công) và Kiệt → Tham gia tự thêm Kiệt → Thi Thi kéo 50% (gói sang Đang làm) → 100% (việc con được tích, nhật ký dự án ghi, gói sang Chờ duyệt) → việc chuyển vào tab Nhật ký → Kiến Vàng nhắc nạp việc. Các bản trước không hồi quy.

Luật Firestore: không đổi. Tệp đổi: index.html, version.json (2026-12-21.8), sw.js (qlda-hp-v16).

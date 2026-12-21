# Bản 2026-12-21.5 — Sửa số gói trang Đội, Tham gia dự án, tải việc 2 tuần, việc con

1. **Số "gói đang làm" trang Đội** trước đây chỉ đếm gói mà người đó là *người phụ trách gói*. Việc giao từ bảng Excel/Kiến Vàng chỉ gán người phụ trách cho người đầu tiên và để gói ở "Chưa làm", nên nhiều người có việc mà 0 gói. Nay đếm theo **gói mình phụ trách + gói có việc mình đang làm**; gói "Chưa làm" mà người đó đã kéo tiến độ việc > 0 tính là đang làm. Khi kéo tiến độ một việc > 0, gói của việc đó tự chuyển "Chưa làm → Đang làm" (ghi nhật ký dự án). Ô đầu đổi tên "việc đang làm" (chỉ đếm việc chưa xong).
2. **Trang dự án, thẻ Tổng quan:** bỏ ô "Mốc chính" (trình duyệt hay tự điền email vào ô này). Thay bằng **Tham gia · N người**: tự gồm chủ trì, người phụ trách gói, người nhận việc của dự án; chủ trì, Quản trị trở lên thêm/bỏ người bằng ô "+ Thêm người". Ô "Ngày mốc" đổi tên "Hạn dự án".
3. **Bảng tải việc** trang Đội: còn 2 cột (Tuần này, Tuần sau), đếm cả gói và việc.
4. **Thẻ cá nhân, tab Việc:** chỉ hiện việc đang làm, có hộp **+ Thêm công việc con** (việc, dự án mình tham gia, gói, bắt đầu, hạn) — tự ghi vào lịch, hộp việc của mình và danh mục việc con của gói. Việc đã xong chuyển vào tab **Nhật ký** (mục "Việc đã xong", bỏ tích được nếu lỡ tay).

Luật Firestore: không đổi so với 2026-12-21.4.
Tệp đổi: index.html, version.json (2026-12-21.5), sw.js (qlda-hp-v13).

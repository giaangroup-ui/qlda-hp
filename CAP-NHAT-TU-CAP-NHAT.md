# Bản 2026-12-21.2 — App tự cập nhật cho mọi người

- Khi có bản mới (version.json đổi hoặc service worker mới), app trên máy mỗi người **tự tải lại**, không cần chạm "cập nhật". Tải lại xong hiện thông báo nhỏ "Đã cập nhật app lên bản …".
- App kiểm tra bản mới mỗi 5 phút, mỗi lần mở lại app hoặc quay lại cửa sổ app.
- **Không làm mất chữ đang gõ:** nếu người dùng đang gõ dở (ô nhập có nội dung chưa gửi), app chờ. Dòng "Có bản mới, app sẽ tự cập nhật khi bạn gõ xong. Chạm để cập nhật ngay" hiện ở cuối màn hình. App thử lại mỗi 15 giây, hoặc cập nhật lúc người dùng chuyển app ra nền.
- Không tải lại liên tục: tối đa một lần tự tải lại mỗi phút.
- sw.js: tự kích hoạt bản mới ngay khi cài xong (skipWaiting), VER qlda-hp-v10.

Lưu ý: máy đang chạy bản cũ (trước 2026-12-21.2) vẫn cần một lần cập nhật theo cách cũ (chạm dòng "Có bản mới" hoặc đóng hẳn app mở lại). Từ bản này trở đi tự động.

## Tệp đổi
hp-extra.js, sw.js, version.json (2026-12-21.2). Không đổi luật Firestore so với 2026-12-21.1.

# Bản 2026-12-21.3 — Kiến Vàng đi khắp màn hình
- Kiến Vàng (nút gọi trợ lý) bò, bay đi tuần khắp màn hình, kể cả thanh bên và đầu trang; chỉ dừng ở chỗ trống, không đứng che nút bấm, ô lịch, thẻ dự án. Ghé việc trễ hạn thì nhắc rồi tự đi tiếp. Chạm vào vẫn mở trợ lý; người dùng chạm gần thì Kiến Vàng né.
- Đi tuần cho quản trị và người có quyền Quản lý (những người thấy nút Kiến Vàng).
- Trước đây máy bật "giảm hiệu ứng" (Windows tắt hiệu ứng động) làm Kiến Vàng và con bọ ở ô logo đứng yên. Nay chỉ dừng khi chọn trong app: Cài đặt › Chuyển động › Giảm chuyển động, hoặc nút "Cho Kiến Vàng nghỉ". Cờ "nghỉ" cũ được bỏ một lần để Kiến Vàng đi lại.
- Tệp đổi: index.html, version.json (2026-12-21.3), sw.js (qlda-hp-v11). Luật Firestore như 2026-12-21.1.

# Bản 2026-12-24.6 — Tự cập nhật im lặng cho mọi máy
- Mỗi lần mở app, máy so `window.__HP_APP_VER` với `version.json`. Lệch bản thì tự tải lại, không hiện dòng "Có bản mới", không toast "Đã cập nhật".
- Đang gõ dở thì chờ; gõ xong hoặc mở lại app thì cập nhật. Giọng đọc đang phát không chặn cập nhật.
- Service worker đăng ký với `updateViaCache: 'none'`. Tệp JS gắn `?v=2026-12-24.6`, SW khớp theo pathname và luôn lấy mạng trước.
- iPhone mở lại từ BFCache cũng kiểm tra bản mới ngay.
- Tệp đổi: `index.html`, `hp-extra.js`, `app-shim.js`, `sw.js` (`qlda-hp-v26`), `version.json` (`2026-12-24.6`). Luật Firestore không đổi.

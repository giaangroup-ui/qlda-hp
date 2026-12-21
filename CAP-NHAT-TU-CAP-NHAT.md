# Bản 2026-12-21.2 — App tự cập nhật cho mọi người

- Khi có bản mới (version.json đổi hoặc service worker mới), app trên máy mỗi người **tự tải lại**, không cần chạm "cập nhật". Tải lại xong hiện thông báo nhỏ "Đã cập nhật app lên bản …".
- App kiểm tra bản mới mỗi 5 phút, mỗi lần mở lại app hoặc quay lại cửa sổ app.
- **Không làm mất chữ đang gõ:** nếu người dùng đang gõ dở (ô nhập có nội dung chưa gửi), app chờ. Dòng "Có bản mới, app sẽ tự cập nhật khi bạn gõ xong. Chạm để cập nhật ngay" hiện ở cuối màn hình. App thử lại mỗi 15 giây, hoặc cập nhật lúc người dùng chuyển app ra nền.
- Không tải lại liên tục: tối đa một lần tự tải lại mỗi phút.
- sw.js: tự kích hoạt bản mới ngay khi cài xong (skipWaiting), VER qlda-hp-v10.

Lưu ý: máy đang chạy bản cũ (trước 2026-12-21.2) vẫn cần một lần cập nhật theo cách cũ (chạm dòng "Có bản mới" hoặc đóng hẳn app mở lại). Từ bản này trở đi tự động.

## Tệp đổi
hp-extra.js, sw.js, version.json (2026-12-21.2). Không đổi luật Firestore so với 2026-12-21.1.

# Bản 2026-12-24.4 — sửa giọng MC trên điện thoại và nút tắt

- **Giọng neural trên điện thoại:** mở khóa loa bằng một thẻ `<audio>` dùng lại sau lần chạm đầu; iPhone phát MP3 neural bằng thẻ này để các câu nối tiếp không bị Safari chặn rồi rơi về giọng máy. Đường dẫn MP3 luôn tính từ thư mục app (`/qlda-hp/voice/...`).
- **Nút tắt / Dừng MC:** dừng ngay mọi đoạn MP3 đang phát, hủy hàng đợi, `speechSynthesis.cancel()`, xóa hẹn giờ cổng chào. Nút MC đổi thành **Dừng** khi đang đọc. Khi đã tắt, bảng tin tự chuyển slide cũng không đọc lại.
- Tệp đổi: `hp-voice.js`, `index.html`, `hp-extra.js`, `sw.js` (`qlda-hp-v24`), `version.json` (`2026-12-24.4`). Luật Firestore không đổi. Linh vật vẫn là Kiến Vàng.

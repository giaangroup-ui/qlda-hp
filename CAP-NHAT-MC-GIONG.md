# Bản 2026-12-24.2 — MC người thật, hai giọng tiếng Việt

- **MC người thật:** bảng tin và cổng chào dùng chân dung MC nữ / MC nam, không còn con ong nhỏ với micro vẽ bằng CSS. Có chuyển động thở nhẹ, vòng sáng và sóng âm khi đang nói, phụ đề câu đang đọc.
- **Hai giọng chọn được:** `Nữ — mềm mại, điệu` và `Nam — trầm ấm, nam tính`. Đổi giọng thì đổi luôn chân dung.
- **Giọng neural cho câu cố định:** cổng chào, mở bản tin, tin không trễ hạn, kết bản tin và câu nghe thử phát MP3 thu bằng giọng HoaiMy (nữ) và NamMinh (nam). Không nhúng khóa API.
- **Bản tin động:** số việc, tên người, hạn nộp vẫn đọc bằng giọng tiếng Việt tốt nhất trên máy, đã bỏ cao độ the thé, tách câu, nghỉ giữa câu, đọc tắt thành lời (PCCC, 7:45, ngày tháng).
- **iPhone:** câu cố định nghe neural như người thật. Nội dung động vẫn phụ thuộc giọng máy (thường là Linh). Nếu máy chỉ có giọng nữ, giọng nam sẽ đọc trầm và chậm hơn, chưa phải giọng nam thu thật.
- Linh vật Kiến Vàng trên nút gọi trợ lý và vườn hoa giữ nguyên. Mũ Noel của linh vật được chỉnh lại dáng và vị trí.
- Tệp đổi: `index.html`, `hp-voice.js`, `app-shim.js`, `sw.js` (`qlda-hp-v22`), `version.json` (`2026-12-24.2`), `mc/`, `voice/`. Luật Firestore không đổi.

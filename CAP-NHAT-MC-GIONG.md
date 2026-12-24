# Bản 2026-12-24.3 — Kiến Vàng đọc bản tin, giọng neural

- **Linh vật giữ nguyên:** cổng chào, màn đăng nhập và bảng tin dùng lại Kiến Vàng và các linh thú trong `icons/`. Không dùng ảnh MC nam hay MC nữ.
- **Chuyển động:** Kiến Vàng thở nhẹ khi đứng yên, gật nhẹ khi đang nói, có vòng sáng và sóng âm. Mũ Noel đặt trên đầu linh vật. Trên điện thoại, linh vật nằm thành hàng dưới bảng tin, không che chữ.
- **Hai giọng:** `Nữ — mềm mại, điệu` và `Nam — trầm ấm, nam tính`. Đổi giọng không đổi hình linh vật, chỉ hiện nhãn Nữ hoặc Nam.
- **Giọng neural:** câu chào cổng, mở bản tin, ngày tháng, số việc trễ, hạn 7 ngày, tin chưa đọc, phần trăm tiến độ và câu kết được thu bằng HoaiMy (nữ, chậm hơn, cao độ mềm) và NamMinh (nam, chậm hơn, thấp hơn). Các đoạn được phát nối tiếp, có khoảng nghỉ ngắn.
- **Phần còn đọc bằng giọng máy:** tên việc, tên người, tên dự án, tên phòng chat và tiêu đề văn bản pháp luật, vì các câu này đổi theo dữ liệu thật.
- Tệp đổi: `index.html`, `hp-voice.js`, `app-shim.js`, `sw.js` (`qlda-hp-v23`), `version.json` (`2026-12-24.3`), `voice/`. Luật Firestore không đổi.

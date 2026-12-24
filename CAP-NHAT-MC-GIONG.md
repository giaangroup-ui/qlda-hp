# Bản 2026-12-24.5 — giọng neural 100% qua qlda-tts

- **Linh vật giữ nguyên:** cổng chào, màn đăng nhập và bảng tin dùng lại Kiến Vàng và các linh thú trong `icons/`. Không dùng ảnh người.
- **Hai giọng neural:** `Nữ — mềm mại, điệu` là Hoài My, `Nam — trầm ấm, nam tính` là Nam Minh.
- **Câu cố định:** cổng chào, ngày tháng, số việc, câu kết vẫn phát MP3 đã thu sẵn trong `voice/`.
- **Câu động:** tên việc, tên người, tên dự án, tin pháp luật, lời Kiến Vàng, nghe thử đều gọi `qlda-tts` trên Supabase, cùng hai giọng trên. App tách câu, tải trước câu kế, lưu MP3 vào Cache Storage `qlda-tts-cache-v1`.
- **Không còn giọng máy:** không gọi `speechSynthesis.speak`. Mất mạng hoặc TTS lỗi thì im lặng.
- **Tắt tiếng / Dừng:** tăng `speechRunId`, hủy mọi `fetch` đang chạy, dừng thẻ `<audio>`, xóa hàng đợi. Khi đang tắt, lời chào tự động không phát.
- **Trợ lý AI:** ngữ cảnh Firestore gồm việc mở, việc trễ, hạn, người nhận, phần trăm tiến độ. Câu trả lời bám dữ liệu thật, viết sẵn để đọc thành tiếng.
- Tệp đổi: `hp-voice.js`, `index.html`, `hp-extra.js`, `app-shim.js`, `sw.js` (`qlda-hp-v25`), `version.json` (`2026-12-24.5`). Luật Firestore không đổi.

# Bản 2026-12-24.8 — giọng liền mạch, AI tích hợp, bản tin pháp luật tự nạp
- `hp-voice.js` gom câu ngắn thành đoạn 260–400 ký tự, chỉ ngắt ở `. ! ? ;`. Trong lúc phát đoạn hiện tại, app tải và giải mã sẵn 1 đoạn kế. Cache bộ nhớ ~40 đoạn đã giải mã. Tắt tiếng / Dừng cắt ngay `AudioBufferSourceNode`, thẻ `<audio>` và mọi `fetch`.
- Trợ lý AI mặc định gọi `qlda-ai`, bật sẵn cho cả đội. Trạm Cloudflare trong Cài đặt vẫn được ưu tiên nếu đã nối.
- Bản tin **Văn bản pháp luật mới** tự nạp `qlda-law` lúc mở app, lưu máy 6 giờ, gộp với Firestore mà không đè văn bản người dùng đã thêm.
- Tự cập nhật im lặng giữ nguyên. `version.json` = `2026-12-24.8`, `sw.js` `VER` = `qlda-hp-v28`. Luật Firestore không đổi.

# Bản 2026-12-24.7 — giọng neural trên iPhone Safari và PWA
- `hp-voice.js` tách câu bằng vòng lặp, không dùng lookbehind `(?<=` / `(?<!`. Regex tiền tệ dùng `(?![A-Za-zÀ-ỹ])` để Safari cũ parse được cả file, `window.HPVoice` luôn có mặt.
- Tải `qlda-tts` từng câu: phát xong câu hiện tại rồi mới tải trước đúng 1 câu kế. Không còn 4–5 request cùng lúc.
- iPhone: mở khóa `AudioContext` ngay lúc chạm, phát MP3 bằng `decodeAudioData` + `AudioBufferSourceNode`, lỗi thì mới dùng thẻ `<audio>`. **Tắt tiếng / Dừng** cắt cả hai đường phát và hủy fetch.
- `sw.js`: chỉ trả `index.html` khi `request.mode === 'navigate'`. Không cache response lỗi. `VER` = `qlda-hp-v27`.
- Header Bảng tin trên máy 360–390px: giờ/ngày bị cắt gọn, không đè nút **MC**.
- Tự cập nhật im lặng giữ nguyên. `version.json` = `2026-12-24.7`. Luật Firestore không đổi.

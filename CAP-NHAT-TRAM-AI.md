# Bản cập nhật 2026-12-19.6: trợ lý AI Claude cho cả đội qua trạm Cloudflare

- Trợ lý AI và Kiến Vàng gọi Claude qua trạm Cloudflare Worker (mã ở /mnt/project-files/qlda-hp-ai-tram/worker.js, không đưa lên kho này).
  Khóa Claude nằm trong mục bí mật CLAUDE_KEY của Worker, không nằm trong app hay kho công khai.
- Cả đội dùng được (trước chỉ máy quản trị). Trạm kiểm tra phiên đăng nhập và danh sách members, đếm lượt mỗi người và cả đội mỗi ngày.
- Cài đặt (quản trị): mục "Trợ lý AI Claude cho cả đội": địa chỉ trạm, mô hình (Opus 5.5 / Sonnet 5.5 / Haiku 5.5), lượt mỗi người, lượt cả đội, bật/tắt, Kiểm tra trạm.
  Cổng khóa Claude riêng cũ giữ lại làm dự phòng, thu gọn trong "Cách dự phòng".
- Khi người không phải quản trị dùng, lời dặn hệ thống cho AI biết tên người đang dùng để xưng hô đúng.

## Tệp thay đổi so với bản 2026-12-19.5
- hp-extra.js: chế độ trạm (loadAic, callTram, tramTest, aiSave, aiTest), cài đặt mới.
- index.html: chữ báo khi AI tắt (không còn "chỉ chạy trên máy anh Gia Ân").
- firestore.rules: thêm match /aiuse/{id} (chỉ được tăng n từng 1). Cần dán vào Firebase Rules.
- version.json 2026-12-19.6, sw.js VER qlda-hp-v7.

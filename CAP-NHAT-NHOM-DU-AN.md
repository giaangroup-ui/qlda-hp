# Bản 2026-12-23.2 (sw qlda-hp-v18) — nhóm dự án, chấm công, bộ môn

LUẬT BẢO MẬT (firestore.rules) CÓ ĐỔI: phải dán luật mới vào Firebase trước hoặc cùng lúc đẩy mã.

## 1. Nhóm dự án như nhóm Zalo
- Thành viên (cấp 1) chỉ thấy dự án có tên mình trong danh sách Tham gia; Giám sát, Quản trị, quản trị chính thấy mọi dự án.
- Tin nhắn nhóm dự án: projects/{id}/msgs; tệp kho theo dự án: projects/{id}/kho. Phòng chung, kho chung vẫn ở chat, kho (chỉ room 'chung' / duAn '').
- who/{uid} = {pid}: mỗi người tự ghi thẻ nhân sự của mình (luật kiểm people/{pid}.uid), để luật biết ai tham gia dự án nào.
- Thêm/bỏ người hoặc đổi chủ trì: quản trị chính, Quản trị, chủ trì dự án. Nút "Thêm, bỏ người" ở đầu nhóm chat; thẻ Tổng quan của dự án vẫn có.
- Danh sách tham gia đã lưu luôn gồm chủ trì, người phụ trách gói, người đang nhận việc (app tự bổ sung khi người có quyền lưu dự án; máy anh và Quản trị tự rà khi mở app).
- Một lần: máy anh tự chuyển tin nhắn phòng dự án và tệp kho theo dự án cũ vào trong từng dự án.
- Gộp dự án: chép tin nhắn, tệp sang dự án đích; gộp danh sách tham gia.

## 2. Chấm công
- Vào đến hết 8:10 là đúng giờ; sau 8:10 tính trễ phần vượt 8:10.
- Ra từ 16:50 là đủ giờ; trước 16:50 tính về sớm phần thiếu so với 16:50.
- Vào sau 12:00 là "vào buổi chiều", tính nửa ngày, không tính trễ; app hỏi lại trước khi chấm.
- Ngày công: 1 (vào sáng) / 0,5 (vào chiều, ra trước 12:00, hoặc chỉ có giờ ra). Bảng và CSV có cột Công.
- Tính lại từ giờ thật mỗi lần mở bảng nên các dòng cũ cũng đúng. Cài đặt: Vào trễ không tính, Về sớm không tính, Mốc buổi chiều.

## 3. Bộ môn
- Mỗi gói có thể chia bộ môn (Kiến trúc, Kết cấu, Điện nước, PCCC, Hạ tầng kỹ thuật, Điều hòa thông gió, Dự toán, Nội thất, Cảnh quan): % và người làm.
- Gói CS, TC mặc định 5 bộ môn chính. Tiến độ gói = trung bình các bộ môn.
- Hiện ở Tổng quan (dưới Tuyến dịch vụ) và trong từng gói ở thẻ Gói dịch vụ. Dữ liệu: projects/{id}.goi.{k}.bm.

## 4. Kiến Vàng
- Bay trên cả trang dự án mở to (z-index 45).

Thử: /tmp/t/run38.js (+ hồi quy run25, 27, 29, 31, 32, 33, 35, 36, 37).

# Bản 2026-12-23.3 (sw qlda-hp-v19) — sửa màu khung bộ môn
- Khung "Tiến độ các bộ môn" dùng màu nền, chữ theo giao diện (tối/sáng), không còn nền trắng chữ trắng.
- Trên điện thoại: tên bộ môn và nút × một dòng, thanh kéo một dòng, chọn người làm một dòng.
- Kiến Vàng chọn chỗ đứng sao cho bóng nói không che tiêu đề, khung bộ môn, đầu nhóm chat.
- Luật bảo mật không đổi so với bản 2026-12-23.2.
- Vườn hoa AI: mỗi người gắn vào con vật vẽ sẵn trong tranh ứng với linh vật của mình (GPAINT tọa độ theo % ảnh, GPMAP linh vật → con trong tranh); nhãn tên đặt trên đầu con đó, bấm vào con đó mở bảng việc; không còn đầu linh vật cắt rời chồng lên tranh. Kiến Vàng gắn vào con kiến chúa đội vương miện. Ai có linh vật không có trong tranh (hoặc trùng con đã có người) thì vẫn hiện linh vật toàn thân đứng trên đất. Khi đang nói trong buổi bàn, con trong tranh sáng viền thay vì chạy ra giữa.
- Vườn hoa: 4 hộp chủ đề (Họp giao ban, Ai đang quá tải?, Kịp hạn tuần này?, Cải tiến quy trình) và "Cả vườn bàn ngay" chạy được cả khi chưa nối trạm AI: gLocal() dựng cuộc bàn từ số liệu thật (việc, gói, hạn, tải), Kiến Vàng chốt; có đề xuất việc để anh duyệt giao.
- Mic: app-shim dictation dùng Web Speech API tiếng Việt (vi-VN, có chữ tạm khi đang nói). Nút mic hiện ở ô viết cho Kiến Vàng, phòng chat, vườn. Ở hộp Kiến Vàng, nói xong ngừng là tự gửi, Kiến Vàng trả lời bằng giọng. Trình duyệt không có nhận giọng thì vẫn dùng mic bàn phím.

# Bản 2026-12-23.4 (sw qlda-hp-v20) — Kiến Vàng làm trợ lý giám sát
- kvLocal viết lại: tìm người trong câu (kvWho: họ tên, 2 chữ cuối, chữ cuối; bỏ dấu; chữ ngắn chỉ nhận khi có anh/chị/em/bạn đứng trước). Hỏi về một người → kvPerson: việc đang làm (dự án, gói, %, hạn/trễ), gói phụ trách, việc xong hôm nay. Thành viên chỉ xem việc của mình.
- Ý định mới: tóm tắt/tình hình (kvTeamFull), quá tải (kvLoad), tuần này (kvWeek), trễ hạn (kvLateTeam), đã xong hôm nay. Anh hỏi "hôm nay có việc gì" mà không có việc riêng → báo cả đội. Chào anh bằng "anh" thay vì "Ân".
- Không hiểu: hỏi lại mỗi lần một kiểu, gợi ý tên người thật trong đội, không lặp câu vừa nói.
- Trạm AI: lời dặn thêm vai trợ lý giám sát, tối đa 90 chữ.
- Mic: mỗi lần bấm một câu (continuous = false), lấy phương án nhận giọng tin cậy nhất; Safari tự dừng khi ngừng nói rồi tự gửi.
- Vườn hoa: các con có tên cử động ngay trong tranh (mảnh cắt đúng con từ tranh, viền mờ, đặt trùng lên con vẽ sẵn): bay lượn (ong, bướm, chuồn chuồn, đom đóm), bò đi, chạy, nhảy (châu chấu), đu tơ (nhện), uốn mình (sâu, giun, rết); thỉnh thoảng đi một quãng ngắn rồi về chỗ. Bật Giảm chuyển động thì đứng yên.
- Mùa lễ (theo ngày trên máy): Giáng sinh 1 đến 26/12 — tuyết rơi khắp các trang, dây đèn nhấp nháy dưới thanh đầu trang, mũ Noel cho Kiến Vàng, lời chúc Noel ở trang Điều hành (ẩn được). Tết Dương lịch 31/12 đến 2/1 — pháo hoa khi mở app (lần đầu trong ngày 15 giây), dòng "Chúc mừng năm mới", lời chúc năm mới; nếu đang mở app lúc 0 giờ ngày 1/1 thì bắn pháo hoa một phút. Cài đặt có mục "Trang trí theo mùa" để tắt.

# Bản 2026-12-24.1 (sw qlda-hp-v21) — Noel đêm đông
- Tệp mới: noel.webp (1600 px), noel-s.webp (900 px, cho điện thoại) — ảnh quảng trường Giáng sinh anh Gia Ân gửi.
- Mùa lễ bật nền đêm: html.xnight ép giao diện tối, nền ảnh cố định (#xbg) có lớp tối để chữ rõ; thanh đầu, thanh dưới, trang dự án mờ kính; cổng chào dùng ảnh Noel.
- Sao lấp lánh trên trời, tuyết rơi sáng hơn (một phần bông tuyết chớp), dây đèn chớp nháy.
- Mũ Noel cho mọi linh vật (crit() bọc mũ khi mùa Noel, trừ hình rất nhỏ), các con trong tranh vườn đội mũ đúng đầu và cử động theo.
- Nhạc Noel tự phát, mặc định bật: Jingle Bells, Silent Night, We Wish You a Merry Christmas (giai điệu đã hết bản quyền, app tự chơi bằng Web Audio, không dùng bản thu). Thử phát ngay lúc mở; máy chặn thì phát ở lần chạm/bấm/gõ đầu tiên. Nút nốt nhạc cạnh nút Cài đặt để tắt/bật (nhớ theo máy). Nút Tắt tiếng ở cổng chào cũng tắt nhạc.
- Nhắc chấm công bằng thông báo điện thoại (gộp vào 2026-12-24.1): firebase-messaging-compat; hp-extra pushLoad/pushBox/pushAsk/pushToken (mã máy ở push/{uid}); sw.js nhận push + chạm mở app; Cài đặt có ô Khóa Web Push (config/push.vapid). LUẬT BẢO MẬT ĐỔI: thêm match /push/{u}.
- Trạm nhắc: /mnt/project-files/qlda-hp-nhac/worker.js (Cloudflare Worker, lịch 45 0 * * MON-SAT và 45 9 * * MON-SAT = 7:45, 16:45 giờ VN (anh đổi 24/12); bỏ qua ai đã chấm công; xóa mã máy hết hạn) và HUONG-DAN.md. Thư mục này không đưa lên kho công khai.

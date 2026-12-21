# Bản 2026-12-21.4 — Phân quyền nhiều cấp, chức vụ, Kiến Vàng cho mọi người

## Bảng phân quyền
| Cấp | Được làm |
|---|---|
| Quản trị chính | Anh Gia Ân. Toàn quyền, cấp quyền, xóa/chặn tài khoản, sửa tên và chức vụ. |
| Quản trị | Mở Kiến Vàng giao việc cho người **dưới cấp** (Giám sát, Thành viên), nhập Excel phân công, theo dõi việc và nhật ký toàn app, duyệt gói. |
| Giám sát | Xem, theo dõi mọi dự án, việc và nhật ký cả đội, duyệt gói. Không giao việc mới. (Trước gọi là "Quản lý/Sếp".) |
| Thành viên | Làm việc được giao, cập nhật tiến độ, ghi nhật ký của mình, gửi gói chờ duyệt. |

- Bảng này hiện ở trang Đội › Mời nhập đội › "Bảng phân quyền", và trong Cài đặt › Vai trò và quyền.
- Quản trị chính đổi cấp bằng ô **Cấp** ở từng dòng thành viên (Thành viên / Giám sát / Quản trị). Người dùng xin cấp Giám sát hoặc Quản trị trong Cài đặt; anh bấm Duyệt / Từ chối.
- **Chức vụ** (vd. P.Giám đốc): quản trị chính ghi ở hồ sơ người đó (Sửa tên › ô Chức vụ). Thẻ trang Đội hiện tên đầy đủ, chức vụ (hoặc chức danh), nhãn cấp và trạng thái gắn tài khoản.

## Kiến Vàng
- Mọi người đều thấy Kiến Vàng đi tuần khắp màn hình.
- Chạm vào: Quản trị trở lên mở bảng giao việc (chỉ chọn được người dưới cấp); người khác nghe Kiến Vàng nhắc việc của mình.
- Kiến Vàng nhắc việc trên app của từng người: số việc đang làm, việc trễ hạn, việc sắp đến hạn (3 ngày), tiến độ từng việc; thỉnh thoảng nói câu động viên (15 câu, không lặp liền).
- Tự nhắc lúc mở app, sau đó cách nhau ít nhất 2 giờ 30, tối đa 4 lần mỗi ngày. Cài đặt › Kiến Vàng: "Nhắc việc vài lần mỗi ngày / Chỉ khi chạm vào", "Đọc thành tiếng / Chỉ hiện chữ".
- Trình duyệt chỉ cho đọc thành tiếng sau khi người dùng chạm vào app một lần; lần nhắc lúc mới mở app hiện chữ trước, đọc khi người dùng chạm.

## Luật Firestore (CẦN DÁN LẠI)
- `lv()`: 4 quản trị chính, 3 `members.cap == 'qt'`, 2 `cap == 'gs'` hoặc `sep == true`, 1 thành viên. `isBoss()` = lv ≥ 2.
- `caps/{uid}` (cấp theo uid): cả đội đọc, chỉ quản trị chính ghi.
- `inbox/{u}/tasks`: đọc lv ≥ 2; cập nhật lv ≥ 2 và người nhận dưới cấp; **tạo việc mới chỉ lv ≥ 3 và người nhận dưới cấp** (hoặc hộp chờ `cho`).
- `members/{e}`: tự sửa chỉ `xinQL, xinCap, sep, cap`, với `sep` false và `cap` rỗng (chỉ hạ cấp, không tự nâng).

## Tệp đổi
index.html, app-shim.js, firestore.rules, version.json (2026-12-21.4), sw.js (qlda-hp-v12).

## Đã kiểm tra (jsdom)
Cấp Quản trị cho PGĐ, duyệt Giám sát, caps ghi đúng; PGĐ chỉ giao được cho người dưới cấp (không có anh, không có chính mình); thẻ hiện tên đầy đủ, chức vụ, nhãn cấp; thành viên chạm Kiến Vàng nghe nhắc việc, không mở bảng giao việc; tự nhắc lúc mở app. Các bản trước (đăng nhập, chặn, sửa tên, duyệt gói, tự cập nhật, Kiến Vàng đi tuần, Excel, bảng ngày) không hồi quy.

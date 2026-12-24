# QLDA Hợp Phát – đưa bản độc lập lên GitHub Pages (làm bằng điện thoại)

Trang web chạy trên **GitHub Pages** (miễn phí, kho để công khai), dữ liệu và đăng nhập Google chạy trên **Firebase gói Spark**
(miễn phí, chỉ Authentication và Cloud Firestore, không Functions, không Storage, không bật thanh toán).
Địa chỉ app sau khi xong: `https://giaangroup-ui.github.io/qlda-hp/`

Thư mục này là **nội dung gốc của kho** `giaangroup-ui/qlda-hp` (đẩy nguyên các file ở đây lên nhánh `main`).

## Phần anh Gia Ân làm trên Safari (iPhone)

### 1. Tạo dự án Firebase
1. Mở https://console.firebase.google.com, đăng nhập `giaangroup@gmail.com`.
2. **Tạo dự án** (Create a project), tên `QLDA Hop Phat`. Có thể tắt Google Analytics. Gói mặc định là **Spark**, không nâng cấp.

### 2. Tạo web app và chép cấu hình
1. Trong dự án, bấm biểu tượng **</>** (Add app → Web), đặt tên `QLDA HP Web`. **Không** chọn Firebase Hosting.
2. Màn hình hiện đoạn `const firebaseConfig = { apiKey: ..., authDomain: ..., projectId: ..., storageBucket: ..., messagingSenderId: ..., appId: ... }`.
   Chép nguyên đoạn đó gửi cho Claude trong kênh app-qlda. (Các khóa này là khóa công khai của web app, không phải mật khẩu; quyền đọc ghi do luật bảo mật quyết định.)
   Nếu lỡ đóng: **Project settings** (bánh răng) → **General** → **Your apps** → **SDK setup and configuration** → **Config**.

### 3. Bật đăng nhập Google
1. **Build → Authentication → Get started**.
2. Tab **Sign-in method** → **Google** → bật **Enable** → chọn email hỗ trợ `giaangroup@gmail.com` → **Save**.
3. Tab **Settings → Authorized domains → Add domain** → gõ `giaangroup-ui.github.io` → **Add**.

### 4. Tạo Cloud Firestore
1. **Build → Firestore Database → Create database**.
2. Vị trí: **asia-southeast1 (Singapore)**. Chế độ: **Production mode**.
3. Sau khi tạo xong, mở tab **Rules**, xóa hết nội dung cũ, dán toàn bộ file `firestore.rules` trong thư mục này → **Publish**.

### 5. Tạo kho GitHub trống
1. Mở https://github.com/new (đăng nhập tài khoản `giaangroup-ui`).
2. Repository name: `qlda-hp`, chọn **Public** (GitHub Pages miễn phí cần kho công khai), không thêm README → **Create repository**.

## Phần Claude làm sau khi có cấu hình và kho

6. Dán cấu hình của bước 2 vào `firebase-config.js` (các ô `apiKey`, `authDomain`, `projectId`, `storageBucket`, `messagingSenderId`, `appId`).
7. Đẩy toàn bộ thư mục này lên nhánh `main` của `giaangroup-ui/qlda-hp` (có file `.nojekyll`).
8. Bật Pages: **Settings → Pages → Source: Deploy from a branch → Branch: main / (root) → Save**,
   hoặc qua API `POST /repos/giaangroup-ui/qlda-hp/pages` với `{"source":{"branch":"main","path":"/"}}`.
   Chờ 1–3 phút, mở `https://giaangroup-ui.github.io/qlda-hp/`.

## Dùng lần đầu

9. Anh mở link, bấm **Đăng nhập bằng Google** bằng `giaangroup@gmail.com`. Lần đầu app tự nạp 7 nhân sự và 2 dự án (VIPESCO, Concept KTX V09) từ `seed.json`.
10. Vào **Đội → Mời nhập đội**, gõ email Google của từng người để cho phép họ vào, rồi bấm **Chép lời mời gửi Zalo**.
11. Cài lên màn hình iPhone/iPad: mở link bằng **Safari** → nút **Chia sẻ** → **Thêm vào Màn hình chính**.
    Android, máy tính: mở bằng Chrome/Edge → **Cài đặt ứng dụng**.

## Cập nhật về sau
Sửa file trong kho, đẩy lên `main`; GitHub Pages tự cập nhật sau 1–3 phút. Đổi luật bảo mật thì dán lại `firestore.rules` ở tab Rules → Publish.

## Lưu ý
- **Đăng nhập trên iPhone**: app mở cửa sổ đăng nhập Google (popup). Nếu Safari chặn cửa sổ bật lên, vào **Cài đặt → Safari → Chặn cửa sổ bật lên** tắt tạm, hoặc đăng nhập một lần trong Safari rồi mới thêm vào màn hình chính.
- **Trợ lý AI**: bản độc lập không gọi được Claude. Kiến Vàng vẫn nhận giao việc bằng câu gõ hoặc mic bàn phím (bộ đọc câu chạy trên máy); vườn không tự bàn chuyện; trợ lý soạn thảo báo cáo chỉ có ở bản trên Claude.
- **Giọng đọc**: giọng neural Hoài My / Nam Minh. Câu cố định phát MP3 trong `voice/`; câu động gọi Edge Function `qlda-tts`.
- **Tệp đính kèm**: lưu nhiều mảnh trong Firestore, tối đa 8 MB mỗi tệp, ảnh lớn tự nén; mở tệp cần mở app và đăng nhập trên máy đó.
- **Dữ liệu**: kho mới, tách khỏi bản trên Claude. Tin pháp luật (`lawNews`) cùng cấu trúc; chỉ tài khoản quản trị ghi được.
- **Hạn mức miễn phí Firestore**: 1 GiB lưu trữ, 50.000 lượt đọc và 20.000 lượt ghi mỗi ngày. Vượt thì Firebase tạm chặn đến hôm sau, **không tự tính tiền** ở gói Spark.
- **Kho công khai**: mã app ai cũng xem được, nhưng **dữ liệu** nằm trong Firestore và chỉ người có email trong danh sách đội mới đọc được.

# 🔐 Secret Vault — Két Sắt Ảnh & Video Mã Hóa

Ứng dụng web tĩnh 100% chạy trên trình duyệt: mã hóa ảnh/video bằng **AES-GCM 256-bit** ngay trên thiết bị trước khi lưu lên **Google Drive** của bạn. Không có server trung gian — Google chỉ nhìn thấy các file `.enc` vô nghĩa, nằm trong một thư mục ẩn mà chỉ app này đọc được.

## Mô hình bảo mật: MasterKey, bọc bằng PIN và passphrase

Thứ **thực sự** mã hóa ảnh của bạn là một **MasterKey ngẫu nhiên 256-bit** — nó không được dẫn xuất từ PIN hay passphrase. PIN và passphrase chỉ **bọc** MasterKey lại, theo hai đường độc lập:

```
MasterKey = 32 bytes ngẫu nhiên     → mã hóa ảnh/video/index
SecretKey = 32 bytes ngẫu nhiên     → yếu tố "thiết bị", cache ở localStorage

pinKey  = PBKDF2(SecretKey ‖ PIN, salt, 310.000 vòng)
passKey = PBKDF2(passphrase,      salt, 310.000 vòng)

pin.ct             = AES-GCM(MasterKey, pinKey)     ← mở két hàng ngày
recovery.master.ct = AES-GCM(MasterKey, passKey)    ← để đặt lại PIN
recovery.secret.ct = AES-GCM(SecretKey, passKey)    ← để lấy chìa khóa ở trình duyệt mới
```

- Khi tạo két, app sinh MasterKey và SecretKey, bọc chúng như trên rồi cất lên Drive dưới dạng `keyring.enc`. Bạn **không phải tải file backup nào cả**.
- Hàng ngày bạn chỉ gõ **PIN** — SecretKey đã nằm sẵn trong `localStorage` của trình duyệt.
- Trên trình duyệt mới, app đọc `keyring.enc`, nhận ra bạn là user cũ, hiện **câu hỏi gợi ý** bạn đã đặt và xin passphrase. Gõ đúng một lần là xong, sau đó chỉ cần PIN.
- **Đổi PIN** chỉ là bọc lại MasterKey bằng `pinKey` mới. Ảnh và video **không bị mã hóa lại** — két 5GB hay 5MB đều đổi PIN nhanh như nhau.
- **Quên PIN** thì gõ passphrase để đặt PIN mới, dữ liệu nguyên vẹn.

### PIN là chốt cửa, passphrase mới là bí mật thật

Đừng để con số 310.000 vòng PBKDF2 làm bạn yên tâm nhầm chỗ. PIN 6 chữ số chỉ có 10⁶ tổ hợp — kẻ đã lấy được `keyring.enc` **và** SecretKey thì thử hết bằng GPU trong vài phút. PIN bảo vệ bạn trước người cầm điện thoại bạn lên xem, **không** bảo vệ bạn trước kẻ có file trên Drive.

Thứ chặn kẻ đó là **passphrase**. Hãy đặt nó dài, và đặt bằng cả một câu.

> ⚠️ **Câu hỏi gợi ý được lưu không mã hóa.** Nó phải đọc được *trước khi* có passphrase, nên bất kỳ ai đọc được `keyring.enc` cũng đọc được câu hỏi. Đừng viết câu mà người khác suy ra được đáp án.

> ⚠️ **Quên passphrase mà đổi trình duyệt = mất toàn bộ dữ liệu vĩnh viễn.** `recovery` là nơi duy nhất trên đời còn giữ SecretKey, và passphrase là thứ duy nhất mở được nó. Vì thế passphrase **không đổi được** sau khi tạo két. Không ai khôi phục được, kể cả Google.

## Dữ liệu nằm ở đâu

Tất cả trong `appDataFolder/.topsecret/` — thư mục ẩn của Drive:

| File | Nội dung |
|---|---|
| `keyring.enc` | MasterKey và SecretKey đã bọc, salt, câu hỏi gợi ý |
| `index.enc` | Danh mục két (tên file, mimeType, IV...), đã mã hóa |
| `<uid>_orig.enc` | File gốc đã mã hóa |
| `<uid>_thumb.enc` | Thumbnail đã mã hóa |

App chỉ xin **đúng một scope**: `drive.appdata`. Đây là quyền hẹp nhất Google cấp cho Drive — app không đọc nổi bất kỳ file nào khác của bạn, và điều đó **do Google cưỡng chế ở tầng API**, không phải app tự hứa. Kể cả khi code có lỗ hổng, nó vẫn không với tới ảnh hay tài liệu ngoài thư mục ẩn của chính nó.

Trên màn hình xin quyền, Google hiện đúng dòng:

> View and manage the app's own configuration data in your Google Drive

Câu chữ này do Google viết cứng cho scope, **không sửa được** và không nhắc tên `.topsecret` — vì `.topsecret` là thư mục do app tự tạo *bên trong* appDataFolder, Google không biết tới nó. Thứ duy nhất bạn kiểm soát được trên màn hình đó là **tên app và logo** (OAuth consent screen → Branding).

`drive.appdata` thuộc nhóm **non-sensitive**: chỉ cần basic OAuth verification, không phải security assessment như `drive` hay `drive.readonly`.

> 💡 Nếu OAuth consent screen của bạn còn sót scope `drive.file` từ phiên bản cũ, **hãy xóa nó đi**. Code không dùng nữa, nhưng nếu còn khai báo thì màn hình consent vẫn hiện thêm dòng *"Create new Drive files, or modify existing files..."* — đúng thứ làm người dùng mất yên tâm.

Đổi lại, hãy hiểu rõ ba hệ quả:

- Bạn **không nhìn thấy** các file này trong giao diện Drive. Không backup tay được.
- Chúng vẫn **ăn dung lượng** tài khoản Drive của bạn.
- Chúng **gắn chặt với `CLIENT_ID`**. Đổi OAuth client là mất đường vào toàn bộ két — dữ liệu thành mồ côi, chỉ xóa được qua **Drive → Settings → Manage apps → Delete hidden app data**.

## Cài đặt

### Bước 1 — Google Cloud Console

1. Vào [Google Cloud Console](https://console.cloud.google.com/) → tạo project mới.
2. **APIs & Services → Library** → tìm **Google Drive API** → **Enable**.
3. **OAuth consent screen** → điền tên app, email → thêm scope `.../auth/drive.appdata` (app chỉ truy cập được thư mục dữ liệu ẩn của chính nó).
   - Ở chế độ **Testing**: thêm email của bạn vào **Test users** (nếu chỉ mình bạn dùng thì để Testing là đủ, khỏi cần Google verification).
4. **Credentials → Create Credentials → OAuth client ID**:
   - Application type: **Web application**
   - **Authorized JavaScript origins** (không cần redirect URI):
     - `https://<username>.github.io`
     - `http://localhost:9999` (để test cục bộ)
5. Copy **Client ID**, dán vào biến `CLIENT_ID` đầu phần `<script>` trong `index.html`.

### Bước 2 — Test cục bộ

```
npx serve -l 9999
```

Mở `http://localhost:9999`, thử toàn bộ luồng: kết nối Google → tạo két → upload → xem/tải/xóa → khóa → mở lại bằng PIN. Rồi mở **cửa sổ ẩn danh** và kiểm tra luồng khôi phục bằng passphrase.

### Bước 3 — Deploy lên GitHub Pages

1. Tạo repository **Public** trên GitHub (ví dụ `secret-vault`), push toàn bộ thư mục này lên branch `main`.
2. Vào **Settings → Pages** → Build and deployment → Source: chọn **GitHub Actions**.
3. Workflow `.github/workflows/deploy.yml` sẽ tự chạy mỗi lần push. Xem tiến trình ở tab **Actions**.
4. App chạy tại: `https://<username>.github.io/secret-vault/`

## Giới hạn hiện tại

- File tối đa **200MB**/mục (mã hóa thực hiện trọn trong RAM).
- Access token Google hết hạn sau ~1 giờ — app tự xin lại khi cần (có thể hiện popup).
- Xóa dữ liệu trình duyệt sẽ xóa SecretKey khỏi máy → cần gõ lại passphrase khôi phục một lần.
- **Đổi được PIN** (nút 🔑 trong két, hoặc "Quên PIN?" ở màn mở khóa). **Không đổi được passphrase** và câu hỏi gợi ý.
- App chỉ đọc `keyring.enc` **định dạng v3**. Két tạo bằng các bản trước — kể cả bản v2 dùng blob `check` — **không có đường nâng cấp tự động**; app sẽ báo lỗi và bạn phải tạo két mới.
- Két đời đầu (`secret_vault_config.json`, `secret_vault_index.enc` và các `*.enc` ở root My Drive) cũng không tương thích: Google không cho chuyển file có sẵn vào appDataFolder. Xóa tay các file cũ đó.

# Kế hoạch nâng cấp `notes-app`: Google Drive + cây thư mục + PIN toàn cục + mã hóa chọn lọc

> Trạng thái: **ĐÃ TRIỂN KHAI** (18/07/2026). `npm run build` sạch, `tsc --noEmit` sạch.
> Còn lại một việc chưa làm: hàng đợi ghi offline hiện nằm trong RAM, đóng tab là mất —
> bảng Dexie `pending` đã khai báo sẵn nhưng chưa dùng. Xem §13.
>
> Hai chỗ triển khai khác plan, có chủ đích:
> - Quan hệ cha–con chỉ lưu bằng `parentId`, bỏ mảng `children` (hai nguồn sự thật dễ lệch).
> - Thêm `src/actions.ts` (tầng ghép repo + gate) và `src/gate.tsx` (hỏi PIN/passphrase dạng promise)
>   ngoài danh sách file dự kiến ở §9.
> Nguồn tham chiếu: `index.html` (két sắt ảnh/video) đã có sẵn OAuth GIS + `drive.appdata` + keyring PBKDF2/AES-GCM.

---

## 0. Quyết định đã chốt

| # | Câu hỏi | Lựa chọn |
|---|---------|----------|
| 1 | Nơi lưu trên Drive | **`appDataFolder`** hoàn toàn (scope `drive.appdata`), giống `index.html` |
| 2 | PIN vs khóa mã hóa | **Tách đôi**: PIN toàn cục chỉ gate UI/tùy chọn nâng cao; **passphrase riêng** mới là thứ dẫn xuất khóa mã hóa nội dung |
| 3 | IndexedDB | **Giữ làm cache offline + migrate dữ liệu local hiện có**; file mã hóa chỉ cache **ciphertext** |
| 4 | Mã hóa thư mục | **Đệ quy toàn bộ con + kế thừa** cho item tạo mới bên trong |

---

## 1. Hiện trạng

### `index.html` — cái cần học
- `CLIENT_ID` đã có sẵn, scope `https://www.googleapis.com/auth/drive.appdata`.
- OAuth token flow: `google.accounts.oauth2.initTokenClient` → `requestToken()`; `driveFetch()` tự xin lại token khi hết hạn hoặc gặp 401.
- Drive helpers: `driveQuery` / `ensureAppFolder` (`.topsecret` dưới `appDataFolder`) / `driveFindInFolder` / `driveUpload` (multipart tạo mới, `uploadType=media` PATCH khi cập nhật) / `driveDownload` / `driveDelete`.
- Crypto: `MasterKey` 32 byte ngẫu nhiên là thứ thực sự mã hóa; được **bọc hai lần** — bằng key dẫn xuất từ `PIN + Secret Key thiết bị`, và bằng key dẫn xuất từ `passphrase khôi phục`. PBKDF2-SHA256, 310 000 vòng, AES-GCM 256.
- Sai PIN/passphrase → AES-GCM ném lỗi khi mở gói, không cần blob kiểm tra riêng.

### `notes-app` — cái cần nâng cấp
- React 18 + Vite 5 + TypeScript, PWA qua `vite-plugin-pwa`.
- `src/db.ts`: Dexie `polynote`, bảng `notes` phẳng (`id, type, title, content, createdAt, updatedAt`).
- `src/App.tsx` (193 dòng): sidebar danh sách note phẳng + main hiển thị note đang chọn.
- `src/plugins/`: registry với `markdown`, `kanban`, `mindmap`, `flowmap`, `document`. Mỗi plugin có `id/name/icon/defaultTitle/defaultContent` + view component.
- `document` nhúng note khác bằng cú pháp `![[note-id]]` → **note ID phải ổn định qua toàn bộ đợt refactor này**.

---

## 2. Kiến trúc dữ liệu trên Drive

Toàn bộ nằm trong `appDataFolder/.polynote/`:

```
appDataFolder/
└── .polynote/
    ├── manifest.json        # cây thư mục + metadata (KHÔNG mã hóa phần công khai)
    ├── keyring.enc          # MasterKey bọc bởi passphrase (một wrap duy nhất)
    ├── settings.json        # PIN hash, cờ showEncrypted, tùy chọn nâng cao
    └── nodes/
        ├── <nodeId>.json    # nội dung file thường (plaintext JSON)
        └── <nodeId>.enc     # nội dung file mã hóa (AES-GCM blob)
```

**Lưu ý cấu trúc:** cây thư mục là *cây logic trong `manifest.json`*, KHÔNG phải thư mục Drive thật lồng nhau. Lý do: `appDataFolder` truy vấn chậm và cồng kềnh khi lồng sâu; một manifest phẳng cho phép render cây tức thì, đổi tên/di chuyển chỉ là một lần ghi. Mỗi node nội dung là 1 file Drive phẳng trong `nodes/`.

> ⚠️ Điểm cần bạn cân nhắc: manifest đơn-file có nguy cơ xung đột nếu bạn mở app trên 2 thiết bị cùng lúc. Xử lý ở §7.

### `manifest.json`

```jsonc
{
  "version": 1,
  "updatedAt": 1770000000000,
  "nodes": {
    "root": { "type": "folder", "name": "/", "parentId": null, "children": ["f1","n1"] },

    "f1": {
      "type": "folder", "name": "Dự án", "parentId": "root",
      "children": ["n2"],
      "encrypted": false,
      "createdAt": 0, "updatedAt": 0
    },

    "n1": {
      "type": "file", "noteType": "markdown", "name": "Ghi chú A", "parentId": "root",
      "encrypted": false,
      "driveFileId": "1AbC...", "createdAt": 0, "updatedAt": 0
    },

    "n2": {
      "type": "file", "parentId": "f1",
      "encrypted": true,
      "driveFileId": "1XyZ...",
      "meta": { "iv": "…", "ct": "…" }   // name + noteType bị mã hóa trong đây
    }
  }
}
```

Với node `encrypted: true`, `name` và `noteType` **không** nằm ở dạng rõ — chúng nằm trong `meta` đã mã hóa. Cây chỉ lộ ra: có một node, nó nằm ở đâu, thời điểm sửa. Khi tắt "con mắt", các node này bị lọc khỏi UI hoàn toàn.

### `settings.json` (không mã hóa)

```jsonc
{
  "pin": { "salt": "…", "iterations": 310000, "hash": "…" },  // PBKDF2, chỉ để verify
  "passphraseHint": { "salt": "…", "iterations": 310000, "iv": "…", "ct": "…" },  // mã hóa bằng PIN — xem §3.1
  "showEncrypted": false,
  "advanced": { /* chỗ cho tùy chọn nâng cao sau này */ }
}
```

---

## 3. Mô hình bảo mật (PIN vs passphrase)

| | **PIN toàn cục** | **Passphrase mã hóa** |
|---|---|---|
| Mục đích | Cổng vào app + xác nhận thao tác nhạy cảm | Dẫn xuất khóa giải mã nội dung |
| Lưu ở đâu | Hash PBKDF2 trong `settings.json` | Không lưu ở đâu cả; chỉ bọc MasterKey trong `keyring.enc` |
| Khi nào hỏi | Mỗi lần mở app; bật/tắt mã hóa; bật/tắt con mắt | Lần đầu mở một file mã hóa trong phiên |
| Nếu quên | Reset được bằng passphrase | Mất vĩnh viễn — chỉ còn **hint** trợ giúp |
| Độ dài tối thiểu | 4 chữ số | 8 ký tự |

**Điều PIN KHÔNG làm được:** nó không bảo vệ dữ liệu. Ai lấy được token Drive của bạn vẫn đọc được mọi file không mã hóa, bất kể PIN. PIN là khóa cửa phòng, không phải két sắt — đúng như bạn mô tả ("không phải để mã hóa"). Plan này ghi rõ để không ai hiểu nhầm.

MasterKey (32 byte ngẫu nhiên) mã hóa mọi node `encrypted: true`. Nó được bọc **duy nhất một lần**, bởi key dẫn xuất từ **passphrase**.

**Không có mã khôi phục, không có đường dự phòng** — đây là quyết định có chủ đích, khác với `index.html` (vốn bọc hai lần). Lý do: mã khôi phục là một wrap thứ hai của cùng MasterKey, nên nó mở được toàn bộ két mà không cần passphrase — tức là một cửa sau. Với nội dung là mật khẩu database và token API, cất mảnh giấy/file đó ở đâu cũng là mở rộng bề mặt tấn công ra ngoài tầm kiểm soát. Nó cũng làm giảm áp lực phải nhớ passphrase cho kỹ, khiến nguy cơ quên thực tế **cao hơn** chứ không thấp hơn.

Hệ quả kỹ thuật:
- `keyring.enc` chỉ có một trường bọc; bỏ toàn bộ nhánh `recovery` của `index.html`.
- Đổi passphrase yêu cầu biết passphrase cũ — không có đường vòng.
- **Quên passphrase = mất vĩnh viễn mọi file đã mã hóa.** Hint (§3.1) là thứ duy nhất đứng giữa bạn và mất dữ liệu, nên ràng buộc "hint bắt buộc" ở dưới không phải hình thức.
- Quên PIN thì vẫn reset được bằng passphrase (PIN chỉ là gate UI) — đường này giữ nguyên.

### 3.1. Hint cho passphrase — **bắt buộc**

Vì không có đường khôi phục nào khác, hint là lưới an toàn duy nhất. Do đó:

- **Bắt buộc nhập** khi thiết lập passphrase. Nút "Tiếp tục" bị vô hiệu hóa nếu hint rỗng hoặc chỉ có khoảng trắng; tối thiểu 10 ký tự.
- **Từ chối hint trùng passphrase** (so khớp không phân biệt hoa thường, bỏ khoảng trắng) — nếu trùng thì báo lỗi và bắt nhập lại, vì như vậy là ghi thẳng mật khẩu ra chỗ dễ đọc hơn.
- **Xem hint phải nhập PIN toàn cục.** Ở màn hình hỏi passphrase có link "Xem gợi ý" → hộp thoại nhập PIN → hiện hint.
- **Hint được mã hóa**, không lưu plaintext. Khóa dẫn xuất từ PIN (PBKDF2, salt riêng), lưu trong `settings.json`:

```jsonc
"passphraseHint": { "salt": "…", "iterations": 310000, "iv": "…", "ct": "…" }
```

  Lý do: hint "đầy đủ và dễ nhớ" thực chất là gợi ý rất gần với passphrase. Nếu để plaintext thì việc bắt nhập PIN chỉ là rào giao diện — ai lấy được token Drive vẫn đọc được ngay. Mã hóa bằng PIN khiến yêu cầu nhập PIN trở thành thật.

- Đổi PIN → giải mã hint bằng PIN cũ, mã hóa lại bằng PIN mới (nằm trong cùng giao dịch đổi PIN).

**Văn bản hiển thị ngay dưới ô nhập hint** (đề xuất, bạn sửa tự do):

> ⚠️ **Bạn sẽ KHÔNG thể khôi phục các file đã mã hóa nếu quên passphrase.** Không có cách nào lấy lại — kể cả chúng tôi.
>
> Hãy viết hint thật đầy đủ và dễ nhớ với bạn. Nên ghi rõ vào hint cả những chi tiết dễ quên:
> - có **dấu** hay **không dấu** (ví dụ: "cà phê" hay "ca phe")
> - có **khoảng trắng** hay không
> - có **viết hoa** chữ nào không, có **chữ số** hay **ký tự đặc biệt** ở đâu
>
> Hint chỉ hiện ra sau khi nhập đúng mã PIN toàn cục, nên bạn có thể viết chi tiết một cách an toàn.

---

## 4. Luồng màn hình

```
Mở app
  ↓
[Màn hình 1: Connect Google Drive]        ← luôn luôn, không bỏ qua
  ↓ (OAuth thành công)
  ├─ Chưa có .polynote/ → [Thiết lập: đặt PIN + passphrase + hint (bắt buộc)]
  │                        → (nếu có note local) [Import dữ liệu cũ lên Drive?]
  └─ Đã có               → [Màn hình 2: Nhập PIN toàn cục]
  ↓
[Explorer]  sidebar cây thư mục | trung tâm: nội dung thư mục | mở file → editor
```

Nhập sai PIN: giới hạn số lần (mặc định 5) rồi cooldown 30 giây; không xóa dữ liệu. Có link "Quên PIN? Đặt lại bằng passphrase".

---

## 5. Giao diện

### Desktop
- **Sidebar trái**: cây thư mục có thể gập/mở, kéo-thả để di chuyển, menu chuột phải (Đổi tên / Xóa / Thư mục mới / Note mới). Két sắt hiện icon két thay cho icon thư mục — phân biệt được ngay từ cây.
- **Trung tâm khi chọn thư mục**: khung nhìn kiểu Explorer — chuyển giữa dạng lưới và dạng danh sách, breadcrumb ở trên, cột Tên / Loại / Sửa lúc, sắp xếp được.
- **Trung tâm khi chọn file**: editor plugin y như hiện tại (không đổi gì bên trong plugin).
- **Icon két góc phải mỗi hàng/thẻ**: luôn hiện. Click → nhập PIN → hỏi xác nhận → biến thành Két sắt (§6.2). Với mục đã là Két sắt, icon này để gỡ về thư mục thường.
- **Nút nổi góc trên phải màn hình**: menu ngữ cảnh chứa 👁 (bật/tắt hiện file mã hóa — luôn hỏi PIN), trạng thái đồng bộ, khóa phiên, cài đặt.

### Mobile
Sidebar thành drawer trượt (đã có sẵn cơ chế `sidebarOpen`); trung tâm là danh sách một cột; breadcrumb rút gọn.

---

## 6. Mã hóa hoạt động thế nào

### 6.0. Thuật ngữ: "Két sắt"

Trong toàn bộ giao diện, thư mục mã hóa được gọi là **Két sắt** (không dùng chữ "mã hóa", "bí mật" hay "encrypted" ở chỗ người dùng nhìn thấy). Icon là **két sắt** 🔐 — dùng SVG riêng vẽ hình két có tay quay để trực quan và nhất quán trên mọi hệ điều hành, thay vì emoji (emoji render khác nhau giữa Windows/Android/iOS).

Trạng thái hiển thị của Két sắt:
- **Đang khóa** — icon két đóng, tay quay dựng đứng, màu xám.
- **Đã mở trong phiên** — icon két hé cửa, màu nhấn; nghĩa là MasterKey đang nằm trong RAM.

### 6.1. Tạo thư mục mới → hỏi loại ngay

Khi bấm "Thư mục mới", hộp thoại hỏi **trước cả tên**, hai lựa chọn dạng thẻ lớn cạnh nhau:

```
┌─────────────────────┐  ┌─────────────────────┐
│        📁           │  │        🔐           │
│   Thư mục thường    │  │      Két sắt        │
│                     │  │                     │
│ Nội dung lưu bình   │  │ Nội dung được mã    │
│ thường, xem được    │  │ hóa. Phải nhập      │
│ ngay, đọc offline.  │  │ passphrase mới xem  │
│                     │  │ được. Mặc định ẩn.  │
└─────────────────────┘  └─────────────────────┘
```

- Chọn **Thư mục thường** → nhập tên → tạo xong.
- Chọn **Két sắt** → nhập PIN toàn cục → (nếu chưa mở khóa trong phiên) nhập passphrase → nhập tên → tạo với `encrypted: true`.
- Mọi thứ tạo bên trong Két sắt **tự động kế thừa** trạng thái mã hóa, không hỏi lại lần nào nữa.
- Tạo thư mục con **bên trong** một Két sắt: bỏ qua bước hỏi loại — nó đã chắc chắn là Két sắt, chỉ hỏi tên.

Nhờ vậy, quyết định nằm đúng lúc người dùng đang nghĩ về mục đích của thư mục, và secret không bao giờ đi qua giai đoạn nằm plaintext trên Drive rồi mới được mã hóa sau.

### 6.2. Chuyển thư mục thường đã có sẵn thành Két sắt

**Bật mã hóa cho thư mục `f1`:**
1. Click icon két ở góc phải hàng → nhập PIN đúng → hộp thoại xác nhận "Biến «f1» thành Két sắt?", nêu rõ: đệ quy toàn bộ con, item mới bên trong sẽ tự động mã hóa.
2. Nếu chưa mở khóa MasterKey trong phiên → hỏi passphrase.
3. Với `f1` và mọi hậu duệ: tải nội dung → mã hóa → ghi đè `nodes/<id>.enc` → xóa `nodes/<id>.json` → mã hóa `name`/`noteType` vào `meta` → đặt `encrypted: true`.
4. Ghi `manifest.json`. Nếu `showEncrypted = false` thì cả nhánh biến mất khỏi UI, kèm toast nhắc dùng 👁.

**Gỡ Két sắt về thư mục thường**: quy trình ngược, cũng cần PIN + passphrase, có cảnh báo rõ rằng nội dung sẽ nằm plaintext trên Drive sau đó.

**Di chuyển giữa hai vùng**: kéo file từ Két sắt ra thư mục thường → hỏi "Gỡ mã hóa?" hoặc "Hủy"; kéo file thường vào Két sắt → tự mã hóa, báo bằng toast.

---

## 7. Đồng bộ & cache

- Dexie giữ nguyên `polynote` DB nhưng đổi schema: thêm bảng `nodes` (mirror manifest) và `blobs` (nội dung).
- **File thường** → cache plaintext, đọc offline được.
- **File mã hóa** → cache **chỉ ciphertext**. Bản giải mã sống trong RAM (React state), bị hủy khi khóa phiên/đóng tab. Mức an toàn của cache do đó bằng đúng mức an toàn của bản trên Drive.
- Ghi: cập nhật cache trước (UI phản hồi tức thì) → đẩy lên Drive có debounce ~1,5 giây → cập nhật badge trạng thái đồng bộ.
- **Xung đột đa thiết bị**: giữ `manifest.version` + Drive `etag`. Trước khi ghi, kiểm tra etag; lệch thì tải bản mới, merge theo node (per-node last-write-wins), ghi lại. Xung đột nội dung một file → lưu bản sao `Tên (xung đột 2026-07-18)`.
- Mất mạng → chuyển sang chế độ chỉ đọc, xếp hàng ghi, tự đẩy lên khi có mạng lại.

---

## 8. Migrate dữ liệu local hiện có

Lần đầu kết nối, nếu Dexie có note: hiện hộp thoại "Tìm thấy N note trên máy — tải lên Drive?".
- Đồng ý → tạo thư mục `Đã nhập/` ở gốc, đưa từng note vào, **giữ nguyên `id` cũ** (để `![[welcome-kanban]]` trong note `document` không gãy).
- Từ chối → dữ liệu local giữ nguyên tại chỗ, không xóa; app bắt đầu sạch trên Drive.

---

## 9. Cấu trúc file dự kiến

```
notes-app/src/
├── drive/
│   ├── auth.ts          # GIS token client, requestToken, driveFetch  (port từ index.html)
│   ├── api.ts           # driveQuery/ensureAppFolder/upload/download/delete
│   ├── manifest.ts      # tải/ghi/merge manifest, thao tác cây
│   └── sync.ts          # hàng đợi ghi, debounce, xử lý xung đột, trạng thái mạng
├── crypto/
│   ├── keyring.ts       # PBKDF2, bọc/mở MasterKey  (port từ index.html, BỎ nhánh recovery)
│   ├── pin.ts           # hash & verify PIN, đếm số lần sai, mã hóa/giải mã hint
│   └── node.ts          # mã hóa/giải mã nội dung + metadata node
├── screens/
│   ├── ConnectScreen.tsx
│   ├── SetupScreen.tsx
│   ├── PinScreen.tsx
│   ├── HintDialog.tsx      # nhập PIN → hiện hint passphrase
│   └── ResetPinScreen.tsx  # quên PIN → nhập passphrase để đặt PIN mới
├── explorer/
│   ├── FolderTree.tsx      # sidebar
│   ├── FolderView.tsx      # lưới/danh sách trung tâm
│   ├── Breadcrumb.tsx
│   ├── ContextMenu.tsx
│   ├── NewFolderDialog.tsx # hỏi Thư mục thường / Két sắt (§6.1)
│   ├── VaultIcon.tsx       # SVG két sắt, 2 trạng thái đóng/mở
│   └── LockButton.tsx      # icon két ở hàng + luồng xác nhận (§6.2)
├── FloatingMenu.tsx        # nút nổi góc phải + 👁
├── db.ts                   # Dexie: nodes + blobs (viết lại)
├── store.ts                # state phiên: token, PIN đã xác thực, MasterKey, showEncrypted
└── App.tsx                 # router màn hình + shell explorer
```

`src/plugins/**` và `src/components/**` **không đổi** — chúng vẫn nhận `{ content, onChange }` như cũ. Đây là ranh giới quan trọng giúp đợt refactor này không lan vào phần đang chạy tốt.

---

## 10. Các giai đoạn triển khai

| GĐ | Nội dung | Kết quả kiểm chứng được |
|----|----------|--------------------------|
| **1** | Lớp Drive: auth, driveFetch, api.ts, `ensureAppFolder` | Đăng nhập được, tạo `.polynote/`, ghi/đọc file thử |
| **2** | Manifest + Dexie schema mới + sync một chiều | Note lưu lên Drive, tải lại trang vẫn còn |
| **3** | Cây thư mục + Explorer UI (chưa mã hóa) | Tạo/đổi tên/xóa/di chuyển thư mục & file mượt |
| **4** | Màn hình Connect / Setup / PIN + migrate dữ liệu cũ | Mở app luôn qua đúng luồng, note cũ lên Drive |
| **5** | Keyring + hint bắt buộc + mã hóa node + tạo Két sắt + icon két đệ quy | Tạo Két sắt mới chạy đúng; đổi thư mục thường ↔ Két sắt cả nhánh chuẩn xác; xem hint phải qua PIN |
| **6** | Nút nổi + 👁 ẩn/hiện + lưu `showEncrypted` lên Drive | Ẩn/hiện đúng, cấu hình theo được sang thiết bị khác |
| **7** | Xử lý xung đột, hàng đợi offline, đánh bóng, PWA | Hai tab cùng sửa không mất dữ liệu |

Mỗi giai đoạn đều để lại app chạy được; không có giai đoạn nào làm hỏng app rồi mới sửa ở giai đoạn sau.

---

## 11. Việc cần bạn làm bên ngoài code

1. **Google Cloud Console** — thêm origin của `notes-app` (ví dụ `http://localhost:5173` khi dev và domain GitHub Pages khi deploy) vào **Authorized JavaScript origins** của `CLIENT_ID` hiện có. Dùng chung Client ID với `index.html` được, hoặc tạo riêng — bạn chọn.
2. Xác nhận app đang ở chế độ Testing hay Published trên OAuth consent screen (Testing giới hạn 100 tài khoản test).

---

## 13. Việc còn nợ sau khi triển khai

1. **Hàng đợi offline chỉ nằm trong RAM.** Mất mạng thì thao tác được giữ lại và tự đẩy khi có
   mạng trở lại, nhưng nếu đóng tab lúc đó thì mất. Đã có `beforeunload` cảnh báo, và bảng Dexie
   `pending` đã khai báo sẵn để làm tiếp — chưa nối vào.
2. **Chưa chạy thử với tài khoản Google thật.** OAuth cần đăng nhập tương tác nên phần này phải do
   bạn kiểm chứng; xem checklist ở §14.
3. **Thùng rác** (câu hỏi mở #5) chưa làm — hiện xoá là xoá hẳn khỏi Drive.

## 14. Checklist kiểm chứng thủ công

- [ ] Thêm `http://localhost:5173` vào Authorized JavaScript origins trong Google Cloud Console
- [ ] Mở app → hiện màn hình Connect → đăng nhập → hiện màn hình Thiết lập
- [ ] Đặt PIN + passphrase + thử để trống hint (phải bị chặn), thử hint trùng passphrase (phải bị chặn)
- [ ] Tạo thư mục thường, tạo ghi chú, F5 → dữ liệu còn nguyên
- [ ] Tạo Két sắt → hộp thoại hỏi loại hiện ra trước khi hỏi tên
- [ ] Tạo ghi chú trong Két sắt → không hỏi lại passphrase (đã mở trong phiên)
- [ ] Mở tab ẩn danh, đăng nhập cùng tài khoản → thấy đúng dữ liệu
- [ ] Kiểm tra trên Drive: file trong `nodes/` của Két sắt là `.enc` không đọc được, và `manifest.json` không lộ tên
- [ ] Bấm icon két trên một thư mục thường có sẵn nội dung → mã hoá đệ quy cả nhánh
- [ ] Tắt con mắt → Két sắt biến mất, dòng "N Két sắt đang ẩn" hiện ra
- [ ] Khoá phiên → bắt nhập lại PIN; để yên 15 phút → tự khoá
- [ ] Ngắt mạng, sửa ghi chú, nối lại → chấm trạng thái chuyển về xanh
- [ ] Note cũ trong Chrome (nếu có) → màn hình migrate hiện ra, `![[welcome-kanban]]` vẫn render sau khi import

## 12. Điểm còn mở — mời bạn quyết

1. ~~Mã khôi phục 12 từ~~ — **đã chốt: KHÔNG làm.** Xem lý do ở §3.
2. **Timeout khóa phiên**: sau bao lâu không thao tác thì bắt nhập lại PIN? (đề xuất: 15 phút, hoặc bất cứ khi nào tab ẩn > 5 phút)
3. **Phạm vi cache**: plan hiện cache ciphertext của file mã hóa. Bạn có muốn siết hơn — không cache gì thuộc vùng mã hóa, đổi lại mất khả năng đọc offline chúng?
4. **Cây thư mục dạng manifest** (§2) so với thư mục Drive thật lồng nhau: manifest nhanh và gọn hơn nhiều, nhưng nếu bạn có ý định để công cụ khác đọc dữ liệu này thì thư mục thật sẽ dễ hơn. Đề xuất giữ manifest.
5. **Thùng rác**: xóa là xóa hẳn, hay đưa vào `.trash/` giữ 30 ngày?
6. **Số lần nhập PIN sai**: 5 lần rồi cooldown — có muốn cứng rắn hơn không?

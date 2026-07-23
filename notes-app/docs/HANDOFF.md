# HANDOFF — PolyNote (vibeBoss/topsecret/notes-app)
> Cập nhật: 2026-07-23 23:47 VN · Phiên: kiểm tra handoff cũ (19/07) → đối chiếu code thật, commit 45 file đang treo

## 0. Cho Claude (đọc trước khi làm)
- File này = trạng thái công việc đang diễn ra; bổ trợ MEMORY.md. Cuối phiên cập nhật + lưu `docs/handoffs/<ngày>.md`.
- **Bug ở mục 5.1 vẫn chưa được kiểm chứng bằng cách chạy app thật.** Không ghi "đã xong" cho tới khi chạy.
- Bản handoff 19/07 đã lệch 4 ngày và mọi số dòng của nó đều sai. Số dòng dưới đây tính theo `134e747` — kiểm lại trước khi tin nếu HEAD đã đi tiếp.

## 1. Tổng quan & mục tiêu hiện tại
PolyNote: app ghi chú đa plugin (markdown/kanban/mindmap/flowmap), lưu trên Google Drive, có Két sắt mã hoá lồng nhau. 7 giai đoạn GĐ1–GĐ7 đã đóng. Từ 19/07 tới nay đã làm xong một lớp giao diện mới (toolbar tách rời, rich text editor, nhúng note). Việc còn treo là bug làm mất tên hiển thị của node — chưa động tới.

## 2. Trạng thái mã nguồn
- Git: `main` @ `134e747`, **working tree sạch**. Repo cục bộ ở `D:\vibeBoss\topsecret`, **không có remote** — mất ổ là mất hết.
- `npx tsc --noEmit` → **exit 0** (chạy 23/07 23:4x).
- `npm run test:roundtrip` → **30/30 đạt**.
- `npm run build` chưa chạy lại phiên này; lần cuối xanh là 19/07.

## 3. Đã làm phiên gần nhất (mới→cũ)
- `134e747` — **commit gộp 45 file** đọng lại từ 19/07 tới nay (+4544 / −1566). Đây là commit đầu tiên chứa mã nguồn thật; trước đó chỉ có `b42063b` khởi tạo. Gồm:
  - Explorer tách nhỏ: `MainToolbar`, `SidebarSearch`, `LockButton`, `SyncStatus`, `KeyboardHints`, `TreeLogo`; bỏ `HeaderTools`, `VaultFab`, `CloseVaultButton`.
  - `components/editor/`: `RichTextEditor` + toolbar, `NoteEmbedNode`, `FenceCodeBlock`, `ExportMenu`, `InsertNoteMenu`; bỏ `SplitEditor`.
  - `gate.ts` mới — gom `requireVaultKey` / `confirmDialog` / `requirePin`, đã gắn vào `App`, `actions`, `ContextMenu`, `Breadcrumb`, `FolderTree`.
  - `scripts/roundtrip-test.mts` — kiểm markdown đi qua editor không trôi.
  - **Chưa cái nào được chạy thử trong app thật ở phiên này** (chỉ tsc + roundtrip).
- Còn nguyên từ phiên 19/07, **vẫn chưa chạy thử**:
  - `explorer/ContextMenu.tsx` — `onClose()` gọi trước khi mở hộp thoại xác nhận.
  - `drive/sync.ts` — `flushManifest` đọc `getState()` **sau** mọi `await` (`sync.ts:89`) + `mergeManifests` gộp theo `updatedAt` (`sync.ts:114`). Fix cho bug mất dữ liệu thật.

## 4. Quyết định kiến trúc (không lật lại)
- **Hai khái niệm khoá tách bạch** (`drive/manifest.ts:320-334`): `contentVaultOf` = két bảo vệ **nội dung**, tính từ chính node đi lên; `metaVaultOf` = két bảo vệ **tên**, tính từ **cha** đi lên. Tên của một mục thuộc về thư mục chứa nó — mở được két cha thì thấy tên két con, chỉ nội dung két con mới cần passphrase riêng. Nhập nhằng hai cái này là nguồn của cả một lớp lỗi.
- **Khoá két chỉ nằm trong RAM**, không persist — reload/ngắt kết nối là mất, phải nhập lại passphrase. Có `beforeunload` cảnh báo.
- **Gỡ két con không đưa nội dung về plaintext** (`repo.ts:676-685`): nó rơi lại khoá của két cha. Gỡ một lớp trong hai mà ghi plaintext là tự tay lôi dữ liệu ra khỏi lớp bảo vệ user chưa đụng tới.
- Toàn bộ cây nằm trong **một** `manifest.json`, không dùng thư mục Drive lồng nhau (appDataFolder truy vấn chậm khi lồng sâu).
- Quan hệ cha–con **chỉ** lưu bằng `parentId`; không giữ mảng `children` song song.
- Markdown là **định dạng lưu trữ**, chỉ sửa qua UI — xem [[notes-app-ui-only-editing]], [[notes-app-markdown-roundtrip-test]].

## 5. TODO / đang chờ

### 5.1 Bug đang mở: node hiện `••••••••` sau khi ngắt kết nối và vào lại
Triệu chứng: một số thư mục **icon thường** nhưng title thành `••••••••`; vài file cũng vậy; click file đó ra *"Không có plugin cho loại «»"*; click thư mục đó thì **vẫn tạo file mới bình thường**.

Cơ chế (đã xác minh lại trên `134e747`):
- `LOCKED_LABEL` (`crypto/node.ts:55`) hiện khi `node.name` rỗng và không có bản giải mã trong `metaCache`. `displayNoteType` (`crypto/node.ts:62`) trả `''` → `getPlugin('')` → `App.tsx:424` báo không có plugin.
- `n.name = ''` **chỉ được ghi ở đúng một chỗ**: `applyMeta` (`repo.ts:410`), và chỉ khi node lúc đó đang trong két đã mở. ⇒ **mọi node `••••` đều từng ở trong két.**
- Giờ chúng hiện icon thư mục thường ⇒ `contentVaultOf` không còn thấy két nào phía trên. Node **bị tách khỏi ngữ cảnh két nhưng tên vẫn mã hoá**.
- `decryptAllMeta` (`repo.ts:750-762`, tên cũ trong handoff 19/07 là `hydrateMetaCache`) bỏ qua chúng vĩnh viễn: `metaVaultOf` trả `null` → không khoá nào được thử.
- Gate mở file (`App.tsx:201`) **không cứu được ca này**: `requireVaultKey` hỏi `contentVaultOf` (`gate.ts:108`), node mồ côi trả `null` nên gate cho qua thẳng rồi editor mới chết ở dòng 424.

Hai đường nghi vấn (**chưa phân định được, cần dữ liệu của user — xem mục 8**):
- **(A) Bỏ két nửa chừng** — `decryptSubtree` xoá `n.vault` ở `repo.ts:702-705` *rồi mới* chạy vòng lặp ghi có I/O mạng (`713-742`). Đứt giữa chừng → các node còn lại giữ `name=''` trong khi két đã biến mất. Có giảm nhẹ so với 19/07: bản rõ nay được chụp hết vào `plain` **trước** khi bỏ két (`692-698`), nhưng bản chụp đó chỉ sống trong RAM của lần chạy ấy.
- **(B) Node mồ côi bị đưa về gốc** — `normalize()` (`drive/manifest.ts:427-439`) chạy mỗi lần `loadManifest()`, tức đúng lúc vào lại; node mất cha bị gán `parentId = ROOT_ID`. Nếu thư mục két cha biến mất thì con bị lôi ra gốc. **Cứu được** nếu gốc két kia còn.

### 5.2 Việc cần làm
- [ ] **Chạy app kiểm chứng cả lớp UI mới lẫn 2 fix từ 19/07** (`sync.ts` là race, chỉ lộ khi tạo thư mục → thêm file ngay).
- [ ] Phân định A hay B (mục 8).
- [ ] (b) `decryptSubtree`: chỉ xoá `n.vault` **sau khi** vòng lặp ghi xong → khép đường A. `repo.ts:702`.
- [ ] (a) `locked` phải tính theo két tổ tiên (`contentVaultOf`) chứ không chỉ `node.vault`: **`FolderView.tsx:102`**, **`FolderTree.tsx:59`**. Và `App.tsx:424` nên mở gate nhập passphrase thay vì báo "không có plugin".
- [ ] (c) Script phục hồi: quét node `name=''` còn `meta`, thử khoá của các két còn lại để lấy lại tên.
- [ ] Phụ: `itemIcon` (`FolderView.tsx:308`) vẫn dùng `node.noteType` thô trong khi `ItemRow` (`:354`) dùng `displayNoteType` — không nhất quán.
- [ ] Cân nhắc đẩy repo lên remote: hiện chỉ có bản trên ổ D.

## 6. Bước tiếp theo đề xuất
1. **Lấy bản sao `manifest.json` trên Drive trước khi làm bất cứ gì** — git chỉ cứu mã nguồn, không cứu dữ liệu user.
2. Chạy đoạn console ở mục 8 để phân định A/B.
3. Chạy app kiểm chứng lớp UI mới (nó chưa từng được chạy thử ở phiên nào ghi lại được).
4. Làm (b) trước (a): (b) chặn lỗi lan thêm, (a) chỉ là hiển thị/gating.

## 7. Cạm bẫy / môi trường
- **Đừng đổi tên / kéo-thả các node `••••`.** `applyMeta` có nhánh `delete n.meta` (`repo.ts:429`) — xoá đúng ciphertext đang giữ tên thật. Đó là bản sao duy nhất.
- **Đừng xoá chúng** — `deleteNode` xoá luôn blob nội dung trên Drive.
- **PowerShell 5.1: không dùng `2>&1` với native exe** (`npm`, `npx`, `node`) — nó bọc stderr thành ErrorRecord và set `$?=false` dù exit 0. Một phiên đã đốt sạch context cuối vào một lỗi build không hề tồn tại vì chuyện này.
- Giờ trong transcript `.jsonl` là **UTC**; máy ở VN (UTC+7) — lệch 7h, dễ tưởng phiên hôm qua.
- App chạy sau Cloudflare Tunnel, hostname phải khai trong `vite.config` `allowedHosts` — xem [[notes-app-cloudflare-tunnel]].
- `documentPlugin` trông như code chết nhưng là bí danh, xoá là note cũ không mở được — xem [[notes-app-document-plugin-is-alias]].

## 8. Cần người dùng quyết / cung cấp
**Vẫn treo từ 19/07, chưa có câu trả lời.** Mở app → DevTools Console, chạy và gửi lại kết quả:
```js
Object.values(__store?.getState?.().manifest.nodes ?? {})
  .filter(n => !n.name)
  .map(n => ({ id: n.id, type: n.type, parentId: n.parentId, hasMeta: !!n.meta, isVault: !!n.vault }))
```
- `hasMeta: true` → ciphertext tên còn nguyên, còn cửa cứu.
- Còn node nào khác giữ `vault` không → phân biệt (A) với (B).

Ngoài ra: làm (a)/(b)/(c) theo thứ tự nào, và có đẩy repo lên remote không.

# HANDOFF — PolyNote (vibeBoss/topsecret/notes-app)
> Cập nhật: 2026-07-19 03:30 VN · Phiên: phục dựng phiên `dabbbfd3` bị cạn context + chẩn đoán bug tên hiển thị `••••••••`

## 0. Cho Claude (đọc trước khi làm)
- File này = trạng thái công việc đang diễn ra; bổ trợ MEMORY.md. Cuối phiên cập nhật + lưu `docs/handoffs/<ngày>.md`.
- **Chưa có bug nào trong mục 5 được kiểm chứng bằng cách chạy app thật.** Đừng ghi "đã xong" cho tới khi chạy.

## 1. Tổng quan & mục tiêu hiện tại
PolyNote: app ghi chú đa plugin (markdown/kanban/mindmap/flowmap), lưu trên Google Drive, có Két sắt mã hoá lồng nhau. 7 giai đoạn GĐ1–GĐ7 đã đóng. Hiện đang ở pha sửa bug sau tích hợp — trọng tâm là một lỗi làm mất tên hiển thị của node sau khi ngắt kết nối và vào lại.

## 2. Trạng thái mã nguồn
- **KHÔNG CÓ GIT** ở cả `topsecret` lẫn `notes-app`. Không có commit, không có gì để lùi lại. Đây là rủi ro lớn nhất hiện nay — mọi sửa đổi chỉ tồn tại trên đĩa.
- `npx tsc --noEmit` → **sạch** (đã chạy 03:1x).
- `npm run build` → **thành công**, exit 0, built in 23s.
- Cạm bẫy đã gỡ: phiên trước tưởng build hỏng (exit 58 + crash esbuild). Đó là **giả** — do `npm run build 2>&1` trong PowerShell 5.1 bọc stderr của native exe thành ErrorRecord và set `$?=false` dù exit 0. Phiên đó đốt phần context cuối vào lỗi không tồn tại rồi tắt.

## 3. Đã làm phiên gần nhất (mới→cũ)
Từ phiên `dabbbfd3` (tắt lúc 03:07 ngày 19/07 do cạn context, 1162 message):
- `explorer/ContextMenu.tsx` — **đã sửa, chưa chạy thử.** Bug: right-click → Xoá thì hộp thoại xác nhận hiện lên mà menu ngữ cảnh chưa ẩn. Sửa: đưa `onClose()` lên **trước** khi mở hộp thoại (dòng ~60). `doRename` chỉnh cùng kiểu — giữ `name` vào biến trước `onClose()` vì sau đó component unmount.
- `drive/sync.ts` — **đã sửa, chưa chạy thử.** Bug mất dữ liệu thật (không phải lỗi render): `flushManifest` chụp manifest vào biến *trước* lời gọi mạng `getVersion`, rồi sau `await` `setState` bản chụp đó → xoá mất mục người dùng vừa tạo. Sửa: luôn đọc `getState()` **sau** mọi `await` (dòng 88–90), thêm `mergeManifests` gộp theo `updatedAt`. Giải thích đúng hiện tượng "mindmap mất hẳn, kanban mất rồi hiện lại".
- Trước đó: popup có checkbox "Không hiển thị lần sau", bỏ nút Huỷ.

## 4. Quyết định kiến trúc (không lật lại)
- **Hai khái niệm khoá tách bạch** (`drive/manifest.ts:137-164`): `contentVaultOf` = két bảo vệ **nội dung**, tính từ chính node đi lên; `metaVaultOf` = két bảo vệ **tên**, tính từ **cha** đi lên. Lý do: tên của một mục thuộc về thư mục chứa nó — mở được két cha thì thấy được tên của két con, chỉ nội dung két con mới cần passphrase riêng. Nhập nhằng hai cái này là nguồn của cả một lớp lỗi.
- **Icon két chỉ dành cho node TỰ NÓ là két** (`explorer/FolderView.tsx:174`), mục bên trong giữ icon riêng.
- **Khoá két chỉ nằm trong RAM**, không persist — nên reload/ngắt kết nối là mất, phải nhập lại passphrase. Có `beforeunload` cảnh báo.
- Toàn bộ cây nằm trong **một** `manifest.json`, không dùng thư mục Drive lồng nhau (appDataFolder truy vấn chậm khi lồng sâu).
- Quan hệ cha–con **chỉ** lưu bằng `parentId`; không giữ mảng `children` song song (hai nguồn sự thật sẽ lệch).

## 5. TODO / đang chờ

### 5.1 Bug đang mở: node hiện `••••••••` sau khi ngắt kết nối và vào lại
Triệu chứng: một số thư mục **icon thường** nhưng title thành `••••••••`; vài file cũng vậy; click file đó ra *"Không có plugin cho loại «»"*; click thư mục đó thì **vẫn tạo file mới bình thường**.

Cơ chế (đã xác minh trong code):
- `LOCKED_LABEL` (`crypto/node.ts:55`) hiện khi `node.name` rỗng và không có bản giải mã trong `metaCache`. `displayNoteType` trả `''` → `getPlugin('')` → "không có plugin".
- `n.name = ''` **chỉ được ghi ở đúng một chỗ**: `applyMeta` (`repo.ts:373`), và chỉ khi `metaKey()` trả khoá — tức node lúc đó đang trong két đã mở. ⇒ **mọi node `••••` đều từng ở trong két.**
- Nhưng giờ chúng hiện icon thư mục thường ⇒ `contentVaultOf` không còn thấy két nào phía trên. Node đã **bị tách khỏi ngữ cảnh két nhưng tên vẫn mã hoá**.
- `hydrateMetaCache` (`repo.ts:618-628`) bỏ qua chúng vĩnh viễn: `metaVaultOf` trả `null` → không khoá nào được thử.
- Tạo file trong đó vẫn chạy vì `locked` được tính là `!!folder.vault && !vaultKeys[id]` (`FolderView.tsx:37`) — node này `vault` rỗng nên bị coi là thư mục thường.

Hai đường nghi vấn (**chưa phân định được, cần dữ liệu của user**):
- **(A) Bỏ két nửa chừng** — `decryptSubtree` xoá `n.vault` ở `repo.ts:571` *rồi mới* chạy vòng lặp `applyMeta` + `uploadBytes` (580–596) có I/O mạng. Đứt giữa chừng → các node còn lại giữ `name=''` trong khi két đã biến mất. **Không cứu được**: `vault.key` đã mất, có passphrase cũng vô dụng.
- **(B) Node mồ côi bị đưa về gốc** — `normalize()` (`drive/manifest.ts:262-265`) chạy mỗi lần `loadManifest()`, tức đúng lúc vào lại; node mất cha bị gán `parentId = ROOT_ID`. Nếu thư mục két cha biến mất (có thể do chính race manifest vừa sửa, hoặc nhánh xoá trong `mergeManifests` `sync.ts:123-127`) thì con bị lôi ra gốc. **Cứu được** nếu gốc két kia còn.

### 5.2 Việc cần làm
- [ ] **Chạy app kiểm chứng 2 fix ở mục 3** (đặc biệt `sync.ts` — là race, chỉ lộ khi tạo thư mục → thêm file ngay).
- [ ] **`git init` + commit đầu tiên** để chốt trạng thái đang build được. Ưu tiên cao: app xử lý dữ liệu mã hoá mà không có lịch sử.
- [ ] Phân định A hay B (xem mục 8).
- [ ] (a) Sửa gốc: `locked` phải tính theo két tổ tiên (`contentVaultOf`) chứ không chỉ `node.vault`. Sai ở **`FolderView.tsx:37`**, **`FolderTree.tsx:78`**, và **`App.tsx:386`** (file khoá nên mở gate nhập passphrase — `requireVaultKey` đã có sẵn và đang dùng trong `ContextMenu` — thay vì báo "không có plugin").
- [ ] (b) Sửa `decryptSubtree`: chỉ xoá `n.vault` **sau khi** vòng lặp ghi xong → khép đường A.
- [ ] (c) Script phục hồi: quét node `name=''` còn `meta`, thử khoá của các két còn lại để lấy lại tên.
- [ ] Phụ: `itemIcon` (`FolderView.tsx:178`) dùng `node.noteType` thô trong khi `ItemRow` dùng `displayNoteType` — không nhất quán.

## 6. Bước tiếp theo đề xuất
1. **Lấy bản sao `manifest.json` trên Drive trước khi làm bất cứ gì** — chưa có git, không có đường lùi.
2. Chạy đoạn console ở mục 8 để phân định A/B.
3. `git init` + commit trạng thái hiện tại (build xanh) rồi mới sửa tiếp.
4. Làm (b) trước (a): (b) chặn lỗi lan thêm, (a) chỉ là hiển thị/gating.

## 7. Cạm bẫy / môi trường
- **Đừng đổi tên / kéo-thả các node `••••`.** `applyMeta` nhánh `repo.ts:380-387` có `delete n.meta` — xoá đúng ciphertext đang giữ tên thật. Đó là bản sao duy nhất.
- **Đừng xoá chúng** — `deleteNode` xoá luôn blob nội dung trên Drive.
- Hạn chế để app ghi manifest thêm cho tới khi chốt hướng cứu.
- **PowerShell 5.1: không dùng `2>&1` với native exe** (`npm`, `npx`, `node`) — sẽ báo lỗi giả dù exit 0. Xem mục 2.
- Giờ trong transcript `.jsonl` là **UTC**; máy ở VN (UTC+7) — lệch 7h, dễ tưởng phiên hôm qua.

## 8. Cần người dùng quyết / cung cấp
Mở app → DevTools Console, chạy và gửi lại kết quả:
```js
Object.values(__store?.getState?.().manifest.nodes ?? {})
  .filter(n => !n.name)
  .map(n => ({ id: n.id, type: n.type, parentId: n.parentId, hasMeta: !!n.meta, isVault: !!n.vault }))
```
- `hasMeta: true` → ciphertext tên còn nguyên, còn cửa cứu.
- Còn node nào khác giữ `vault` không → phân biệt (A) với (B).

Ngoài ra cần user quyết: có `git init` ngay không, và làm (a)/(b)/(c) theo thứ tự nào.

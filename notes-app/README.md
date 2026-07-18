# PolyNote

PWA ghi chú **đa định dạng** — lưu trữ 100% local (IndexedDB), không cần backend, giao diện phong cách macOS, hỗ trợ tốt trên mobile.

## Các loại note (plugin)

| Loại | Định dạng lưu trữ (chuẩn mở) | Render |
|---|---|---|
| 📝 Markdown | GitHub-Flavored Markdown | react-markdown + remark-gfm |
| ✅ Kanban | Markdown tương thích [Obsidian Kanban](https://github.com/mgmeyers/obsidian-kanban) (`## Cột`, `- [ ] thẻ`) | Board kéo thả |
| 🧠 Mind map | Markdown outline | [markmap](https://markmap.js.org/) |
| 🔀 Flow map | [Mermaid](https://mermaid.js.org/) | mermaid |
| 📚 Document | Markdown + cú pháp nhúng `![[note-id]]` | Kết hợp tất cả |

**Mọi note đều là plain-text theo chuẩn mở** — dễ export, diff, và đồng bộ (Google Drive sync là bước tiếp theo trong roadmap).

Trong Document có thể:
- Nhúng note khác: viết `![[id-của-note]]` trên một dòng riêng (hoặc dùng nút «Chèn note»).
- Viết trực tiếp fenced block <code>```mermaid</code>, <code>```mindmap</code>, <code>```kanban</code> — render inline.

## Chạy dự án

```bash
npm install
npm run dev       # dev server
npm run build     # build production + service worker (PWA)
npm run preview   # chạy thử bản build
```

## Kiến trúc plugin

Mỗi loại note là một `NotePlugin` (xem `src/plugins/types.ts`):

```ts
interface NotePlugin {
  id: string              // Note.type
  name: string
  icon: string
  description: string
  defaultTitle: string
  defaultContent: string
  Editor: ComponentType<EditorProps>   // editor đầy đủ
  Embed: ComponentType<EmbedProps>     // render read-only khi được nhúng
  fences?: string[]       // fenced code block plugin render inline (vd 'mermaid')
}
```

**Thêm loại note mới:**
1. Tạo module trong `src/plugins/` export một `NotePlugin`.
2. Gọi `registerPlugin(...)` trong `src/plugins/index.ts`.

Xong — loại note mới tự xuất hiện trong menu tạo note, và tự động nhúng được vào Document.

## Cấu trúc

```
src/
  db.ts                  # Dexie (IndexedDB): bảng notes + seed dữ liệu mẫu
  App.tsx                # Layout: sidebar + editor, autosave (debounce 400ms)
  plugins/
    types.ts             # Interface NotePlugin
    registry.ts          # register/get/fencePlugin
    markdown.tsx  mindmap.tsx  flowmap.tsx  document.tsx
    kanban/              # parse.ts (markdown <-> board) + index.tsx
  components/
    SplitEditor.tsx      # editor chia đôi Soạn/Chia đôi/Xem
    MarkdownView.tsx     # renderer GFM + embed ![[id]] + fenced block plugin
    NoteEmbed.tsx        # nhúng note read-only (giới hạn độ sâu 3)
    KanbanBoard.tsx  MermaidBlock.tsx  MindmapBlock.tsx
```

## PWA

- `vite-plugin-pwa` (Workbox) — precache toàn bộ app, hoạt động offline sau lần tải đầu.
- Cài được lên màn hình chính (Add to Home Screen) trên iOS/Android/desktop.
- Lưu ý: iOS dùng icon SVG hạn chế; nếu cần icon đẹp hơn trên iOS, thêm `apple-touch-icon` PNG 180×180 vào `public/` và `index.html`.

## Roadmap

- [ ] Đồng bộ Google Drive (mọi note đã là plain-text nên chỉ cần sync layer)
- [ ] Export / import (.md, .zip)
- [ ] Plugin mới: bảng tính, vẽ tay (excalidraw)...

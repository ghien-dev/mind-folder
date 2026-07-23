import { TextNoteEditor, TextNoteEmbed } from './markdown'
import type { NotePlugin } from './types'

/**
 * Bí danh của loại «Ghi chú», chỉ còn tồn tại vì dữ liệu cũ.
 *
 * Document từng khác Ghi chú ở đúng một điểm: nhúng được note khác bằng ![[id]].
 * Giờ mọi note văn bản đều nhúng được, nên hai loại làm cùng một việc và bày cả
 * hai trong menu Tạo mới chỉ bắt người dùng chọn giữa hai thứ giống hệt nhau.
 *
 * Không xoá plugin và cũng không sửa dữ liệu trên Drive: note cũ vẫn mang
 * `noteType: 'document'`, gỡ plugin ra là chúng lập tức thành "không có plugin
 * cho loại «document»". Giữ icon 📚 để chúng không đổi nhận dạng trong cây.
 */
export const documentPlugin: NotePlugin = {
  id: 'document',
  name: 'Document',
  icon: '📚',
  description: 'Tài liệu — nay đã gộp vào loại «Ghi chú»',
  defaultTitle: 'Tài liệu mới',
  defaultContent: '# Tài liệu\n\nDùng nút «Chèn note» trên thanh công cụ để nhúng note khác.\n',
  Editor: TextNoteEditor,
  Embed: TextNoteEmbed,
  hiddenFromCreate: true,
}

import type { ComponentType } from 'react'

export interface EditorProps {
  noteId: string
  content: string
  onChange: (content: string) => void
}

export interface EmbedProps {
  content: string
}

/**
 * Mỗi loại note là một plugin. Để thêm loại note mới:
 * tạo module export một NotePlugin rồi gọi registerPlugin() trong plugins/index.ts.
 */
export interface NotePlugin {
  /** id duy nhất, cũng là giá trị Note.type */
  id: string
  name: string
  icon: string
  description: string
  defaultTitle: string
  defaultContent: string
  /** Editor đầy đủ khi mở note */
  Editor: ComponentType<EditorProps>
  /** Renderer read-only khi note được nhúng trong Document */
  Embed: ComponentType<EmbedProps>
  /** Các language tag của fenced code block mà plugin render inline (vd 'mermaid') */
  fences?: string[]
  /**
   * Không hiện trong menu Tạo mới, nhưng vẫn đăng ký để mở được note cũ.
   *
   * Dùng cho loại note đã gộp vào loại khác: note đã lưu trên Drive vẫn mang
   * noteType cũ, gỡ plugin ra là chúng thành "không có plugin cho loại «…»".
   */
  hiddenFromCreate?: boolean
}

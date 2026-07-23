import { Node, mergeAttributes } from '@tiptap/core'
import { NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from '@tiptap/react'
import { NoteEmbed } from '../../NoteEmbed'

/**
 * Dòng chỉ chứa đúng ![[id]] — cùng luật với MarkdownView để bản xem và bản soạn
 * không bao giờ hiểu khác nhau về cùng một file.
 */
const EMBED_LINE = /^!\[\[([^\]\n]+)\]\][ \t]*$/m

/** Chỉ những gì cần dùng của MarkdownSerializerState (prosemirror-markdown) */
interface SerializerState {
  write(content: string): void
  closeBlock(node: unknown): void
}

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    noteEmbed: {
      insertNoteEmbed: (noteId: string) => ReturnType
    }
  }
}

/**
 * Note nhúng (![[id]]) như một KHỐI thật trong trình soạn thảo, không phải một
 * đoạn chữ trông giống cú pháp.
 *
 * Đây là điều kiện để bỏ hẳn ô soạn markdown: nếu ![[id]] chỉ là chữ thì bộ
 * chuyển markdown sẽ escape dấu ngoặc khi ghi lại (`!\[\[id\]\]`) và mọi note
 * nhúng trong tài liệu cũ sẽ hỏng ngay lần lưu đầu tiên.
 */
export const NoteEmbedNode = Node.create({
  name: 'noteEmbed',
  group: 'block',
  atom: true,
  selectable: true,
  draggable: true,

  addAttributes() {
    return {
      noteId: {
        default: '',
        parseHTML: (element) => element.getAttribute('data-note-embed') ?? '',
        renderHTML: (attributes) => ({ 'data-note-embed': attributes.noteId }),
      },
    }
  },

  parseHTML() {
    return [{ tag: 'div[data-note-embed]' }]
  },

  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes)]
  },

  addNodeView() {
    return ReactNodeViewRenderer(NoteEmbedView)
  },

  addCommands() {
    return {
      insertNoteEmbed:
        (noteId: string) =>
        ({ commands }) =>
          commands.insertContent({ type: this.name, attrs: { noteId } }),
    }
  },

  addStorage() {
    return {
      markdown: {
        serialize(state: SerializerState, node: { attrs: { noteId: string } }) {
          state.write(`![[${node.attrs.noteId}]]`)
          state.closeBlock(node)
        },
        parse: {
          /**
           * markdown-it không coi ![[id]] là cú pháp nào cả nên nhả ra đúng
           * chuỗi đó dưới dạng chữ trong <p>. Ở đây cắt những dòng ấy ra thành
           * khối riêng trước khi ProseMirror đọc DOM.
           */
          updateDOM(element: HTMLElement) {
            element.querySelectorAll('p').forEach((p) => {
              if (!EMBED_LINE.test(p.innerHTML)) return

              // Tách theo dòng nhúng: mảng xen kẽ [chữ, id, chữ, id, …]. Một đoạn
              // văn có thể chứa cả chữ lẫn nhiều dòng nhúng, nên phải cắt chứ
              // không thể chỉ thay cả thẻ <p>.
              const parts = p.innerHTML.split(new RegExp(EMBED_LINE.source, 'm'))
              const frag = element.ownerDocument.createDocumentFragment()

              parts.forEach((part, i) => {
                if (i % 2 === 1) {
                  const div = element.ownerDocument.createElement('div')
                  div.setAttribute('data-note-embed', part.trim())
                  frag.appendChild(div)
                  return
                }
                // Đoạn chữ rỗng giữa hai khối nhúng chỉ là dấu vết của việc cắt,
                // giữ lại sẽ thành một dòng trống thừa trong tài liệu.
                if (!part.trim()) return
                const para = element.ownerDocument.createElement('p')
                para.innerHTML = part.trim()
                frag.appendChild(para)
              })

              p.replaceWith(frag)
            })
          },
        },
      },
    }
  },
})

function NoteEmbedView({ node, deleteNode, selected }: NodeViewProps) {
  const noteId = String(node.attrs.noteId ?? '')

  return (
    <NodeViewWrapper className={`rt-embed${selected ? ' is-selected' : ''}`}>
      {/* Toàn bộ khối là read-only: sửa note nhúng thì mở chính note đó, còn ở
          đây nó chỉ đóng vai nội dung được dẫn vào. */}
      <div contentEditable={false}>
        <div className="rt-embed-bar" data-drag-handle>
          <span className="rt-embed-tag">Note nhúng</span>
          <code className="rt-embed-id">{noteId}</code>
          <button
            type="button"
            className="rt-embed-remove"
            title="Bỏ note nhúng này khỏi tài liệu"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => deleteNode()}
          >
            ✕
          </button>
        </div>
        <NoteEmbed noteId={noteId} />
      </div>
    </NodeViewWrapper>
  )
}

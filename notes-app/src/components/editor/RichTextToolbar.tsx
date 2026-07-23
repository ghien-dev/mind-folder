import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { Editor } from '@tiptap/react'
import { EdBtn, EdGroup, EdMenu, EdMenuItem, EdMenuSep, EdSep } from './Toolbar'
import {
  UndoIcon,
  RedoIcon,
  LinkIcon,
  BulletListIcon,
  OrderedListIcon,
  TaskListIcon,
  QuoteIcon,
  CodeBlockIcon,
  RuleIcon,
  TableIcon,
  ClearFormatIcon,
  ImageIcon,
} from './icons'

/** Các kiểu khối chọn được, theo đúng thứ tự người dùng nghĩ tới */
const BLOCKS = [
  { id: 'paragraph', label: 'Đoạn văn', hint: 'Chữ thường' },
  { id: 'h1', label: 'Tiêu đề 1', hint: 'Tên chương lớn' },
  { id: 'h2', label: 'Tiêu đề 2', hint: 'Mục chính' },
  { id: 'h3', label: 'Tiêu đề 3', hint: 'Mục con' },
  { id: 'h4', label: 'Tiêu đề 4', hint: 'Mục con nhỏ' },
] as const

type BlockId = (typeof BLOCKS)[number]['id']

function activeBlock(editor: Editor): BlockId {
  for (const level of [1, 2, 3, 4] as const) {
    if (editor.isActive('heading', { level })) return `h${level}` as BlockId
  }
  return 'paragraph'
}

function applyBlock(editor: Editor, id: BlockId) {
  const chain = editor.chain().focus()
  if (id === 'paragraph') chain.setParagraph().run()
  else chain.setHeading({ level: Number(id.slice(1)) as 1 | 2 | 3 | 4 }).run()
}

interface RichTextToolbarProps {
  editor: Editor
  /** Nút riêng của loại note (vd «Chèn note» của Document), đứng cuối nửa trái */
  extra?: ReactNode
}

/**
 * Thanh công cụ soạn thảo văn bản.
 *
 * Xếp theo tần suất dùng chứ không theo họ hàng kỹ thuật: hoàn tác → kiểu khối →
 * định dạng chữ → danh sách → chèn. Ba nhóm đầu là thứ dùng liên tục nên luôn
 * hiện thành nút rời; nhóm «Chèn» ít dùng hơn nên gộp vào một menu để thanh công
 * cụ không dài ra vô ích.
 */
export function RichTextToolbar({ editor, extra }: RichTextToolbarProps) {
  // ProseMirror đổi trạng thái ngoài vòng render của React, nên nút bấm sẽ hiện
  // sai (đang in đậm mà nút không sáng) nếu không tự vẽ lại theo transaction.
  const [, force] = useState(0)
  useEffect(() => {
    const rerender = () => force((n) => n + 1)
    editor.on('transaction', rerender)
    editor.on('selectionUpdate', rerender)
    return () => {
      editor.off('transaction', rerender)
      editor.off('selectionUpdate', rerender)
    }
  }, [editor])

  const block = activeBlock(editor)
  const blockLabel = BLOCKS.find((b) => b.id === block)?.label ?? 'Đoạn văn'
  const inTable = editor.isActive('table')

  return (
    <>
      <EdGroup label="Hoàn tác">
        <EdBtn
          title="Hoàn tác (Ctrl+Z)"
          disabled={!editor.can().undo()}
          onClick={() => editor.chain().focus().undo().run()}
        >
          <UndoIcon />
        </EdBtn>
        <EdBtn
          title="Làm lại (Ctrl+Shift+Z)"
          disabled={!editor.can().redo()}
          onClick={() => editor.chain().focus().redo().run()}
        >
          <RedoIcon />
        </EdBtn>
      </EdGroup>

      <EdSep />

      <EdMenu title="Kiểu khối" trigger={<span className="ed-block-name">{blockLabel}</span>}>
        {(close) => (
          <>
            {BLOCKS.map((b) => (
              <EdMenuItem
                key={b.id}
                hint={b.hint}
                checked={block === b.id}
                onClick={() => {
                  close()
                  applyBlock(editor, b.id)
                }}
              >
                <span className={`ed-block-sample ${b.id}`}>{b.label}</span>
              </EdMenuItem>
            ))}
            <EdMenuSep />
            <EdMenuItem
              checked={editor.isActive('blockquote')}
              hint="Đoạn trích, thụt vào có vạch dọc"
              icon={<QuoteIcon size={16} />}
              onClick={() => {
                close()
                editor.chain().focus().toggleBlockquote().run()
              }}
            >
              Trích dẫn
            </EdMenuItem>
            <EdMenuItem
              checked={editor.isActive('codeBlock')}
              hint="Mã, hoặc sơ đồ mermaid/mindmap"
              icon={<CodeBlockIcon size={16} />}
              onClick={() => {
                close()
                editor.chain().focus().toggleCodeBlock().run()
              }}
            >
              Khối mã
            </EdMenuItem>
          </>
        )}
      </EdMenu>

      <EdSep />

      <EdGroup label="Định dạng chữ">
        <EdBtn
          title="Đậm (Ctrl+B)"
          active={editor.isActive('bold')}
          onClick={() => editor.chain().focus().toggleBold().run()}
        >
          <span className="ed-glyph ed-glyph-bold">B</span>
        </EdBtn>
        <EdBtn
          title="Nghiêng (Ctrl+I)"
          active={editor.isActive('italic')}
          onClick={() => editor.chain().focus().toggleItalic().run()}
        >
          <span className="ed-glyph ed-glyph-italic">I</span>
        </EdBtn>
        <EdBtn
          title="Gạch ngang"
          active={editor.isActive('strike')}
          onClick={() => editor.chain().focus().toggleStrike().run()}
        >
          <span className="ed-glyph ed-glyph-strike">S</span>
        </EdBtn>
        <EdBtn
          title="Mã trong dòng (Ctrl+E)"
          active={editor.isActive('code')}
          onClick={() => editor.chain().focus().toggleCode().run()}
        >
          <span className="ed-glyph ed-glyph-code">{'</>'}</span>
        </EdBtn>
        <LinkButton editor={editor} />
        <ImageButton editor={editor} />
      </EdGroup>

      <EdSep />

      <EdGroup label="Danh sách">
        <EdBtn
          title="Danh sách gạch đầu dòng"
          active={editor.isActive('bulletList')}
          onClick={() => editor.chain().focus().toggleBulletList().run()}
        >
          <BulletListIcon />
        </EdBtn>
        <EdBtn
          title="Danh sách đánh số"
          active={editor.isActive('orderedList')}
          onClick={() => editor.chain().focus().toggleOrderedList().run()}
        >
          <OrderedListIcon />
        </EdBtn>
        <EdBtn
          title="Danh sách việc cần làm (có ô đánh dấu)"
          active={editor.isActive('taskList')}
          onClick={() => editor.chain().focus().toggleTaskList().run()}
        >
          <TaskListIcon />
        </EdBtn>
      </EdGroup>

      <EdSep />

      <EdMenu title="Chèn" trigger={<span className="ed-block-name">Chèn</span>}>
        {(close) => (
          <>
            <EdMenuItem
              icon={<TableIcon size={16} />}
              hint="3 cột × 3 hàng, có hàng tiêu đề"
              onClick={() => {
                close()
                editor
                  .chain()
                  .focus()
                  .insertTable({ rows: 3, cols: 3, withHeaderRow: true })
                  .run()
              }}
            >
              Bảng
            </EdMenuItem>
            <EdMenuItem
              icon={<RuleIcon size={16} />}
              hint="Vạch chia hai phần nội dung"
              onClick={() => {
                close()
                editor.chain().focus().setHorizontalRule().run()
              }}
            >
              Đường kẻ ngang
            </EdMenuItem>
            <EdMenuItem
              icon={<CodeBlockIcon size={16} />}
              hint="Chọn mermaid/mindmap để vẽ thành hình"
              onClick={() => {
                close()
                editor.chain().focus().setCodeBlock().run()
              }}
            >
              Khối mã / sơ đồ
            </EdMenuItem>
          </>
        )}
      </EdMenu>

      {/* Nhóm bảng chỉ hiện khi con trỏ đang ở trong bảng — luôn hiện thì đa số
          thời gian nó là 6 nút bấm vào không làm gì. */}
      {inTable && (
        <>
          <EdSep />
          <EdMenu
            title="Bảng"
            active
            trigger={
              <>
                <TableIcon size={16} />
                <span className="ed-block-name">Bảng</span>
              </>
            }
          >
            {(close) => (
              <>
                <EdMenuItem
                  onClick={() => {
                    close()
                    editor.chain().focus().addRowAfter().run()
                  }}
                >
                  Thêm hàng bên dưới
                </EdMenuItem>
                <EdMenuItem
                  onClick={() => {
                    close()
                    editor.chain().focus().addColumnAfter().run()
                  }}
                >
                  Thêm cột bên phải
                </EdMenuItem>
                <EdMenuSep />
                <EdMenuItem
                  onClick={() => {
                    close()
                    editor.chain().focus().deleteRow().run()
                  }}
                >
                  Xoá hàng hiện tại
                </EdMenuItem>
                <EdMenuItem
                  onClick={() => {
                    close()
                    editor.chain().focus().deleteColumn().run()
                  }}
                >
                  Xoá cột hiện tại
                </EdMenuItem>
                <EdMenuSep />
                <EdMenuItem
                  danger
                  onClick={() => {
                    close()
                    editor.chain().focus().deleteTable().run()
                  }}
                >
                  Xoá cả bảng
                </EdMenuItem>
              </>
            )}
          </EdMenu>
        </>
      )}

      <EdSep />

      <EdBtn
        title="Xoá mọi định dạng của phần đang chọn"
        onClick={() => editor.chain().focus().unsetAllMarks().clearNodes().run()}
      >
        <ClearFormatIcon />
      </EdBtn>

      {extra}
    </>
  )
}

/** Thêm https:// khi người dùng chỉ gõ "example.com" — để nguyên thì nó thành
 *  đường dẫn tương đối trỏ ngược vào chính app. */
function withScheme(url: string): string {
  return /^[a-z][a-z0-9+.-]*:/i.test(url) ? url : `https://${url}`
}

interface UrlPopoverProps {
  open: boolean
  onClose: () => void
  /** Giá trị mở sẵn trong ô nhập (vd liên kết đang có ở chỗ con trỏ) */
  initial?: string
  placeholder: string
  submitLabel: string
  onSubmit: (url: string) => void
  /** Nút phụ bên trái, vd «Gỡ liên kết» */
  secondary?: { label: string; onClick: () => void }
  children: ReactNode
}

/**
 * Ô nhập URL bung ra ngay dưới nút, dùng cho cả liên kết lẫn ảnh.
 *
 * Cố ý không dùng hộp thoại: dán một đường dẫn là việc làm giữa chừng một câu,
 * kéo cả modal ra chắn màn hình sẽ cắt mất mạch viết.
 */
function UrlPopover({
  open,
  onClose,
  initial,
  placeholder,
  submitLabel,
  onSubmit,
  secondary,
  children,
}: UrlPopoverProps) {
  const [url, setUrl] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!open) return
    setUrl(initial ?? '')
    // Mở ra là gõ được ngay; chờ một nhịp cho ô nhập kịp vào DOM
    const t = setTimeout(() => inputRef.current?.select(), 0)
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey, true)
    return () => {
      clearTimeout(t)
      window.removeEventListener('keydown', onKey, true)
    }
    // initial/onClose đổi theo mỗi lần render của cha; chỉ cần chạy khi mở ra
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  return (
    <div className="ed-menu-wrap">
      {children}
      {open && (
        <>
          <div className="ed-menu-overlay" onClick={onClose} />
          <div className="ed-menu ed-link-pop">
            <input
              ref={inputRef}
              className="ed-link-input"
              value={url}
              placeholder={placeholder}
              onChange={(e) => setUrl(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  onSubmit(url.trim())
                }
              }}
            />
            <div className="ed-link-actions">
              {secondary && (
                <button
                  type="button"
                  className="btn btn-sm"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={secondary.onClick}
                >
                  {secondary.label}
                </button>
              )}
              <button
                type="button"
                className="btn btn-sm btn-primary"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => onSubmit(url.trim())}
              >
                {submitLabel}
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  )
}

function LinkButton({ editor }: { editor: Editor }) {
  const [open, setOpen] = useState(false)
  const active = editor.isActive('link')

  return (
    <UrlPopover
      open={open}
      onClose={() => setOpen(false)}
      initial={String(editor.getAttributes('link').href ?? '')}
      placeholder="https://…"
      submitLabel="Áp dụng"
      secondary={
        active
          ? {
              label: 'Gỡ liên kết',
              onClick: () => {
                setOpen(false)
                editor.chain().focus().extendMarkRange('link').unsetLink().run()
              },
            }
          : undefined
      }
      onSubmit={(url) => {
        setOpen(false)
        if (!url) {
          editor.chain().focus().extendMarkRange('link').unsetLink().run()
          return
        }
        editor.chain().focus().extendMarkRange('link').setLink({ href: withScheme(url) }).run()
      }}
    >
      <EdBtn title="Liên kết (Ctrl+K)" active={active || open} onClick={() => setOpen((v) => !v)}>
        <LinkIcon />
      </EdBtn>
    </UrlPopover>
  )
}

/**
 * Chèn ảnh bằng đường dẫn. Phải có một lối vào bằng giao diện: markdown không
 * còn gõ được nữa, nên nếu thiếu nút này thì ảnh trở thành thứ chỉ đọc được chứ
 * không thêm được.
 */
function ImageButton({ editor }: { editor: Editor }) {
  const [open, setOpen] = useState(false)

  return (
    <UrlPopover
      open={open}
      onClose={() => setOpen(false)}
      placeholder="Dán đường dẫn ảnh…"
      submitLabel="Chèn ảnh"
      onSubmit={(url) => {
        setOpen(false)
        if (url) editor.chain().focus().setImage({ src: withScheme(url) }).run()
      }}
    >
      <EdBtn title="Chèn ảnh từ đường dẫn" active={open} onClick={() => setOpen((v) => !v)}>
        <ImageIcon />
      </EdBtn>
    </UrlPopover>
  )
}

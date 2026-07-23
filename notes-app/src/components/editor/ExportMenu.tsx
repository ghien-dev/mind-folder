import { useState } from 'react'
import { useAppState } from '../../store'
import { contentVaultOf } from '../../drive/manifest'
import { displayName } from '../../crypto/node'
import { confirmDialog } from '../../gate'
import { EdMenu, EdMenuItem, EdMenuSep } from './Toolbar'
import { ExportIcon, DownloadIcon, CopyIcon, EyeIcon } from './icons'

/** Tên file tải về: bỏ những ký tự Windows/macOS không cho phép đặt tên */
function safeFileName(title: string): string {
  const cleaned = title.replace(/[\\/:*?"<>|]/g, '-').replace(/\s+/g, ' ').trim()
  return `${cleaned || 'note'}.md`
}

interface ExportMenuProps {
  noteId: string
  /** Markdown hiện tại của note — nguồn duy nhất cho cả ba lối xuất */
  markdown: string
}

/**
 * Lối ra markdown duy nhất của trình soạn thảo.
 *
 * Mọi loại note giờ chỉ sửa được bằng giao diện, nên markdown không còn là thứ để
 * gõ vào mà là thứ để MANG ĐI. Gom cả ba cách mang đi vào một nút thay vì rải
 * thành ba nút: chúng là ba lời đáp cho cùng một câu hỏi ("cho tôi markdown"),
 * và người dùng chỉ chọn giữa chúng khi đã quyết định xuất.
 */
export function ExportMenu({ noteId, markdown }: ExportMenuProps) {
  const { manifest, metaCache } = useAppState()
  const [viewing, setViewing] = useState(false)
  const [copied, setCopied] = useState(false)

  const node = manifest.nodes[noteId]
  const title = node ? displayName(node, metaCache[noteId]) : 'note'
  const inVault = !!contentVaultOf(manifest, noteId)

  const download = async () => {
    // Tải về là ghi một bản ĐÃ GIẢI MÃ ra ổ đĩa, ngoài tầm với của két. Với note
    // thường thì đó đúng là điều người dùng muốn và hỏi lại chỉ gây phiền; với
    // note trong két thì đó là lần duy nhất nội dung rời khỏi vùng được bảo vệ,
    // nên phải nói ra trước khi làm.
    if (inVault) {
      const ok = await confirmDialog(
        'Xuất note trong Két sắt ra file?',
        'File .md tải về nằm ngoài két và KHÔNG được mã hoá — ai mở được máy này đều đọc được. Chỉ nên làm khi bạn thực sự cần mang nội dung đi.',
        { danger: true, confirmLabel: 'Vẫn tải xuống' },
      )
      if (!ok) return
    }

    const blob = new Blob([markdown], { type: 'text/markdown;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = safeFileName(title)
    a.click()
    URL.revokeObjectURL(url)
  }

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(markdown)
      setCopied(true)
      setTimeout(() => setCopied(false), 1800)
    } catch {
      // Trình duyệt chặn clipboard (không phải secure context, hoặc user từ chối)
      // — mở luôn hộp xem để người dùng tự bôi đen, thay vì báo lỗi rồi bỏ đó.
      setViewing(true)
    }
  }

  return (
    <>
      <EdMenu
        title="Xuất markdown"
        alignRight
        wide
        trigger={
          <>
            <ExportIcon />
            <span className="ed-btn-label">{copied ? 'Đã chép!' : 'Xuất markdown'}</span>
          </>
        }
      >
        {(close) => (
          <>
            <EdMenuItem
              icon={<DownloadIcon size={16} />}
              hint={inVault ? '⚠️ Bản giải mã, nằm ngoài két' : safeFileName(title)}
              onClick={() => {
                close()
                void download()
              }}
            >
              Tải file .md
            </EdMenuItem>
            <EdMenuItem
              icon={<CopyIcon size={16} />}
              hint="Không để lại file trên đĩa"
              onClick={() => {
                close()
                void copy()
              }}
            >
              Chép vào clipboard
            </EdMenuItem>
            <EdMenuSep />
            <EdMenuItem
              icon={<EyeIcon size={16} />}
              hint="Chỉ để đọc — sửa nội dung vẫn bằng giao diện"
              onClick={() => {
                close()
                setViewing(true)
              }}
            >
              Xem mã markdown
            </EdMenuItem>
          </>
        )}
      </EdMenu>

      {viewing && <MarkdownSheet title={title} markdown={markdown} onClose={() => setViewing(false)} />}
    </>
  )
}

function MarkdownSheet({
  title,
  markdown,
  onClose,
}: {
  title: string
  markdown: string
  onClose: () => void
}) {
  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal md-sheet" onClick={(e) => e.stopPropagation()}>
        <h2 className="modal-title">📄 Markdown của «{title}»</h2>
        <p className="modal-sub">
          Đây là nội dung được lưu lên Drive. Chỉ để xem và sao chép — mọi chỉnh sửa đều làm bằng
          giao diện soạn thảo.
        </p>
        <pre className="md-sheet-code">{markdown}</pre>
        <div className="modal-actions">
          <button className="btn btn-primary" onClick={onClose}>
            Đóng
          </button>
        </div>
      </div>
    </div>
  )
}

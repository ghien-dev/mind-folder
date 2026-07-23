import { useEffect, useMemo, useRef, useState } from 'react'
import { allPlugins } from '../plugins/registry'
import { VaultIcon, FolderIcon } from './VaultIcon'

/**
 * Danh sách những thứ có thể tạo mới.
 *
 * Một nguồn duy nhất cho cả hai lối vào — nút ＋ ở sidebar và menu chuột phải trên
 * vùng trống. Hai danh sách song song sẽ lệch nhau ngay lần thêm loại note kế tiếp.
 */
export type CreateKind = { id: string; name: string; desc: string; icon: React.ReactNode }

export function createItems(): CreateKind[] {
  return [
    {
      id: 'folder',
      name: 'Thư mục thường',
      desc: 'Nhóm các ghi chú lại với nhau',
      icon: <FolderIcon size={22} />,
    },
    {
      id: 'vault',
      name: 'Két sắt',
      desc: 'Thư mục mã hoá, có passphrase riêng',
      icon: <VaultIcon size={22} />,
    },
    // Bỏ qua loại đã gộp vào loại khác — chúng vẫn đăng ký để mở note cũ, nhưng
    // đưa vào đây thì thành hai ô làm cùng một việc.
    ...allPlugins()
      .filter((p) => !p.hiddenFromCreate)
      .map((p) => ({
        id: `note:${p.id}`,
        name: p.name,
        desc: p.description,
        icon: <span className="create-emoji">{p.icon}</span>,
      })),
  ]
}

/**
 * Modal trung tâm — đầy đủ mô tả, dùng cho nút ＋ ở sidebar.
 *
 * Đi được bằng bàn phím trọn vẹn vì nó nằm giữa một luồng bàn phím: người dùng vừa
 * bấm Tab/Enter trong cây để mở nó ra. Bắt họ buông bàn phím ra cầm chuột ở đúng
 * bước này rồi lại quay về bàn phím là chỗ gãy mạch rõ nhất của cả thao tác.
 */
export function CreateModal({
  onCancel,
  onPick,
}: {
  onCancel: () => void
  onPick: (id: string) => void
}) {
  const items = useMemo(() => createItems(), [])
  /** Mặc định trỏ vào "Thư mục thường" — thứ được tạo nhiều nhất */
  const [sel, setSel] = useState(() => {
    const i = items.findIndex((it) => it.id === 'folder')
    return i < 0 ? 0 : i
  })
  const boxRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    boxRef.current?.focus()
  }, [])

  /** Lưới 2 cột, nhưng dưới 720px CSS ép về 1 cột — mũi tên phải đi theo cái đang thấy */
  const cols = () => (window.matchMedia('(max-width: 720px)').matches ? 1 : 2)
  const clamp = (i: number) => Math.max(0, Math.min(items.length - 1, i))

  const handleKeyDown = (e: React.KeyboardEvent) => {
    switch (e.key) {
      case 'ArrowRight':
        e.preventDefault()
        setSel((i) => clamp(i + 1))
        break
      case 'ArrowLeft':
        e.preventDefault()
        setSel((i) => clamp(i - 1))
        break
      case 'ArrowDown':
        e.preventDefault()
        setSel((i) => clamp(i + cols()))
        break
      case 'ArrowUp':
        e.preventDefault()
        setSel((i) => clamp(i - cols()))
        break
      case 'Enter':
        // Nếu người dùng đã Tab tới một nút thật thì để nút đó tự xử lý, đừng cướp
        if ((e.target as HTMLElement).tagName === 'BUTTON') return
        e.preventDefault()
        onPick(items[sel].id)
        break
      case 'Escape':
        e.preventDefault()
        onCancel()
        break
    }
  }

  return (
    <div className="modal-overlay" onClick={onCancel}>
      <div
        className="modal"
        ref={boxRef}
        tabIndex={-1}
        onKeyDown={handleKeyDown}
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="modal-title">Tạo mới</h2>
        <p className="modal-sub">
          Chọn loại mục muốn thêm. Dùng phím mũi tên để chọn, <kbd>Enter</kbd> để tạo,{' '}
          <kbd>Esc</kbd> để thoát.
        </p>
        <div className="create-grid">
          {items.map((item, i) => (
            <button
              key={item.id}
              className={`create-card${i === sel ? ' selected' : ''}`}
              // Chuột và bàn phím phải đồng ý với nhau về "đang chọn cái nào"
              onMouseEnter={() => setSel(i)}
              onClick={() => onPick(item.id)}
            >
              <span className="create-icon">{item.icon}</span>
              <span className="create-text">
                <span className="create-name">{item.name}</span>
                <span className="create-desc">{item.desc}</span>
              </span>
            </button>
          ))}
        </div>
        <div className="modal-actions">
          <button className="btn" onClick={onCancel}>
            Huỷ
          </button>
        </div>
      </div>
    </div>
  )
}

/** Dropdown gọn — chỉ icon + tên, dùng khi chuột phải vào vùng trống */
export function CreateDropdown({
  x,
  y,
  onCancel,
  onPick,
}: {
  x: number
  y: number
  onCancel: () => void
  onPick: (id: string) => void
}) {
  return (
    <>
      <div className="menu-overlay" onClick={onCancel} onContextMenu={(e) => e.preventDefault()} />
      <div className="context-menu create-dropdown" style={{ left: x, top: y }}>
        <div className="context-heading">Tạo mới</div>
        {createItems().map((item) => (
          <button key={item.id} className="context-item create-row" onClick={() => onPick(item.id)}>
            <span className="create-row-icon">{item.icon}</span>
            {item.name}
          </button>
        ))}
      </div>
    </>
  )
}

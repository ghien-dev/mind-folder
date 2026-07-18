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
    ...allPlugins().map((p) => ({
      id: `note:${p.id}`,
      name: p.name,
      desc: p.description,
      icon: <span className="create-emoji">{p.icon}</span>,
    })),
  ]
}

/** Modal trung tâm — đầy đủ mô tả, dùng cho nút ＋ ở sidebar */
export function CreateModal({
  onCancel,
  onPick,
}: {
  onCancel: () => void
  onPick: (id: string) => void
}) {
  return (
    <div className="modal-overlay" onClick={onCancel}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h2 className="modal-title">Tạo mới</h2>
        <p className="modal-sub">Chọn loại mục muốn thêm vào thư mục hiện tại.</p>
        <div className="create-grid">
          {createItems().map((item) => (
            <button key={item.id} className="create-card" onClick={() => onPick(item.id)}>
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
